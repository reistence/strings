// One Euro filter (Casiez et al., 2012) to remove landmark jitter.
// https://gery.casiez.net/1euro/
//
// A low-pass filter whose cutoff rises with speed: a still hand gets heavy
// smoothing (no jitter), a fast hand gets almost none (no lag, so plucks stay
// responsive).
//
//   minCutoff  cutoff when still, in Hz. Lower = steadier but slower.
//   beta       how fast the cutoff rises with speed. Higher = less lag on
//              fast moves, at the cost of a little jitter.

import { load, save } from './storage'

export type FilterParams = { minCutoff: number; beta: number }

// Shared settings, tunable live from the Calibrate panel and saved.
const KEY = 'filter'
const DEFAULTS: FilterParams = { minCutoff: 1.0, beta: 20 }

export const filterParams: FilterParams = {
  ...DEFAULTS,
  ...load<Partial<FilterParams>>(KEY, {}),
}

export function saveFilter() {
  save(KEY, filterParams)
}

export function resetFilter() {
  Object.assign(filterParams, DEFAULTS)
  saveFilter()
}

const DERIVATIVE_CUTOFF = 1.0 // Hz

function smoothing(cutoff: number, dt: number) {
  const tau = 1 / (2 * Math.PI * cutoff)
  return 1 / (1 + tau / dt)
}

class OneEuro {
  private x: number | null = null
  private dx = 0

  filter(value: number, dt: number, params: FilterParams) {
    if (this.x === null) {
      this.x = value
      return value
    }
    const rawDx = (value - this.x) / dt
    this.dx += smoothing(DERIVATIVE_CUTOFF, dt) * (rawDx - this.dx)
    const cutoff = params.minCutoff + params.beta * Math.abs(this.dx)
    this.x += smoothing(cutoff, dt) * (value - this.x)
    return this.x
  }
}

export type Point3 = { x: number; y: number; z: number }

/** Filters the 21 landmarks of one hand, each axis separately. */
export class HandFilter {
  private filters: OneEuro[][] = []
  private lastTime: number | null = null
  private params: FilterParams

  /** `params` is shared: changing it affects every filter immediately. */
  constructor(params: FilterParams) {
    this.params = params
  }

  /** `time` in seconds. */
  filter(points: Point3[], time: number): Point3[] {
    const dt = this.lastTime === null ? 1 / 30 : Math.max(time - this.lastTime, 1e-3)
    this.lastTime = time
    return points.map((p, i) => {
      const f = (this.filters[i] ??= [new OneEuro(), new OneEuro(), new OneEuro()])
      return {
        x: f[0].filter(p.x, dt, this.params),
        y: f[1].filter(p.y, dt, this.params),
        z: f[2].filter(p.z, dt, this.params),
      }
    })
  }
}
