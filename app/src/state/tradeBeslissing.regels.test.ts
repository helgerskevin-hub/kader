// Regels van tradeBeslissing.ts (de beslislogica achter de trade-meldingen), zie docs/testregels.md (TB).
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import type { PortfolioTrade } from './portfolioTypes';
import type { Prijsalert } from './prijsalerts';
import type { Candle, Trade } from '../engine/types';
import { rekenTrailingStop } from './afbouw';
import {
  leesTijdstip, cooldownLoopt, scanMag, leesSuppressie, sleutelVoor, magSturen, teVersturen, snoei,
  levendeSleutels, verhuisAfbouwSuppressie, verwerkVerstuurd, openTeBeoordelen, tradeTeBeoordelen,
  mandjeTeBeoordelen, stopMelding, mandjeMelding, koopMeldingen, afbouwMeldingen, bundel, updatesTitel,
  alertsTitel, alertMeldingen, markeerAfgegaan, nieuwLog, schoonLog, type Melding, type MeldingLogEntry,
} from './tradeBeslissing';

const UUR = 60 * 60 * 1000;
const DAG = 24 * UUR;
const NU = Date.UTC(2026, 11, 13, 12, 0, 0);

function trade(over: Partial<PortfolioTrade> = {}): PortfolioTrade {
  return {
    id: 't1', symbool: 'BTC', naam: 'Bitcoin', entryPrijs: 100, stopLoss: 90, takeProfit: 130,
    rr: 3, datum: '1 dec 2026', status: 'open', ...over,
  };
}

function marktTrade(over: Partial<Trade> = {}): Trade {
  return {
    symbool: 'ETH', bron: 'Binance', prijs: 50, entry: 50, entryLaag: 49, entryHoog: 51, stopLoss: 45,
    takeProfit: 65, rr: 3, atr: 2, rsi: 55, ema20: 48, ema50: 47, macdBullish: true, volumeRatio: 1.5,
    score: 80, redenen: [], signaal: 'KOOP', highConviction: true, voldoetAanRR: true, profiel: 'momentum',
    ...over,
  } as Trade;
}

const melding = (sleutel: string, titel = sleutel): Melding => ({ sleutel, titel, tekst: `tekst ${titel}`, doel: { soort: 'markt' } });

// Dagcandles die allemaal afgesloten zijn (de laatste sloot een dag voor NU), met de laagste low
// van de laatste 20 op `laagste` en de laatste close op `slot`.
function dagCandles(laagste: number, slot: number, aantal = 25): Candle[] {
  return Array.from({ length: aantal }, (_, i) => ({
    tijd: NU - (aantal - i + 1) * DAG,
    open: slot, high: slot + 5, low: i === aantal - 3 ? laagste : laagste + 10, close: slot, volume: 1,
  })) as Candle[];
}

const ONBRUIKBAAR = [NaN, Infinity, -Infinity, 0, -1];
// Het optrekken staat in productie uit (STOP_OPTREKKEN_BEWEZEN); de regels gelden voor het voorstel
// zelf, dus de tests geven de echte berekening mee.
const voorsteller = rekenTrailingStop;

describe('tradeBeslissing: tijd en remmen', () => {
  it('TB1: een opgeslagen tijdstip dat geen eindig getal is telt als lang geleden (0)', () => {
    expect(leesTijdstip('1234')).toBe(1234);
    for (const kapot of ['kapot', 'NaN', 'Infinity', '-Infinity', '1e999']) expect(leesTijdstip(kapot)).toBe(0);
    fc.assert(fc.property(fc.double({ noNaN: true, noDefaultInfinity: true }), (w) => {
      expect(leesTijdstip(String(w)) === w).toBe(true);
    }));
  });

  it('TB2: binnen een uur na de vorige melding loopt de rem, vanaf precies een uur niet meer; de scan mag vanaf precies een uur', () => {
    expect(cooldownLoopt(NU, NU - UUR + 1)).toBe(true);
    expect(cooldownLoopt(NU, NU - UUR)).toBe(false);
    expect(cooldownLoopt(NU, 0)).toBe(false);
    expect(scanMag(NU, NU - UUR + 1)).toBe(false);
    expect(scanMag(NU, NU - UUR)).toBe(true);
    expect(scanMag(NU, 0)).toBe(true);
    fc.assert(fc.property(fc.integer({ min: 0, max: 10 * UUR }), (geleden) => {
      expect(cooldownLoopt(NU, NU - geleden)).toBe(geleden < UUR);
      expect(scanMag(NU, NU - geleden)).toBe(geleden >= UUR);
    }));
  });
});

