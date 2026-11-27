import { defineConfig } from 'vite'

// BASE_PATH lets the build live under a sub-path if a host needs it.
// Netlify and local dev serve from the root.
export default defineConfig({
  base: process.env.BASE_PATH ?? '/',
  // three.js + MediaPipe are one ~700 kB chunk, loaded after the start tap
  build: { chunkSizeWarningLimit: 800 },
  server: { host: true },
  preview: { host: true },
})
