import { defineConfig } from 'vitest/config'

export default defineConfig({
  // Relative paths, so the build works from any folder of any static host.
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
  worker: { format: 'es' },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 30_000 },
})
