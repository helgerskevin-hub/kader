import { describe, it } from 'vitest';
import { assert } from '../testHulp';
import { Candle, Opportunity } from './types';
import { splitsLopendeDag } from './analyzer';
import { StopLossLimiet } from './etoroLimieten';
import { momentumScore, RADAR_DREMPEL, RadarNiveaus } from './momentum';
import { SPARKLINE_DAGEN, DAG_MS, etoroPlan, bouwRadar, btcUitgelijnd, maakKans } from './opportunities';

// Omgezet uit het self-check-blok dat onderaan opportunities.ts stond (draaide alleen met `npx tsx` en brak nergens op af).
describe('opportunities', () => {
  it('zelfcontrole', () => {
    // maakKans: 100 dagen oplopend staat op zijn top, dus score 100. Te weinig historie geeft null.
    const oplopend: Candle[] = Array.from({ length: 100 }, (_, i) => ({
      open: 100 + i, high: 101 + i, low: 99 + i, close: 100 + i, volume: 1000, tijd: i * DAG_MS,
    }));
    const k = maakKans('TEST', oplopend, 'Binance', undefined);
    assert(k !== null && k.momentumScore >= RADAR_DREMPEL, `een stijgende reeks hoort op de radar: ${k?.momentumScore}`);
    assert(k !== null && k.sparkline.length === SPARKLINE_DAGEN && k.sparkline[29] === 199, 'sparkline hoort de laatste 30 closes te zijn');
    assert(maakKans('TEST', oplopend.slice(0, 80), 'Binance', undefined) === null, 'onder 90 candles geen kans');
    // Het plan: stop 3x ATR onder de koers, doel op 3R.
    assert(k !== null && k.niveaus !== null && k.niveaus.entry === 199 && k.niveaus.rr === 3
      && Math.abs(k.niveaus.entry - k.niveaus.stopLoss - 3 * k.trade.atr) < 1e-9, `plan klopt niet: ${JSON.stringify(k?.niveaus)}`);

    // Met een koers van nu: het oordeel blijft dat van de afgesloten dagen, het plan en de prijs volgen
    // de koers van nu.
    const live = maakKans('TEST', oplopend, 'Binance', undefined, undefined, 210);
    assert(live !== null && live.prijs === 210 && live.niveaus?.entry === 210, 'prijs en plan horen de koers van nu te volgen');
    assert(live !== null && Math.abs((live.vandaagPct ?? 0) - (210 / 199 - 1) * 100) < 1e-9 && k!.vandaagPct === null,
      `de beweging van vandaag klopt niet: ${live?.vandaagPct}`);
    assert(live !== null && live.momentumScore === k!.momentumScore && live.trade.score === k!.trade.score,
      'de score hoort niet te bewegen met de koers van nu');
    assert(live !== null && live.sparkline.length === SPARKLINE_DAGEN && live.sparkline[29] === 210 && live.sparkline[28] === 199,
      'de sparkline hoort op de koers van nu te eindigen');

    // splitsLopendeDag: een candle die minder dan een dag oud is loopt nog.
    const nu = 100 * DAG_MS + 3_600_000;
    const metLopend = [...oplopend, { open: 200, high: 205, low: 199, close: 204, volume: 10, tijd: 100 * DAG_MS }];
    const gesplitst = splitsLopendeDag(metLopend, nu);
    assert(gesplitst.gesloten.length === 100 && gesplitst.prijsNu === 204, 'de lopende dag hoort eraf te gaan');
    const zonderLopend = splitsLopendeDag(oplopend, nu);
    assert(zonderLopend.gesloten.length === 100 && zonderLopend.prijsNu === 199, 'zonder lopende dag blijft alles staan');
    assert(splitsLopendeDag([], nu).prijsNu === null, 'een lege reeks geeft geen koers');

    // btcUitgelijnd: op dag uitgelijnd, en zonder tijd op het laatste element.
    const btc: Candle[] = oplopend.slice(10).map(c => ({ ...c, close: c.close * 2 }));
    const uit = btcUitgelijnd(oplopend, btc);
    assert(uit.length === 100 && isNaN(uit[5]) && uit[99] === 398, `uitlijnen op dag klopt niet: ${uit[5]}, ${uit[99]}`);
    const zonderTijd = oplopend.map(({ tijd: _t, ...c }) => c);
    const uit2 = btcUitgelijnd(zonderTijd, btc.slice(0, 50));
    assert(uit2.length === 100 && isNaN(uit2[49]) && uit2[99] === btc[49].close, 'zonder tijd hoort het laatste element te kloppen');

    // bouwRadar: sorteert, en een lege radar geeft de drie sterkste.
    const met = (sym: string, score: number, afstand: number): Opportunity => ({
      ...k!, symbool: sym, momentumScore: score, ingredienten: { ...k!.ingredienten, afstandHigh90d: afstand },
    });
    const r = bouwRadar([met('A', 72, -8), met('B', 90, -3), met('C', 72, -7), met('D', 40, -18)]);
    assert(!r.radarLeeg && r.kansen.map(x => x.symbool).join() === 'B,C,A', `radar-volgorde klopt niet: ${r.kansen.map(x => x.symbool)}`);
    const leeg = bouwRadar([met('A', 20, -24), met('B', 60, -12), met('C', 50, -15), met('D', 10, -27)]);
    assert(leeg.radarLeeg && leeg.kansen.length === 3 && leeg.kansen[0].symbool === 'B', 'lege radar hoort de drie sterkste te geven');

    // etoroPlan: zonder limiet het plan van Kader; eist eToro een ruimere stop, dan schuift hij op.
    const plan: RadarNiveaus = { entry: 100, stopLoss: 97, takeProfit: 109, rr: 3 };
    const zonder = etoroPlan({ niveaus: plan }, null);
    assert(zonder !== null && zonder.aangepast === false && zonder.stop === 97, `zonder limiet hoort het plan te blijven: ${JSON.stringify(zonder)}`);
    const limiet: StopLossLimiet = { symbool: 'TEST', bewerkbaar: true, minPct: 10, maxPct: 100 };
    const krap = etoroPlan({ niveaus: plan }, limiet);
    assert(krap !== null && krap.aangepast === true && krap.rr < 1, `een te krappe stop hoort aangepast te worden: ${JSON.stringify(krap)}`);
    assert(etoroPlan({ niveaus: null }, null) === null, 'zonder plan geen niveaus');
  });
});
