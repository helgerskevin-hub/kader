// Regels van orderUitkomsten.ts, zie docs/testregels.md (OU1 t/m OU10).
import { describe, it, expect } from 'vitest';
import type { WachtendeOrder } from '../engine/etoro';
import {
  GeplaatsteOrder, OPVRAAG_VENSTER_MS, BEWAAR_MS, MAX_PER_SYNC, EXTRA_SYNC_VENSTER_MS,
  moetOpvragen, kiesOmOpTeVragen, isMeldenswaard, ruimOp, isAfgerond, heeftVerseLopendeOrder,
  omschrijfUitkomst, adviesBijUitkomst, meldingNaAnnuleren,
} from './orderUitkomsten';

const nu = 1_800_000_000_000;
const order = (o: Partial<GeplaatsteOrder> = {}): GeplaatsteOrder =>
  ({ verzoekId: 'a', orderId: 1, soort: 'koop', symbool: 'SOL', omgeving: 'demo', bedragUsd: 50, tijd: nu - 1000, ...o });
const status = (id: number, reden: string | null = null) => ({ id, naam: 'x', reden });
const wachtend = (o: Partial<WachtendeOrder>): WachtendeOrder => ({ orderId: 1, omgeving: 'demo', bedragUsd: 10, ...o } as WachtendeOrder);

