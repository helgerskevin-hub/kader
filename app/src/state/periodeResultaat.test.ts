import { describe, it } from 'vitest';
import { assert } from '../testHulp';
import { PortfolioTrade } from './portfolioTypes';
import { KoersPunt, koersOp, berekenPeriodeResultaat } from './periodeResultaat';

// Omgezet uit het self-check-blok dat onderaan periodeResultaat.ts stond (draaide alleen met `npx tsx` en brak nergens op af).
describe('periodeResultaat', () => {
  it('zelfcontrole', () => {
    const DAG = 24 * 60 * 60 * 1000;
    const nu = Date.parse('2026-09-11T12:00:00Z');

    const reeks = (punten: [number, number][]): KoersPunt[] =>
      punten.map(([dagenTerug, close]) => ({ tijd: nu - dagenTerug * DAG, close }));

    // BTC stond 100 dagen terug op 50, 40 dagen terug op 80, nu op 100.
    const historie: Record<string, KoersPunt[]> = {
      BTC: reeks([[100, 50], [40, 80], [0, 100]]),
    };
    const live = { BTC: 100, ETH: 20 };

    const openOud: PortfolioTrade = {
      id: 'o1', symbool: 'BTC', naam: 'Bitcoin', entryPrijs: 40, stopLoss: 30, takeProfit: 130,
      rr: 3, datum: '', status: 'open', aantalCoins: 2, openTijd: nu - 200 * DAG,
    };

    // ---------- koersOp ----------
    assert(koersOp(historie.BTC, nu - 45 * DAG) === 50, 'koersOp pakt het laatste punt vóór de grens');
    assert(koersOp(historie.BTC, nu - 39 * DAG) === 80, 'koersOp pakt 80 zodra dat punt gepasseerd is');
    assert(koersOp(historie.BTC, nu - 300 * DAG) === null, 'geen punt vóór de grens is null, niet het oudste punt');
    assert(koersOp(undefined, nu) === null, 'ontbrekende reeks is null');

    // ---------- Alles komt uit op het gewone ongerealiseerde resultaat ----------
    // Entry 40, live 100, 2 coins => +120.
    const alles = berekenPeriodeResultaat([openOud], live, historie, 'alles', nu);
    assert(alles.ongerealiseerdUsd === 120, `alles moet +120 zijn, was ${alles.ongerealiseerdUsd}`);
    assert(alles.totaalUsd === 120, `alles totaal moet 120 zijn, was ${alles.totaalUsd}`);
    assert(alles.pct === 150, `120 op een inleg van 80 is 150%, was ${alles.pct}`);
    assert(alles.zonderReferentie === 0, 'alles heeft geen historie nodig');

    // ---------- Binnen een tijdvak telt alleen de beweging in dat tijdvak ----------
    // 1M: koers op de grens is 80 (het punt van 40 dagen terug), live 100, 2 coins => +40.
    const maand = berekenPeriodeResultaat([openOud], live, historie, '1M', nu);
    assert(maand.ongerealiseerdUsd === 40, `1M moet +40 zijn, was ${maand.ongerealiseerdUsd}`);
    assert(maand.meegewogen === 1, '1M weegt de positie mee');

    // 3M: koers op de grens is 50, live 100, 2 coins => +100.
    const kwartaal = berekenPeriodeResultaat([openOud], live, historie, '3M', nu);
    assert(kwartaal.ongerealiseerdUsd === 100, `3M moet +100 zijn, was ${kwartaal.ongerealiseerdUsd}`);

    // ---------- Positie die ná de grens is geopend, rekent vanaf de entry ----------
    const openNieuw: PortfolioTrade = { ...openOud, id: 'o2', entryPrijs: 90, openTijd: nu - 10 * DAG };
    const nieuwMaand = berekenPeriodeResultaat([openNieuw], live, historie, '1M', nu);
    assert(nieuwMaand.ongerealiseerdUsd === 20, `positie van 10 dagen oud rekent vanaf entry 90: +20, was ${nieuwMaand.ongerealiseerdUsd}`);

    // ---------- Zonder openTijd telt de positie niet mee binnen een tijdvak ----------
    const zonderTijd: PortfolioTrade = { ...openOud, id: 'o3', openTijd: undefined };
    const zt = berekenPeriodeResultaat([zonderTijd], live, historie, '1M', nu);
    assert(zt.meegewogen === 0 && zt.zonderReferentie === 1, 'zonder openTijd geen tijdvak-antwoord');
    assert(zt.status === 'alleen-gerealiseerd', `een wel te waarderen positie zonder referentie is de faalstaat, was ${zt.status}`);
    assert(zt.totaalUsd === 0, 'de faalstaat toont het gerealiseerde deel, hier 0, en niet null');
    const ztAlles = berekenPeriodeResultaat([zonderTijd], live, historie, 'alles', nu);
    assert(ztAlles.ongerealiseerdUsd === 120, 'bij alles is openTijd niet nodig');

    // ---------- Zonder historie voor het symbool telt hij ook niet mee ----------
    const geenHistorie = berekenPeriodeResultaat([openOud], live, {}, '1M', nu);
    assert(geenHistorie.zonderReferentie === 1, 'geen koersreeks betekent geen referentie');

    // ---------- Zonder live koers of zonder aantal telt hij niet mee ----------
    const geenLive = berekenPeriodeResultaat([openOud], {}, historie, '1M', nu);
    assert(geenLive.meegewogen === 0, 'zonder live koers geen weging');
    const geenAantal = berekenPeriodeResultaat([{ ...openOud, aantalCoins: undefined }], live, historie, '1M', nu);
    assert(geenAantal.meegewogen === 0, 'zonder aantal geen weging');

    // ---------- Gerealiseerd: alleen wat in de periode gesloten is ----------
    const gisteren: PortfolioTrade = {
      id: 'g1', symbool: 'ETH', naam: 'Ethereum', entryPrijs: 10, stopLoss: 8, takeProfit: 16,
      rr: 3, datum: '', status: 'gewonnen', exitPrijs: 16, aantalCoins: 5,
      slotTijd: nu - 1 * DAG,
    };
    const langGeleden: PortfolioTrade = { ...gisteren, id: 'g2', slotTijd: nu - 200 * DAG };

    const dag = berekenPeriodeResultaat([gisteren, langGeleden], live, historie, 'dag', nu);
    assert(dag.gesloten === 0, 'gisteren gesloten valt buiten de kalenderdag vandaag');
    const maandGesloten = berekenPeriodeResultaat([gisteren, langGeleden], live, historie, '1M', nu);
    assert(maandGesloten.gesloten === 1, `1M telt alleen de trade van gisteren, was ${maandGesloten.gesloten}`);
    assert(maandGesloten.gerealiseerdUsd === 30, `(16-10)*5 = 30, was ${maandGesloten.gerealiseerdUsd}`);
    const allesGesloten = berekenPeriodeResultaat([gisteren, langGeleden], live, historie, 'alles', nu);
    assert(allesGesloten.gesloten === 2, 'alles telt allebei');

    // Gesloten trade zonder slotTijd: alleen bij alles.
    const zonderSlotTijd: PortfolioTrade = { ...gisteren, id: 'g3', slotTijd: undefined };
    const zst = berekenPeriodeResultaat([zonderSlotTijd], live, historie, '1M', nu);
    assert(zst.gesloten === 0, 'zonder slotTijd niet in een tijdvak');
    const zstAlles = berekenPeriodeResultaat([zonderSlotTijd], live, historie, 'alles', nu);
    assert(zstAlles.gesloten === 1, 'zonder slotTijd wel bij alles');

    // ---------- De twee delen tellen op ----------
    const samen = berekenPeriodeResultaat([openOud, gisteren], live, historie, '1M', nu);
    assert(samen.totaalUsd === 70, `40 open plus 30 gerealiseerd is 70, was ${samen.totaalUsd}`);
    // Basis: open 80 (2 x referentie 40... nee: 2 x 80 = 160) plus inleg gesloten 50 = 210.
    assert(Math.abs(samen.pct! - (70 / 210) * 100) < 1e-9, `pct over de basis van 210, was ${samen.pct}`);

    // ---------- Statussen ----------
    assert(alles.status === 'compleet', `alles met een weegbare positie is compleet, was ${alles.status}`);
    assert(maand.status === 'compleet', '1M met historie is compleet');
    const deels = berekenPeriodeResultaat([openOud, zonderTijd], live, historie, '1M', nu);
    assert(deels.status === 'deels', `een van de twee weegbaar is deels, was ${deels.status}`);
    assert(deels.zonderReferentie === 1 && deels.meegewogen === 1, 'deels telt beide kanten');

    // Een positie zonder live koers telt niet als "zonder referentie": die tekortkoming staat al
    // elders op de kaart en hoort er niet twee keer te staan.
    const zonderLive = berekenPeriodeResultaat([openOud], {}, historie, '1M', nu);
    assert(zonderLive.zonderReferentie === 0, 'geen live koers is geen referentieprobleem');
    assert(zonderLive.status === 'leeg', `niets te waarderen en niets gesloten is leeg, was ${zonderLive.status}`);

    // ---------- Lege portfolio ----------
    const leeg = berekenPeriodeResultaat([], {}, {}, '1M', nu);
    assert(leeg.status === 'leeg', 'lege portfolio is leeg');
    assert(leeg.totaalUsd === null && leeg.pct === null, 'lege portfolio geeft null');
  });
});
