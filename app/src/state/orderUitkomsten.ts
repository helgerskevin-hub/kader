// Orders die Kader daadwerkelijk bij eToro heeft ingediend (soort 'ok' terug van plaatsKooporder of
// sluitPositie). Anders dan lopendeOrders.ts, waar we niet weten of de order is aangekomen, weten we
// dat hier wel: de vraag is alleen nog of eToro hem heeft gevuld, of dat hij is blijven wachten,
// geannuleerd of geweigerd. Dat laatste wil de gebruiker weten zonder zelf bij eToro te kijken.
//
// Dit bestand is bewust puur (geen netwerk, geen AsyncStorage), net als lopendeOrders.ts, zodat de
// opvraag- en opruimregels los te draaien zijn met de tests in orderUitkomsten.test.ts.
import { EtoroOmgeving, WachtendeOrder, isDefinitieveStatus, statusInGewoneTaal } from '../engine/etoro';
import { fmtBedrag } from '../engine/format';

export interface GeplaatsteOrder {
  // Dezelfde id als de x-request-id waarmee de order de deur uitging. Dient als sleutel in de lijst,
  // niet voor de opzoeking bij eToro: de lookup op referenceId gaf 404 (gemeten, zie moetOpvragen).
  verzoekId: string;
  orderId?: number;
  soort: 'koop' | 'verkoop';
  symbool: string;
  // Alleen bij verkoop: welke positie Kader sloot. Zo herkent de sluitingsmelding (zie
  // notifications/sluitingen.ts) een verkoop van Kader zelf en meldt ze die niet als "stop-loss
  // geraakt". Ontbreekt bij alles van vóór dit veld; daar valt die check terug op symbool.
  positionId?: number;
  omgeving: EtoroOmgeving;
  bedragUsd?: number;
  // epoch ms, het moment waarop de order de deur uitging.
  tijd: number;
  status?: { id: number; naam: string; reden: string | null };
  // epoch ms van de laatste keer dat Kader de status heeft opgevraagd.
  laatstGevraagd?: number;
  // De posities die eToro bij deze order noemt (positionExecutions). Alleen ter informatie: bij een
  // gedeeltelijke vulling (5) staat hier al een positie terwijl de rest nog wacht, dus verbergen
  // gaat op de status, niet hierop.
  positieIds?: number[];
}

// Na 24 uur zonder uitsluitsel stopt Kader met opvragen. Een order die zo lang wacht is geen bug in
// de sync, dat is gewoon een limietorder of een marktorder buiten handelstijd die nog niet geraakt
// is; verder blijven vragen levert dan niets op behalve verbruikt quotum.
export const OPVRAAG_VENSTER_MS = 24 * 60 * 60 * 1000;

// Een week bewaren, gerekend vanaf het plaatsen van de order (o.tijd, zie ruimOp), zodat een
// definitieve uitkomst niet al verdwenen is als de gebruiker de app een paar dagen niet opent en de
// melding dus nooit heeft gezien.
export const BEWAAR_MS = 7 * 24 * 60 * 60 * 1000;

// Het orderstatus-endpoint heeft geen eigen gemeten quotum, maar de sync doet toch al genoeg
// verzoeken per ronde; vijf per sync werkt een normale hoeveelheid wachtende orders binnen een paar
// rondes weg zonder de rest van de sync merkbaar te vertragen.
export const MAX_PER_SYNC = 5;

// Zonder orderId valt er niets op te vragen. Gemeten (28 sep 2026, demo): de lookup op referenceId
// (onze x-request-id) gaf 404, ook voor een order die eToro net met die referenceId had bevestigd.
// Alleen de lookup op orderId werkt, dus een order zonder orderId zou elke sync quotum kosten.
export function moetOpvragen(order: GeplaatsteOrder, nu: number): boolean {
  if (typeof order.orderId !== 'number') return false;
  if (order.status !== undefined && isDefinitieveStatus(order.status.id)) return false;
  return nu - order.tijd < OPVRAAG_VENSTER_MS;
}

// Oudste laatstGevraagd eerst (nooit opgevraagd = 0, dus die gaan voorop), zodat elke wachtende
// order op den duur aan de beurt komt in plaats van dat de eerste vijf van de lijst het quotum
// opmaken en de rest nooit bereikt wordt.
export function kiesOmOpTeVragen(orders: GeplaatsteOrder[], nu: number): GeplaatsteOrder[] {
  return orders
    .filter(o => moetOpvragen(o, nu))
    .sort((a, b) => (a.laatstGevraagd ?? 0) - (b.laatstGevraagd ?? 0))
    .slice(0, MAX_PER_SYNC);
}

