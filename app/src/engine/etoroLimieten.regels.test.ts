// Regels van etoroLimieten.ts, zie docs/testregels.md (E1 t/m E7).
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { grens, kiesLimiet, bepaalStop, etoroNiveaus, type StopLossLimiet } from './etoroLimieten';

const positief = fc.double({ min: 0.001, max: 1e6, noNaN: true });
const limiet = fc.record({
  symbool: fc.constant('BTC'),
  bewerkbaar: fc.constant(true),
  minPct: fc.option(fc.double({ min: 0.5, max: 30, noNaN: true }), { nil: null }),
  maxPct: fc.option(fc.double({ min: 31, max: 95, noNaN: true }), { nil: null }),
}) as fc.Arbitrary<StopLossLimiet>;

describe('etoroLimieten', () => {
  it('E1: alleen een eindig getal boven nul telt als grens, al het andere (NaN, nul, negatief, tekst) is "geen grens"', () => {
    fc.assert(fc.property(fc.anything(), (w) => {
      const g = grens(w);
      if (typeof w === 'number' && Number.isFinite(w) && w > 0) expect(g).toBe(w);
      else expect(g).toBeNull();
    }));
  });

  it('E2: de limiet komt alleen uit de koop-config met hefboom 1, nooit uit een verkoop-config of hogere hefboom', () => {
    const verkoopOnly = { symbol: 'btc', leverageConfigs: [{ direction: 'Sell', leverageValues: [1], minStopLossPercentage: 5 }] };
    const hefboomOnly = { symbol: 'btc', leverageConfigs: [{ direction: 'Buy', leverageValues: [2, 5], minStopLossPercentage: 5 }] };
    expect(kiesLimiet(verkoopOnly)).toBeNull();
    expect(kiesLimiet(hefboomOnly)).toBeNull();
    expect(kiesLimiet({ symbol: 'btc', leverageConfigs: [] })).toBeNull();
    const goed = kiesLimiet({ symbol: 'btc', leverageConfigs: [{ direction: 'Sell', leverageValues: [1], minStopLossPercentage: 99 }, { direction: 'Buy', leverageValues: [1], minStopLossPercentage: 10, maxStopLossPercentage: 0 }] })!;
    expect(goed).toEqual({ symbool: 'BTC', bewerkbaar: true, minPct: 10, maxPct: null });
  });

  it('E3: zonder limiet, of met NaN, nul of negatieve prijzen, verzint Kader geen advies', () => {
    fc.assert(fc.property(positief, positief, (entry, stop) => {
      expect(bepaalStop(entry, stop, null)).toEqual({ soort: 'ok' });
    }));
    const lim: StopLossLimiet = { symbool: 'BTC', bewerkbaar: true, minPct: 10, maxPct: 50 };
    for (const slecht of [NaN, 0, -5, Infinity]) {
      expect(bepaalStop(slecht, 90, lim).soort).toBe('ok');
      expect(bepaalStop(100, slecht, lim).soort).toBe('ok');
    }
  });

  it('E4: een stop op of boven de entry (of de koers) wordt nooit stil verschoven, maar krijgt een waarschuwing', () => {
    fc.assert(fc.property(positief, fc.double({ min: 1, max: 3, noNaN: true }), limiet, (entry, f, lim) => {
      expect(bepaalStop(entry, entry * f, lim).soort).toBe('waarschuwing');
      const koers = entry * 0.5;
      expect(bepaalStop(entry, koers * f, lim, koers).soort).toBe('waarschuwing');
    }));
  });

  it('E5: een aangepaste stop ligt altijd onder de basis, boven nul, en precies op de grens die eToro eist', () => {
    fc.assert(fc.property(positief, fc.double({ min: 0.01, max: 0.99, noNaN: true }), limiet, (entry, deel, lim) => {
      const uit = bepaalStop(entry, entry * deel, lim);
      if (uit.soort === 'aangepast') {
        expect(uit.stop).toBeLessThan(entry);
        expect(uit.stop).toBeGreaterThan(0);
        const afstand = ((entry - uit.stop) / entry) * 100;
        const opGrens = [lim.minPct, lim.maxPct].some(g => g !== null && Math.abs(g - afstand) < 1e-6);
        expect(opGrens).toBe(true);
      }
    }));
  });

  it('E6: een stop binnen de grenzen van eToro blijft ongemoeid', () => {
    fc.assert(fc.property(positief, limiet, fc.double({ min: 0.01, max: 0.99, noNaN: true }), (entry, lim, t) => {
      const min = lim.minPct ?? 0;
      const max = lim.maxPct ?? 99;
      const afstandPct = min + (max - min) * (0.05 + 0.9 * t);
      const stop = entry * (1 - afstandPct / 100);
      if (stop > 0) expect(bepaalStop(entry, stop, lim).soort).toBe('ok');
    }));
  });

  it('E7: etoroNiveaus houdt de stop onder de entry met een eindige R/R, en zonder limiet blijft Kaders eigen stop staan', () => {
    fc.assert(fc.property(positief, fc.double({ min: 0.5, max: 0.99, noNaN: true }), fc.double({ min: 1.01, max: 4, noNaN: true }), fc.option(limiet, { nil: null }), (entry, stopDeel, doelDeel, lim) => {
      const eigenStop = entry * stopDeel;
      const doel = entry * doelDeel;
      const n = etoroNiveaus(entry, eigenStop, doel, lim);
      expect(n.stop).toBeLessThan(entry);
      expect(Number.isFinite(n.rr)).toBe(true);
      expect(n.rr).toBeGreaterThanOrEqual(0);
      if (lim === null) {
        expect(n.stop).toBe(eigenStop);
        expect(n.aangepast).toBe(false);
      }
    }));
  });
});
