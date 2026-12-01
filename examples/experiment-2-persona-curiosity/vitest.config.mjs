import { defineConfig } from 'vitest/config';

// Unit tests for the pipeline (compiler, evaluator, statistics, shop order).
// Kept apart from vite.config.js, whose root is the shop folder.
export default defineConfig({
  test: {
    include: ['tests/**/*.test.mjs'],
    environment: 'node'
  }
});
