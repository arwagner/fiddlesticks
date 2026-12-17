// Where everything in Skein sits in whatever room the page gives (no DOM). skein.ts draws from this and
// hit-tests against it.
//
// Two shapes, whichever fits the room with the bigger unit:
// - tall, for a phone: from the top, the ring, a rounded rectangle with the needle on its bottom side; the spindles side by side under the needle; then the lanes, side by side, their top
//   spools nearest the spindles. A ring with too many stitches to read whole is drawn bigger than the board,
//   and the board shows only the stretch round the needle, moved to the left: the bottom side, and the right
//   side the stitches to come run down.
// - wide, for a bigger screen: the ring on the left, as tall as the board, with the needle at the middle of its
//   right side; on the right the spindles above the lanes, as in the tall shape.
// Sizes are worked out in units of one lane's width, then scaled to fit.

export type Point = { x: number; y: number }
export type Rect = { x: number; y: number; w: number; h: number }
export type Room = { width: number; height: number }

// A point on the ring, and the direction the ring runs there (0 is to the right, clockwise is positive).
export type RingPoint = Point & { heading: number }

// Sizes in units.
const MARGIN = 0.3
const RING_H = 3.8
const CORNER = 1.1
const TRACK = 0.8
const GAP = 0.5
const WIDE_GAP = 1 // between the ring and the lanes in the wide shape, room for the needle and its thread
const SPINDLE_W = 1.5
const SPINDLE_H = 0.9
const SPINDLE_GAP = 0.3
const LANE_W = 0.8
const SPOOL_STEP = 0.62
const SPOOL_H = 0.52
const STITCH_LONG = 0.22 // the least length round the ring for one stitch in the tall shape
const RING_ASPECT = 1.5 // a ring drawn bigger than the tall board, wide for tall

const MIN_UNIT = 30
const MAX_UNIT = 80

export type Shape = 'tall' | 'wide'

export type Layout = {
  shape: Shape
  unit: number
  width: number
  height: number
  lanes: number
  depth: number
  spindles: number
  stitches: number // the ring's stitches at the start, one per place round it
  ring: Rect // the track's centre line
  corner: number
  track: number
  length: number // all the way round the ring
  needle: number // how far round the ring the needle is, from the top left
  arrows: number[] // how far round the ring each arrow showing the way it turns is
  spindleTop: number
  laneTop: number
  laneLeft: number
}

// The board's size in units, and the ring's box, for each shape.
type Plan = {
  shape: Shape
  across: number
  down: number
  ring: Rect
  needleX: number // in the tall shape, where along the board the needle is
  laneLeft: number
  spindleTop: number
}

// The tall ring is the board's width unless its stitches need more length than that, when it grows out past
// the board's top and left, its bottom right corner staying put.
function tallRing(lanes: number, stitches: number): Rect {
  const h = (stitches * STITCH_LONG) / (2 * (1 + RING_ASPECT))

  if (h <= RING_H) {
    return { x: MARGIN, y: MARGIN, w: lanes, h: RING_H }
  }

  const w = Math.max(lanes, h * RING_ASPECT)

  return { x: MARGIN + lanes - w, y: MARGIN + RING_H - h, w, h }
}

function tallPlan(lanes: number, depth: number, stitches: number): Plan {
  const ring = tallRing(lanes, stitches)
  const whole = ring.x === MARGIN

  return {
    shape: 'tall',
    across: lanes + 2 * MARGIN,
    down: MARGIN + RING_H + GAP + SPINDLE_H + GAP + depth * SPOOL_STEP + MARGIN,
    ring,
    // Over to the left on part of a ring, to show more of the stitches to come.
    needleX: MARGIN + lanes * (whole ? 0.5 : 0.25),
    laneLeft: MARGIN,
    spindleTop: MARGIN + RING_H + GAP,
  }
}