// Gevuld (3) is het normale pad en geen nieuws: de order deed waarvoor hij bedoeld was. Alles wat
// in plaats daarvan definitief wordt (geweigerd, geannuleerd, verlopen, gedeeltelijk) is wél iets
// dat de gebruiker niet had verwacht toen hij de order plaatste.
export function isMeldenswaard(order: GeplaatsteOrder): boolean {
  const status = order.status;
  return status !== undefined && isDefinitieveStatus(status.id) && status.id !== 3;
}

// Een gevulde order blijft een dag staan in plaats van meteen te verdwijnen. Bij een verkoop moet de
// sluitingsmelding hem nog kunnen vinden, want eToro's historie loopt soms een sync achter op de
// orderstatus; anders zou een eigen verkoop op het doel als "doel gehaald door eToro" gemeld worden.
// Bij een koop om dezelfde reden andersom: eToro's portfolio kan de order nog minutenlang als
// wachtend meesturen, en alleen deze status zegt dan dat hij al gevuld is (zie isAfgerond). Kost
// niets: isMeldenswaard en moetOpvragen slaan een gevulde order toch al over.
export function ruimOp(orders: GeplaatsteOrder[], nu: number): GeplaatsteOrder[] {
  return orders.filter(o => {
    if (o.status?.id === 3 && nu - o.tijd >= OPVRAAG_VENSTER_MS) return false;
    if (nu - o.tijd >= BEWAAR_MS) return false;
    return true;
  });
}

// Weet Kader zeker dat deze wachtende order niet meer wacht? Alleen op positief bewijs: een eigen
// order met hetzelfde orderId waarvan de opgevraagde status definitief is (gevuld, geweigerd,
// geannuleerd, verlopen). Geen status, een onbekend id of een order van iemand anders: blijft staan,
// want een order ten onrechte verbergen verstopt geld dat echt vastzit.
export function isAfgerond(order: WachtendeOrder, geplaatst: GeplaatsteOrder[]): boolean {
  // Mutation note (no difference found): deze regel weglaten. Een geplaatste order heeft nooit orderId null (hooguit undefined), dus de vergelijking in de some() hieronder is dan al onwaar. Tried: OU5.
  if (order.orderId === null) return false;
  return geplaatst.some(o =>
    o.orderId === order.orderId
    && o.omgeving === order.omgeving
    && o.status !== undefined
    && isDefinitieveStatus(o.status.id),
  );
}

// Saldo over precies de orders die in beeld blijven, zodat het gereserveerde bedrag, het aantal en
// de lijst nooit uit elkaar lopen. Zelfde regels als bepaalSaldoStand in etoro.ts: één order zonder
// leesbaar bedrag maakt de optelling onbetrouwbaar, en dan wordt er niets afgetrokken.
export function saldoOverOrders(creditUsd: number | null, orders: WachtendeOrder[]): {
  vrijSaldoUsd: number | null; gereserveerdUsd: number | null; wachtendeOrders: number;
} {
  let gereserveerd = 0;
  for (const order of orders) {
    if (order.bedragUsd === null) return { vrijSaldoUsd: creditUsd, gereserveerdUsd: null, wachtendeOrders: orders.length };
    gereserveerd += order.bedragUsd;
  }
  return {
    vrijSaldoUsd: creditUsd === null ? null : Math.max(0, creditUsd - gereserveerd),
    gereserveerdUsd: gereserveerd,
    wachtendeOrders: orders.length,
  };
}

// Na een order synct Kader een tijdje extra vaak, want eToro's portfolio loopt achter. Zo lang:
// daarna is een order die nog wacht gewoon een wachtende order (limiet, of een dichte beurs).
export const EXTRA_SYNC_VENSTER_MS = 10 * 60 * 1000;

// Is er een eigen order van de laatste tien minuten waarvan de uitkomst nog niet definitief is?
export function heeftVerseLopendeOrder(geplaatst: GeplaatsteOrder[], omgeving: EtoroOmgeving, nu: number): boolean {
  return geplaatst.some(o =>
    o.omgeving === omgeving
    && nu - o.tijd < EXTRA_SYNC_VENSTER_MS
    && !(o.status !== undefined && isDefinitieveStatus(o.status.id)),
  );
}

// Orders staan altijd in dollars bij eToro, net als op de orderschermen zelf.
const DOLLARS = { valuta: 'USD' } as const;

