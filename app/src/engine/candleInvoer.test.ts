// Regels C1 en C2 uit docs/testregels.md: kapotte marktdata (NaN, oneindig, nul of negatieve koersen) mag nooit een koopsignaal of
// een stop/doel met NaN opleveren. Komt uit docs/security-review-2026-07-13.md (bevinding over
// parseBinanceKlines en de R/R-filter in analyzer.ts).
import { describe, it, expect } from 'vitest';
import { scoorCandles } from './analyzer';
import { parseBinanceKlines } from './marketData';
import type { Candle } from './types';

// Een rustig stijgende reeks die op zichzelf een geldige analyse geeft.
const gezond = (n = 80): Candle[] =>
  Array.from({ length: n }, (_, i) => {
    const close = 100 + i * 0.5;
    return { open: close - 0.2, high: close + 1, low: close - 1, close, volume: 1000 + i };
  });

const metWaarde = (index: number, veld: keyof Candle, waarde: number): Candle[] => {
  const c = gezond();
  c[index] = { ...c[index], [veld]: waarde };
  return c;
};

const kapot: [string, Candle[]][] = [
  ['NaN in de laatste close', metWaarde(79, 'close', NaN)],
  ['NaN in een low binnen de swingperiode', metWaarde(75, 'low', NaN)],
  ['NaN in een high', metWaarde(70, 'high', NaN)],
  ['NaN in het volume', metWaarde(79, 'volume', NaN)],
  ['oneindige close', metWaarde(79, 'close', Infinity)],
  ['nul als laatste close', metWaarde(79, 'close', 0)],
  ['negatieve laatste close', metWaarde(79, 'close', -50)],
  ['negatieve low', metWaarde(75, 'low', -10)],
  ['alle koersen negatief', gezond().map(c => ({ ...c, open: -c.open, high: -c.low, low: -c.high, close: -c.close }))],
];

describe('kapotte candles in de analyse', () => {
  it.each(kapot)('%s geeft geen koopsignaal en nooit een NaN-niveau', (_naam, candles) => {
    const uitkomst = scoorCandles('TEST', candles, 'Binance');
    if (uitkomst === null) return; // weigeren is goed
    expect(uitkomst.signaal).toBe('WATCH');
    expect(uitkomst.highConviction).toBe(false);
    for (const v of [uitkomst.entry, uitkomst.stopLoss, uitkomst.takeProfit, uitkomst.rr]) {
      expect(Number.isFinite(v)).toBe(true);
    }
    expect(uitkomst.entry).toBeGreaterThan(0);
    expect(uitkomst.stopLoss).toBeGreaterThan(0);
  });

  it('de gezonde reeks zelf geeft wel een bruikbare analyse (de test hierboven is dus niet leeg)', () => {
    const uitkomst = scoorCandles('TEST', gezond(), 'Binance');
    expect(uitkomst).not.toBeNull();
    expect(uitkomst!.stopLoss).toBeLessThan(uitkomst!.entry);
    expect(uitkomst!.takeProfit).toBeGreaterThan(uitkomst!.entry);
  });
});

describe('parseBinanceKlines weigert kapotte rijen', () => {
  const rij = (open: string, high: string, low: string, close: string, volume: string) => [1700000000000, open, high, low, close, volume];

  it('houdt een gezonde rij', () => {
    expect(parseBinanceKlines([rij('1', '2', '0.5', '1.5', '10')])).toHaveLength(1);
  });

  it.each([
    ['NaN close', rij('1', '2', '0.5', 'abc', '10')],
    ['NaN high', rij('1', 'abc', '0.5', '1.5', '10')],
    ['NaN low', rij('1', '2', 'abc', '1.5', '10')],
    ['NaN open', rij('abc', '2', '0.5', '1.5', '10')],
    ['negatieve close', rij('1', '2', '0.5', '-1.5', '10')],
    ['close nul', rij('1', '2', '0.5', '0', '10')],
    ['negatieve low', rij('1', '2', '-0.5', '1.5', '10')],
    ['NaN volume', rij('1', '2', '0.5', '1.5', 'abc')],
    ['negatief volume', rij('1', '2', '0.5', '1.5', '-10')],
  ])('%s valt weg', (_naam, kapotteRij) => {
    expect(parseBinanceKlines([kapotteRij])).toHaveLength(0);
  });
});
