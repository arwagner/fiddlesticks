import {
  newGame,
  drive,
  arrive,
  refusalOf,
  fills,
  DEFAULT_DEAL,
  SEATS,
  type Boarding,
  type DealOptions,
  type GameState,
  type Vehicle,
} from './depot-logic'
import {
  depotLayout,
  bayRect,
  passengerPoint,
  passengerRadius,
  vehicleRect,
  vehicleAt,
  vehicleSize,
  drivePath,
  departPath,
  pathLength,
  pointAlong,
  headingOf,
  seatOffset,
  seatPoint,
  seatRadius,
  type Layout,
  type Point,
} from './depot-layout'
import { SAND } from './palette'

export const SIZE_CHOICES = [6, 8, 10]
export const COLOR_CHOICES = [3, 4, 5, 6]
export const BAY_CHOICES = [3, 4, 5]

const ROAD_FILL = '#24343c'
const LOT_FILL = '#31444d'
const LOT_LINE = 'rgba(255, 255, 255, 0.07)'
const BAY_LINE = 'rgba(214, 250, 240, 0.45)'
const SEAT_EMPTY = 'rgba(0, 0, 0, 0.35)'
const SEAT_TAKEN = '#fff6e0'

// A drive runs at a steady speed, so a vehicle from the far side of the lot takes longer to get round.
const CELLS_PER_SECOND = 16
const SHAKE_MS = 280

// Passengers set off from the front of the queue one after another, and each takes a moment to reach a seat.
const BOARD_GAP_MS = 110
const WALK_MS = 420

// Space kept under the board for the page's own padding.
const BELOW_BOARD = 32

const PROMPT = 'Tap a vehicle with a clear road ahead to send it to a bay.'

type Trip = {
  vehicle: Vehicle
  path: Point[]
  length: number
  began: number
}

// A passenger on the way from the front of the queue to a seat.
type Walker = {
  boarding: Boarding
  leaves: number // when they step out of the queue
  lands: number // when they sit down
}

function easeInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t)
}

function prefersReducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
}

function optionsHtml(values: number[], chosen: number): string {
  return values
    .map((value) => `<option value="${value}"${value === chosen ? ' selected' : ''}>${value}</option>`)
    .join('')
}

function colorOf(vehicle: Vehicle | number): string {
  const color = typeof vehicle === 'number' ? vehicle : vehicle.color

  return SAND[color % SAND.length]
}

