// De volgorde van analyseerMarkt als de kooplabels bewezen zijn, zie docs/testregels.md (A41).
import { describe, it, expect, vi } from 'vitest';
import type { Candle } from './types';
import { analyseerMarkt, KLIMAAT_UNIVERSUM } from './analyzer';

const reeksen = vi.hoisted(() => new Map<string, { candles: Candle[]; bron: string }>());

vi.mock('./marketData', async importOriginal => ({
  ...(await importOriginal<typeof import('./marketData')>()),
  haalData: async (symbool: string) => reeksen.get(symbool) ?? null,
}));
vi.mock('./drempels', async importOriginal => ({
  ...(await importOriginal<typeof import('./drempels')>()),
  LABEL_KOOP_BEWEZEN: true,
  LABEL_STERK_BEWEZEN: true,
}));

const kaars = (close: number, volume = 1000, high = close, low = close): Candle => ({ open: close, high, low, close, volume });
const herstel = (): Candle[] => Array.from({ length: 80 }, (_, i) => { const c = i < 55 ? 200 - i * 2 : 90 + (i - 55) * 4; return kaars(c, 1000, c + 0.5, c - 0.5); });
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

describe('analyseerMarkt: sortering met bewezen labels', () => {
  it('A41: sterk koop staat voor al het andere, daarna gaat de volgorde op score', async () => {
    const klimaat = KLIMAAT_UNIVERSUM.slice(0, 24);
    for (const c of klimaat) reeksen.set(c, { candles: herstel(), bron: 'Binance' });
    // MID: score 55 met KOOP. TOP: sterk koop, met net genoeg volume (1,35x) voor high conviction. GECKO: dezelfde reeks als TOP met meer volume (2x) maar van CoinGecko, dus nooit een label en een hogere score.
    reeksen.set('MID', { candles: [
      ...Array.from({ length: 70 }, (_, i) => kaars(100 + i, 1000, 100.05 + i, 99.95 + i)),
      ...Array.from({ length: 10 }, (_, i) => { const c = 100 + 69 + i * 0.02; return kaars(c, i === 9 ? 3000 : 1000, c + 0.05, c - 0.05); }),
    ], bron: 'Binance' });
    reeksen.set('TOP', { candles: driftReeks(5, 1350), bron: 'Binance' });
    reeksen.set('GECKO', { candles: driftReeks(5, 2000), bron: 'CoinGecko' });
    const uit = await analyseerMarkt({ universum: [...klimaat, 'MID', 'TOP', 'GECKO'], topN: 30 });
    expect(uit.klimaat?.klimaat).toBe('gunstig');
    const top = uit.alle.find(t => t.symbool === 'TOP')!;
    const mid = uit.alle.find(t => t.symbool === 'MID')!;
    const gecko = uit.alle.find(t => t.symbool === 'GECKO')!;
    expect(top).toMatchObject({ signaal: 'KOOP', highConviction: true });
    expect(mid).toMatchObject({ signaal: 'KOOP', highConviction: false });
    expect(gecko.signaal).toBe('WATCH');
    const volgorde = uit.alle.map(t => t.symbool);
    // GECKO scoort hoger dan TOP (meer volume, zelfde reeks): alleen high conviction zet TOP ervoor.
    expect(gecko.score).toBeGreaterThan(top.score);
    expect(volgorde[0]).toBe('TOP');
    expect(volgorde.indexOf('TOP')).toBeLessThan(volgorde.indexOf('GECKO'));
    expect(gecko.score).toBeGreaterThan(mid.score);
    expect(volgorde.indexOf('GECKO')).toBeLessThan(volgorde.indexOf('MID'));
  });
});
