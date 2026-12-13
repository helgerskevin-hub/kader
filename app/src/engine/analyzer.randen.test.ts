// Randen van de scoring in analyzer.ts, met exacte indicatorwaarden, zie docs/testregels.md (A43 t/m A46).
// De indicatoren zijn hier vervangen: een RSI van precies 45,0 of een uitgerektheid van precies 2,0
// is met echte koersen niet te bouwen, maar de grens moet wel kloppen.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { Candle } from './types';
import { scoorCandles } from './analyzer';

const st = vi.hoisted(() => ({ rsi: 50, ema20: 100, ema50: 100, macd: 0, signaal: 0, histVorig: 0, hist: 0, atr: 2 }));

vi.mock('./indicators', async importOriginal => ({
  ...(await importOriginal<typeof import('./indicators')>()),
  rsi: (c: number[]) => c.map(() => st.rsi),
  ema: (c: number[], span: number) => c.map(() => (span === 20 ? st.ema20 : st.ema50)),
  macd: (c: number[]) => ({
    macdLine: c.map(() => st.macd),
    signalLine: c.map(() => st.signaal),
    histogram: c.map((_, i) => (i === c.length - 1 ? st.hist : st.histVorig)),
  }),
  atr: (k: Candle[]) => k.map(() => st.atr),
}));

beforeEach(() => {
  Object.assign(st, { rsi: 50, ema20: 100, ema50: 100, macd: 0, signaal: 0, histVorig: 0, hist: 0, atr: 2 });
});

// Vlakke dagen op 100; alleen het volume en de laagste prijs van de laatste dag verschillen.
const reeks = (laatsteVolume = 1000, laatsteLow = 99): Candle[] =>
  Array.from({ length: 60 }, (_, i) => (i === 59
    ? { open: 100, high: 101, low: laatsteLow, close: 100, volume: laatsteVolume }
    : { open: 100, high: 101, low: 99, close: 100, volume: 1000 }));
const momentum = () => scoorCandles('X', reeks(), 'Binance')!;
const omkeer = () => scoorCandles('X', reeks(), 'Binance', { profiel: 'omkeer' })!;

describe('analyzer: randen van de scoring', () => {
  it('A43: de RSI-banden en de uitgerektheid hebben vaste randen', () => {
    // Momentum: 45 tot en met 68 is gezond (20 punten), onder 35 is oversold (10 punten).
    const rsiScore = (rsi: number) => { st.rsi = rsi; return momentum().score; };
    expect(rsiScore(44.9)).toBe(0);
    expect(rsiScore(45)).toBe(20);
    expect(rsiScore(68)).toBe(20);
    expect(rsiScore(68.1)).toBe(0);
    expect(rsiScore(35)).toBe(0);
    expect(rsiScore(34.9)).toBe(10);
    // Omkeer: onder 30 is diep oversold (25 punten), onder 25 komt daar 10 bij.
    const omkeerRsi = (rsi: number) => { st.rsi = rsi; return omkeer().score; };
    expect(omkeerRsi(30)).toBe(0);
    expect(omkeerRsi(29.9)).toBe(25);
    expect(omkeerRsi(25)).toBe(25);
    expect(omkeerRsi(24.9)).toBe(35);
    // Omkeer: 2,0 ATR onder de EMA20 geeft 10 punten, 1,0 ATR geeft 5.
    st.rsi = 50;
    const uitgerekt = (ema20: number) => { st.ema20 = ema20; return omkeer().score; };
    expect(uitgerekt(101.9)).toBe(0);
    expect(uitgerekt(102)).toBe(5);
    expect(uitgerekt(103.9)).toBe(5);
    expect(uitgerekt(104)).toBe(10);
  });

  it('A44: het MACD-histogram geeft alleen punten als het echt stijgt: gelijk telt niet, en bij omkeer moet het onder nul liggen en oplopen', () => {
    st.macd = 1;
    st.hist = 0.5;
    st.histVorig = 0.5;
    expect(momentum().score).toBe(40);
    st.hist = 0.6;
    expect(momentum().score).toBe(45);
    st.macd = 0;
    const hist = (nu: number, vorig: number) => { st.hist = nu; st.histVorig = vorig; return omkeer().score; };
    expect(hist(0, -1)).toBe(0);
    expect(hist(-1, -1)).toBe(0);
    expect(hist(-1, -0.5)).toBe(0);
    expect(hist(-0.5, -1)).toBe(15);
  });

  it('A45: het omkeerprofiel geeft nooit high conviction, ook niet als alle eisen van momentum toevallig gelden', () => {
    Object.assign(st, { rsi: 20, ema20: 104, ema50: 90, macd: 1, signaal: 0 });
    const uit = scoorCandles('X', reeks(3000, 99.5), 'Binance', { profiel: 'omkeer' })!;
    expect(uit.score).toBeGreaterThanOrEqual(75);
    expect(uit.voldoetAanRR).toBe(true);
    expect(uit.macdBullish).toBe(true);
    expect(uit.volumeRatio).toBeGreaterThanOrEqual(1.3);
    expect(uit.highConviction).toBe(false);
  });

  it('A46: een gelijke EMA20 en EMA50, of een gelijke MACD en signaallijn, is voor sterk koop geen opwaartse trend of bullish MACD', () => {
    // Zonder trend haalt de score precies 75 (15 + 20 + 20 + 5 + 15), met een trend en zonder bullish MACD ook.
    Object.assign(st, { rsi: 50, ema20: 95, ema50: 95, macd: 1, signaal: 0, hist: 0.6, histVorig: 0.5 });
    const gelijkeEma = scoorCandles('X', reeks(3000), 'Binance')!;
    expect(gelijkeEma.score).toBe(75);
    expect(gelijkeEma.highConviction).toBe(false);
    Object.assign(st, { ema20: 95, ema50: 90, macd: 0, signaal: 0, hist: 0, histVorig: 0 });
    const gelijkeMacd = scoorCandles('X', reeks(3000), 'Binance')!;
    expect(gelijkeMacd.score).toBe(75);
    expect(gelijkeMacd.highConviction).toBe(false);
    // Met beide strikt erboven wel.
    Object.assign(st, { ema20: 95, ema50: 90, macd: 1, signaal: 0, hist: 0.6, histVorig: 0.5 });
    expect(scoorCandles('X', reeks(3000), 'Binance')!.highConviction).toBe(true);
  });
});
