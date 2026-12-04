import { test, expect } from 'vitest'
import { shelfLayout, bottleRect, bandRect, bottleAt, boardSize, MAX_PER_ROW, NECK_H, LAYER_H } from './decant-layout'
import { TUBE, tubeCapacity } from './decant-logic'

const WIDE = 1200
const PHONE = 360

// The tube and 35 bottles: 6 colors of 5 bottles, 3 more of the tube's color, and 2 spares.
const BIG = 36

test('the bottles stand in rows of six beside the tube', () => {
  const layout = shelfLayout(BIG, 4, WIDE)

  expect(layout.perRow).toBe(MAX_PER_ROW)
  expect(layout.rows).toBe(6)
  expect(bottleRect(1, layout).y).toBe(bottleRect(6, layout).y)
  expect(bottleRect(7, layout).y).toBeGreaterThan(bottleRect(6, layout).y)
  expect(bottleRect(7, layout).x).toBe(bottleRect(1, layout).x)
})

test('the tube stands to the left of every bottle, as tall as all their rows', () => {
  const layout = shelfLayout(BIG, 4, WIDE)
  const tube = bottleRect(TUBE, layout)
  const last = bottleRect(BIG - 1, layout)

  for (let index = 1; index < BIG; index += 1) {
    expect(bottleRect(index, layout).x).toBeGreaterThan(tube.x + tube.w)
  }

  expect(tube.y).toBe(bottleRect(1, layout).y)
  expect(tube.y + tube.h).toBeCloseTo(last.y + last.h, 6)
})

test('a full tube reaches the same height inside as a full bottle', () => {
  const layout = shelfLayout(BIG, 4, WIDE)
  const topOfTube = bandRect(TUBE, tubeCapacity(4) - 1, layout)
  const topOfBottle = bandRect(1, 3, layout)

  expect(topOfTube.y - bottleRect(TUBE, layout).y).toBeCloseTo(topOfBottle.y - bottleRect(1, layout).y, 6)
})

test('fewer bottles than a row fill one row, beside a tube as tall as a bottle', () => {
  const layout = shelfLayout(4, 3, WIDE)

  expect(layout.perRow).toBe(3)
  expect(layout.rows).toBe(1)
  expect(bottleRect(TUBE, layout).h).toBe(layout.bottleH)
})

test('bottles scale together, and a bottle is as tall as its neck and its layers', () => {
  const layout = shelfLayout(BIG, 5, PHONE)

  expect(layout.bottleH).toBeCloseTo((NECK_H + 5 * LAYER_H) * layout.scale, 6)
  expect(bottleRect(2, layout).x - bottleRect(1, layout).x).toBeCloseTo(layout.bottleW + layout.gapX, 6)
})

test('layers stack from the bottom of the bottle up, inside its walls', () => {
  const layout = shelfLayout(BIG, 4, WIDE)
  const bottle = bottleRect(1, layout)
  const bottom = bandRect(1, 0, layout)
  const next = bandRect(1, 1, layout)

  expect(bottom.y + bottom.h).toBeCloseTo(bottle.y + bottle.h - layout.wall, 6)
  expect(next.y + next.h).toBeCloseTo(bottom.y, 6)
  expect(bottom.x).toBeCloseTo(bottle.x + layout.wall, 6)
})

test('a click picks the bottle it landed on, the tube included, at every scale', () => {
  for (const width of [PHONE, 700, WIDE]) {
    const layout = shelfLayout(BIG, 4, width)

    for (let index = 0; index < BIG; index += 1) {
      const rect = bottleRect(index, layout)

      expect(bottleAt(rect.x + rect.w / 2, rect.y + rect.h / 2, BIG, layout)).toBe(index)
    }
  }
})

test('a click on bare shelf picks no bottle', () => {
  const layout = shelfLayout(BIG, 4, WIDE)

  expect(bottleAt(0, 0, BIG, layout)).toBeNull()
  expect(bottleAt(-50, -50, BIG, layout)).toBeNull()
})

test('the board is big enough for every bottle it holds, and fits a phone', () => {
  for (const width of [PHONE, WIDE]) {
    const layout = shelfLayout(BIG, 5, width)
    const size = boardSize(layout)

    for (let index = 0; index < BIG; index += 1) {
      const rect = bottleRect(index, layout)

      expect(size.width).toBeGreaterThanOrEqual(rect.x + rect.w)
      expect(size.height).toBeGreaterThanOrEqual(rect.y + rect.h)
    }
  }

  expect(boardSize(shelfLayout(BIG, 5, PHONE)).width).toBeLessThanOrEqual(PHONE)
})

test('the shelf keeps room above the top row for a bottle tilted over its neighbour', () => {
  const layout = shelfLayout(BIG, 4, WIDE)

  expect(bottleRect(1, layout).y).toBeGreaterThan(layout.bottleH / 2)
})
