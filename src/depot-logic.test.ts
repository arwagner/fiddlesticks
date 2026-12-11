import { test, expect } from 'vitest'
import {
  newGame,
  newGameFrom,
  drive,
  arrive,
  tap,
  refusalOf,
  blockersOf,
  cellsOf,
  clearingOrder,
  parkVehicles,
  queueFor,
  wins,
  fills,
  SEATS,
  type Vehicle,
} from './depot-logic'
import { seeded } from './seeded.test-helper'

function car(id: number, color: number, row: number, column: number, facing: Vehicle['facing']): Vehicle {
  return { id, kind: 'car', color, row, column, facing }
}

function bus(id: number, color: number, row: number, column: number, facing: Vehicle['facing']): Vehicle {
  return { id, kind: 'bus', color, row, column, facing }
}

function repeat(color: number, count: number): number[] {
  return new Array<number>(count).fill(color)
}

test('a vehicle covers its length along its facing from its top-left cell', () => {
  expect(cellsOf(car(0, 0, 1, 1, 'right'))).toEqual([
    { row: 1, column: 1 },
    { row: 1, column: 2 },
  ])
  expect(cellsOf(bus(0, 0, 0, 3, 'down'))).toEqual([
    { row: 0, column: 3 },
    { row: 1, column: 3 },
    { row: 2, column: 3 },
  ])
})

test('only vehicles ahead of the front block it, not those behind', () => {
  const lot = [car(0, 0, 2, 1, 'right'), car(1, 0, 2, 4, 'up'), car(2, 0, 2, 0, 'up')]

  expect(blockersOf(lot, 6, lot[0])).toEqual([1])
  expect(blockersOf(lot, 6, { ...lot[0], facing: 'left' })).toEqual([2])
})

test('a tap on a blocked vehicle is refused and changes nothing', () => {
  const game = newGameFrom(4, [car(0, 0, 0, 0, 'right'), car(1, 1, 0, 2, 'down')], 2, [
    ...repeat(0, 4),
    ...repeat(1, 4),
  ])

  expect(refusalOf(game, 0)).toBe('blocked')
  expect(drive(game, 0)).toBeNull()
})

test('a tap claims the leftmost free bay before the vehicle arrives, and nobody boards until it does', () => {
  const game = newGameFrom(4, [car(0, 0, 0, 0, 'up'), car(1, 1, 0, 1, 'up')], 3, [...repeat(0, 4), ...repeat(1, 4)])
  const driven = drive(game, 0)!

  expect(driven.bay).toBe(0)
  expect(driven.state.lot.map((vehicle) => vehicle.id)).toEqual([1])
  expect(driven.state.bays[0]).toMatchObject({ seated: 0, arrived: false })
  expect(driven.state.queue).toHaveLength(8)

  expect(drive(driven.state, 1)!.bay).toBe(1)
})

test('arriving lets the front passengers board, and a full vehicle leaves and frees its bay', () => {
  const game = newGameFrom(4, [car(0, 0, 0, 0, 'up'), car(1, 1, 0, 1, 'up')], 2, [...repeat(0, 5), ...repeat(1, 3)])
  const driven = drive(game, 0)!
  const arrived = arrive(driven.state, driven.bay)

  expect(arrived.boardings.map((boarding) => boarding.seat)).toEqual([0, 1, 2, 3])
  expect(arrived.boardings.filter(fills).map((boarding) => boarding.vehicle.id)).toEqual([0])
  expect(arrived.state.bays).toEqual([null, null])
  expect(arrived.state.queue).toEqual([0, ...repeat(1, 3)])
})

test('a passenger boards the leftmost vehicle of their color', () => {
  const game = newGameFrom(4, [car(0, 0, 0, 0, 'up'), car(1, 0, 0, 1, 'up')], 3, repeat(0, 8))
  const first = tap(game, 0)
  const second = tap(first, 1)

  // The first car filled and left on arrival, so the second has the leftmost bay.
  expect(first.bays[0]).toBeNull()
  expect(second.bays[0]).toBeNull()
  expect(second.outcome).toBe('solved')
})

