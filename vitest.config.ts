import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/unit/**/*.test.ts', 'test/music/**/*.test.ts'],
    setupFiles: ['test/music/setup.ts'],
    testTimeout: 60000,
  },
});
