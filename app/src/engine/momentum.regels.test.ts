// Regels van momentum.ts (radarNiveaus), zie docs/testregels.md (M1 t/m M4).
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { radarNiveaus, RADAR_STOP_ATR, RADAR_DOEL_R } from './momentum';

const positief = fc.double({ min: 1e-6, max: 1e6, noNaN: true });
const onbruikbaar = fc.oneof(fc.constant(NaN), fc.constant(0), fc.constant(-1), fc.constant(-Infinity), fc.double({ max: -1e-9, noNaN: true }));

describe('radarNiveaus', () => {
  it('M1: de stop ligt altijd onder de entry en het doel altijd erboven, allebei boven nul', () => {
    fc.assert(fc.property(positief, fc.double({ min: 0.0001, max: 0.3, noNaN: true }), (prijs, atrDeel) => {
      const n = radarNiveaus(prijs, prijs * atrDeel)!;
      expect(n.entry).toBe(prijs);
      expect(n.stopLoss).toBeLessThan(n.entry);
      expect(n.stopLoss).toBeGreaterThan(0);
      expect(n.takeProfit).toBeGreaterThan(n.entry);
    }));
  });

  it('M2: de R/R van het radarplan is altijd het vaste doel, ook als je hem uit de niveaus terugrekent', () => {
    fc.assert(fc.property(positief, fc.double({ min: 0.0001, max: 0.3, noNaN: true }), (prijs, atrDeel) => {
      const n = radarNiveaus(prijs, prijs * atrDeel)!;
      expect(n.rr).toBe(RADAR_DOEL_R);
      expect((n.takeProfit - n.entry) / (n.entry - n.stopLoss)).toBeCloseTo(RADAR_DOEL_R, 6);
    }));
  });

  it('M3: NaN, nul of negatief als koers of ATR geeft geen niveaus', () => {
    fc.assert(fc.property(onbruikbaar, positief, (slecht, goed) => {
      expect(radarNiveaus(slecht, goed)).toBeNull();
      expect(radarNiveaus(goed, slecht)).toBeNull();
    }));
  });

  it('M4: een ATR waarvan de stop de hele koers zou beslaan geeft geen niveaus (geen stop onder nul)', () => {
    fc.assert(fc.property(positief, fc.double({ min: 1 / RADAR_STOP_ATR + 1e-6, max: 100, noNaN: true }), (prijs, atrDeel) => {
      expect(radarNiveaus(prijs, prijs * atrDeel)).toBeNull();
    }));
  });
});