export function omschrijfUitkomst(order: GeplaatsteOrder): string {
  // Datum erbij, niet alleen de tijd: de melding blijft tot BEWAAR_MS staan, en "van 14:05" zegt
  // na een paar dagen niets meer.
  const moment = new Date(order.tijd);
  const tijd = `${moment.toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' })} om ${moment.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' })}`;
  const bedrag = order.bedragUsd ? ` van ${fmtBedrag(order.bedragUsd, DOLLARS)}` : '';
  const onderwerp = order.soort === 'verkoop'
    ? `Je verkoop van ${order.symbool}`
    : `Je koop${bedrag} in ${order.symbool}`;

  if (!order.status) return `${onderwerp}, geplaatst op ${tijd}, is nog niet bevestigd door eToro.`;

  // Geen "door eToro" ervoor: een geannuleerde order kan de gebruiker net zo goed zelf geannuleerd
  // hebben. Alleen bij een weigering noemt statusInGewoneTaal eToro, want die komt altijd van eToro.
  const reden = order.status.reden ? ` eToro zegt: ${order.status.reden}` : '';
  return `${onderwerp}, geplaatst op ${tijd}, is ${statusInGewoneTaal(order.status.id)}.${reden}`;
}

// Wat de gebruiker nu met de uitkomst moet. Hangt af van de soort en de status: bij een gedeeltelijk
// uitgevoerde order (9, 10) staat er wel degelijk een positie, en bij een verkoop die niet doorging
// staat de positie juist nog open. Eén vaste zin onder alle meldingen klopte daardoor vaak niet.
export function adviesBijUitkomst(order: GeplaatsteOrder): string {
  const gedeeltelijk = order.status?.id === 9 || order.status?.id === 10;
  if (order.soort === 'verkoop') {
    return gedeeltelijk
      ? 'Een deel van je positie is wel verkocht. Verkoop het restant opnieuw als je hem helemaal wilt sluiten.'
      : 'Je positie staat nog open. Verkoop opnieuw als je hem wilt sluiten.';
  }
  return gedeeltelijk
    ? 'Een deel van je order is wel uitgevoerd; die positie staat in je portfolio. Koop niet het hele bedrag opnieuw.'
    : 'Er is geen positie geopend. Wil je alsnog kopen, plaats dan een nieuwe order.';
}

export interface AnnuleerMelding {
  variant: 'gelukt' | 'waarschuwing' | 'informatie';
  titel: string;
  tekst: string;
  // Alleen bij een echte annulering: succeshaptiek op een order die toch gevuld is, zegt het
  // tegenovergestelde van wat er gebeurd is.
  succes: boolean;
}

// Wat de gebruiker te zien krijgt nadat eToro een annuleerverzoek met 200 heeft aangenomen. Die 200
// zegt niets over de uitkomst (gemeten: ook een al gevulde order gaf 200 en bleef Filled), dus de
// melding hangt aan de status die Kader daarna opvraagt. null = opvragen lukte niet of eToro kende
// de order niet; dan niets beweren.
export function meldingNaAnnuleren(statusId: number | null): AnnuleerMelding {
  switch (statusId) {
    case 7:
      return { variant: 'gelukt', titel: 'Order geannuleerd', tekst: 'eToro heeft de order geannuleerd.', succes: true };
    case 9:
    case 10:
      // 10 (RejectedPartiallyFilled) is voor de gebruiker hetzelfde als 9: er staat een deelpositie.
      return {
        variant: 'waarschuwing',
        titel: 'Gedeeltelijk uitgevoerd',
        tekst: 'Gedeeltelijk uitgevoerd: een deel staat als positie in je portfolio, de rest is geannuleerd.',
        succes: false,
      };
    case 3:
      return {
        variant: 'waarschuwing',
        titel: 'Te laat',
        tekst: 'Te laat: eToro had de order al uitgevoerd. De positie staat in je portfolio.',
        succes: false,
      };
    case 1:
    case 2:
    case 5:
    case 11:
    case 12:
      // De order wacht gewoon door: de annulering heeft (nog) niet gewerkt. Niet doen alsof.
      return {
        variant: 'waarschuwing',
        titel: 'Order wacht nog',
        tekst: 'eToro nam het verzoek aan, maar de order staat nog open. Kijk zo nog eens, en annuleer opnieuw als hij blijft staan.',
        succes: false,
      };
    default:
      // 6 (wordt geannuleerd), elke andere status, of geen status: het verzoek is binnen, meer niet.
      return {
        variant: 'informatie',
        titel: 'Annulering doorgegeven',
        tekst: 'eToro heeft het verzoek ontvangen. Kijk of de order uit Wachtende orders verdwijnt zonder dat er een nieuwe positie bij komt.',
        succes: false,
      };
  }
}
