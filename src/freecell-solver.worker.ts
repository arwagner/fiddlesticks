// Runs the FreeCell solver off the page's thread, so a long search never stalls play. freecell-search.ts
// sends an arrangement; this answers with the first move of a way to win from it, or null.
import { firstMoveToWin, WORKER_BUDGET } from './freecell-solver'
import type { Arrangement, Move } from './freecell-logic'

// The worker's own global scope: the DOM types describe a window, whose postMessage takes a target origin.
const scope = self as unknown as {
  onmessage: (event: MessageEvent<Arrangement>) => void
  postMessage: (answer: Move | null) => void
}

scope.onmessage = (event) => {
  scope.postMessage(firstMoveToWin({ ...event.data, past: [] }, WORKER_BUDGET))
}
