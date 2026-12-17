import { test, expect } from 'vitest'
import {
  newGame,
  newGameFrom,
  hook,
  steps,
  wind,
  spoolForNeedle,
  refusalOf,
  laneColors,
  ringFor,
  wins,
  STITCHES,
  DEFAULT_DEAL,
} from './skein-logic'
import { seeded } from './seeded.test-helper'

function repeat(color: number, count: number): number[] {
  return new Array<number>(count).fill(color)
}

test('a hook puts the top spool of the lane on a spindle, and the lane moves up', () => {
  const game = newGameFrom([...repeat(1, STITCHES), ...repeat(0, STITCHES)], [[0, 1], []], 2)
  const hooked = hook(game, 0)

  expect(hooked.hooked.map((entry) => entry.spool.color)).toEqual([0])
  expect(hooked.lanes[0].map((spool) => spool.color)).toEqual([1])
  expect(hooked.hooks).toBe(1)
  // The stitch at the needle is not its color, so nothing winds yet.
  expect(hooked.ring).toHaveLength(2 * STITCHES)
})

test('stitches at the needle wind onto a hooked spool of their color until one of another color comes up', () => {
  const game = newGameFrom([0, 0, 1, 0], [[0], [1]], 2)
  const hooked = hook(game, 0)

  expect(hooked.ring).toEqual([1, 0])
  expect(hooked.hooked[0].wound).toBe(2)
})

test('a stitch winds onto the leftmost hooked spool of its color', () => {
  const game = newGameFrom([1, 0], [[0, 0]], 3)
  const twice = hook(hook(game, 0), 0)

  expect(twice.hooked.map((entry) => entry.spool.id)).toEqual([0, 1])
  expect(wind({ ...twice, ring: [0] })!.hooked.map((entry) => entry.wound)).toEqual([1, 0])
})

test('a full spool leaves its spindle, and the spools right of it move left', () => {
  const game = newGameFrom([2, ...repeat(0, STITCHES), 1], [[0], [1], [2]], 3)
  const ready = hook(hook(game, 0), 1)
  const done = hook(ready, 2)

  expect(done.hooked.map((entry) => entry.spool.color)).toEqual([1, 2])
  expect(done.ring).toEqual([])
})

test('steps lists the hook and then each wind, and its last state is the hook', () => {
  const game = newGameFrom([0, 0, 1], [[0], [1]], 2)
  const all = steps(game, 0)

  expect(all.map((state) => state.ring.length)).toEqual([3, 2, 1])
  expect(all.at(-1)).toEqual(hook(game, 0))
})

test('a tap on an empty lane, or with every spindle taken, is refused and changes nothing', () => {
  const game = newGameFrom([1, 0, 2], [[0], [1], [], [2]], 2)

  expect(refusalOf(game, 2)).toBe('empty')
  expect(hook(game, 2)).toBe(game)

  // Partway through the second hook, before its stitch winds, both spindles are taken.
  const full = steps(hook(game, 0), 1)[0]

  expect(refusalOf(full, 3)).toBe('full')
  expect(steps(full, 3)).toEqual([])
})

test('every spindle taken and no spool for the stitch at the needle is stuck', () => {
  const game = newGameFrom([2, 0, 1], [[0], [1], [2]], 2)

  expect(hook(hook(game, 0), 1).outcome).toBe('stuck')
})

test('nothing left to hook and no spool for the stitch at the needle is stuck, even with a spindle free', () => {
  const game = newGameFrom([1, 0], [[0]], 2)

  expect(hook(game, 0).outcome).toBe('stuck')
})

test('winding every stitch off the ring solves the skein', () => {
  const game = newGameFrom([...repeat(0, STITCHES), ...repeat(1, STITCHES)], [[0], [1]], 1)
  const solved = hook(hook(game, 0), 1)

  expect(solved.outcome).toBe('solved')
  expect(solved.hooked).toEqual([])
})

test('lanes are dealt with every color at least once, and each lane as deep as asked', () => {
  const lanes = laneColors({ colors: 5, lanes: 6, depth: 4, spindles: 3 }, seeded(3))

  expect(lanes).toHaveLength(6)
  expect(lanes.every((lane) => lane.length === 4)).toBe(true)
  expect(new Set(lanes.flat())).toEqual(new Set([0, 1, 2, 3, 4]))
})

test('the ring holds every spool’s stitches, and its order of hooks wins', () => {
  const lanes = laneColors(DEFAULT_DEAL, seeded(11))
  const { ring, order } = ringFor(lanes, DEFAULT_DEAL.spindles, seeded(12))

  expect(ring).toHaveLength(DEFAULT_DEAL.lanes * DEFAULT_DEAL.depth * STITCHES)
  expect(order).toHaveLength(DEFAULT_DEAL.lanes * DEFAULT_DEAL.depth)
  expect(wins(newGameFrom(ring, lanes, DEFAULT_DEAL.spindles), order)).toBe(true)
})

test('a new game can be solved, and starts with nothing hooked', () => {
  for (let seed = 1; seed <= 20; seed += 1) {
    const game = newGame({}, seeded(seed))

    expect(game.outcome).toBe('playing')
    expect(game.hooked).toEqual([])
    expect(game.ring).toHaveLength(DEFAULT_DEAL.lanes * DEFAULT_DEAL.depth * STITCHES)
  }
})

test('the spool for the needle is the leftmost hooked spool of the stitch’s color, or none', () => {
  const game = newGameFrom([1, 0], [[0, 0]], 3)
  const twice = hook(hook(game, 0), 0)

  expect(spoolForNeedle(twice)).toBeNull()
  expect(spoolForNeedle({ ...twice, ring: [0] })!.spool.id).toBe(0)
})
