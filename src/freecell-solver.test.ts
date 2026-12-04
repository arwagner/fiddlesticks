import { test, expect } from 'vitest'
import { seeded } from './seeded.test-helper'
import { firstMoveToWin } from './freecell-solver'
import { newGame, fullDeck, autoPlay, isSolved, moveThenAutoPlay, type Card, type GameState } from './freecell-logic'

const card = (rank: number, suit: Card['suit']): Card => ({ suit, rank })
const bySuit = (suit: Card['suit']) => fullDeck().filter((each) => each.suit === suit)

test('one move from solved, the hint is that move', () => {
  const state: GameState = {
    cascades: [[card(13, 'spades')], [], [], [], [], [], [], []],
    freeCells: [null, null, null, null],
    foundations: [bySuit('hearts'), bySuit('diamonds'), bySuit('clubs'), bySuit('spades').slice(0, -1)],
    past: [],
  }

  expect(firstMoveToWin(state)).toEqual({
    from: { kind: 'cascade', index: 0 },
    to: { kind: 'foundation', index: 3 },
    count: 1,
  })
})

test('there is no hint once the game is solved, nor where nothing can move', () => {
  const solved: GameState = {
    cascades: Array.from({ length: 8 }, () => []),
    freeCells: [null, null, null, null],
    foundations: [bySuit('hearts'), bySuit('diamonds'), bySuit('clubs'), bySuit('spades')],
    past: [],
  }
  const reds = [2, 4, 6, 8].flatMap((rank) => [card(rank, 'hearts'), card(rank, 'diamonds')])
  const stuck: GameState = {
    cascades: reds.map((red) => [red]),
    freeCells: (['hearts', 'diamonds', 'clubs', 'spades'] as const).map((suit) => card(13, suit)),
    foundations: [[], [], [], []],
    past: [],
  }

  expect(firstMoveToWin(solved)).toBeNull()
  expect(firstMoveToWin(stuck)).toBeNull()
})

test('following hint after hint wins a dealt game', () => {
  let state = autoPlay(newGame(seeded(1)))

  for (let step = 0; step < 200 && !isSolved(state); step += 1) {
    const hint = firstMoveToWin(state)

    expect(hint).not.toBeNull()
    state = moveThenAutoPlay(state, hint!.from, hint!.to, hint!.count)!
  }

  expect(isSolved(state)).toBe(true)
})

test('the hint gives up past its budget rather than search on', () => {
  expect(firstMoveToWin(autoPlay(newGame(seeded(1))), 1)).toBeNull()
})