describe('tradeBeslissing: suppressie', () => {
  it('TB3: dezelfde melding hooguit eens per zes uur; precies zes uur is nog te vroeg, een onbekende melding mag altijd', () => {
    const s = sleutelVoor('t1', 'trekStopAan');
    expect(s).toBe('t1:trekStopAan');
    expect(magSturen({}, s, NU)).toBe(true);
    expect(magSturen({ [s]: NU - 6 * UUR }, s, NU)).toBe(false);
    expect(magSturen({ [s]: NU - 6 * UUR - 1 }, s, NU)).toBe(true);
    expect(magSturen({ anders: NU }, s, NU)).toBe(true);
    fc.assert(fc.property(fc.integer({ min: 0, max: 20 * UUR }), (geleden) => {
      expect(magSturen({ [s]: NU - geleden }, s, NU)).toBe(geleden > 6 * UUR);
    }));
    const kandidaten = [melding('a'), melding('b'), melding('c')];
    expect(teVersturen(kandidaten, { a: NU - UUR, c: NU - 7 * UUR }, NU).map(m => m.sleutel)).toEqual(['b', 'c']);
  });

  it('TB4: een oude regel ({tijd, niveau}) telt als zijn tijdstip, al het andere dat geen getal is als niets bekend', () => {
    expect(leesSuppressie(null)).toEqual({});
    expect(leesSuppressie({
      getal: 5, oud: { tijd: 7, niveau: 3 }, leeg: null, ontbreekt: undefined, tekst: 'x', tijdTekst: { tijd: '7' }, zonder: {}, waar: true,
    })).toEqual({ getal: 5, oud: 7 });
  });

  it('TB5: snoei houdt een regel zolang zijn trade open is of hij binnen zes uur valt, en elke open trade heeft drie levende sleutels', () => {
    const levend = levendeSleutels([trade({ id: 'a' }), trade({ id: 'b' })]);
    expect([...levend].sort()).toEqual(['a:afbouwen', 'a:mandjeStop', 'a:trekStopAan', 'b:afbouwen', 'b:mandjeStop', 'b:trekStopAan']);
    expect(snoei({
      'a:trekStopAan': NU - 10 * DAG, 'weg:trekStopAan': NU - 6 * UUR - 1, 'grens:x': NU - 6 * UUR, 'vers:x': NU,
    }, levend, NU)).toEqual({ 'a:trekStopAan': NU - 10 * DAG, 'grens:x': NU - 6 * UUR, 'vers:x': NU });
    fc.assert(fc.property(fc.dictionary(fc.stringMatching(/^[a-z]{1,6}$/), fc.integer({ min: 0, max: 20 * UUR })), (geledenPer) => {
      const state = Object.fromEntries(Object.entries(geledenPer).map(([k, g]) => [k, NU - g]));
      const uit = snoei(state, new Set(), NU);
      for (const [k, g] of Object.entries(geledenPer)) expect(Object.hasOwn(uit, k)).toBe(g <= 6 * UUR);
    }));
  });

  it('TB6: afbouwen heeft geen tijdvenster: oude afbouwregels en verstuurde afbouwmeldingen gaan naar de gemeld-lijst, de rest krijgt nu', () => {
    const state = { 'a:afbouwen': 1, 'a:trekStopAan': 2, 'b:afbouwen': 3 };
    const uit = verhuisAfbouwSuppressie(state, ['c']);
    expect(uit.state).toEqual({ 'a:trekStopAan': 2 });
    expect([...uit.afbouwGemeld].sort()).toEqual(['a', 'b', 'c']);
    expect(state).toEqual({ 'a:afbouwen': 1, 'a:trekStopAan': 2, 'b:afbouwen': 3 });

    const voor = { oud: 1 };
    const na = verwerkVerstuurd(voor, [melding('x:afbouwen'), melding('y:mandjeStop'), melding('ETH:sterkeKoop')], NU);
    expect(na.state).toEqual({ oud: 1, 'y:mandjeStop': NU, 'ETH:sterkeKoop': NU });
    expect(na.afbouwVerstuurd).toEqual(['x']);
    expect(voor).toEqual({ oud: 1 });
  });
});

