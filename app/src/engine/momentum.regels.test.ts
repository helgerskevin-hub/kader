// Regels van momentum.ts (radarNiveaus), zie docs/testregels.md (M1 t/m M4).
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { radarNiveaus, RADAR_STOP_ATR, RADAR_DOEL_R, rendement, momentumIngredienten, momentumRedenen, type MomentumIngredienten } from './momentum';
import type { Candle } from './types';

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

const kaars = (close: number, extra: Partial<Candle> = {}): Candle => ({ open: close, high: close, low: close, close, volume: 1000, ...extra });
const reeks = (n: number, f: (i: number) => Partial<Candle> & { close: number }): Candle[] => Array.from({ length: n }, (_, i) => { const { close, ...rest } = f(i); return kaars(close, rest); });

describe('momentum: ingredienten en redenen', () => {
  it('M5: het rendement bestaat alleen met genoeg dagen en met een koers boven nul aan allebei de kanten', () => {
    expect(rendement([100, 110], 1)).toBeCloseTo(10, 9);
    expect(rendement([100, 110, 121], 2)).toBeCloseTo(21, 9);
    expect(rendement([100], 1)).toBeNull();
    expect(rendement([100, 110], 2)).toBeNull();
    expect(rendement([0, 110], 1)).toBeNull();
    expect(rendement([100, 0], 1)).toBeNull();
    expect(rendement([-5, 110], 1)).toBeNull();
    expect(rendement([100, -5], 1)).toBeNull();
  });

  it('M6: de volumetrend vergelijkt de laatste 7 met de laatste 30 dagen, bestaat vanaf 30 dagen en niet zonder volume', () => {
    const volume = (n: number) => reeks(n, i => ({ close: 100, volume: i >= n - 7 ? 2000 : i >= n - 30 ? 1000 : 5000 }));
    // Laatste 30 dagen: 23 x 1000 en 7 x 2000, gemiddeld 1233,33; laatste 7 gemiddeld 2000.
    expect(momentumIngredienten(volume(100)).volumeTrend).toBeCloseTo(2000 / (37000 / 30), 9);
    expect(momentumIngredienten(volume(30)).volumeTrend).toBeCloseTo(2000 / (37000 / 30), 9);
    expect(momentumIngredienten(volume(29)).volumeTrend).toBeNull();
    expect(momentumIngredienten(reeks(40, () => ({ close: 100, volume: 0 }))).volumeTrend).toBeNull();
  });

  it('M7: de relatieve sterkte is het eigen 30-dagenrendement min dat van BTC, en bestaat niet zonder een van beide', () => {
    const coin = reeks(31, i => ({ close: i === 30 ? 130 : 100 }));
    const btc = Array.from({ length: 31 }, (_, i) => (i === 30 ? 110 : 100));
    expect(momentumIngredienten(coin, btc).rsBtc30d).toBeCloseTo(20, 9);
    expect(momentumIngredienten(coin).rsBtc30d).toBeNull();
    expect(momentumIngredienten(coin, btc.slice(-10)).rsBtc30d).toBeNull();
    const kortCoin = reeks(20, () => ({ close: 100 }));
    expect(momentumIngredienten(kortCoin, btc).rsBtc30d).toBeNull();
  });

  it('M8: de afstand tot de 90-dagen-high telt de laatste 90 high\'s, is nooit positief en bestaat alleen met een high boven nul', () => {
    // Een oude high van 500 (buiten de laatste 90) mag niet meetellen; de top van het venster is 200.
    const venster = reeks(100, i => ({ close: i === 99 ? 150 : 100, high: i === 0 ? 500 : i === 50 ? 200 : 100 }));
    expect(momentumIngredienten(venster).afstandHigh90d).toBeCloseTo(-25, 9);
    expect(momentumIngredienten(reeks(90, i => ({ close: i === 89 ? 150 : 100, high: i === 10 ? 200 : 100 }))).afstandHigh90d).toBeCloseTo(-25, 9);
    expect(momentumIngredienten(reeks(89, () => ({ close: 100 }))).afstandHigh90d).toBeNull();
    // Een slotkoers boven de top (kan niet in echte data) klemt op 0 in plaats van positief te worden.
    expect(momentumIngredienten(reeks(90, i => ({ close: i === 89 ? 210 : 100, high: 200 }))).afstandHigh90d).toBe(0);
    expect(momentumIngredienten(reeks(90, () => ({ close: 0, high: 0 }))).afstandHigh90d).toBeNull();
  });

  it('M9: de trendconsistentie telt de dagen boven de EMA20 over de laatste 30 dagen, pas vanaf 50 dagen, en een vlakke reeks staat nergens boven', () => {
    expect(momentumIngredienten(reeks(50, () => ({ close: 100 }))).trendConsistentie).toBe(0);
    expect(momentumIngredienten(reeks(49, () => ({ close: 100 }))).trendConsistentie).toBeNull();
    expect(momentumIngredienten(reeks(60, i => ({ close: 100 + i }))).trendConsistentie).toBe(1);
    expect(momentumIngredienten(reeks(60, i => ({ close: 200 - i }))).trendConsistentie).toBe(0);
    // Eerst 30 dagen stijgen, dan 30 dagen dalen onder de EMA: alleen de kop van de laatste 30 telt mee.
    const halfHalf = reeks(80, i => ({ close: i < 60 ? 100 + i : 160 - (i - 59) * 5 }));
    const t = momentumIngredienten(halfHalf).trendConsistentie!;
    expect(t).toBeGreaterThan(0);
    expect(t).toBeLessThan(1);
  });

  it('M10: het radarplan eist een koers en ATR boven nul en een stop die onder de koers blijft; op de grens zelf is er geen plan', () => {
    expect(radarNiveaus(0, 1)).toBeNull();
    expect(radarNiveaus(100, 0)).toBeNull();
    expect(radarNiveaus(30, 10)).toBeNull();
    const n = radarNiveaus(31, 10)!;
    expect(n.stopLoss).toBeCloseTo(1, 9);
    expect(n.takeProfit).toBeCloseTo(121, 9);
    expect(n.rr).toBe(3);
  });

  it('M11: de redenen op de kaart zeggen waar de koers staat, hoeveel hij in 30 dagen deed en hoe dat zich tot bitcoin verhoudt', () => {
    const basis: MomentumIngredienten = { rendement7d: null, rendement30d: null, volumeTrend: null, rsBtc30d: null, afstandHigh90d: null, trendConsistentie: null };
    expect(momentumRedenen(basis)).toEqual([]);
    expect(momentumRedenen({ ...basis, afstandHigh90d: -0.5 })).toEqual(['op de hoogste koers van de afgelopen 90 dagen']);
    expect(momentumRedenen({ ...basis, afstandHigh90d: -1 })).toEqual(['1% onder de hoogste koers van 90 dagen']);
    expect(momentumRedenen({ ...basis, afstandHigh90d: -25 })).toEqual(['25% onder de hoogste koers van 90 dagen']);
    expect(momentumRedenen({ ...basis, rendement30d: 18 })).toEqual(['+18% in 30 dagen']);
    expect(momentumRedenen({ ...basis, rendement30d: 0 })).toEqual(['+0% in 30 dagen']);
    expect(momentumRedenen({ ...basis, rendement30d: -5 })).toEqual(['-5% in 30 dagen']);
    expect(momentumRedenen({ ...basis, rsBtc30d: 7 })).toEqual([]);
    expect(momentumRedenen({ ...basis, rendement30d: 18, rsBtc30d: 7 })).toEqual(['+18% in 30 dagen, 7 procentpunt meer dan bitcoin']);
    expect(momentumRedenen({ ...basis, rendement30d: 18, rsBtc30d: 0 })).toEqual(['+18% in 30 dagen, 0 procentpunt meer dan bitcoin']);
    expect(momentumRedenen({ ...basis, rendement30d: -5, rsBtc30d: -3 })).toEqual(['-5% in 30 dagen, 3 procentpunt minder dan bitcoin']);
    expect(momentumRedenen({ ...basis, afstandHigh90d: -10, rendement30d: 4 })).toHaveLength(2);
  });
});
