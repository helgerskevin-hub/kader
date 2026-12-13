// Gedragsregels van analyzer.ts rond niveaus, score en signaal, zie docs/testregels.md (A7 t/m A16).
import { describe, it, expect } from 'vitest';
import { scoorCandles, haaltRRDrempel, metPlan, splitsLopendeDag, MIN_CANDLES } from './analyzer';
import type { Candle, Trade } from './types';

const kaars = (close: number, volume = 1000, high = close, low = close): Candle => ({ open: close, high, low, close, volume });
const vlak = (n: number, volume?: (i: number) => number): Candle[] => Array.from({ length: n }, (_, i) => kaars(100, volume ? volume(i) : 1000));
// Een stijger die de laatste `rust` dagen bijna stilstaat: trend op, maar met een krappe swing low.
const rustigeStijger = (rust: number, laatsteVolume: number): Candle[] => {
  const s = [
    ...Array.from({ length: 60 - rust }, (_, i) => kaars(100 + i, 1000, 100.05 + i, 99.95 + i)),
    ...Array.from({ length: rust }, (_, i) => { const c = 100 + 60 - rust - 1 + i * 0.02; return kaars(c, 1000, c + 0.05, c - 0.05); }),
  ];
  const l = s[s.length - 1];
  s[s.length - 1] = { ...l, volume: laatsteVolume };
  return s;
};
const daling = (n = 60): Candle[] => Array.from({ length: n }, (_, i) => kaars(200 - i));

describe('analyzer: niveaus', () => {
  it('A7: te weinig candles geven niets, precies het minimum wel', () => {
    expect(scoorCandles('X', vlak(MIN_CANDLES - 1), 'Binance')).toBeNull();
    expect(scoorCandles('X', vlak(MIN_CANDLES), 'Binance')).not.toBeNull();
  });

  it('A8: zonder bruikbare ATR rekent Kader met 3% van de koers, met stop op minstens een halve ATR en het doel op 3 ATR (omkeer: 2 ATR)', () => {
    const m = scoorCandles('X', vlak(60), 'Binance')!;
    expect(m.atr).toBeCloseTo(3, 9);
    expect(m.stopLoss).toBeCloseTo(98.5, 9);
    expect(m.takeProfit).toBeCloseTo(109, 9);
    expect(m.rr).toBeCloseTo(6, 9);
    expect(m.entryLaag).toBeCloseTo(99.4, 9);
    expect(m.entryHoog).toBeCloseTo(100.6, 9);
    const o = scoorCandles('X', vlak(60), 'Binance', { profiel: 'omkeer' })!;
    expect(o.stopLoss).toBeCloseTo(98.5, 9);
    expect(o.takeProfit).toBeCloseTo(106, 9);
    expect(o.rr).toBeCloseTo(4, 9);
  });

  it('A9: een swing low ver weg trekt de stop niet voorbij 3 ATR (omkeer: 1 ATR)', () => {
    const ver = Array.from({ length: 60 }, (_, i) => kaars(100, 1000, 100, i === 59 ? 60 : 100));
    const m = scoorCandles('X', ver, 'Binance')!;
    expect((m.entry - m.stopLoss) / m.atr).toBeCloseTo(3, 9);
    const o = scoorCandles('X', ver, 'Binance', { profiel: 'omkeer' })!;
    expect((o.entry - o.stopLoss) / o.atr).toBeCloseTo(1, 9);
  });

  it('A10: haaltRRDrempel laat precies de drempel (met afrondingsmarge) toe, niets eronder en nooit NaN of oneindig', () => {
    expect(haaltRRDrempel(2, 2)).toBe(true);
    expect(haaltRRDrempel(2 - 1e-9, 2)).toBe(true);
    expect(haaltRRDrempel(2 - 1e-8, 2)).toBe(false);
    expect(haaltRRDrempel(NaN, 2)).toBe(false);
    expect(haaltRRDrempel(Infinity, 2)).toBe(false);
  });
});

