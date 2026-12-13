import { describe, it } from 'vitest';
import { assert } from '../testHulp';
import type { Candle } from '../engine/types';
import type { PortfolioTrade } from './portfolioTypes';
import type { WaardePunt } from './portfolioWaarde';
import { btcOp, vergelijkMetBtc, btcLijn } from './benchmark';

// Omgezet uit het self-check-blok dat onderaan benchmark.ts stond (draaide alleen met `npx tsx` en brak nergens op af).
describe('benchmark', () => {
  it('zelfcontrole', () => {
    const DAG = 24 * 60 * 60 * 1000;
    const t0 = Date.UTC(2026, 9, 1);
    const btc: Candle[] = [100, 110, 120, 90, 100].map((close, i) => ({ open: close, high: close, low: close, close, volume: 0, tijd: t0 + i * DAG }));
    assert(btcOp(btc, t0 + 2.5 * DAG) === 120, 'laatste candle op of voor het moment');
    assert(btcOp(btc, t0 - 1) === null, 'voor de data: geen koers');

    const trade = (over: Partial<PortfolioTrade>): PortfolioTrade => ({
      id: 'x', symbool: 'SOL', naam: '', entryPrijs: 10, stopLoss: 9, takeProfit: 13, rr: 3, datum: '', status: 'gewonnen', ...over,
    });
    const a = trade({ aantalCoins: 10, exitPrijs: 12, openTijd: t0, slotTijd: t0 + 2 * DAG }); // jij +20, BTC 100 -> 120: +20
    const b = trade({ aantalCoins: 10, exitPrijs: 11, openTijd: t0 + 2 * DAG, slotTijd: t0 + 3 * DAG }); // jij +10, BTC 120 -> 90: -25
    const oud = trade({ aantalCoins: 1, exitPrijs: 11, openTijd: t0 - 5 * DAG, slotTijd: t0 + DAG });
    const v = vergelijkMetBtc([a, b, oud], btc);
    assert(v.aantal === 2 && v.overgeslagen === 1, 'oude trade overgeslagen');
    assert(Math.abs(v.jouwUsd - 30) < 1e-9 && Math.abs(v.btcUsd - (-5)) < 1e-9, `jij +30, BTC -5, kreeg ${v.jouwUsd} ${v.btcUsd}`);

    const punten: WaardePunt[] = [0, 1, 2, 3, 4].map(i => ({ tijd: t0 + i * DAG, waarde: 1000 + i, berekend: true }));
    const lijn = btcLijn(punten, [a, b], btc)!;
    assert(lijn[0] === 1000, 'lijn begint op jouw eerste punt');
    assert(Math.abs(lijn[2] - 1020) < 1e-9, `dag 2: a +20 (b net open, 0), kreeg ${lijn[2]}`);
    assert(Math.abs(lijn[4] - 995) < 1e-9, `dag 4: a +20, b -25, kreeg ${lijn[4]}`);
  });
});
