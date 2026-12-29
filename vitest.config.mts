import { defineConfig } from 'vitest/config';

// Two groups: quick rules, and tests on a real Postgres that is started for the run and removed after it.
export default defineConfig({
  test: {
    projects: [
      { test: { name: 'rules', include: ['tests/*.test.ts'] } },
      { test: { name: 'database', include: ['tests/db/*.test.ts'], globalSetup: ['tests/db/server.ts'], testTimeout: 20000, hookTimeout: 60000 } },
    ],
  },
});
