/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  // GitHub Pages project sites need a subpath base (set VITE_BASE in CI).
  base: process.env.VITE_BASE ?? '/',
  plugins: [react()],
  build: {
    // The match route (three.js + r3f) is lazy-loaded into its own chunk.
    chunkSizeWarningLimit: 1500,
  },
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
})
