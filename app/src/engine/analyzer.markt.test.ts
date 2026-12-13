// Gedrag van analyseerMarkt, zie docs/testregels.md (A22 t/m A26 en A31 t/m A34). De marktdata is nagebootst.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Candle, Trade } from './types';
import { analyseerMarkt, analyseerCoin, KLIMAAT_UNIVERSUM, STANDAARD_UNIVERSUM } from './analyzer';

const reeksen = vi.hoisted(() => new Map<string, { candles: Candle[]; bron: string } | 'fout' | null>());

vi.mock('./marketData', async importOriginal => ({
  ...(await importOriginal<typeof import('./marketData')>()),
  haalData: async (symbool: string) => {
    const r = reeksen.get(symbool);
    if (r === 'fout') throw new Error('netwerk');
    return r ?? null;
  },
}));

const kaars = (close: number, volume = 1000, high = close, low = close): Candle => ({ open: close, high, low, close, volume });
const vlak = (volume = 1000): Candle[] => Array.from({ length: 60 }, () => kaars(100, volume));
const daling = (): Candle[] => Array.from({ length: 60 }, (_, i) => kaars(200 - i));
const stijger = (): Candle[] => [
  ...Array.from({ length: 50 }, (_, i) => kaars(100 + i, 1000, 100.05 + i, 99.95 + i)),
  ...Array.from({ length: 10 }, (_, i) => { const c = 149 + i * 0.02; return kaars(c, i === 9 ? 3000 : 1000, c + 0.05, c - 0.05); }),
];

beforeEach(() => reeksen.clear());

