# Strings

Stretch strings of light between your hands, then pluck them.

Strings is a small instrument that runs in the browser. Your webcam tracks both hands, you pinch to stretch a glowing string, and you let go to pin it in place. When you swipe a fingertip across a pinned string, it vibrates, throws sparks and plays a note. Everything runs on your device.

## Play

| Gesture | What happens |
|---|---|
| Pinch with both hands | a string stretches between them |
| Let go | the string stays where it is |
| Swipe a fingertip across a string | it vibrates, lights up, sparks and plays a note |
| Make two fists for half a second | every string is cleared |

Shorter strings play higher notes. All notes come from an A minor pentatonic scale, so any combination sounds fine. A pluck near the middle of a string sounds soft and one near an end sounds bright, like on a real string.

### Controls

The interface is a thin HUD in the corners of the screen. The controls sit top right on desktop and along the bottom on phones. The bottom line always tells you what to do next. The other corners show the clock (or the recording time), both index fingertips' coordinates, the render resolution and how many strings are pinned.

| Key | Control | |
|---|---|---|
| `S` | Skeleton | show or hide the tracked hand skeleton (on by default) |
| `F` | Fullscreen | also double-click the scene (not available on phones) |
| `R` | Rec | record video with sound; stop to save it |
| `X` | Clear | remove every string |
| `C` | Tune | live tracking readings and the jitter filter |

Recordings are MP4 (H.264 + AAC) where the browser supports it, and WebM elsewhere. Desktop browsers download the file. Phones open the share sheet, so you can save it to Photos.

## Run it locally

You need [Bun](https://bun.sh).

```sh
bun install
bun run dev
```

Open the URL Vite prints, then tap **Turn on camera**. The first run downloads MediaPipe's hand model (~8 MB) into `public/models/`.

The camera only works on `localhost` or over HTTPS. To try it on your phone, deploy it (see below) or put the dev server behind an HTTPS tunnel. Opening the plain `http://` LAN address on the phone won't give you a camera.

| Script | |
|---|---|
| `bun run dev` | dev server |
| `bun run build` | type-check and build into `dist/` |
| `bun run preview` | serve the build |
| `bun run format` | Prettier |

## Tune

Raw hand landmarks jitter by a pixel or two, even when you hold still. Every landmark goes through a [One Euro filter](https://gery.casiez.net/1euro/), which smooths a lot when the hand is still and very little when it moves fast, so plucks stay responsive.

Open **Tune** (`C`) to adjust it while you watch the skeleton:

- **Steadiness**: move it right until the skeleton stops shimmering when your hands are still. Too far and slow movements start to trail behind.
- **Responsiveness**: move it right if fast plucks feel late or get missed.

Settings are saved in the browser. **Reset** goes back to 1 Hz / 20.

URL options:

- `?debug` opens Tune on start.
- `?cpu` runs MediaPipe on the CPU. Strings already falls back to the CPU when the GPU delegate fails to load. Use `?cpu` if it loads but never detects your hands.

## How it works

```
webcam ─► MediaPipe GestureRecognizer ─► One Euro filter ─► pinch / pluck / fists
                                                                 │
              Web Audio synth ◄─ note per pluck ◄────────────────┤
                                                                 ▼
              MediaRecorder ◄─ canvas ◄─ fragment shader (video + skeleton + strings)
```

- **Tracking** (`src/tracking.ts`): the [MediaPipe](https://ai.google.dev/edge/mediapipe/solutions/vision/gesture_recognizer/web_js) GestureRecognizer tracks two hands in video mode and returns 21 landmarks and a gesture per hand. Hands are sorted left to right on screen, mirrored, and mapped through the same "cover" crop the shader uses, so points land on your fingers at any aspect ratio.
- **Pinch** (`src/pinch.ts`): thumb–index distance with hysteresis (closes below 0.05, opens above 0.09). A brief tracking dropout doesn't release the string.
- **Pluck** (`src/pluck.ts`): each frame, the path an index fingertip travelled is tested for intersection with every pinned string. The hit gives the pluck position and direction.
- **Sound** (`src/sound.ts`): additive synthesis with the Web Audio API. Each note is six damped harmonics weighted by `|sin(kπ·pos)|/k`, the spectrum of a string plucked at `pos`. A tanh limiter keeps chords from clipping.
- **Rendering** (`src/renderer.ts`, `src/shaders/strings.frag`): one full-screen triangle and one fragment shader draw the video, the skeleton (a 2D canvas uploaded as a texture), the pinned strings with their end caps, the held string's wobble and sparks, and each pluck's vibration (three damped modes), color flash and spark burst. Sizes are expressed in reference pixels of a 720 px tall frame, so the look stays the same at any resolution. The drawing buffer is capped at 1080p on desktop and 720p on phones.
- **Recording** (`src/recorder.ts`): `canvas.captureStream()` plus the synth's output into a `MediaRecorder`.

The intro page is about 5 kB. three.js and MediaPipe (~700 kB) load only after you tap start.

## Browser support

Strings is developed and tested in Chrome on macOS. It uses only standard APIs (WebGL 2, WebAssembly, Web Audio, MediaRecorder), so recent Safari, Firefox and mobile browsers should work. Some known differences:

- iPhone has no fullscreen for web pages, so the button is hidden there.
- On iPhone the hardware silent switch mutes Web Audio.
- Firefox records WebM instead of MP4.

If something doesn't work on your device, please open an issue.

## Privacy

The camera feed is processed on your device and never uploaded. Pinned strings and your calibration are kept in your browser's localStorage. The only network requests are for the page itself and the MediaPipe model, both served from the same site.

## Deploy

The repo is ready for [Netlify](https://www.netlify.com): `netlify.toml` builds with Bun and publishes `dist/`. Import the repo in Netlify and every push to `main` deploys. The MediaPipe model is downloaded during the build, so it isn't committed.

Any other static host works too: run `bun run build` and upload `dist/`. It must be served over HTTPS for the camera to work.

## Credits

- Hand tracking: [MediaPipe Tasks Vision](https://github.com/google-ai-edge/mediapipe) (Apache 2.0)
- Rendering: [three.js](https://threejs.org) (MIT)
- Smoothing: Casiez, Roussel, Vogel, [1€ Filter](https://gery.casiez.net/1euro/), CHI 2012

## License

[MIT](LICENSE)
