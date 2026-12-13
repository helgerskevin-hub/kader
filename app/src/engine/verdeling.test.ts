import { describe, it } from 'vitest';
import { assert } from '../testHulp';
import { PortfolioTrade } from '../state/portfolioTypes';
import { OVERIG_SLEUTEL, MAX_SEGMENTEN, berekenVerdeling, aandeelTekst, spreekAandeel, berekenVolledigeVerdeling, duidingen } from './verdeling';

// Omgezet uit het self-check-blok dat onderaan verdeling.ts stond (draaide alleen met `npx tsx`, brak nergens op af).
describe('verdeling', () => {
  it('zelfcontrole', () => {
    // console.assert gooit niet in Node en zet de exitcode niet. Zonder deze teller zou dit bestand
    // "geslaagd" printen terwijl er van alles fout is.
    let missers = 0;
    const origineleAssert = console.assert.bind(console);
    console.assert = ((voorwaarde?: boolean, ...rest: unknown[]) => {
      if (!voorwaarde) missers++;
      origineleAssert(voorwaarde, ...rest);
    }) as typeof console.assert;

    const open = (id: string, symbool: string, aantalCoins?: number): PortfolioTrade => ({
      id, symbool, naam: symbool, entryPrijs: 100, stopLoss: 90, takeProfit: 130, rr: 3,
      datum: '', status: 'open', aantalCoins,
    });

    // ---------- Eén positie ----------
    const een = berekenVerdeling([open('1', 'BTC', 2)], { BTC: 50 });
    assert(een.segmenten.length === 1, `één positie geeft één segment, waren er ${een.segmenten.length}`);
    assert(een.totaalUsd === 100, `2 BTC op 50 is 100, was ${een.totaalUsd}`);
    assert(een.segmenten[0].aandeel === 1, `één segment is het hele diagram, was ${een.segmenten[0].aandeel}`);
    assert(een.segmenten[0].label === 'BTC', 'het label is het symbool');
    assert(een.gewaardeerd === 1 && een.zonderLivePrijs === 0, 'één gewaardeerde positie');

    // ---------- Meerdere trades in hetzelfde symbool ----------
    // Twee keer SOL is één blootstelling in SOL, geen twee taartpunten naast elkaar.
    const zelfde = berekenVerdeling(
      [open('1', 'SOL', 2), open('2', 'SOL', 3), open('3', 'ETH', 1)],
      { SOL: 100, ETH: 250 },
    );
    assert(zelfde.segmenten.length === 2, `SOL hoort één segment te zijn, waren er ${zelfde.segmenten.length}`);
    assert(zelfde.segmenten[0].sleutel === 'SOL', `SOL (500) staat boven ETH (250), was ${zelfde.segmenten[0].sleutel}`);
    assert(zelfde.segmenten[0].waardeUsd === 500, `2+3 SOL op 100 is 500, was ${zelfde.segmenten[0].waardeUsd}`);
    assert(zelfde.totaalUsd === 750, `totaal moet 750 zijn, was ${zelfde.totaalUsd}`);
    assert(Math.abs(zelfde.segmenten[1].aandeel - 1 / 3) < 1e-9, `ETH is een derde, was ${zelfde.segmenten[1].aandeel}`);

    // ---------- Meer dan zeven symbolen ----------
    // Negen symbolen: zes eigen segmenten plus Overig met de resterende drie erin.
    const namen = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'];
    const veelTrades = namen.map((n, i) => open(String(i), n, 1));
    const veelPrijzen: Record<string, number> = {};
    namen.forEach((n, i) => { veelPrijzen[n] = 100 - i * 10; });  // A=100 ... I=20
    const veel = berekenVerdeling(veelTrades, veelPrijzen);
    assert(veel.segmenten.length === MAX_SEGMENTEN, `zeven segmenten verwacht, waren er ${veel.segmenten.length}`);
    const overig = veel.segmenten[veel.segmenten.length - 1];
    assert(overig.sleutel === OVERIG_SLEUTEL, `het laatste segment is Overig, was ${overig.sleutel}`);
    assert(overig.label === 'Overig (3)', `label moet het aantal leden noemen, was ${overig.label}`);
    assert(overig.leden?.length === 3, `Overig heeft drie leden, waren er ${overig.leden?.length}`);
    assert(overig.waardeUsd === 40 + 30 + 20, `Overig telt zijn leden op, was ${overig.waardeUsd}`);
    assert(overig.leden![0].symbool === 'G', `leden staan aflopend, eerste was ${overig.leden![0].symbool}`);
    const som = veel.segmenten.reduce((s, seg) => s + seg.aandeel, 0);
    assert(Math.abs(som - 1) < 1e-9, `de aandelen tellen op tot 1, waren ${som}`);
    assert(veel.segmenten[0].sleutel === 'A' && veel.segmenten[5].sleutel === 'F', 'de zes grootste houden hun eigen segment');


    // ---------- Zonder aantal of zonder live prijs ----------
    const onvolledig = berekenVerdeling(
      [
        open('1', 'BTC', 2),      // compleet
        open('2', 'ETH'),         // geen aantal
        open('3', 'ADA', 5),      // geen live prijs
        open('4', 'XRP', 0),      // aantal 0 telt niet als aantal
        { ...open('5', 'DOT', 1), status: 'gewonnen' },  // niet open, doet niet mee
      ],
      { BTC: 50, ETH: 3000, DOT: 7 },
    );
    assert(onvolledig.segmenten.length === 1, `alleen BTC is te wegen, waren er ${onvolledig.segmenten.length}`);
    assert(onvolledig.gewaardeerd === 1, `één gewaardeerde positie, was ${onvolledig.gewaardeerd}`);
    assert(onvolledig.zonderLivePrijs === 3, `ETH, ADA en XRP vallen weg, was ${onvolledig.zonderLivePrijs}`);
    assert(onvolledig.totaalUsd === 100, `alleen BTC telt mee, was ${onvolledig.totaalUsd}`);

    // ---------- Niets te verdelen ----------
    const leeg = berekenVerdeling([], {});
    assert(leeg.segmenten.length === 0 && leeg.totaalUsd === 0, 'geen trades geeft een lege verdeling');
    const nulKoers = berekenVerdeling([open('1', 'BTC', 2)], { BTC: 0 });
    assert(nulKoers.segmenten[0].aandeel === 0, `een koers van 0 mag geen deling door nul geven, was ${nulKoers.segmenten[0].aandeel}`);

    // ---------- Volledig overzicht: coins, platforms, kruis en duidingen ----------
    const etoroTrade = (id: string, symbool: string, aantalCoins?: number): PortfolioTrade =>
      ({ ...open(id, symbool, aantalCoins), bron: 'etoro' });

    // BTC staat op allebei de platforms, ETH alleen handmatig. Prijzen: BTC 100, ETH 50.
    // eToro: 3 BTC = 300. Handmatig: 1 BTC = 100 en 4 ETH = 200, samen 300. Totaal 600.
    const vol = berekenVolledigeVerdeling(
      [etoroTrade('e1', 'BTC', 3), open('h1', 'BTC', 1), open('h2', 'ETH', 4)],
      { BTC: 100, ETH: 50 },
    );
    assert(vol.totaalUsd === 600, `totaal moet 600 zijn, was ${vol.totaalUsd}`);
    assert(vol.coins.length === 2, `twee coins, waren er ${vol.coins.length}`);
    assert(vol.coins[0].symbool === 'BTC' && vol.coins[0].waardeUsd === 400,
      `BTC telt over de platforms heen op tot 400, was ${vol.coins[0].waardeUsd}`);
    assert(vol.coins[0].posities === 2, `BTC zit in twee posities, waren er ${vol.coins[0].posities}`);
    assert(Math.abs(vol.coins[0].aandeel - 2 / 3) < 1e-9, `BTC is twee derde, was ${vol.coins[0].aandeel}`);
    assert(vol.coins[0].platforms.join(',') === 'etoro,handmatig',
      `BTC staat op twee platforms, grootste eerst, was ${vol.coins[0].platforms.join(',')}`);
    assert(vol.coins[1].platforms.join(',') === 'handmatig', 'ETH staat alleen handmatig');

    // Platformkant: eToro en handmatig zijn allebei 300, dus allebei de helft.
    assert(vol.platforms.length === 2, `twee platforms, waren er ${vol.platforms.length}`);
    const handVak = vol.platforms.find(p => p.id === 'handmatig')!;
    assert(handVak.waardeUsd === 300 && handVak.posities === 2 && handVak.coins === 2,
      `handmatig is 300 in 2 posities over 2 coins, was ${handVak.waardeUsd}/${handVak.posities}/${handVak.coins}`);
    assert(Math.abs(handVak.aandeel - 0.5) < 1e-9, `handmatig is de helft, was ${handVak.aandeel}`);

    // Kruis: alleen BTC staat op meer dan één plek, en de percentages gaan over de coin zelf.
    assert(vol.kruis.length === 1 && vol.kruis[0].symbool === 'BTC',
      `alleen BTC staat op twee platforms, waren er ${vol.kruis.length}`);
    assert(Math.abs(vol.kruis[0].delen[0].aandeel - 0.75) < 1e-9,
      `300 van de 400 BTC staat bij eToro, dat is 75 procent van de coin, was ${vol.kruis[0].delen[0].aandeel}`);

    // Duidingen: feitelijk, geen advies. BTC is twee derde, dus over de concentratiedrempel.
    const zinnen = duidingen(vol);
    assert(zinnen[0] === 'Je grootste positie is BTC, 66.7% van je blootstelling.',
      `eerste duiding klopt niet: ${zinnen[0]}`);
    assert(zinnen.some(z => z.startsWith('50.0% staat op ')), `platformzin ontbreekt: ${zinnen.join(' | ')}`);
    assert(zinnen.some(z => z.includes('vooral van die coin afhangt')), 'de concentratiezin hoort erbij boven 40 procent');
    // Twee coins is te weinig voor "de drie grootste".
    assert(!zinnen.some(z => z.includes('De drie grootste')), 'onder de vier coins geen top-3-zin');

    // ---------- Eén coin, één platform ----------
    const eenCoin = berekenVolledigeVerdeling([etoroTrade('e1', 'BTC', 2)], { BTC: 100 });
    const eenZinnen = duidingen(eenCoin);
    assert(eenZinnen[0] === 'Alles staat in BTC.', `bij één coin: ${eenZinnen[0]}`);
    assert(eenZinnen.some(z => z === 'Alles staat op eToro.'), `bij één platform: ${eenZinnen.join(' | ')}`);
    assert(eenCoin.kruis.length === 0, 'één platform geeft geen kruisblok');
    // De zin over één platform slaat over bij één coin: dan zegt "alles staat in BTC" het al.
    assert(!eenZinnen.some(z => z.includes('storing')), 'geen storingszin bij één coin');

    // ---------- Demo staat apart ----------
    const demo = berekenVolledigeVerdeling(
      [{ ...etoroTrade('e1', 'BTC', 1), etoroOmgeving: 'demo' }, etoroTrade('e2', 'BTC', 1)],
      { BTC: 100 },
    );
    assert(demo.platforms.length === 2, `demo krijgt een eigen platformregel, waren er ${demo.platforms.length}`);
    assert(demo.kruis.length === 1, 'dezelfde coin op echt en demo is ook een kruis');

    // ---------- Niet te wegen posities, met reden ----------
    const onvol = berekenVolledigeVerdeling(
      [etoroTrade('e1', 'BTC', 2), etoroTrade('e2', 'ADA', 5), open('h1', 'ETH')],
      { BTC: 100 },
    );
    assert(onvol.totaalUsd === 200, `alleen BTC telt mee, was ${onvol.totaalUsd}`);
    assert(onvol.nietGewogen.length === 2, `ADA en ETH vallen weg, waren er ${onvol.nietGewogen.length}`);
    const ada = onvol.nietGewogen.find(n => n.symbool === 'ADA')!;
    assert(ada.reden === 'geen live koers' && ada.platform === 'etoro',
      `ADA heeft wel een aantal maar geen koers, was ${ada.reden}`);
    const eth = onvol.nietGewogen.find(n => n.symbool === 'ETH')!;
    assert(eth.reden === 'geen aantal', `ETH heeft geen aantal, was ${eth.reden}`);
    // Een platform waarop niets te wegen valt hoort niet in de platformlijst: daar zou 0 procent
    // staan terwijl er wel een positie is, en dat is misleidender dan hem weglaten. Blok 6 noemt hem.
    assert(!onvol.platforms.some(p => p.id === 'handmatig'),
      'een platform zonder weegbare positie staat niet in de platformlijst');

    // ---------- Hetzelfde totaal als de kaart ----------
    // Dit is de eis waar het scherm op staat of valt: het bedrag boven aan het detailscherm moet
    // exact het bedrag in het gat van de ring zijn.
    const zelfdeInvoer: PortfolioTrade[] = [
      etoroTrade('e1', 'BTC', 3), open('h1', 'BTC', 1), open('h2', 'ETH', 4),
      etoroTrade('e3', 'ADA', 5), open('h3', 'XRP'),
    ];
    const zelfdePrijzen = { BTC: 100, ETH: 50 };
    const kaart = berekenVerdeling(zelfdeInvoer, zelfdePrijzen);
    const scherm = berekenVolledigeVerdeling(zelfdeInvoer, zelfdePrijzen);
    assert(kaart.totaalUsd === scherm.totaalUsd,
      `kaart en scherm moeten hetzelfde totaal geven, waren ${kaart.totaalUsd} en ${scherm.totaalUsd}`);
    assert(kaart.gewaardeerd === scherm.gewaardeerd,
      `gewaardeerd moet gelijk zijn, waren ${kaart.gewaardeerd} en ${scherm.gewaardeerd}`);
    assert(kaart.zonderLivePrijs === scherm.zonderLivePrijs,
      `zonderLivePrijs moet gelijk zijn, waren ${kaart.zonderLivePrijs} en ${scherm.zonderLivePrijs}`);

    // ---------- Niets te verdelen ----------
    const leegVol = berekenVolledigeVerdeling([], {});
    assert(leegVol.coins.length === 0 && leegVol.platforms.length === 0, 'geen trades geeft een leeg overzicht');
    assert(duidingen(leegVol).length === 0, 'zonder posities valt er niets op te merken');
    assert(berekenVolledigeVerdeling([{ ...etoroTrade('e1', 'BTC', 2), status: 'gewonnen' }], { BTC: 100 }).platforms.length === 0,
      'een gesloten positie levert geen platformregel op');

    // ---------- Percentages in beeld ----------
    assert(aandeelTekst(0.343) === '34.3%', `aandeelTekst gaf ${aandeelTekst(0.343)}`);
    // Afronden op 0.0% zou beweren dat de positie er niet is.
    assert(aandeelTekst(0.0004) === '<0.1%', `een heel klein aandeel moet <0.1% geven, was ${aandeelTekst(0.0004)}`);
    assert(aandeelTekst(0) === '0.0%', 'precies nul is gewoon 0.0%');
    assert(spreekAandeel(0.343) === '34,3 procent', `spreekAandeel gaf ${spreekAandeel(0.343)}`);
    assert(spreekAandeel(0.0004) === 'minder dan 0,1 procent', `spreekAandeel gaf ${spreekAandeel(0.0004)}`);

    if (missers > 0) {
      console.error(`verdeling.ts self-check: ${missers} misser(s)`);
      throw new Error('self-check gefaald');
    }
  });
});
