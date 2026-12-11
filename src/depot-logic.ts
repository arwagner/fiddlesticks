// Pure Depot rules (no DOM): depot.ts draws them and animates the drives between them.
//
// A tap is two steps, because a vehicle takes time to drive round to its bay: `drive` claims the leftmost free
// bay at once, and `arrive` lets passengers board once the vehicle is there. Under reduced motion the view
// calls one straight after the other.

import { shuffled } from './shuffle'

export type Facing = 'up' | 'down' | 'left' | 'right'

export type Kind = 'car' | 'bus'

export const LENGTH: Record<Kind, number> = { car: 2, bus: 3 }
export const SEATS: Record<Kind, number> = { car: 4, bus: 8 }

export type Cell = { row: number; column: number }

// `row` and `column` are the vehicle's top-left cell; it runs along its facing from there.
export type Vehicle = {
  id: number
  kind: Kind
  color: number
  row: number
  column: number
  facing: Facing
}

// A vehicle in a bay. Until it has arrived, nobody boards it.
export type Waiting = {
  vehicle: Vehicle
  seated: number
  arrived: boolean
}

export type Bay = Waiting | null

export type Outcome = 'playing' | 'stuck' | 'solved'

export type GameState = {
  size: number // cells along each side of the lot
  lot: Vehicle[] // vehicles still parked
  bays: Bay[]
  queue: number[] // passengers' colors, the front first
  taps: number
  outcome: Outcome
}

export type DealOptions = {
  size: number
  colors: number
  bays: number
}

export const DEFAULT_DEAL: DealOptions = { size: 8, colors: 5, bays: 4 }

const STEP: Record<Facing, Cell> = {
  up: { row: -1, column: 0 },
  down: { row: 1, column: 0 },
  left: { row: 0, column: -1 },
  right: { row: 0, column: 1 },
}

export function isAcross(facing: Facing): boolean {
  return facing === 'left' || facing === 'right'
}

export function cellsOf(vehicle: Vehicle): Cell[] {
  const across = isAcross(vehicle.facing)

  return Array.from({ length: LENGTH[vehicle.kind] }, (_, index) => ({
    row: vehicle.row + (across ? 0 : index),
    column: vehicle.column + (across ? index : 0),
  }))
}

// The cell at the vehicle's front, the end its arrow points to.
function frontOf(vehicle: Vehicle): Cell {
  const cells = cellsOf(vehicle)

  return vehicle.facing === 'up' || vehicle.facing === 'left' ? cells[0] : cells[cells.length - 1]
}

function occupancy(lot: Vehicle[], size: number): (number | null)[] {
  const grid: (number | null)[] = new Array<number | null>(size * size).fill(null)

  for (const vehicle of lot) {
    for (const cell of cellsOf(vehicle)) {
      grid[cell.row * size + cell.column] = vehicle.id
    }
  }

  return grid
}

function onLot(cell: Cell, size: number): boolean {
  return cell.row >= 0 && cell.row < size && cell.column >= 0 && cell.column < size
}

// The vehicles standing between this one's front and the lot's edge, nearest first.
export function blockersOf(lot: Vehicle[], size: number, vehicle: Vehicle): number[] {
  const grid = occupancy(lot, size)
  const step = STEP[vehicle.facing]
  const blockers: number[] = []
  let cell = frontOf(vehicle)

  for (;;) {
    cell = { row: cell.row + step.row, column: cell.column + step.column }

    if (!onLot(cell, size)) {
      return blockers
    }

    const id = grid[cell.row * size + cell.column]

    if (id !== null && !blockers.includes(id)) {
      blockers.push(id)
    }
  }
}

export function isBlocked(lot: Vehicle[], size: number, vehicle: Vehicle): boolean {
  return blockersOf(lot, size, vehicle).length > 0
}

export function freeBay(bays: Bay[]): number | null {
  const index = bays.indexOf(null)

  return index === -1 ? null : index
}

export type Refusal = 'gone' | 'blocked' | 'no-bay'

// Why a tap on this vehicle would do nothing, or null when it would drive off.
export function refusalOf(state: GameState, id: number): Refusal | null {
  const vehicle = state.lot.find((parked) => parked.id === id)

  if (!vehicle || state.outcome !== 'playing') {
    return 'gone'
  }

  if (isBlocked(state.lot, state.size, vehicle)) {
    return 'blocked'
  }

  return freeBay(state.bays) === null ? 'no-bay' : null
}

