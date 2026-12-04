import { test, expect } from 'vitest'
import {
  topRun,
  pourAmount,
  applyPour,
  legalMoves,
  isSolved,
  pour,
  undo,
  newGameFromBottles,
  dealBottles,
  newGame,
  tubeCapacity,
  capacityOf,
  TUBE,
  type Bottle,
  type Shelf,
} from './decant-logic'
import { solve } from './decant-solver'
import { seeded } from './seeded.test-helper'

// A shelf of bottles that hold `capacity` layers, the tube first.
const shelf = (capacity: number, tube: Bottle, ...bottles: Bottle[]): Shelf => ({
  bottles: [tube, ...bottles],
  capacity,
})

// A tube of `color` filled to the rim, for a shelf of bottles that hold `capacity` layers.
const fullTube = (color: number, capacity: number): Bottle => Array(tubeCapacity(capacity)).fill(color)

test('the tube holds three bottles of sand and one layer more', () => {
  expect(tubeCapacity(4)).toBe(13)
  expect(capacityOf(shelf(4, [0], []), TUBE)).toBe(13)
  expect(capacityOf(shelf(4, [0], []), 1)).toBe(4)
})

test('topRun reads the unbroken run of one color at the top of a bottle', () => {
  expect(topRun([])).toBeNull()
  expect(topRun([0, 1, 1, 1])).toEqual({ color: 1, count: 3 })
  expect(topRun([2, 2, 2])).toEqual({ color: 2, count: 3 })
  expect(topRun([1, 1, 0])).toEqual({ color: 0, count: 1 })
})

test('a pour moves the whole matching run into an empty bottle', () => {
  expect(pourAmount(shelf(5, [9], [0, 1, 1, 1], []), { from: 1, to: 2 })).toBe(3)
})

test('a pour needs the destination top to match the color being poured', () => {
  expect(pourAmount(shelf(5, [9], [0, 1, 1], [2, 2]), { from: 1, to: 2 })).toBe(0)
  expect(pourAmount(shelf(5, [9], [0, 1, 1], [2, 1]), { from: 1, to: 2 })).toBe(2)
})

test('a pour stops at the destination rim, leaving the rest behind', () => {
  // three of color 1 on top, room for two: pour two and leave one.
  const board = shelf(5, [9], [0, 1, 1, 1], [1, 1, 1])

  expect(pourAmount(board, { from: 1, to: 2 })).toBe(2)
  expect(applyPour(board, { from: 1, to: 2 })).toEqual([[9], [0, 1], [1, 1, 1, 1, 1]])
})

test('nothing pours out of an empty bottle or into a full one', () => {
  expect(pourAmount(shelf(5, [9], [], [1]), { from: 1, to: 2 })).toBe(0)
  expect(pourAmount(shelf(5, [9], [1], [1, 1, 1, 1, 1]), { from: 1, to: 2 })).toBe(0)
})

test('the tube takes its own color, as much as it has room for, and nothing else', () => {
  expect(pourAmount(shelf(2, [0], [1, 0, 0]), { from: 1, to: TUBE })).toBe(2)
  expect(pourAmount(shelf(2, [0], [0, 1]), { from: 1, to: TUBE })).toBe(0)
  expect(pourAmount(shelf(2, [0, 0, 0, 0, 0, 0], [0, 0]), { from: 1, to: TUBE })).toBe(1)
})

test('the tube never gives sand back', () => {
  expect(pourAmount(shelf(2, [0, 0], []), { from: TUBE, to: 1 })).toBe(0)
  expect(legalMoves(shelf(2, [0, 0], [], [0])).some((move) => move.from === TUBE)).toBe(false)
})

test('applyPour leaves the bottles it was given untouched', () => {
  const board = shelf(5, [9], [0, 0], [1, 0])
  const next = applyPour(board, { from: 2, to: 1 })

  expect(next).toEqual([[9], [0, 0, 0], [1]])
  expect(board.bottles).toEqual([[9], [0, 0], [1, 0]])
})

test('applyPour refuses an illegal move, including a bottle onto itself', () => {
  expect(applyPour(shelf(5, [9], [0], [1]), { from: 1, to: 2 })).toBeNull()
  expect(applyPour(shelf(5, [9], [0], [1]), { from: 1, to: 1 })).toBeNull()
})

test('legalMoves lists every pour available and nothing else', () => {
  expect(legalMoves(shelf(5, [1], [0, 1], [1], []))).toEqual([
    { from: 1, to: 0 },
    { from: 1, to: 2 },
    { from: 1, to: 3 },
    { from: 2, to: 0 },
    { from: 2, to: 1 },
    { from: 2, to: 3 },
  ])
})

