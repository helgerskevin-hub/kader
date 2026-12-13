import { expect } from 'vitest';

// Vervangt console.assert uit de oude self-checks: een mislukte controle laat de test echt falen.
export function assert(voorwaarde: unknown, bericht?: string): void {
  expect(Boolean(voorwaarde), bericht).toBe(true);
}
