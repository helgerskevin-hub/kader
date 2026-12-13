import { describe, it } from 'vitest';
import { assert } from '../testHulp';
import { RanglijstRij, TraderPositie, alsPct, isCryptoTrader, haaltDrempels, waaromBuiten, ontbreektVoorDrempels, beoordeelRij, directePosities, nieuwePosities, verdwenenPosities, cumulatiefRendement, btcVergelijking, OVERIGE_CRYPTO, BUITEN_KADER, traderVerdeling, beoordeelCopyTrade, copyNiveaus, MAX_CSL, MIN_CSL, toetsAllesKopieren, begrensCsl, copyReferentie, TrackrecordTrade, trackrecordPct, vatTrackrecordSamen } from './copyTrading';

// Omgezet uit het self-check-blok dat onderaan copyTrading.ts stond (draaide alleen met `npx tsx`, brak nergens op af).
describe('copyTrading', () => {
  it('zelfcontrole', () => {
    let missers = 0;
    const check = (voorwaarde: boolean, tekst: string) => {
      if (!voorwaarde) {
        missers++;
        console.error(`MIS: ${tekst}`);
      }
    };

    // alsPct leest fractie en procent.
    check(alsPct(0.25) === 25, 'een fractie wordt procent');
    check(alsPct(25) === 25, 'een procent blijft procent');
    check(alsPct(-0.3) === -30, 'een negatieve fractie wordt negatief procent');
    check(alsPct(undefined) === null, 'een ontbrekend veld is null, geen 0');

    // Drempels.
    check(haaltDrempels({ cid: 1, username: 'a', riskScore: 6, weeksSinceRegistration: 60 }), 'risico 6 en een jaar actief mag');
    check(!haaltDrempels({ cid: 1, username: 'a', riskScore: 7 }), 'risico 7 is te wild');
    check(!haaltDrempels({ cid: 1, username: 'a', weeksSinceRegistration: 20 }), 'minder dan een jaar actief valt af');
    check(!haaltDrempels({ cid: 1, username: 'a', type: 'smart-portfolio' }), 'een Smart Portfolio is geen trader');

    // Crypto-herkenning.
    check(isCryptoTrader({ cid: 1, username: 'a', topTradedInstrumentId: 100000 }, new Set([10]), new Set([100000])),
      'meest verhandeld BTC maakt een crypto-trader');
    check(isCryptoTrader({ cid: 1, username: 'a', topTradedAssetClassId: 10 }, new Set([10]), new Set()),
      'assetclass crypto telt');
    check(!isCryptoTrader({ cid: 1, username: 'a', topTradedAssetClassId: 5 }, new Set([10]), new Set()),
      'aandelen-trader valt af');
    check(isCryptoTrader({ cid: 1, username: 'a', topTradedAssetClassId: 5 }, null, new Set()),
      'zonder crypto-klassen geen filter');

    // Score.
    {
      const goed = beoordeelRij({
        cid: 1, username: 'rustig', gain: 0.35, riskScore: 3, peakToValley: -0.12,
        profitableMonthsPct: 75, topTradedInstrumentPct: 25, highLeveragePct: 0,
      });
      check(goed.oordeel === 'KOPIEER', `rustige winnaar hoort KOPIEER, was ${goed.oordeel} (${goed.score})`);
      const gok = beoordeelRij({
        cid: 2, username: 'gok', gain: 2.5, riskScore: 6, peakToValley: -0.55,
        profitableMonthsPct: 42, topTradedInstrumentPct: 90, highLeveragePct: 60,
      });
      check(gok.oordeel === 'VERMIJD', `grote winst met grote daling hoort VERMIJD, was ${gok.oordeel} (${gok.score})`);
      check(gok.score < goed.score, 'de gokker scoort lager dan de rustige trader');
      check(goed.csl >= 20 && goed.csl <= 40, 'Copy Stop Loss bij KOPIEER tussen 20 en 40');
    }

    // Nieuwe en verdwenen posities.
    {
      const p = (id: number, extra: Partial<TraderPositie> = {}): TraderPositie =>
        ({ positionId: id, instrumentId: 100000, openRate: 100, isBuy: true, ...extra });
      const huidig = directePosities({ positions: [p(1), p(2), p(3, { parentPositionId: 9 }), p(4, { socialTradeId: 5 })] });
      check(huidig.length === 2, 'gekopieerde posities van de trader tellen niet mee');
      check(nieuwePosities([1], huidig).map(x => x.positionId).join() === '2', 'positie 2 is nieuw');
      check(verdwenenPosities([1, 2, 7], huidig).join() === '7', 'positie 7 is gesloten');
      check(directePosities(null).length === 0, 'geen portfolio is geen posities');
    }

    // Te laat, onder de stop, short.
    {
      const positie: TraderPositie = { positionId: 1, instrumentId: 1, openRate: 100, isBuy: true };
      check(beoordeelCopyTrade({ positie, symbool: 'BTC', koers: 101.5, stop: 95, gesloten: false }).soort === 'kopieerbaar', '1,5% hoger mag');
      check(beoordeelCopyTrade({ positie, symbool: 'BTC', koers: 103, stop: 95, gesloten: false }).soort === 'te-laat', '3% hoger is te laat');
      check(beoordeelCopyTrade({ positie, symbool: 'BTC', koers: 94, stop: 95, gesloten: false }).soort === 'onder-stop', 'onder de stop');
      check(beoordeelCopyTrade({ positie: { ...positie, isBuy: false }, symbool: 'BTC', koers: 100, stop: null, gesloten: false }).soort === 'short', 'short');
      check(beoordeelCopyTrade({ positie, symbool: null, koers: 100, stop: null, gesloten: false }).soort === 'buiten-kader', 'onbekende coin');
      check(beoordeelCopyTrade({ positie, symbool: 'BTC', koers: 100, stop: null, gesloten: true }).soort === 'gesloten', 'al gesloten gaat voor');
      check(beoordeelCopyTrade({ positie, symbool: 'BTC', koers: null, stop: null, gesloten: false }).soort === 'kopieerbaar', 'zonder koers mag de sheet beslissen');
    }

    // Niveaus.
    {
      const positie: TraderPositie = { positionId: 1, instrumentId: 1, openRate: 100, isBuy: true, stopLossRate: 90, takeProfitRate: 130 };
      const a = copyNiveaus({ positie, factor: 1, koers: 101, kaderStop: 95, kaderDoel: 120 });
      check(a.stop === 90 && a.stopVan === 'trader' && a.doel === 130 && a.doelVan === 'trader', 'niveaus van de trader gaan voor');
      const b = copyNiveaus({ positie: { ...positie, stopLossRate: 0.0000001, takeProfitRate: undefined }, factor: 1, koers: 101, kaderStop: 95, kaderDoel: 120 });
      check(b.stop === 95 && b.stopVan === 'kader' && b.doel === 120 && b.doelVan === 'kader', 'onzinstop van eToro valt terug op Kader');
      const c = copyNiveaus({ positie: { ...positie, stopLossRate: 105 }, factor: 1, koers: 101, kaderStop: null, kaderDoel: null });
      check(c.stop === null, 'een stop boven de koers gaat nooit mee');
      const d = copyNiveaus({ positie: { ...positie, openRate: 20, stopLossRate: 18 }, factor: 1_000_000, koers: 0.0000195, kaderStop: null, kaderDoel: null });
      check(d.stop !== null && Math.abs(d.stop - 0.000018) < 1e-12, 'koersfactor rekent eToro-eenheid terug naar Kader');
    }

    // Kopieer alles.
    {
      const rustig = toetsAllesKopieren([
        { positionId: 1, instrumentId: 1, openRate: 1, isBuy: true, leverage: 1, investmentPct: 50 },
        { positionId: 2, instrumentId: 1, openRate: 1, isBuy: true, leverage: 2, investmentPct: 50 },
      ]);
      check(rustig.mag && rustig.gemHefboom === 1.5, 'gemiddeld 1,5x zonder shorts mag');
      const wild = toetsAllesKopieren([
        { positionId: 1, instrumentId: 1, openRate: 1, isBuy: false, leverage: 5, investmentPct: 50 },
        { positionId: 2, instrumentId: 1, openRate: 1, isBuy: true, leverage: 1, investmentPct: 50 },
      ]);
      check(!wild.mag && wild.shortPct === 50, 'half short met hefboom mag niet');
      check(!toetsAllesKopieren([]).mag, 'lege portefeuille: nee');
      check(begrensCsl(80) === MAX_CSL && begrensCsl(0) === MIN_CSL && begrensCsl(25) === 25, 'Copy Stop Loss begrensd');
      const ref = copyReferentie();
      check(ref.length <= 35 && /^[a-z0-9-]+$/.test(ref), 'referentie past in eToro\'s eisen');
    }

    // Trackrecord.
    {
      const t = (sleutel: string, instap: number, uitstap: number | null, username = 'rik'): TrackrecordTrade =>
        ({ sleutel, username, symbool: 'BTC', instap, geopend: 1, uitstap, gesloten: uitstap === null ? null : 2 });
      check(trackrecordPct(t('a', 100, 110)) === 10, 'winst van 10%');
      check(trackrecordPct(t('a', 100, null)) === null, 'open trade heeft geen resultaat');
      check(trackrecordPct(t('a', 0, 50)) === null, 'instap 0 geeft geen resultaat');
      const s = vatTrackrecordSamen([t('a', 100, 110), t('b', 100, 95), t('c', 100, null), t('d', 100, 120, 'cor')], 'RIK');
      check(s.aantal === 2 && s.gemPct === 2.5 && s.winst === 1 && s.open === 1, 'samenvatting per trader, hoofdletterongevoelig');
      check(vatTrackrecordSamen([], 'rik').gemPct === null, 'zonder trades geen gemiddelde');
      // waaromBuiten volgt haaltDrempels.
      const basis = { cid: 1, username: 'x', type: 'trader', riskScore: 4, weeksSinceRegistration: 100 } as RanglijstRij;
      for (const r of [basis, { ...basis, riskScore: 8 }, { ...basis, weeksSinceRegistration: 10 }, { ...basis, type: 'portfolio' }] as RanglijstRij[]) {
        check(haaltDrempels(r) === (waaromBuiten(r) === null), `waaromBuiten en haaltDrempels zijn het eens (${JSON.stringify(r)})`);
      }
      // Zoeken: een regel zonder de velden voor de drempels geldt als buiten.
      check(ontbreektVoorDrempels({ ...basis, topTradedAssetClassId: 10 } as RanglijstRij) === null, 'volle regel mist niets');
      check(ontbreektVoorDrempels({ cid: 0, username: 'x', gain: 30, riskScore: 4, copiers: 9 } as RanglijstRij) !== null,
        'regel met alleen gain, risico en copiers is onvolledig');
      check(ontbreektVoorDrempels({ ...basis } as RanglijstRij) !== null, 'zonder instrument of klasse is onvolledig');
    }

    // Rendementslijn en BTC-vergelijking.
    {
      const lijn = cumulatiefRendement([
        { datum: '2026-02-01', pct: -10 },
        { datum: '2026-01-01', pct: 10 },
      ], Date.UTC(2026, 1, 15));
      check(lijn.length === 3 && lijn[0].pct === 0 && lijn[0].tijd === Date.UTC(2026, 0, 1), 'lijn begint op 0, begin eerste maand');
      check(Math.abs(lijn[1].pct - 10) < 1e-9 && lijn[1].tijd === Date.UTC(2026, 1, 1), 'na januari +10%');
      check(Math.abs(lijn[2].pct - -1) < 1e-9, `+10% en dan -10% is -1%, kreeg ${lijn[2].pct}`);
      check(lijn[2].tijd === Date.UTC(2026, 1, 15), 'lopende maand eindigt op nu');
      check(cumulatiefRendement([]).length === 0, 'geen maanden, geen lijn');
      check(cumulatiefRendement([{ datum: '2026-01-01T00:00:00', pct: 1 }], Date.UTC(2026, 5, 1))[0].tijd === Date.UTC(2026, 0, 1),
        'datum zonder zone blijft in zijn eigen maand');
      const koers = (ms: number) => (ms === lijn[0].tijd ? 100 : ms === lijn[1].tijd ? 120 : 90);
      const btc = btcVergelijking(lijn, koers)!;
      check(btc[0] === 0 && Math.abs(btc[1] - 20) < 1e-9 && Math.abs(btc[2] - -10) < 1e-9, 'BTC in procenten sinds het eerste punt');
      check(btcVergelijking(lijn, ms => (ms === lijn[2].tijd ? null : 100)) === null, 'ontbrekende koers: geen BTC-lijn');
    }

    // Verdeling van een trader.
    {
      const pos = (instrumentId: number, investmentPct?: number) => ({ positionId: instrumentId, instrumentId, openRate: 1, isBuy: true, investmentPct }) as TraderPositie;
      const sym: Record<string, string | null> = { 1: 'BTC', 2: 'ETH', 3: 'SOL', 4: null };
      const v = traderVerdeling([pos(1, 50), pos(2, 20), pos(3, 10), pos(4, 20)], sym, 2);
      check(v.map(s => s.sleutel).join(',') === `BTC,ETH,${OVERIGE_CRYPTO},${BUITEN_KADER}`, `volgorde segmenten, kreeg ${v.map(s => s.sleutel)}`);
      check(Math.abs(v.reduce((a, s) => a + s.aandeel, 0) - 1) < 1e-9, 'aandelen tellen op tot 1');
      check(Math.abs(v[0].aandeel - 0.5) < 1e-9 && Math.abs(v[3].aandeel - 0.2) < 1e-9, 'BTC 50%, buiten 20%');
      check(traderVerdeling([], sym).length === 0, 'geen posities, geen verdeling');
      check(traderVerdeling([pos(1, 50), pos(9, 50)], sym).length === 0, 'onbekend instrument: geen verdeling');
      const stuks = traderVerdeling([pos(1, 90), pos(2)], sym);
      check(Math.abs(stuks[0].aandeel - 0.5) < 1e-9, 'zonder investmentPct bij één positie: per stuk geteld');
    }

    if (missers > 0) {
      console.error(`copyTrading.ts self-check GEFAALD: ${missers} controle(s) klopten niet`);
      throw new Error('self-check gefaald');
    }
  });
});
