// Pure, size-parameterized Decant rules (no DOM) — decant.ts renders them, decant-solver.ts searches them.

import { solve } from './decant-solver'
import { shuffled } from './shuffle'

// A bottle is a stack of color indices, bottom layer first. The last entry is the top layer, and the top
// layer is the only one a pour can take.
export type Bottle = number[]

export type Move = { from: number; to: number }

// The tube is always the first bottle on the shelf.
export const TUBE = 0

export type DealOptions = {
  colors: number
  perColor: number // full bottles of each color, besides the extra sand of the tube's color
  capacity: number // layers of sand a bottle holds
  empties: number // spare bottles dealt empty, the room the player has to work in
}

export const DEFAULT_DEAL: DealOptions = { colors: 6, perColor: 5, capacity: 4, empties: 1 }

// The tube holds three bottles' worth of sand and the one layer it is dealt with.
export function tubeCapacity(capacity: number): number {
  return 3 * capacity + 1
}

// The bottles, the tube first, and how many layers a bottle holds.
export type Shelf = {
  bottles: Bottle[]
  capacity: number
}

export type GameState = Shelf & {
  past: Bottle[][] // every earlier arrangement, oldest first — undo pops the last
  moves: number
  won: boolean
}

// How many layers the bottle at `index` holds: the tube holds more than the rest.
export function capacityOf(shelf: Shelf, index: number): number {
  return index === TUBE ? tubeCapacity(shelf.capacity) : shelf.capacity
}

// The unbroken run of one color at the top of a bottle: the sand a pour would take.
export function topRun(bottle: Bottle): { color: number; count: number } | null {
  if (bottle.length === 0) {
    return null
  }

  const color = bottle[bottle.length - 1]
  let count = 1

  while (count < bottle.length && bottle[bottle.length - 1 - count] === color) {
    count += 1
  }

  return { color, count }
}

// How many layers a pour moves: the whole run at the top, or as much of it as fits below the rim. Zero
// when the rules refuse the pour: a bottle onto itself, anything out of the tube, an empty source, a full
// destination, or two colors that disagree. The tube is dealt with a layer of its color and never gives
// sand back, so only that color can ever go in.
export function pourAmount(shelf: Shelf, move: Move): number {
  const run = topRun(shelf.bottles[move.from])

  if (move.from === move.to || move.from === TUBE || !run) {
    return 0
  }

  const to = shelf.bottles[move.to]
  const landing = topRun(to)

  if (landing && landing.color !== run.color) {
    return 0
  }

  return Math.min(run.count, capacityOf(shelf, move.to) - to.length)
}

// The bottles after a pour, or null when the move is against the rules. The bottles handed in are left as
// they were.
export function applyPour(shelf: Shelf, move: Move): Bottle[] | null {
  const amount = pourAmount(shelf, move)

  if (amount === 0) {
    return null
  }

  const next = shelf.bottles.map((bottle) => [...bottle])
  const poured = next[move.from].splice(next[move.from].length - amount, amount)
  next[move.to].push(...poured)

  return next
}

export function legalMoves(shelf: Shelf): Move[] {
  const moves: Move[] = []

  for (let from = 0; from < shelf.bottles.length; from += 1) {
    for (let to = 0; to < shelf.bottles.length; to += 1) {
      if (pourAmount(shelf, { from, to }) > 0) {
        moves.push({ from, to })
      }
    }
  }

  return moves
}

// The goal: the tube full, and every bottle either empty or filled to the rim with one color. Holding a
// color uniform but split across two part-filled bottles is not finished.
export function isSolved(shelf: Shelf): boolean {
  return shelf.bottles.every((bottle, index) =>
    index === TUBE
      ? bottle.length === capacityOf(shelf, TUBE)
      : bottle.length === 0 || (bottle.length === shelf.capacity && bottle.every((color) => color === bottle[0])),
  )
}

export function newGameFromBottles(bottles: Bottle[], capacity: number): GameState {
  return { capacity, bottles, past: [], moves: 0, won: isSolved({ bottles, capacity }) }
}

// A pour the rules refuse returns the same state object, so the view can skip the redraw.
export function pour(state: GameState, from: number, to: number): GameState {
  if (state.won) {
    return state
  }

  const bottles = applyPour(state, { from, to })

  if (!bottles) {
    return state
  }

  return {
    ...state,
    bottles,
    past: [...state.past, state.bottles],
    moves: state.moves + 1,
    won: isSolved({ bottles, capacity: state.capacity }),
  }
}

export function undo(state: GameState): GameState {
  const previous = state.past[state.past.length - 1]

  if (!previous) {
    return state
  }

  return {
    ...state,
    bottles: previous,
    past: state.past.slice(0, -1),
    moves: state.moves - 1,
    won: isSolved({ bottles: previous, capacity: state.capacity }),
  }
}

// The tube with one layer of a color picked at random; every layer of every color, the tube's color with
// enough extra to fill the tube, shuffled and cut into full bottles; and the spare bottles left empty.
export function dealBottles(options: DealOptions, random: () => number = Math.random): Bottle[] {
  const tubeColor = Math.floor(random() * options.colors)
  const sand: number[] = []

  for (let color = 0; color < options.colors; color += 1) {
    const layers = options.perColor * options.capacity + (color === tubeColor ? tubeCapacity(options.capacity) - 1 : 0)

    for (let layer = 0; layer < layers; layer += 1) {
      sand.push(color)
    }
  }

  const mixed = shuffled(sand, random)
  const full = Array.from({ length: mixed.length / options.capacity }, (_, bottle) =>
    mixed.slice(bottle * options.capacity, (bottle + 1) * options.capacity),
  )
  const spare = Array.from({ length: options.empties }, (): Bottle => [])

  return [[tubeColor], ...full, ...spare]
}

// Deal until the solver finds a way to finish the board, so no board reaches the player that can't be
// finished. If none of the attempts can be, the last deal goes out as it is.
export function newGame(
  options: Partial<DealOptions> = {},
  random: () => number = Math.random,
  maxAttempts = 50,
): GameState {
  const deal = { ...DEFAULT_DEAL, ...options }
  let bottles: Bottle[] = []

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    bottles = dealBottles(deal, random)

    if (solve({ bottles, capacity: deal.capacity })) {
      break
    }
  }

  return newGameFromBottles(bottles, deal.capacity)
}
