// Regels van portfolioTypes.ts, zie docs/testregels.md (PT1 t/m PT3).
import { describe, it, expect } from 'vitest';
import { bronVan, nieuweId, risicoStop } from './portfolioTypes';
import type { PortfolioTrade } from './portfolioTypes';

const trade = (t: Partial<PortfolioTrade>): PortfolioTrade =>
  ({ id: 't', symbool: 'BTC', naam: 'Bitcoin', rr: 3, datum: '1 jan 2026', entryPrijs: 100, stopLoss: 90, takeProfit: 130, status: 'open', ...t }) as PortfolioTrade;

describe('portfolioTypes', () => {
  it('PT1: een nieuw id is een niet-lege tekst van cijfers en kleine letters en verschilt van elk eerder id', () => {
    const ids = Array.from({ length: 200 }, () => nieuweId());
    expect(ids.every(id => /^[0-9a-z]{9,}$/.test(id))).toBe(true);
    expect(new Set(ids).size).toBe(200);
  });

  it('PT2: een trade is alleen eToro als dat er expliciet staat, en zonder bron of met iets anders handmatig', () => {
    expect(bronVan(trade({ bron: 'etoro' }))).toBe('etoro');
    expect(bronVan(trade({ bron: 'handmatig' }))).toBe('handmatig');
    expect(bronVan(trade({}))).toBe('handmatig');
  });

  it('PT3: het risico staat op de oorspronkelijke stop, anders op de huidige, en alleen zolang die onder de instap ligt', () => {
    expect(risicoStop(trade({ initieleStop: 80, stopLoss: 95 }))).toBe(80);
    expect(risicoStop(trade({ stopLoss: 95 }))).toBe(95);
    // Op of voorbij break-even is er geen risico meer om R in uit te drukken.
    expect(risicoStop(trade({ stopLoss: 100 }))).toBeNull();
    expect(risicoStop(trade({ stopLoss: 105 }))).toBeNull();
    expect(risicoStop(trade({ initieleStop: 100, stopLoss: 90 }))).toBeNull();
    // Geen stop, of een onbruikbare, geeft ook geen risico.
    expect(risicoStop(trade({ stopLoss: 0 }))).toBeNull();
    expect(risicoStop(trade({ stopLoss: -5 }))).toBeNull();
    expect(risicoStop(trade({ stopLoss: NaN }))).toBeNull();
  });
});