function outcomeOf(state: Omit<GameState, 'outcome'>): Outcome {
  if (state.queue.length === 0 && state.lot.length === 0 && state.bays.every((bay) => bay === null)) {
    return 'solved'
  }

  // Boarding has already run, so the front passenger has no match among the vehicles that have arrived. While
  // one is still driving there is hope; otherwise only a tap can help.
  const driving = state.bays.some((bay) => bay !== null && !bay.arrived)
  const canTap = freeBay(state.bays) !== null && state.lot.some((vehicle) => !isBlocked(state.lot, state.size, vehicle))

  return driving || canTap ? 'playing' : 'stuck'
}

// Claims the leftmost free bay for the vehicle and takes it off the lot. Null when the tap is refused.
export function drive(state: GameState, id: number): { state: GameState; bay: number } | null {
  if (refusalOf(state, id) !== null) {
    return null
  }

  const bay = freeBay(state.bays)!
  const vehicle = state.lot.find((parked) => parked.id === id)!
  const bays = [...state.bays]
  bays[bay] = { vehicle, seated: 0, arrived: false }
  const next = { ...state, lot: state.lot.filter((parked) => parked.id !== id), bays, taps: state.taps + 1 }

  return { state: { ...next, outcome: outcomeOf(next) }, bay }
}

// One passenger getting into one seat, the seats counted from 0. The passenger who takes the last seat fills
// the vehicle, and it leaves.
export type Boarding = { bay: number; vehicle: Vehicle; seat: number }

export function fills(boarding: Boarding): boolean {
  return boarding.seat === SEATS[boarding.vehicle.kind] - 1
}

// The front passenger boards the leftmost arrived vehicle of their color, until the front passenger has none.
// A full vehicle leaves at once and frees its bay.
function board(bays: Bay[], queue: number[]): { bays: Bay[]; queue: number[]; boardings: Boarding[] } {
  const next = [...bays]
  const boardings: Boarding[] = []

  while (boardings.length < queue.length) {
    const color = queue[boardings.length]
    const index = next.findIndex((bay) => bay !== null && bay.arrived && bay.vehicle.color === color)

    if (index === -1) {
      break
    }

    const waiting = next[index]!
    const boarding = { bay: index, vehicle: waiting.vehicle, seat: waiting.seated }
    boardings.push(boarding)
    next[index] = fills(boarding) ? null : { ...waiting, seated: waiting.seated + 1 }
  }

  return { bays: next, queue: queue.slice(boardings.length), boardings }
}

// The vehicle in this bay has got there: passengers board, in queue order, and the vehicles they fill leave.
export function arrive(state: GameState, bay: number): { state: GameState; boardings: Boarding[] } {
  const waiting = state.bays[bay]

  if (!waiting || waiting.arrived) {
    return { state, boardings: [] }
  }

  const bays = [...state.bays]
  bays[bay] = { ...waiting, arrived: true }
  const boarded = board(bays, state.queue)
  const next = { ...state, bays: boarded.bays, queue: boarded.queue }

  return { state: { ...next, outcome: outcomeOf(next) }, boardings: boarded.boardings }
}

// A tap and the arrival straight after it, for replaying a game without the drive in between.
export function tap(state: GameState, id: number): GameState {
  const driven = drive(state, id)

  return driven ? arrive(driven.state, driven.bay).state : state
}

export function newGameFrom(size: number, lot: Vehicle[], bays: number, queue: number[]): GameState {
  const start = { size, lot, bays: new Array<Bay>(bays).fill(null), queue, taps: 0 }

  return { ...start, outcome: outcomeOf(start) }
}

// --- Dealing ---------------------------------------------------------------------------------------------

const FACINGS: Facing[] = ['up', 'down', 'left', 'right']

// The share of the lot's cells to try to cover with vehicles.
const DENSITY = 0.72
const BUS_SHARE = 0.4

function pick<T>(values: readonly T[], random: () => number): T {
  return values[Math.floor(random() * values.length)]
}