export function setupDepot(
  container: HTMLElement,
  options: Partial<DealOptions> = {},
  createGame: (options: Partial<DealOptions>) => GameState = newGame,
): void {
  const settings = { ...DEFAULT_DEAL, ...options }

  container.innerHTML = `
    <div class="depot">
      <div class="depot-toolbar">
        <button id="depot-new" type="button">New puzzle</button>
        <button id="depot-retry" type="button">Retry</button>
        <label class="depot-knob">Lot
          <select id="depot-size">${optionsHtml(SIZE_CHOICES, settings.size)}</select>
        </label>
        <label class="depot-knob">Colors
          <select id="depot-colors">${optionsHtml(COLOR_CHOICES, settings.colors)}</select>
        </label>
        <label class="depot-knob">Bays
          <select id="depot-bays">${optionsHtml(BAY_CHOICES, settings.bays)}</select>
        </label>
        <p id="depot-status" aria-live="polite"></p>
      </div>
      <p id="depot-note" class="depot-note" aria-live="polite"></p>
      <canvas id="depot-canvas" aria-label="Depot: a queue of passengers, the bays and the lot"></canvas>
    </div>
  `

  const canvasElement = container.querySelector<HTMLCanvasElement>('#depot-canvas')
  const statusElement = container.querySelector<HTMLParagraphElement>('#depot-status')
  const noteElement = container.querySelector<HTMLParagraphElement>('#depot-note')
  const newButtonElement = container.querySelector<HTMLButtonElement>('#depot-new')
  const retryButtonElement = container.querySelector<HTMLButtonElement>('#depot-retry')
  const sizeSelectElement = container.querySelector<HTMLSelectElement>('#depot-size')
  const colorSelectElement = container.querySelector<HTMLSelectElement>('#depot-colors')
  const baySelectElement = container.querySelector<HTMLSelectElement>('#depot-bays')

  if (
    !canvasElement ||
    !statusElement ||
    !noteElement ||
    !newButtonElement ||
    !retryButtonElement ||
    !sizeSelectElement ||
    !colorSelectElement ||
    !baySelectElement
  ) {
    throw new Error('Depot UI elements are missing')
  }

  const context = canvasElement.getContext('2d')

  if (!context) {
    throw new Error('2D canvas context is not available')
  }

  const canvas = canvasElement
  const status = statusElement
  const note = noteElement
  const retryButton = retryButtonElement
  const sizeSelect = sizeSelectElement
  const colorSelect = colorSelectElement
  const baySelect = baySelectElement
  const ctx = context

  let start = createGame(settings)
  let state = start
  let drives = new Map<number, Trip>() // by bay
  let departures: Trip[] = []
  let walkers: Walker[] = [] // in the order they board
  let shakes = new Map<number, number>() // vehicle id to when the shake began
  let animating = false
  let layout: Layout = layoutFor()

  // The room is the container's width and the height left in the window below the canvas's top, so the whole
  // board shows without scrolling when there is space for it.
  function layoutFor(): Layout {
    const top = canvas.getBoundingClientRect().top + window.scrollY
    const room = {
      width: Math.max(280, container.clientWidth - 16),
      height: Math.max(280, window.innerHeight - top - BELOW_BOARD),
    }

    return depotLayout(start.size, start.bays.length, start.queue.length, room)
  }

  function updateCanvasSize(): void {
    layout = layoutFor()
    const width = Math.ceil(layout.width)
    const height = Math.ceil(layout.height)

    // Assigning either one wipes the canvas, so only do it on a real change: this runs every frame of a drive.
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
    }
  }

  function canvasPointFromPointer(event: PointerEvent): Point {
    const bounds = canvas.getBoundingClientRect()

    return {
      x: (event.clientX - bounds.left) * (canvas.width / bounds.width),
      y: (event.clientY - bounds.top) * (canvas.height / bounds.height),
    }
  }

  function roundedRect(x: number, y: number, w: number, h: number, radius: number): void {
    ctx.beginPath()
    ctx.moveTo(x + radius, y)
    ctx.lineTo(x + w - radius, y)
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius)
    ctx.lineTo(x + w, y + h - radius)
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h)
    ctx.lineTo(x + radius, y + h)
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius)
    ctx.lineTo(x, y + radius)
    ctx.quadraticCurveTo(x, y, x + radius, y)
    ctx.closePath()
  }

  // A vehicle drawn about its centre, heading `heading` (0 is up). On the lot it shows its arrow; in a bay,
  // its seats, filled as passengers board.
  function drawVehicle(vehicle: Vehicle, at: Point, heading: number, seated: number | null): void {
    const { w, h } = vehicleSize(vehicle, layout)
    const cell = layout.cell

    ctx.save()
    ctx.translate(at.x, at.y)
    ctx.rotate(heading)

    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)'
    roundedRect(-w / 2 + cell * 0.04, -h / 2 + cell * 0.06, w, h, cell * 0.2)
    ctx.fill()

    ctx.fillStyle = colorOf(vehicle)
    roundedRect(-w / 2, -h / 2, w, h, cell * 0.2)
    ctx.fill()

    // The windscreen, at the front.
    ctx.fillStyle = 'rgba(20, 30, 40, 0.55)'
    roundedRect(-w * 0.36, -h / 2 + cell * 0.12, w * 0.72, cell * 0.2, cell * 0.06)
    ctx.fill()

    if (seated === null) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.92)'
      const tip = -h / 2 + cell * 0.42
      ctx.beginPath()
      ctx.moveTo(0, tip)
      ctx.lineTo(w * 0.26, tip + cell * 0.3)
      ctx.lineTo(w * 0.09, tip + cell * 0.3)
      ctx.lineTo(w * 0.09, h / 2 - cell * 0.22)
      ctx.lineTo(-w * 0.09, h / 2 - cell * 0.22)
      ctx.lineTo(-w * 0.09, tip + cell * 0.3)
      ctx.lineTo(-w * 0.26, tip + cell * 0.3)
      ctx.closePath()
      ctx.fill()
    } else {
      for (let seat = 0; seat < SEATS[vehicle.kind]; seat += 1) {
        const offset = seatOffset(vehicle, seat, layout)
        ctx.fillStyle = seat < seated ? SEAT_TAKEN : SEAT_EMPTY
        ctx.beginPath()
        ctx.arc(offset.x, offset.y, seatRadius(layout), 0, Math.PI * 2)
        ctx.fill()
      }
    }

    ctx.restore()
  }

  function drawGround(): void {
    ctx.fillStyle = ROAD_FILL

    for (const road of layout.roads) {
      roundedRect(road.x, road.y, road.w, road.h, layout.cell * 0.6)
      ctx.fill()
    }

    ctx.fillStyle = LOT_FILL
    ctx.fillRect(layout.lot.x, layout.lot.y, layout.lot.w, layout.lot.h)
    ctx.strokeStyle = LOT_LINE
    ctx.lineWidth = 1

    for (let line = 1; line < layout.size; line += 1) {
      const offset = line * layout.cell
      ctx.beginPath()
      ctx.moveTo(layout.lot.x + offset, layout.lot.y)
      ctx.lineTo(layout.lot.x + offset, layout.lot.y + layout.lot.h)
      ctx.moveTo(layout.lot.x, layout.lot.y + offset)
      ctx.lineTo(layout.lot.x + layout.lot.w, layout.lot.y + offset)
      ctx.stroke()
    }

    for (let bay = 0; bay < layout.bays; bay += 1) {
      const rect = bayRect(bay, layout)
      ctx.save()
      ctx.strokeStyle = BAY_LINE
      ctx.lineWidth = 2
      ctx.setLineDash([6, 5])
      roundedRect(rect.x, rect.y, rect.w, rect.h, layout.cell * 0.18)
      ctx.stroke()
      ctx.restore()
    }
  }

  // Everyone still standing in the queue, as the player sees it: the passengers who have boarded under the rules
  // but not yet set off, then the rest.
  function standing(now: number): number[] {
    const waiting = walkers.filter((walker) => walker.leaves > now).map((walker) => walker.boarding.vehicle.color)

    return [...waiting, ...state.queue]
  }

  function drawPassenger(at: Point, color: number, radius: number): void {
    ctx.fillStyle = colorOf(color)
    ctx.beginPath()
    ctx.arc(at.x, at.y, radius, 0, Math.PI * 2)
    ctx.fill()
  }

  function drawQueue(now: number): void {
    const radius = passengerRadius(layout)
    const queue = standing(now)

    for (let place = queue.length - 1; place >= 0; place -= 1) {
      drawPassenger(passengerPoint(place, layout), queue[place], radius)
    }

    if (queue.length > 0) {
      const front = passengerPoint(0, layout)
      ctx.strokeStyle = '#ffffff'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(front.x, front.y, radius + 2, 0, Math.PI * 2)
      ctx.stroke()
    }
  }

  function shakeOffset(id: number, now: number): number {
    const began = shakes.get(id)

    if (began === undefined) {
      return 0
    }

    const t = (now - began) / SHAKE_MS

    return t >= 1 ? 0 : Math.sin(t * Math.PI * 6) * (1 - t) * layout.cell * 0.12
  }

  function travelled(trip: Trip, now: number): number {
    return ((now - trip.began) / 1000) * CELLS_PER_SECOND * layout.cell
  }

  // Passengers bound for this vehicle who have not sat down yet.
  function onTheWay(vehicle: Vehicle, now: number): number {
    return walkers.filter((walker) => walker.boarding.vehicle.id === vehicle.id && walker.lands > now).length
  }

  // A vehicle the rules have already sent off full, still in its bay until its last passenger sits down.
  function filling(bay: number): Vehicle | null {
    const last = walkers.find((walker) => walker.boarding.bay === bay && fills(walker.boarding))

    return last ? last.boarding.vehicle : null
  }

  // How far along its road a drive is, held on the road below its bay while the vehicle before it fills up.
  function driven(bay: number, trip: Trip, now: number): number {
    const distance = Math.min(trip.length, travelled(trip, now))
    const held = filling(bay) ? trip.length - layout.cell * 2.6 : trip.length

    return Math.min(distance, held)
  }

  function drawWalkers(now: number): void {
    const from = passengerPoint(0, layout)

    for (const walker of walkers) {
      if (walker.leaves > now || walker.lands <= now) {
        continue
      }

      const { bay, vehicle, seat } = walker.boarding
      const to = seatPoint(bay, vehicle, seat, layout)
      const t = easeInOut((now - walker.leaves) / (walker.lands - walker.leaves))
      const radius = passengerRadius(layout) + (seatRadius(layout) - passengerRadius(layout)) * t
      drawPassenger({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t }, vehicle.color, radius)
    }
  }

  function draw(now = performance.now()): void {
    updateCanvasSize()
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    drawGround()
    drawQueue(now)

    for (const vehicle of state.lot) {
      const rect = vehicleRect(vehicle, layout)
      const heading = headingOf(vehicle.facing)
      const shake = shakeOffset(vehicle.id, now)
      const at = {
        x: rect.x + rect.w / 2 + Math.sin(heading) * shake,
        y: rect.y + rect.h / 2 - Math.cos(heading) * shake,
      }
      drawVehicle(vehicle, at, heading, null)
    }

    state.bays.forEach((bay, index) => {
      const rect = bayRect(index, layout)
      const middle = { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 }
      const full = filling(index)

      if (full) {
        drawVehicle(full, middle, 0, SEATS[full.kind] - onTheWay(full, now))
      } else if (bay && bay.arrived) {
        drawVehicle(bay.vehicle, middle, 0, bay.seated - onTheWay(bay.vehicle, now))
      }
    })

    for (const [bay, trip] of drives) {
      const at = pointAlong(trip.path, driven(bay, trip, now))
      drawVehicle(trip.vehicle, at, at.heading, 0)
    }

    for (const trip of departures) {
      const at = pointAlong(trip.path, travelled(trip, now))
      drawVehicle(trip.vehicle, at, at.heading, SEATS[trip.vehicle.kind])
    }

    drawWalkers(now)
  }

  function render(now = performance.now()): void {
    const taps = `${state.taps} ${state.taps === 1 ? 'tap' : 'taps'}`
    // The end is told once the board has caught up with the rules: nobody walking, nothing driving to a bay.
    const outcome = drives.size === 0 && walkers.length === 0 ? state.outcome : 'playing'

    status.textContent = outcome === 'solved' ? `Solved in ${taps}.` : `Waiting: ${standing(now).length}`
    status.classList.toggle('depot-status-won', outcome === 'solved')
    note.classList.toggle('depot-note-stuck', outcome === 'stuck')

    if (outcome === 'stuck') {
      note.textContent =
        'Stuck: every bay is taken and the front passenger has nothing to board. Retry or start a new puzzle.'
    } else if (outcome === 'solved') {
      note.textContent = 'Everyone aboard, and the lot is clear.'
    }

    retryButton.disabled = state.taps === 0
    draw(now)
  }

  function step(now: number): void {
    for (const [bay, trip] of drives) {
      if (driven(bay, trip, now) >= trip.length) {
        drives.delete(bay)
        reach(bay, now)
      }
    }

    // A passenger who fills a vehicle sends it off as they sit down.
    for (const walker of walkers) {
      if (walker.lands <= now && fills(walker.boarding)) {
        departures.push(trip(walker.boarding.vehicle, departPath(walker.boarding.bay, layout), walker.lands))
      }
    }

    walkers = walkers.filter((walker) => walker.lands > now)
    departures = departures.filter((trip) => travelled(trip, now) < trip.length)

    for (const [id, began] of shakes) {
      if (now - began >= SHAKE_MS) {
        shakes.delete(id)
      }
    }

    if (drives.size === 0 && walkers.length === 0 && departures.length === 0 && shakes.size === 0) {
      animating = false
      render(now)
      return
    }

    render(now)
    requestAnimationFrame(step)
  }

  function animate(): void {
    if (!animating) {
      animating = true
      requestAnimationFrame(step)
    }
  }

  function trip(vehicle: Vehicle, path: Point[], began: number): Trip {
    return { vehicle, path, length: pathLength(path), began }
  }

  // The vehicle in this bay has got there: passengers board, and full vehicles leave. On the board they set off
  // one after another, behind anyone still to leave the queue from an earlier arrival.
  function reach(bay: number, now: number): void {
    const arrived = arrive(state, bay)
    state = arrived.state

    if (prefersReducedMotion()) {
      return
    }

    let leaves = Math.max(now, walkers.length > 0 ? walkers[walkers.length - 1].leaves + BOARD_GAP_MS : now)

    for (const boarding of arrived.boardings) {
      walkers.push({ boarding, leaves, lands: leaves + WALK_MS })
      leaves += BOARD_GAP_MS
    }
  }

  function onPointerDown(event: PointerEvent): void {
    event.preventDefault()

    if (state.outcome !== 'playing') {
      return
    }

    const id = vehicleAt(canvasPointFromPointer(event), state.lot, layout)

    if (id === null) {
      return
    }

    const refusal = refusalOf(state, id)

    if (refusal === 'blocked') {
      note.textContent = 'Something is in the way.'

      if (!prefersReducedMotion()) {
        shakes.set(id, performance.now())
        animate()
      }

      return
    }

    if (refusal === 'no-bay') {
      note.textContent = 'Every bay is taken.'
      return
    }

    const vehicle = state.lot.find((parked) => parked.id === id)!
    const driven = drive(state, id)!
    state = driven.state
    note.textContent = PROMPT

    if (prefersReducedMotion()) {
      reach(driven.bay, performance.now())
      render()
      return
    }

    drives.set(driven.bay, trip(vehicle, drivePath(vehicle, driven.bay, layout), performance.now()))
    render()
    animate()
  }

  function restart(game: GameState): void {
    start = game
    state = game
    drives = new Map()
    departures = []
    walkers = []
    shakes = new Map()
    note.textContent = PROMPT
    render()
  }

  function deal(): void {
    restart(
      createGame({
        ...options,
        size: Number(sizeSelect.value),
        colors: Number(colorSelect.value),
        bays: Number(baySelect.value),
      }),
    )
  }

  canvas.addEventListener('pointerdown', onPointerDown)
  newButtonElement.addEventListener('click', deal)
  retryButton.addEventListener('click', () => restart(start))

  for (const select of [sizeSelect, colorSelect, baySelect]) {
    // A new setting means a new puzzle.
    select.addEventListener('change', deal)
  }

  window.addEventListener('resize', () => draw())

  restart(start)
}
