import {
  newGame,
  steps,
  refusalOf,
  spoolForNeedle,
  STITCHES,
  type DealOptions,
  type GameState,
  type Hooked,
} from './skein-logic'
import {
  skeinLayout,
  stitchPoint,
  stitchStep,
  ringPoint,
  needlePoint,
  spindleRect,
  laneRect,
  laneSpoolRect,
  spindleSpoolRect,
  laneAt,
  type Layout,
  type Point,
  type Rect,
} from './skein-layout'
import { SAND } from './palette'

const TRACK_FILL = '#2a2f55'
const TRACK_EDGE = 'rgba(200, 205, 255, 0.35)'
const ARROW = 'rgba(200, 205, 255, 0.28)'
const LANE_FILL = 'rgba(0, 0, 0, 0.28)'
const SPINDLE_LINE = 'rgba(200, 205, 255, 0.45)'
const FLANGE = '#d9c7a4'
const PIP_EMPTY = 'rgba(0, 0, 0, 0.4)'
const PIP_WOUND = '#fff6e0'
const NEEDLE = '#e8ecf5'

// How long the board takes over each step of a hook: the spool going up to its spindle, one stitch winding, and
// a stitch that fills its spool, which then lifts away.
const HOOK_MS = 240
const WIND_MS = 55
const FILL_MS = 260
const SHAKE_MS = 280

// Space kept under the board for the page's own padding.
const BELOW_BOARD = 32

const PROMPT = 'Tap a lane to hook its top spool.'

function prefersReducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
}

function colorOf(color: number): string {
  return SAND[color % SAND.length]
}

function lerp(from: number, to: number, t: number): number {
  return from + (to - from) * t
}

function easeInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t)
}

// Where a spool is drawn in this state: on its spindle, in its lane, or nowhere once it has filled and gone.
function spoolRectIn(state: GameState, id: number, layout: Layout): Rect | null {
  const spindle = state.hooked.findIndex((entry) => entry.spool.id === id)

  if (spindle !== -1) {
    return spindleSpoolRect(spindle, layout)
  }

  for (const [lane, spools] of state.lanes.entries()) {
    const place = spools.findIndex((spool) => spool.id === id)

    if (place !== -1) {
      return laneSpoolRect(lane, place, layout)
    }
  }

  return null
}

// The hooked spool the step from one state to the next winds a stitch onto, or null for a hook.
function woundOnto(from: GameState, to: GameState): Hooked | null {
  return to.ring.length < from.ring.length ? spoolForNeedle(from) : null
}

function durationOf(from: GameState, to: GameState): number {
  const onto = woundOnto(from, to)

  if (!onto) {
    return HOOK_MS
  }

  return onto.wound + 1 === STITCHES ? FILL_MS : WIND_MS
}