describe('analyzer: score', () => {
  it('A11: een vlakke reeks scoort alleen op een gezonde RSI; EMA, prijs en MACD tellen pas bij een echte voorsprong', () => {
    const t = scoorCandles('X', vlak(60), 'Binance')!;
    expect(t.score).toBe(20);
    expect(t.redenen).toEqual(['RSI gezond (50)']);
    expect(t.macdBullish).toBe(false);
  });

  it('A12: een stijgende reeks scoort op trend, prijs boven EMA20 en MACD, en een koers in oververhitte RSI krijgt geen RSI-punten', () => {
    const up = Array.from({ length: 60 }, (_, i) => kaars(100 + i, 1000, 101 + i, 99 + i));
    const t = scoorCandles('X', up, 'Binance')!;
    expect(t.score).toBe(60);
    expect(t.redenen).toEqual(['opwaartse trend (EMA20>EMA50)', 'prijs boven EMA20', 'MACD bullish']);
    expect(t.macdBullish).toBe(true);
  });

  it('A13: een dalende reeks krijgt in het momentumprofiel alleen de oversold-bonus', () => {
    const t = scoorCandles('X', daling(), 'Binance')!;
    expect(t.score).toBe(10);
    expect(t.redenen).toEqual(['RSI oversold (0) - mogelijke bounce']);
  });

  it('A14: volume telt vanaf 1,2x het gemiddelde van de 20 dagen ervoor (8 punten) en vanaf 1,5x (15 punten); de oudere dagen en de dag zelf tellen niet mee', () => {
    const score = (laatste: number, uitschieter?: { plek: number; volume: number }) => scoorCandles('X', vlak(60, i => (i === 59 ? laatste : uitschieter && i === uitschieter.plek ? uitschieter.volume : 1000)), 'Binance')!;
    expect(score(1000).score).toBe(20);
    expect(score(1199).score).toBe(20);
    expect(score(1200).score).toBe(28);
    expect(score(1200).redenen).toContain('verhoogd volume (1.2x)');
    expect(score(1499).score).toBe(28);
    expect(score(1500).score).toBe(35);
    expect(score(1500).redenen).toContain('volume spike (1.5x)');
    // Een uitschieter 21 dagen voor de laatste candle valt buiten het venster, 20 dagen ervoor (de oudste van de 20) niet.
    expect(score(1500, { plek: 38, volume: 9000 }).score).toBe(35);
    expect(score(1500, { plek: 39, volume: 9000 }).score).toBe(20);
    // Geen enkel volume, of alleen vandaag: geen verzonnen ratio.
    const nul = scoorCandles('X', vlak(60, () => 0), 'Binance')!;
    expect(nul.volumeRatio).toBe(1);
    const alleenVandaag = scoorCandles('X', vlak(60, i => (i === 59 ? 1000 : 0)), 'Binance')!;
    expect(alleenVandaag.volumeRatio).toBe(1);
    expect(alleenVandaag.score).toBe(20);
  });

  it('A15: het omkeerprofiel beloont diepe oversold, capitulatievolume en een uitgerekte koers, en kent geen trendpunten', () => {
    const basis = scoorCandles('X', daling(), 'Binance', { profiel: 'omkeer' })!;
    expect(basis.score).toBe(60);
    expect(basis.redenen).toEqual([
      'RSI diep oversold (0)',
      'uitverkoop op het extreme af (RSI onder 25)',
      'MACD-histogram loopt op, de daling verliest kracht',
      'koers ver onder EMA20 (9.6x ATR)',
    ]);
    expect(scoorCandles('X', vlak(60), 'Binance', { profiel: 'omkeer' })!.score).toBe(0);
    const metVolume = (v: number) => scoorCandles('X', Array.from({ length: 60 }, (_, i) => kaars(200 - i, i === 59 ? v : 1000, 201 - i, 199.5 - i)), 'Binance', { profiel: 'omkeer' })!;
    const basisScore = metVolume(1000).score;
    expect(metVolume(1499).score).toBe(basisScore);
    expect(metVolume(1500).score).toBe(basisScore + 10);
    expect(metVolume(1999).score).toBe(basisScore + 10);
    expect(metVolume(2000).score).toBe(basisScore + 20);
    expect(metVolume(2000).redenen).toContain('capitulatievolume (2.0x)');
    expect(metVolume(1500).redenen).toContain('verhoogd volume (1.5x)');
  });

  it('A16: de eerste hogere bodem telt alleen als de low van de laatste dag boven de laagste low van de 10 dagen ervoor ligt', () => {
    const reeks = (laatsteLow: number, vroegeUitschieter?: number): Candle[] => Array.from({ length: 60 }, (_, i) => {
      const close = i === 59 ? 150 : 200 - i;
      const low = i === 59 ? laatsteLow : i === 48 && vroegeUitschieter !== undefined ? vroegeUitschieter : close - 0.5;
      return kaars(close, 1000, close + 1, low);
    });
    const hogerBodem = (t: Trade) => t.redenen.includes('eerste hogere bodem na de daling');
    // De laagste low in het venster van 10 dagen voor de laatste dag is 142 - 0,5 = 141,5.
    expect(hogerBodem(scoorCandles('X', reeks(141.6), 'Binance', { profiel: 'omkeer' })!)).toBe(true);
    expect(hogerBodem(scoorCandles('X', reeks(141.5), 'Binance', { profiel: 'omkeer' })!)).toBe(false);
    expect(hogerBodem(scoorCandles('X', reeks(141.4), 'Binance', { profiel: 'omkeer' })!)).toBe(false);
    // De oudste dag van het venster (10 dagen voor de laatste) telt nog wel mee.
    const oudste = (laatsteLow: number, plek: number): Candle[] => reeks(laatsteLow).map((c, i) => (i === plek ? { ...c, low: 10 } : c));
    expect(hogerBodem(scoorCandles('X', oudste(141.4, 49), 'Binance', { profiel: 'omkeer' })!)).toBe(true);
    expect(hogerBodem(scoorCandles('X', oudste(141.4, 50), 'Binance', { profiel: 'omkeer' })!)).toBe(true);
    // Een lage low van 12 dagen terug valt buiten het venster en verandert niets.
    expect(hogerBodem(scoorCandles('X', reeks(141.4, 10), 'Binance', { profiel: 'omkeer' })!)).toBe(false);
    expect(hogerBodem(scoorCandles('X', reeks(141.6, 10), 'Binance', { profiel: 'omkeer' })!)).toBe(true);
  });
});

