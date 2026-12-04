import { test, expect } from 'vitest'
import { solve, runCount } from './decant-solver'
import { applyPour, isSolved, dealBottles, tubeCapacity, type Bottle, type Move } from './decant-logic'
import { seeded } from './seeded.test-helper'

function play(bottles: Bottle[], moves: Move[], capacity: number): Bottle[] {
  return moves.reduce<Bottle[]>((current, move) => {
    const next = applyPour({ bottles: current, capacity }, move)

    if (!next) {
      throw new Error(`Illegal move in solution: ${move.from} -> ${move.to}`)
    }

    return next
  }, bottles)
}

const fullTube = (color: number, capacity: number): Bottle => Array(tubeCapacity(capacity)).fill(color)

test('runCount counts the bands of color a bottle shows', () => {
  expect(runCount([])).toBe(0)
  expect(runCount([0, 0, 0])).toBe(1)
  expect(runCount([0, 1, 1, 0])).toBe(3)
})

test('a shelf already solved needs no moves', () => {
  expect(solve({ bottles: [fullTube(2, 2), [0, 0], [1, 1], []], capacity: 2 })).toEqual([])
})

test('a shelf with no legal move at all comes back unsolved', () => {
  expect(solve({ bottles: [[2], [0, 1], [1, 0]], capacity: 2 })).toBeNull()
})

test('the solver gives up rather than searching forever', () => {
  const bottles = dealBottles({ colors: 6, perColor: 5, capacity: 4, empties: 1 }, seeded(1))

  expect(solve({ bottles, capacity: 4 }, 5)).toBeNull()
})

test('every move the solver returns is legal, and the last one finishes the shelf, on the biggest shelf too', () => {
  for (const options of [
    { colors: 4, perColor: 1, capacity: 3, empties: 1 },
    { colors: 6, perColor: 5, capacity: 5, empties: 1 },
  ]) {
    const bottles = dealBottles(options, seeded(2))
    const moves = solve({ bottles, capacity: options.capacity })

    expect(moves).not.toBeNull()
    expect(isSolved({ bottles: play(bottles, moves!, options.capacity), capacity: options.capacity })).toBe(true)
  }
})
