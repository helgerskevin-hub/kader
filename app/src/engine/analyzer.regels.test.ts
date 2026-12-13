// Geldregels van analyzer.ts (stop en doel), zie docs/testregels.md (A1 t/m A6).
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { scoorCandles, stopAfstandStructuur, MIN_CANDLES, MIN_RISK_REWARD } from './analyzer';
import type { Candle } from './types';

// Een willekeurige maar geldige koersreeks: een random walk met dagbewegingen tot ruim 10% en lonten
// van minstens 0,1% tot enkele procenten (een echte markt staat nooit dood stil: bij een volkomen
// vlakke reeks valt de stop door afronding samen met de entry). Geen NaN en geen negatieve koersen (die staan in candleInvoer.test.ts).
const reeks = fc.record({
  start: fc.double({ min: 0.0001, max: 100000, noNaN: true }),
  stappen: fc.array(
    fc.record({
      beweging: fc.double({ min: -0.12, max: 0.12, noNaN: true }),
      lontOnder: fc.double({ min: 0.001, max: 0.05, noNaN: true }),
      lontBoven: fc.double({ min: 0.001, max: 0.05, noNaN: true }),
      volume: fc.double({ min: 0, max: 1e6, noNaN: true }),
    }),
    { minLength: MIN_CANDLES + 5, maxLength: 120 },
  ),
}).map(({ start, stappen }): Candle[] => {
  let vorige = start;
  return stappen.map(s => {
    const open = vorige;
    const close = open * (1 + s.beweging);
    vorige = close;
    return { open, close, high: Math.max(open, close) * (1 + s.lontBoven), low: Math.min(open, close) * (1 - s.lontOnder), volume: s.volume };
  });
});

// Een gestage stijger met een volumepiek op de laatste dag: de vorm waarbij sterk koop (highConviction)
// echt kan voorkomen. De willekeurige reeks hierboven haalt dat zelden.
const trendreeks = fc.record({
  start: fc.double({ min: 0.01, max: 50000, noNaN: true }),
  groei: fc.double({ min: 0.002, max: 0.02, noNaN: true }),
  lont: fc.double({ min: 0.002, max: 0.02, noNaN: true }),
  piek: fc.double({ min: 3, max: 8, noNaN: true }),
}).map(({ start, groei, lont, piek }): Candle[] =>
  Array.from({ length: 80 }, (_, i) => {
    const close = start * Math.pow(1 + groei, i);
    return { open: close / (1 + groei), close, high: close * (1 + lont), low: (close / (1 + groei)) * (1 - lont), volume: i === 79 ? 1000 * piek : 1000 };
  }));

const profielen = fc.constantFrom('momentum' as const, 'omkeer' as const);

describe('analyzer: stop en doel', () => {
  it('A1: de stop ligt altijd onder de entry en boven nul, het doel altijd boven de entry', () => {
    fc.assert(fc.property(reeks, profielen, (candles, profiel) => {
      const t = scoorCandles('TEST', candles, 'Binance', { profiel });
      if (t === null) return;
      expect(t.stopLoss).toBeLessThan(t.entry);
      expect(t.stopLoss).toBeGreaterThan(0);
      expect(t.takeProfit).toBeGreaterThan(t.entry);
    }), { numRuns: 300 });
  });

  it('A2: de stopafstand ligt altijd tussen een half ATR en de cap in ATR', () => {
    fc.assert(fc.property(
      reeks, fc.double({ min: 0.001, max: 1000, noNaN: true }), fc.double({ min: 0.5, max: 5, noNaN: true }),
      (candles, atr, cap) => {
        const entry = candles[candles.length - 1].close;
        const afstand = stopAfstandStructuur(candles, entry, atr, cap);
        expect(afstand).toBeGreaterThanOrEqual(0.5 * atr * (1 - 1e-9));
        expect(afstand).toBeLessThanOrEqual(cap * atr * (1 + 1e-9));
      },
    ));
  });

  it('A3: een koopsignaal bestaat alleen als de R/R de drempel haalt, nooit eronder', () => {
    fc.assert(fc.property(reeks, profielen, (candles, profiel) => {
      const t = scoorCandles('TEST', candles, 'Binance', { profiel });
      if (t === null) return;
      if (t.signaal === 'KOOP') expect(t.rr).toBeGreaterThanOrEqual(MIN_RISK_REWARD - 1e-9);
      if (t.highConviction) expect(t.voldoetAanRR).toBe(true);
    }), { numRuns: 300 });
  });

  it('A3: een trade met hoge score maar R/R onder de drempel is geen sterk koop en geen koop (vast voorbeeld)', () => {
    const c = Array.from({ length: 80 }, (_, i) => {
      const close = 100 + i * 0.5;
      return { open: close - 0.2, high: close + 1, low: close - 1, close, volume: i === 79 ? 5000 : 1000 };
    });
    // Zonder R/R-drempel is dit een sterk koop (de reeks komt dus echt zo hoog), met drempel niet.
    const zonderDrempel = scoorCandles('TEST', c, 'Binance', { minRR: 0 })!;
    expect(zonderDrempel.highConviction).toBe(true);
    expect(zonderDrempel.rr).toBeLessThan(MIN_RISK_REWARD);
    const metDrempel = scoorCandles('TEST', c, 'Binance')!;
    expect(metDrempel.score).toBe(zonderDrempel.score);
    expect(metDrempel.highConviction).toBe(false);
    expect(metDrempel.signaal).toBe('WATCH');
  });

  it('A3: bij gestage stijgers met een volumepiek volgt sterk koop altijd de R/R-drempel (en komt het vaak genoeg voor)', () => {
    let sterk = 0;
    let totaal = 0;
    fc.assert(fc.property(trendreeks, (candles) => {
      const t = scoorCandles('TEST', candles, 'Binance')!;
      totaal += 1;
      if (t.highConviction) {
        sterk += 1;
        expect(t.rr).toBeGreaterThanOrEqual(MIN_RISK_REWARD - 1e-9);
        expect(t.voldoetAanRR).toBe(true);
      }
      expect(t.signaal === 'KOOP' && t.rr < MIN_RISK_REWARD - 1e-9).toBe(false);
    }), { numRuns: 300 });
    // Zonder deze ondergrens zou de regel ongemerkt leeg kunnen worden.
    expect(sterk / totaal).toBeGreaterThan(0.02);
  });

  it('A4: de R/R op de trade klopt met zijn eigen niveaus (beloning gedeeld door risico)', () => {
    fc.assert(fc.property(reeks, profielen, (candles, profiel) => {
      const t = scoorCandles('TEST', candles, 'Binance', { profiel });
      if (t === null) return;
      expect(t.rr).toBeCloseTo((t.takeProfit - t.entry) / (t.entry - t.stopLoss), 6);
    }));
  });

  it('A5: het instapbereik ligt rond de entry en de score blijft tussen 0 en 100', () => {
    fc.assert(fc.property(reeks, profielen, (candles, profiel) => {
      const t = scoorCandles('TEST', candles, 'Binance', { profiel });
      if (t === null) return;
      expect(t.entryLaag).toBeLessThan(t.entry);
      expect(t.entryHoog).toBeGreaterThan(t.entry);
      expect(t.score).toBeGreaterThanOrEqual(0);
      expect(t.score).toBeLessThanOrEqual(100);
    }));
  });

  it('A6: te weinig candles geven geen analyse, in plaats van een gok', () => {
    fc.assert(fc.property(reeks, (candles) => {
      expect(scoorCandles('TEST', candles.slice(0, MIN_CANDLES - 1), 'Binance')).toBeNull();
    }));
  });
});
