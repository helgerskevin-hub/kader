import { describe, it } from 'vitest';
import { assert } from '../testHulp';
import { Candle } from './types';
import { heeftEchteOhlc, bundelCandles } from './kaarsen';

// Omgezet uit het self-check-blok dat onderaan kaarsen.ts stond (draaide alleen met `npx tsx` en brak nergens op af).
describe('kaarsen', () => {
  it('zelfcontrole', () => {
    const c = (open: number, high: number, low: number, close: number, tijd?: number): Candle =>
      ({ open, high, low, close, volume: 1, tijd });

    // ---------- Echte candles of niet ----------
    const vlak = [c(1, 1, 1, 1), c(2, 2, 2, 2), c(3, 3, 3, 3)];
    assert(!heeftEchteOhlc(vlak), 'CoinGecko-punten met vier gelijke waarden zijn geen candles');
    assert(heeftEchteOhlc([c(1, 2, 0.5, 1.5), c(1.5, 1.5, 1.5, 1.5)]),
      'één candle met spreiding is genoeg');
    assert(!heeftEchteOhlc([c(1, 2, 0.5, 1.5)]), 'één candle is geen grafiek');
    assert(!heeftEchteOhlc([]), 'geen candles is geen grafiek');
    assert(!heeftEchteOhlc([c(1, 2, 0.5, 1.5), c(1, NaN, 0.5, 1.5)]),
      'een kapotte waarde laat de grafiek terugvallen op de lijn');

    // ---------- Bundelen ----------
    const kort = [c(1, 2, 0.5, 1.5), c(1.5, 3, 1, 2)];
    assert(bundelCandles(kort, 10) === kort, 'past het al, dan blijft de reeks dezelfde');

    // 400 dagcandles met oplopende koers: candle i heeft open i, hoog i+0.5, laag i-0.5, slot i+0.2.
    const vierhonderd = Array.from({ length: 400 }, (_, i) => c(i, i + 0.5, i - 0.5, i + 0.2, i * 1000));
    const vijftig = bundelCandles(vierhonderd, 50);
    assert(vijftig.length === 50, `400 naar hooguit 50 geeft 50 groepen van 8, was: ${vijftig.length}`);
    const eersteGroep = vijftig[0];
    assert(eersteGroep.open === 0 && eersteGroep.close === 7.2,
      `eerste groep: open van candle 0, slot van candle 7, was: ${eersteGroep.open}/${eersteGroep.close}`);
    assert(eersteGroep.high === 7.5 && eersteGroep.low === -0.5,
      `eerste groep: hoogste hoog en laagste laag, was: ${eersteGroep.high}/${eersteGroep.low}`);
    assert(eersteGroep.volume === 8, `volume telt op, was: ${eersteGroep.volume}`);
    assert(eersteGroep.tijd === 0, 'een groep draagt de tijd van zijn eerste candle');
    const laatsteGroep = vijftig[vijftig.length - 1];
    assert(laatsteGroep.close === 399.2, 'de laatste groep eindigt op de nieuwste slotkoers');

    // Niet deelbaar: 91 candles naar hooguit 50 geeft groepen van 2, met één losse candle vooraan.
    const negentigEen = Array.from({ length: 91 }, (_, i) => c(i, i + 1, i - 1, i + 0.5, i));
    const gebundeld = bundelCandles(negentigEen, 50);
    assert(gebundeld.length === 46, `91 in groepen van 2 geeft 46, was: ${gebundeld.length}`);
    assert(gebundeld[0].open === 0 && gebundeld[0].close === 0.5,
      'de korte groep valt aan het begin, niet aan het eind');
    const nieuwste = gebundeld[gebundeld.length - 1];
    assert(nieuwste.open === 89 && nieuwste.close === 90.5 && nieuwste.high === 91 && nieuwste.low === 88,
      'de nieuwste groep bevat de laatste twee candles compleet');
    // Elke candle hoort in precies één groep: de slotkoersen van de groepen komen terug in de reeks.
    assert(gebundeld.every(g => negentigEen.some(o => o.close === g.close)),
      'elke slotkoers van een groep is een echte slotkoers');

    // Een onzinnige grens laat de functie niet vastlopen.
    assert(bundelCandles(vierhonderd, 0).length === 1, 'hooguit 0 wordt hooguit 1');
  });
});
