// Regels van statistieken.ts, zie docs/testregels.md (ST1 t/m ST8).
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { behaaldeRR, resultaatVan, berekenStatistieken, berekenPortfolioWaarde } from './statistieken';
import type { PortfolioTrade } from './portfolioTypes';

const basis = { id: 't', symbool: 'BTC', naam: 'Bitcoin', rr: 3, datum: '1 jan 2026' } as const;
const positief = fc.double({ min: 1, max: 1e5, noNaN: true });

const trade = (t: Partial<PortfolioTrade>): PortfolioTrade =>
  ({ ...basis, entryPrijs: 100, stopLoss: 90, takeProfit: 130, status: 'open', ...t }) as PortfolioTrade;

const gesloten = fc.record({
  entry: positief,
  stopDeel: fc.double({ min: 0.5, max: 0.99, noNaN: true }),
  doelDeel: fc.double({ min: 1.01, max: 3, noNaN: true }),
  gewonnen: fc.boolean(),
}).map(({ entry, stopDeel, doelDeel, gewonnen }) =>
  trade({ entryPrijs: entry, stopLoss: entry * stopDeel, takeProfit: entry * doelDeel, status: gewonnen ? 'gewonnen' : 'verloren' }));

describe('statistieken', () => {
  it('ST1: zonder gesloten trades is er geen trefferpercentage, geen R en geen resultaat (geen verzonnen nul)', () => {
    const s = berekenStatistieken([trade({ status: 'open' })]);
    expect(s).toEqual({ afgesloten: 0, trefferpercentage: null, gemBehaaldeRR: null, totaalResultaatUsd: null });
  });

  it('ST2: het trefferpercentage ligt altijd tussen 0 en 100 en afgesloten telt alleen gesloten trades', () => {
    fc.assert(fc.property(fc.array(gesloten, { minLength: 1, maxLength: 20 }), fc.nat(5), (trades, openAantal) => {
      const metOpen = [...trades, ...Array.from({ length: openAantal }, () => trade({ status: 'open' }))];
      const s = berekenStatistieken(metOpen);
      expect(s.afgesloten).toBe(trades.length);
      expect(s.trefferpercentage!).toBeGreaterThanOrEqual(0);
      expect(s.trefferpercentage!).toBeLessThanOrEqual(100);
    }));
  });

  it('ST3: een trade die op het doel sluit is een winst in R, een trade die op de stop sluit is precies -1R', () => {
    fc.assert(fc.property(positief, fc.double({ min: 0.5, max: 0.99, noNaN: true }), fc.double({ min: 1.01, max: 3, noNaN: true }), (entry, s, d) => {
      const winst = behaaldeRR(trade({ entryPrijs: entry, stopLoss: entry * s, takeProfit: entry * d, status: 'gewonnen' }))!;
      const verlies = behaaldeRR(trade({ entryPrijs: entry, stopLoss: entry * s, takeProfit: entry * d, status: 'verloren' }))!;
      expect(winst).toBeGreaterThan(0);
      expect(verlies).toBeCloseTo(-1, 9);
    }));
  });

  it('ST4: zonder stop, of met een stop op of boven de entry, bestaat er geen R', () => {
    fc.assert(fc.property(positief, fc.double({ min: 1, max: 3, noNaN: true }), (entry, f) => {
      expect(behaaldeRR(trade({ entryPrijs: entry, stopLoss: 0, status: 'gewonnen', exitPrijs: entry * 2 }))).toBeNull();
      expect(behaaldeRR(trade({ entryPrijs: entry, stopLoss: entry * f, status: 'gewonnen', exitPrijs: entry * 2 }))).toBeNull();
    }));
  });

  it('ST5: de R rekent met de oorspronkelijke stop, niet met een naar break-even geschoven stop', () => {
    const t = trade({ entryPrijs: 100, stopLoss: 100, initieleStop: 90, status: 'gewonnen', exitPrijs: 130 });
    expect(behaaldeRR(t)).toBeCloseTo(3, 9);
  });

  it('ST6: het werkelijke resultaat van eToro (inclusief kosten) gaat altijd voor op het bruto koersverschil', () => {
    fc.assert(fc.property(fc.double({ min: -1e5, max: 1e5, noNaN: true }), positief, (netto, aantal) => {
      expect(resultaatVan(trade({ resultaatUsd: netto, aantalCoins: aantal, status: 'gewonnen' }))).toBe(netto);
    }));
    expect(resultaatVan(trade({ status: 'gewonnen' }))).toBeNull();
  });

  it('ST7: het totaalresultaat is de som van de afzonderlijke resultaten', () => {
    fc.assert(fc.property(fc.array(fc.double({ min: -1e4, max: 1e4, noNaN: true }), { minLength: 1, maxLength: 15 }), (bedragen) => {
      const trades = bedragen.map(b => trade({ status: b >= 0 ? 'gewonnen' : 'verloren', resultaatUsd: b }));
      const som = bedragen.reduce((a, b) => a + b, 0);
      expect(berekenStatistieken(trades).totaalResultaatUsd!).toBeCloseTo(som, 6);
    }));
  });

  it('ST8: de portfoliowaarde zakt nooit onder nul, en demo-geld wordt nooit bij echt geld opgeteld', () => {
    fc.assert(fc.property(positief, positief, fc.double({ min: 0, max: 0.9, noNaN: true }), (entry, aantal, koersDeel) => {
      const t = trade({ entryPrijs: entry, aantalCoins: aantal, status: 'open', bron: 'etoro', etoroOmgeving: 'real' } as Partial<PortfolioTrade>);
      const w = berekenPortfolioWaarde([t], { BTC: entry * koersDeel });
      expect(w.huidigeWaardeUsd).toBeGreaterThanOrEqual(0);
    }));
    const echt = trade({ id: 'e', status: 'open', bron: 'etoro', etoroOmgeving: 'real', aantalCoins: 1 } as Partial<PortfolioTrade>);
    const demo = trade({ id: 'd', status: 'open', bron: 'etoro', etoroOmgeving: 'demo', aantalCoins: 1 } as Partial<PortfolioTrade>);
    expect(berekenPortfolioWaarde([echt, demo], { BTC: 100 }, { etoroOmgeving: 'real' }).openPosities).toBe(1);
    expect(berekenPortfolioWaarde([echt, demo], { BTC: 100 }, { etoroOmgeving: 'demo' }).openPosities).toBe(1);
  });
});
