import { describe, it } from 'vitest';
import { assert } from '../testHulp';
import { PortfolioTrade } from './portfolioTypes';
import { drempelDichtBijStop, kiesPosities, berekenWidgetStand } from './widgetStand';

// Omgezet uit het self-check-blok dat onderaan widgetStand.ts stond (draaide alleen met `npx tsx` en brak nergens op af).
describe('widgetStand', () => {
  it('zelfcontrole', () => {
    const basis = { naam: '', rr: 3, datum: '', status: 'open', bron: 'etoro' } as const;
    const trades: PortfolioTrade[] = [
      // +0.5 R, ver van alles.
      { ...basis, id: '1', symbool: 'BTC', entryPrijs: 100, stopLoss: 90, takeProfit: 130, aantalCoins: 2 },
      // 129 ligt in het laatste tiende naar het doel: +2.9 R.
      { ...basis, id: '2', symbool: 'ETH', entryPrijs: 100, stopLoss: 90, takeProfit: 130, aantalCoins: 1 },
      // 90.5 ligt in het laatste tiende naar de stop: −0.95 R.
      { ...basis, id: '3', symbool: 'SOL', entryPrijs: 100, stopLoss: 90, takeProfit: 130, aantalCoins: 1 },
      // Stop opgetrokken naar de instap, oorspronkelijke stop 80: +0.15 R, net boven de stop.
      { ...basis, id: '4', symbool: 'ADA', entryPrijs: 100, stopLoss: 100, initieleStop: 80, takeProfit: 140, aantalCoins: 1 },
      // Geen koers: telt als open, niet in het totaal.
      { ...basis, id: '5', symbool: 'DOT', entryPrijs: 10, stopLoss: 9, takeProfit: 13, aantalCoins: 1 },
      // Andere omgeving en een gesloten trade: tellen niet mee.
      { ...basis, id: '6', symbool: 'LINK', entryPrijs: 10, stopLoss: 9, takeProfit: 13, aantalCoins: 1, etoroOmgeving: 'demo' },
      { ...basis, id: '7', symbool: 'XRP', entryPrijs: 10, stopLoss: 9, takeProfit: 13, aantalCoins: 1, status: 'gewonnen' },
      // Handmatig: alleen in Echt.
      { ...basis, id: '8', symbool: 'AVAX', entryPrijs: 20, stopLoss: 18, takeProfit: 26, bron: 'handmatig' },
    ];
    const koersen = { BTC: 105, ETH: 129, SOL: 90.5, ADA: 103, LINK: 11, AVAX: 21 };
    const s = berekenWidgetStand(trades, koersen, 'real', 0);
    const bijna = (a: number | null, b: number) => a !== null && Math.abs(a - b) < 1e-9;

    assert(s.aantalOpen === 6, `zes open in echt, kreeg ${s.aantalOpen}`);
    assert(s.metKoers === 5, `vijf met koers (DOT niet), kreeg ${s.metKoers}`);
    // 0.5 + 2.9 - 0.95 + 0.15 + 0.5 (AVAX)
    assert(bijna(s.totaalR, 3.1), `totaal R 3.1, kreeg ${s.totaalR}`);
    // 10 + 29 - 9.5 + 3; AVAX heeft geen aantal.
    assert(bijna(s.totaalUsd, 32.5), `totaal $ 32.5, kreeg ${s.totaalUsd}`);
    assert(s.posities.length === 5, 'alle vijf met koers bewaard');
    assert(kiesPosities(s.posities, 'urgent', 3).length === 3, 'drie gekozen');
    // Inleg: BTC 200, ETH 100, SOL 100, ADA 100 (AVAX zonder aantal). Resultaat 32.5 over 500.
    assert(bijna(s.totaalPct, 6.5), `totaal % 6.5, kreeg ${s.totaalPct}`);
    assert(kiesPosities(s.posities, 'grootste', 1)[0].symbool === 'BTC', 'grootste is BTC');
    const uitersten = kiesPosities(s.posities, 'uitersten', 2).map(p => p.symbool).join();
    assert(uitersten === 'ETH,SOL', `uitersten ETH en SOL, kreeg ${uitersten}`);
    // ETH 129 tussen stop 90 en doel 130: 39/40.
    assert(bijna(s.posities[0].baan, 0.975), `baan ETH 0.975, kreeg ${s.posities[0].baan}`);
    assert(kiesPosities(s.posities, 'urgent', 3).map(p => p.symbool).join() === 'ETH,SOL,ADA', `urgentste eerst, kreeg ${s.posities.map(p => p.symbool).join()}`);
    assert(s.posities[0].nabij === 'doel' && s.posities[1].nabij === 'stop', 'doel en stop herkend');
    assert(s.posities[2].nabij === 'stop', 'stop op instap: 103 ligt in het eerste tiende van 100 naar 140');
    assert(bijna(s.posities[2].r, 0.15), 'R tegen de oorspronkelijke stop');

    const demo = berekenWidgetStand(trades, koersen, 'demo', 0);
    assert(demo.aantalOpen === 1 && demo.posities[0].symbool === 'LINK', 'demo: alleen demo-posities');
    assert(bijna(demo.totaalR, 1), 'LINK +1 R');

    const leeg = berekenWidgetStand([], {}, 'real', 0);
    assert(leeg.aantalOpen === 0 && leeg.totaalR === null && leeg.posities.length === 0, 'leeg');
    const zonderKoers = berekenWidgetStand(trades, {}, 'real', 0);
    assert(zonderKoers.aantalOpen === 6 && zonderKoers.metKoers === 0 && zonderKoers.totaalR === null, 'zonder koersen geen totaal');

    assert(drempelDichtBijStop({ ...trades[0] }) === 91, 'drempel stop 91');
    assert(drempelDichtBijStop({ ...trades[0], stopLoss: 0 }) === null, 'zonder stop geen drempel');
  });
});
