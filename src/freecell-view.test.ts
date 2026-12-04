// @vitest-environment jsdom
import { test, expect, beforeEach } from 'vitest'
import { setupFreeCell } from './freecell'
import {
  CASCADE_COUNT,
  fullDeck,
  newGame,
  places,
  type Card,
  type GameState,
  type Move,
  type Place,
} from './freecell-logic'
import { freeCellLayout, placeRect, cascadeCardRects, hintRects, type Rect } from './freecell-layout'
import { firstMoveToWin } from './freecell-solver'
import type { Search } from './freecell-search'
import { drag, press, type PagePoint } from './gestures.test-helper'
import { seeded } from './seeded.test-helper'
import { rankLabels, pips } from './cards'

// Wide enough for the board at full size, so a board pixel is a page pixel.
const WIDTH = 800
const layout = freeCellLayout(WIDTH)

// Each card index drawn since the canvas was last cleared: its text ("9♠") and where it was written.
let written: { text: string; x: number; y: number }[] = []

// Each hint outline drawn since the canvas was last cleared: the box its path spans, and whether it is dashed.
let outlines: { box: Rect; dashed: boolean }[] = []

// The colour card-draw.ts draws a hint in.
const LIT = '#ffe08a'

// Tells the board its container has been resized, as the browser's ResizeObserver would.
let resize: () => void = () => undefined