test('the game is solved when the tube is full and every bottle is empty or full of one color', () => {
  expect(isSolved(shelf(3, fullTube(0, 3), [0, 0, 0], [1, 1, 1], []))).toBe(true)
  expect(isSolved(shelf(3, [0], [0, 0, 0], [1, 1, 1], []))).toBe(false) // the tube is short of its rim
  expect(isSolved(shelf(3, fullTube(0, 3), [0, 1, 0], [1, 1, 1], []))).toBe(false) // two colors in a bottle
  expect(isSolved(shelf(3, fullTube(0, 3), [1, 1], [1, 1, 1], [1]))).toBe(false) // one color, split and short
})

test('pour advances the game and records the move', () => {
  const start = newGameFromBottles([[0, 0, 0, 0, 0, 0], [0], [1], [1]], 2)
  const next = pour(start, 1, TUBE)

  expect(next.bottles).toEqual([[0, 0, 0, 0, 0, 0, 0], [], [1], [1]])
  expect(next.moves).toBe(1)
  expect(next.won).toBe(false)
  expect(pour(next, 2, 3).won).toBe(true)
  expect(start.bottles).toEqual([[0, 0, 0, 0, 0, 0], [0], [1], [1]]) // the old state is untouched
})

test('an illegal pour returns the same state object, so the view can skip a redraw', () => {
  const start = newGameFromBottles([[2], [0, 1], [0], []], 2)

  expect(pour(start, 1, 2)).toBe(start) // top colors disagree
  expect(pour(start, 1, 1)).toBe(start) // a bottle cannot pour into itself
  expect(pour(start, TUBE, 3)).toBe(start) // the tube never gives sand back
})

test('a solved board takes no more pours', () => {
  const won = pour(newGameFromBottles([fullTube(2, 2), [0], [0], []], 2), 1, 2)

  expect(won.won).toBe(true)
  expect(pour(won, 2, 3)).toBe(won)
})

test('undo walks back through every move, and stops at the deal', () => {
  const start = newGameFromBottles([[9], [1, 0], [0, 1], []], 2)
  const played = pour(pour(start, 1, 3), 2, 1)

  expect(played.moves).toBe(2)
  expect(played.bottles).toEqual([[9], [1, 1], [0], [0]])
  expect(undo(played).bottles).toEqual([[9], [1], [0, 1], [0]])
  const backAtTheDeal = undo(undo(played))

  expect(backAtTheDeal.bottles).toEqual(start.bottles)
  expect(backAtTheDeal.moves).toBe(0)
  expect(undo(backAtTheDeal)).toBe(backAtTheDeal) // nothing left to undo
})

test('a win taken back by undo is a win no longer', () => {
  const won = pour(newGameFromBottles([fullTube(2, 2), [0], [0], []], 2), 1, 2)

  expect(won.won).toBe(true)
  expect(undo(won).won).toBe(false)
})

test('dealBottles puts one layer in the tube, fills every other bottle, and leaves the spares empty', () => {
  const options = { colors: 4, perColor: 2, capacity: 3, empties: 2 }
  const bottles = dealBottles(options, seeded(7))
  const [tube, ...rest] = bottles
  const tubeColor = tube[0]

  expect(tube).toHaveLength(1)
  // Two bottles of each color, three more of the tube's color, and the two spares.
  expect(rest).toHaveLength(4 * 2 + 3 + 2)
  expect(rest.slice(0, -2).every((bottle) => bottle.length === 3)).toBe(true)
  expect(rest.slice(-2)).toEqual([[], []])

  const counts = new Map<number, number>()
  for (const color of rest.flat()) {
    counts.set(color, (counts.get(color) ?? 0) + 1)
  }
  for (let color = 0; color < 4; color += 1) {
    // The tube's color has enough extra to fill the tube past the layer it was dealt.
    expect(counts.get(color)).toBe(color === tubeColor ? 2 * 3 + tubeCapacity(3) - 1 : 2 * 3)
  }
})

test('the tube takes a color picked at random', () => {
  const colors = new Set(
    [1, 2, 3, 4, 5, 6, 7, 8].map(
      (seed) => dealBottles({ colors: 4, perColor: 1, capacity: 3, empties: 1 }, seeded(seed))[TUBE][0],
    ),
  )

  expect(colors.size).toBeGreaterThan(1)
})

test('newGame deals a shelf the solver can finish', () => {
  const game = newGame({ colors: 4, perColor: 2, capacity: 3, empties: 1 }, seeded(3))

  expect(game.capacity).toBe(3)
  expect(game.bottles).toHaveLength(1 + 4 * 2 + 3 + 1)
  expect(game.won).toBe(false)
  expect(solve(game)).not.toBeNull()
})
