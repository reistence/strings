// HUD: text controls, live readouts in the corners, the Tune panel and the
// "recording ready" line. Every control has a key.

import { filterParams, resetFilter, saveFilter } from './filter'
import type { Recording } from './recorder'
import type { Hands } from './tracking'

export type Action = 'skeleton' | 'fullscreen' | 'record' | 'clear' | 'calibrate' | 'flip'

const KEYS: Record<string, Action> = {
  s: 'skeleton',
  f: 'fullscreen',
  r: 'record',
  x: 'clear',
  c: 'calibrate',
  v: 'flip',
}

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!

export type UiOptions = {
  canFullscreen: boolean
  canRecord: boolean
  /** more than one camera: show Flip */
  canFlip: boolean
  maxStrings: number
  onAction: (action: Action) => void
  onSave: (recording: Recording) => void
}

export type HudState = {
  hands: Hands
  holding: boolean
  count: number
  resolution: { x: number; y: number }
}

export function createUi({
  canFullscreen,
  canRecord,
  canFlip,
  maxStrings,
  onAction,
  onSave,
}: UiOptions) {
  const hud = $<HTMLElement>('#hud')
  const toolbar = $<HTMLElement>('#toolbar')
  const calibrate = $<HTMLElement>('#calibrate')
  const readings = $<HTMLDListElement>('#readings')
  const clock = $<HTMLSpanElement>('#clock')
  const resolution = $<HTMLSpanElement>('#resolution')
  const fingers = $<HTMLSpanElement>('#fingers')
  const hint = $<HTMLSpanElement>('#hint')
  const count = $<HTMLSpanElement>('#count')
  const ready = $<HTMLElement>('#ready')
  const readyText = $<HTMLSpanElement>('#ready-text')
  const button = (a: Action) => toolbar.querySelector<HTMLButtonElement>(`[data-action="${a}"]`)

  // a control that can't work here disappears together with its separator
  function drop(action: Action) {
    const b = button(action)
    if (!b) return
    const sep = b.nextElementSibling ?? b.previousElementSibling
    b.remove()
    sep?.remove()
  }
  if (!canFullscreen) drop('fullscreen')
  if (!canRecord) drop('record')
  if (!canFlip) drop('flip')

  for (const b of toolbar.querySelectorAll<HTMLButtonElement>('[data-action]')) {
    b.title = `${b.textContent} (${b.dataset.key})`
  }
  hud.hidden = false

  toolbar.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-action]')
    if (b) onAction(b.dataset.action as Action)
  })

  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return
    if ((e.target as HTMLElement).matches('input')) return
    const action = KEYS[e.key.toLowerCase()]
    if (!action) return
    e.preventDefault()
    onAction(action)
  })

  // ---- Tune: jitter filter ----
  // Steadiness 0..100 → minCutoff from 5 Hz (twitchy) to 0.05 Hz (rock
  // steady), on a log scale.
  const steadiness = $<HTMLInputElement>('#steadiness')
  const responsiveness = $<HTMLInputElement>('#responsiveness')
  const steadinessValue = $<HTMLOutputElement>('#steadiness-value')
  const responsivenessValue = $<HTMLOutputElement>('#responsiveness-value')
  const toCutoff = (v: number) => 5 * 0.01 ** (v / 100)
  const fromCutoff = (c: number) => (Math.log(c / 5) / Math.log(0.01)) * 100

  function syncSliders() {
    steadiness.value = String(Math.round(fromCutoff(filterParams.minCutoff)))
    responsiveness.value = String(filterParams.beta)
    steadinessValue.value = `${filterParams.minCutoff.toFixed(2)}hz`
    responsivenessValue.value = String(filterParams.beta)
  }
  steadiness.addEventListener('input', () => {
    filterParams.minCutoff = toCutoff(Number(steadiness.value))
    saveFilter()
    syncSliders()
  })
  responsiveness.addEventListener('input', () => {
    filterParams.beta = Number(responsiveness.value)
    saveFilter()
    syncSliders()
  })
  $<HTMLButtonElement>('#reset-filter').addEventListener('click', () => {
    resetFilter()
    syncSliders()
  })
  syncSliders()

  // ---- clock, or recording time while recording ----
  let recStart: number | null = null
  const two = (n: number) => String(n).padStart(2, '0')
  const four = (n: number) => String(Math.round(n)).padStart(4, '0')
  function tick() {
    if (recStart === null) {
      const d = new Date()
      clock.textContent = `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`
    } else {
      const s = Math.floor((performance.now() - recStart) / 1000)
      clock.textContent = `● REC_${two(Math.floor(s / 60))}:${two(s % 60)}`
    }
  }
  tick()
  setInterval(tick, 250)

  // ---- "recording ready" (phones) ----
  let pending: Recording | null = null
  $<HTMLButtonElement>('#save').addEventListener('click', () => {
    if (pending) onSave(pending)
    ready.hidden = true
  })
  $<HTMLButtonElement>('#discard').addEventListener('click', () => {
    pending = null
    ready.hidden = true
  })

  // only touch the DOM when a readout actually changes
  const write = (el: HTMLElement, text: string) => {
    if (el.textContent !== text) el.textContent = text
  }
  const coord = (v: number | undefined) => (v === undefined ? '----' : v.toFixed(2))

  function setReadings(hands: Hands) {
    const cells = (['L', 'R'] as const).flatMap((name, i) => {
      const h = hands[i]
      const values = h
        ? [`pinch ${h.pinchDistance.toFixed(3)}`, `fist ${h.fist.toFixed(2)}`]
        : ['--', '']
      const dt = document.createElement('dt')
      dt.textContent = name
      return [
        dt,
        ...values.map((v) => {
          const dd = document.createElement('dd')
          dd.textContent = v
          return dd
        }),
      ]
    })
    readings.replaceChildren(...cells)
  }

  return {
    /** On/off state of a toggle control. */
    setToggle(action: 'skeleton' | 'calibrate', on: boolean) {
      button(action)?.setAttribute('aria-pressed', String(on))
      if (action === 'calibrate') calibrate.hidden = !on
    },

    setRecording(on: boolean) {
      const b = button('record')
      if (b) {
        b.setAttribute('aria-pressed', String(on))
        b.textContent = on ? 'Stop' : 'Rec'
      }
      clock.classList.toggle('recording', on)
      recStart = on ? performance.now() : null
      if (on) ready.hidden = true
      tick()
    },

    /** Shows the "recording ready" line. Used on phones, where saving has to
     *  start from a tap (share sheet). */
    offerRecording(recording: Recording) {
      pending = recording
      readyText.textContent = `Recording ${recording.seconds}s`
      ready.hidden = false
    },

    /** Corner readouts and the contextual hint; call once per frame. */
    update({ hands, holding, count: n, resolution: res }: HudState) {
      const [l, r] = hands
      write(
        fingers,
        `L x:${coord(l?.index.x)} y:${coord(l?.index.y)}\nR x:${coord(r?.index.x)} y:${coord(r?.index.y)}`,
      )
      write(resolution, `H ${four(res.y)}    W ${four(res.x)}`)
      write(count, `${two(n)} / ${maxStrings}`)

      let text: string
      if (holding) text = 'Let go to pin the string'
      else if (!l && !r) text = 'Show both hands to the camera'
      else if (n === 0) text = 'Pinch with both hands to stretch a string'
      else text = 'Swipe a fingertip across a string / two fists to clear'
      write(hint, text)

      if (!calibrate.hidden) setReadings(hands)
    },
  }
}
