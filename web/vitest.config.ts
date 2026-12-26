import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { alias: { '@': new URL('./src', import.meta.url).pathname } },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/systems/**/*.ts'],
      // Bound to the Phaser renderer, the keyboard or a browser audio API: covered by the browser tests.
      exclude: ['src/systems/{AudioManager,SpeechSystem,MapBuilder,InteractionSystem}.ts'],
      thresholds: { lines: 90, functions: 90, branches: 80 },
    },
  },
});
