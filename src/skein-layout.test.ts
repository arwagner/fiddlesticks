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

test('a short window shrinks the board to fit its height', () => {
  const short = skeinLayout(6, 4, 3, 144, { width: 400, height: 300 })

  expect(short.height).toBeLessThanOrEqual(300)
  expect(short.width).toBeLessThan(400)
})

test('the needle is at the middle of the ring’s bottom side, with the ring running right to left there', () => {
  const needle = ringPoint(layout.needle, layout)

  expect(needle.x).toBeCloseTo(layout.ring.x + layout.ring.w / 2)
  expect(needle.y).toBeCloseTo(layout.ring.y + layout.ring.h)
  expect(Math.cos(needle.heading)).toBeCloseTo(-1)
  expect(needlePoint(layout)).toMatchObject({ x: needle.x, y: needle.y })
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
