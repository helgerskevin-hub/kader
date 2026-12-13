import { describe, it } from 'vitest';
import { assert } from '../testHulp';
import type { PortfolioTrade } from './portfolioTypes';
import { ExportKoersen, twee, beschikbareJaren, bouwJaaroverzicht, getal, maakCsv, maakHtml } from './export';

// Omgezet uit het self-check-blok dat onderaan export.ts stond (draaide alleen met `npx tsx` en brak nergens op af).
describe('export', () => {
  it('zelfcontrole', () => {
    const dag = (j: number, m: number, d: number) => new Date(j, m - 1, d, 12).getTime();
    const basis = { naam: '', rr: 3, datum: '', takeProfit: 0 } as const;
    const trades: PortfolioTrade[] = [
      { ...basis, id: 'a', symbool: 'BTC', entryPrijs: 100, stopLoss: 90, initieleStop: 90, aantalCoins: 2, bedragUsd: 200,
        status: 'gewonnen', exitPrijs: 120, resultaatUsd: 38, openTijd: dag(2025, 12, 20), slotTijd: dag(2026, 2, 10), bron: 'etoro' },
      { ...basis, id: 'b', symbool: 'ETH', entryPrijs: 50, stopLoss: 45, initieleStop: 45, aantalCoins: 1,
        status: 'verloren', exitPrijs: 45, openTijd: dag(2026, 3, 1), slotTijd: dag(2026, 3, 5), bron: 'handmatig' },
      { ...basis, id: 'c', symbool: 'SOL', entryPrijs: 10, stopLoss: 9, aantalCoins: 5, status: 'gewonnen', exitPrijs: 12,
        openTijd: dag(2026, 1, 5), slotTijd: dag(2026, 1, 9), bron: 'etoro', etoroOmgeving: 'demo' },
      { ...basis, id: 'd', symbool: 'ADA', entryPrijs: 1, stopLoss: 0.9, aantalCoins: 100, status: 'open',
        openTijd: dag(2025, 6, 1), bron: 'etoro', etoroOmgeving: 'real' },
      { ...basis, id: 'e', symbool: 'DOT', entryPrijs: 4, stopLoss: 3, aantalCoins: 10, status: 'gewonnen', exitPrijs: 5,
        openTijd: dag(2025, 11, 1), slotTijd: dag(2025, 12, 15), bron: 'etoro' },
      { ...basis, id: 'f', symbool: 'XRP', entryPrijs: 1, stopLoss: 0.9, aantalCoins: 1, status: 'open', bron: 'handmatig' },
    ];
    const koersen: ExportKoersen = {
      coins: { BTC: { '2026-01-01': 110 }, ADA: { '2026-01-01': 2 } },
      eurPerUsd: { '2026-01-01': 0.5, '2026-02-10': 0.5, '2025-12-20': 0.5, '2026-03-05': 0.5, '2026-03-01': 0.5 },
    };
    const o = bouwJaaroverzicht(trades, 2026, koersen);
    assert(o.regels.length === 2, `twee echte trades in 2026, kreeg ${o.regels.length}`);
    assert(!o.regels.some(r => r.symbool === 'SOL'), 'demo-trade gaat nooit mee');
    assert(o.regels[0].symbool === 'BTC' && o.regels[1].symbool === 'ETH', 'op sluitdatum gesorteerd');
    assert(o.regels[0].resultaatUsd === 38 && o.regels[0].resultaatEur === 19, 'netto resultaat en euro');
    assert(o.regels[0].r === 2, 'R = (120-100)/10');
    assert(o.regels[1].r === -1 && o.regels[1].resultaatUsd === -5, 'verliezer: -1R en -5 USD');
    assert(o.regels[0].bedragEur === 100, 'bedrag in euro tegen koers van de opendag');
    assert(o.totalen.gewonnen === 1 && o.totalen.verloren === 1, 'totalen winst/verlies');
    assert(o.totalen.resultaatUsd === 33, 'totaal USD 33');
    assert(o.peildatum.regels.length === 2, 'BTC (gesloten later) en ADA (open) op 1 jan; DOT sloot in 2025');
    assert(o.peildatum.regels.find(x => x.symbool === 'BTC')?.waardeEur === 110, 'BTC: 2 * 110 * 0.5');
    assert(o.peildatum.regels.find(x => x.symbool === 'ADA')?.waardeEur === 100, 'ADA: 100 * 2 * 0.5');
    assert(o.peildatum.totaalEur === 210, 'totaal peildatum 210 EUR');
    assert(o.peildatum.onbekendOpen === 1, 'XRP heeft geen openingsdatum');
    const zonderKoers = bouwJaaroverzicht(trades, 2026, { coins: { BTC: { '2026-01-01': 110 } }, eurPerUsd: null });
    assert(zonderKoers.regels[0].resultaatEur === null, 'zonder EUR/USD geen eurobedrag');
    assert(zonderKoers.peildatum.regels.find(x => x.symbool === 'ADA')?.koersUsd === null, 'ontbrekende koers blijft null');
    assert(zonderKoers.peildatum.totaalEur === null, 'totaal met gat is null');
    assert(beschikbareJaren(trades, dag(2026, 6, 1)).join() === '2026,2025', 'jaren');
    const csv = maakCsv(o);
    assert(csv.startsWith('﻿'), 'BOM');
    assert(csv.includes('2025-12-20;2026-02-10;BTC;100;120;200;100;2;38;19'), `CSV-regel, kreeg ${csv}`);
    assert(!csv.includes('SOL;10'), 'demo niet in CSV');
    assert(maakCsv(zonderKoers).includes('ADA;100;koers onbekend'), 'koers onbekend in CSV');
    assert(getal(0.00000123) === '0.00000123', 'geen e-notatie');
    const html = maakHtml(o);
    assert(html.includes('Kader jaaroverzicht 2026') && html.includes('Waarde op 1 januari 2026'), 'koppen');
    assert(html.includes('Geen financieel advies. De koers op eToro kan afwijken.'), 'disclaimer');
    assert(!html.includes('\u2014'), 'geen em-dash');
  });
});
