import { describe, it } from 'vitest';
import { assert } from '../testHulp';
import { WachtendeOrder } from '../engine/etoro';
import { GeplaatsteOrder, OPVRAAG_VENSTER_MS, BEWAAR_MS, MAX_PER_SYNC, moetOpvragen, kiesOmOpTeVragen, isMeldenswaard, ruimOp, isAfgerond, saldoOverOrders, EXTRA_SYNC_VENSTER_MS, heeftVerseLopendeOrder, omschrijfUitkomst, adviesBijUitkomst, meldingNaAnnuleren } from './orderUitkomsten';

// Omgezet uit het self-check-blok dat onderaan orderUitkomsten.ts stond (draaide alleen met `npx tsx`, brak nergens op af).
describe('orderUitkomsten', () => {
  it('zelfcontrole', () => {
    // console.assert gooit niet in Node en zet de exitcode niet; zonder deze wrapper zou dit bestand
    // "geslaagd" printen terwijl de regels hierboven stuk zijn.
    let missers = 0;
    const origineleAssert = console.assert.bind(console);
    console.assert = ((voorwaarde?: boolean, ...rest: unknown[]) => {
      if (!voorwaarde) missers++;
      origineleAssert(voorwaarde, ...rest);
    }) as typeof console.assert;

    const nu = 1_800_000_000_000;
    const basis: GeplaatsteOrder = {
      verzoekId: 'a', orderId: 384361926, soort: 'koop', symbool: 'SOL', omgeving: 'demo', bedragUsd: 50, tijd: nu - 1000,
    };

    // Zonder orderId valt er niets op te vragen: de lookup op referenceId gaf 404 (gemeten).
    assert(!moetOpvragen({ ...basis, orderId: undefined }, nu), 'een order zonder orderId wordt niet opgevraagd');

    const gevuld: GeplaatsteOrder = { ...basis, status: { id: 3, naam: 'Filled', reden: null } };
    assert(!isMeldenswaard(gevuld), 'een gevulde order is geen nieuws');
    assert(ruimOp([gevuld], nu).length === 1, 'een gevulde koop blijft een dag staan, zodat de kaart hem kan verbergen');
    assert(ruimOp([{ ...gevuld, tijd: nu - OPVRAAG_VENSTER_MS }], nu).length === 0, 'na een dag verdwijnt een gevulde koop');
    const gevuldeVerkoop: GeplaatsteOrder = { ...gevuld, soort: 'verkoop' };
    assert(ruimOp([gevuldeVerkoop], nu).length === 1, 'een gevulde verkoop blijft een dag staan voor de sluitingsmelding');
    assert(ruimOp([{ ...gevuldeVerkoop, tijd: nu - OPVRAAG_VENSTER_MS }], nu).length === 0, 'na een dag verdwijnt ook een gevulde verkoop');
    assert(!isMeldenswaard(gevuldeVerkoop), 'een gevulde verkoop is geen nieuws in de uitkomstmeldingen');

    const geannuleerd: GeplaatsteOrder = { ...basis, status: { id: 7, naam: 'Canceled', reden: 'Insufficient funds' } };
    assert(isMeldenswaard(geannuleerd), 'een geannuleerde order (7) is wel meldenswaard');
    assert(ruimOp([geannuleerd], nu).length === 1, 'een geannuleerde order blijft staan tot BEWAAR_MS');

    for (const id of [4, 8, 9, 10]) {
      assert(isMeldenswaard({ ...basis, status: { id, naam: '', reden: null } }), `status ${id} is meldenswaard`);
    }

    const wachtOpMarkt: GeplaatsteOrder = { ...basis, status: { id: 11, naam: 'PendingMarketOpen', reden: null } };
    assert(moetOpvragen(wachtOpMarkt, nu), 'status 11 is niet definitief, dus blijft opvragen');

    const teOud: GeplaatsteOrder = { ...basis, tijd: nu - OPVRAAG_VENSTER_MS - 1 };
    assert(!moetOpvragen(teOud, nu), 'ouder dan 24 uur wordt niet meer opgevraagd');

    const nogNet: GeplaatsteOrder = { ...basis, tijd: nu - OPVRAAG_VENSTER_MS + 1 };
    assert(moetOpvragen(nogNet, nu), 'net binnen de 24 uur wordt nog opgevraagd');

    const langGeleden: GeplaatsteOrder = { ...geannuleerd, tijd: nu - BEWAAR_MS - 1 };
    assert(ruimOp([langGeleden], nu).length === 0, 'ouder dan 7 dagen verdwijnt ook een definitieve order');

    const nogNietBewaartermijn: GeplaatsteOrder = { ...geannuleerd, tijd: nu - BEWAAR_MS + 1 };
    assert(ruimOp([nogNietBewaartermijn], nu).length === 1, 'net binnen de bewaartermijn blijft staan');

    // Max 5 per sync, en de langst niet-opgevraagde order gaat voorop.
    const veel: GeplaatsteOrder[] = Array.from({ length: 8 }, (_, i) => ({
      ...basis, verzoekId: `v${i}`, laatstGevraagd: nu - i * 1000,
    }));
    const gekozen = kiesOmOpTeVragen(veel, nu);
    assert(gekozen.length === MAX_PER_SYNC, 'nooit meer dan MAX_PER_SYNC per sync');
    assert(gekozen[0].verzoekId === 'v7', 'de langst niet-opgevraagde order gaat het eerst');

    assert(omschrijfUitkomst(geannuleerd).includes('SOL'), 'de omschrijving noemt de coin');
    assert(omschrijfUitkomst(geannuleerd).includes('Insufficient funds'), 'de omschrijving noemt de reden');
    const moment = new Date(geannuleerd.tijd);
    const verwachtMoment = `${moment.toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' })} om `
      + moment.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
    assert(omschrijfUitkomst(geannuleerd) === `Je koop van $50.00 in SOL, geplaatst op ${verwachtMoment}, is geannuleerd. eToro zegt: Insufficient funds`,
      `de omschrijving volgt exact het afgesproken format, was: ${omschrijfUitkomst(geannuleerd)}`);
    assert(!omschrijfUitkomst(geannuleerd).includes('door eToro'),
      'een geannuleerde order kan de gebruiker zelf geannuleerd hebben, dus niet "door eToro"');
    assert(omschrijfUitkomst({ ...basis, status: { id: 4, naam: 'Rejected', reden: null } }).includes('geweigerd door eToro'),
      'een weigering noemt eToro wel');

    // Het advies onder de melding hangt af van soort en status.
    assert(adviesBijUitkomst(geannuleerd).startsWith('Er is geen positie geopend'), 'koop niet uitgevoerd: geen positie');
    for (const id of [9, 10]) {
      assert(adviesBijUitkomst({ ...basis, status: { id, naam: '', reden: null } }).startsWith('Een deel van je order is wel uitgevoerd'),
        `koop met status ${id}: er staat wel een positie`);
    }
    const verkoopGeweigerd: GeplaatsteOrder = { ...basis, soort: 'verkoop', status: { id: 4, naam: 'Rejected', reden: null } };
    assert(adviesBijUitkomst(verkoopGeweigerd).startsWith('Je positie staat nog open'), 'verkoop niet uitgevoerd: positie staat nog open');
    assert(!adviesBijUitkomst(verkoopGeweigerd).includes('kopen'), 'een verkoop krijgt nooit het koopadvies');
    assert(adviesBijUitkomst({ ...verkoopGeweigerd, status: { id: 9, naam: '', reden: null } }).startsWith('Een deel van je positie is wel verkocht'),
      'verkoop gedeeltelijk uitgevoerd: een deel is wel verkocht');

    // De kaart verbergt alleen op positief bewijs.
    const wachtend: WachtendeOrder = {
      orderId: 384361926, instrumentId: 1, soort: 'markt', bedragUsd: 50, limietKoers: null,
      stopLoss: null, takeProfit: null, openTijd: null, statusId: null, symbool: 'SOL', naam: 'Solana', omgeving: 'demo',
    };
    assert(isAfgerond(wachtend, [gevuld]), 'een gevulde eigen order verdwijnt van de kaart');
    assert(isAfgerond(wachtend, [geannuleerd]), 'een geannuleerde eigen order verdwijnt van de kaart');
    assert(!isAfgerond(wachtend, [basis]), 'zonder status blijft de order staan');
    assert(!isAfgerond(wachtend, [wachtOpMarkt]), 'status 11 blijft staan');
    assert(!isAfgerond(wachtend, [{ ...gevuld, omgeving: 'real' }]), 'een order uit de andere omgeving telt niet');
    assert(!isAfgerond({ ...wachtend, orderId: null }, [gevuld]), 'een order zonder id blijft staan');
    assert(!isAfgerond(wachtend, []), 'een order van buiten Kader blijft staan');

    // Het saldo telt alleen de orders die in beeld blijven.
    const tweede: WachtendeOrder = { ...wachtend, orderId: 2, bedragUsd: 30 };
    const zichtbaar = [wachtend, tweede].filter(o => !isAfgerond(o, [gevuld]));
    const saldo = saldoOverOrders(100, zichtbaar);
    assert(saldo.wachtendeOrders === 1 && saldo.gereserveerdUsd === 30 && saldo.vrijSaldoUsd === 70,
      'een afgeronde order telt niet mee in het aantal en het gereserveerde bedrag');
    const onleesbaar = saldoOverOrders(100, [wachtend, { ...tweede, bedragUsd: null }]);
    assert(onleesbaar.gereserveerdUsd === null && onleesbaar.vrijSaldoUsd === 100 && onleesbaar.wachtendeOrders === 2,
      'een order zonder bedrag: niets aftrekken, wel tellen');
    assert(saldoOverOrders(20, [wachtend]).vrijSaldoUsd === 0, 'nooit onder nul');
    assert(saldoOverOrders(null, []).vrijSaldoUsd === null, 'geen credit blijft onbekend');

    assert(heeftVerseLopendeOrder([basis], 'demo', nu), 'een verse order zonder status houdt de extra sync aan');
    assert(!heeftVerseLopendeOrder([gevuld], 'demo', nu), 'een gevulde order niet');
    assert(!heeftVerseLopendeOrder([basis], 'real', nu), 'een order in de andere omgeving niet');
    assert(!heeftVerseLopendeOrder([{ ...basis, tijd: nu - EXTRA_SYNC_VENSTER_MS }], 'demo', nu), 'na tien minuten niet meer');

    // ruimOp rekent vanaf o.tijd, ook voor een order die nooit is opgevraagd (geen orderId).
    assert(ruimOp([{ ...basis, orderId: undefined, tijd: nu - BEWAAR_MS - 1 }], nu).length === 0,
      'een oude order zonder orderId wordt ook opgeruimd');

    // Na een aangenomen annulering: alleen status 7 is een succes.
    const geannuleerdNa = meldingNaAnnuleren(7);
    assert(geannuleerdNa.variant === 'gelukt' && geannuleerdNa.succes, 'status 7 is een geslaagde annulering');
    assert(meldingNaAnnuleren(9).variant === 'waarschuwing' && meldingNaAnnuleren(9).tekst.includes('positie in je portfolio'),
      'status 9: een deel staat als positie');
    assert(meldingNaAnnuleren(3).variant === 'waarschuwing' && meldingNaAnnuleren(3).tekst.startsWith('Te laat'),
      'status 3: de order was al uitgevoerd');
    assert(meldingNaAnnuleren(10).tekst === meldingNaAnnuleren(9).tekst, 'status 10 is voor de gebruiker hetzelfde als 9: er staat een deelpositie');
    for (const id of [6, 4, 8, null]) {
      const m = meldingNaAnnuleren(id);
      assert(m.variant === 'informatie' && !m.succes, `status ${id}: neutraal, niets beweren`);
    }
    // De order wacht gewoon door: dan zeggen dat hij nog open staat, niet dat het verzoek "binnen" is.
    for (const id of [1, 2, 5, 11, 12]) {
      const m = meldingNaAnnuleren(id);
      assert(m.titel === 'Order wacht nog' && !m.succes, `status ${id}: de order wacht nog`);
    }
    for (const id of [3, 9, 10, 6, 11, null]) {
      assert(!meldingNaAnnuleren(id).succes, `status ${id}: geen succeshaptiek`);
    }

    if (missers > 0) {
      console.error(`orderUitkomsten.ts self-check GEFAALD: ${missers} controle(s) klopten niet`);
      throw new Error('self-check gefaald');
    }
  });
});
