// Pure Skein rules (no DOM): skein.ts draws them and times the steps between them.
//
// A hook is one rule, but the board shows it as a run of steps: the spool going to its spindle, then each
// stitch winding off the ring. `steps` hands the view every state along the way; `hook` is the last of them.

import { shuffled } from './shuffle'

// Stitches one spool holds.
export const STITCHES = 6

export type Spool = { id: number; color: number }

// A spool on a spindle, with the stitches wound onto it so far.
export type Hooked = { spool: Spool; wound: number }

export type Outcome = 'playing' | 'stuck' | 'solved'

export type GameState = {
  ring: number[] // the stitches' colors, the one at the needle first
  lanes: Spool[][] // each lane's spools, the top one first
  spindles: number // how many spools can be hooked at once
  hooked: Hooked[] // the hooked spools, leftmost first
  hooks: number
  outcome: Outcome
}

export type DealOptions = {
  colors: number
  lanes: number
  depth: number // spools in each lane at the start
  spindles: number
}

export const DEFAULT_DEAL: DealOptions = { colors: 5, lanes: 6, depth: 8, spindles: 3 }

function canHook(state: Omit<GameState, 'outcome'>): boolean {
  return state.hooked.length < state.spindles && state.lanes.some((lane) => lane.length > 0)
}

// The leftmost hooked spool the stitch at the needle winds onto, or -1.
function windsOnto(ring: number[], hooked: Hooked[]): number {
  return ring.length === 0 ? -1 : hooked.findIndex((entry) => entry.spool.color === ring[0])
}

// The hooked spool the stitch at the needle winds onto next, or null when it has none.
export function spoolForNeedle(state: GameState): Hooked | null {
  return state.hooked[windsOnto(state.ring, state.hooked)] ?? null
}

function outcomeOf(state: Omit<GameState, 'outcome'>): Outcome {
  if (state.ring.length === 0 && state.hooked.length === 0 && state.lanes.every((lane) => lane.length === 0)) {
    return 'solved'
  }

  return windsOnto(state.ring, state.hooked) !== -1 || canHook(state) ? 'playing' : 'stuck'
}

function settle(state: Omit<GameState, 'outcome'>): GameState {
  return { ...state, outcome: outcomeOf(state) }
}

export type Refusal = 'over' | 'empty' | 'full'

// Why a tap on this lane would do nothing, or null when it would hook the lane's top spool.
export function refusalOf(state: GameState, lane: number): Refusal | null {
  if (state.outcome !== 'playing') {
    return 'over'
  }

  if ((state.lanes[lane]?.length ?? 0) === 0) {
    return 'empty'
  }

  return state.hooked.length < state.spindles ? null : 'full'
}

// The stitch at the needle winding onto the leftmost hooked spool of its color. A spool it fills leaves, and
// the spools right of it move left. Null when the stitch at the needle has no spool to go to.
export function wind(state: GameState): GameState | null {
  const index = windsOnto(state.ring, state.hooked)

  if (index === -1) {
    return null
  }

  const entry = state.hooked[index]
  const wound = { ...entry, wound: entry.wound + 1 }
  const hooked =
    wound.wound === STITCHES
      ? state.hooked.filter((_, at) => at !== index)
      : state.hooked.map((other, at) => (at === index ? wound : other))

  return settle({ ...state, ring: state.ring.slice(1), hooked })
}

// A hook and every state after it: the lane's top spool on the leftmost free spindle, then one wind at a time
// until the stitch at the needle has no spool to go to. Empty when the hook is refused.
export function steps(state: GameState, lane: number): GameState[] {
  if (refusalOf(state, lane) !== null) {
    return []
  }

  const [spool, ...rest] = state.lanes[lane]
  const lanes = state.lanes.map((spools, at) => (at === lane ? rest : spools))
  const hooked = [...state.hooked, { spool, wound: 0 }]
  const all = [settle({ ...state, lanes, hooked, hooks: state.hooks + 1 })]

  for (let next = wind(all[0]); next; next = wind(next)) {
    all.push(next)
  }

  return all
}

// The state once a hook and all its winding are done; the same state when the hook is refused.
export function hook(state: GameState, lane: number): GameState {
  return steps(state, lane).at(-1) ?? state
}

export function newGameFrom(ring: number[], lanes: number[][], spindles: number): GameState {
  let id = 0
  const spools = lanes.map((colors) => colors.map((color) => ({ id: id++, color })))

  return settle({ ring, lanes: spools, spindles, hooked: [], hooks: 0 })
}

// --- Dealing ---------------------------------------------------------------------------------------------

// Every color at least once, the rest at random, shuffled into lanes of `depth` spools.
export function laneColors(options: DealOptions, random: () => number = Math.random): number[][] {
  const { colors, lanes, depth } = options
  const all = shuffled(
    Array.from({ length: lanes * depth }, (_, index) => (index < colors ? index : Math.floor(random() * colors))),
    random,
  )

  return Array.from({ length: lanes }, (_, lane) => all.slice(lane * depth, (lane + 1) * depth))
}

// Plays the lanes in one random order of hooks and writes the ring as it goes, so that order wins. While a
// spindle is free it is a coin toss between hooking the next spool and winding a few stitches onto a hooked
// one; with every spindle taken, one spool has to fill to free its spindle.
export function ringFor(
  lanes: number[][],
  spindles: number,
  random: () => number = Math.random,
): { ring: number[]; order: number[] } {
  const left = lanes.map((colors) => [...colors])
  const hooked: { color: number; empty: number }[] = []
  const ring: number[] = []
  const order: number[] = []

  for (;;) {
    const open = left.flatMap((colors, lane) => (colors.length > 0 ? [lane] : []))

    if (open.length === 0 && hooked.length === 0) {
      return { ring, order }
    }

    if (open.length > 0 && hooked.length < spindles && (hooked.length === 0 || random() < 0.5)) {
      const lane = open[Math.floor(random() * open.length)]
      order.push(lane)
      hooked.push({ color: left[lane].shift()!, empty: STITCHES })
      continue
    }

    const full = hooked.length === spindles && open.length > 0
    const index = Math.floor(random() * hooked.length)
    const chosen = hooked[index]
    const count = Math.min(chosen.empty, full ? Infinity : 2 + Math.floor(random() * (STITCHES - 1)))

    for (let stitch = 0; stitch < count; stitch += 1) {
      ring.push(chosen.color)
    }

    chosen.empty -= count

    if (chosen.empty === 0) {
      hooked.splice(index, 1)
    }
  }
}

// True when hooking the lanes in this order solves the skein.
export function wins(state: GameState, order: number[]): boolean {
  return order.reduce(hook, state).outcome === 'solved'
}

// A skein that can be solved: the ring is written from one winning order of hooks, and that order is replayed
// under the rules to prove it.
export function newGame(options: Partial<DealOptions> = {}, random: () => number = Math.random): GameState {
  const deal = { ...DEFAULT_DEAL, ...options }

  for (;;) {
    const lanes = laneColors(deal, random)
    const { ring, order } = ringFor(lanes, deal.spindles, random)
    const game = newGameFrom(ring, lanes, deal.spindles)

    if (wins(game, order)) {
      return game
    }
  }
}
