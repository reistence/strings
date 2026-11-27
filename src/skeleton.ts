// Hand skeleton, drawn on a 2D canvas that the shader samples as a texture,
// so it also ends up in recordings.

import { GestureRecognizer } from '@mediapipe/tasks-vision'
import type { Hands } from './tracking'

const BONE_COLOR = 'rgb(60, 220, 80)'
const JOINT_COLOR = 'rgb(225, 35, 45)'
const LINE_WIDTH = 3 // CSS px
const JOINT_RADIUS = 4

const CONNECTIONS = GestureRecognizer.HAND_CONNECTIONS

export function createSkeleton() {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')!

  function draw(hands: Hands) {
    const dpr = Math.min(window.devicePixelRatio, 2)
    const w = Math.round(window.innerWidth * dpr)
    const h = Math.round(window.innerHeight * dpr)
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    } else {
      ctx.clearRect(0, 0, w, h)
    }

    ctx.lineWidth = LINE_WIDTH * dpr
    ctx.lineCap = 'round'
    ctx.strokeStyle = BONE_COLOR
    ctx.fillStyle = JOINT_COLOR

    for (const hand of hands) {
      if (!hand) continue
      // y is up in our coordinates, down on the canvas
      const xy = hand.points.map((p) => [p.x * w, (1 - p.y) * h] as const)

      ctx.beginPath()
      for (const { start, end } of CONNECTIONS) {
        ctx.moveTo(...xy[start])
        ctx.lineTo(...xy[end])
      }
      ctx.stroke()

      for (const [x, y] of xy) {
        ctx.beginPath()
        ctx.arc(x, y, JOINT_RADIUS * dpr, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }

  return { canvas, draw }
}
