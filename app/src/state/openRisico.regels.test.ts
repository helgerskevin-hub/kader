// Regels van openRisico.ts, zie docs/testregels.md (OR1 t/m OR6).
import { describe, it, expect } from 'vitest';
import { berekenOpenRisico, alsPctVan, fmtPctKort, inOmgeving } from './openRisico';
import type { PortfolioTrade } from './portfolioTypes';

const trade = (t: Partial<PortfolioTrade>): PortfolioTrade =>
  ({ id: 't', symbool: 'BTC', naam: 'Bitcoin', rr: 3, datum: '1 jan 2026', entryPrijs: 100, stopLoss: 90, takeProfit: 130, status: 'open', bron: 'etoro', ...t }) as PortfolioTrade;

describe('openRisico', () => {
  it('OR1: het open risico is het verlies bij de stop, (instap min stop) maal het aantal, opgeteld over alle open posities', () => {
    const uit = berekenOpenRisico([
      trade({ symbool: 'BTC', entryPrijs: 100, stopLoss: 90, aantalCoins: 2 }),
      trade({ symbool: 'ETH', entryPrijs: 50, stopLoss: 40, aantalCoins: 3 }),
    ], 'real');
    expect(uit).toEqual({ risicoUsd: 20 + 30, metRisico: 2, zonderRisico: [], zonderStop: [] });
  });

  it('OR2: zonder aantal coins rekent het risico met het bedrag gedeeld door de instap, en een positie zonder bruikbaar aantal telt nergens mee', () => {
    const uit = berekenOpenRisico([
      trade({ symbool: 'A', entryPrijs: 100, stopLoss: 90, bedragUsd: 500 }),
      trade({ symbool: 'B', entryPrijs: 100, stopLoss: 90, aantalCoins: 0, bedragUsd: 200 }),
      trade({ symbool: 'C', entryPrijs: 100, stopLoss: 90 }),
      trade({ symbool: 'D', entryPrijs: 100, stopLoss: 90, bedragUsd: 0 }),
      trade({ symbool: 'E', entryPrijs: 0, stopLoss: 0, bedragUsd: 100 }),
      trade({ symbool: 'F', entryPrijs: 100, stopLoss: 0 }),
    ], 'real');
    // A: 5 coins x 10. B: aantal 0, dus 2 coins x 10. De rest heeft geen aantal en valt weg, ook F zonder stop.
    expect(uit.risicoUsd).toBe(50 + 20);
    expect(uit.metRisico).toBe(2);
    expect(uit.zonderStop).toEqual([]);
    expect(uit.zonderRisico).toEqual([]);
  });

  it('OR3: een positie zonder stop staat apart, en een stop op of boven de instap kost geen inleg meer', () => {
    const uit = berekenOpenRisico([
      trade({ symbool: 'GEEN', stopLoss: 0, aantalCoins: 1 }),
      trade({ symbool: 'OP', entryPrijs: 100, stopLoss: 100, aantalCoins: 1 }),
      trade({ symbool: 'BOVEN', entryPrijs: 100, stopLoss: 110, aantalCoins: 1 }),
      trade({ symbool: 'ECHT', entryPrijs: 100, stopLoss: 95, aantalCoins: 1 }),
    ], 'real');
    expect(uit.zonderStop).toEqual(['GEEN']);
    expect(uit.zonderRisico).toEqual(['OP', 'BOVEN']);
    expect(uit.risicoUsd).toBe(5);
    expect(uit.metRisico).toBe(1);
  });

  it('OR4: gesloten trades tellen niet mee, en in Demo tellen alleen eToro-trades', () => {
    const trades = [
      trade({ symbool: 'OPEN', aantalCoins: 1 }),
      trade({ symbool: 'ZIT', aantalCoins: 1, status: 'verloren' }),
      trade({ symbool: 'HAND', aantalCoins: 1, bron: 'handmatig' }),
    ];
    expect(berekenOpenRisico(trades, 'real').metRisico).toBe(2);
    expect(berekenOpenRisico(trades, 'demo').metRisico).toBe(1);
    expect(inOmgeving(trades[2], 'real')).toBe(true);
    expect(inOmgeving(trades[2], 'demo')).toBe(false);
    expect(inOmgeving(trades[0], 'demo')).toBe(true);
  });

  it('OR5: het open risico als percentage van het kapitaal bestaat alleen met een kapitaal boven nul', () => {
    expect(alsPctVan(50, 1000)).toBe(5);
    expect(alsPctVan(50, 0)).toBeNull();
    expect(alsPctVan(50, -100)).toBeNull();
    expect(alsPctVan(50, null)).toBeNull();
    expect(alsPctVan(0, 1000)).toBe(0);
  });

  it('OR6: een percentage wordt op een decimaal getoond met een procentteken', () => {
    expect(fmtPctKort(2.5)).toBe('2.5%');
    expect(fmtPctKort(0)).toBe('0.0%');
    expect(fmtPctKort(12.34)).toBe('12.3%');
  });
});
