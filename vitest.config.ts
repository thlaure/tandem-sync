import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    setupFiles: ['test/setup.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      thresholds: {
        lines: 100,
        branches: 95,
        functions: 95,
        statements: 95,
        'src/lib/**/*.ts': { lines: 100, statements: 100, functions: 100, branches: 95 },
        'src/background/**/*.ts': { lines: 100, statements: 95, functions: 95, branches: 95 },
        'src/{options,popup}/**/*.ts': { lines: 100, statements: 90, functions: 90, branches: 90 },
      },
      reporter: ['text', 'html', 'json-summary'],
    },
  },
});