describe('analyzer: signaal', () => {
  it('A17: KOOP vraagt een score van minstens 55 en een R/R boven de drempel; met alleen het een of het ander blijft het WATCH', () => {
    const goed = scoorCandles('X', rustigeStijger(10, 3000), 'Binance')!;
    expect(goed.score).toBe(55);
    expect(goed.voldoetAanRR).toBe(true);
    expect(goed.signaal).toBe('KOOP');
    // Zelfde score, maar de R/R haalt de drempel niet.
    const krap = scoorCandles('X', rustigeStijger(8, 3000), 'Binance')!;
    expect(krap.score).toBe(55);
    expect(krap.voldoetAanRR).toBe(false);
    expect(krap.signaal).toBe('WATCH');
    // Goede R/R, maar de score zakt onder 55.
    const zwak = scoorCandles('X', rustigeStijger(10, 1000), 'Binance')!;
    expect(zwak.score).toBeLessThan(55);
    expect(zwak.voldoetAanRR).toBe(true);
    expect(zwak.signaal).toBe('WATCH');
    // Zonder R/R-drempel (de backtest) telt de R/R niet mee.
    expect(scoorCandles('X', rustigeStijger(8, 3000), 'Binance', { minRR: 0 })!.signaal).toBe('KOOP');
  });

  it('A18: sterk koop (highConviction) bestaat alleen met een hoge score in het momentumprofiel, en ontbreekt zonder volume of zonder R/R', () => {
    expect(scoorCandles('X', rustigeStijger(10, 3000), 'Binance')!.highConviction).toBe(false);
    expect(scoorCandles('X', rustigeStijger(10, 3000), 'Binance', { profiel: 'omkeer' })!.highConviction).toBe(false);
  });
});

