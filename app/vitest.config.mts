import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'],
    // Zie testStubs/react-native.ts.
    alias: { 'react-native': fileURLToPath(new URL('./testStubs/react-native.ts', import.meta.url)) },
  },
});
