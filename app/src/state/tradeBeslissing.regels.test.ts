// Regels van tradeBeslissing.ts (de beslislogica achter de trade-meldingen), zie docs/testregels.md (TB).
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import type { PortfolioTrade } from './portfolioTypes';
import type { Trade } from '../engine/types';
import { rekenTrailingStop } from './afbouw';
import { tradeTeBeoordelen, stopMelding, koopMeldingen, afbouwMeldingen } from './tradeBeslissing';

function trade(over: Partial<PortfolioTrade> = {}): PortfolioTrade {
  return {
    id: 't1', symbool: 'BTC', naam: 'Bitcoin', entryPrijs: 100, stopLoss: 90, takeProfit: 130,
    rr: 3, datum: '1 dec 2026', status: 'open', ...over,
  };
}

function marktTrade(over: Partial<Trade> = {}): Trade {
  return {
    symbool: 'ETH', bron: 'Binance', prijs: 50, entry: 50, entryLaag: 49, entryHoog: 51, stopLoss: 45,
    takeProfit: 65, rr: 3, atr: 2, rsi: 55, ema20: 48, ema50: 47, macdBullish: true, volumeRatio: 1.5,
    score: 80, redenen: [], signaal: 'KOOP', highConviction: true, voldoetAanRR: true, profiel: 'momentum',
    ...over,
  } as Trade;
}

const ONBRUIKBAAR = [NaN, Infinity, -Infinity, 0, -1];
// Het optrekken staat in productie uit (STOP_OPTREKKEN_BEWEZEN); de regels gelden voor het voorstel
// zelf, dus de tests geven de echte berekening mee.
const voorsteller = rekenTrailingStop;

describe('tradeBeslissing', () => {
  it('TB8: alleen een trade met entry, stop en doel als eindige getallen boven nul, en stop < entry < doel, wordt beoordeeld', () => {
    expect(tradeTeBeoordelen(trade())).toBe(true);
    for (const slecht of ONBRUIKBAAR) {
      expect(tradeTeBeoordelen(trade({ stopLoss: slecht }))).toBe(false);
      expect(tradeTeBeoordelen(trade({ entryPrijs: slecht }))).toBe(false);
      expect(tradeTeBeoordelen(trade({ takeProfit: slecht }))).toBe(false);
    }
    const getal = fc.oneof(fc.double(), fc.constantFrom(NaN, Infinity, -Infinity, 0));
    fc.assert(fc.property(getal, getal, getal, (entryPrijs, stopLoss, takeProfit) => {
      const t = trade({ entryPrijs, stopLoss, takeProfit });
      const geldig = [entryPrijs, stopLoss, takeProfit].every(w => Number.isFinite(w) && w > 0)
        && stopLoss < entryPrijs && entryPrijs < takeProfit;
      expect(tradeTeBeoordelen(t)).toBe(geldig);
    }));
  });

  it('TB9: een trade die de vormcontrole niet haalt, of een koers die geen getal boven nul is, geeft nooit een stopmelding', () => {
    const markt = { koers: 150, atr: 2, histogram: [2, 1] };
    expect(stopMelding(trade(), markt, voorsteller)).toHaveLength(1);
    for (const slecht of ONBRUIKBAAR) {
      expect(stopMelding(trade({ stopLoss: slecht }), markt, voorsteller)).toEqual([]);
      expect(stopMelding(trade({ takeProfit: slecht }), markt, voorsteller)).toEqual([]);
      expect(stopMelding(trade({ entryPrijs: slecht }), markt, voorsteller)).toEqual([]);
      // Ook een voorsteller die toch een niveau noemt, krijgt geen kans.
      expect(stopMelding(trade(), { ...markt, koers: slecht }, () => 120)).toEqual([]);
    }
  });

  it('TB13: een koopsignaal met een entry, stop of doel dat geen eindig getal boven nul is, of in de verkeerde volgorde staat, wordt nooit gemeld', () => {
    expect(koopMeldingen([marktTrade()], [])).toHaveLength(1);
    for (const slecht of ONBRUIKBAAR) {
      expect(koopMeldingen([marktTrade({ entry: slecht })], [])).toEqual([]);
      expect(koopMeldingen([marktTrade({ stopLoss: slecht })], [])).toEqual([]);
      expect(koopMeldingen([marktTrade({ takeProfit: slecht })], [])).toEqual([]);
    }
    expect(koopMeldingen([marktTrade({ stopLoss: 50 })], [])).toEqual([]);
    expect(koopMeldingen([marktTrade({ takeProfit: 50 })], [])).toEqual([]);
  });

  it('TB14: een open trade met een entry, stop of doel dat geen eindig getal is, krijgt nooit een afbouwmelding', () => {
    // In winst, onder de EMA50, in een ongunstig klimaat: met geldige niveaus is dat "winst beschermen".
    const markt = [marktTrade({ symbool: 'BTC', prijs: 110, ema50: 120 })];
    expect(afbouwMeldingen([trade()], markt, 'ongunstig', new Set()).meldingen).toHaveLength(1);
    for (const slecht of [NaN, Infinity]) {
      expect(afbouwMeldingen([trade({ stopLoss: slecht })], markt, 'ongunstig', new Set()).meldingen).toEqual([]);
      expect(afbouwMeldingen([trade({ takeProfit: slecht })], markt, 'ongunstig', new Set()).meldingen).toEqual([]);
    }
  });
});