// jsdom has no layout and draws nothing: the container reports a width, the canvas sits at the page's origin
// as wide as the container, and its context only notes the card indexes written on it.
function stubLayoutAndCanvas(): void {
  let path: { x: number; y: number }[] = []
  let dash: number[] = []
  const recorded: Record<string, unknown> = {
    clearRect: () => {
      written = []
      outlines = []
    },
    beginPath: () => {
      path = []
    },
    moveTo: (x: number, y: number) => path.push({ x, y }),
    arcTo: (x1: number, y1: number, x2: number, y2: number) => path.push({ x: x1, y: y1 }, { x: x2, y: y2 }),
    setLineDash: (segments: number[]) => {
      dash = segments
    },
    stroke: () => {
      if (recorded.strokeStyle !== LIT) {
        return
      }

      const xs = path.map((point) => point.x)
      const ys = path.map((point) => point.y)
      const [x, y] = [Math.min(...xs), Math.min(...ys)]

      outlines.push({ box: { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }, dashed: dash.length > 0 })
    },
    fillText: (text: string, x: number, y: number) => {
      written.push({ text, x, y })
    },
    measureText: () => ({ width: 0 }),
  }
  const context = new Proxy(recorded, {
    get: (target, name: string) => {
      if (!(name in target)) {
        target[name] = () => undefined
      }

      return target[name]
    },
    set: (target, name: string, value: unknown) => {
      target[name] = value
      return true
    },
  })

  HTMLCanvasElement.prototype.getContext = (() => context) as unknown as HTMLCanvasElement['getContext']
  HTMLCanvasElement.prototype.getBoundingClientRect = () => new DOMRect(0, 0, WIDTH, 600)
  Object.defineProperty(HTMLCanvasElement.prototype, 'clientWidth', { value: WIDTH, configurable: true })
  globalThis.ResizeObserver = class {
    constructor(callback: ResizeObserverCallback) {
      resize = () => callback([], this as unknown as ResizeObserver)
    }
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver
}

const allPlaces: Place[] = [...places('cascade'), ...places('free-cell'), ...places('foundation')]

// Where every card on the board is drawn now, by its index.
function whereIsEvery(): Record<string, Place | null> {
  return Object.fromEntries(written.map(({ text }) => [text, whereIs(text)]))
}

// Where a card is drawn now, found from the first place whose column and row its index was written in.
function whereIs(text: string): Place | null {
  const drawn = written.find((each) => each.text === text)

  if (!drawn) {
    return null
  }

  return (
    allPlaces.find((place) => {
      const rect = placeRect(place, layout)
      const inColumn = drawn.x >= rect.x && drawn.x < rect.x + rect.w
      const inRow = place.kind === 'cascade' ? drawn.y >= rect.y : drawn.y < rect.y + rect.h

      return inColumn && inRow
    }) ?? null
  )
}

beforeEach(() => {
  document.body.innerHTML = ''
  written = []
  outlines = []
  stubLayoutAndCanvas()
})

// A card's index as drawn on it: "9♠".
const indexOf = ({ rank, suit }: Card) => `${rankLabels[rank - 1]}${pips[suit]}`
const card = (rank: number, suit: Card['suit']): Card => ({ rank, suit })
const cascade = (index: number): Place => ({ kind: 'cascade', index })
const freeCell = (index: number): Place => ({ kind: 'free-cell', index })
const foundation = (index: number): Place => ({ kind: 'foundation', index })

// A game with these cascades (padded to eight), free cells and foundations, and no history.
function table(
  cascades: Card[][],
  freeCells: (Card | null)[] = [null, null, null, null],
  foundations: Card[][] = [[], [], [], []],
): GameState {
  return {
    cascades: [...cascades, ...Array.from({ length: CASCADE_COUNT - cascades.length }, () => [])],
    freeCells,
    foundations,
    past: [],
  }
}

// The solver, answering at once rather than in a worker.
const searchNow: Search = (state) => Promise.resolve(firstMoveToWin({ ...state, past: [] }))

// Lets the searches the board started answer.
const searchesEnd = () => new Promise((resolve) => setTimeout(resolve))

function mount(createGame: () => GameState, search: Search = searchNow) {
  const element = document.createElement('div')
  let width = WIDTH
  Object.defineProperty(element, 'clientWidth', { get: () => width })
  document.body.appendChild(element)
  setupFreeCell(element, createGame, search)

  const canvas = element.querySelector<HTMLCanvasElement>('#freecell-canvas')!
  const at =
    (rect: Rect, down = rect.h / 2) =>
    (): PagePoint => ({ target: canvas, clientX: rect.x + rect.w / 2, clientY: rect.y + down })

  return {
    element,
    resizeTo: (newWidth: number) => {
      width = newWidth
      resize()
    },
    // The middle of a place: a free cell's or foundation's card, or a cascade's first card.
    place: (place: Place) => at(placeRect(place, layout)),
    // A cascade's card, on the strip that still shows when cards lie over it, in the game as dealt.
    card: (state: GameState, index: number, cardIndex: number) =>
      at(cascadeCardRects(index, state, layout)[cardIndex], 4),
    status: () => element.querySelector('#freecell-status')!.textContent,
    undoButton: () => element.querySelector<HTMLButtonElement>('#freecell-undo')!,
    newButton: () => element.querySelector<HTMLButtonElement>('#freecell-new')!,
    hintButton: () => element.querySelector<HTMLButtonElement>('#freecell-hint')!,
  }
}

test('the board opens with a canvas that a finger drag plays on, and a status line counting the foundations', () => {
  const { element, status } = mount(() => newGame(seeded(1)))

  expect(element.querySelector('#freecell-canvas')).not.toBeNull()
  expect(status()).toBe('0 of 52 cards on the foundations')
})

test('dragging a card onto a cascade that takes it moves it there', () => {
  const state = table([[card(13, 'clubs'), card(9, 'spades')], [card(10, 'hearts')]])
  const board = mount(() => state)

  expect(whereIs('9♠')).toEqual(cascade(0))

  // The press, a move on the way over the free cells, then the release and the click that follows it.
  drag([board.card(state, 0, 1), board.place(freeCell(2)), board.place(cascade(1))])

  expect(whereIs('9♠')).toEqual(cascade(1))
  expect(board.undoButton().disabled).toBe(false)
})

test('a sequence dragged onto a cascade moves with it', () => {
  const state = table([[card(13, 'clubs'), card(9, 'spades'), card(8, 'hearts')], [card(10, 'hearts')]])
  const board = mount(() => state)

  drag([board.card(state, 0, 1), board.place(cascade(1))])

  expect(whereIs('9♠')).toEqual(cascade(1))
  expect(whereIs('8♥')).toEqual(cascade(1))
  expect(whereIs('K♣')).toEqual(cascade(0))
})

test('an illegal drop leaves the board as it was', () => {
  const state = table([[card(13, 'clubs'), card(9, 'spades'), card(8, 'hearts')], [card(4, 'clubs')]])
  const board = mount(() => state)
  const before = whereIsEvery()

  drag([board.card(state, 0, 1), board.place(cascade(1))]) // the Nine is not one below the Four
  expect(whereIsEvery()).toEqual(before)

  drag([board.card(state, 0, 1), board.place(foundation(0))]) // two cards cannot go onto a foundation
  expect(whereIsEvery()).toEqual(before)

  drag([board.card(state, 0, 0), board.place(cascade(1))]) // the King, Nine and Eight are not a sequence
  expect(whereIsEvery()).toEqual(before)

  drag([board.card(state, 0, 2), board.place(cascade(0))]) // dropped back where it came from
  expect(whereIsEvery()).toEqual(before)
  expect(board.undoButton().disabled).toBe(true)
})

test('a card dragged into a free cell and out again lands where it is dropped', () => {
  const state = table([[card(13, 'clubs'), card(5, 'diamonds')], [card(6, 'spades')]])
  const board = mount(() => state)

  drag([board.card(state, 0, 1), board.place(freeCell(3))])
  expect(whereIs('5♦')).toEqual(freeCell(3))

  drag([board.place(freeCell(3)), board.place(cascade(1))])
  expect(whereIs('5♦')).toEqual(cascade(1))
})

test('a tap sends an Ace to a foundation', () => {
  const state = table([[card(9, 'spades'), card(1, 'diamonds')], [card(4, 'clubs')]])
  const board = mount(() => state)

  press(board.card(state, 0, 1))

  expect(whereIs('A♦')).toEqual(foundation(0))
  expect(board.status()).toBe('1 of 52 cards on the foundations')
})

test('a tap on a card with nowhere to go, or on an empty foundation, does nothing', () => {
  // The Five of diamonds has no black Six to go onto, no empty cascade and no empty free cell.
  const full = [card(3, 'spades'), card(3, 'clubs'), card(4, 'spades'), card(4, 'clubs')]
  const others = [2, 7, 8, 9, 10, 11, 12].map((rank) => [card(rank, 'hearts')])
  const state = table([[card(13, 'clubs'), card(5, 'diamonds')], ...others], full)
  const board = mount(() => state)
  const before = whereIsEvery()

  press(board.card(state, 0, 1))
  press(board.place(foundation(0)))

  expect(whereIsEvery()).toEqual(before)
  expect(board.undoButton().disabled).toBe(true)
})

test('Undo is disabled at the start and takes back the last move', () => {
  const state = table([
    [card(9, 'spades'), card(1, 'diamonds')],
    [card(10, 'hearts'), card(2, 'clubs')],
  ])
  const board = mount(() => state)

  expect(board.undoButton().disabled).toBe(true)

  press(board.card(state, 0, 1))
  expect(board.status()).toBe('1 of 52 cards on the foundations')

  press(board.undoButton)
  expect(whereIs('A♦')).toEqual(cascade(0))
  expect(board.status()).toBe('0 of 52 cards on the foundations')
  expect(board.undoButton().disabled).toBe(true)

  // The Ace is back at the foot of its cascade, where a tap still finds it.
  press(board.card(state, 0, 1))
  expect(board.status()).toBe('1 of 52 cards on the foundations')
})

test('a game one move from solved says it is solved when that move is made', () => {
  const bySuit = (suit: Card['suit']) => fullDeck().filter((each) => each.suit === suit)
  const king = card(13, 'spades')
  const state = table(
    [],
    [null, king, null, null],
    [bySuit('hearts'), bySuit('diamonds'), bySuit('clubs'), bySuit('spades').slice(0, -1)],
  )
  const board = mount(() => state)

  expect(board.status()).toBe('51 of 52 cards on the foundations')

  drag([board.place(freeCell(1)), board.place(foundation(3))])

  expect(board.status()).toBe('Solved! All 52 cards are on the foundations.')
})

test('New game deals again', () => {
  const deals = [table([[card(9, 'spades'), card(1, 'diamonds')]]), newGame(seeded(2))]
  let dealt = 0
  const board = mount(() => deals[dealt++])

  press(board.card(deals[0], 0, 1))
  expect(board.undoButton().disabled).toBe(false)

  press(board.newButton)

  expect(dealt).toBe(2)
  // Every card of the second deal is drawn in the cascade it was dealt to.
  deals[1].cascades.forEach((cards, index) => {
    cards.forEach((each) => expect(whereIs(indexOf(each))).toEqual(cascade(index)))
  })
  expect(board.status()).toBe('0 of 52 cards on the foundations')
  expect(board.undoButton().disabled).toBe(true)
})

// One pointer's event, sent on its own: which pointer sends it is the point of the test.
function pointer(type: string, aim: () => PagePoint, pointerId: number): void {
  const { target, clientX, clientY } = aim()
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX, clientY })
  Object.defineProperty(event, 'pointerId', { value: pointerId })
  target.dispatchEvent(event)
}

