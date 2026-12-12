import { defineConfig } from 'vitest/config';

// Built output is staged in dist/ and then copied into docs/preview/ by
// scripts/publish-preview.mjs (see design/decisions/ADR-0004).
export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1500,
  },
  server: { host: '127.0.0.1', port: 5173 },
  test: {
    include: ['tests/unit/**/*.test.ts', 'tests/content/**/*.test.ts', 'src/**/*.test.ts'],
    environment: 'node',
  },
});
