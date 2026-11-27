// Recording: canvas video + pluck audio, with MediaRecorder.
// Chrome and Safari record straight to MP4 (H.264/AAC); elsewhere it falls
// back to WebM.

const FORMATS = [
  'video/mp4;codecs=avc1.640028,mp4a.40.2',
  'video/mp4;codecs=avc1,mp4a.40.2',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm',
]

const VIDEO_BITRATE = 8_000_000 // about 60 MB per minute
const AUDIO_BITRATE = 192_000
const FPS = 60

export type Recording = { file: File; seconds: number }

export const canRecord =
  typeof MediaRecorder !== 'undefined' && 'captureStream' in HTMLCanvasElement.prototype

export function createRecorder(
  canvas: HTMLCanvasElement,
  audio: MediaStream,
  onReady: (recording: Recording) => void,
) {
  let recorder: MediaRecorder | null = null

  function start() {
    const format = FORMATS.find((f) => MediaRecorder.isTypeSupported(f)) ?? ''
    const video = canvas.captureStream(FPS)
    const stream = new MediaStream([...video.getVideoTracks(), ...audio.getAudioTracks()])
    const chunks: Blob[] = []
    const startedAt = performance.now()

    const r = new MediaRecorder(stream, {
      mimeType: format,
      videoBitsPerSecond: VIDEO_BITRATE,
      audioBitsPerSecond: AUDIO_BITRATE,
    })
    r.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data)
    }
    r.onstop = () => {
      video.getTracks().forEach((t) => t.stop())
      const type = r.mimeType || format || 'video/webm'
      const extension = type.startsWith('video/mp4') ? 'mp4' : 'webm'
      const file = new File(chunks, `strings-${timestamp()}.${extension}`, { type })
      onReady({ file, seconds: Math.round((performance.now() - startedAt) / 1000) })
    }
    r.start(1000) // one chunk per second
    recorder = r
  }

  function stop() {
    recorder?.stop()
    recorder = null
  }

  return {
    /** Starts or stops. Returns true if it is now recording. */
    toggle() {
      if (recorder) stop()
      else start()
      return recorder !== null
    },
  }
}

/** Saves the file: the share sheet on phones (so it can go to Photos),
 *  a download everywhere else. Must run inside a user gesture. */
export async function saveRecording(file: File) {
  if (navigator.canShare?.({ files: [file] }) && matchMedia('(pointer: coarse)').matches) {
    try {
      await navigator.share({ files: [file] })
      return
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return // user closed the sheet
    }
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(file)
  a.download = file.name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
}

function timestamp() {
  const d = new Date()
  const two = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`
}
