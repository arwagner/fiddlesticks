// Where the tube and the bottles stand on the shelf at whatever width the page gives us (no DOM). decant.ts
// both draws from this and hit-tests against it, so a click always lands on the bottle the player aimed at.
// The tube stands on the left, as tall as all the rows of bottles beside it.
import { TUBE, tubeCapacity } from './decant-logic'

export type Rect = { x: number; y: number; w: number; h: number }

// Sizes at scale 1, in canvas pixels.
export const BOTTLE_W = 76
export const TUBE_W = 92
export const LAYER_H = 30
export const NECK_H = 26 // clear glass above the sand, where the lip is
export const GAP_X = 20
export const GAP_Y = 30
export const MARGIN = 18
export const WALL = 4

// Room above the top row for a bottle that is tilted over its neighbour mid-pour, as a share of a
// bottle's height.
export const POUR_HEADROOM = 0.42

// The most bottles to a row. More rows rather than more columns keeps a big shelf from shrinking its
// bottles to slivers on a phone.
export const MAX_PER_ROW = 6

const MIN_SCALE = 0.4
const MAX_SCALE = 1.25

export type Layout = {
  scale: number
  perRow: number
  rows: number
  capacity: number
  bottleW: number
  bottleH: number
  layerH: number
  tubeW: number
  tubeH: number
  tubeLayerH: number
  neckH: number
  wall: number
  gapX: number
  gapY: number
  marginX: number
  marginY: number
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value))
}

// `count` is every bottle on the shelf, the tube included.
export function shelfLayout(count: number, capacity: number, containerWidth: number): Layout {
  const bottles = Math.max(1, count - 1)
  const perRow = Math.min(MAX_PER_ROW, bottles)
  const rows = Math.ceil(bottles / perRow)
  const needed = TUBE_W + perRow * BOTTLE_W + perRow * GAP_X + 2 * MARGIN
  const scale = clamp(containerWidth / needed, MIN_SCALE, MAX_SCALE)
  const bottleW = BOTTLE_W * scale
  const bottleH = (NECK_H + capacity * LAYER_H) * scale
  const gapX = GAP_X * scale
  const gapY = GAP_Y * scale
  const tubeW = TUBE_W * scale
  const tubeH = rows * bottleH + (rows - 1) * gapY
  const neckH = NECK_H * scale
  const wall = WALL * scale
  const shelfWidth = tubeW + perRow * (bottleW + gapX)

  return {
    scale,
    perRow,
    rows,
    capacity,
    bottleW,
    bottleH,
    layerH: LAYER_H * scale,
    tubeW,
    tubeH,
    tubeLayerH: (tubeH - neckH) / tubeCapacity(capacity),
    neckH,
    wall,
    gapX,
    gapY,
    // Spare width goes either side, so the shelf sits in the middle of whatever it is given.
    marginX: Math.max(MARGIN * scale, (containerWidth - shelfWidth) / 2),
    marginY: MARGIN * scale + POUR_HEADROOM * bottleH,
  }
}

export function bottleRect(index: number, layout: Layout): Rect {
  if (index === TUBE) {
    return { x: layout.marginX, y: layout.marginY, w: layout.tubeW, h: layout.tubeH }
  }

  const row = Math.floor((index - 1) / layout.perRow)
  const column = (index - 1) % layout.perRow

  return {
    x: layout.marginX + layout.tubeW + layout.gapX + column * (layout.bottleW + layout.gapX),
    y: layout.marginY + row * (layout.bottleH + layout.gapY),
    w: layout.bottleW,
    h: layout.bottleH,
  }
}

// How tall one layer of sand stands in the bottle at `index`: the tube's are thinner, as it holds more.
export function layerHeight(index: number, layout: Layout): number {
  return index === TUBE ? layout.tubeLayerH : layout.layerH
}

// One layer of sand, counted from the bottom of the bottle up, sitting inside the glass. Takes the
// bottle's rect rather than its index, so it also places sand in a bottle being drawn mid-pour, away
// from its slot on the shelf.
export function bandInRect(bottle: Rect, layer: number, layerH: number, layout: Layout): Rect {
  return {
    x: bottle.x + layout.wall,
    y: bottle.y + bottle.h - layout.wall - (layer + 1) * layerH,
    w: bottle.w - 2 * layout.wall,
    h: layerH,
  }
}

export function bandRect(index: number, layer: number, layout: Layout): Rect {
  return bandInRect(bottleRect(index, layout), layer, layerHeight(index, layout), layout)
}

export function pointInRect(x: number, y: number, rect: Rect): boolean {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h
}

export function bottleAt(x: number, y: number, count: number, layout: Layout): number | null {
  for (let index = 0; index < count; index += 1) {
    if (pointInRect(x, y, bottleRect(index, layout))) {
      return index
    }
  }

  return null
}

export function boardSize(layout: Layout): { width: number; height: number } {
  return {
    width: 2 * layout.marginX + layout.tubeW + layout.perRow * (layout.bottleW + layout.gapX),
    height: layout.marginY + layout.tubeH + MARGIN * layout.scale,
  }
}