test('a second finger neither takes over nor drops the cards the first finger is dragging', () => {
  const state = table([[card(13, 'clubs'), card(9, 'spades')], [card(10, 'hearts')], [card(1, 'diamonds')]])
  const board = mount(() => state)

  pointer('pointerdown', board.card(state, 0, 1), 1)
  pointer('pointermove', board.place(freeCell(2)), 1)

  // A second finger taps the Ace, which a tap would send to a foundation, and lifts off over a free cell.
  pointer('pointerdown', board.card(state, 2, 0), 2)
  pointer('pointerup', board.place(freeCell(0)), 2)
  expect(whereIs('A♦')).toEqual(cascade(2))
  expect(whereIs('9♠')).not.toEqual(freeCell(0))

  pointer('pointermove', board.place(cascade(1)), 1)
  pointer('pointerup', board.place(cascade(1)), 1)
  expect(whereIs('9♠')).toEqual(cascade(1))
})

test('a resize in the middle of a drag puts the lifted cards back', () => {
  const state = table([[card(13, 'clubs'), card(9, 'spades')], [card(10, 'hearts')]])
  const board = mount(() => state)

  pointer('pointerdown', board.card(state, 0, 1), 1)
  pointer('pointermove', board.place(freeCell(2)), 1)
  board.resizeTo(WIDTH - 100)
  pointer('pointerup', board.place(cascade(1)), 1)

  expect(board.undoButton().disabled).toBe(true)
})

