import { test, expect } from 'vitest'
import {
  skeinLayout,
  ringPoint,
  stitchPoint,
  needlePoint,
  stitchStep,
  spindleRect,
  laneRect,
  laneSpoolRect,
  laneAt,
} from './skein-layout'

const layout = skeinLayout(6, 4, 3, 144, { width: 400, height: Infinity })

test('the board fits the width it is given, the ring above the spindles and the spindles above the lanes', () => {
  expect(layout.width).toBeCloseTo(400)
  expect(layout.ring.y + layout.ring.h).toBeLessThan(spindleRect(0, layout).y)
  expect(spindleRect(0, layout).y + spindleRect(0, layout).h).toBeLessThan(laneRect(0, layout).y)
  expect(laneRect(0, layout).y + laneRect(0, layout).h).toBeLessThan(layout.height)
})

test('a short window shrinks the board to fit inside it', () => {
  const short = skeinLayout(6, 4, 3, 144, { width: 400, height: 300 })

  expect(short.height).toBeLessThanOrEqual(300)
  expect(short.width).toBeLessThan(400.01)
})

test('a ring with few stitches shows whole, the needle at the middle of its bottom side, running right to left', () => {
  const few = skeinLayout(6, 4, 3, 36, { width: 400, height: Infinity })
  const needle = needlePoint(few)

  expect(few.ring.x).toBeGreaterThan(0)
  expect(few.ring.y).toBeGreaterThan(0)
  expect(needle.x).toBeCloseTo(few.ring.x + few.ring.w / 2)
  expect(needle.y).toBeCloseTo(few.ring.y + few.ring.h)
  expect(Math.cos(needle.heading)).toBeCloseTo(-1)
})

test('a ring with many stitches grows past the board’s top and left, the needle left of the middle', () => {
  const needle = needlePoint(layout)

  expect(layout.ring.x).toBeLessThan(0)
  expect(layout.ring.y).toBeLessThan(0)
  expect(layout.ring.x + layout.ring.w).toBeLessThan(layout.width)
  expect(needle.x).toBeLessThan(layout.width / 2)
  expect(needle.y).toBeCloseTo(layout.ring.y + layout.ring.h)
  expect(Math.cos(needle.heading)).toBeCloseTo(-1)
})

test('the arrows on part of a ring are all on the board', () => {
  for (const distance of layout.arrows) {
    const at = ringPoint(distance, layout)

    expect(at.x).toBeGreaterThan(0)
    expect(at.x).toBeLessThan(layout.width)
    expect(at.y).toBeGreaterThan(0)
  }
})

test('going all the way round the ring comes back to the start', () => {
  const start = ringPoint(0, layout)
  const round = ringPoint(layout.length, layout)

  expect(round.x).toBeCloseTo(start.x)
  expect(round.y).toBeCloseTo(start.y)
})

test('the ring is a closed loop with no jumps: each step round moves about the same short way', () => {
  const step = layout.length / 400

  for (let at = 0; at < 400; at += 1) {
    const here = ringPoint(at * step, layout)
    const next = ringPoint((at + 1) * step, layout)

    expect(Math.hypot(next.x - here.x, next.y - here.y)).toBeLessThan(step * 1.01)
    expect(Math.hypot(next.x - here.x, next.y - here.y)).toBeGreaterThan(step * 0.9)
  }
})

test('the stitches to come lie to the right of the needle, and turning the ring brings one onto it', () => {
  const needle = needlePoint(layout)
  const second = stitchPoint(1, 0, layout)

  expect(second.x).toBeCloseTo(needle.x + stitchStep(layout))
  expect(stitchPoint(1, 1, layout).x).toBeCloseTo(needle.x)
})

test('a tap anywhere in a lane’s column picks that lane, and the ring picks none', () => {
  const spool = laneSpoolRect(2, 3, layout)

  expect(laneAt({ x: spool.x + spool.w / 2, y: spool.y + spool.h / 2 }, layout)).toBe(2)
  expect(laneAt({ x: layout.ring.x + 4, y: layout.ring.y + 4 }, layout)).toBeNull()
  expect(laneAt({ x: 1, y: laneRect(0, layout).y + 4 }, layout)).toBeNull()
})

test('the track is thick enough to read the stitches’ colors, nearly a lane wide', () => {
  expect(layout.track).toBeGreaterThanOrEqual(layout.unit * 0.75)
})

const wide = skeinLayout(6, 8, 3, 288, { width: 1200, height: 520 })

test('a wide window puts the ring on the left, as tall as the board, and the lanes on its right', () => {
  expect(wide.shape).toBe('wide')
  expect(layout.shape).toBe('tall')
  expect(wide.ring.x + wide.ring.w).toBeLessThan(laneRect(0, wide).x)
  expect(wide.ring.h).toBeGreaterThan(laneRect(0, wide).h)
  expect(spindleRect(0, wide).y + spindleRect(0, wide).h).toBeLessThan(laneRect(0, wide).y)
  expect(wide.width).toBeLessThanOrEqual(1200)
  expect(wide.height).toBeLessThanOrEqual(520)
})

test('in the wide shape the needle is at the middle of the ring’s right side, with the ring running down there', () => {
  const needle = needlePoint(wide)

  expect(needle.x).toBeCloseTo(wide.ring.x + wide.ring.w)
  expect(needle.y).toBeCloseTo(wide.ring.y + wide.ring.h / 2)
  expect(Math.sin(needle.heading)).toBeCloseTo(1)
})

test('in the wide shape a tap in a lane picks it, and a tap on the ring picks none', () => {
  const spool = laneSpoolRect(4, 2, wide)

  expect(laneAt({ x: spool.x + spool.w / 2, y: spool.y + spool.h / 2 }, wide)).toBe(4)
  expect(laneAt({ x: wide.ring.x + 4, y: laneRect(0, wide).y + 20 }, wide)).toBeNull()
})
