import './style.css'
import { Sound } from './sound'

const intro = document.querySelector<HTMLElement>('#intro')!
const startButton = document.querySelector<HTMLButtonElement>('#start')!
const status = document.querySelector<HTMLParagraphElement>('#status')!

function startError(error: unknown) {
  if (!window.isSecureContext) return 'The camera only works over HTTPS or on localhost.'
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError')
      return 'Camera access is blocked. Allow it in your browser’s site settings, then try again.'
    if (error.name === 'NotFoundError') return 'No camera found. Connect one and try again.'
    if (error.name === 'NotReadableError')
      return 'The camera is in use by another app. Close it and try again.'
  }
  return `Couldn’t start: ${error instanceof Error ? error.message : String(error)}`
}

// Start on a tap: browsers only unlock audio inside a user gesture.
// If it fails (camera denied) the button comes back and you can retry.
let sound: Sound | null = null
startButton.addEventListener('click', () => {
  sound ??= new Sound()
  void sound.ctx.resume()
  startButton.disabled = true
  const app = import('./app')
  app
    .then(({ start }) => start(sound!, (message) => (status.textContent = message)))
    .then(() => (intro.hidden = true))
    .catch((error: unknown) => {
      console.error(error)
      startButton.disabled = false
      status.textContent = startError(error)
    })
})