describe('tradeBeslissing: welke trades', () => {
  it('TB7: alleen open trades, en geen eToro-positie waarvan de sluiting al gemeld is (een handmatige met hetzelfde id wel)', () => {
    const gesloten = new Set<number | string>(['real:7', 8]);
    const alle = [
      trade({ id: 'open' }),
      trade({ id: 'dicht', status: 'gewonnen' }),
      trade({ id: 'etoro7', bron: 'etoro', etoroPositionID: 7 }),
      trade({ id: 'demo7', bron: 'etoro', etoroPositionID: 7, etoroOmgeving: 'demo' }),
      trade({ id: 'oud8', bron: 'etoro', etoroPositionID: 8, etoroOmgeving: 'demo' }),
      trade({ id: 'hand7', etoroPositionID: 7 }),
    ];
    expect(openTeBeoordelen(alle, gesloten).map(t => t.id)).toEqual(['open', 'demo7', 'hand7']);
  });

  it('TB8: alleen een trade met entry, stop en doel als eindige getallen boven nul, en stop < entry < doel, wordt beoordeeld', () => {
    expect(tradeTeBeoordelen(trade())).toBe(true);
    for (const slecht of ONBRUIKBAAR) {
      expect(tradeTeBeoordelen(trade({ stopLoss: slecht }))).toBe(false);
      expect(tradeTeBeoordelen(trade({ entryPrijs: slecht }))).toBe(false);
      expect(tradeTeBeoordelen(trade({ takeProfit: slecht }))).toBe(false);
    }
    expect(tradeTeBeoordelen(trade({ stopLoss: 100 }))).toBe(false);
    expect(tradeTeBeoordelen(trade({ takeProfit: 100 }))).toBe(false);
    const getal = fc.oneof(fc.double(), fc.constantFrom(NaN, Infinity, -Infinity, 0));
    fc.assert(fc.property(getal, getal, getal, (entryPrijs, stopLoss, takeProfit) => {
      const t = trade({ entryPrijs, stopLoss, takeProfit });
      const geldig = [entryPrijs, stopLoss, takeProfit].every(w => Number.isFinite(w) && w > 0)
        && stopLoss < entryPrijs && entryPrijs < takeProfit;
      expect(tradeTeBeoordelen(t)).toBe(geldig);
    }));
    // Een mandje-trade heeft geen doel nodig, alleen een stop boven nul.
    expect(mandjeTeBeoordelen(trade({ takeProfit: 0 }))).toBe(true);
    for (const slecht of [NaN, 0, -1]) expect(mandjeTeBeoordelen(trade({ stopLoss: slecht }))).toBe(false);
  });
});