describe('orderUitkomsten', () => {
  it('OU1: een order wordt opgevraagd zolang hij een orderId heeft, nog niet definitief is en binnen 24 uur is geplaatst', () => {
    expect(moetOpvragen(order(), nu)).toBe(true);
    expect(moetOpvragen(order({ orderId: undefined }), nu)).toBe(false);
    expect(moetOpvragen(order({ status: status(3) }), nu)).toBe(false);
    expect(moetOpvragen(order({ status: status(5) }), nu)).toBe(true);
    expect(moetOpvragen(order({ tijd: nu - OPVRAAG_VENSTER_MS + 1 }), nu)).toBe(true);
    expect(moetOpvragen(order({ tijd: nu - OPVRAAG_VENSTER_MS }), nu)).toBe(false);
  });

  it('OU2: per sync gaan er hooguit vijf orders langs, de langst niet opgevraagde eerst en nooit opgevraagde voorop', () => {
    const lijst = Array.from({ length: 8 }, (_, i) => order({ verzoekId: `v${i}`, laatstGevraagd: nu - 100 * (i + 1) }));
    lijst.push(order({ verzoekId: 'nieuw' }));
    const gekozen = kiesOmOpTeVragen(lijst, nu);
    expect(gekozen).toHaveLength(MAX_PER_SYNC);
    expect(gekozen.map(o => o.verzoekId)).toEqual(['nieuw', 'v7', 'v6', 'v5', 'v4']);
    expect(kiesOmOpTeVragen([order({ orderId: undefined })], nu)).toEqual([]);
  });

  it('OU3: een uitkomst is meldenswaard als hij definitief is en niet gevuld', () => {
    expect(isMeldenswaard(order())).toBe(false);
    expect(isMeldenswaard(order({ status: status(1) }))).toBe(false);
    expect(isMeldenswaard(order({ status: status(5) }))).toBe(false);
    expect(isMeldenswaard(order({ status: status(3) }))).toBe(false);
    for (const id of [4, 7, 8, 9, 10]) expect(isMeldenswaard(order({ status: status(id) }))).toBe(true);
  });

  it('OU4: een gevulde order blijft een dag staan en alles blijft een week, gerekend vanaf het plaatsen', () => {
    const gevuld = order({ status: status(3) });
    expect(ruimOp([gevuld], nu)).toHaveLength(1);
    expect(ruimOp([{ ...gevuld, tijd: nu - OPVRAAG_VENSTER_MS + 1 }], nu)).toHaveLength(1);
    expect(ruimOp([{ ...gevuld, tijd: nu - OPVRAAG_VENSTER_MS }], nu)).toHaveLength(0);
    const wacht = order({ status: status(1) });
    expect(ruimOp([{ ...wacht, tijd: nu - BEWAAR_MS + 1 }], nu)).toHaveLength(1);
    expect(ruimOp([{ ...wacht, tijd: nu - BEWAAR_MS }], nu)).toHaveLength(0);
    expect(ruimOp([order({ status: status(7), tijd: nu - OPVRAAG_VENSTER_MS })], nu)).toHaveLength(1);
  });

  it('OU5: een wachtende order geldt alleen als afgerond met een eigen order met hetzelfde id, dezelfde omgeving en een definitieve status', () => {
    const klaar = order({ orderId: 5, status: status(3) });
    expect(isAfgerond(wachtend({ orderId: 5 }), [klaar])).toBe(true);
    expect(isAfgerond(wachtend({ orderId: 6 }), [klaar])).toBe(false);
    expect(isAfgerond(wachtend({ orderId: 5, omgeving: 'real' }), [klaar])).toBe(false);
    expect(isAfgerond(wachtend({ orderId: 5 }), [order({ orderId: 5 })])).toBe(false);
    expect(isAfgerond(wachtend({ orderId: 5 }), [order({ orderId: 5, status: status(1) })])).toBe(false);
    expect(isAfgerond(wachtend({ orderId: null }), [order({ orderId: undefined, status: status(3) })])).toBe(false);
    expect(isAfgerond(wachtend({ orderId: 5 }), [])).toBe(false);
  });

  it('OU6: na een verse eigen order in dezelfde omgeving wordt tien minuten extra vaak gesynct, tot de uitkomst definitief is', () => {
    const vers = (o: Partial<GeplaatsteOrder>) => order({ tijd: nu - 1000, ...o });
    expect(heeftVerseLopendeOrder([vers({})], 'demo', nu)).toBe(true);
    expect(heeftVerseLopendeOrder([vers({ status: status(1) })], 'demo', nu)).toBe(true);
    expect(heeftVerseLopendeOrder([vers({ status: status(3) })], 'demo', nu)).toBe(false);
    expect(heeftVerseLopendeOrder([vers({})], 'real', nu)).toBe(false);
    expect(heeftVerseLopendeOrder([vers({ tijd: nu - EXTRA_SYNC_VENSTER_MS + 1 })], 'demo', nu)).toBe(true);
    expect(heeftVerseLopendeOrder([vers({ tijd: nu - EXTRA_SYNC_VENSTER_MS })], 'demo', nu)).toBe(false);
    expect(heeftVerseLopendeOrder([vers({ omgeving: 'real' }), vers({ tijd: nu - EXTRA_SYNC_VENSTER_MS })], 'demo', nu)).toBe(false);
    expect(heeftVerseLopendeOrder([], 'demo', nu)).toBe(false);
  });

  it('OU7: de uitleg noemt koop of verkoop, het bedrag in dollars, de status in gewone taal en de reden van eToro', () => {
    const koop = omschrijfUitkomst(order({ bedragUsd: 1234.5, status: status(4, 'Onvoldoende saldo') }));
    expect(koop).toContain('Je koop van $1,234.50 in SOL');
    expect(koop).toContain('is geweigerd door eToro.');
    expect(koop).toContain(' eToro zegt: Onvoldoende saldo');
    const zonderBedrag = omschrijfUitkomst(order({ bedragUsd: undefined, status: status(7) }));
    expect(zonderBedrag).toContain('Je koop in SOL, geplaatst op');
    expect(zonderBedrag).toMatch(/is geannuleerd\.$/);
    expect(omschrijfUitkomst(order({ bedragUsd: 0, status: status(7) }))).toContain('Je koop in SOL');
    const verkoop = omschrijfUitkomst(order({ soort: 'verkoop', bedragUsd: 99, status: status(8) }));
    expect(verkoop).toContain('Je verkoop van SOL, geplaatst op');
    expect(verkoop).not.toContain('99');
  });

  it('OU8: zonder status zegt de uitleg dat eToro de order nog niet bevestigde, met datum en tijd van het plaatsen', () => {
    const tekst = omschrijfUitkomst(order({ verzoekId: 'z', tijd: new Date(2026, 8, 14, 14, 5).getTime() }));
    expect(tekst).toMatch(/^Je koop van \$50\.00 in SOL, geplaatst op .+ om .+, is nog niet bevestigd door eToro\.$/);
    expect(tekst).toContain('14');
  });

  it('OU9: het advies hangt af van koop of verkoop en van gedeeltelijk uitgevoerd (9 en 10) of niet', () => {
    const advies = (soort: 'koop' | 'verkoop', id?: number) => adviesBijUitkomst(order({ soort, status: id === undefined ? undefined : status(id) }));
    expect(advies('verkoop', 9)).toBe(advies('verkoop', 10));
    expect(advies('koop', 9)).toBe(advies('koop', 10));
    expect(advies('verkoop', 9)).toContain('Verkoop het restant opnieuw');
    expect(advies('verkoop', 4)).toBe('Je positie staat nog open. Verkoop opnieuw als je hem wilt sluiten.');
    expect(advies('koop', 9)).toContain('Koop niet het hele bedrag opnieuw');
    expect(advies('koop', 4)).toBe('Er is geen positie geopend. Wil je alsnog kopen, plaats dan een nieuwe order.');
    expect(advies('koop')).toBe(advies('koop', 4));
    expect(advies('verkoop')).toBe(advies('verkoop', 4));
  });

  it('OU10: de melding na annuleren hangt aan de opgevraagde status, en alleen een echte annulering geeft succes', () => {
    expect(meldingNaAnnuleren(7)).toEqual({ variant: 'gelukt', titel: 'Order geannuleerd', tekst: 'eToro heeft de order geannuleerd.', succes: true });
    for (const id of [9, 10]) {
      expect(meldingNaAnnuleren(id)).toMatchObject({ variant: 'waarschuwing', titel: 'Gedeeltelijk uitgevoerd', succes: false });
      expect(meldingNaAnnuleren(id).tekst).toContain('de rest is geannuleerd');
    }
    expect(meldingNaAnnuleren(3)).toMatchObject({ variant: 'waarschuwing', titel: 'Te laat', succes: false });
    expect(meldingNaAnnuleren(3).tekst).toContain('al uitgevoerd');
    for (const id of [1, 2, 5, 11, 12]) {
      expect(meldingNaAnnuleren(id)).toMatchObject({ variant: 'waarschuwing', titel: 'Order wacht nog', succes: false });
      expect(meldingNaAnnuleren(id).tekst).toContain('de order staat nog open');
    }
    for (const id of [6, 4, 99, null]) {
      expect(meldingNaAnnuleren(id)).toMatchObject({ variant: 'informatie', titel: 'Annulering doorgegeven', succes: false });
      expect(meldingNaAnnuleren(id).tekst).toContain('Wachtende orders');
    }
  });
});