function widePlan(lanes: number, depth: number): Plan {
  const down = MARGIN + SPINDLE_H + GAP + depth * SPOOL_STEP + MARGIN
  const side = down - 2 * MARGIN

  return {
    shape: 'wide',
    across: MARGIN + side + WIDE_GAP + lanes + MARGIN,
    down,
    ring: { x: MARGIN, y: MARGIN, w: side, h: side },
    needleX: 0,
    laneLeft: MARGIN + side + WIDE_GAP,
    spindleTop: MARGIN,
  }
}

function fit(plan: Plan, room: Room): number {
  return Math.min(room.width / plan.across, room.height / plan.down)
}

export function skeinLayout(lanes: number, depth: number, spindles: number, stitches: number, room: Room): Layout {
  const tall = tallPlan(lanes, depth, stitches)
  const wide = widePlan(lanes, depth)
  const plan = fit(wide, room) > fit(tall, room) ? wide : tall
  const unit = Math.max(MIN_UNIT, Math.min(MAX_UNIT, fit(plan, room)))
  const track = TRACK * unit
  const ring = {
    x: plan.ring.x * unit + track / 2,
    y: plan.ring.y * unit + track / 2,
    w: plan.ring.w * unit - track,
    h: plan.ring.h * unit - track,
  }
  const corner = CORNER * unit
  const across = ring.w - 2 * corner
  const upDown = ring.h - 2 * corner
  const length = 2 * across + 2 * upDown + 2 * Math.PI * corner
  const arc = (Math.PI / 2) * corner
  // Round from the top left: the top side and a corner, then on to the middle of the right side, or on round
  // the right side and a second corner along the bottom to the needle's place on the board.
  const toBottom = across + 2 * arc + upDown
  const bottomRight = ring.x + ring.w - corner
  const needle = plan.shape === 'wide' ? across + arc + upDown / 2 : toBottom + bottomRight - plan.needleX * unit
  const whole = ring.x >= 0 && ring.y >= 0
  // A whole ring has one arrow on each side; a ring the board shows only part of, one either side of the
  // needle and one up the right side.
  const arrows = whole
    ? [0, 1, 2, 3].map((side) => (length / 4) * (side + 0.3))
    : [needle + 0.8 * unit, needle - 1.6 * unit, toBottom - arc - 1.2 * unit]
  const spindleTop = plan.spindleTop * unit

  return {
    shape: plan.shape,
    unit,
    width: plan.across * unit,
    height: plan.down * unit,
    lanes,
    depth,
    spindles,
    stitches,
    ring,
    corner,
    track,
    length,
    needle,
    arrows,
    spindleTop,
    laneTop: spindleTop + (SPINDLE_H + GAP) * unit,
    laneLeft: plan.laneLeft * unit,
  }
}

// The point `distance` round the ring, clockwise from the start of its top side, wrapping round.
export function ringPoint(distance: number, layout: Layout): RingPoint {
  const { ring, corner } = layout
  const across = ring.w - 2 * corner
  const upDown = ring.h - 2 * corner
  const arc = (Math.PI / 2) * corner
  let left = ((distance % layout.length) + layout.length) % layout.length

  // The sides and corners in order: a side runs straight from a start point; a corner turns about a centre.
  const pieces: (
    { kind: 'side'; length: number; from: Point; heading: number } | { kind: 'corner'; centre: Point; start: number }
  )[] = [
    { kind: 'side', length: across, from: { x: ring.x + corner, y: ring.y }, heading: 0 },
    { kind: 'corner', centre: { x: ring.x + ring.w - corner, y: ring.y + corner }, start: -Math.PI / 2 },
    { kind: 'side', length: upDown, from: { x: ring.x + ring.w, y: ring.y + corner }, heading: Math.PI / 2 },
    { kind: 'corner', centre: { x: ring.x + ring.w - corner, y: ring.y + ring.h - corner }, start: 0 },
    { kind: 'side', length: across, from: { x: ring.x + ring.w - corner, y: ring.y + ring.h }, heading: Math.PI },
    { kind: 'corner', centre: { x: ring.x + corner, y: ring.y + ring.h - corner }, start: Math.PI / 2 },
    { kind: 'side', length: upDown, from: { x: ring.x, y: ring.y + ring.h - corner }, heading: -Math.PI / 2 },
    { kind: 'corner', centre: { x: ring.x + corner, y: ring.y + corner }, start: Math.PI },
  ]

  for (const piece of pieces) {
    const span = piece.kind === 'side' ? piece.length : arc

    if (left <= span) {
      if (piece.kind === 'side') {
        return {
          x: piece.from.x + Math.cos(piece.heading) * left,
          y: piece.from.y + Math.sin(piece.heading) * left,
          heading: piece.heading,
        }
      }

      const angle = piece.start + left / corner

      return {
        x: piece.centre.x + Math.cos(angle) * corner,
        y: piece.centre.y + Math.sin(angle) * corner,
        heading: angle + Math.PI / 2,
      }
    }

    left -= span
  }

  return ringPoint(0, layout)
}

