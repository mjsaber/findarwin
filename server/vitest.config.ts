import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    // globalSetup builds a migrated template DB; vitest.setup.ts gives each
    // worker its own copy from it, so files can run in parallel safely.
    globalSetup: ['./test/globalSetup.ts'],
    setupFiles: ['./vitest.setup.ts'],
    exclude: ['**/appfolio.test.ts', '**/node_modules/**'],
  },
});