describe('analyseerMarkt', () => {
  it('A22: de uitkomst rangschikt op score en daarna op R/R, laat coins zonder data weg en telt alleen coins met data als bekeken', async () => {
    reeksen.set('AAA', { candles: stijger(), bron: 'Binance' });
    reeksen.set('BBB', { candles: vlak(), bron: 'Binance' });
    reeksen.set('CCC', { candles: daling(), bron: 'Binance' });
    reeksen.set('DDD', null);
    reeksen.set('EEE', 'fout');
    // Zelfde score als BBB (alleen een gezonde RSI), maar van CoinGecko: houdt de oude niveaus met R/R 6 in plaats van 3.
    reeksen.set('FFF', { candles: vlak(), bron: 'CoinGecko' });
    reeksen.set('GGG', { candles: vlak().slice(0, 10), bron: 'Binance' });
    const uit = await analyseerMarkt({ universum: ['AAA', 'BBB', 'CCC', 'DDD', 'EEE', 'FFF', 'GGG', 'HHH'] });
    expect(uit.alle.map(t => t.symbool)).toEqual(['AAA', 'FFF', 'BBB', 'CCC']);
    expect(uit.bekeken).toBe(5);
    expect(uit.alle[0].score).toBeGreaterThan(uit.alle[1].score);
    expect(uit.alle[1].rr).toBeCloseTo(6, 9);
    expect(uit.alle[2].rr).toBeCloseTo(3, 9);
    expect(uit.trades).toHaveLength(4);
    expect(uit.klimaat).toBeNull();
  });

  it('A23: topN kapt de lijst af zonder de volledige lijst te verkleinen, en het standaardaantal is 20', async () => {
    const universum = Array.from({ length: 25 }, (_, i) => `C${i}`);
    for (const s of universum) reeksen.set(s, { candles: vlak(), bron: 'Binance' });
    const kort = await analyseerMarkt({ universum, topN: 2 });
    expect(kort.trades).toHaveLength(2);
    expect(kort.alle).toHaveLength(25);
    const standaard = await analyseerMarkt({ universum });
    expect(standaard.trades).toHaveLength(20);
    expect(standaard.alle).toHaveLength(25);
  });

  it('A24: de voortgang telt elke coin precies een keer, ook bij een fout, en de voorlopige top komt na elk blok van 6', async () => {
    const universum = Array.from({ length: 8 }, (_, i) => `C${i}`);
    for (const s of universum) reeksen.set(s, { candles: vlak(), bron: 'Binance' });
    reeksen.set('C1', 'fout');
    const voortgang: [number, number, string][] = [];
    const voorlopig: number[] = [];
    await analyseerMarkt({
      universum,
      onProgress: (k, totaal, sym) => voortgang.push([k, totaal, sym]),
      onVoorlopig: (top, bekeken) => voorlopig.push(bekeken * 100 + top.length),
    });
    expect(voortgang.map(v => v[0]).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(new Set(voortgang.map(v => v[1]))).toEqual(new Set([8]));
    expect(voortgang.map(v => v[2]).sort()).toEqual([...universum].sort());
    // Blok 1: 5 coins met data (C1 faalde), blok 2: 7.
    expect(voorlopig).toEqual([505, 707]);
  });

  it('A25: een fout in de voorlopige weergave laat de scan niet mislukken', async () => {
    reeksen.set('AAA', { candles: vlak(), bron: 'Binance' });
    const uit = await analyseerMarkt({ universum: ['AAA'], onVoorlopig: () => { throw new Error('weergave stuk'); } });
    expect(uit.bekeken).toBe(1);
    // Zonder onProgress mag een fout of een ontbrekende callback ook geen probleem zijn.
    reeksen.set('BBB', 'fout');
    await expect(analyseerMarkt({ universum: ['BBB'] })).resolves.toMatchObject({ bekeken: 0 });
  });

  it('A26: een Binance-coin krijgt het plan van Markt op de koers van de laatste afgesloten dag, een CoinGecko-coin houdt de eigen niveaus', async () => {
    // De lopende dag (tijd van nu) wordt weggegooid voor de score, maar levert de koers van nu.
    const reeks = vlak().map((c, i) => ({ ...c, tijd: Date.now() - (60 - i) * 86_400_000 + 3_600_000 }));
    reeks[59] = { ...reeks[59], close: 110, high: 110, low: 100, tijd: Date.now() - 3_600_000 };
    reeksen.set('AAA', { candles: reeks, bron: 'Binance' });
    reeksen.set('BBB', { candles: vlak(), bron: 'CoinGecko' });
    const uit = await analyseerMarkt({ universum: ['AAA', 'BBB'] });
    const a = uit.alle.find(t => t.symbool === 'AAA')!;
    const b = uit.alle.find(t => t.symbool === 'BBB')!;
    expect(a.prijs).toBe(110);
    expect(a.rr).toBe(3);
    expect(a.stopLoss).toBeCloseTo(110 - 3 * a.atr, 9);
    expect(b.stopLoss).toBeCloseTo(98.5, 9);
    expect(b.rr).toBeCloseTo(6, 9);
  });
});

// Eerst dalen, dan stijgen: 20 dagen terug stond de koers onder zijn EMA50, nu erboven. Dat is een stijgende marktbreedte.
const herstel = (): Candle[] => Array.from({ length: 80 }, (_, i) => { const c = i < 55 ? 200 - i * 2 : 90 + (i - 55) * 4; return kaars(c, 1000, c + 0.5, c - 0.5); });
// Alleen dalen: staat onder de EMA50, nu en 20 dagen terug.
const dalerig = (): Candle[] => Array.from({ length: 80 }, (_, i) => { const c = 300 - i * 2; return kaars(c, 1000, c + 0.5, c - 0.5); });
const zetKlimaat = (coins: string[], maak: () => Candle[]) => { for (const c of coins) reeksen.set(c, { candles: maak(), bron: 'Binance' }); };

describe('analyseerMarkt: klimaat', () => {
  it('A31: het klimaat telt alleen de coins van het klimaatuniversum en BTC, en een gunstig klimaat opent de poort voor een ruw koopsignaal', async () => {
    const klimaatCoins = KLIMAAT_UNIVERSUM.slice(0, 24);
    zetKlimaat(klimaatCoins, herstel);
    // Coins buiten het klimaatuniversum die steeds dalen: als ze meetelden zakte de breedte.
    const buiten = Array.from({ length: 30 }, (_, i) => `ZZ${i}`);
    zetKlimaat(buiten, dalerig);
    reeksen.set('AAA', { candles: [
      ...Array.from({ length: 70 }, (_, i) => kaars(100 + i, 1000, 100.05 + i, 99.95 + i)),
      ...Array.from({ length: 10 }, (_, i) => { const c = 100 + 69 + i * 0.02; return kaars(c, i === 9 ? 3000 : 1000, c + 0.05, c - 0.05); }),
    ], bron: 'Binance' });
    const uit = await analyseerMarkt({ universum: [...klimaatCoins, ...buiten, 'AAA'] });
    expect(uit.klimaat).not.toBeNull();
    expect(uit.klimaat!.klimaat).toBe('gunstig');
    expect(uit.klimaat!.breedte).toBe(1);
    expect(uit.alle.find(t => t.symbool === 'AAA')!.ruwSignaal).toBe('KOOP');
    expect(uit.alle.find(t => t.symbool === 'ZZ0')!.ruwSignaal).toBe('WATCH');
  });

  it('A32: zonder BTC of met te weinig coins is er geen klimaat en dus geen ruw koopsignaal; de voorlopige top houdt de poort dicht tot het klimaat bekend is', async () => {
    const ander = KLIMAAT_UNIVERSUM.filter(s => s !== 'BTC').slice(0, 24);
    zetKlimaat(ander, herstel);
    const zonderBtc = await analyseerMarkt({ universum: ander });
    expect(zonderBtc.klimaat).toBeNull();
    expect(zonderBtc.alle.every(t => t.ruwSignaal === 'WATCH')).toBe(true);

    // BTC komt pas in het laatste blok binnen: de voorlopige top toont dan geen ruw signaal, de einduitkomst wel.
    zetKlimaat(['BTC'], herstel);
    reeksen.set('AAA', { candles: [
      ...Array.from({ length: 70 }, (_, i) => kaars(100 + i, 1000, 100.05 + i, 99.95 + i)),
      ...Array.from({ length: 10 }, (_, i) => { const c = 100 + 69 + i * 0.02; return kaars(c, i === 9 ? 3000 : 1000, c + 0.05, c - 0.05); }),
    ], bron: 'Binance' });
    const voorlopig: Trade[][] = [];
    const uit = await analyseerMarkt({ universum: ['AAA', ...ander, 'BTC'], topN: 30, onVoorlopig: top => voorlopig.push(top) });
    expect(uit.klimaat?.klimaat).toBe('gunstig');
    expect(voorlopig).toHaveLength(5);
    // De voorlopige top is gesorteerd op score en houdt zich aan topN.
    const scores = voorlopig[1].map(t => t.score);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
    const kort: Trade[][] = [];
    await analyseerMarkt({ universum: ['AAA', ...ander], topN: 2, onVoorlopig: top => kort.push(top) });
    expect(kort.every(top => top.length === 2)).toBe(true);
    for (const top of voorlopig.slice(0, 4)) expect(top.find(t => t.symbool === 'AAA')!.ruwSignaal).toBe('WATCH');
    expect(voorlopig[4].find(t => t.symbool === 'AAA')!.ruwSignaal).toBe('KOOP');
    expect(uit.alle.find(t => t.symbool === 'AAA')!.ruwSignaal).toBe('KOOP');
    expect(uit.alle).toHaveLength(26);
  });

  it('A33: zonder opties scant analyseerMarkt het standaarduniversum, een coin zonder data valt weg en elke blok van 6 telt precies een keer', async () => {
    const aangevraagd: string[] = [];
    reeksen.set('BTC', { candles: vlak(), bron: 'Binance' });
    reeksen.set('ETH', 'fout');
    const uit = await analyseerMarkt();
    expect(uit).toMatchObject({ bekeken: 1, klimaat: null });
    expect(uit.alle.map(t => t.symbool)).toEqual(['BTC']);
    expect(STANDAARD_UNIVERSUM.length).toBeGreaterThan(100);
    void aangevraagd;
    // Precies 6 coins is een enkel blok: een tweede ronde zou de voorlopige top dubbel melden.
    const zes = ['C0', 'C1', 'C2', 'C3', 'C4', 'C5'];
    for (const s of zes) reeksen.set(s, { candles: vlak(), bron: 'Binance' });
    let aantal = 0;
    await analyseerMarkt({ universum: zes, onVoorlopig: () => { aantal++; } });
    expect(aantal).toBe(1);
  });

  it('A34: een coin met een krappe stop (R/R 1 volgens de oude niveaus) blijft in de lijst en telt als voldoend, want de R/R-drempel van scoorCandles geldt niet voor Markt', async () => {
    // Swing low ver weg: stop 3 ATR, doel 3 ATR, dus R/R 1. Zonder minRR 0 zou voldoetAanRR onwaar zijn.
    const ver = Array.from({ length: 60 }, (_, i) => kaars(100, 1000, 100, i === 59 ? 60 : 100));
    reeksen.set('AAA', { candles: ver, bron: 'CoinGecko' });
    reeksen.set('BBB', { candles: ver, bron: 'Binance' });
    // Zo wild dat 3 ATR de hele koers beslaat: er komt geen plan van Markt, de coin houdt de oude niveaus (R/R 1,3).
    const wild = Array.from({ length: 60 }, (_, i) => (i === 59 ? kaars(100, 1000, 120, 5) : kaars(100, 1000, 120, 80)));
    reeksen.set('CCC', { candles: wild, bron: 'Binance' });
    const uit = await analyseerMarkt({ universum: ['AAA', 'BBB', 'CCC'] });
    expect(uit.alle.find(t => t.symbool === 'AAA')!.voldoetAanRR).toBe(true);
    expect(uit.alle.find(t => t.symbool === 'BBB')!.voldoetAanRR).toBe(true);
    const c = uit.alle.find(t => t.symbool === 'CCC')!;
    expect(c.rr).toBeLessThan(2);
    expect(c.voldoetAanRR).toBe(true);
  });
});

describe('analyseerCoin', () => {
  it('A42: een enkele coin geeft zijn analyse met de bron die de data leverde, en zonder data niets', async () => {
    reeksen.set('AAA', { candles: vlak(), bron: 'CoinGecko' });
    const t = await analyseerCoin('AAA');
    expect(t).toMatchObject({ symbool: 'AAA', bron: 'CoinGecko', prijs: 100 });
    expect(await analyseerCoin('ONBEKEND')).toBeNull();
  });
});
