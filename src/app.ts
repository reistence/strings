// The running app: camera, tracking, strings, sound, rendering, UI.
// Loaded on demand after the start tap, so the intro page stays light.

import { createTracker } from './tracking'
import { Pinch } from './pinch'
import { MAX_STRINGS, Strings } from './strings'
import { Plucker, Fists } from './pluck'
import { noteFor, type Sound } from './sound'
import { createSkeleton } from './skeleton'
import { canRecord, createRecorder, saveRecording } from './recorder'
import { createRenderer } from './renderer'
import { createUi } from './ui'
import { load, save } from './storage'

const canvas = document.querySelector<HTMLCanvasElement>('#scene')!

const isTouch = matchMedia('(pointer: coarse)').matches

const options = {
  skeleton: load('skeleton', true),
  // ?debug opens the Calibrate panel right away
  calibrate: new URLSearchParams(location.search).has('debug'),
}

async function openCamera() {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
    audio: false,
  })
  const video = document.createElement('video')
  video.srcObject = stream
  video.muted = true
  video.playsInline = true
  await video.play()
  return video
}

/** Starts everything. `onStatus` reports progress; resolves once running. */
export async function start(sound: Sound, onStatus: (message: string) => void) {
  onStatus('Opening the camera…')
  const video = await openCamera()

  onStatus('Loading hand tracking…')
  const tracker = await createTracker()

  const skeleton = createSkeleton()
  const renderer = createRenderer(canvas, video, skeleton.canvas)
  const pinch = new Pinch()
  const strings = new Strings()
  const plucker = new Plucker()
  const fists = new Fists()

  const ui = createUi({
    canFullscreen: document.fullscreenEnabled,
    canRecord,
    maxStrings: MAX_STRINGS,
    onSave: (recording) => void saveRecording(recording.file),
    onAction(action) {
      switch (action) {
        case 'skeleton':
          options.skeleton = !options.skeleton
          save('skeleton', options.skeleton)
          ui.setToggle('skeleton', options.skeleton)
          break
        case 'calibrate':
          options.calibrate = !options.calibrate
          ui.setToggle('calibrate', options.calibrate)
          break
        case 'fullscreen':
          toggleFullscreen()
          break
        case 'clear':
          strings.clear()
          break
        case 'record':
          ui.setRecording(recorder.toggle())
          break
      }
    },
  })
  ui.setToggle('skeleton', options.skeleton)
  ui.setToggle('calibrate', options.calibrate)
  canvas.addEventListener('dblclick', toggleFullscreen)

  const recorder = createRecorder(canvas, sound.stream, (recording) => {
    // phones need a tap to open the share sheet; desktops just download
    if (isTouch) ui.offerRecording(recording)
    else void saveRecording(recording.file)
  })

  function frame() {
    const now = performance.now() / 1000
    const hands = tracker.detect(video, renderer.cover)

    if (fists.update(hands, now)) strings.clear()

    // closing your fists also triggers a pinch: that string must not be pinned
    if (pinch.update(hands) && !fists.recent(now)) strings.add(pinch.ends)

    const aspect = window.innerWidth / window.innerHeight
    for (const hit of plucker.update(hands, strings.list, now, aspect)) {
      sound.play(noteFor(hit.length), hit.pos)
    }

    if (options.skeleton) skeleton.draw(hands)
    renderer.render({
      holding: pinch.both,
      live: pinch.ends,
      strings: strings.list,
      now,
      skeleton: options.skeleton,
    })

    ui.update({
      hands,
      holding: pinch.both,
      count: strings.list.length,
      resolution: renderer.resolution,
    })

    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}

function toggleFullscreen() {
  if (!document.fullscreenEnabled) return
  if (document.fullscreenElement) void document.exitFullscreen()
  else void document.documentElement.requestFullscreen()
}
