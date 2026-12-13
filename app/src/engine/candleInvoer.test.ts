// Regels C1 en C2 uit docs/testregels.md: kapotte marktdata (NaN, oneindig, nul of negatieve koersen) mag nooit een koopsignaal of
// een stop/doel met NaN opleveren. Komt uit docs/security-review-2026-07-13.md (bevinding over
// parseBinanceKlines en de R/R-filter in analyzer.ts).
import { describe, it, expect } from 'vitest';
import { scoorCandles, haaltRRDrempel, MIN_RISK_REWARD } from './analyzer';
import { parseBinanceKlines, parseCoingeckoOhlc, parseCoingeckoMarktChart, geldigeCandle } from './marketData';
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

describe('haaltRRDrempel (defence in depth naast geldigeCandle)', () => {
  it('een NaN of oneindige R/R haalt de drempel nooit, een echte R/R boven de drempel wel', () => {
    expect(haaltRRDrempel(NaN, MIN_RISK_REWARD)).toBe(false);
    expect(haaltRRDrempel(Infinity, MIN_RISK_REWARD)).toBe(false);
    expect(haaltRRDrempel(-Infinity, MIN_RISK_REWARD)).toBe(false);
    expect(haaltRRDrempel(NaN, 0)).toBe(false);
    expect(haaltRRDrempel(2, MIN_RISK_REWARD)).toBe(true);
    expect(haaltRRDrempel(1.5, MIN_RISK_REWARD)).toBe(false);
  });
});

const goed: Candle = { open: 10, high: 12, low: 9, close: 11, volume: 5, tijd: 1700000000000 };

describe('geldigeCandle', () => {
  it('een geldige candle met volume 0 (CoinGecko levert geen volume) komt door', () => {
    expect(geldigeCandle({ ...goed, volume: 0 })).toBe(true);
  });

  it('een echte, realistische candle komt door', () => {
    expect(geldigeCandle({ open: 67123.45, high: 68000, low: 66500.1, close: 67890.5, volume: 12345.678, tijd: 1700000000000 })).toBe(true);
    expect(geldigeCandle({ open: 0.00000547, high: 0.0000056, low: 0.0000053, close: 0.0000055, volume: 9e12 })).toBe(true);
  });

  it.each([
    ['high onder de close', { ...goed, high: 10.5 }],
    ['high onder de open', { ...goed, high: 9.5, close: 9.2, low: 9 }],
    ['high onder de low', { ...goed, high: 8, low: 9, open: 8, close: 8 }],
    ['low boven de open', { ...goed, low: 10.5 }],
    ['low boven de close', { ...goed, low: 11.5, open: 12 }],
    ['tijd NaN', { ...goed, tijd: NaN }],
    ['tijd oneindig', { ...goed, tijd: Infinity }],
    ['volume oneindig', { ...goed, volume: Infinity }],
  ])('%s valt weg', (_naam, candle) => {
    expect(geldigeCandle(candle)).toBe(false);
  });
});

describe('parseBinanceKlines weigert kapotte rijen', () => {
  const rij = (open: string, high: string, low: string, close: string, volume: string) => [1700000000000, open, high, low, close, volume];

  it('houdt een gezonde rij, ook een realistische met strings zoals Binance ze geeft', () => {
    expect(parseBinanceKlines([rij('1', '2', '0.5', '1.5', '10')])).toHaveLength(1);
    const echt = parseBinanceKlines([rij('67123.45000000', '68000.00000000', '66500.10000000', '67890.50000000', '12345.67800000')]);
    expect(echt).toEqual([{ open: 67123.45, high: 68000, low: 66500.1, close: 67890.5, volume: 12345.678, tijd: 1700000000000 }]);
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
    ['high onder de close', rij('1', '1.2', '0.5', '1.5', '10')],
    ['low boven de open', rij('1', '2', '1.2', '1.5', '10')],
  ])('%s valt weg', (_naam, kapotteRij) => {
    expect(parseBinanceKlines([kapotteRij])).toHaveLength(0);
  });

  it('een rij met tijd NaN valt weg', () => {
    expect(parseBinanceKlines([['x', '1', '2', '0.5', '1.5', '10']])).toHaveLength(0);
  });
});

describe('parseCoingeckoOhlc weigert kapotte rijen', () => {
  it('houdt een realistische rij, met volume 0', () => {
    const uit = parseCoingeckoOhlc([[1700000000000, 67123.45, 68000, 66500.1, 67890.5]]);
    expect(uit).toEqual([{ open: 67123.45, high: 68000, low: 66500.1, close: 67890.5, volume: 0, tijd: 1700000000000 }]);
    expect(geldigeCandle(uit[0])).toBe(true);
  });

  it.each([
    ['NaN close', [1, 1, 2, 0.5, NaN]],
    ['NaN high', [1, 1, NaN, 0.5, 1.5]],
    ['negatieve close', [1, 1, 2, 0.5, -1.5]],
    ['nul open', [1, 0, 2, 0.5, 1.5]],
    ['negatieve low', [1, 1, 2, -0.5, 1.5]],
    ['oneindige high', [1, 1, Infinity, 0.5, 1.5]],
    ['high onder de close', [1, 1, 1.2, 0.5, 1.5]],
    ['low boven de open', [1, 1, 2, 1.2, 1.5]],
    ['tijd NaN', [NaN, 1, 2, 0.5, 1.5]],
  ])('%s valt weg', (_naam, kapotteRij) => {
    expect(parseCoingeckoOhlc([kapotteRij])).toHaveLength(0);
  });

  it('laat de goede rijen staan als er een kapotte tussen zit', () => {
    expect(parseCoingeckoOhlc([[1, 1, 2, 0.5, 1.5], [2, 1, 2, 0.5, NaN], [3, 1, 2, 0.5, 1.5]])).toHaveLength(2);
  });
});

describe('parseCoingeckoMarktChart weigert kapotte punten', () => {
  it('houdt een realistisch punt, met volume 0 en open, high, low en close gelijk', () => {
    const uit = parseCoingeckoMarktChart([[1700000000000, 67890.5]]);
    expect(uit).toEqual([{ open: 67890.5, high: 67890.5, low: 67890.5, close: 67890.5, volume: 0, tijd: 1700000000000 }]);
    expect(geldigeCandle(uit[0])).toBe(true);
  });

  it.each([
    ['NaN prijs', [1, NaN]],
    ['nul prijs', [1, 0]],
    ['negatieve prijs', [1, -5]],
    ['oneindige prijs', [1, Infinity]],
    ['tijd NaN', [NaN, 5]],
  ])('%s valt weg', (_naam, punt) => {
    expect(parseCoingeckoMarktChart([punt as [number, number]])).toHaveLength(0);
  });

  it('slaat punten over die geen getallenpaar zijn', () => {
    expect(parseCoingeckoMarktChart([[1, 5], null as never, ['x', 5] as never])).toHaveLength(1);
  });
});
