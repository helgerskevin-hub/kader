// Regels van advies.ts, zie docs/testregels.md (AD1 t/m AD6).
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { bepaalAdvies, drempelBijnaOpDoel } from './advies';

const entry = fc.double({ min: 1, max: 1e5, noNaN: true });
const niveaus = fc.record({ entry, stopDeel: fc.double({ min: 0.1, max: 0.95, noNaN: true }), doelDeel: fc.double({ min: 1.05, max: 3, noNaN: true }) })
  .map(({ entry, stopDeel, doelDeel }) => ({ entry, stop: entry * stopDeel, doel: entry * doelDeel }));

describe('bepaalAdvies', () => {
  it('AD1: zonder live koers staat er alleen "laden", nooit een oordeel', () => {
    fc.assert(fc.property(niveaus, ({ entry, stop, doel }) => {
      const a = bepaalAdvies(entry, stop, doel, undefined);
      expect(a.kleur).toBe('neutraal');
      expect(a.kort).toBe('Live prijs laden');
    }));
  });

  it('AD2: zonder stop zegt de app dat altijd hardop, ook als de koers hoog staat', () => {
    fc.assert(fc.property(entry, fc.double({ min: 0.01, max: 1e6, noNaN: true }), fc.constantFrom(0, -1, -50), (e, live, stop) => {
      const a = bepaalAdvies(e, stop, e * 1.5, live);
      expect(a.kort).toBe('Geen stop');
      expect(a.kleur).toBe('letOp');
    }));
  });

  it('AD3: een koers op of onder de stop is altijd "stop geraakt" (verlies), nooit winst', () => {
    fc.assert(fc.property(niveaus, fc.double({ min: 0.0001, max: 1, noNaN: true }), ({ entry, stop, doel }, deel) => {
      const a = bepaalAdvies(entry, stop, doel, stop * deel);
      expect(a.kleur).toBe('verlies');
      expect(a.kort).toBe('Stop geraakt');
    }));
  });

  it('AD4: een koers op of boven het doel is altijd "doel bereikt" (winst)', () => {
    fc.assert(fc.property(niveaus, fc.double({ min: 1, max: 5, noNaN: true }), ({ entry, stop, doel }, f) => {
      const a = bepaalAdvies(entry, stop, doel, doel * f);
      expect(a.kleur).toBe('winst');
      expect(a.kort).toBe('Doel bereikt');
    }));
  });

  it('AD5: tussen stop en doel is het advies nooit winst of verlies, en onder de entry is het "in verlies"', () => {
    fc.assert(fc.property(niveaus, fc.double({ min: 0.001, max: 0.999, noNaN: true }), ({ entry, stop, doel }, t) => {
      const live = stop + (doel - stop) * t;
      const a = bepaalAdvies(entry, stop, doel, live);
      expect(['neutraal', 'letOp']).toContain(a.kleur);
      if (live < entry) expect(a.kort).toBe('In verlies');
    }));
  });

  it('AD6: de grens voor "bijna op doel" ligt altijd tussen de entry en het doel', () => {
    fc.assert(fc.property(niveaus, ({ entry, doel }) => {
      const d = drempelBijnaOpDoel(entry, doel);
      expect(d).toBeGreaterThan(entry);
      expect(d).toBeLessThan(doel);
    }));
  });
});
