import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    setupFiles: ['./vitest.setup.ts'],
    // Timeout tests exercise a real 10-second request timeout with real timers,
    // which exceeds vitest's 5s default test timeout.
    testTimeout: 30000,
  },
});
