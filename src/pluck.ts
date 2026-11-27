// Plucking and the two-fists "clear" gesture.
//
// Every frame we look at how each index fingertip moved. If the segment it
// travelled since the previous frame crosses a pinned string, that string is
// plucked: we write t0, pos, color and dir into it (the shader does the
// vibration, color and sparks) and return the hit for the sound.

import type { Cord } from './strings'
import type { Hands, Point } from './tracking'

const EDGE_MARGIN = 0.04 // hits this close to the ends don't count (that's where you pinched)
const COOLDOWN = 0.15 // minimum seconds between two plucks of the same string
const MAX_JUMP = 0.35 // bigger moves are tracking glitches, not gestures
const COLOR_COUNT = 3

export type Hit = {
  /** where it was plucked, 0..1 along the string */
  pos: number
  /** string length, in screen heights */
  length: number
}

type Vec = [x: number, y: number]

export class Plucker {
  private last: [Vec | null, Vec | null] = [null, null]
  private nextColor = 0

  /** `aspect` = screen width / height. */
  update(hands: Hands, strings: Cord[], now: number, aspect: number): Hit[] {
    const hits: Hit[] = []

    for (const i of [0, 1] as const) {
      const p1 = fingertip(hands[i]?.index, aspect)
      const p0 = this.last[i]
      this.last[i] = p1
      if (!p1 || !p0) continue
      if (Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) > MAX_JUMP) continue

      for (const s of strings) {
        if (now - s.t0 >= 0 && now - s.t0 < COOLDOWN) continue
        const a: Vec = [s.ax * aspect, s.ay]
        const b: Vec = [s.bx * aspect, s.by]
        const crossing = crosses(p0, p1, a, b)
        if (!crossing) continue

        s.t0 = now
        s.pos = crossing.t
        s.color = this.nextColor
        s.dir = crossing.dir
        this.nextColor = (this.nextColor + 1) % COLOR_COUNT
        hits.push({ pos: crossing.t, length: Math.hypot(b[0] - a[0], b[1] - a[1]) })
      }
    }
    return hits
  }
}

function fingertip(p: Point | undefined, aspect: number): Vec | null {
  // x scaled by the aspect ratio so distances are the same in both directions
  return p ? [p.x * aspect, p.y] : null
}

function cross(ax: number, ay: number, bx: number, by: number) {
  return ax * by - ay * bx
}

/** Does the movement p0→p1 cross the segment a→b? */
function crosses(p0: Vec, p1: Vec, a: Vec, b: Vec) {
  const rx = b[0] - a[0]
  const ry = b[1] - a[1]
  const sx = p1[0] - p0[0]
  const sy = p1[1] - p0[1]
  const den = cross(rx, ry, sx, sy)
  if (Math.abs(den) < 1e-9) return null
  const qx = p0[0] - a[0]
  const qy = p0[1] - a[1]
  const t = cross(qx, qy, sx, sy) / den // along the string
  const u = cross(qx, qy, rx, ry) / den // along the finger movement
  if (t > EDGE_MARGIN && t < 1 - EDGE_MARGIN && u >= 0 && u <= 1) {
    return { t, dir: den > 0 ? 1 : -1 }
  }
  return null
}

// ---- "clear everything": two closed fists held for HOLD seconds ----

const FIST_SCORE = 0.6 // minimum Closed_Fist score
const HOLD = 0.6

export class Fists {
  private since: number | null = null
  private armed = true
  private lastSeen = -1000

  /** Returns true on the frame where everything should be cleared. */
  update(hands: Hands, now: number): boolean {
    const closed = hands.every((h) => h !== null && h.fist > FIST_SCORE)
    if (!closed) {
      this.since = null
      this.armed = true // re-armed when the hands open
      return false
    }
    this.lastSeen = now
    this.since ??= now
    if (this.armed && now - this.since >= HOLD) {
      this.armed = false // one clear per gesture
      return true
    }
    return false
  }

  /** True if both fists were closed within the last `seconds`. Closing your
   *  fists also triggers a pinch, and that fake string is released as you
   *  open your hands: it must not be pinned. */
  recent(now: number, seconds = 1) {
    return now - this.lastSeen >= 0 && now - this.lastSeen < seconds
  }
}
