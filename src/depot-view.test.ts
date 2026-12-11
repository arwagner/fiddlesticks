// @vitest-environment jsdom
import { test, expect, beforeEach, vi } from 'vitest'
import { setupDepot } from './depot'
import { newGameFrom, type DealOptions, type GameState, type Vehicle } from './depot-logic'
import { depotLayout, vehicleRect } from './depot-layout'
import { press } from './gestures.test-helper'

// jsdom draws nothing, so the canvas hands back a context that records nothing and refuses nothing. What
// is under test is the wiring (taps, boarding, retry), not the pixels.
function stubCanvas(): void {
  const context = new Proxy(
    {},
    {
      get: (target: Record<string, unknown>, name: string) => {
        if (!(name in target)) {
          target[name] = () => undefined
        }

        return target[name]
      },
      set: () => true,
    },
  )

  HTMLCanvasElement.prototype.getContext = (() => context) as unknown as HTMLCanvasElement['getContext']
  HTMLCanvasElement.prototype.getBoundingClientRect = function boundingRect(this: HTMLCanvasElement) {
    return {
      left: 0,
      top: 0,
      right: this.width,
      bottom: this.height,
      width: this.width,
      height: this.height,
    } as DOMRect
  }
}

beforeEach(() => {
  document.body.innerHTML = ''
  stubCanvas()
  // Reduced motion lands a vehicle in its bay at once, so a test never waits on an animation frame.
  window.matchMedia = ((query: string) => ({ matches: true, media: query })) as typeof window.matchMedia
})

function car(id: number, color: number, row: number, column: number, facing: Vehicle['facing']): Vehicle {
  return { id, kind: 'car', color, row, column, facing }
}

function repeat(color: number, count: number): number[] {
  return new Array<number>(count).fill(color)
}

// Car 0 is blocked by car 1 until car 1 has gone. Car 2's passengers are at the front.
const LOT = [car(0, 0, 3, 0, 'right'), car(1, 1, 2, 2, 'down'), car(2, 2, 0, 0, 'up')]
const QUEUE = [...repeat(2, 4), ...repeat(1, 4), ...repeat(0, 4)]
const WIDTH = 280 // what the view falls back to when jsdom reports no container width
const HEIGHT = 768 - 32 // jsdom's window, less the space the view keeps under the board

function mount(game: () => GameState = () => newGameFrom(4, LOT, 2, QUEUE)) {
  const element = document.createElement('div')
  document.body.appendChild(element)
  setupDepot(element, {}, game)

  return element
}

function tapVehicle(element: HTMLElement, vehicle: Vehicle): void {
  const canvas = element.querySelector<HTMLCanvasElement>('#depot-canvas')!
  const layout = depotLayout(4, 2, QUEUE.length, { width: WIDTH, height: HEIGHT })
  const rect = vehicleRect(vehicle, layout)

  press(() => ({ target: canvas, clientX: rect.x + rect.w / 2, clientY: rect.y + rect.h / 2 }))
}

function text(element: HTMLElement, selector: string): string {
  return element.querySelector(selector)!.textContent ?? ''
}

test('the depot opens with the whole queue waiting and nothing to retry', () => {
  const element = mount()

  expect(element.querySelector('#depot-canvas')).not.toBeNull()
  expect(text(element, '#depot-status')).toBe('Waiting: 12')
  expect(element.querySelector<HTMLButtonElement>('#depot-retry')!.disabled).toBe(true)
})

test('tapping a free vehicle sends it to a bay, where the front passengers board it', () => {
  const element = mount()

  tapVehicle(element, LOT[2])

  expect(text(element, '#depot-status')).toBe('Waiting: 8')
})

test('a blocked vehicle stays put and says something is in the way', () => {
  const element = mount()

  tapVehicle(element, LOT[0])

  expect(text(element, '#depot-note')).toBe('Something is in the way.')
  expect(element.querySelector<HTMLButtonElement>('#depot-retry')!.disabled).toBe(true)
})

test('clearing every passenger solves the depot', () => {
  const element = mount()

  tapVehicle(element, LOT[2])
  tapVehicle(element, LOT[1])
  tapVehicle(element, LOT[0])

  expect(text(element, '#depot-status')).toBe('Solved in 3 taps.')
})

test('filling the bays with the wrong colors is stuck, and Retry deals the same depot again', () => {
  const element = mount()

  tapVehicle(element, LOT[1])
  tapVehicle(element, LOT[0])

  expect(element.querySelector('#depot-note')!.classList.contains('depot-note-stuck')).toBe(true)
  expect(text(element, '#depot-note')).toMatch(/^Stuck/)

  element.querySelector<HTMLButtonElement>('#depot-retry')!.click()

  expect(text(element, '#depot-status')).toBe('Waiting: 12')
  expect(element.querySelector('#depot-note')!.classList.contains('depot-note-stuck')).toBe(false)
})

test('a new puzzle follows the knobs in the toolbar', () => {
  const asked: Partial<DealOptions>[] = []
  const element = mount()
  element.innerHTML = ''
  setupDepot(element, {}, (options) => {
    asked.push(options)
    return newGameFrom(4, LOT, 2, QUEUE)
  })

  element.querySelector<HTMLSelectElement>('#depot-size')!.value = '6'
  element.querySelector<HTMLSelectElement>('#depot-colors')!.value = '3'
  element.querySelector<HTMLSelectElement>('#depot-bays')!.dispatchEvent(new Event('change'))

  expect(asked[asked.length - 1]).toEqual({ size: 6, colors: 3, bays: 4 })
})

// Motion on, with the clock and the animation frames in the test's hands.
function withMotion(): { advance: (ms: number) => void } {
  let now = 0
  let frames: FrameRequestCallback[] = []
  window.matchMedia = ((query: string) => ({ matches: false, media: query })) as typeof window.matchMedia
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  window.requestAnimationFrame = (callback) => {
    frames.push(callback)
    return frames.length
  }

  return {
    advance: (ms) => {
      for (let elapsed = 0; elapsed < ms; elapsed += 16) {
        now += 16
        const due = frames
        frames = []
        due.forEach((callback) => callback(now))
      }
    },
  }
}

test('passengers leave the queue one after another to board, and the end waits until the last one sits down', () => {
  const clock = withMotion()
  const element = mount(() => newGameFrom(4, [car(0, 2, 0, 0, 'up')], 2, repeat(2, 4)))

  tapVehicle(element, car(0, 2, 0, 0, 'up'))
  expect(text(element, '#depot-status')).toBe('Waiting: 4')

  // The car drives round to its bay, and the first passenger sets off as it arrives.
  for (let frame = 0; frame < 300 && text(element, '#depot-status') === 'Waiting: 4'; frame += 1) {
    clock.advance(16)
  }

  expect(text(element, '#depot-status')).toBe('Waiting: 3')
  clock.advance(150)
  expect(text(element, '#depot-status')).toBe('Waiting: 2')

  clock.advance(2000)
  expect(text(element, '#depot-status')).toBe('Solved in 1 tap.')
  vi.restoreAllMocks()
})
