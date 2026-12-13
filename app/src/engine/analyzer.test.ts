import { describe, it } from 'vitest';
import { assert } from '../testHulp';
import { Candle } from './types';
import { poortOpen } from './marktklimaat';
import { LABEL_KOOP_BEWEZEN, LABEL_STERK_BEWEZEN } from './drempels';
import {SWING_PERIODE, stopAfstandStructuur, SPARKLINE_DAGEN_MARKT, scoorCandles, splitsLopendeDag, metPlan, metLabels} from './analyzer';

// Omgezet uit het self-check-blok dat onderaan analyzer.ts stond (draaide alleen met `npx tsx` en brak nergens op af).
describe('analyzer', () => {
  it('zelfcontrole', () => {
    const DAG_MS = 86_400_000;
    // Vlakke candles met een duidelijke swing-low en swing-high in het laatste venster, zodat de
    // structuurstop iets te pakken heeft dat niet op de ATR-clamp landt.
    const bouw = (n: number): Candle[] =>
      Array.from({ length: n }, (_, i) => ({ open: 100, high: 101, low: 99, close: 100, volume: 1000 + i }));

    const c = bouw(80);
    c[75] = { open: 100, high: 104, low: 96, close: 100, volume: 1000 }; // swing binnen SWING_PERIODE

    const atr = 2;
    const risicoLong = stopAfstandStructuur(c, 100, atr);
    // Meet naar de low van 96, min een buffertje.
    assert(Math.abs(risicoLong - (100 - (96 - 0.1 * atr))) < 1e-9, `long-afstand klopt niet: ${risicoLong}`);

    const lang = scoorCandles('TEST', c, 'Binance');
    assert(lang !== null, 'de testcandles horen een uitkomst te geven');
    assert(lang !== null && lang.sparkline?.length === SPARKLINE_DAGEN_MARKT + 1
      && lang.sparkline[SPARKLINE_DAGEN_MARKT] === c[c.length - 1].close,
      'sparkline hoort de laatste 31 closes te zijn, de nieuwste achteraan');
    assert(lang !== null && lang.stopLoss < lang.entry && lang.takeProfit > lang.entry,
      'de long-niveaus mogen niet veranderd zijn');
    // 4-uurs candles van de fallback mogen nooit als 30 dagen getoond worden.
    const fallback = scoorCandles('TEST', c, 'CoinGecko (fallback)');
    assert(fallback !== null && fallback.sparkline === undefined,
      'bij de CoinGecko-fallback hoort er geen sparkline te zijn');

    assert(poortOpen(null) === true, 'zonder klimaat hoort de koop-poort juist open te blijven');

    // metPlan: stop 3x ATR onder de koers van nu, doel op 3R; de score blijft die van de candles.
    const metNu = metPlan(lang!, 110);
    assert(metNu.prijs === 110 && metNu.entry === 110 && metNu.rr === 3 && metNu.voldoetAanRR
      && Math.abs(110 - metNu.stopLoss - 3 * lang!.atr) < 1e-9 && Math.abs(metNu.takeProfit - 110 - 9 * lang!.atr) < 1e-9,
      `metPlan klopt niet: ${JSON.stringify({ s: metNu.stopLoss, d: metNu.takeProfit })}`);
    assert(metNu.score === lang!.score && metNu.sparkline?.length === SPARKLINE_DAGEN_MARKT + 1
      && metNu.sparkline[SPARKLINE_DAGEN_MARKT] === 110, 'score blijft, de grafiek eindigt op de koers van nu');
    assert(metPlan(lang!, null).prijs === lang!.prijs, 'zonder koers van nu telt het laatste slot');

    // metLabels: het ruwe signaal volgt score en poort; wat getoond wordt volgt de schakelaars.
    const sterk = { ...lang!, score: 80, highConviction: true };
    const open = metLabels(sterk, true);
    assert(open.ruwSignaal === 'KOOP' && open.ruwHighConviction === true, 'score 80 met de poort open is een ruw koopsignaal');
    assert(open.signaal === (LABEL_KOOP_BEWEZEN ? 'KOOP' : 'WATCH'), 'het getoonde signaal volgt LABEL_KOOP_BEWEZEN');
    assert(open.highConviction === (LABEL_KOOP_BEWEZEN && LABEL_STERK_BEWEZEN), 'BEVESTIGD volgt LABEL_STERK_BEWEZEN');
    const dicht = metLabels(sterk, false);
    assert(dicht.ruwSignaal === 'WATCH' && dicht.signaal === 'WATCH' && !dicht.highConviction && !dicht.ruwHighConviction,
      'met de poort dicht is er geen signaal, ook geen ruw');
    assert(metLabels({ ...sterk, score: 40 }, true).ruwSignaal === 'WATCH', 'onder de drempel geen ruw signaal');
    assert(metLabels({ ...sterk, bron: 'CoinGecko (fallback)' }, true).ruwSignaal === 'WATCH', 'op vier-uurs candles geen ruw signaal');

    // splitsLopendeDag: een candle die minder dan een dag oud is loopt nog.
    const dagen = bouw(60).map((x, i) => ({ ...x, tijd: i * DAG_MS }));
    const g = splitsLopendeDag(dagen, 59 * DAG_MS + 3_600_000);
    assert(g.gesloten.length === 59 && g.prijsNu === dagen[59].close, 'de lopende dag hoort eraf te gaan');
    assert(splitsLopendeDag(dagen, 61 * DAG_MS).gesloten.length === 60, 'zonder lopende dag blijft alles staan');
  });
});
