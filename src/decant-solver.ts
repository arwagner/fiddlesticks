// Finds a way to finish a Decant shelf (no DOM). decant-logic.ts uses it to throw out deals that cannot be
// finished; decant.ts uses it to answer a request for a hint.
//
// The search is best-first: always step from the board that looks closest to finished (poursLeft). It finds
// a way to finish, not the shortest one: a shelf of thirty bottles is far too big to search for the
// shortest. It gives up after a budget of boards.

import { legalMoves, applyPour, isSolved, TUBE, type Bottle, type Move, type Shelf } from './decant-logic'
import { PriorityQueue } from './priority-queue'

// Bands of color in a bottle: [red, red, blue] shows two.
export function runCount(bottle: Bottle): number {
  let runs = 0

  for (let layer = 0; layer < bottle.length; layer += 1) {
    if (layer === 0 || bottle[layer] !== bottle[layer - 1]) {
      runs += 1
    }
  }

  return runs
}

// A guess at the pours still to come, lower nearer the end. Every bottle on a finished shelf shows at most
// one band, so each band beyond the first in a bottle is a pour still to make; and every band of the tube's
// color outside it has still to go in.
function poursLeft(bottles: Bottle[]): number {
  const tubeColor = bottles[TUBE][0]
  let surplusBands = 0
  let outsideTube = 0

  bottles.forEach((bottle, index) => {
    if (index === TUBE || bottle.length === 0) {
      return
    }

    surplusBands += runCount(bottle) - 1

    for (let layer = 0; layer < bottle.length; layer += 1) {
      if (bottle[layer] === tubeColor && (layer === 0 || bottle[layer - 1] !== tubeColor)) {
        outsideTube += 1
      }
    }
  })

  return surplusBands + outsideTube
}

// Bottles are interchangeable, so two boards holding the same bottles in a different order are the same
// board. The tube is not one of them, so it keeps its place at the front of the key.
function boardKey(bottles: Bottle[]): string {
  const rest = bottles
    .slice(TUBE + 1)
    .map((bottle) => bottle.join(','))
    .sort()

  return `${bottles[TUBE].length}|${rest.join('|')}`
}

// Past this many boards the search gives up, so a hint never hangs the page.
export const DEFAULT_BUDGET = 30_000

type Node = { bottles: Bottle[]; move: Move | null; parent: Node | null; depth: number }

function pathTo(node: Node): Move[] {
  const moves: Move[] = []

  for (let at: Node | null = node; at?.move; at = at.parent) {
    moves.unshift(at.move)
  }

  return moves
}

// The pours that finish the shelf, or null when the search finds none within `budget` boards. A finished
// shelf needs none.
export function solve(shelf: Shelf, budget = DEFAULT_BUDGET): Move[] | null {
  const { capacity } = shelf

  if (isSolved(shelf)) {
    return []
  }

  const seen = new Set([boardKey(shelf.bottles)])
  const frontier = new PriorityQueue<Node>()
  frontier.push({ bottles: shelf.bottles, move: null, parent: null, depth: 0 }, poursLeft(shelf.bottles))

  while (frontier.size > 0 && seen.size <= budget) {
    const node = frontier.pop()!

    for (const move of legalMoves({ bottles: node.bottles, capacity })) {
      const bottles = applyPour({ bottles: node.bottles, capacity }, move)!
      const next: Node = { bottles, move, parent: node, depth: node.depth + 1 }

      if (isSolved({ bottles, capacity })) {
        return pathTo(next)
      }

      const key = boardKey(bottles)

      if (!seen.has(key)) {
        seen.add(key)
        frontier.push(next, poursLeft(bottles))
      }
    }
  }

  return null
}
