// Puts MediaPipe's assets in public/ (run before dev and build):
//   public/mediapipe/  WebAssembly runtime, copied from node_modules
//   public/models/     hand + gesture model, downloaded once (~8 MB)
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'

const WASM = 'node_modules/@mediapipe/tasks-vision/wasm'
const MODEL = 'public/models/gesture_recognizer.task'
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/latest/gesture_recognizer.task'

cpSync(WASM, 'public/mediapipe', { recursive: true })

if (!existsSync(MODEL)) {
  console.log('Downloading the MediaPipe model…')
  const response = await fetch(MODEL_URL)
  if (!response.ok) throw new Error(`Model download failed: HTTP ${response.status}`)
  mkdirSync('public/models', { recursive: true })
  writeFileSync(MODEL, Buffer.from(await response.arrayBuffer()))
}