// Een vaste pseudo-willekeurige reeks met drift omhoog (LCG, dus elke run dezelfde candles).
const driftReeks = (seed: number, laatsteVolume: number): Candle[] => {
  let s = seed;
  const rnd = () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
  let p = 100;
  return Array.from({ length: 80 }, (_, i) => {
    const open = p;
    p = p * (1 + 0.004 + (rnd() - 0.5) * 0.03);
    return { open, close: p, high: Math.max(open, p) * 1.003, low: Math.min(open, p) * 0.997, volume: i === 79 ? laatsteVolume : 1000 };
  });
};

describe('analyzer: ruimte en versnelling', () => {
  const golf = (laatste: number): Candle[] => Array.from({ length: 60 }, (_, i) => (i === 59 ? kaars(laatste, 1000, laatste + 1, laatste - 1) : kaars(i % 2 ? 100 : 102, 1000, (i % 2 ? 100 : 102) + 1, (i % 2 ? 100 : 102) - 1)));

  it('A35: in het omkeerprofiel geeft een koers 1 tot 2 ATR onder de EMA20 5 punten en meer dan 2 ATR 10 punten', () => {
    const dichtbij = scoorCandles('X', golf(96), 'Binance', { profiel: 'omkeer' })!;
    expect(dichtbij.score).toBe(5);
    expect(dichtbij.redenen).toEqual(['koers uitgerekt onder EMA20 (1.4x ATR)']);
    const ver = scoorCandles('X', golf(93), 'Binance', { profiel: 'omkeer' })!;
    expect(ver.score).toBe(10);
    expect(ver.redenen).toEqual(['koers ver onder EMA20 (2.1x ATR)']);
    expect(scoorCandles('X', golf(101), 'Binance', { profiel: 'omkeer' })!.redenen.some(r => r.includes('onder EMA20'))).toBe(false);
  });

  it('A40: een RSI tussen 25 en 30 is diep oversold maar nog niet extreem: 25 punten in plaats van 35', () => {
    let c = 200;
    const reeks = Array.from({ length: 60 }, (_, i) => { c += i % 4 === 3 ? 1.1 : -1; return kaars(c, 1000, c + 0.3, c - 0.3); });
    const t = scoorCandles('X', reeks, 'Binance', { profiel: 'omkeer' })!;
    expect(t.rsi).toBeGreaterThan(25);
    expect(t.rsi).toBeLessThan(30);
    expect(t.redenen).toContain(`RSI diep oversold (${t.rsi.toFixed(0)})`);
    expect(t.redenen).not.toContain('uitverkoop op het extreme af (RSI onder 25)');
  });

  it('A36: een versnellend MACD-histogram in het momentumprofiel geeft 5 punten extra bovenop MACD bullish', () => {
    const versnellend = Array.from({ length: 60 }, (_, i) => { const c = 100 + i + 0.05 * i * i; return kaars(c, 1000, c + 1, c - 1); });
    const t = scoorCandles('X', versnellend, 'Binance')!;
    expect(t.score).toBe(65);
    expect(t.macdBullish).toBe(true);
  });

  it('A37: het histogram moet negatief en oplopend zijn voor de bonus van het omkeerprofiel; een positief histogram telt niet', () => {
    const stijgend = Array.from({ length: 60 }, (_, i) => { const c = 100 + i + 0.05 * i * i; return kaars(c, 1000, c + 1, c - 1); });
    const t = scoorCandles('X', stijgend, 'Binance', { profiel: 'omkeer' })!;
    expect(t.redenen).not.toContain('MACD-histogram loopt op, de daling verliest kracht');
  });
});

