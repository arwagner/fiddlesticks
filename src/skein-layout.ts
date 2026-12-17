// Where everything in Skein sits in whatever room the page gives (no DOM). skein.ts draws from this and
// hit-tests against it.
//
// From the top: the ring, a rounded rectangle with the needle at the middle of its bottom side; the spindles
// side by side under the needle; then the lanes, side by side, their top spools nearest the spindles.
// Sizes are worked out in units of one lane's width, then scaled to fit.

export type Point = { x: number; y: number }
export type Rect = { x: number; y: number; w: number; h: number }
export type Room = { width: number; height: number }

// A point on the ring, and the direction the ring runs there (0 is to the right, clockwise is positive).
export type RingPoint = Point & { heading: number }

// Sizes in units.
const MARGIN = 0.3
const RING_H = 3.2
const CORNER = 0.9
const TRACK = 0.42
const GAP = 0.5
const SPINDLE_W = 1.5
const SPINDLE_H = 0.9
const SPINDLE_GAP = 0.3
const LANE_W = 0.8
const SPOOL_STEP = 0.62
const SPOOL_H = 0.52

const MIN_UNIT = 30
const MAX_UNIT = 80

export type Layout = {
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
  spindleTop: number
  laneTop: number
}

function down(depth: number): number {
  return MARGIN + RING_H + GAP + SPINDLE_H + GAP + depth * SPOOL_STEP + MARGIN
}

export function skeinLayout(lanes: number, depth: number, spindles: number, stitches: number, room: Room): Layout {
  const across = lanes + 2 * MARGIN
  const unit = Math.max(MIN_UNIT, Math.min(MAX_UNIT, room.width / across, room.height / down(depth)))
  const track = TRACK * unit
  const ring = {
    x: MARGIN * unit + track / 2,
    y: MARGIN * unit + track / 2,
    w: lanes * unit - track,
    h: RING_H * unit - track,
  }
  const corner = CORNER * unit
  const straight = 2 * (ring.w - 2 * corner) + 2 * (ring.h - 2 * corner)
  const length = straight + 2 * Math.PI * corner
  const needle = ring.w - 2 * corner + Math.PI * corner + (ring.h - 2 * corner) + (ring.w - 2 * corner) / 2
  const spindleTop = (MARGIN + RING_H + GAP) * unit

  return {
    unit,
    width: across * unit,
    height: down(depth) * unit,
    lanes,
    depth,
    spindles,
    stitches,
    ring,
    corner,
    track,
    length,
    needle,
    spindleTop,
    laneTop: spindleTop + (SPINDLE_H + GAP) * unit,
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

export function needlePoint(layout: Layout): Point {
  return ringPoint(layout.needle, layout)
}

export function spindleRect(spindle: number, layout: Layout): Rect {
  const { unit } = layout
  const all = layout.spindles * SPINDLE_W + (layout.spindles - 1) * SPINDLE_GAP

  return {
    x: (layout.width - all * unit) / 2 + spindle * (SPINDLE_W + SPINDLE_GAP) * unit,
    y: layout.spindleTop,
    w: SPINDLE_W * unit,
    h: SPINDLE_H * unit,
  }
}

export function laneRect(lane: number, layout: Layout): Rect {
  const { unit } = layout

  return {
    x: (MARGIN + lane + (1 - LANE_W) / 2) * unit,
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

  const lane = Math.floor((point.x - MARGIN * unit) / unit)

  return lane >= 0 && lane < layout.lanes ? lane : null
}
