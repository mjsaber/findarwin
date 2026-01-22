import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    // Run tests sequentially to avoid database conflicts
    fileParallelism: false,
  },
});