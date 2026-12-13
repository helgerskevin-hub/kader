import { describe, it } from 'vitest';
import { assert } from '../testHulp';
import { PortfolioTrade } from './portfolioTypes';
import { OnbekendeOrder, VERLOOPT_NA_MS, ruimOnbekendeOrdersOp, omschrijfOnbekendeOrder } from './lopendeOrders';

// Omgezet uit het self-check-blok dat onderaan lopendeOrders.ts stond (draaide alleen met `npx tsx`, brak nergens op af).
describe('lopendeOrders', () => {
  it('zelfcontrole', () => {
    // console.assert gooit niet in Node en zet de exitcode niet; zonder deze wrapper zou dit bestand
    // "geslaagd" printen terwijl de verzoening stuk is.
    let missers = 0;
    const origineleAssert = console.assert.bind(console);
    console.assert = ((voorwaarde?: boolean, ...rest: unknown[]) => {
      if (!voorwaarde) missers++;
      origineleAssert(voorwaarde, ...rest);
    }) as typeof console.assert;

    const nu = 1_800_000_000_000;
    const koop: OnbekendeOrder = { verzoekId: 'a', soort: 'koop', symbool: 'BTC', omgeving: 'demo', bedragUsd: 50, bekendePosities: [], tijd: nu - 1000 };

    const positie = (over: Partial<PortfolioTrade> = {}): PortfolioTrade => ({
      id: 'x', symbool: 'BTC', naam: 'Bitcoin', entryPrijs: 100, stopLoss: 90, takeProfit: 130, rr: 3,
      datum: '1 jan 2026', status: 'open', etoroPositionID: 7, etoroOmgeving: 'demo', bron: 'etoro', ...over,
    });

    // Vasthouden zolang de positie er niet is.
    const zonder = ruimOnbekendeOrdersOp([koop], [], nu);
    assert(zonder.open.length === 1 && zonder.verlopen.length === 0, 'een verse onopgeloste koop blijft open staan');

    // Oplossen zodra hij verschijnt.
    const met = ruimOnbekendeOrdersOp([koop], [positie()], nu);
    assert(met.open.length === 0 && met.verlopen.length === 0, 'een koop verdwijnt zodra de positie er staat');

    // De omgeving moet kloppen: een echte positie lost een demo-order niet op, en andersom.
    const andereOmgeving = ruimOnbekendeOrdersOp([koop], [positie({ etoroOmgeving: 'real' })], nu);
    assert(andereOmgeving.open.length === 1, 'een positie in de andere omgeving lost de order niet op');

    // Een positie van vóór deze versie (geen etoroOmgeving) telt als 'real'.
    const oudeTrade = ruimOnbekendeOrdersOp([{ ...koop, omgeving: 'real' }], [positie({ etoroOmgeving: undefined })], nu);
    assert(oudeTrade.open.length === 0, 'een trade zonder omgevingsveld telt als real');

    // De coin moet kloppen.
    const andereCoin = ruimOnbekendeOrdersOp([koop], [positie({ symbool: 'ETH' })], nu);
    assert(andereCoin.open.length === 1, 'een positie in een andere coin lost de order niet op');

    // Een handmatige trade is geen bewijs dat de order bij eToro is aangekomen.
    const handmatig = ruimOnbekendeOrdersOp([koop], [positie({ bron: 'handmatig' })], nu);
    assert(handmatig.open.length === 1, 'een handmatige trade lost een eToro-order niet op');

    // Het belangrijkste geval: je had al een BTC-positie toen je opnieuw kocht. Die oude positie mag
    // de onbevestigde order NIET oplossen, anders verdwijnt de waarschuwing terwijl je er mogelijk
    // twee hebt.
    const alGehad: OnbekendeOrder = { ...koop, bekendePosities: [7] };
    const alleenOude = ruimOnbekendeOrdersOp([alGehad], [positie({ etoroPositionID: 7 })], nu);
    assert(alleenOude.open.length === 1, 'een positie die er al stond lost de order niet op');

    const ookNieuwe = ruimOnbekendeOrdersOp([alGehad], [positie({ etoroPositionID: 7 }), positie({ id: 'y', etoroPositionID: 8 })], nu);
    assert(ookNieuwe.open.length === 0, 'zodra er een positie bijkomt die er nog niet was, is de order opgelost');

    // Na een kwartier verlopen, en dan blijft hij zichtbaar in plaats van te verdwijnen.
    const oud = ruimOnbekendeOrdersOp([{ ...koop, tijd: nu - VERLOOPT_NA_MS - 1 }], [], nu);
    assert(oud.verlopen.length === 1 && oud.open.length === 0, 'na 15 minuten zonder resultaat verloopt de order');

    // Precies op de grens telt al als verlopen.
    const grens = ruimOnbekendeOrdersOp([{ ...koop, tijd: nu - VERLOOPT_NA_MS }], [], nu);
    assert(grens.verlopen.length === 1, 'precies op de grens is verlopen');

    // Ook een verlopen order verdwijnt zodra de positie alsnog opduikt.
    const laatAlsnog = ruimOnbekendeOrdersOp([{ ...koop, tijd: nu - VERLOOPT_NA_MS - 1 }], [positie()], nu);
    assert(laatAlsnog.open.length === 0 && laatAlsnog.verlopen.length === 0, 'een alsnog gevulde order verdwijnt, ook na het kwartier');

    // Verkoop: opgelost zodra de positie niet meer open staat.
    const verkoop: OnbekendeOrder = { verzoekId: 'b', soort: 'verkoop', symbool: 'BTC', omgeving: 'demo', positionId: 7, bekendePosities: [7], tijd: nu - 1000 };
    assert(ruimOnbekendeOrdersOp([verkoop], [positie()], nu).open.length === 1, 'zolang de positie open staat is de verkoop niet bevestigd');
    assert(ruimOnbekendeOrdersOp([verkoop], [positie({ status: 'gewonnen' })], nu).open.length === 0, 'een gesloten positie lost de verkoop op');

    // Het gevaarlijke geval: een lege lijst is geen bewijs. Als de trades nog niet geladen zijn of de
    // sync net faalde, mag de verkoop niet stilzwijgend als bevestigd gelden.
    assert(ruimOnbekendeOrdersOp([verkoop], [], nu).open.length === 1, 'een lege tradelijst bewijst niets en lost de verkoop niet op');
    assert(ruimOnbekendeOrdersOp([verkoop], [positie({ etoroPositionID: 99, status: 'gewonnen' })], nu).open.length === 1,
      'een andere gesloten positie lost deze verkoop niet op');

    // Niveauwijziging valt niet af te lezen en verloopt gewoon.
    const niveaus: OnbekendeOrder = { verzoekId: 'c', soort: 'niveaus', symbool: 'BTC', omgeving: 'demo', positionId: 7, bekendePosities: [7], tijd: nu - 1000 };
    assert(ruimOnbekendeOrdersOp([niveaus], [positie()], nu).open.length === 1, 'een niveauwijziging blijft open tot hij verloopt');

    assert(omschrijfOnbekendeOrder(koop).includes('BTC'), 'de omschrijving noemt de coin');
    assert(!omschrijfOnbekendeOrder(koop).includes('mislukt'), 'de omschrijving mag niet beweren dat het misging');

    if (missers > 0) {
      console.error(`lopendeOrders.ts self-check GEFAALD: ${missers} controle(s) klopten niet`);
      throw new Error('self-check gefaald');
    }
  });
});