describe('tradeBeslissing: stop aantrekken', () => {
  const vlak = [2, 1];
  const stijgt = [1, 2];

  it('TB9: een trade die de vormcontrole niet haalt, of een koers die geen getal boven nul is, geeft nooit een stopmelding', () => {
    const markt = { koers: 150, atr: 2, histogram: vlak };
    expect(stopMelding(trade(), markt, voorsteller)).toHaveLength(1);
    for (const slecht of ONBRUIKBAAR) {
      expect(stopMelding(trade({ stopLoss: slecht }), markt, voorsteller)).toEqual([]);
      expect(stopMelding(trade({ takeProfit: slecht }), markt, voorsteller)).toEqual([]);
      expect(stopMelding(trade({ entryPrijs: slecht }), markt, voorsteller)).toEqual([]);
      // Ook een voorsteller die toch een niveau noemt, krijgt geen kans.
      expect(stopMelding(trade(), { ...markt, koers: slecht }, () => 120)).toEqual([]);
    }
  });

  it('TB10: alleen in winst, en dan bij minstens 1R of afvlakkend momentum (gelijk telt als afvlakken), en alleen met een voorstel', () => {
    // 1R: 10 winst op 10 risico, ook met stijgend momentum.
    expect(stopMelding(trade(), { koers: 110, atr: 2, histogram: stijgt }, voorsteller)[0].titel).toBe('BTC: zet je winst vast');
    // Net onder 1R met stijgend momentum: niets.
    expect(stopMelding(trade(), { koers: 109.99, atr: 2, histogram: stijgt }, voorsteller)).toEqual([]);
    // Onder 1R, momentum vlak of gelijk: wel.
    expect(stopMelding(trade(), { koers: 105, atr: 2, histogram: vlak }, voorsteller)[0].titel).toBe('BTC: momentum vlakt af');
    expect(stopMelding(trade(), { koers: 105, atr: 2, histogram: [3, 1, 1] }, voorsteller)).toHaveLength(1);
    // Alleen de laatste twee punten tellen.
    expect(stopMelding(trade(), { koers: 105, atr: 2, histogram: [9, 1, 2] }, voorsteller)).toEqual([]);
    // Niet in winst: nooit, ook niet met een voorsteller die een niveau noemt.
    expect(stopMelding(trade(), { koers: 100, atr: 2, histogram: vlak }, () => 95)).toEqual([]);
    expect(stopMelding(trade(), { koers: 95, atr: 2, histogram: vlak }, () => 92)).toEqual([]);
    // Te weinig histogram, of geen voorstel: niets.
    expect(stopMelding(trade(), { koers: 150, atr: 2, histogram: [1] }, () => 120)).toEqual([]);
    expect(stopMelding(trade(), { koers: 150, atr: 2, histogram: vlak }, () => null)).toEqual([]);
    // De voorsteller krijgt de entry, de koers, de ATR en de huidige stop.
    const gezien: number[][] = [];
    stopMelding(trade({ stopLoss: 95, initieleStop: 90 }), { koers: 150, atr: 3, histogram: vlak }, (...a) => { gezien.push(a); return null; });
    expect(gezien).toEqual([[100, 150, 3, 95]]);
    // Met het optrekken uit (de standaard in productie) komt er niets.
    expect(stopMelding(trade(), { koers: 150, atr: 2, histogram: vlak })).toEqual([]);
  });

  it('TB10: de R rekent met de oorspronkelijke stop, en zonder bruikbare oorspronkelijke stop telt alleen het momentum', () => {
    // Huidige stop 99, oorspronkelijk 80: 15 winst is 0,75R, dus geen 1R.
    const t = trade({ stopLoss: 99, initieleStop: 80 });
    expect(stopMelding(t, { koers: 115, atr: 2, histogram: stijgt }, voorsteller)).toEqual([]);
    expect(stopMelding(t, { koers: 120, atr: 2, histogram: stijgt }, voorsteller)[0].tekst).toContain('Je staat 1,0R in winst');
    // Oorspronkelijke stop boven de instap: geen R, alleen momentum.
    const zonderR = trade({ initieleStop: 120 });
    expect(stopMelding(zonderR, { koers: 150, atr: 2, histogram: stijgt }, voorsteller)).toEqual([]);
    expect(stopMelding(zonderR, { koers: 150, atr: 2, histogram: vlak }, voorsteller)[0].titel).toBe('BTC: momentum vlakt af');
    // Ook een winst groter dan de hele instap telt dan niet als 1R.
    expect(stopMelding(zonderR, { koers: 250, atr: 2, histogram: stijgt }, voorsteller)).toEqual([]);
  });

  it('TB11: de melding noemt koers, huidige stop en voorstel; een eToro-trade krijgt het voorstel in het doel, een handmatige niet', () => {
    const [etoro] = stopMelding(trade({ bron: 'etoro' }), { koers: 115, atr: 2, histogram: stijgt }, voorsteller);
    expect(etoro).toEqual({
      sleutel: 't1:trekStopAan',
      doel: { soort: 'trade', tradeId: 't1', symbool: 'BTC', voorstelStop: 113 },
      titel: 'BTC: zet je winst vast',
      tekst: 'Je staat 1,5R in winst (koers $115.00). Overweeg je stop te verhogen van $90.000 naar $113.00, dan staat de winst tot daar vast. Tik om het voorstel te bekijken en te bevestigen.',
    });
    const [hand] = stopMelding(trade(), { koers: 105, atr: 2, histogram: vlak }, voorsteller);
    expect(hand).toEqual({
      sleutel: 't1:trekStopAan',
      doel: { soort: 'trade', tradeId: 't1', symbool: 'BTC' },
      titel: 'BTC: momentum vlakt af',
      tekst: 'Je staat in winst (koers $105.00), maar het momentum neemt af. Overweeg je stop te verhogen van $90.000 naar $103.00, dan staat de winst tot daar vast. Pas de stop aan via Aanpassen bij de trade.',
    });
  });

  it('TB11: een voorstel op de instapprijs heet break-even, een voorstel er net boven niet', () => {
    expect(stopMelding(trade(), { koers: 105, atr: 2, histogram: vlak }, () => 100)[0].tekst).toContain('naar $100.00, je instapprijs (break-even).');
    expect(stopMelding(trade(), { koers: 105, atr: 2, histogram: vlak }, () => 100 + 1e-10)[0].tekst).toContain('je instapprijs (break-even)');
    expect(stopMelding(trade(), { koers: 105, atr: 2, histogram: vlak }, () => 100.01)[0].tekst).toContain('dan staat de winst tot daar vast');
    expect(stopMelding(trade(), { koers: 105, atr: 2, histogram: vlak }, () => 99.99)[0].tekst).toContain('dan staat de winst tot daar vast');
    // Bij een coin van een fractie van een cent is een voorstel op het dubbele van de instap geen break-even.
    const klein = trade({ entryPrijs: 1e-9, stopLoss: 5e-10, takeProfit: 4e-9 });
    expect(stopMelding(klein, { koers: 3e-9, atr: 1e-10, histogram: vlak }, () => 2e-9)[0].tekst).toContain('dan staat de winst tot daar vast');
  });
});

