import { describe, it } from 'vitest';
import { assert } from '../testHulp';
import { Candle } from './types';
import { rendement, momentumIngredienten, momentumScore, radarNiveaus, momentumRedenen } from './momentum';

// Omgezet uit het self-check-blok dat onderaan momentum.ts stond (draaide alleen met `npx tsx` en brak nergens op af).
describe('momentum', () => {
  it('zelfcontrole', () => {
    // 100 dagen oplopend van 100 naar 199, BTC vlak op 50.
    const candles: Candle[] = Array.from({ length: 100 }, (_, i) => ({
      open: 100 + i, high: 100 + i, low: 100 + i, close: 100 + i, volume: 1000,
    }));
    const btc = Array.from({ length: 100 }, () => 50);
    const m = momentumIngredienten(candles, btc);
    assert(m.afstandHigh90d === 0, `op de top hoort de afstand 0 te zijn, was ${m.afstandHigh90d}`);
    assert(momentumScore(m) === 100, `op de top hoort de score 100 te zijn, was ${momentumScore(m)}`);
    assert(Math.abs((m.rendement30d ?? 0) - (199 / 169 - 1) * 100) < 1e-9, `30d-rendement klopt niet: ${m.rendement30d}`);
    assert(m.rsBtc30d === m.rendement30d, 'met een vlakke BTC is de RS gelijk aan het eigen rendement');
    assert(m.volumeTrend === 1, `vlak volume hoort 1 te geven, was ${m.volumeTrend}`);
    assert(m.trendConsistentie === 1, `een stijgende reeks staat elke dag boven zijn EMA20, was ${m.trendConsistentie}`);

    // 15% onder de top: score 50. 30% of meer eronder: 0.
    assert(momentumScore({ ...m, afstandHigh90d: -15 }) === 50, 'halverwege hoort 50 te zijn');
    assert(momentumScore({ ...m, afstandHigh90d: -45 }) === 0, 'ver onder de top hoort 0 te zijn');
    assert(momentumScore({ ...m, afstandHigh90d: null }) === 0, 'zonder cijfer geen score');

    // Te weinig historie: geen verzonnen getallen.
    const kort = momentumIngredienten(candles.slice(0, 20));
    assert(kort.rendement30d === null && kort.afstandHigh90d === null && kort.rsBtc30d === null,
      'te weinig candles hoort null te geven');
    assert(momentumIngredienten(candles).rsBtc30d === null, 'zonder BTC geen relatieve sterkte');

    const redenen = momentumRedenen(m);
    assert(redenen[0].includes('hoogste koers'), `eerste reden hoort over de top te gaan: ${redenen[0]}`);
    assert(redenen.every(r => !r.includes('\u2014')), 'geen em-dashes in de redenen');

    // radarNiveaus: koers 100, ATR 5 geeft stop 85 en doel 145, R/R 3.
    const nv = radarNiveaus(100, 5);
    assert(nv !== null && nv.stopLoss === 85 && nv.takeProfit === 145 && nv.rr === 3,
      `radarNiveaus klopt niet: ${JSON.stringify(nv)}`);
    assert(radarNiveaus(100, 0) === null, 'zonder ATR geen niveaus');
    assert(radarNiveaus(100, 40) === null, 'een stop onder nul bestaat niet');
    assert(redenen[1].includes('procentpunt meer dan bitcoin'), `tweede reden hoort neutraal te zijn: ${redenen[1]}`);
  });
});