test('the front passenger with no match waits, and holds up everyone behind', () => {
  const game = newGameFrom(4, [car(0, 0, 0, 0, 'up'), car(1, 1, 0, 1, 'up')], 2, [1, ...repeat(0, 4), ...repeat(1, 3)])
  const after = tap(game, 0)

  expect(after.bays[0]).toMatchObject({ seated: 0, arrived: true })
  expect(after.queue).toHaveLength(8)
})

test('every bay taken with no match for the front passenger is stuck', () => {
  const lot = [car(0, 0, 0, 0, 'up'), car(1, 1, 0, 1, 'up'), car(2, 2, 0, 2, 'up')]
  const game = newGameFrom(4, lot, 2, [...repeat(2, 4), ...repeat(0, 4), ...repeat(1, 4)])
  const after = tap(tap(game, 0), 1)

  expect(after.outcome).toBe('stuck')
  expect(refusalOf(after, 2)).toBe('gone')
})

test('a game is not stuck while a vehicle is still driving to its bay', () => {
  const lot = [car(0, 0, 0, 0, 'up'), car(1, 1, 0, 1, 'up')]
  const game = newGameFrom(4, lot, 2, [...repeat(1, 4), ...repeat(0, 4)])
  const first = tap(game, 0)
  const driving = drive(first, 1)!

  expect(driving.state.outcome).toBe('playing')
  expect(arrive(driving.state, driving.bay).state.outcome).toBe('solved')
})

test('a lot whose vehicles face each other head-on cannot be cleared', () => {
  const lot = [car(0, 0, 0, 0, 'right'), car(1, 0, 0, 2, 'left')]

  expect(clearingOrder(lot, 4)).toBeNull()
  expect(clearingOrder([car(0, 0, 0, 0, 'right'), car(1, 0, 0, 2, 'right')], 4)!.map((v) => v.id)).toEqual([1, 0])
})

test('parked vehicles never overlap, stay on the lot, and can all be cleared', () => {
  for (const seed of [1, 2, 3]) {
    const lot = parkVehicles(8, seeded(seed))
    const cells = lot.flatMap(cellsOf).map((cell) => `${cell.row},${cell.column}`)

    expect(new Set(cells).size).toBe(cells.length)
    expect(cells.every((key) => key.split(',').every((part) => Number(part) >= 0 && Number(part) < 8))).toBe(true)
    expect(clearingOrder(lot, 8)).not.toBeNull()
    expect(cells.length).toBeGreaterThan(30)
  }
})

test('the queue has one passenger per seat, of the seat’s color', () => {
  const order = [bus(0, 0, 0, 0, 'up'), car(1, 1, 0, 1, 'up'), car(2, 0, 0, 2, 'up')]
  const queue = queueFor(order, 2, seeded(4))

  expect(queue.filter((color) => color === 0)).toHaveLength(SEATS.bus + SEATS.car)
  expect(queue.filter((color) => color === 1)).toHaveLength(SEATS.car)
})

test('a new game can be solved, follows the knobs, and uses every color', () => {
  for (const seed of [5, 6, 7]) {
    const game = newGame({ size: 6, colors: 4, bays: 3 }, seeded(seed))

    expect(game.size).toBe(6)
    expect(game.bays).toHaveLength(3)
    expect(new Set(game.lot.map((vehicle) => vehicle.color))).toEqual(new Set([0, 1, 2, 3]))
    expect(game.outcome).toBe('playing')
    expect(game.queue).toHaveLength(game.lot.reduce((seats, vehicle) => seats + SEATS[vehicle.kind], 0))
  }
})

test('the biggest depot deals quickly', () => {
  const began = performance.now()
  newGame({ size: 10, colors: 6, bays: 3 }, seeded(8))

  expect(performance.now() - began).toBeLessThan(1000)
})

test('replaying the wrong order can lose', () => {
  const lot = [car(0, 0, 0, 0, 'up'), car(1, 1, 0, 1, 'up'), car(2, 2, 0, 2, 'up')]
  const game = newGameFrom(4, lot, 2, [...repeat(2, 4), ...repeat(0, 4), ...repeat(1, 4)])

  expect(wins(game, lot)).toBe(false)
  expect(wins(game, [lot[2], lot[0], lot[1]])).toBe(true)
})