describe('tradeBeslissing: mandje', () => {
  it('TB12: alleen op Binance-dagcandles; het voorstel is het laagste punt van de laatste 20 afgesloten dagen, alleen omhoog en onder de koers', () => {
    const [m] = mandjeMelding(trade({ bron: 'etoro' }), { candles: dagCandles(95, 120), bron: 'Binance' }, NU);
    expect(m).toEqual({
      sleutel: 't1:mandjeStop',
      doel: { soort: 'trade', tradeId: 't1', symbool: 'BTC', voorstelStop: 95 },
      titel: 'BTC: stop omhoog',
      tekst: 'Mandje-plan: zet je stop van $90.000 naar $95.000, het laagste punt van de laatste 20 dagen. Tik om te bekijken en te bevestigen.',
    });
    const [hand] = mandjeMelding(trade(), { candles: dagCandles(95, 120), bron: 'Binance' }, NU);
    expect(hand.doel).toEqual({ soort: 'trade', tradeId: 't1', symbool: 'BTC' });
    expect(hand.tekst).toMatch(/dagen\. Pas de stop aan via Aanpassen bij de trade\.$/);

    expect(mandjeMelding(trade(), { candles: dagCandles(95, 120), bron: 'CoinGecko' }, NU)).toEqual([]);
    expect(mandjeMelding(trade(), { candles: [], bron: 'Binance' }, NU)).toEqual([]);
    // Niet hoger dan de huidige stop: niets.
    expect(mandjeMelding(trade(), { candles: dagCandles(85, 120), bron: 'Binance' }, NU)).toEqual([]);
    // De koers is de close van de laatste candle: ligt die onder het voorstel, dan niets.
    const candles = dagCandles(95, 120);
    candles[candles.length - 1] = { ...candles[candles.length - 1], close: 94 };
    expect(mandjeMelding(trade(), { candles, bron: 'Binance' }, NU)).toEqual([]);
    // `nu` bepaalt welke candles afgesloten zijn: zolang de dag met de 95 nog loopt, telt hij niet.
    expect(mandjeMelding(trade(), { candles: dagCandles(95, 120), bron: 'Binance' }, NU - 3 * DAG)[0].doel)
      .toMatchObject({ tradeId: 't1' });
    expect(mandjeMelding(trade(), { candles: dagCandles(95, 120), bron: 'Binance' }, NU - 3 * DAG)[0].tekst).toContain('naar $95.000');
    expect(mandjeMelding(trade(), { candles: dagCandles(95, 120), bron: 'Binance' }, NU - 3 * DAG - 1)[0].tekst).toContain('naar $105.00');
  });
});

