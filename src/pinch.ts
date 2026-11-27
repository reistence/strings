// Pinch detection with hysteresis.
//
// For each slot (left and right hand on screen) the pinch closes below
// CLOSE_AT and opens again above OPEN_AT. If a hand disappears for a few
// frames its state is kept, so a tracking dropout doesn't release the string.
//
// `ends` are the midpoints of the two pinches in the last frame where both
// hands were visible and pinching. On release they stay put: that's the
// string to pin.

import type { Hand, Hands } from './tracking'

const CLOSE_AT = 0.05
const OPEN_AT = 0.09
const MISSING_FRAMES = 6 // frames a hand may vanish before it counts as released

export type Ends = [ax: number, ay: number, bx: number, by: number]

type HandState = { pinching: boolean; missing: number }

export class Pinch {
  private states: [HandState, HandState] = [
    { pinching: false, missing: 0 },
    { pinching: false, missing: 0 },
  ]
  ends: Ends = [0, 0, 0, 0]
  both = false

  /** Call once per frame. Returns true on the release frame (both goes from
   *  true to false); the string to pin is in `ends`. */
  update(hands: Hands): boolean {
    const p0 = this.updateHand(0, hands[0])
    const p1 = this.updateHand(1, hands[1])
    const wasBoth = this.both
    this.both = p0 && p1

    const [a, b] = hands
    if (this.both && a && b) {
      this.ends = [
        (a.thumb.x + a.index.x) / 2,
        (a.thumb.y + a.index.y) / 2,
        (b.thumb.x + b.index.x) / 2,
        (b.thumb.y + b.index.y) / 2,
      ]
    }
    return wasBoth && !this.both
  }

  private updateHand(i: 0 | 1, hand: Hand | null) {
    const s = this.states[i]
    if (!hand) {
      s.missing++
      if (s.missing > MISSING_FRAMES) s.pinching = false
      return s.pinching
    }
    s.missing = 0
    const d = hand.pinchDistance
    if (!s.pinching && d < CLOSE_AT) s.pinching = true
    else if (s.pinching && d > OPEN_AT) s.pinching = false
    return s.pinching
  }
}
