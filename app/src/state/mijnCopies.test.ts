import { describe, it } from 'vitest';
import { assert } from '../testHulp';
import type { CopyHerkomst, FeedItem } from './copyOpslag';
import type { PortfolioTrade } from './portfolioTypes';
import { versteTrade, groepeerCopies, copyPlafond } from './mijnCopies';

// Omgezet uit het self-check-blok dat onderaan mijnCopies.ts stond (draaide alleen met `npx tsx`, brak nergens op af).
describe('mijnCopies', () => {
  it('zelfcontrole', () => {
    let missers = 0;
    const check = (ok: boolean, wat: string) => { if (!ok) { missers++; console.error('MIS:', wat); } };
    const bijna = (a: number | null, b: number) => a !== null && Math.abs(a - b) < 1e-6;
    const basis = { naam: '', stopLoss: 0, takeProfit: 0, rr: 0, datum: '', bron: 'etoro', etoroOmgeving: 'demo' } as unknown as PortfolioTrade;
    const trades: PortfolioTrade[] = [
      { ...basis, id: 'a', symbool: 'BTC', status: 'open', entryPrijs: 100, aantalCoins: 1, bedragUsd: 100, etoroPositionID: 1 },
      { ...basis, id: 'b', symbool: 'ETH', status: 'gewonnen', entryPrijs: 10, aantalCoins: 5, bedragUsd: 50, exitPrijs: 12, resultaatUsd: 9, slotTijd: 5, etoroPositionID: 2 },
      { ...basis, id: 'c', symbool: 'SOL', status: 'verloren', entryPrijs: 10, bedragUsd: 20, exitPrijs: 9, slotTijd: 9, etoroPositionID: 3 },
      // Andere omgeving met hetzelfde id: hoort er niet bij.
      { ...basis, id: 'd', symbool: 'BTC', status: 'open', entryPrijs: 100, etoroPositionID: 1, etoroOmgeving: 'real' },
      // Geen herkomst: eigen trade.
      { ...basis, id: 'e', symbool: 'ADA', status: 'open', entryPrijs: 1, etoroPositionID: 99 },
    ];
    const h = (id: number, username: string, symbool: string, extra: Partial<CopyHerkomst> = {}): CopyHerkomst =>
      ({ verzoekId: `v${id}`, username, bronPositieId: 500 + id, symbool, omgeving: 'demo', tijd: 0, etoroPositionID: id, ...extra });
    const herkomst = [h(1, 'Jan', 'BTC', { bronOpenRate: 98 }), h(2, 'jan', 'ETH'), h(3, 'Piet', 'SOL')];
    const feed = [{ username: 'jan', positionId: 502, openRate: 100, symbool: 'ETH' } as FeedItem];
    const groepen = groepeerCopies({ trades, herkomst, livePrijzen: { BTC: 110 }, omgeving: 'demo', feed, factorVan: () => 10 });
    check(groepen.length === 2, `twee traders, was ${groepen.length}`);
    const jan = groepen[0];
    check(jan.username === 'Jan' && jan.open.length === 1 && jan.gesloten.length === 1, 'Jan: een open, een dicht, hoofdletters samen');
    check(bijna(jan.openUsd, 10) && bijna(jan.openPct, 10), 'open +$10, +10%');
    check(bijna(jan.geslotenUsd, 9) && bijna(jan.geslotenPct, 18), 'dicht: netProfit $9 op $50 = 18%');
    check(bijna(jan.open[0].verschilPct, (100 - 98) / 98 * 100), 'instap boven die van de trader');
    check(bijna(jan.gesloten[0].traderEntry, 10), 'oude copy: instap uit de Feed, gedeeld door de factor');
    const piet = groepen[1];
    check(piet.open.length === 0 && piet.gesloten[0].traderEntry === null, 'Piet: niets open, instap onbekend');
    check(piet.geslotenUsd === null && bijna(piet.gesloten[0].pct, -10), 'zonder aantal en netProfit: geen dollars, wel koers-%');
    check(groepeerCopies({ trades, herkomst, livePrijzen: {}, omgeving: 'demo', feed: [], factorVan: () => 1 })[0].openUsd === null,
      'zonder koers geen open resultaat');
    const twee = groepeerCopies({
      trades: [...trades, { ...basis, id: 'f', symbool: 'XRP', status: 'open', entryPrijs: 1, aantalCoins: 10, bedragUsd: 10, etoroPositionID: 4 }],
      herkomst: [...herkomst, h(4, 'Jan', 'XRP')], livePrijzen: { BTC: 110 }, omgeving: 'demo', feed, factorVan: () => 10,
    })[0];
    check(twee.open.length === 2 && twee.openUsd === null && twee.openPct === null, 'een open copy zonder koers: geen deeltotaal');
    const dicht = { ...trades[0], id: 'hist', status: 'verloren' as const };
    check(versteTrade([dicht], trades[0]).status === 'verloren', 'verse trade: gesloten onder een ander id gevonden');
    check(versteTrade([{ ...trades[0], etoroOmgeving: 'real', id: 'x' }], trades[0]) === trades[0], 'andere omgeving telt niet');

    check(copyPlafond({ copiesUsd: 100, kapitaal: null, maxPct: 25 }) === null, 'zonder kapitaal geen plafond');
    const p = copyPlafond({ copiesUsd: 200, kapitaal: 1000, maxPct: 25, extraUsd: 50 });
    check(p !== null && p.grensUsd === 250 && p.nuPct === 20 && !p.boven, 'precies op de grens is niet erover');
    check(copyPlafond({ copiesUsd: 200, kapitaal: 1000, maxPct: 25, extraUsd: 60 })?.boven === true, 'erover');
    if (missers > 0) { console.error(`mijnCopies self-check GEFAALD: ${missers}`); throw new Error('self-check gefaald'); }
  });
});
