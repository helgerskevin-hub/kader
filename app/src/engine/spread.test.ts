import { describe, it } from 'vitest';
import { assert } from '../testHulp';
import { leesKoers, naarKaderKoers, spreadInR, nettoRR } from './spread';

// Omgezet uit het self-check-blok dat onderaan spread.ts stond (draaide alleen met `npx tsx` en brak nergens op af).
describe('spread', () => {
  it('zelfcontrole', () => {
    const k = leesKoers({ rates: [{ instrumentID: 1, bid: 99, ask: 100 }, { instrumentID: 2, bid: 10, ask: 11 }] }, 2);
    assert(k !== null && k.bid === 10 && k.ask === 11, 'leest omhulsel en id');
    assert(leesKoers([{ instrumentId: 7, Bid: 5, Ask: 5.1 }], 7)?.ask === 5.1, 'leest kale lijst en hoofdletters');
    assert(leesKoers([{ instrumentId: 7, bid: 5, ask: 4 }], 7) === null, 'ask onder bid is onzin');
    assert(leesKoers(null, 1) === null, 'geen data');
    assert(Math.abs(naarKaderKoers({ bid: 2, ask: 4 }, 2).ask - 2) < 1e-9, 'koersFactor');
    const kk = { bid: 99.9, ask: 100.5 };
    assert(Math.abs((spreadInR(kk, 100, 90) ?? 0) - 0.06) < 1e-9, 'spread 0.6 op 10 risico is 0.06 R');
    assert(spreadInR(kk, 100, 100) === null, 'geen risico, geen R');
    assert(Math.abs((nettoRR(kk, 100, 90, 130) ?? 0) - (29.4 / 10.6)) < 1e-9, 'netto R/R');
  });
});
