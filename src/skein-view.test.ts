// @vitest-environment jsdom
import { test, expect, beforeEach, vi } from 'vitest'
import { setupSkein } from './skein'
import { newGameFrom, STITCHES, type GameState } from './skein-logic'
import { skeinLayout, laneSpoolRect, laneRect } from './skein-layout'
import { press } from './gestures.test-helper'

// jsdom draws nothing, so the canvas hands back a context that records nothing and refuses nothing. What
// is under test is the wiring (hooks, winding, retry), not the pixels.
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
  // Reduced motion shows a hook's last state at once, so a test never waits on an animation frame.
  window.matchMedia = ((query: string) => ({ matches: true, media: query })) as typeof window.matchMedia
})

function repeat(color: number, count: number): number[] {
  return new Array<number>(count).fill(color)
}

// Color 2's stitches come first, then 1's, then 0's. Two spindles.
const LANES = [[0], [1, 2], [2]]
const RING = [...repeat(2, 2 * STITCHES), ...repeat(1, STITCHES), ...repeat(0, STITCHES)]
const WIDTH = 280 // what the view falls back to when jsdom reports no container width
const HEIGHT = 768 - 32 // jsdom's window, less the space the view keeps under the board

function mount(game: () => GameState = () => newGameFrom(RING, LANES, 2)) {
  const element = document.createElement('div')
  document.body.appendChild(element)
  setupSkein(element, {}, game)

  return element
}

function tapLane(element: HTMLElement, lane: number): void {
  const canvas = element.querySelector<HTMLCanvasElement>('#skein-canvas')!
  const layout = skeinLayout(3, 2, 2, RING.length, { width: WIDTH, height: HEIGHT })
  const rect = laneSpoolRect(lane, 0, layout)

  press(() => ({ target: canvas, clientX: rect.x + rect.w / 2, clientY: rect.y + rect.h / 2 }))
}

function text(element: HTMLElement, selector: string): string {
  return element.querySelector(selector)!.textContent ?? ''
}

test('the skein opens with every stitch on the ring and nothing to retry', () => {
  const element = mount()

  expect(element.querySelector('#skein-canvas')).not.toBeNull()
  expect(text(element, '#skein-status')).toBe(`Stitches: ${RING.length}`)
  expect(element.querySelector<HTMLButtonElement>('#skein-retry')!.disabled).toBe(true)
})

test('hooking a spool of the color at the needle winds its stitches off the ring', () => {
  const element = mount()

  tapLane(element, 2)

  expect(text(element, '#skein-status')).toBe(`Stitches: ${RING.length - STITCHES}`)
  expect(element.querySelector<HTMLButtonElement>('#skein-retry')!.disabled).toBe(false)
})

test('a tap on an empty lane says so and hooks nothing', () => {
  const element = mount()

  tapLane(element, 2)
  tapLane(element, 2)

  expect(text(element, '#skein-note')).toBe('That lane is empty.')
  expect(text(element, '#skein-status')).toBe(`Stitches: ${RING.length - STITCHES}`)
})

test('a tap below the lanes’ top spool still hooks the lane', () => {
  const element = mount()
  const canvas = element.querySelector<HTMLCanvasElement>('#skein-canvas')!
  const layout = skeinLayout(3, 2, 2, RING.length, { width: WIDTH, height: HEIGHT })
  const rect = laneRect(2, layout)

  press(() => ({ target: canvas, clientX: rect.x + rect.w / 2, clientY: rect.y + rect.h - 2 }))

  expect(text(element, '#skein-status')).toBe(`Stitches: ${RING.length - STITCHES}`)
})

test('winding every stitch off solves the skein', () => {
  const element = mount()

  tapLane(element, 2)
  tapLane(element, 1)
  tapLane(element, 1)
  tapLane(element, 0)

  expect(text(element, '#skein-status')).toBe('Solved in 4 hooks.')
})

test('filling the spindles with the wrong colors is stuck, and Retry deals the same skein again', () => {
  const element = mount()

  tapLane(element, 0)
  tapLane(element, 1)

  expect(element.querySelector('#skein-note')!.classList.contains('skein-note-stuck')).toBe(true)
  expect(text(element, '#skein-note')).toMatch(/^Stuck/)

  element.querySelector<HTMLButtonElement>('#skein-retry')!.click()

  expect(text(element, '#skein-status')).toBe(`Stitches: ${RING.length}`)
  expect(element.querySelector('#skein-note')!.classList.contains('skein-note-stuck')).toBe(false)
})

test('New puzzle deals a fresh skein', () => {
  let dealt = 0
  const element = mount(() => {
    dealt += 1
    return newGameFrom(RING, LANES, 2)
  })

  element.querySelector<HTMLButtonElement>('#skein-new')!.click()

  expect(dealt).toBe(2)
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

test('stitches wind off one at a time, and later hooks wait their turn behind the first', () => {
  const clock = withMotion()
  const element = mount()

  tapLane(element, 2)
  tapLane(element, 1)
  tapLane(element, 1)
  expect(text(element, '#skein-status')).toBe(`Stitches: ${RING.length}`)

  // The spool goes up to its spindle before anything winds.
  clock.advance(320)
  const partway = Number(text(element, '#skein-status').replace('Stitches: ', ''))
  expect(partway).toBeLessThan(RING.length)
  expect(partway).toBeGreaterThan(RING.length - STITCHES)

  // Once the 2s are off, the 1s wind onto the spool already waiting for them.
  clock.advance(3000)
  expect(text(element, '#skein-status')).toBe(`Stitches: ${STITCHES}`)
  vi.restoreAllMocks()
})