// How far one stitch is from the next round the ring.
export function stitchStep(layout: Layout): number {
  return layout.length / layout.stitches
}

// Where the stitch `place` stitches back from the needle sits, with the ring turned on by `turned` places. The
// ring runs clockwise, so the stitches still to come lie anticlockwise of the needle.
export function stitchPoint(place: number, turned: number, layout: Layout): RingPoint {
  return ringPoint(layout.needle - (place - turned) * stitchStep(layout), layout)
}

export function needlePoint(layout: Layout): RingPoint {
  return ringPoint(layout.needle, layout)
}

export function spindleRect(spindle: number, layout: Layout): Rect {
  const { unit } = layout
  const all = layout.spindles * SPINDLE_W + (layout.spindles - 1) * SPINDLE_GAP

  // Centred over the lanes.
  return {
    x: layout.laneLeft + ((layout.lanes - all) * unit) / 2 + spindle * (SPINDLE_W + SPINDLE_GAP) * unit,
    y: layout.spindleTop,
    w: SPINDLE_W * unit,
    h: SPINDLE_H * unit,
  }
}

export function laneRect(lane: number, layout: Layout): Rect {
  const { unit } = layout

  return {
    x: layout.laneLeft + (lane + (1 - LANE_W) / 2) * unit,
    y: layout.laneTop,
    w: LANE_W * unit,
    h: layout.depth * SPOOL_STEP * unit,
  }
}

// A spool `place` spools down a lane, the top one at place 0.
export function laneSpoolRect(lane: number, place: number, layout: Layout): Rect {
  const rect = laneRect(lane, layout)
  const { unit } = layout

  return {
    x: rect.x + rect.w * 0.08,
    y: rect.y + (place * SPOOL_STEP + (SPOOL_STEP - SPOOL_H) / 2) * unit,
    w: rect.w * 0.84,
    h: SPOOL_H * unit,
  }
}

// A spool on a spindle, as wide as one in a lane so it reads as the same spool.
export function spindleSpoolRect(spindle: number, layout: Layout): Rect {
  const rect = spindleRect(spindle, layout)
  const w = LANE_W * 0.84 * layout.unit
  const h = SPOOL_H * layout.unit

  return { x: rect.x + (rect.w - w) / 2, y: rect.y + (rect.h - h) / 2 - layout.unit * 0.06, w, h }
}

// The lane whose column the point is in, from just above the lanes down; null anywhere else.
export function laneAt(point: Point, layout: Layout): number | null {
  const { unit } = layout

  if (point.y < layout.laneTop - GAP * unit * 0.5 || point.y > layout.height) {
    return null
  }

  const lane = Math.floor((point.x - layout.laneLeft) / unit)

  return lane >= 0 && lane < layout.lanes ? lane : null
}
