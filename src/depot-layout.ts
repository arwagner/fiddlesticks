// Where everything in Depot sits in whatever room the page gives (no DOM), and the roads vehicles drive.
// depot.ts draws from this and hit-tests against it.
//
// The board comes in two shapes, and takes whichever lets it draw bigger:
// - tall, for a phone: from the top, the queue winding back and forth, the bays side by side, then the lot
//   with a road around it;
// - wide, for a bigger screen: the lot with its road on the left, the top road running on to the right, the
//   bays hanging off it and the queue winding below them.
// A vehicle drives straight off the lot onto the road, round to the top, and into its bay from above.
import { cellsOf, LENGTH, SEATS, type Facing, type Vehicle } from './depot-logic'

export type Point = { x: number; y: number }
export type Rect = { x: number; y: number; w: number; h: number }
export type Room = { width: number; height: number }
export type Shape = 'tall' | 'wide'

// Sizes in cells.
const ROAD = 1.4
const MARGIN = 0.4
const BAY_W = 1.3
const BAY_GAP = 0.35
const BAY_H = LENGTH.bus + 0.5
const DOT = 0.42 // a passenger's diameter
const DOT_STEP = 0.56

const MIN_CELL = 22
const MAX_CELL = 52

export type Layout = {
  shape: Shape
  size: number
  bays: number
  cell: number
  width: number
  height: number
  perRow: number // passengers in one row of the queue
  queueLeft: number // the left edge of a row of the queue
  queueFront: number // the centre of the front row
  rowStep: number // from one row of the queue to the one behind it: up in the tall shape, down in the wide
  baysLeft: number
  bayTop: number
  lot: Rect
  roads: Rect[] // the ring round the lot, and in the wide shape the top road on to the bays
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value))
}

function baysWidth(bays: number): number {
  return bays * BAY_W + (bays - 1) * BAY_GAP
}

// A shape laid out in cells, before the cell size is known.
type Plan = {
  shape: Shape
  across: number
  down: number
  perRow: number
  queueLeft: number
  queueFront: number
  rowStep: number
  baysLeft: number
  bayTop: number
  lot: Rect
  roads: Rect[]
}

function rowsFor(passengers: number, perRow: number): number {
  return Math.max(1, Math.ceil(passengers / perRow))
}

function tallPlan(size: number, bays: number, passengers: number): Plan {
  const across = size + 2 * ROAD + 2 * MARGIN
  const perRow = Math.max(1, Math.floor((across - 2 * MARGIN) / DOT_STEP))
  const rows = rowsFor(passengers, perRow)
  const bayTop = MARGIN + rows * DOT_STEP + MARGIN
  const lot = { x: MARGIN + ROAD, y: bayTop + BAY_H + ROAD, w: size, h: size }

  return {
    shape: 'tall',
    across,
    down: lot.y + size + ROAD + MARGIN,
    perRow,
    queueLeft: (across - perRow * DOT_STEP) / 2,
    queueFront: MARGIN + (rows - 0.5) * DOT_STEP,
    rowStep: -DOT_STEP,
    baysLeft: (across - baysWidth(bays)) / 2,
    bayTop,
    lot,
    roads: [{ x: MARGIN, y: lot.y - ROAD, w: size + 2 * ROAD, h: size + 2 * ROAD }],
  }
}

// The queue is made as wide as it must be to fit below the bays in the height of the lot and its road.
function widePlan(size: number, bays: number, passengers: number): Plan {
  const lot = { x: MARGIN + ROAD, y: MARGIN + ROAD, w: size, h: size }
  const ring = { x: MARGIN, y: MARGIN, w: size + 2 * ROAD, h: size + 2 * ROAD }
  const panelLeft = ring.x + ring.w + MARGIN
  const fitRows = Math.max(1, Math.floor((size + ROAD - BAY_H - MARGIN) / DOT_STEP))
  const perRow = Math.max(Math.floor(baysWidth(bays) / DOT_STEP), Math.ceil(passengers / fitRows))
  const rows = rowsFor(passengers, perRow)
  const panel = Math.max(baysWidth(bays), perRow * DOT_STEP)
  const across = panelLeft + panel + MARGIN
  const bayTop = lot.y
  const queueTop = bayTop + BAY_H + MARGIN

  return {
    shape: 'wide',
    across,
    down: Math.max(ring.y + ring.h, queueTop + rows * DOT_STEP) + MARGIN,
    perRow,
    queueLeft: panelLeft + (panel - perRow * DOT_STEP) / 2,
    queueFront: queueTop + DOT_STEP / 2,
    rowStep: DOT_STEP,
    baysLeft: panelLeft + (panel - baysWidth(bays)) / 2,
    bayTop,
    lot,
    roads: [ring, { x: ring.x + ring.w - ROAD, y: ring.y, w: across - (ring.x + ring.w - ROAD), h: ROAD }],
  }
}

