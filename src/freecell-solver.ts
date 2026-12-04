// Finds a way to win FreeCell from an arrangement (no DOM). freecell.ts asks it for a hint.
//
// The search is best-first: always step from the arrangement that looks closest to solved (distanceLeft). It finds a way to win, not the shortest one, and gives up after a budget of
// arrangements. Each step is a move then auto-play, the same step the player takes.
import {
  legalMoves,
  moveThenAutoPlay,
  isSolved,
  cardsOnFoundations,
  CARD_COUNT,
  type Arrangement,
  type Card,
  type GameState,
  type Move,
} from './freecell-logic'
import { PriorityQueue } from './priority-queue'

// How much each move already made counts against an arrangement. A little keeps the search from wandering
// down one long line; tried against 600 deals, this found a way to win more often than none at all.
const DEPTH_WEIGHT = 0.2

// Past this many arrangements the search gives up, so a search on the page's own thread never hangs it.
export const DEFAULT_BUDGET = 50_000
// A search in a worker can't hang the page, so it can go further: a few seconds at most, and a few tens of
// megabytes of arrangements seen.
export const WORKER_BUDGET = 200_000

const cardKey = (card: Card) => `${card.suit[0]}${card.rank}`

// Cascades are interchangeable, and so are free cells, so arrangements that differ only in their order are
// the same arrangement. Foundations are told apart by suit, whichever place each suit went to.
function arrangementKey(state: Arrangement): string {
  const cascades = state.cascades.map((cascade) => cascade.map(cardKey).join(',')).sort()
  const freeCells = state.freeCells.map((card) => (card ? cardKey(card) : '')).sort()
  const foundations = state.foundations
    .map((foundation) => foundation.at(-1))
    .map((card) => (card ? cardKey(card) : ''))

  return `${cascades.join('|')}/${freeCells.join(',')}/${foundations.sort().join(',')}`
}

// How far an arrangement looks from solved: each card left to go up, each card lying on a lower card of its
// own cascade, each full free cell and each card lying over a card a foundation needs next, less one for each
// empty cascade. Lower is closer.
function distanceLeft(state: Arrangement): number {
  let buried = 0

  for (const cascade of state.cascades) {
    let lowest = Infinity

    for (const card of cascade) {
      if (card.rank > lowest) {
        buried += 1
      }

      lowest = Math.min(lowest, card.rank)
    }
  }

  const fullFreeCells = state.freeCells.filter((card) => card !== null).length
  const emptyCascades = state.cascades.filter((cascade) => cascade.length === 0).length

  // Each foundation's next card, by suit, and how many cards lie over it.
  const nextRank = new Map(
    state.foundations
      .map((foundation) => foundation.at(-1))
      .filter((card) => !!card)
      .map((card) => [card.suit, card.rank + 1]),
  )
  let covering = 0

  for (const cascade of state.cascades) {
    cascade.forEach((card, index) => {
      if ((nextRank.get(card.suit) ?? 1) === card.rank) {
        covering += cascade.length - 1 - index
      }
    })
  }

  return CARD_COUNT - cardsOnFoundations(state) + buried + fullFreeCells - emptyCascades + covering
}

type Node = { state: GameState; first: Move | null; depth: number }

// The first move of a way to win from `state`, or null when the search finds none within `budget`
// arrangements: there may be no way to win, or it may lie too deep to find. A solved game has no move left.
export function firstMoveToWin(state: GameState, budget = DEFAULT_BUDGET): Move | null {
  const start: GameState = { ...state, past: [] }
  const seen = new Set([arrangementKey(start)])
  const frontier = new PriorityQueue<Node>()
  frontier.push({ state: start, first: null, depth: 0 }, distanceLeft(start))

  while (frontier.size > 0 && seen.size <= budget) {
    const node = frontier.pop()!

    for (const move of legalMoves(node.state)) {
      const next = moveThenAutoPlay(node.state, move.from, move.to, move.count)

      if (!next) {
        continue
      }

      const first = node.first ?? move

      if (isSolved(next)) {
        return first
      }

      const key = arrangementKey(next)

      if (!seen.has(key)) {
        seen.add(key)
        frontier.push(
          { state: { ...next, past: [] }, first, depth: node.depth + 1 },
          distanceLeft(next) + DEPTH_WEIGHT * (node.depth + 1),
        )
      }
    }
  }

  return null
}