const bySuit = (suit: Card['suit']) => fullDeck().filter((each) => each.suit === suit)

// Nothing can move: a red card at the foot of every cascade and a King in every free cell.
function stuck(): GameState {
  const reds = [2, 4, 6, 8].flatMap((rank) => [card(rank, 'hearts'), card(rank, 'diamonds')])
  const kings = (['hearts', 'diamonds', 'clubs', 'spades'] as const).map((suit) => card(13, suit))

  return table(
    reds.map((red) => [red]),
    kings,
  )
}

test('Hint outlines the cards of a move toward a win, and dashes round where they go', async () => {
  const state = newGame(seeded(1))
  const board = mount(() => state)

  await searchesEnd()
  expect(outlines).toEqual([])

  press(board.hintButton)

  const rects = hintRects(firstMoveToWin(state)!, state, layout)

  expect(outlines).toEqual([
    { box: rects.cards, dashed: false },
    { box: rects.to, dashed: true },
  ])
})

// One pour from solved: the King of spades is the last card left.
function oneFromSolved(): GameState {
  return table(
    [[card(13, 'spades')]],
    [null, null, null, null],
    [bySuit('hearts'), bySuit('diamonds'), bySuit('clubs'), bySuit('spades').slice(0, -1)],
  )
}

test('a move puts the hint away', async () => {
  const state = oneFromSolved()
  const board = mount(() => state)

  await searchesEnd()
  press(board.hintButton)
  expect(outlines).toHaveLength(2)

  press(board.card(state, 0, 0))

  expect(board.status()).toBe('Solved! All 52 cards are on the foundations.')
  expect(outlines).toEqual([])
})

test('Hint is disabled once the game is solved', async () => {
  const state = oneFromSolved()
  const board = mount(() => state)

  await searchesEnd()
  expect(board.hintButton().disabled).toBe(false)

  press(board.card(state, 0, 0))
  await searchesEnd()

  expect(board.hintButton().disabled).toBe(true)
})

test('Hint is disabled from the deal when there is no way to win, and enabled again on a deal that can be won', async () => {
  let deal = stuck
  const board = mount(() => deal())

  await searchesEnd()
  expect(board.hintButton().disabled).toBe(true)

  deal = () => newGame(seeded(1))
  press(board.newButton)
  await searchesEnd()

  expect(board.hintButton().disabled).toBe(false)
})

test('a move to where the search finds no way to win disables Hint, and undoing it enables Hint again', async () => {
  // This search finds no way to win once the free cells hold a card.
  const search: Search = (state) =>
    Promise.resolve(state.freeCells.some((each) => each) ? null : { from: cascade(0), to: freeCell(0), count: 1 })
  const state = newGame(seeded(1))
  const board = mount(() => state, search)

  await searchesEnd()
  expect(board.hintButton().disabled).toBe(false)

  drag([board.card(state, 0, 6), board.place(freeCell(0))])
  await searchesEnd()
  expect(board.hintButton().disabled).toBe(true)

  press(board.undoButton)
  await searchesEnd()
  expect(board.hintButton().disabled).toBe(false)
})

test('Hint pressed while the search runs shows the move when the search ends', async () => {
  const pending: ((move: Move | null) => void)[] = []
  const state = newGame(seeded(1))
  const board = mount(
    () => state,
    () => new Promise((resolve) => pending.push(resolve)),
  )

  expect(board.hintButton().disabled).toBe(false)

  press(board.hintButton)
  expect(outlines).toEqual([])

  const move = firstMoveToWin(state)!
  pending[0](move)
  await searchesEnd()

  const rects = hintRects(move, state, layout)
  expect(outlines).toEqual([
    { box: rects.cards, dashed: false },
    { box: rects.to, dashed: true },
  ])
})

test('an answer about an arrangement the player has moved on from is dropped', async () => {
  const pending: ((move: Move | null) => void)[] = []
  let seed = 1
  const board = mount(
    () => newGame(seeded(seed++)),
    () => new Promise((resolve) => pending.push(resolve)),
  )

  press(board.newButton)
  pending[0](null)
  await searchesEnd()

  expect(board.hintButton().disabled).toBe(false)
})
