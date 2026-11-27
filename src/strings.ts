// Pinned strings. They persist in localStorage across visits.

import type { Ends } from './pinch'
import { load, save } from './storage'

export const MAX_STRINGS = 64 // must match MAX_STRINGS in strings.frag
const MIN_LENGTH = 0.05 // shorter strings are accidental pinches
const KEY = 'strings'

export type Cord = {
  ax: number
  ay: number
  bx: number
  by: number
  /** time of the last pluck, in page seconds; -1000 = never */
  t0: number
  /** where it was plucked, 0..1 along the string */
  pos: number
  /** pluck color index: 0 lime, 1 pink, 2 cyan */
  color: number
  /** pluck direction, +1 or -1 */
  dir: number
}

const UNPLUCKED = { t0: -1000, pos: 0.5, color: 0, dir: 1 }

export class Strings {
  list: Cord[] = []

  constructor() {
    // only geometry is saved: the page clock restarts on every visit
    const saved = load<unknown>(KEY, [])
    if (!Array.isArray(saved)) return
    this.list = saved
      .filter((c): c is Ends => Array.isArray(c) && c.length === 4 && c.every(Number.isFinite))
      .slice(-MAX_STRINGS)
      .map(([ax, ay, bx, by]) => ({ ax, ay, bx, by, ...UNPLUCKED }))
  }

  /** Pins a string between the two ends. Returns false if it's too short. */
  add([ax, ay, bx, by]: Ends) {
    if (Math.hypot(bx - ax, by - ay) < MIN_LENGTH) return false
    if (this.list.length >= MAX_STRINGS) this.list.shift() // drop the oldest
    this.list.push({ ax, ay, bx, by, ...UNPLUCKED })
    this.persist()
    return true
  }

  clear() {
    this.list = []
    this.persist()
  }

  private persist() {
    save(
      KEY,
      this.list.map(({ ax, ay, bx, by }) => [ax, ay, bx, by]),
    )
  }
}
