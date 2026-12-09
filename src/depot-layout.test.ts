import { test, expect } from 'vitest'
import {
  depotLayout,
  bayRect,
  passengerPoint,
  vehicleRect,
  vehicleAt,
  drivePath,
  departPath,
  pathLength,
  pointAlong,
} from './depot-layout'
import type { Vehicle } from './depot-logic'

const layout = depotLayout(6, 4, 40, 400)

function car(id: number, row: number, column: number, facing: Vehicle['facing']): Vehicle {
  return { id, kind: 'car', color: 0, row, column, facing }
}

test('the queue sits above the bays, and the bays above the lot', () => {
  const front = passengerPoint(0, layout)
  const bay = bayRect(0, layout)

  expect(front.y).toBeLessThan(bay.y)
  expect(bay.y + bay.h).toBeLessThan(layout.lot.y)
  expect(layout.lot.y + layout.lot.h).toBeLessThan(layout.height)
})

test('the board fits the width it is given', () => {
  expect(layout.width).toBeCloseTo(400)
  expect(bayRect(0, layout).x).toBeGreaterThan(0)
  expect(bayRect(3, layout).x + bayRect(3, layout).w).toBeLessThan(layout.width)
})

test('the queue winds: the second row runs back the other way, behind the first', () => {
  const lastOfFront = passengerPoint(layout.perRow - 1, layout)
  const firstOfSecond = passengerPoint(layout.perRow, layout)

  expect(firstOfSecond.x).toBeCloseTo(lastOfFront.x)
  expect(firstOfSecond.y).toBeLessThan(lastOfFront.y)
})

test('a point on a vehicle hits that vehicle, and a point on bare lot hits nothing', () => {
  const lot = [car(0, 1, 1, 'right'), car(1, 3, 0, 'down')]
  const rect = vehicleRect(lot[0], layout)

  expect(rect.w).toBeCloseTo(2 * layout.cell)
  expect(vehicleAt({ x: rect.x + rect.w * 0.9, y: rect.y + rect.h / 2 }, lot, layout)).toBe(0)
  expect(vehicleAt({ x: layout.lot.x + 5.5 * layout.cell, y: layout.lot.y + 5.5 * layout.cell }, lot, layout)).toBe(
    null,
  )
})

test('a drive leaves the lot along the vehicle’s facing and ends in the middle of its bay', () => {
  const vehicle = car(0, 4, 2, 'down')
  const path = drivePath(vehicle, 2, layout)
  const bay = bayRect(2, layout)
  const end = path[path.length - 1]

  expect(path[1].x).toBeCloseTo(path[0].x)
  expect(path[1].y).toBeGreaterThan(layout.lot.y + layout.lot.h)
  expect(end).toEqual({ x: bay.x + bay.w / 2, y: bay.y + bay.h / 2 })
})

test('every leg of a drive is straight along the road, never across the lot', () => {
  for (const facing of ['up', 'down', 'left', 'right'] as const) {
    const path = drivePath(car(0, 2, 2, facing), 0, layout)

    for (let index = 1; index < path.length; index += 1) {
      const straight = path[index].x === path[index - 1].x || path[index].y === path[index - 1].y
      expect(straight).toBe(true)
    }
  }
})

test('a point along a path follows its legs and heads the way the leg runs', () => {
  const path = [
    { x: 0, y: 100 },
    { x: 0, y: 0 },
    { x: 50, y: 0 },
  ]

  expect(pathLength(path)).toBe(150)
  expect(pointAlong(path, 40)).toEqual({ x: 0, y: 60, heading: 0 })
  expect(pointAlong(path, 120).x).toBe(20)
  expect(pointAlong(path, 120).heading).toBeCloseTo(Math.PI / 2)
  expect(pointAlong(path, 999)).toMatchObject({ x: 50, y: 0 })
})

test('a full vehicle leaves its bay off the right of the board', () => {
  const path = departPath(1, layout)

  expect(path[path.length - 1].x).toBeGreaterThan(layout.width)
})
