import {
  newGame,
  drive,
  arrive,
  refusalOf,
  DEFAULT_DEAL,
  SEATS,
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

const PROMPT = 'Tap a vehicle with a clear road ahead to send it to a bay.'

type Trip = {
  vehicle: Vehicle
  path: Point[]
  length: number
  began: number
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
  let shakes = new Map<number, number>() // vehicle id to when the shake began
  let animating = false
  let layout: Layout = layoutFor(container.clientWidth)

  function layoutFor(width: number): Layout {
    return depotLayout(start.size, start.bays.length, start.queue.length, Math.max(280, width - 16))
  }

  function updateCanvasSize(): void {
    layout = layoutFor(container.clientWidth)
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
      const seats = SEATS[vehicle.kind]
      const rows = seats / 2
      const top = -h / 2 + cell * 0.48
      const pitch = (h - cell * 0.66) / rows

      for (let seat = 0; seat < seats; seat += 1) {
        ctx.fillStyle = seat < seated ? SEAT_TAKEN : SEAT_EMPTY
        ctx.beginPath()
        ctx.arc(
          (seat % 2 === 0 ? -1 : 1) * w * 0.2,
          top + Math.floor(seat / 2) * pitch + pitch / 2,
          cell * 0.11,
          0,
          Math.PI * 2,
        )
        ctx.fill()
      }
    }

    ctx.restore()
  }

  function drawGround(): void {
    const ringPad = layout.cell * 1.4

    ctx.fillStyle = ROAD_FILL
    roundedRect(
      layout.lot.x - ringPad,
      layout.lot.y - ringPad,
      layout.lot.w + 2 * ringPad,
      layout.lot.h + 2 * ringPad,
      layout.cell * 0.6,
    )
    ctx.fill()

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

  function drawQueue(): void {
    const radius = passengerRadius(layout)

    for (let place = state.queue.length - 1; place >= 0; place -= 1) {
      const at = passengerPoint(place, layout)
      ctx.fillStyle = colorOf(state.queue[place])
      ctx.beginPath()
      ctx.arc(at.x, at.y, radius, 0, Math.PI * 2)
      ctx.fill()
    }

    if (state.queue.length > 0) {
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

  function draw(now = performance.now()): void {
    updateCanvasSize()
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    drawGround()
    drawQueue()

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
      if (bay && bay.arrived) {
        const rect = bayRect(index, layout)
        drawVehicle(bay.vehicle, { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 }, 0, bay.seated)
      }
    })

    for (const trip of drives.values()) {
      const at = pointAlong(trip.path, travelled(trip, now))
      drawVehicle(trip.vehicle, at, at.heading, 0)
    }

    for (const trip of departures) {
      const at = pointAlong(trip.path, travelled(trip, now))
      drawVehicle(trip.vehicle, at, at.heading, SEATS[trip.vehicle.kind])
    }
  }

  function render(): void {
    const taps = `${state.taps} ${state.taps === 1 ? 'tap' : 'taps'}`

    status.textContent = state.outcome === 'solved' ? `Solved in ${taps}.` : `Waiting: ${state.queue.length}`
    status.classList.toggle('depot-status-won', state.outcome === 'solved')
    note.classList.toggle('depot-note-stuck', state.outcome === 'stuck')

    if (state.outcome === 'stuck') {
      note.textContent =
        'Stuck: every bay is taken and the front passenger has nothing to board. Retry or start a new puzzle.'
    } else if (state.outcome === 'solved') {
      note.textContent = 'Everyone aboard, and the lot is clear.'
    }

    retryButton.disabled = state.taps === 0
    draw()
  }

  function step(now: number): void {
    for (const [bay, trip] of drives) {
      if (travelled(trip, now) >= trip.length) {
        drives.delete(bay)
        reach(bay, now)
      }
    }

    departures = departures.filter((trip) => travelled(trip, now) < trip.length)

    for (const [id, began] of shakes) {
      if (now - began >= SHAKE_MS) {
        shakes.delete(id)
      }
    }

    if (drives.size === 0 && departures.length === 0 && shakes.size === 0) {
      animating = false
      render()
      return
    }

    render()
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

  // The vehicle in this bay has got there: passengers board, and full vehicles leave.
  function reach(bay: number, now: number): void {
    const arrived = arrive(state, bay)
    state = arrived.state

    if (!prefersReducedMotion()) {
      for (const departure of arrived.departed) {
        departures.push(trip(departure.vehicle, departPath(departure.bay, layout), now))
      }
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