// An order the whole lot can drive off in, or null if some vehicles block each other for good. Driving off
// only ever clears paths, so taking any free vehicle first never spoils the rest.
export function clearingOrder(lot: Vehicle[], size: number, random: () => number = Math.random): Vehicle[] | null {
  let left = lot
  const order: Vehicle[] = []

  while (left.length > 0) {
    const free = left.filter((vehicle) => !isBlocked(left, size, vehicle))

    if (free.length === 0) {
      return null
    }

    const next = pick(free, random)
    order.push(next)
    left = left.filter((vehicle) => vehicle !== next)
  }

  return order
}

// Vehicles placed at random, each kept only if the lot can still be cleared with it there.
// Every vehicle comes out color 0, for `paint` to color.
export function parkVehicles(size: number, random: () => number = Math.random): Vehicle[] {
  const lot: Vehicle[] = []
  const target = Math.floor(size * size * DENSITY)
  let covered = 0

  for (let attempt = 0; attempt < size * size * 12 && covered < target; attempt += 1) {
    const kind: Kind = random() < BUS_SHARE ? 'bus' : 'car'
    const facing = pick(FACINGS, random)
    const across = isAcross(facing)
    const span = size - LENGTH[kind] + 1
    const vehicle: Vehicle = {
      id: lot.length,
      kind,
      color: 0,
      facing,
      row: Math.floor(random() * (across ? size : span)),
      column: Math.floor(random() * (across ? span : size)),
    }
    const grid = occupancy(lot, size)

    if (cellsOf(vehicle).some((cell) => grid[cell.row * size + cell.column] !== null)) {
      continue
    }

    if (clearingOrder([...lot, vehicle], size, () => 0) === null) {
      continue
    }

    lot.push(vehicle)
    covered += LENGTH[kind]
  }

  return lot
}

// Every color at least once, the rest at random.
function paint(lot: Vehicle[], colors: number, random: () => number): Vehicle[] {
  const palette = shuffled(
    Array.from({ length: lot.length }, (_, index) => (index < colors ? index : Math.floor(random() * colors))),
    random,
  )

  return lot.map((vehicle, index) => ({ ...vehicle, color: palette[index] }))
}

// Plays the vehicles off in `order` and writes the queue as it goes, so that order wins. When the bays are
// full, passengers fill one of the waiting vehicles; while there is room, it is a coin toss between seating a
// few and driving the next vehicle round.
export function queueFor(order: Vehicle[], bays: number, random: () => number = Math.random): number[] {
  const waiting: { vehicle: Vehicle; empty: number }[] = []
  const queue: number[] = []
  let next = 0

  function seat(count: number): void {
    const index = Math.floor(random() * waiting.length)
    const chosen = waiting[index]
    const seated = Math.min(count, chosen.empty)

    for (let passenger = 0; passenger < seated; passenger += 1) {
      queue.push(chosen.vehicle.color)
    }

    chosen.empty -= seated

    if (chosen.empty === 0) {
      waiting.splice(index, 1)
    }
  }

  while (next < order.length || waiting.length > 0) {
    const room = waiting.length < bays && next < order.length

    if (room && (waiting.length === 0 || random() < 0.5)) {
      waiting.push({ vehicle: order[next], empty: SEATS[order[next].kind] })
      next += 1
    } else {
      // With the bays full and vehicles still on the lot, one vehicle has to fill up to free its bay.
      const full = waiting.length === bays && next < order.length
      seat(full ? Infinity : 1 + Math.floor(random() * 3))
    }
  }

  return queue
}

// True when tapping the vehicles in this order clears the depot.
export function wins(state: GameState, order: Vehicle[]): boolean {
  let played = state

  for (const vehicle of order) {
    played = tap(played, vehicle.id)
  }

  return played.outcome === 'solved'
}

// A depot that can be solved: the queue is written from one winning order, and that order is replayed under
// the rules to prove it.
export function newGame(options: Partial<DealOptions> = {}, random: () => number = Math.random): GameState {
  const { size, colors, bays } = { ...DEFAULT_DEAL, ...options }

  for (;;) {
    const lot = paint(parkVehicles(size, random), colors, random)
    const order = clearingOrder(lot, size, random)

    if (!order || lot.length < colors) {
      continue
    }

    const game = newGameFrom(size, lot, bays, queueFor(order, bays, random))

    if (wins(game, order)) {
      return game
    }
  }
}