function widthCell(plan: Plan, room: Room): number {
  return clamp(room.width / plan.across, MIN_CELL, MAX_CELL)
}

function fittedCell(plan: Plan, room: Room): number {
  return Math.min(widthCell(plan, room), clamp(room.height / plan.down, MIN_CELL, MAX_CELL))
}

function scaled(rect: Rect, cell: number): Rect {
  return { x: rect.x * cell, y: rect.y * cell, w: rect.w * cell, h: rect.h * cell }
}

// `passengers` is the queue's length at the deal, so the board keeps its size as the queue shortens. The wide
// shape is taken when it would fit the room drawn bigger than the tall one. Otherwise the board is tall and as
// wide as the room, however far down it runs: on a phone, scrolling beats vehicles too small to tap.
export function depotLayout(size: number, bays: number, passengers: number, room: Room): Layout {
  const tall = tallPlan(size, bays, passengers)
  const wide = widePlan(size, bays, passengers)
  const plan = fittedCell(wide, room) > fittedCell(tall, room) ? wide : tall
  const cell = plan === wide ? fittedCell(wide, room) : widthCell(tall, room)

  return {
    shape: plan.shape,
    size,
    bays,
    cell,
    width: plan.across * cell,
    height: plan.down * cell,
    perRow: plan.perRow,
    queueLeft: plan.queueLeft * cell,
    queueFront: plan.queueFront * cell,
    rowStep: plan.rowStep * cell,
    baysLeft: plan.baysLeft * cell,
    bayTop: plan.bayTop * cell,
    lot: scaled(plan.lot, cell),
    roads: plan.roads.map((road) => scaled(road, cell)),
  }
}

export function bayRect(index: number, layout: Layout): Rect {
  const w = BAY_W * layout.cell
  const gap = BAY_GAP * layout.cell

  return { x: layout.baysLeft + index * (w + gap), y: layout.bayTop, w, h: BAY_H * layout.cell }
}

// Where the passenger this far back from the front stands. The front row runs left to right beside the bays;
// each row behind it, further from them, turns back the other way.
export function passengerPoint(place: number, layout: Layout): Point {
  const step = DOT_STEP * layout.cell
  const row = Math.floor(place / layout.perRow)
  const along = place % layout.perRow
  const column = row % 2 === 0 ? along : layout.perRow - 1 - along

  return {
    x: layout.queueLeft + (column + 0.5) * step,
    y: layout.queueFront + row * layout.rowStep,
  }
}

export function passengerRadius(layout: Layout): number {
  return (DOT / 2) * layout.cell
}

// The rectangle the vehicle covers on the lot.
export function vehicleRect(vehicle: Vehicle, layout: Layout): Rect {
  const cells = cellsOf(vehicle)
  const first = cells[0]
  const last = cells[cells.length - 1]

  return {
    x: layout.lot.x + first.column * layout.cell,
    y: layout.lot.y + first.row * layout.cell,
    w: (last.column - first.column + 1) * layout.cell,
    h: (last.row - first.row + 1) * layout.cell,
  }
}

function centre(rect: Rect): Point {
  return { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 }
}

export function vehicleAt(point: Point, lot: Vehicle[], layout: Layout): number | null {
  const hit = lot.find((vehicle) => {
    const rect = vehicleRect(vehicle, layout)

    return point.x >= rect.x && point.x <= rect.x + rect.w && point.y >= rect.y && point.y <= rect.y + rect.h
  })

  return hit ? hit.id : null
}

// The middle of the road on each side of the lot.
function road(layout: Layout): { top: number; bottom: number; left: number; right: number } {
  const half = (ROAD / 2) * layout.cell

  return {
    top: layout.lot.y - half,
    bottom: layout.lot.y + layout.lot.h + half,
    left: layout.lot.x - half,
    right: layout.lot.x + layout.lot.w + half,
  }
}

