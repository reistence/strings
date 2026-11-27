// Webcam: one <video> element whose stream can be swapped between cameras.
//
// Phones: Flip toggles front ↔ back by facingMode (one tap per side, instead
// of cycling through every lens). Desktops with several webcams: Flip cycles
// through them by deviceId.
//
// The front camera is shown mirrored, like a mirror; a back camera isn't,
// otherwise left and right would be swapped.

export function createCamera() {
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true

  let stream: MediaStream | null = null
  let mirrored = true

  const settings = () => stream?.getVideoTracks()[0]?.getSettings() ?? {}

  async function open(constraint: MediaTrackConstraints) {
    // iOS gives out one camera at a time: release the current one first
    stream?.getTracks().forEach((t) => t.stop())
    stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, ...constraint },
      audio: false,
    })
    video.srcObject = stream
    await video.play()
    mirrored = settings().facingMode !== 'environment'
  }

  async function count() {
    const devices = await navigator.mediaDevices.enumerateDevices()
    return devices.filter((d) => d.kind === 'videoinput').length
  }

  async function flip() {
    const current = settings()
    try {
      if (current.facingMode) {
        const next = current.facingMode === 'environment' ? 'user' : 'environment'
        await open({ facingMode: { exact: next } })
        return
      }
      const cameras = (await navigator.mediaDevices.enumerateDevices()).filter(
        (d) => d.kind === 'videoinput',
      )
      const i = cameras.findIndex((c) => c.deviceId === current.deviceId)
      const next = cameras[(i + 1) % cameras.length]
      await open({ deviceId: { exact: next.deviceId } })
    } catch (error) {
      // the other camera wouldn't open: go back to the one we had
      console.warn('Camera switch failed', error)
      await open(
        current.deviceId ? { deviceId: { exact: current.deviceId } } : { facingMode: 'user' },
      )
    }
  }

  return {
    video,
    /** Opens the front camera (or the only one). */
    start: () => open({ facingMode: 'user' }),
    flip,
    /** Number of cameras; meaningful only after permission is granted. */
    count,
    get mirrored() {
      return mirrored
    },
  }
}
