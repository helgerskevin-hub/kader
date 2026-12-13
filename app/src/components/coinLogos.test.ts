import { describe, it, expect } from 'vitest';
import { COIN_LOGOS } from './coinLogos';
import { STANDAARD_UNIVERSUM } from '../engine/analyzer';

describe('coinLogos', () => {
  it('elk logo hoort bij een coin in het universum en is een SVG met viewBox', () => {
    // Een coin zonder logo mag (monogram); een logo zonder coin niet.
    for (const [symbool, logo] of Object.entries(COIN_LOGOS)) {
      expect(STANDAARD_UNIVERSUM.includes(symbool), `${symbool} heeft een logo maar staat niet in het universum`).toBe(true);
      expect(logo.startsWith('<svg'), `het logo van ${symbool} moet met <svg beginnen`).toBe(true);
      expect(logo.includes('viewBox'), `het logo van ${symbool} moet een viewBox hebben`).toBe(true);
    }
  });
});
