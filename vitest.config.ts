import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['packages/core/src/**/*.ts'],
      thresholds: {
        lines: 85,
        'packages/core/src/validate/**': { lines: 100, branches: 100, functions: 100, statements: 100 },
      },
    },
  },
});