export function setupSkein(
  container: HTMLElement,
  options: Partial<DealOptions> = {},
  createGame: (options: Partial<DealOptions>) => GameState = newGame,
): void {
  container.innerHTML = `
    <div class="skein">
      <div class="skein-toolbar">
        <button id="skein-new" type="button">New puzzle</button>
        <button id="skein-retry" type="button">Retry</button>
        <p id="skein-status" aria-live="polite"></p>
      </div>
      <p id="skein-note" class="skein-note" aria-live="polite"></p>
      <canvas id="skein-canvas" aria-label="Skein: the ring of stitches, the spindles and the lanes of spools"></canvas>
    </div>
  `

  const canvasElement = container.querySelector<HTMLCanvasElement>('#skein-canvas')
  const statusElement = container.querySelector<HTMLParagraphElement>('#skein-status')
  const noteElement = container.querySelector<HTMLParagraphElement>('#skein-note')
  const newButtonElement = container.querySelector<HTMLButtonElement>('#skein-new')
  const retryButtonElement = container.querySelector<HTMLButtonElement>('#skein-retry')

  if (!canvasElement || !statusElement || !noteElement || !newButtonElement || !retryButtonElement) {
    throw new Error('Skein UI elements are missing')
  }

  const context = canvasElement.getContext('2d')

  if (!context) {
    throw new Error('2D canvas context is not available')
  }

  const canvas = canvasElement
  const status = statusElement
  const note = noteElement
  const retryButton = retryButtonElement
  const ctx = context

  let start = createGame(options)
  // The board shows `shown`, on its way to the first of `pending`; the rules are already at the last of them.
  let shown = start
  let pending: GameState[] = []
  let began = 0 // when the board set off from `shown`
  let shakes = new Map<number, number>() // lane to when the shake began
  let animating = false
  let layout: Layout = layoutFor()

  function latest(): GameState {
    return pending.at(-1) ?? shown
  }

  // The room is the container's width and the height left in the window below the canvas's top, so the whole
  // board shows without scrolling when there is space for it.
  function layoutFor(): Layout {
    const top = canvas.getBoundingClientRect().top + window.scrollY
    const room = {
      width: Math.max(280, container.clientWidth - 16),
      height: Math.max(280, window.innerHeight - top - BELOW_BOARD),
    }
    const depth = Math.max(1, ...start.lanes.map((lane) => lane.length))

    return skeinLayout(start.lanes.length, depth, start.spindles, start.ring.length, room)
  }

  function updateCanvasSize(): void {
    layout = layoutFor()
    const width = Math.ceil(layout.width)
    const height = Math.ceil(layout.height)

    // Assigning either one wipes the canvas, so only do it on a real change: this runs every frame.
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
    ctx.roundRect(x, y, w, h, radius)
  }

  function drawRing(): void {
    const { ring, corner, track } = layout

    ctx.lineWidth = track
    ctx.strokeStyle = TRACK_FILL
    roundedRect(ring.x, ring.y, ring.w, ring.h, corner)
    ctx.stroke()

    ctx.lineWidth = 1.5
    ctx.strokeStyle = TRACK_EDGE

    for (const grow of [track / 2, -track / 2]) {
      roundedRect(ring.x - grow, ring.y - grow, ring.w + 2 * grow, ring.h + 2 * grow, corner + grow)
      ctx.stroke()
    }

    // Arrows just inside the ring, the way it turns.
    const size = layout.unit * 0.13
    for (const distance of layout.arrows) {
      const at = ringPoint(distance, layout)
      const inward = at.heading + Math.PI / 2
      const x = at.x + Math.cos(inward) * (track / 2 + layout.unit * 0.25)
      const y = at.y + Math.sin(inward) * (track / 2 + layout.unit * 0.25)

      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(at.heading)
      ctx.fillStyle = ARROW
      ctx.beginPath()
      ctx.moveTo(size, 0)
      ctx.lineTo(-size, -size)
      ctx.lineTo(-size, size)
      ctx.closePath()
      ctx.fill()
      ctx.restore()
    }
  }

  // One stitch across the track: a block of its color, with a V of darker yarn pointing the way the ring turns
  // when there is room for it.
  function drawStitch(at: { x: number; y: number; heading: number }, color: number, alpha: number): void {
    const long = stitchStep(layout) * 0.92
    const wide = layout.track * 0.84

    ctx.save()
    ctx.globalAlpha = alpha
    ctx.translate(at.x, at.y)
    ctx.rotate(at.heading)
    ctx.fillStyle = colorOf(color)
    ctx.fillRect(-long / 2, -wide / 2, long, wide)

    // Too thin a stitch shows its V only as a blur.
    if (long < 5) {
      ctx.restore()
      return
    }

    ctx.strokeStyle = 'rgba(0, 0, 0, 0.28)'
    ctx.lineWidth = Math.max(1, long * 0.22)
    ctx.beginPath()
    ctx.moveTo(-long * 0.3, -wide * 0.4)
    ctx.lineTo(long * 0.3, 0)
    ctx.lineTo(-long * 0.3, wide * 0.4)
    ctx.stroke()
    ctx.restore()
  }

  function drawStitches(state: GameState, turned: number): void {
    // The far end first, so the stitch at the needle is drawn on top.
    for (let place = state.ring.length - 1; place >= 0; place -= 1) {
      const fading = place === 0 && turned > 0
      drawStitch(stitchPoint(place, turned, layout), state.ring[place], fading ? 1 - turned : 1)
    }
  }

  // Away from the ring, square to the track at the needle: down in the tall shape, right in the wide.
  function outward(): number {
    return needlePoint(layout).heading - Math.PI / 2
  }

  function drawNeedle(): void {
    const needle = needlePoint(layout)
    // Just outside the track, pointing at the stitch it takes, so it hides none of the ring's colors.
    const tip = layout.track / 2 + 2
    const reach = layout.unit * 0.3

    ctx.save()
    ctx.translate(needle.x, needle.y)
    ctx.rotate(outward())
    ctx.strokeStyle = NEEDLE
    ctx.lineWidth = 2.5
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(tip + 5, -5)
    ctx.lineTo(tip, 0)
    ctx.lineTo(tip + 5, 5)
    ctx.moveTo(tip, 0)
    ctx.lineTo(tip + reach, 0)
    ctx.stroke()
    ctx.restore()
  }

  function drawThread(to: Rect, color: number): void {
    const needle = needlePoint(layout)
    const away = layout.track / 2 + 2 + layout.unit * 0.3

    ctx.strokeStyle = colorOf(color)
    ctx.lineWidth = 2.5
    ctx.beginPath()
    ctx.moveTo(needle.x + Math.cos(outward()) * away, needle.y + Math.sin(outward()) * away)
    ctx.lineTo(to.x + to.w / 2, to.y + to.h / 2)
    ctx.stroke()
  }

  function drawSpindles(): void {
    ctx.save()
    ctx.strokeStyle = SPINDLE_LINE
    ctx.lineWidth = 2
    ctx.setLineDash([6, 5])

    for (let spindle = 0; spindle < layout.spindles; spindle += 1) {
      const rect = spindleRect(spindle, layout)
      roundedRect(rect.x, rect.y, rect.w, rect.h, layout.unit * 0.15)
      ctx.stroke()
    }

    ctx.restore()
  }

  function drawLanes(now: number): void {
    ctx.fillStyle = LANE_FILL

    for (let lane = 0; lane < layout.lanes; lane += 1) {
      const rect = laneRect(lane, layout)
      roundedRect(rect.x + shakeOffset(lane, now), rect.y - layout.unit * 0.08, rect.w, rect.h + layout.unit * 0.16, 8)
      ctx.fill()
    }
  }

  // A spool lying across: wooden flanges at each end, yarn of its color wound between them. On a spindle, pips
  // underneath count the stitches wound onto it.
  function drawSpool(rect: Rect, color: number, wound: number | null, alpha: number): void {
    const flange = rect.w * 0.09

    ctx.save()
    ctx.globalAlpha = alpha
    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)'
    roundedRect(rect.x + 1.5, rect.y + 2.5, rect.w, rect.h, rect.h * 0.2)
    ctx.fill()

    ctx.fillStyle = colorOf(color)
    roundedRect(rect.x + flange, rect.y + rect.h * 0.08, rect.w - 2 * flange, rect.h * 0.84, rect.h * 0.12)
    ctx.fill()

    ctx.strokeStyle = 'rgba(0, 0, 0, 0.18)'
    ctx.lineWidth = 1.5

    for (let line = 1; line < 6; line += 1) {
      const x = rect.x + flange + ((rect.w - 2 * flange) * line) / 6
      ctx.beginPath()
      ctx.moveTo(x - rect.h * 0.12, rect.y + rect.h * 0.12)
      ctx.lineTo(x + rect.h * 0.12, rect.y + rect.h * 0.88)
      ctx.stroke()
    }

    ctx.fillStyle = FLANGE
    roundedRect(rect.x, rect.y, flange, rect.h, flange * 0.4)
    ctx.fill()
    roundedRect(rect.x + rect.w - flange, rect.y, flange, rect.h, flange * 0.4)
    ctx.fill()

    if (wound !== null) {
      const radius = Math.max(1.5, layout.unit * 0.04)
      const gap = (rect.w - 2 * flange) / STITCHES

      for (let pip = 0; pip < STITCHES; pip += 1) {
        ctx.fillStyle = pip < wound ? PIP_WOUND : PIP_EMPTY
        ctx.beginPath()
        ctx.arc(rect.x + flange + gap * (pip + 0.5), rect.y + rect.h + radius * 2.4, radius, 0, Math.PI * 2)
        ctx.fill()
      }
    }

    ctx.restore()
  }

  function shakeOffset(lane: number, now: number): number {
    const shook = shakes.get(lane)

    if (shook === undefined) {
      return 0
    }

    const t = (now - shook) / SHAKE_MS

    return t >= 1 ? 0 : Math.sin(t * Math.PI * 6) * (1 - t) * layout.unit * 0.1
  }

  // Every spool where it is between `from` and `to`, `t` of the way: sliding from its lane to its spindle, along
  // the spindles, or lifting away once it is full.
  function drawSpools(from: GameState, to: GameState, t: number, now: number): void {
    const eased = easeInOut(t)
    const wound = new Map((t < 0.5 ? from : to).hooked.map((entry) => [entry.spool.id, entry.wound]))
    const spools = [...from.hooked.map((entry) => entry.spool), ...from.lanes.flat()]

    for (const spool of spools) {
      const a = spoolRectIn(from, spool.id, layout)!
      const b = spoolRectIn(to, spool.id, layout)
      const lane = from.lanes.findIndex((spools) => spools.includes(spool))
      const shake = lane === -1 ? 0 : shakeOffset(lane, now)

      if (b === null) {
        drawSpool({ ...a, y: a.y - eased * layout.unit * 0.6 }, spool.color, STITCHES, 1 - eased)
      } else {
        const rect = { x: lerp(a.x, b.x, eased) + shake, y: lerp(a.y, b.y, eased), w: a.w, h: a.h }
        drawSpool(rect, spool.color, wound.get(spool.id) ?? (lane === -1 ? 0 : null), 1)
      }
    }
  }

  function draw(now = performance.now()): void {
    updateCanvasSize()
    ctx.clearRect(0, 0, canvas.width, canvas.height)

    const to = pending[0] ?? shown
    const t = pending.length === 0 ? 0 : Math.min(1, (now - began) / durationOf(shown, to))
    const onto = pending.length === 0 ? null : woundOnto(shown, to)

    drawRing()
    drawStitches(shown, onto ? t : 0)
    drawSpindles()
    drawLanes(now)

    if (onto) {
      drawThread(spoolRectIn(shown, onto.spool.id, layout)!, onto.spool.color)
    }

    drawNeedle()
    drawSpools(shown, to, t, now)
  }

  function render(now = performance.now()): void {
    const hooks = `${shown.hooks} ${shown.hooks === 1 ? 'hook' : 'hooks'}`
    // The end is told once the board has caught up with the rules.
    const outcome = pending.length === 0 ? shown.outcome : 'playing'

    status.textContent = outcome === 'solved' ? `Solved in ${hooks}.` : `Stitches: ${shown.ring.length}`
    status.classList.toggle('skein-status-won', outcome === 'solved')
    note.classList.toggle('skein-note-stuck', outcome === 'stuck')

    if (outcome === 'stuck') {
      note.textContent =
        'Stuck: no hooked spool takes the stitch at the needle, and no spool can be hooked. Retry or start a new puzzle.'
    } else if (outcome === 'solved') {
      note.textContent = 'Every stitch is wound off the ring.'
    }

    retryButton.disabled = latest().hooks === 0
    draw(now)
  }

  function frame(now: number): void {
    while (pending.length > 0 && now - began >= durationOf(shown, pending[0])) {
      began += durationOf(shown, pending[0])
      shown = pending.shift()!
    }

    for (const [lane, shook] of shakes) {
      if (now - shook >= SHAKE_MS) {
        shakes.delete(lane)
      }
    }

    render(now)

    if (pending.length === 0 && shakes.size === 0) {
      animating = false
      return
    }

    requestAnimationFrame(frame)
  }

  function animate(): void {
    if (!animating) {
      animating = true
      requestAnimationFrame(frame)
    }
  }

  function onPointerDown(event: PointerEvent): void {
    event.preventDefault()
    const lane = laneAt(canvasPointFromPointer(event), layout)

    if (lane === null) {
      return
    }

    const state = latest()
    const refusal = refusalOf(state, lane)

    if (refusal === 'over') {
      return
    }

    if (refusal !== null) {
      note.textContent = refusal === 'empty' ? 'That lane is empty.' : 'Every spindle is taken.'

      if (!prefersReducedMotion()) {
        shakes.set(lane, performance.now())
        animate()
      }

      return
    }

    note.textContent = PROMPT
    const next = steps(state, lane)

    if (prefersReducedMotion()) {
      shown = next.at(-1)!
      render()
      return
    }

    if (pending.length === 0) {
      began = performance.now()
    }

    pending.push(...next)
    render()
    animate()
  }

  function restart(game: GameState): void {
    start = game
    shown = game
    pending = []
    shakes = new Map()
    note.textContent = PROMPT
    render()
  }

  canvas.addEventListener('pointerdown', onPointerDown)
  newButtonElement.addEventListener('click', () => restart(createGame(options)))
  retryButton.addEventListener('click', () => restart(start))
  window.addEventListener('resize', () => draw())

  restart(start)
}
