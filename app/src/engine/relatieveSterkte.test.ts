import { describe, it } from 'vitest';
import { assert } from '../testHulp';
import { Candle } from './types';
import { berekenRelatieveSterkte, RS_ACHTERBLIJVER_PP, RS_VOORLOPER_PP, oordeelRs, rsUitleg, magDoorRsFilter } from './relatieveSterkte';

// Omgezet uit het self-check-blok dat onderaan relatieveSterkte.ts stond (draaide alleen met `npx tsx` en brak nergens op af).
describe('relatieveSterkte', () => {
  it('zelfcontrole', () => {
    const reeks = (start: number, factor: number, n = 60): Candle[] =>
      Array.from({ length: n }, (_, i) => {
        const close = start * Math.pow(factor, i);
        return { open: close, high: close, low: close, close, volume: 1 };
      });

    // BTC daalt 1% per candle, ALT daalt 0,5%: ALT hoort bovenaan met een positieve versusBtc.
    const uitkomst = berekenRelatieveSterkte([
      { symbool: 'BTC', candles: reeks(100, 0.99) },
      { symbool: 'ALT', candles: reeks(10, 0.995) },
      { symbool: 'ZWAK', candles: reeks(10, 0.98) },
    ], 30);
    assert(uitkomst.length === 2, `BTC hoort niet in de lijst zelf, kreeg ${uitkomst.length}`);
    assert(uitkomst[0].symbool === 'ALT', `ALT hoort bovenaan, was ${uitkomst[0].symbool}`);
    assert(uitkomst[0].versusBtc > 0, 'ALT daalt minder hard dan BTC en hoort dus positief te staan');
    assert(uitkomst[1].versusBtc < 0, 'ZWAK daalt harder dan BTC en hoort dus negatief te staan');

    // Zonder BTC is er geen ijkpunt en dus geen rangschikking.
    assert(
      berekenRelatieveSterkte([{ symbool: 'ALT', candles: reeks(10, 0.995) }]).length === 0,
      'zonder BTC hoort de lijst leeg te zijn',
    );

    // Te weinig historie voor de gevraagde periode: coin valt weg in plaats van een verzonnen cijfer.
    assert(
      berekenRelatieveSterkte([
        { symbool: 'BTC', candles: reeks(100, 0.99) },
        { symbool: 'KORT', candles: reeks(10, 0.99, 5) },
      ], 30).length === 0,
      'een coin met te weinig candles hoort weg te vallen',
    );

    // ---------- oordeelRs ----------
    assert(oordeelRs(-30) === 'achterblijver', 'ver achter hoort achterblijver te zijn');
    assert(oordeelRs(RS_ACHTERBLIJVER_PP) === 'achterblijver', 'precies op de grens telt mee');
    assert(oordeelRs(-5) === 'gelijk', 'tussen de grenzen zegt het cijfer weinig');
    assert(oordeelRs(0) === 'gelijk', 'gelijk aan BTC is gelijk');
    assert(oordeelRs(10) === 'gelijk', '+10pp valt nog in de middenmoot');
    assert(oordeelRs(RS_VOORLOPER_PP) === 'voorloper', 'precies op de bovengrens telt mee');
    assert(oordeelRs(60) === 'voorloper', 'ver voor hoort voorloper te zijn');
    assert(oordeelRs(NaN) === 'gelijk', 'een onbruikbaar cijfer mag niets beweren');

    assert(rsUitleg(-5) === '', 'de middenmoot krijgt geen uitleg');
    assert(rsUitleg(-30).includes('30%'), `de uitleg noemt het cijfer, was: ${rsUitleg(-30)}`);
    // Geen belofte meer over wat beter presteert: dat bleek in meting M en N een markteffect.
    assert(!rsUitleg(-30).includes('beter') && !rsUitleg(40).includes('slechter'), 'de uitleg beweert niets over de uitkomst');
    assert(rsUitleg(40).includes('40%') && rsUitleg(40).includes('weegt niet mee'), `de uitleg bij een voorloper klopt niet: ${rsUitleg(40)}`);
    // Geen minteken in de tekst bij een achterblijver: die staat er al in het woord "achter".
    assert(!rsUitleg(-30).includes('-30'), `dubbel minteken leest raar, was: ${rsUitleg(-30)}`);

    // ---------- magDoorRsFilter ----------
    assert(magDoorRsFilter('alle', 99) && magDoorRsFilter('alle', -99), 'zonder filter valt niets weg');
    assert(magDoorRsFilter('geenVoorlopers', 24), 'net onder de voorloper-grens mag blijven');
    assert(!magDoorRsFilter('geenVoorlopers', RS_VOORLOPER_PP), 'precies op de grens valt weg');
    assert(magDoorRsFilter('geenVoorlopers', -30), 'een achterblijver blijft bij dit filter staan');
    assert(magDoorRsFilter('achterblijvers', RS_ACHTERBLIJVER_PP), 'precies op de grens telt als achterblijver');
    assert(!magDoorRsFilter('achterblijvers', -5), '5% achter is niet genoeg');
    assert(!magDoorRsFilter('achterblijvers', 30), 'een voorloper valt bij dit filter weg');

    // De belangrijkste regel: onbekend mag nooit wegvallen.
    assert(magDoorRsFilter('achterblijvers', undefined), 'zonder cijfer valt een coin niet weg');
    assert(magDoorRsFilter('geenVoorlopers', undefined), 'ook niet bij het andere filter');
    assert(magDoorRsFilter('achterblijvers', NaN), 'een onbruikbaar cijfer telt als onbekend');
  });
});
