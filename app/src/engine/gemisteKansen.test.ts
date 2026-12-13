import { describe, it } from 'vitest';
import { assert } from '../testHulp';
import type { GelogdSignaal } from './signaalLog';
import type { PortfolioTrade } from '../state/portfolioTypes';
import {bepaalGemisteKansen, vatGemistSamen, sindsDagen, rInDollars} from './gemisteKansen';

// Omgezet uit het self-check-blok dat onderaan gemisteKansen.ts stond (draaide alleen met `npx tsx` en brak nergens op af).
describe('gemisteKansen', () => {
  it('zelfcontrole', () => {
    const DAG_MS = 86_400_000;
    const nu = Date.UTC(2026, 10, 5);
    const sig = (symbool: string, uitkomst: GelogdSignaal['uitkomst'], r: number | undefined, dagenGeleden: number): GelogdSignaal => ({
      id: symbool + dagenGeleden, symbool, tijd: nu - dagenGeleden * DAG_MS, score: 70, advies: 'KOOPZONE',
      entry: 100, stop: 90, doel: 130, rr: 3, uitkomst, behaaldeR: r, uitkomstTijd: nu - (dagenGeleden - 2) * DAG_MS,
    });
    const trade = (symbool: string, openDagenGeleden: number, slotDagenGeleden?: number): PortfolioTrade => ({
      id: symbool, symbool, naam: '', entryPrijs: 100, stopLoss: 90, takeProfit: 130, rr: 3, datum: '',
      status: slotDagenGeleden === undefined ? 'open' : 'gewonnen',
      openTijd: nu - openDagenGeleden * DAG_MS,
      slotTijd: slotDagenGeleden === undefined ? undefined : nu - slotDagenGeleden * DAG_MS,
    });
    const signalen = [
      sig('ETH', 'doel', 3, 10),
      sig('SOL', 'doel', 3, 10),     // binnen 2 dagen gekocht
      sig('ADA', 'stop', -1, 8),
      sig('BTC', 'doel', 3, 20),     // stond al open
      sig('DOT', 'open', undefined, 3),
      sig('LINK', 'verlopen', 0.4, 40),
      sig('AVAX', 'doel', 2.5, 30),  // pas na 5 dagen gekocht: telt als gemist
    ];
    const trades = [trade('SOL', 8, 4), trade('BTC', 25), trade('AVAX', 25, 20)];
    const items = bepaalGemisteKansen(signalen, trades);
    assert(items.map(i => i.signaal.symbool).join() === 'ADA,ETH,AVAX', `verwacht ADA,ETH,AVAX, kreeg ${items.map(i => i.signaal.symbool).join()}`);
    const stand = vatGemistSamen(items);
    assert(stand.gemist.aantal === 2 && stand.gemist.r === 5.5, 'gemist 2 x, +5.5 R');
    assert(stand.ontweken.aantal === 1 && stand.ontweken.r === -1, 'ontweken 1 x, -1 R');
    assert(stand.nettoR === 4.5, 'netto +4.5 R');
    assert(sindsDagen(items, 7, nu).length === 1, 'alleen ADA viel de afgelopen 7 dagen');
    assert(rInDollars(2, 4200, 1) === 84, '2 R bij 1% van 4200 is $84');
    assert(rInDollars(2, null, 1) === null, 'zonder kapitaal geen bedrag');
  });
});
