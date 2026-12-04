// Where FreeCell's places and cards sit at whatever width the page gives us (no DOM). The view both draws
// from this and hit-tests against it, so a tap always lands on the card the player aimed at.
import { CASCADE_COUNT, FOUNDATION_COUNT, places, type GameState, type Move, type Place } from './freecell-logic'
import { FACE_UP_FAN_STEP } from './cards'
import { pointInRect, type Rect } from './solitaire-rules'

export type { Rect } from './solitaire-rules'

// A point on the board, in board pixels.
export type Point = { x: number; y: number }

// Sizes at scale 1, in canvas pixels.
export const CARD_W = 86
export const CARD_H = 120
export const GAP_X = 12
export const GAP_Y = 20 // between the top row and the cascades
export const MARGIN = 12
// The fan step a cascade uses while it has room.
export const FULL_FAN_STEP = FACE_UP_FAN_STEP
// The strip at the top of a card where its rank and suit are drawn. However long a cascade grows, its fan
// step never drops below this, so every card's rank and suit stay showing.
export const INDEX_H = 30
// How tall the board may grow. A cascade too long to fit at FULL_FAN_STEP closes up its fan to stay within it.
export const MAX_HEIGHT = 860

// Eight cascades side by side, a gap apart, with a margin either side.
const BOARD_W = CASCADE_COUNT * CARD_W + (CASCADE_COUNT - 1) * GAP_X + 2 * MARGIN
// Past this, a wider container only adds room either side of the board.
const MAX_SCALE = 1

export type Layout = {
  scale: number
  width: number // the container's
  cardW: number
  cardH: number
  gapX: number
  marginX: number // to the first cascade, so the board sits in the middle of the container
  marginY: number
  cascadeY: number // the top of every cascade's first card
  fullFanStep: number
  indexH: number
  maxHeight: number
}

export function freeCellLayout(containerWidth: number): Layout {
  const scale = Math.min(MAX_SCALE, containerWidth / BOARD_W)
  const marginY = MARGIN * scale

  return {
    scale,
    width: containerWidth,
    cardW: CARD_W * scale,
    cardH: CARD_H * scale,
    gapX: GAP_X * scale,
    marginX: (containerWidth - (BOARD_W - 2 * MARGIN) * scale) / 2,
    marginY,
    cascadeY: marginY + (CARD_H + GAP_Y) * scale,
    fullFanStep: FULL_FAN_STEP * scale,
    indexH: INDEX_H * scale,
    maxHeight: MAX_HEIGHT * scale,
  }
}

function cascadeX(cascade: number, layout: Layout): number {
  return layout.marginX + cascade * (layout.cardW + layout.gapX)
}

// The cascade a place lines up with: a cascade is its own, the free cells sit over the first four and the
// foundations over the last four.
function alignedCascade(place: Place): number {
  return place.kind === 'foundation' ? CASCADE_COUNT - FOUNDATION_COUNT + place.index : place.index
}

// Where a place's card sits, or the outline of its empty space; for a cascade, where its first card goes.
export function placeRect(place: Place, layout: Layout): Rect {
  return {
    x: cascadeX(alignedCascade(place), layout),
    y: place.kind === 'cascade' ? layout.cascadeY : layout.marginY,
    w: layout.cardW,
    h: layout.cardH,
  }
}

// How far each card in a cascade of this many cards sits below the one before: FULL_FAN_STEP while the foot
// fits within the board's maximum height, closer when it would not, but never less than a card's index.
// Play builds a cascade to 19 cards at most (six dealt under a King-to-Ace sequence), and at that floor 20
// still fit, so the floor never pushes a foot past the maximum height.
export function fanStep(cardCount: number, layout: Layout): number {
  if (cardCount < 2) {
    return layout.fullFanStep
  }

  const room = layout.maxHeight - layout.marginY - layout.cascadeY - layout.cardH
  const fitting = room / (cardCount - 1)

  return Math.max(layout.indexH, Math.min(layout.fullFanStep, fitting))
}

// The rectangle of every card in one cascade, from the first card dealt down to its foot.
export function cascadeCardRects(cascade: number, state: GameState, layout: Layout): Rect[] {
  const cards = state.cascades[cascade]
  const first = placeRect({ kind: 'cascade', index: cascade }, layout)
  const step = fanStep(cards.length, layout)

  return cards.map((_, index) => ({ ...first, y: first.y + index * step }))
}

// How tall the board is drawn: down to the foot of its longest cascade, or to the foot of a lone card while
// every cascade is shorter, and a margin below that.
export function boardHeight(state: GameState, layout: Layout): number {
  const feet = state.cascades.map((_, cascade) => cascadeCardRects(cascade, state, layout).at(-1))
  const lowest = Math.max(layout.cascadeY + layout.cardH, ...feet.map((foot) => (foot ? foot.y + foot.h : 0)))

  return lowest + layout.marginY
}

// A point on the page as a point on the board. `content` is where the canvas draws on the page, inside its
// border: the board keeps its shape there, so one factor serves both axes.
export function boardPoint(
  clientX: number,
  clientY: number,
  content: { left: number; top: number; width: number },
  layout: Layout,
): Point {
  const factor = layout.width / content.width

  return { x: (clientX - content.left) * factor, y: (clientY - content.top) * factor }
}

// What a point is over: a place and, in a cascade with cards, the index of the card hit. cardIndex is null
// for a free cell, a foundation or an empty cascade.
export type Hit = { place: Place; cardIndex: number | null }

export function hitTest(point: Point, state: GameState, layout: Layout): Hit | null {
  for (const place of [...places('free-cell'), ...places('foundation')]) {
    if (pointInRect(point.x, point.y, placeRect(place, layout))) {
      return { place, cardIndex: null }
    }
  }

  for (const place of places('cascade')) {
    const rects = cascadeCardRects(place.index, state, layout)

    if (rects.length === 0) {
      if (pointInRect(point.x, point.y, placeRect(place, layout))) {
        return { place, cardIndex: null }
      }
      continue
    }

    // From the foot up, so where cards overlap the one drawn on top, the lowest showing, wins.
    for (let cardIndex = rects.length - 1; cardIndex >= 0; cardIndex -= 1) {
      if (pointInRect(point.x, point.y, rects[cardIndex])) {
        return { place, cardIndex }
      }
    }
  }

  return null
}

// Where a hint draws a move: around the cards it takes, from the top of the first to the foot of the last,
// and around where they go: the foot of a cascade with cards, or the place itself.
export function hintRects(hint: Move, state: GameState, layout: Layout): { cards: Rect; to: Rect } {
  const taken =
    hint.from.kind === 'cascade'
      ? cascadeCardRects(hint.from.index, state, layout).slice(-hint.count)
      : [placeRect(hint.from, layout)]
  const first = taken[0]
  const last = taken[taken.length - 1]
  const foot = hint.to.kind === 'cascade' ? cascadeCardRects(hint.to.index, state, layout).at(-1) : undefined

  return {
    cards: { ...first, h: last.y + last.h - first.y },
    to: foot ?? placeRect(hint.to, layout),
  }
}
