import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { rsi, ema, macd, atr } from './indicators';
import type { Candle } from './types';

const koersen = fc.array(fc.double({ min: 0.0001, max: 1e6, noNaN: true }), { minLength: 2, maxLength: 80 });
const candles = fc.array(
  fc.record({ close: fc.double({ min: 1, max: 1e5, noNaN: true }), lont: fc.double({ min: 0, max: 0.1, noNaN: true }) }),
  { minLength: 1, maxLength: 60 },
).map((rijen): Candle[] => rijen.map(r => ({ open: r.close, close: r.close, high: r.close * (1 + r.lont), low: r.close * (1 - r.lont), volume: 1 })));

describe('indicators', () => {
  it('geven bij een lege reeks een lege uitkomst en nooit een fout', () => {
    expect(ema([], 20)).toEqual([]);
    expect(atr([])).toEqual([]);
    expect(macd([]).histogram).toEqual([]);
    expect(rsi([])).toEqual([]);
  });

  it('rsi: elke waarde ligt tussen 0 en 100 en de lengte blijft gelijk', () => {
    fc.assert(fc.property(koersen, (c) => {
      const r = rsi(c);
      expect(r).toHaveLength(c.length);
      for (const w of r) { expect(w).toBeGreaterThanOrEqual(0); expect(w).toBeLessThanOrEqual(100); }
    }));
  });

  it('rsi: een vlakke reeks is neutraal (50), een reeks die alleen stijgt gaat naar 100, een reeks die alleen daalt naar 0', () => {
    expect(rsi(Array(40).fill(100)).at(-1)).toBe(50);
    expect(rsi(Array.from({ length: 40 }, (_, i) => 100 + i)).at(-1)).toBe(100);
    expect(rsi(Array.from({ length: 40 }, (_, i) => 200 - i)).at(-1)!).toBeLessThan(1e-6);
  });

  it('ema: blijft binnen het laagste en hoogste punt van de reeks en geeft bij een vlakke reeks diezelfde waarde', () => {
    fc.assert(fc.property(koersen, fc.integer({ min: 2, max: 60 }), (c, span) => {
      const e = ema(c, span);
      const min = Math.min(...c); const max = Math.max(...c);
      expect(e).toHaveLength(c.length);
      for (const w of e) { expect(w).toBeGreaterThanOrEqual(min * (1 - 1e-9)); expect(w).toBeLessThanOrEqual(max * (1 + 1e-9)); }
    }));
    expect(ema(Array(30).fill(42), 20).every(w => Math.abs(w - 42) < 1e-9)).toBe(true);
  });

  it('macd: het histogram is altijd de macd-lijn min de signaallijn', () => {
    fc.assert(fc.property(koersen, (c) => {
      const m = macd(c);
      m.histogram.forEach((h, i) => expect(h).toBeCloseTo(m.macdLine[i] - m.signalLine[i], 6));
    }));
  });

  it('atr: is nooit negatief en nooit groter dan de grootste true range uit de reeks', () => {
    fc.assert(fc.property(candles, (c) => {
      const a = atr(c);
      expect(a).toHaveLength(c.length);
      const trs = c.map((k, i) => i === 0 ? k.high - k.low : Math.max(k.high - k.low, Math.abs(k.high - c[i - 1].close), Math.abs(k.low - c[i - 1].close)));
      const maxTr = Math.max(...trs);
      for (const w of a) { expect(w).toBeGreaterThanOrEqual(0); expect(w).toBeLessThanOrEqual(maxTr * (1 + 1e-9)); }
    }));
  });

  it('atr: een vlakke reeks zonder lonten heeft geen schommeling', () => {
    const vlak: Candle[] = Array.from({ length: 30 }, () => ({ open: 10, high: 10, low: 10, close: 10, volume: 1 }));
    expect(atr(vlak).every(w => w === 0)).toBe(true);
  });
});
