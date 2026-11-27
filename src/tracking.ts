// Hand tracking with MediaPipe's GestureRecognizer (landmarks and gestures
// from a single model).
//
// Everything is converted to screen coordinates: x and y in 0..1, y up,
// mirrored for the front camera, already corrected for the "cover" crop of the video.
// Hands come out in two slots sorted left to right on screen.

import { FilesetResolver, GestureRecognizer } from '@mediapipe/tasks-vision'
import type { Category, NormalizedLandmark } from '@mediapipe/tasks-vision'
import { HandFilter, filterParams, type Point3 } from './filter'

export type Point = { x: number; y: number }

export type Hand = {
  /** all 21 landmarks, for the skeleton */
  points: Point[]
  thumb: Point
  index: Point
  /** 3D thumb–index distance, in normalized video coordinates */
  pinchDistance: number
  /** Closed_Fist score, 0..1 */
  fist: number
}

export type Hands = [Hand | null, Hand | null]

/** How much of the video stays visible in x and y (1 = all of it). */
export type Cover = { x: number; y: number }

const WRIST = 0
const THUMB_TIP = 4
const INDEX_TIP = 8
const RESET_JUMP = 0.25 // a wrist jump this big in one frame is a different hand

const BASE = import.meta.env.BASE_URL

// ---- tracker ----

async function createRecognizer(delegate: 'GPU' | 'CPU') {
  const fileset = await FilesetResolver.forVisionTasks(`${BASE}mediapipe`)
  return GestureRecognizer.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: `${BASE}models/gesture_recognizer.task`, delegate },
    runningMode: 'VIDEO',
    numHands: 2,
  })
}

export async function createTracker() {
  // ?cpu forces the CPU. Otherwise try the GPU and fall back if it fails,
  // which happens on some phones.
  const forceCpu = new URLSearchParams(location.search).has('cpu')
  const recognizer = forceCpu
    ? await createRecognizer('CPU')
    : await createRecognizer('GPU').catch(() => createRecognizer('CPU'))

  let lastVideoTime = -1
  let last: Hands = [null, null]
  // one filter per slot; reset when the slot empties
  const filters: [HandFilter | null, HandFilter | null] = [null, null]
  const lastWrists: [Point3 | null, Point3 | null] = [null, null]

  /** Hands in the current video frame. Without a new frame it returns the
   *  previous result instead of running recognition again. */
  function detect(video: HTMLVideoElement, cover: Cover, mirrored: boolean): Hands {
    if (video.readyState < 2 || video.currentTime === lastVideoTime) return last
    lastVideoTime = video.currentTime

    const now = performance.now()
    const result = recognizer.recognizeForVideo(video, now)
    const raw: RawHand[] = result.landmarks.map((landmarks, i) => ({
      landmarks,
      gesture: result.gestures[i]?.[0],
    }))

    last = assignSlots(raw, mirrored).map((hand, i) => {
      if (!hand) {
        filters[i] = null
        lastWrists[i] = null
        return null
      }
      const wrist = hand.landmarks[WRIST]
      const prev = lastWrists[i]
      if (prev && Math.hypot(wrist.x - prev.x, wrist.y - prev.y) > RESET_JUMP) filters[i] = null
      lastWrists[i] = wrist

      const filter = (filters[i] ??= new HandFilter(filterParams))
      const landmarks = filter.filter(hand.landmarks, now / 1000)
      const points = landmarks.map((p) => toScreen(p, cover, mirrored))
      return {
        points,
        thumb: points[THUMB_TIP],
        index: points[INDEX_TIP],
        pinchDistance: distance3(landmarks[THUMB_TIP], landmarks[INDEX_TIP]),
        fist: hand.gesture?.categoryName === 'Closed_Fist' ? hand.gesture.score : 0,
      }
    }) as Hands
    return last
  }

  return { detect }
}

type RawHand = { landmarks: NormalizedLandmark[]; gesture?: Category }

function toScreen(p: Point3, cover: Cover, mirrored: boolean): Point {
  // the video has y down; the front camera is shown mirrored
  const x = mirrored ? 1 - p.x : p.x
  return {
    x: 0.5 + (x - 0.5) / cover.x,
    y: 0.5 + (1 - p.y - 0.5) / cover.y,
  }
}

function distance3(a: Point3, b: Point3) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
}

/** Screen x of the pinch point. */
function centerX(hand: RawHand, mirrored: boolean) {
  const x = (hand.landmarks[THUMB_TIP].x + hand.landmarks[INDEX_TIP].x) / 2
  return mirrored ? 1 - x : x
}

function assignSlots(hands: RawHand[], mirrored: boolean): [RawHand | null, RawHand | null] {
  const xOf = (h: RawHand) => centerX(h, mirrored)
  if (hands.length >= 2) {
    const [a, b] = hands.slice(0, 2).sort((m, n) => xOf(m) - xOf(n))
    return [a, b]
  }
  if (hands.length === 1) {
    const h = hands[0]
    return xOf(h) < 0.5 ? [h, null] : [null, h]
  }
  return [null, null]
}
