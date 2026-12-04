// Asks the solver, in a worker, for the first move of a way to win from an arrangement.
import type { Arrangement, Move } from './freecell-logic'

// The first move of a way to win from `state`, or null when the search finds none.
export type Search = (state: Arrangement) => Promise<Move | null>

// Each search supersedes the one before: a search still running is stopped, and its promise never settles,
// so an answer about an arrangement the player has moved on from never arrives.
export function searchInWorker(): Search {
  let worker: Worker | null = null
  let busy = false

  return (state) => {
    if (worker && busy) {
      worker.terminate()
      worker = null
    }

    const current = (worker ??= new Worker(new URL('./freecell-solver.worker.ts', import.meta.url), { type: 'module' }))
    const { cascades, freeCells, foundations } = state
    busy = true

    return new Promise((resolve) => {
      current.onmessage = (event: MessageEvent<Move | null>) => {
        busy = false
        resolve(event.data)
      }
      current.postMessage({ cascades, freeCells, foundations })
    })
  }
}
