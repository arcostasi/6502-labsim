import { defineConfig } from 'vitest/config';

// Unit tests target the deterministic emulation core (TIA raw raster + CPU/TIA
// timing). They live under test/ and run in Node — no DOM required. The tests/
// directory (6502 ROM binaries for the in-app Test Runner) is intentionally
// excluded so vitest never tries to treat those as specs.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    exclude: ['node_modules', 'dist', 'tests'],
  },
});
