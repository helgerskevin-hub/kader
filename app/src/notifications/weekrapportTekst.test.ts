import { describe, it } from 'vitest';
import { assert } from '../testHulp';
import type { PortfolioTrade } from '../state/portfolioTypes';
import {weekSleutel, bouwWeekrapport} from './weekrapportTekst';

// Omgezet uit het self-check-blok dat onderaan weekrapportTekst.ts stond (draaide alleen met `npx tsx`, brak nergens op af).
describe('weekrapportTekst', () => {
  it('zelfcontrole', () => {
    const DAG_MS = 86_400_000;
    let missers = 0;
    const origineleAssert = console.assert.bind(console);
    console.assert = ((voorwaarde?: boolean, ...rest: unknown[]) => {
      if (!voorwaarde) missers++;
      origineleAssert(voorwaarde, ...rest);
    }) as typeof console.assert;

    const nu = new Date(2026, 10, 8, 18, 30).getTime(); // zondag
    const t = (over: Partial<PortfolioTrade>): PortfolioTrade => ({
      id: 'x', symbool: 'BTC', naam: 'Bitcoin', entryPrijs: 100, stopLoss: 90, initieleStop: 90, takeProfit: 130, rr: 3,
      datum: '', status: 'gewonnen', slotTijd: nu - DAG_MS, ...over,
    });
    const tekst = bouwWeekrapport(
      [t({ exitPrijs: 130 }), t({ exitPrijs: 90, status: 'verloren' }), t({ exitPrijs: 110 }), t({ exitPrijs: 130, slotTijd: nu - 9 * DAG_MS })],
      [{ id: 's', symbool: 'ETH', tijd: 0, score: 70, advies: 'KOOPZONE', entry: 1, stop: 0.9, doel: 1.3, rr: 3, uitkomst: 'doel', uitkomstTijd: nu - DAG_MS, behaaldeR: 3 }],
      nu,
    );
    assert(tekst === 'Je trades: +3.0 R uit 3 gesloten trades. Je volgde je plan bij 2 van de 3. Trackrecord van de score: 1 afgesloten, gemiddeld +2.77 R na kosten.', `was: ${tekst}`);
    assert(bouwWeekrapport([], [], nu) === null, 'lege week geeft geen rapport');
    assert(weekSleutel(nu) === weekSleutel(new Date(2026, 10, 2, 0, 1).getTime()), 'maandag en zondag vallen in dezelfde week');
    assert(weekSleutel(nu) !== weekSleutel(new Date(2026, 10, 9, 0, 1).getTime()), 'de maandag erna is een nieuwe week');

    if (missers > 0) {
      console.error(`weekrapportTekst.ts self-check GEFAALD: ${missers} controle(s) klopten niet`);
      throw new Error('self-check gefaald');
    }
  });
});