describe('tradeBeslissing: marktronde', () => {
  it('TB13: alleen high conviction met KOOP, niet in een coin met een open positie, hooguit drie in de volgorde van de scan', () => {
    const scan = [
      marktTrade({ symbool: 'A' }),
      marktTrade({ symbool: 'B', highConviction: false }),
      marktTrade({ symbool: 'C', signaal: 'WATCH' }),
      marktTrade({ symbool: 'BTC' }),
      marktTrade({ symbool: 'D' }),
      marktTrade({ symbool: 'E' }),
      marktTrade({ symbool: 'F' }),
    ];
    expect(koopMeldingen(scan, [trade()]).map(m => m.sleutel)).toEqual(['A:sterkeKoop', 'D:sterkeKoop', 'E:sterkeKoop']);
    expect(koopMeldingen([marktTrade()], [])).toEqual([{
      sleutel: 'ETH:sterkeKoop',
      doel: { soort: 'coin', symbool: 'ETH' },
      titel: 'Sterk koopsignaal: ETH',
      tekst: 'ETH scoort 80 van de 100. Trend, MACD en volume staan mee. Entry $50.000, stop $45.000, doel $65.000.',
    }]);
    const symbool = fc.constantFrom('A', 'B', 'C', 'D', 'E', 'BTC');
    fc.assert(fc.property(
      fc.array(fc.record({ symbool, highConviction: fc.boolean(), signaal: fc.constantFrom('KOOP', 'WATCH') })),
      fc.array(symbool),
      (ruw, openSymbolen) => {
        const uit = koopMeldingen(ruw.map(r => marktTrade(r as Partial<Trade>)), openSymbolen.map(s => trade({ symbool: s })));
        expect(uit.length).toBeLessThanOrEqual(3);
        for (const m of uit) expect(openSymbolen).not.toContain((m.doel as { symbool: string }).symbool);
      },
    ));
  });

  it('TB13: een koopsignaal met een entry, stop of doel dat geen eindig getal boven nul is, of in de verkeerde volgorde staat, wordt nooit gemeld', () => {
    expect(koopMeldingen([marktTrade()], [])).toHaveLength(1);
    for (const slecht of ONBRUIKBAAR) {
      expect(koopMeldingen([marktTrade({ entry: slecht })], [])).toEqual([]);
      expect(koopMeldingen([marktTrade({ stopLoss: slecht })], [])).toEqual([]);
      expect(koopMeldingen([marktTrade({ takeProfit: slecht })], [])).toEqual([]);
    }
    expect(koopMeldingen([marktTrade({ stopLoss: 50 })], [])).toEqual([]);
    expect(koopMeldingen([marktTrade({ takeProfit: 50 })], [])).toEqual([]);
    // Een kapot signaal neemt geen plek van een goed signaal in.
    const scan = [marktTrade({ symbool: 'X', entry: NaN }), ...['A', 'B', 'C'].map(s => marktTrade({ symbool: s }))];
    expect(koopMeldingen(scan, []).map(m => m.sleutel)).toEqual(['A:sterkeKoop', 'B:sterkeKoop', 'C:sterkeKoop']);
  });

  it('TB14: alleen het niveau afbouwen geeft een melding, niet als hij al gemeld is; herstel telt alleen voor beoordeelde trades zonder afbouwadvies', () => {
    const zwak = marktTrade({ symbool: 'BTC', prijs: 110, ema50: 120 });
    const uit = afbouwMeldingen([trade()], [zwak], 'ongunstig', new Set());
    expect(uit).toEqual({
      meldingen: [{
        sleutel: 't1:afbouwen',
        doel: { soort: 'trade', tradeId: 't1', symbool: 'BTC' },
        titel: 'BTC: winst beschermen',
        tekst: 'BTC staat in winst maar is onder zijn 50-daags gemiddelde gezakt, in een dalende markt. Overweeg (deels) winst te nemen.',
      }],
      hersteld: [],
    });
    expect(afbouwMeldingen([trade()], [zwak], 'ongunstig', new Set(['t1']))).toEqual({ meldingen: [], hersteld: [] });
    // Ander niveau (letOp, houden of geen advies): herstel.
    expect(afbouwMeldingen([trade()], [zwak], 'gunstig', new Set(['t1']))).toEqual({ meldingen: [], hersteld: ['t1'] });
    expect(afbouwMeldingen([trade()], [marktTrade({ symbool: 'BTC', prijs: 130, ema50: 120 })], 'ongunstig', new Set()))
      .toEqual({ meldingen: [], hersteld: ['t1'] });
    // Zonder marktdata of met een koers die geen eindig getal is: niet beoordeeld, dus geen herstel.
    expect(afbouwMeldingen([trade()], [marktTrade({ symbool: 'ETH' })], 'ongunstig', new Set())).toEqual({ meldingen: [], hersteld: [] });
    for (const prijs of [NaN, Infinity]) {
      expect(afbouwMeldingen([trade()], [marktTrade({ symbool: 'BTC', prijs, ema50: 120 })], 'ongunstig', new Set()))
        .toEqual({ meldingen: [], hersteld: [] });
    }
  });

  it('TB14: een open trade met een stop of doel dat geen eindig getal boven nul is, krijgt nooit een afbouwmelding', () => {
    const markt = [marktTrade({ symbool: 'BTC', prijs: 110, ema50: 120 })];
    expect(afbouwMeldingen([trade()], markt, 'ongunstig', new Set()).meldingen).toHaveLength(1);
    for (const slecht of ONBRUIKBAAR) {
      expect(afbouwMeldingen([trade({ entryPrijs: slecht })], markt, 'ongunstig', new Set()).meldingen).toEqual([]);
      expect(afbouwMeldingen([trade({ stopLoss: slecht })], markt, 'ongunstig', new Set()).meldingen).toEqual([]);
      expect(afbouwMeldingen([trade({ takeProfit: slecht })], markt, 'ongunstig', new Set()).meldingen).toEqual([]);
    }
  });

  it('TB14: een stop op of boven de entry, of een doel op of onder de entry, geeft geen afbouwmelding', () => {
    const markt = [marktTrade({ symbool: 'BTC', prijs: 110, ema50: 120 })];
    for (const stopLoss of [100, 105]) {
      expect(afbouwMeldingen([trade({ stopLoss })], markt, 'ongunstig', new Set()).meldingen).toEqual([]);
    }
    for (const takeProfit of [100, 95]) {
      expect(afbouwMeldingen([trade({ takeProfit })], markt, 'ongunstig', new Set()).meldingen).toEqual([]);
    }
    // Net binnen de vorm blijft het wel een melding.
    expect(afbouwMeldingen([trade({ stopLoss: 99 })], markt, 'ongunstig', new Set()).meldingen).toHaveLength(1);
    expect(afbouwMeldingen([trade({ takeProfit: 101 })], markt, 'ongunstig', new Set()).meldingen).toHaveLength(1);
  });
});

