import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    // Run tests sequentially to avoid database conflicts
    fileParallelism: false,
    // Setup file sets DATABASE_URL before Prisma loads
    setupFiles: ['./vitest.setup.ts'],
    exclude: ['**/appfolio.test.ts', '**/node_modules/**'],
    // Ensure env var is set in worker processes
    env: {
      DATABASE_URL: 'file:./prisma/test.db',
    },
  },
});