// Pluck sound with the Web Audio API.
//
// Each note is a sum of damped harmonics, like a real plucked string. The
// weight of harmonic k is |sin(k·π·pos)|/k, the same shape the shader uses
// for the vibration: plucked in the middle it sounds soft, near an end it
// sounds bright. Higher harmonics die out sooner.
//
// The output goes to the speakers and to `stream`, which the recorder uses
// as its audio track.

const MAX_VOICES = 8 // beyond this the oldest voice is cut
const DURATION = 2.5 // seconds after which a voice is silent
const HARMONICS = 6
const DAMPING = 2.2 // decay rate of the fundamental (1/s)
const ATTACK = 0.004 // short ramp to avoid clicks, s
const VOLUME = 0.35
const LIMITER_RANGE = 4 // the tanh limiter works over ±4 before saturating

// String length → note. Short = high, long = low.
// A minor pentatonic over three octaves, from A2 (110 Hz).
const PENTATONIC = [0, 3, 5, 7, 10]
const OCTAVES = 3
const BASE_NOTE = 110
const SHORTEST = 0.1 // in screen heights
const LONGEST = 1.4

export function noteFor(length: number) {
  const noteCount = PENTATONIC.length * OCTAVES
  const t = Math.min(Math.max((length - SHORTEST) / (LONGEST - SHORTEST), 0), 1)
  const i = Math.round((1 - t) * (noteCount - 1))
  const octave = Math.floor(i / PENTATONIC.length)
  const degree = i % PENTATONIC.length
  return BASE_NOTE * 2 ** (octave + PENTATONIC[degree] / 12)
}

type Voice = { oscillators: OscillatorNode[]; envelope: GainNode }

export class Sound {
  readonly ctx = new AudioContext()
  readonly stream: MediaStream
  private input: GainNode
  private voices: Voice[] = []

  /** Create it inside a user gesture (the start tap), or the browser keeps
   *  the audio suspended. */
  constructor() {
    // soft limiter: many plucks at once don't distort
    this.input = new GainNode(this.ctx, { gain: (VOLUME * 1.5) / LIMITER_RANGE })
    const curve = new Float32Array(2048)
    for (let i = 0; i < curve.length; i++) {
      const x = (i / (curve.length - 1)) * 2 - 1
      curve[i] = Math.tanh(x * LIMITER_RANGE)
    }
    const limiter = new WaveShaperNode(this.ctx, { curve })
    const recording = new MediaStreamAudioDestinationNode(this.ctx)

    this.input.connect(limiter)
    limiter.connect(this.ctx.destination)
    limiter.connect(recording)
    this.stream = recording.stream
    void this.ctx.resume()
  }

  play(freq: number, pos: number) {
    const ctx = this.ctx
    const t = ctx.currentTime

    if (this.voices.length >= MAX_VOICES) this.cut(this.voices.shift()!, t)

    const weights: number[] = []
    for (let k = 1; k <= HARMONICS; k++) {
      if (freq * k > ctx.sampleRate * 0.45) break // nothing above Nyquist
      weights.push(Math.abs(Math.sin(k * Math.PI * pos)) / k)
    }
    const total = weights.reduce((s, w) => s + w, 0) || 1

    // short attack shared by the whole voice
    const envelope = new GainNode(ctx, { gain: 0 })
    envelope.gain.setValueAtTime(0, t)
    envelope.gain.linearRampToValueAtTime(1, t + ATTACK)
    envelope.connect(this.input)

    const oscillators = weights.map((weight, i) => {
      const k = i + 1
      const osc = new OscillatorNode(ctx, { frequency: freq * k })
      const gain = new GainNode(ctx, { gain: weight / total })
      // exponential decay exp(-DAMPING·(0.6+0.4k)·t)
      gain.gain.setTargetAtTime(0, t, 1 / (DAMPING * (0.6 + 0.4 * k)))
      osc.connect(gain).connect(envelope)
      osc.start(t)
      osc.stop(t + DURATION)
      return osc
    })

    const voice: Voice = { oscillators, envelope }
    this.voices.push(voice)
    oscillators[0].onended = () => {
      envelope.disconnect()
      this.voices = this.voices.filter((v) => v !== voice)
    }
  }

  /** Fades a voice out in 20 ms, without a click. */
  private cut(voice: Voice, t: number) {
    voice.envelope.gain.cancelScheduledValues(t)
    voice.envelope.gain.setValueAtTime(voice.envelope.gain.value, t)
    voice.envelope.gain.linearRampToValueAtTime(0, t + 0.02)
    for (const osc of voice.oscillators) osc.stop(t + 0.03)
  }
}