describe('tradeBeslissing: bundelen, prijsalerts en log', () => {
  it('TB15: een enkele melding houdt titel, tekst en doel; meer worden een bundel met de titels en zonder doel; niets geeft niets', () => {
    expect(bundel([], updatesTitel)).toBeNull();
    expect(bundel([melding('a', 'Een')], updatesTitel)).toEqual({ titel: 'Een', tekst: 'tekst Een', doel: { soort: 'markt' } });
    expect(bundel([melding('a', 'Een'), melding('b', 'Twee')], updatesTitel))
      .toEqual({ titel: 'Kader heeft 2 updates voor je', tekst: 'Een, Twee. Open de app voor details.' });
    expect(bundel([melding('a', 'Een'), melding('b', 'Twee'), melding('c', 'Drie')], alertsTitel)?.titel).toBe('3 prijsalerts geraakt');
    fc.assert(fc.property(fc.array(fc.string(), { minLength: 2, maxLength: 8 }), (titels) => {
      const uit = bundel(titels.map((t, i) => melding(String(i), t)), updatesTitel)!;
      expect(uit.titel).toBe(`Kader heeft ${titels.length} updates voor je`);
      expect(uit.doel).toBeUndefined();
    }));
  });

  it('TB16: een geraakte alert meldt richting, niveau en koers; alleen geraakte alerts gaan af, met tijd en koers', () => {
    const boven: Prijsalert = { id: 'a1', symbool: 'BTC', prijs: 100, richting: 'boven', aangemaakt: 1 };
    const onder: Prijsalert = { id: 'a2', symbool: 'ETH', prijs: 10, richting: 'onder', aangemaakt: 1 };
    expect(alertMeldingen([{ alert: boven, koers: 101 }, { alert: onder, koers: 9 }])).toEqual([
      { sleutel: 'alert:a1', doel: { soort: 'coin', symbool: 'BTC' }, titel: 'BTC boven $100.00', tekst: 'Je prijsalert is geraakt: BTC staat op $101.00.' },
      { sleutel: 'alert:a2', doel: { soort: 'coin', symbool: 'ETH' }, titel: 'ETH onder $10.000', tekst: 'Je prijsalert is geraakt: ETH staat op $9.000.' },
    ]);
    expect(markeerAfgegaan([boven, onder], [{ alert: boven, koers: 101 }], NU)).toEqual([
      { ...boven, afgegaanOp: NU, afgegaanBij: 101 },
      onder,
    ]);
  });

  it('TB17: het log zet de nieuwste meldingen voorop en houdt er hooguit 50; een onleesbaar doel valt weg, de regel blijft', () => {
    const bestaand: MeldingLogEntry[] = Array.from({ length: 49 }, (_, i) => ({ tijd: 1, titel: `oud${i}`, tekst: 'x' }));
    const log = nieuwLog([melding('a', 'Een'), melding('b', 'Twee')], bestaand, NU);
    expect(log).toHaveLength(50);
    expect(log.slice(0, 3)).toEqual([
      { tijd: NU, titel: 'Een', tekst: 'tekst Een', doel: { soort: 'markt' } },
      { tijd: NU, titel: 'Twee', tekst: 'tekst Twee', doel: { soort: 'markt' } },
      { tijd: 1, titel: 'oud0', tekst: 'x' },
    ]);
    expect(log[49].titel).toBe('oud47');
    fc.assert(fc.property(fc.nat(60), fc.nat(60), (nieuw, oud) => {
      const uit = nieuwLog(Array.from({ length: nieuw }, (_, i) => melding(String(i))), Array.from({ length: oud }, () => bestaand[0]), NU);
      expect(uit.length).toBe(Math.min(50, nieuw + oud));
    }));
    expect(schoonLog([
      { tijd: 1, titel: 'a', tekst: 'x', doel: { soort: 'coin', symbool: 'BTC' } },
      { tijd: 2, titel: 'b', tekst: 'y', doel: { soort: 'onzin' } as unknown },
      { tijd: 3, titel: 'c', tekst: 'z' },
    ] as (MeldingLogEntry & { doel?: unknown })[])).toEqual([
      { tijd: 1, titel: 'a', tekst: 'x', doel: { soort: 'coin', symbool: 'BTC' } },
      { tijd: 2, titel: 'b', tekst: 'y' },
      { tijd: 3, titel: 'c', tekst: 'z' },
    ]);
  });
});
