import { defineConfig } from 'vitest/config';

export default defineConfig({
  server: {
    fs: {
      allow: ['..']
    }
  },
  test: {
    environment: 'node',
    globals: true,
    include: ['../tests/backend/**/*.test.ts'],
    fileParallelism: false,
    clearMocks: true,
    restoreMocks: true,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html']
    }
  }
});