// The road from the vehicle's place on the lot to the middle of its bay, as the points its centre passes.
export function drivePath(vehicle: Vehicle, bay: number, layout: Layout): Point[] {
  const start = centre(vehicleRect(vehicle, layout))
  const ring = road(layout)
  const bayCentre = centre(bayRect(bay, layout))
  const toBay = [
    { x: bayCentre.x, y: ring.top },
    { x: bayCentre.x, y: bayCentre.y },
  ]
  const exits: Record<Facing, Point[]> = {
    up: [{ x: start.x, y: ring.top }],
    left: [
      { x: ring.left, y: start.y },
      { x: ring.left, y: ring.top },
    ],
    right: [
      { x: ring.right, y: start.y },
      { x: ring.right, y: ring.top },
    ],
    down: [],
  }
  const side = bayCentre.x < layout.lot.x + layout.lot.w / 2 ? ring.left : ring.right
  exits.down = [
    { x: start.x, y: ring.bottom },
    { x: side, y: ring.bottom },
    { x: side, y: ring.top },
  ]

  return withoutRepeats([start, ...exits[vehicle.facing], ...toBay])
}

// Out of the bay, back onto the road, and off the right side of the board.
export function departPath(bay: number, layout: Layout): Point[] {
  const bayCentre = centre(bayRect(bay, layout))
  const top = road(layout).top

  return [bayCentre, { x: bayCentre.x, y: top }, { x: layout.width + LENGTH.bus * layout.cell, y: top }]
}

function withoutRepeats(points: Point[]): Point[] {
  return points.filter(
    (point, index) => index === 0 || point.x !== points[index - 1].x || point.y !== points[index - 1].y,
  )
}

export function pathLength(path: Point[]): number {
  let total = 0

  for (let index = 1; index < path.length; index += 1) {
    total += Math.hypot(path[index].x - path[index - 1].x, path[index].y - path[index - 1].y)
  }

  return total
}

// Where the centre is after `distance` along the path, and the way it is heading: 0 is up, clockwise in
// radians.
export function pointAlong(path: Point[], distance: number): Point & { heading: number } {
  let left = Math.max(0, distance)

  for (let index = 1; index < path.length; index += 1) {
    const from = path[index - 1]
    const to = path[index]
    const length = Math.hypot(to.x - from.x, to.y - from.y)
    const heading = Math.atan2(to.x - from.x, from.y - to.y)

    if (left <= length || index === path.length - 1) {
      const t = length === 0 ? 1 : Math.min(1, left / length)

      return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t, heading }
    }

    left -= length
  }

  return { ...path[0], heading: 0 }
}

export function headingOf(facing: Facing): number {
  return { up: 0, right: Math.PI / 2, down: Math.PI, left: -Math.PI / 2 }[facing]
}

// A vehicle's size when it is drawn heading up: one cell wide, its length long, less a gap all round.
export function vehicleSize(vehicle: Vehicle, layout: Layout): { w: number; h: number } {
  return { w: layout.cell * 0.82, h: LENGTH[vehicle.kind] * layout.cell - layout.cell * 0.18 }
}

// Where a seat is, from the centre of a vehicle drawn heading up: two to a row, filled front to back.
export function seatOffset(vehicle: Vehicle, seat: number, layout: Layout): Point {
  const { w, h } = vehicleSize(vehicle, layout)
  const rows = SEATS[vehicle.kind] / 2
  const top = -h / 2 + layout.cell * 0.48
  const pitch = (h - layout.cell * 0.66) / rows

  return { x: (seat % 2 === 0 ? -1 : 1) * w * 0.2, y: top + Math.floor(seat / 2) * pitch + pitch / 2 }
}

export function seatRadius(layout: Layout): number {
  return layout.cell * 0.11
}

// Where a seat is on the board, for the vehicle waiting in this bay.
export function seatPoint(bay: number, vehicle: Vehicle, seat: number, layout: Layout): Point {
  const middle = centre(bayRect(bay, layout))
  const offset = seatOffset(vehicle, seat, layout)

  return { x: middle.x + offset.x, y: middle.y + offset.y }
}
