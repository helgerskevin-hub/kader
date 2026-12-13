import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    // Onder Stryker (geinstrumenteerde code, meerdere workers) duurt de eerste test door het laden van alle bronbestanden langer dan 5 s.
    testTimeout: process.env.STRYKER_MUTATOR_WORKER === undefined ? 5000 : 60000,
    include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'],
    // Zie testStubs/react-native.ts.
    alias: { 'react-native': fileURLToPath(new URL('./testStubs/react-native.ts', import.meta.url)) },
  },
});