// Zoals driftReeks, maar met een drift en een beweeglijkheid die per seed verschillen (omhoog of omlaag).
const variatieReeks = (seed: number, laatsteVolume: number): Candle[] => {
  let s = seed;
  const rnd = () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
  const drift = (rnd() - 0.5) * 0.02;
  const beweeglijk = 0.01 + rnd() * 0.03;
  let p = 100;
  return Array.from({ length: 80 }, (_, i) => {
    const open = p;
    p = p * (1 + drift + (rnd() - 0.5) * beweeglijk * 2);
    return { open, close: p, high: Math.max(open, p) * 1.003, low: Math.min(open, p) * 0.997, volume: i === 79 ? laatsteVolume : 1000 };
  });
};

describe('analyzer: sterk koop, elk onderdeel apart', () => {
  it('A38: bij een score van 75 of meer is sterk koop uit als de EMA20 niet boven de EMA50 ligt, of als de MACD niet bullish is', () => {
    const geenTrend = scoorCandles('X', variatieReeks(4, 2000), 'Binance', { minRR: 0 })!;
    expect(geenTrend.score).toBeGreaterThanOrEqual(75);
    expect(geenTrend.ema20).toBeLessThan(geenTrend.ema50);
    expect(geenTrend.macdBullish).toBe(true);
    expect(geenTrend.highConviction).toBe(false);
    const geenMacd = scoorCandles('X', variatieReeks(436, 2000), 'Binance', { minRR: 0 })!;
    expect(geenMacd.score).toBeGreaterThanOrEqual(75);
    expect(geenMacd.ema20).toBeGreaterThan(geenMacd.ema50);
    expect(geenMacd.macdBullish).toBe(false);
    expect(geenMacd.highConviction).toBe(false);
  });

  it('A39: trend, MACD en volume alleen zijn niet genoeg voor sterk koop: de score moet ook 75 halen', () => {
    const laag = scoorCandles('X', variatieReeks(258, 1300), 'Binance', { minRR: 0 })!;
    expect(laag.score).toBeLessThan(75);
    expect(laag.ema20).toBeGreaterThan(laag.ema50);
    expect(laag.macdBullish).toBe(true);
    expect(laag.volumeRatio).toBeGreaterThanOrEqual(1.3);
    expect(laag.highConviction).toBe(false);
  });
});

describe('analyzer: sterk koop', () => {
  it('A29: sterk koop vraagt score 75 of meer, volume van minstens 1,3x, en het momentumprofiel', () => {
    // Seed 4: score precies 75. Seed 5: score 80 zonder volume, met gezonde RSI en dus ruimte op het volume.
    const precies = scoorCandles('X', driftReeks(4, 2000), 'Binance', { minRR: 0 })!;
    expect(precies.score).toBe(75);
    expect(precies.highConviction).toBe(true);
    expect(scoorCandles('X', driftReeks(5, 1300), 'Binance', { minRR: 0 })!.highConviction).toBe(true);
    const net = scoorCandles('X', driftReeks(5, 1290), 'Binance', { minRR: 0 })!;
    expect(net.score).toBeGreaterThanOrEqual(75);
    expect(net.highConviction).toBe(false);
    expect(scoorCandles('X', driftReeks(5, 1300), 'Binance', { minRR: 0, profiel: 'omkeer' })!.highConviction).toBe(false);
    // De score zakt net onder 75: zonder spike geen sterk koop.
    const zwak = scoorCandles('X', driftReeks(1, 1000), 'Binance', { minRR: 0 })!;
    expect(zwak.score).toBeLessThan(75);
    expect(zwak.highConviction).toBe(false);
  });

  it('A30: sterk koop vraagt ook dat de R/R de drempel haalt', () => {
    const t = scoorCandles('X', driftReeks(5, 2000), 'Binance')!;
    expect(t.voldoetAanRR).toBe(t.rr >= 2 - 1e-9);
    const zonderDrempel = scoorCandles('X', driftReeks(5, 2000), 'Binance', { minRR: 0 })!;
    expect(zonderDrempel.highConviction).toBe(true);
    const strenger = scoorCandles('X', driftReeks(5, 2000), 'Binance', { minRR: 99 })!;
    expect(strenger.voldoetAanRR).toBe(false);
    expect(strenger.highConviction).toBe(false);
    expect(strenger.signaal).toBe('WATCH');
  });
});

