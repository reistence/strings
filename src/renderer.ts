// three.js rendering: a single full-screen triangle running the strings
// shader, with the webcam and the skeleton canvas as textures.

import * as THREE from 'three'
import vertexShader from './shaders/fullscreen.vert?raw'
import fragmentShader from './shaders/strings.frag?raw'
import { MAX_STRINGS, type Cord } from './strings'
import type { Cover } from './tracking'
import type { Ends } from './pinch'

// The shader costs per pixel, so the drawing buffer is capped: full HD on
// desktop, 720p on phones. A retina screen at full resolution would be 4–5×
// the work for little visible gain.
const MAX_PIXELS = matchMedia('(pointer: coarse)').matches ? 1280 * 720 : 1920 * 1080

export type Frame = {
  holding: boolean
  live: Ends
  strings: Cord[]
  /** seconds since the page opened */
  now: number
  /** true if the skeleton canvas was redrawn this frame */
  skeleton: boolean
  /** front camera: show the video mirrored */
  mirrored: boolean
}

export function createRenderer(
  canvas: HTMLCanvasElement,
  video: HTMLVideoElement,
  skeleton: HTMLCanvasElement,
) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false })

  const videoTexture = new THREE.VideoTexture(video)
  videoTexture.minFilter = THREE.LinearFilter
  videoTexture.magFilter = THREE.LinearFilter

  const skeletonTexture = new THREE.CanvasTexture(skeleton)
  skeletonTexture.minFilter = THREE.LinearFilter
  skeletonTexture.generateMipmaps = false

  const uniforms = {
    uVideo: { value: videoTexture },
    uSkeleton: { value: skeletonTexture },
    uSkeletonOn: { value: 0 },
    uMirror: { value: 1 },
    uRes: { value: new THREE.Vector2() },
    uCover: { value: new THREE.Vector2(1, 1) },
    uLive: { value: new THREE.Vector4() },
    uState: { value: new THREE.Vector4() },
    uStrings: { value: Array.from({ length: MAX_STRINGS }, () => new THREE.Vector4()) },
    uPlucks: { value: Array.from({ length: MAX_STRINGS }, () => new THREE.Vector4()) },
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3),
  )
  const material = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader,
    fragmentShader,
    uniforms,
    depthTest: false,
    depthWrite: false,
  })
  const quad = new THREE.Mesh(geometry, material)
  quad.frustumCulled = false

  const scene = new THREE.Scene()
  scene.add(quad)
  const camera = new THREE.Camera()

  const cover: Cover = { x: 1, y: 1 }

  function resize() {
    const w = window.innerWidth
    const h = window.innerHeight
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, Math.sqrt(MAX_PIXELS / (w * h))))
    renderer.setSize(w, h)
    renderer.getDrawingBufferSize(uniforms.uRes.value)
    updateCover()
  }

  /** "Cover" crop: the video fills the screen, the excess falls off the edges. */
  function updateCover() {
    const { videoWidth: vw, videoHeight: vh } = video
    if (!vw || !vh) return
    const videoAspect = vw / vh
    const screenAspect = window.innerWidth / window.innerHeight
    cover.x = Math.min(1, screenAspect / videoAspect)
    cover.y = Math.min(1, videoAspect / screenAspect)
    uniforms.uCover.value.set(cover.x, cover.y)
  }

  window.addEventListener('resize', resize)
  video.addEventListener('resize', updateCover) // the camera changed resolution (e.g. phone rotated)
  resize()

  function render({ holding, live, strings, now, skeleton, mirrored }: Frame) {
    uniforms.uMirror.value = mirrored ? 1 : 0
    uniforms.uSkeletonOn.value = skeleton ? 1 : 0
    if (skeleton) skeletonTexture.needsUpdate = true
    uniforms.uLive.value.set(...live)
    uniforms.uState.value.set(holding ? 1 : 0, now % 600, strings.length, now)
    strings.forEach((s, i) => {
      uniforms.uStrings.value[i].set(s.ax, s.ay, s.bx, s.by)
      uniforms.uPlucks.value[i].set(s.t0, s.pos, s.color, s.dir)
    })
    renderer.render(scene, camera)
  }

  return { cover, render, resolution: uniforms.uRes.value }
}