describe('analyzer: plan van Markt', () => {
  const trade = (extra: Partial<Trade> = {}): Trade => ({
    symbool: 'X', bron: 'Binance', prijs: 100, entry: 100, entryLaag: 99, entryHoog: 101, stopLoss: 95, takeProfit: 110, rr: 2,
    atr: 2, rsi: 50, ema20: 100, ema50: 100, macdBullish: false, volumeRatio: 1, score: 50, redenen: [],
    signaal: 'WATCH', highConviction: false, voldoetAanRR: false, profiel: 'momentum', sparkline: [1, 2, 3, 4], ...extra,
  } as Trade);

  it('A19: het plan van Markt zet de stop 3 ATR en het doel 9 ATR rond de koers van nu, met een instapbereik van 0,2 ATR', () => {
    const t = metPlan(trade(), 110);
    expect(t.prijs).toBe(110);
    expect(t.entry).toBe(110);
    expect(t.stopLoss).toBeCloseTo(104, 9);
    expect(t.takeProfit).toBeCloseTo(128, 9);
    expect(t.rr).toBe(3);
    expect(t.voldoetAanRR).toBe(true);
    expect(t.entryLaag).toBeCloseTo(109.6, 9);
    expect(t.entryHoog).toBeCloseTo(110.4, 9);
    expect(t.sparkline).toEqual([2, 3, 4, 110]);
  });

  it('A20: zonder bruikbare koers van nu blijft de koers van de analyse staan, en zonder bruikbaar plan blijft de trade zoals hij was', () => {
    for (const nu of [null, 0, -5]) {
      const t = metPlan(trade(), nu);
      expect(t.prijs).toBe(100);
      expect(t.entry).toBe(100);
      expect(t.stopLoss).toBeCloseTo(94, 9);
      expect(t.sparkline).toEqual([1, 2, 3, 4]);
    }
    const zelfde = metPlan(trade(), 100);
    expect(zelfde.sparkline).toEqual([1, 2, 3, 4]);
    expect(metPlan(trade({ sparkline: undefined }), 110).sparkline).toBeUndefined();
    const onbruikbaar = trade({ atr: 40 });
    expect(metPlan(onbruikbaar, 100)).toBe(onbruikbaar);
  });

  it('A21: de lopende dag is de laatste candle zolang er minder dan 24 uur voorbij is; een candle zonder tijd telt als afgesloten', () => {
    const dag = 86_400_000;
    const a = { ...kaars(10), tijd: 1_000_000 };
    const b = { ...kaars(11), tijd: 1_000_000 + dag };
    expect(splitsLopendeDag([a, b], b.tijd + dag - 1)).toEqual({ gesloten: [a], prijsNu: 11 });
    expect(splitsLopendeDag([a, b], b.tijd + dag)).toEqual({ gesloten: [a, b], prijsNu: 11 });
    expect(splitsLopendeDag([kaars(10), kaars(12)], 5)).toEqual({ gesloten: [kaars(10), kaars(12)], prijsNu: 12 });
    expect(splitsLopendeDag([], 5)).toEqual({ gesloten: [], prijsNu: null });
  });
});
