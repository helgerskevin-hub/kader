import { PortfolioTrade, nieuweId } from '../state/portfolioTypes';
import { ETORO_TRADABLE } from './opportunities';
import { COIN_INFO } from './coinInfo';
import { EtoroEligibility, StopLossLimiet, kiesLimiet } from './etoroLimieten';
import { naarEtoroSymbool, vanEtoroSymbool, koersFactor } from './etoroSymbolen';

// Alleen in een dev-build mag een nep-server (scripts/etoro-mock-server.ts) de plek van eToro
// innemen, via EXPO_PUBLIC_ETORO_MOCK_URL. Een release-build heeft __DEV__ op false en praat dus
// altijd met eToro zelf, wat er ook in de omgeving staat.
const MOCK_URL = typeof __DEV__ !== 'undefined' && __DEV__ ? process.env.EXPO_PUBLIC_ETORO_MOCK_URL : undefined;
const BASIS_URL = MOCK_URL || 'https://public-api.etoro.com/api';
// Lezen mag kort falen; een schrijfactie krijgt langer de tijd, want afbreken lost daar niets op
// (zie EtoroFout.afgebroken) en een order die net onderweg is wil je niet zelf onbeslist maken.
const LEES_TIMEOUT = 15_000;
const SCHRIJF_TIMEOUT = 30_000;

// eToro valideert X-Request-Id als een echt GUID; nieuweId() (base36) volstaat niet.
export function guid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export type EtoroOmgeving = 'real' | 'demo';

export interface EtoroSleutels {
  apiKey: string;
  userKey: string;
  // Ontbreekt = 'real'. Gemeten: eToro geeft één sleutel uit die zowel demo als echt mag handelen,
  // dus dezelfde sleutel wordt op allebei de paden geaccepteerd. Deze waarde kiest via demoPad()
  // het PAD, en dat pad is het enige dat speelgeld van echt geld scheidt. Een verkeerde waarde hier
  // levert dus GEEN nette 401 op maar een echte order op je echte account.
  omgeving?: EtoroOmgeving;
}

export interface EtoroPositie {
  positionID: number;
  instrumentID: number;
  isBuy: boolean;
  amount?: number;
  initialAmountInDollars?: number;
  units: number;
  openRate: number;
  openDateTime: string;
  stopLossRate?: number;
  takeProfitRate?: number;
  // Niet gemeten op een positie, wel op een order (zie hierboven). Ontbreekt hij, dan vangt
  // echtNiveau() het "geen stop"-getal alsnog af.
  isNoStopLoss?: boolean;
  isNoTakeProfit?: boolean;
  // De order waaruit deze positie ontstond. Niet gemeten; eToro schrijft orderID en orderId door
  // elkaar, dus beide. Ontbreekt hij, dan valt er niets te koppelen en blijft de order gewoon staan.
  orderID?: number;
  orderId?: number;
}

// Een kooporder die nog niet gevuld is: een limietorder, of een marktorder op een instrument
// waarvan de beurs dicht is (een aandeel buiten handelsuren). eToro houdt het bedrag daarvan vast,
// maar telt het WEL nog mee in `credit`. Gemeten door de gebruiker: met een wachtende kooporder op
// een aandeel stond het gereserveerde bedrag in Kader gewoon als beschikbaar geld, en een koop die
// je daarop baseerde werd door eToro geweigerd omdat het geld er niet meer was.
//
// De veldnamen staan hier ruim: niets hiervan is tegen een echte respons gemeten, en Kader mag niet
// stilzwijgend het verkeerde getal tonen. Herkent hij het bedrag van een order niet, dan telt die
// order als onbekend en zegt de app dat ook, in plaats van er nul van te maken.
//
// De hoofdletters verschillen per lijst: eToro's docs schrijven orderID/instrumentID voor de
// limietorders, een derde partij orderId/instrumentId voor de wachtende marktorders. Daarom beide
// schrijfwijzen, net als bij de historie (positieIdVan).
export interface EtoroWachtendeOrder {
  orderID?: number;
  orderId?: number;
  instrumentID?: number;
  instrumentId?: number;
  isBuy?: boolean;
  // Alleen bij een limietorder: de koers waarop hij moet vullen.
  rate?: number;
  amount?: number;
  // Het bedrag dat eToro voor een wachtende marktorder vasthoudt.
  frozenAmount?: number;
  initialAmountInDollars?: number;
  investmentAmount?: number;
  totalAmount?: number;
  units?: number;
  amountInUnits?: number;
  leverage?: number;
  stopLossRate?: number;
  takeProfitRate?: number;
  isNoStopLoss?: boolean;
  isNoTakeProfit?: boolean;
  openDateTime?: string;
  lastUpdate?: string;
  executionType?: unknown;
  statusId?: number;
  orderType?: unknown;
}

// Posities zitten genest onder clientPortfolio (geverifieerd tegen de echte API-respons). De
// orderlijsten niet. Een eerdere versie nam aan dat `orders` DE lijst met wachtende orders was,
// maar volgens eToro's docs staan daar alleen de limietorders in; de marktorders die op een
// gesloten beurs wachten staan in `ordersForOpen`. Juist die hielden het geld vast uit de melding
// hierboven. `ordersForClose` zijn sluitorders op bestaande posities en reserveren geen geld.
//
// Gemeten op 28 sep 2026 (demo, lege lijsten): eToro stuurt altijd orders, stockOrders,
// entryOrders, exitOrders, ordersForOpen, ordersForClose en ordersForCloseMultiple mee. Welke
// wachtende koop in welke lijst belandt is met een gevulde lijst nog niet gezien, dus stockOrders en
// entryOrders tellen ook mee (ontdubbeld op orderId). exitOrders zijn sluitorders, net als
// ordersForClose. pendingOrders is een gok van vóór de meting en blijft alleen als terugval.
export interface EtoroPortfolioRespons {
  clientPortfolio?: {
    credit?: number;
    unrealizedPnL?: number;
    positions?: EtoroPositie[];
    // CopyTrader-relaties. Ruw gelaten: de velden zijn niet gemeten, zie berekenHandelskapitaal en
    // leesMirrors in etoroTraders.ts.
    mirrors?: unknown[];
    orders?: EtoroWachtendeOrder[];
    stockOrders?: EtoroWachtendeOrder[];
    ordersForOpen?: EtoroWachtendeOrder[];
    ordersForClose?: EtoroWachtendeOrder[];
    entryOrders?: EtoroWachtendeOrder[];
    pendingOrders?: EtoroWachtendeOrder[];
  };
}

export interface EtoroInstrument {
  instrumentID: number;
  symbolFull?: string;
  ticker?: string;
  instrumentDisplayName?: string;
  instrumentTypeID?: number;
}

interface FetchOpties {
  // De meeste endpoints zitten op v1; eligibility bestaat alleen als v2.
  versie?: 'v1' | 'v2';
  // Een body aanwezig = POST. Zonder body blijft het een GET, zodat de bestaande aanroepen
  // ongewijzigd blijven werken.
  body?: unknown;
  // Overschrijft die afleiding. Nodig voor de PATCH op posities en voor een POST zonder body.
  methode?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  // De aanroeper levert 'm, zodat een handmatige herhaling van een order dezelfde id hergebruikt.
  verzoekId?: string;
  // Langere timeout, en de aanroeper mag een afgebroken poging niet als "mislukt" opvatten.
  schrijft?: boolean;
}

// Waar het /demo/-segment staat verschilt per endpointgroep en is niet uit één regel af te leiden.
// Verkeerd gokken betekent een echte order op een echt account, dus een pad dat hier niet in staat
// levert een fout op in plaats van stilzwijgend het echte pad. Links het echte pad (prefix), rechts
// wat er in demo gebruikt wordt; identiek betekent dat het endpoint niet accountgebonden is.
//
// Uit eToro's developer portal: orders, market-close-orders en eligibility hebben elk een eigen
// gedocumenteerd demo-pad, en het /demo/-segment komt steeds na `execution` of `info`. Portfolio en
// historie volgen datzelfde patroon maar zijn nog niet tegen een echte demo-sleutel bevestigd;
// scripts/etoro-demo-order.ts probeert ze en meldt welk pad werkt.
//
// Let op hoe onregelmatig het is: bij orders en market-close komt /demo/ achter `execution`, bij
// portfolio en eligibility achter `info`, maar bij het wijzigen van een positie direct achter
// `trading`. Precies daarom een tabel en geen regel.
const DEMO_PADEN: ReadonlyArray<readonly [string, string]> = [
  ['/me', '/me'],
  ['/market-data/', '/market-data/'],
  ['/trading/info/eligibility', '/trading/info/demo/eligibility'],
  ['/trading/info/portfolio', '/trading/info/demo/portfolio'],
  // Uit de docs, nog niet gemeten. De ':' hoort bij het pad, niet bij de querystring.
  ['/trading/info/orders:lookup', '/trading/info/demo/orders:lookup'],
  // Gemeten: hier zit /demo/ tussen `trade` en `history`. /trading/info/demo/trade/history geeft
  // RouteNotFound. Let op waarom dit ertoe doet: het echte pad antwoordt gewoon met 200 en echte
  // historie, dus een verkeerde gok had hier stilzwijgend het echte account gelezen.
  ['/trading/info/trade/history', '/trading/info/trade/demo/history'],
  ['/trading/execution/orders', '/trading/execution/demo/orders'],
  ['/trading/execution/market-close-orders/', '/trading/execution/demo/market-close-orders/'],
  // Gemeten: PATCH /api/v2/trading/demo/positions/{id} geeft 202 en verzet de stop echt.
  // De drie andere plaatsingen van het /demo/-segment gaven allemaal RouteNotFound.
  ['/trading/positions/', '/trading/demo/positions/'],
  // Copy trading (de CopyTrader van eToro zelf). Uit de docs, nog niet gemeten: in demo komt /demo/
  // direct achter /trading/copy, ook voor eligibility, close en het opvragen van de uitkomst.
  ['/trading/copy', '/trading/copy/demo'],
  // Openbare gegevens over andere gebruikers: ranglijst, rendement, live portfolio. Niet
  // accountgebonden, dus in demo hetzelfde pad.
  ['/user-info/', '/user-info/'],
  ['/portfolios/', '/portfolios/'],
];

// Alleen het pad zelf vergelijken; de querystring blijft ongemoeid achter het pad hangen.
export function demoPad(pad: string): string {
  const vraag = pad.indexOf('?');
  const kaal = vraag === -1 ? pad : pad.slice(0, vraag);
  const staart = vraag === -1 ? '' : pad.slice(vraag);

  // Langste treffer wint, zodat /trading/info/portfolio niet per ongeluk op een kortere prefix valt.
  // Een treffer moet op een padgrens eindigen: zonder die eis zou '/me' ook op een toekomstig
  // '/messages' matchen en dat pad stilzwijgend doorlaten in plaats van te gooien.
  let beste: readonly [string, string] | null = null;
  for (const regel of DEMO_PADEN) {
    if (!kaal.startsWith(regel[0])) continue;
    const rest = kaal.slice(regel[0].length);
    if (rest !== '' && !regel[0].endsWith('/') && !rest.startsWith('/')) continue;
    if (!beste || regel[0].length > beste[0].length) beste = regel;
  }
  if (!beste) throw new Error(`Geen demo-pad bekend voor ${kaal}. Kader stuurt dit niet naar het echte account.`);
  return beste[1] + kaal.slice(beste[0].length) + staart;
}

// Haalt uit een foutbody de reden die een gebruiker verder helpt, of '' als eToro niets zegt wat we
// niet al in de melding zetten. eToro antwoordt op een 401 steevast met errorCode en errorMessage
// allebei op "Unauthorized" (gemeten, zie etoroFetch), en dat is precies de mededeling die de
// melding eromheen al veel uitgebreider doet.
//
// Geëxporteerd omdat dit de enige regel is die bepaalt of er rauwe API-tekst in beeld komt; los te
// toetsen met de self-check onderaan dit bestand.
export function eigenlijkeFoutreden(body: string): string {
  const kaal = body.trim();
  if (!kaal) return '';

  let reden = kaal;
  try {
    const ontleed = JSON.parse(kaal) as { errorMessage?: unknown; message?: unknown };
    const uitJson = ontleed.errorMessage ?? ontleed.message;
    // Geen bruikbaar veld: dan liever niets tonen dan een stuk rauwe JSON.
    if (typeof uitJson !== 'string' || !uitJson.trim()) return '';
    reden = uitJson.trim();
  } catch {
    // Geen JSON. Een korte platte tekst mag door, een brok HTML (een gateway-pagina) niet.
    if (kaal.startsWith('<')) return '';
  }

  // "Unauthorized" en "Forbidden" zijn de statuscode in woorden, geen reden.
  if (/^(unauthorized|forbidden|access denied)\.?$/i.test(reden)) return '';
  return reden.slice(0, 200);
}

// status null = we hebben nooit een antwoord gezien (netwerkfout of timeout).
export class EtoroFout extends Error {
  constructor(bericht: string, readonly status: number | null, readonly afgebroken = false) {
    super(bericht);
    this.name = 'EtoroFout';
  }
}

// Wat betekent deze statuscode voor een schrijfactie? 'fout' = eToro heeft 'm afgewezen, er is
// zeker niets gebeurd. 'onbekend' = het kan uitgevoerd zijn; dan verzoenen, nooit herhalen.
export function duidOrderStatus(status: number): 'ok' | 'fout' | 'onbekend' {
  if (status >= 200 && status < 300) return 'ok';
  if (status >= 400 && status < 500) return 'fout';
  return 'onbekend';
}

export async function etoroFetch<T>(pad: string, sleutels: EtoroSleutels, opties: FetchOpties = {}): Promise<T> {
  const { versie = 'v1', body, methode, verzoekId, schrijft = false } = opties;
  const werkelijkPad = (sleutels.omgeving ?? 'real') === 'demo' ? demoPad(pad) : pad;

  // Promise.race liet de fetch gewoon doorlopen; een AbortController breekt 'm echt af.
  const controller = new AbortController();
  const wekker = setTimeout(() => controller.abort(), schrijft ? SCHRIJF_TIMEOUT : LEES_TIMEOUT);

  let res: Response;
  try {
    res = await fetch(`${BASIS_URL}/${versie}${werkelijkPad}`, {
      method: methode ?? (body === undefined ? 'GET' : 'POST'),
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
      headers: {
        'x-api-key': sleutels.apiKey,
        'x-user-key': sleutels.userKey,
        'x-request-id': verzoekId ?? guid(),
        'Accept': 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
    });
  } catch (e) {
    const afgebroken = controller.signal.aborted;
    throw new EtoroFout(
      afgebroken ? 'Geen antwoord van eToro binnen de tijd.' : 'Geen verbinding met eToro.',
      null,
      afgebroken,
    );
  } finally {
    clearTimeout(wekker);
  }

  if (res.status === 401 || res.status === 403) {
    // Noem de omgeving erbij, maar geef er niet de schuld aan. Eerder zei deze melding dat je
    // waarschijnlijk op de verkeerde omgeving stond; dat kan niet kloppen, want eToro geeft één
    // sleutel uit die op allebei de paden werkt (zie de meting verderop in dit bestand). Met een
    // goede sleutel hoort hier dus geen 401 te staan, ongeacht demo of echt. Wat er dan wél aan de
    // hand is: de sleutel is bij eToro ingetrokken of opnieuw aangemaakt, of er staat een nieuwe
    // api-sleutel naast een oude user-sleutel. In beide gevallen moeten beide velden opnieuw.
    //
    // De foutbody hoort hier net zo goed bij als bij elke andere status hieronder; die stond er
    // eerder niet, dus eToro's eigen woorden bleven onzichtbaar op precies de fout waar iemand op
    // vastloopt.
    //
    // Gemeten op 2026-09-03 tegen public-api.etoro.com: op een 401 antwoordt eToro ALTIJD met
    // {"errorCode":"Unauthorized","errorMessage":"Unauthorized"}, of je nu een verzonnen api-sleutel
    // stuurt, de user-sleutel weglaat of helemaal geen sleutels meestuurt. Die tekst er blind bij
    // plakken maakt de melding dus alleen langer en enger zonder iets toe te voegen. Daarom alleen
    // tonen wat verder gaat dan dat ene woord: zegt eToro ooit wél welk veld fout is (of geeft een
    // 403 een echte reden), dan staat het er, en anders blijft het weg.
    const tekst = await res.text().catch(() => '');
    const detail = eigenlijkeFoutreden(tekst);
    const inDemo = (sleutels.omgeving ?? 'real') === 'demo';
    const waar = inDemo ? 'demo-account' : 'echte account';
    // 401 en 403 zijn verschillende verhalen en verdienen verschillend advies. 401 = eToro kent
    // deze sleutelcombinatie niet, dus opnieuw invullen helpt. 403 = de sleutel klopt maar mag dit
    // niet, en dan is opnieuw invullen zinloos: dan mist de scope en moet je bij eToro een sleutel
    // met de juiste rechten maken.
    const uitleg =
      res.status === 403
        ? `eToro kent je sleutel wel, maar geeft hem geen toegang tot je ${waar}. Dat is een kwestie van rechten, niet van overtikken: maak bij eToro een sleutel aan met leesrecht (en, als je wilt handelen, schrijfrecht) voor deze omgeving.`
        : `eToro accepteert je sleutel niet op je ${waar}. Dezelfde sleutel hoort in demo en in echt te werken, dus dit ligt niet aan de schakelaar. Meestal staat er een nieuwe publieke sleutel naast een oude User Key: eToro toont die User Key maar één keer, dus na het aanmaken van een nieuwe sleutel moet je beide velden opnieuw invullen.`;
    throw new EtoroFout(
      `${uitleg}${detail ? ` eToro zegt: ${detail}` : ''}`,
      res.status,
    );
  }
  if (res.status === 429) {
    throw new EtoroFout('Te veel aanvragen bij eToro. Probeer het over een minuut opnieuw.', res.status);
  }
  if (!res.ok) {
    // ponytail: foutbody meesturen ipv alleen de statuscode, anders is de oorzaak niet te achterhalen
    const tekst = await res.text().catch(() => '');
    throw new EtoroFout(`eToro gaf een fout terug (${res.status}).${tekst ? ' ' + tekst.slice(0, 500) : ''}`, res.status);
  }

  // Het lezen van de body zat eerst buiten elke afhandeling. Een geslaagde schrijfactie die een
  // lege of niet-JSON body teruggeeft (een 202 mag dat) werd daardoor een kale SyntaxError zonder
  // status, en dus een gelukte order die als onclassificeerbare fout eindigde. De status telt hier,
  // niet de body: een 2xx is geslaagd, ook als er niets in staat.
  const tekst = await res.text().catch(() => '');
  if (!tekst.trim()) return undefined as T;
  try {
    return JSON.parse(tekst) as T;
  } catch {
    throw new EtoroFout(`eToro gaf een onleesbaar antwoord (${res.status}).`, res.status);
  }
}

// Pad geverifieerd tegen eToro's publieke API (real-account). Het demo-pad komt uit DEMO_PADEN en
// is nog niet tegen een echte demo-sleutel bevestigd.
export async function haalEtoroPortfolio(sleutels: EtoroSleutels): Promise<EtoroPortfolioRespons> {
  return etoroFetch<EtoroPortfolioRespons>('/trading/info/portfolio', sleutels);
}

// ---------- Account ----------

export interface EtoroAccount {
  gcid?: number;
  realCid?: number;
  demoCid?: number;
  username?: string;
  scopes?: string[];
}

export async function haalAccountInfo(sleutels: EtoroSleutels): Promise<EtoroAccount> {
  return etoroFetch<EtoroAccount>('/me', sleutels);
}

// Geverifieerd tegen een echte respons van /api/v1/me: eToro geeft scopes als
// 'etoro-public:trade.demo:write' en 'etoro-public:trade.real:write', per omgeving apart.
//
// Exact vergelijken, geen patroon. Een eerdere versie zocht op woorden als 'write', en die zei ja
// tegen 'etoro-public:agent-portfolio:write': een scope die niets met handelen te maken heeft zou
// dan de koopknop ontgrendelen. Hernoemt eToro deze scopes ooit, dan valt handelen uit. Dat is de
// goede kant om op te falen.
const HANDELSSCOPE: Record<EtoroOmgeving, string> = {
  real: 'etoro-public:trade.real:write',
  demo: 'etoro-public:trade.demo:write',
};

export function magHandelenVolgensScopes(scopes: string[] | null | undefined, omgeving: EtoroOmgeving): boolean {
  if (!Array.isArray(scopes)) return false;
  return scopes.includes(HANDELSSCOPE[omgeving]);
}

// Wat er van je cash echt te besteden is, en wat er vastzit in orders die nog niet gevuld zijn.
export interface SaldoStand {
  // clientPortfolio.credit min het gereserveerde bedrag. null = eToro gaf `credit` niet mee; dan
  // liever geen betaalbaarheidscontrole dan een verzonnen bedrag.
  besteedbaarUsd: number | null;
  // Het kale getal van eToro, voor de uitleg naast het bedrag.
  creditUsd: number | null;
  // Wat er vastzit in wachtende orders. 0 als er geen orders wachten, null als er wél orders
  // wachten maar Kader het bedrag ervan niet kan lezen.
  gereserveerdUsd: number | null;
  wachtendeOrders: number;
}

const positiefGetal = (waarde: unknown): number | null =>
  typeof waarde === 'number' && isFinite(waarde) && waarde > 0 ? waarde : null;

// Het eerste bedrag dat als getal te lezen is. Geen optelling van alle velden: het zijn mogelijke
// namen voor hetzelfde bedrag, niet losse bedragen.
function orderBedrag(order: EtoroWachtendeOrder): number | null {
  for (const waarde of [order.amount, order.frozenAmount, order.initialAmountInDollars, order.investmentAmount, order.totalAmount]) {
    const bedrag = positiefGetal(waarde);
    if (bedrag !== null) return bedrag;
  }
  return null;
}

type OrderSoort = 'markt' | 'limiet';

// Welke lijsten tellen als orders die geld vasthouden. Gedeeld door het saldo en de orderlijst,
// zodat het aantal op de saldokaart en het aantal regels in de lijst nooit uit elkaar lopen.
//
// Eerder pakte het saldo de eerste array uit orders/entryOrders/pendingOrders. Stuurt eToro dan
// `orders: []` (geen limietorders) naast een gevulde ordersForOpen, dan werd die tweede lijst
// genegeerd en stond het vastgezette geld weer als besteedbaar. Nu tellen orders en ordersForOpen
// allebei mee. De oude gokken tellen alleen als geen van beide er is, anders zou dezelfde order
// onder twee namen dubbel afgetrokken kunnen worden.
//
// Een open positie met hetzelfde orderID verbergt de order hier bewust niet. Die koppeling is niet
// gemeten, en bij een gedeeltelijke vulling zit er nog geld vast. Liever een gevulde order even
// dubbel tellen dan vastgezet geld als besteedbaar tonen. Een eigen order met een definitieve
// status valt in PortfolioProvider weg (zie isAfgerond); orderID op een positie wordt nog wel
// gelezen voor de dev-log hieronder.
//
// null = eToro stuurde geen enkele lijst mee.
function wachtendeLijsten(portfolio: EtoroPortfolioRespons): { soort: OrderSoort; order: EtoroWachtendeOrder }[] | null {
  const cp = portfolio.clientPortfolio;
  // Een null of kale waarde in de lijst wordt een lege order: die telt dan als onleesbaar mee in
  // plaats van de hele sync op een TypeError te laten stranden.
  type SoortRegel = OrderSoort | ((order: EtoroWachtendeOrder) => OrderSoort);
  const regels = (lijst: EtoroWachtendeOrder[], soort: SoortRegel) =>
    lijst.map(item => {
      const order: EtoroWachtendeOrder = item && typeof item === 'object' ? item : {};
      return { soort: typeof soort === 'function' ? soort(order) : soort, order };
    });

  // stockOrders kan allebei bevatten: een order met een leesbare koers is een limietorder, een
  // zonder is een marktorder die op een dichte beurs wacht. Dus per order beslissen, niet per lijst.
  const stockSoort = (order: EtoroWachtendeOrder): OrderSoort => positiefGetal(order.rate) !== null ? 'limiet' : 'markt';

  const bronnen: [unknown, SoortRegel][] = [
    [cp?.ordersForOpen, 'markt'],
    [cp?.stockOrders, stockSoort],
    [cp?.orders, 'limiet'],
    [cp?.entryOrders, 'limiet'],
  ];
  const aanwezig = bronnen.filter(([lijst]) => Array.isArray(lijst)) as [EtoroWachtendeOrder[], SoortRegel][];
  if (aanwezig.length === 0) {
    return Array.isArray(cp?.pendingOrders) ? regels(cp.pendingOrders, 'limiet') : null;
  }

  // Dezelfde order kan onder twee namen staan; dan maar één keer tellen, anders wordt het
  // vastgezette bedrag dubbel van je saldo afgetrokken. Een order zonder leesbaar id valt niet te
  // ontdubbelen en telt gewoon mee.
  const gezien = new Set<number>();
  const uit: { soort: OrderSoort; order: EtoroWachtendeOrder }[] = [];
  for (const [lijst, soort] of aanwezig) {
    for (const regel of regels(lijst, soort)) {
      const id = positiefGetal(regel.order.orderId ?? regel.order.orderID);
      if (id !== null) {
        if (gezien.has(id)) continue;
        gezien.add(id);
      }
      uit.push(regel);
    }
  }
  return uit;
}

// Pure functie zodat de randgevallen (geen orderlijst, een order zonder leesbaar bedrag, een
// negatief saldo) in de self-check onderaan getoetst kunnen worden.
export function bepaalSaldoStand(portfolio: EtoroPortfolioRespons): SaldoStand {
  const cp = portfolio.clientPortfolio;
  const credit = cp?.credit;
  const creditUsd = typeof credit === 'number' && isFinite(credit) ? credit : null;

  const lijst = wachtendeLijsten(portfolio)?.map(r => r.order);
  // Geen lijst betekent niet "geen orders": eToro kan het veld gewoon weglaten. Dan is er ook niets
  // te reserveren en blijft het besteedbare bedrag het kale saldo, precies zoals voorheen.
  if (lijst === undefined) {
    return { besteedbaarUsd: creditUsd, creditUsd, gereserveerdUsd: 0, wachtendeOrders: 0 };
  }

  let gereserveerd = 0;
  let onleesbaar = false;
  for (const order of lijst) {
    const bedrag = orderBedrag(order);
    if (bedrag === null) onleesbaar = true;
    else gereserveerd += bedrag;
  }

  // Eén order zonder leesbaar bedrag maakt de hele optelling onbetrouwbaar. Dan geen bedrag tonen
  // en ook niets aftrekken, maar wel melden dát er orders wachten: dat is het enige eerlijke.
  if (onleesbaar) {
    return { besteedbaarUsd: creditUsd, creditUsd, gereserveerdUsd: null, wachtendeOrders: lijst.length };
  }

  return {
    // Nooit onder nul: eToro kan meer gereserveerd hebben dan er credit over is, en een negatief
    // "te besteden" bedrag leest als een schuld in plaats van als niets te besteden.
    besteedbaarUsd: creditUsd === null ? null : Math.max(0, creditUsd - gereserveerd),
    creditUsd,
    gereserveerdUsd: gereserveerd,
    wachtendeOrders: lijst.length,
  };
}

// Vrij te besteden saldo van de actieve omgeving, met het gereserveerde bedrag van wachtende
// orders er al af.
export async function haalSaldoStand(sleutels: EtoroSleutels): Promise<SaldoStand> {
  return bepaalSaldoStand(await haalEtoroPortfolio(sleutels));
}

// ---------- Handelskapitaal ----------

// Wat er in totaal op je eToro-account staat, uit dezelfde portfolio-respons als het saldo. Kader
// gebruikt dit als handelskapitaal, zodat de gebruiker het niet meer zelf hoeft in te vullen.
//
// totaal = credit + geïnvesteerd in eigen posities + ingelegd in copies + ongerealiseerd resultaat.
// `credit` bevat het geld in wachtende orders al (zie EtoroWachtendeOrder), dus dat telt niet nog
// een keer. Alle posities tellen mee, ook aandelen: het is je kapitaal, niet alleen je crypto.
//
// Niet gemeten tegen een echte respons: of unrealizedPnL de copies meetelt, en of `amount` het
// geïnvesteerde bedrag is. Uitkomst hoort in docs/metingen.md. Tot dan: mirror-posities staan bij
// eToro onder mirrors[], niet onder positions[], dus dubbel tellen kan niet.
export interface HandelskapitaalStand {
  totaalUsd: number;
  // clientPortfolio.credit: vrij saldo plus wat er in wachtende orders vastzit.
  vrijUsd: number;
  // Geïnvesteerd in je eigen open posities, op kostprijs.
  inPositiesUsd: number;
  // In CopyTrader-relaties: hun vrije deel plus hun posities, op kostprijs.
  inCopiesUsd: number;
  // eToro's ongerealiseerde resultaat over alles, of null als eToro het niet meestuurde.
  ongerealiseerdUsd: number | null;
}

const eindigGetal = (waarde: unknown): number | null =>
  typeof waarde === 'number' && isFinite(waarde) ? waarde : null;

function positieInleg(p: { amount?: unknown; initialAmountInDollars?: unknown; units?: unknown; openRate?: unknown }): number {
  const bedrag = positiefGetal(p.amount) ?? positiefGetal(p.initialAmountInDollars);
  if (bedrag !== null) return bedrag;
  const units = positiefGetal(p.units);
  const koers = positiefGetal(p.openRate);
  return units !== null && koers !== null ? units * koers : 0;
}

function mirrorInleg(ruw: unknown): number {
  if (!ruw || typeof ruw !== 'object') return 0;
  const m = ruw as Record<string, unknown>;
  const posities = Array.isArray(m.positions) ? (m.positions as Record<string, unknown>[]) : [];
  const vrij = eindigGetal(m.availableAmount);
  if (vrij !== null) {
    return Math.max(0, vrij) + posities.reduce((som, p) => som + (p && typeof p === 'object' ? positieInleg(p) : 0), 0);
  }
  // Zonder availableAmount: wat er netto in is gestopt. Mist het rendement van de copy, maar is
  // geen verzonnen getal.
  const inleg = (eindigGetal(m.initialInvestment) ?? 0) + (eindigGetal(m.depositSummary) ?? 0) - (eindigGetal(m.withdrawalSummary) ?? 0);
  return Math.max(0, inleg);
}

// null zonder credit: een kapitaal zonder het vrije deel zou te laag zijn, en elk percentage
// erop (blootstelling, risico per trade, plafond voor copies) te hoog. Dan valt Kader terug op wat
// de gebruiker zelf invulde.
export function berekenHandelskapitaal(portfolio: EtoroPortfolioRespons): HandelskapitaalStand | null {
  const cp = portfolio.clientPortfolio;
  const credit = eindigGetal(cp?.credit);
  if (credit === null) return null;
  const vrijUsd = Math.max(0, credit);
  const inPositiesUsd = (cp?.positions ?? []).reduce((som, p) => som + (p && typeof p === 'object' ? positieInleg(p) : 0), 0);
  const inCopiesUsd = (Array.isArray(cp?.mirrors) ? cp!.mirrors : []).reduce((som: number, m) => som + mirrorInleg(m), 0);
  const ongerealiseerdUsd = eindigGetal(cp?.unrealizedPnL);
  const totaalUsd = Math.max(0, vrijUsd + inPositiesUsd + inCopiesUsd + (ongerealiseerdUsd ?? 0));
  const rond = (x: number) => Math.round(x * 100) / 100;
  return {
    totaalUsd: rond(totaalUsd),
    vrijUsd: rond(vrijUsd),
    inPositiesUsd: rond(inPositiesUsd),
    inCopiesUsd: rond(inCopiesUsd),
    ongerealiseerdUsd: ongerealiseerdUsd === null ? null : rond(ongerealiseerdUsd),
  };
}

// ---------- Wachtende orders ----------

// Eén wachtende order, los van hoe eToro hem schrijft. Elk veld dat niet te lezen is wordt null,
// nooit 0: een stop van 0 of een bedrag van $0 in beeld is een verzonnen getal.
export interface WachtendeOrderRuw {
  // null = niet annuleerbaar. De order staat wel in de lijst, want het geld zit echt vast.
  orderId: number | null;
  instrumentId: number | null;
  soort: OrderSoort;
  bedragUsd: number | null;
  // Alleen bij een limietorder.
  limietKoers: number | null;
  stopLoss: number | null;
  takeProfit: number | null;
  // Epoch ms.
  openTijd: number | null;
  statusId: number | null;
}

export type WachtendeOrder = WachtendeOrderRuw & { symbool: string; naam: string; omgeving: EtoroOmgeving };

// Pure functie: de veldnamen zijn nog niet gemeten, dus de leesregels moeten in de self-check staan.
// Shortorders (isBuy expliciet false) vallen eruit: Kader doet niets met shorts.
export function leesWachtendeOrders(portfolio: EtoroPortfolioRespons): WachtendeOrderRuw[] {
  return (wachtendeLijsten(portfolio) ?? []).filter(({ order }) => order.isBuy !== false).map(({ soort, order }) => {
    const tijd = typeof order.openDateTime === 'string' ? Date.parse(order.openDateTime) : NaN;
    return {
      orderId: positiefGetal(order.orderId ?? order.orderID),
      instrumentId: positiefGetal(order.instrumentId ?? order.instrumentID),
      soort,
      bedragUsd: orderBedrag(order),
      limietKoers: soort === 'limiet' ? positiefGetal(order.rate) : null,
      // isNoStopLoss zegt expliciet dat er geen stop is; een koers die er dan toch naast staat is
      // een restwaarde en geen niveau.
      stopLoss: order.isNoStopLoss === true ? null : positiefGetal(order.stopLossRate),
      takeProfit: order.isNoTakeProfit === true ? null : positiefGetal(order.takeProfitRate),
      openTijd: isNaN(tijd) ? null : tijd,
      statusId: typeof order.statusId === 'number' && isFinite(order.statusId) ? order.statusId : null,
    };
  });
}

// ============================================================================
// ORDERS
//
// INVARIANT: de vier functies hieronder (plaatsKooporder, sluitPositie, wijzigNiveaus,
// annuleerOrder) mogen UITSLUITEND aangeroepen worden vanuit een expliciete bevestiging door de
// gebruiker. Nooit vanuit een setInterval, nooit vanuit de AppState-listener, nooit vanuit
// achtergrondtaak.ts, en nooit vanuit een herhaallus. Er is met opzet geen retry en geen backoff:
// een afgebroken schrijfactie annuleert niets aan eToro's kant, dus opnieuw sturen kan een tweede
// positie openen. Ook annuleren hoort daarbij: Kader beslist nooit zelf dat een order weg moet.
// zoekOrderStatus leest alleen en valt hier niet onder.
//
// Gemeten: eToro geeft één sleutel uit die zowel demo als echt mag handelen. Het PAD is dus het
// enige dat speelgeld van echt geld scheidt, en demoPad() gooit bij een pad dat het niet kent.
// ============================================================================

export type OrderUitkomst =
  | { soort: 'ok'; orderId?: number; token?: string }
  // eToro heeft hem afgewezen; er is zeker niets gebeurd.
  | { soort: 'fout'; bericht: string }
  // Kan uitgevoerd zijn. Verzoenen, nooit herhalen.
  | { soort: 'onbekend'; bericht: string; verzoekId: string };

// Van een gevangen fout naar een uitkomst. Let op het verschil met duidOrderStatus: een EtoroFout
// zonder status betekent dat we nooit een antwoord gezien hebben, en dat is 'onbekend'. Alles wat
// geen EtoroFout is (een demoPad die gooit, een programmeerfout) komt uit onze eigen code en
// betekent juist dat er niets verstuurd is: dat is de veiligste uitkomst, 'fout'.
export function duidFout(e: unknown, verzoekId: string): OrderUitkomst {
  if (e instanceof EtoroFout) {
    const bericht = e.message;
    if (e.status === null) return { soort: 'onbekend', bericht, verzoekId };
    return duidOrderStatus(e.status) === 'onbekend'
      ? { soort: 'onbekend', bericht, verzoekId }
      : { soort: 'fout', bericht };
  }
  return { soort: 'fout', bericht: e instanceof Error ? e.message : 'Onbekende fout.' };
}

// Tweede slot tegen dubbel indienen, naast de bezig-state in de sheet. Die state leeft per
// component; deze guard geldt voor de hele app, ook als er twee sheets tegelijk open zouden staan.
let orderLoopt = false;

// Geëxporteerd voor de copy-acties in etoroTraders.ts: die vallen onder hetzelfde slot.
export async function voerOrderUit(
  verzoekId: string,
  actie: () => Promise<{ orderId?: number; token?: string } | undefined>,
): Promise<OrderUitkomst> {
  if (orderLoopt) return { soort: 'fout', bericht: 'Er loopt al een order. Wacht tot die klaar is.' };
  orderLoopt = true;
  try {
    const antwoord = await actie();
    return { soort: 'ok', orderId: antwoord?.orderId, token: antwoord?.token };
  } catch (e) {
    return duidFout(e, verzoekId);
  } finally {
    orderLoopt = false;
  }
}

// ---------- Symbool naar instrumentId ----------

export interface ZoekTreffer {
  internalSymbolFull?: string;
  instrumentId?: number;
  internalInstrumentId?: number;
  internalAssetClassName?: string;
  isDelisted?: boolean;
  isBuyEnabled?: boolean;
  isInternalInstrument?: boolean;
}

// Zonder de fields-projectie geeft dit endpoint per treffer een paar kilobyte aan beschrijvingen in
// twintig talen terug. Met projectie is het een handvol velden.
const ZOEK_VELDEN = 'internalSymbolFull,instrumentId,internalAssetClassName,isDelisted,isBuyEnabled,isInternalInstrument';

// Welke van de zoektreffers is de coin die de gebruiker bedoelt? Pure functie, zodat de regels
// hieronder in de self-check staan in plaats van alleen in een API-respons die niemand kan naspelen.
//
// Gemeten: zoeken op "BTC" geeft 53 treffers, waaronder BTCEUR, BTCJPY en futures als BTC.DEC29.
// Alleen een exacte match op internalSymbolFull is de coin zelf, en isBuyEnabled staat op alle
// crosses op false en alleen op de echte BTC op true.
//
// De volgorde is belangrijk en was eerder andersom: eerst werd geëist dat er precies één exacte
// match was, en pas daarna werden delisted, niet-koopbaar en niet-crypto weggegooid. Voerde eToro
// hetzelfde symbool twee keer op (een oude delisted regel naast de levende, of een crypto naast een
// andere assetclass), dan viel het antwoord op nul terug terwijl er maar één echte kandidaat was.
// Nu gooien we eerst alles weg wat het per definitie niet kan zijn, en pas dan geldt de eis dat er
// precies één overblijft. Blijven er twee bruikbare over, dan nog steeds null: bij twijfel niet
// handelen, want een verkeerd id opent een positie in een andere coin.
export function kiesInstrumentTreffer(treffers: ZoekTreffer[], symbool: string): number | null {
  const gezocht = symbool.trim().toUpperCase();
  if (!gezocht) return null;

  const bruikbaar = treffers.filter(t => {
    if ((t.internalSymbolFull ?? '').toUpperCase() !== gezocht) return false;
    if (t.isDelisted === true) return false;
    if (t.isBuyEnabled === false) return false;
    // Gemeten: FLOW staat bij eToro op alleen bekijken en is de enige van 57 coins met dit veld op
    // true, terwijl isBuyEnabled bij hem true blijft. Een order erop wordt later geannuleerd.
    if (t.isInternalInstrument === true) return false;
    // Ontbreekt de assetclass, dan niet afkeuren: eToro stuurt het veld niet altijd mee en een
    // ontbrekend veld is geen bewijs dat het geen crypto is.
    if (t.internalAssetClassName && t.internalAssetClassName.toLowerCase() !== 'crypto') return false;
    const id = t.instrumentId ?? t.internalInstrumentId;
    return typeof id === 'number' && id > 0;
  });

  if (bruikbaar.length !== 1) return null;
  return (bruikbaar[0].instrumentId ?? bruikbaar[0].internalInstrumentId)!;
}

// Geeft null bij elke twijfel, en dan is kopen geblokkeerd.
//
// Acht coins voert eToro onder een andere naam (zie engine/etoroSymbolen.ts), dus we zoeken op het
// eToro-symbool, in eToro's exacte schrijfwijze (bijv. SHIBxM, niet SHIBXM): kiesInstrumentTreffer
// vergelijkt zelf al hoofdletterongevoelig, maar de query naar eToro moet de precieze schrijfwijze
// zijn, anders levert de zoekopdracht niets op.
export async function zoekInstrumentId(symbool: string, sleutels: EtoroSleutels): Promise<number | null> {
  const gezocht = symbool.trim();
  if (!gezocht) return null;
  const etoroSymbool = naarEtoroSymbool(gezocht);

  const data = await etoroFetch<{ items?: ZoekTreffer[] }>(
    `/market-data/search?internalSymbolFull=${encodeURIComponent(etoroSymbool)}&fields=${ZOEK_VELDEN}`,
    sleutels,
  );

  return kiesInstrumentTreffer(data?.items ?? [], etoroSymbool);
}

// ---------- Kooporder ----------

export interface KooporderInvoer {
  instrumentId: number;
  bedragUsd: number;
  // Absolute koersen, geen percentages. Weglaten betekent: geen niveau meesturen, eToro kiest zelf.
  // Dit zijn Kaders eigen koersen (per coin); bouwKooporderBody rekent ze naar eToro's eenheid om.
  stopLossRate?: number;
  takeProfitRate?: number;
  // Sommige coins voert eToro in een andere eenheid (SHIB en PEPE per miljoen munten, zie
  // engine/etoroSymbolen.ts): eToro-koers = Kader-koers * koersFactor. Ontbreekt hij, of is hij niet
  // eindig of <= 0, dan geldt factor 1 (geen omrekening), zodat elke bestaande aanroep zonder dit
  // veld exact hetzelfde blijft doen.
  koersFactor?: number;
}

// eToro accepteerde 51592.8, dus een paar decimalen mag. Zonder afronden stuur je drijvendekomma-
// ruis als 51592.800000000003 mee.
export const afgerond = (waarde: number) => Math.round(waarde * 1e8) / 1e8;

// Puur, zodat de samenvatting in de sheet uit dezelfde waarden komt als wat er werkelijk verstuurd
// wordt. settlementType wordt bewust weggelaten: dat is gemeten in fase 1, het werkt, en eToro koos
// zelf het juiste type voor een spot-cryptokoop. Daar blijven we vanaf.
export function bouwKooporderBody(invoer: KooporderInvoer): Record<string, unknown> {
  const body: Record<string, unknown> = {
    action: 'open',
    transaction: 'buy',
    instrumentId: invoer.instrumentId,
    orderType: 'mkt',
    leverage: 1,
    amount: afgerond(invoer.bedragUsd),
    orderCurrency: 'usd',
  };

  // Ontbreekt de factor, of is hij niet bruikbaar (0, negatief, NaN), dan verandert er niets: 1 is
  // geen omrekening.
  const factor = typeof invoer.koersFactor === 'number' && isFinite(invoer.koersFactor) && invoer.koersFactor > 0
    ? invoer.koersFactor : 1;

  const stop = invoer.stopLossRate;
  if (typeof stop === 'number' && isFinite(stop) && stop > 0) {
    body.stopLossRate = afgerond(stop * factor);
    body.stopLossType = 'fixed';
  }
  const doel = invoer.takeProfitRate;
  if (typeof doel === 'number' && isFinite(doel) && doel > 0) {
    body.takeProfitRate = afgerond(doel * factor);
  }
  return body;
}

export async function plaatsKooporder(
  invoer: KooporderInvoer,
  sleutels: EtoroSleutels,
  verzoekId: string,
): Promise<OrderUitkomst> {
  return voerOrderUit(verzoekId, () =>
    etoroFetch<{ orderId?: number; token?: string }>('/trading/execution/orders', sleutels, {
      versie: 'v2',
      body: bouwKooporderBody(invoer),
      verzoekId,
      schrijft: true,
    }),
  );
}

// ---------- Positie sluiten ----------

// Gemeten (28 sep 2026, demo): POST .../market-close-orders/positions/{id} antwoordt met 200
// `{"orderForClose":{"positionID":...,"instrumentID":1001,"orderID":384452601,"orderType":19,"statusID":1,...},"token":"..."}`.
// Het orderId staat dus niet bovenaan zoals bij een kooporder, maar genest, en met hoofdletters ID.
// Zonder dit kreeg een verkoop nooit een orderId en werd zijn uitkomst dus nooit opgevraagd. Het
// platte orderId blijft als eerste keus staan voor het geval eToro het antwoord gelijktrekt.
interface SluitAntwoord {
  orderId?: number;
  token?: string;
  orderForClose?: { orderID?: number; orderId?: number };
}

export function leesSluitOrderId(antwoord: SluitAntwoord | undefined): number | null {
  return positiefGetal(antwoord?.orderId)
    ?? positiefGetal(antwoord?.orderForClose?.orderID)
    ?? positiefGetal(antwoord?.orderForClose?.orderId);
}

// unitsToDeduct null = de hele positie sluiten.
export async function sluitPositie(
  positionId: number,
  instrumentId: number,
  unitsToDeduct: number | null,
  sleutels: EtoroSleutels,
  verzoekId: string,
): Promise<OrderUitkomst> {
  return voerOrderUit(verzoekId, async () => {
    const antwoord = await etoroFetch<SluitAntwoord | undefined>(
      `/trading/execution/market-close-orders/positions/${positionId}`,
      sleutels,
      {
        versie: 'v1',
        // Hoofdletters zoals eToro ze documenteert.
        body: { InstrumentId: instrumentId, UnitsToDeduct: unitsToDeduct },
        verzoekId,
        schrijft: true,
      },
    );
    return {
      orderId: leesSluitOrderId(antwoord) ?? undefined,
      token: typeof antwoord?.token === 'string' ? antwoord.token : undefined,
    };
  });
}

// ---------- Niveaus wijzigen ----------

export interface NiveauWijziging {
  // Kaders eigen koersen (per coin); bouwNiveauBody rekent ze met koersFactor om naar eToro's
  // eenheid.
  stopLossRate?: number;
  takeProfitRate?: number;
  // Een niveau weghalen in plaats van verzetten.
  clearStopLoss?: boolean;
  clearTakeProfit?: boolean;
  // Zie KooporderInvoer.koersFactor: dezelfde omrekening, voor dezelfde acht coins.
  koersFactor?: number;
}

// Gemeten: een veld dat je niet meestuurt blijft ongemoeid, dus een gedeeltelijke wijziging kan.
export function bouwNiveauBody(wijziging: NiveauWijziging): Record<string, unknown> {
  const factor = typeof wijziging.koersFactor === 'number' && isFinite(wijziging.koersFactor) && wijziging.koersFactor > 0
    ? wijziging.koersFactor : 1;

  const body: Record<string, unknown> = {};
  if (wijziging.clearStopLoss) body.clearStopLoss = true;
  else if (typeof wijziging.stopLossRate === 'number' && wijziging.stopLossRate > 0) {
    body.stopLossRate = afgerond(wijziging.stopLossRate * factor);
    body.stopLossType = 'fixed';
  }
  if (wijziging.clearTakeProfit) body.clearTakeProfit = true;
  else if (typeof wijziging.takeProfitRate === 'number' && wijziging.takeProfitRate > 0) {
    body.takeProfitRate = afgerond(wijziging.takeProfitRate * factor);
  }
  return body;
}

export async function wijzigNiveaus(
  positionId: number,
  wijziging: NiveauWijziging,
  sleutels: EtoroSleutels,
  verzoekId: string,
): Promise<OrderUitkomst> {
  const body = bouwNiveauBody(wijziging);
  if (Object.keys(body).length === 0) return { soort: 'fout', bericht: 'Er is niets gewijzigd.' };

  return voerOrderUit(verzoekId, () =>
    etoroFetch<{ orderId?: number; token?: string }>(`/trading/positions/${positionId}`, sleutels, {
      versie: 'v2',
      methode: 'PATCH',
      body,
      verzoekId,
      schrijft: true,
    }),
  );
}

// ---------- Wachtende order annuleren ----------

// DELETE zonder body. Gemeten (28 sep 2026, demo): op een order die al gevuld was gaf eToro toch
// 200 `{orderId, referenceId:""}`, en de status bleef Filled. Een 'ok' betekent hier dus "verzoek
// aangenomen", niet "geannuleerd"; de aanroeper mag niet beweren dat de order weg is. Wat er echt
// gebeurd is, weet je pas na een zoekOrderStatus; zie meldingNaAnnuleren in state/orderUitkomsten.ts.
//
// Een 404 (order bestaat niet of niet meer) wordt hier al vertaald, zodat eToro's rauwe foutbody
// niet in beeld komt. Het blijft een 'fout': er is niets geannuleerd, ook al kan de order intussen
// gevuld zijn. De aanroeper synct daarna en ziet het vanzelf.
export const ORDER_BESTAAT_NIET_MEER = 'Deze order bestaat niet meer bij eToro. Hij is al uitgevoerd of geannuleerd.';

export async function annuleerOrder(
  orderId: number,
  sleutels: EtoroSleutels,
  verzoekId: string,
): Promise<OrderUitkomst> {
  // Een id dat geen positief geheel getal is komt niet van eToro. Liever niets versturen dan een
  // DELETE op /orders/NaN die eToro misschien anders uitlegt dan wij.
  if (!Number.isInteger(orderId) || orderId <= 0) {
    return { soort: 'fout', bericht: 'Kader kan deze order niet herkennen en annuleert hem daarom niet.' };
  }
  return voerOrderUit(verzoekId, async () => {
    try {
      return await etoroFetch<{ orderId?: number; token?: string }>(`/trading/execution/orders/${orderId}`, sleutels, {
        versie: 'v2',
        // Zonder body leidt etoroFetch GET af; de methode moet dus expliciet.
        methode: 'DELETE',
        verzoekId,
        schrijft: true,
      });
    } catch (e) {
      // Met status 404 erbij, zodat duidFout er net als voorheen een 'fout' van maakt.
      if (e instanceof EtoroFout && e.status === 404) throw new EtoroFout(ORDER_BESTAAT_NIET_MEER, 404);
      throw e;
    }
  });
}

// ---------- Orderstatus ----------

export interface OrderStatus {
  id: number;
  // eToro's eigen statusnaam (Engels). Voor de gebruiker is er statusInGewoneTaal().
  naam: string;
  foutCode: number | null;
  // eToro's reden bij een weigering, of null als eToro niets zegt.
  reden: string | null;
  definitief: boolean;
  orderId: number | null;
  // Positie-ID's uit positionExecutions; leeg als eToro er (nog) geen meestuurt.
  positieIds: number[];
}

interface OrderLookupRespons {
  orderId?: number;
  orderID?: number;
  status?: { id?: number; name?: string; errorCode?: number; errorMessage?: string };
  // Gemeten (demo): de posities die uit een gevulde order ontstonden. De schrijfwijze van het id is
  // alleen als positionId gezien; positionID staat erbij omdat eToro dat elders wel zo schrijft.
  positionExecutions?: { positionId?: number; positionID?: number }[];
}

// Uit eToro's docs: 3 Filled, 4 Rejected, 7 Canceled, 8 Expired, 9 CanceledPartiallyFilled,
// 10 RejectedPartiallyFilled. Daarna verandert er niets meer, dus opnieuw opvragen is zinloos.
const DEFINITIEVE_STATUSSEN = new Set([3, 4, 7, 8, 9, 10]);

export function isDefinitieveStatus(id: number): boolean {
  return DEFINITIEVE_STATUSSEN.has(id);
}

const STATUS_TEKST: Record<number, string> = {
  1: 'ontvangen door eToro',
  2: 'ontvangen door eToro',
  3: 'uitgevoerd',
  4: 'geweigerd door eToro',
  5: 'gedeeltelijk uitgevoerd',
  6: 'wordt geannuleerd',
  7: 'geannuleerd',
  8: 'verlopen',
  9: 'gedeeltelijk uitgevoerd, de rest is geannuleerd',
  10: 'gedeeltelijk uitgevoerd, de rest is geweigerd',
  11: 'wacht tot de markt opent',
  12: 'wacht op de koers',
};

export function statusInGewoneTaal(id: number): string {
  return STATUS_TEKST[id] ?? 'status onbekend';
}

// Opzoeken op orderId, of op de x-request-id waarmee de order verstuurd is (referenceId). Let op:
// gemeten op 28 sep 2026 (demo) gaf de lookup op referenceId 404 "No external operation was found",
// ook voor een order die eToro net met precies die referenceId had bevestigd. De lookup op orderId
// werkte wel. Gebruik dus orderId; referenceId staat er alleen nog voor als eToro dat ooit oplost.
//
// null = eToro kent deze order niet (404). Elke andere fout gooit, want "kon het niet nagaan" is
// iets anders dan "bestaat niet". Een antwoord zonder leesbaar status-id gooit ook: een status
// verzinnen is erger dan er geen tonen.
export async function zoekOrderStatus(
  sleutel: { orderId: number } | { referenceId: string },
  sleutels: EtoroSleutels,
): Promise<OrderStatus | null> {
  let query: string;
  if ('orderId' in sleutel) {
    if (!Number.isInteger(sleutel.orderId) || sleutel.orderId <= 0) throw new Error('Ongeldig order-id.');
    query = `orderId=${encodeURIComponent(String(sleutel.orderId))}`;
  } else {
    if (!sleutel.referenceId.trim()) throw new Error('Lege verzoek-id.');
    query = `referenceId=${encodeURIComponent(sleutel.referenceId.trim())}`;
  }

  let data: OrderLookupRespons | undefined;
  try {
    data = await etoroFetch<OrderLookupRespons | undefined>(`/trading/info/orders:lookup?${query}`, sleutels, { versie: 'v2' });
  } catch (e) {
    if (e instanceof EtoroFout && e.status === 404) return null;
    throw e;
  }

  const status = data?.status;
  const id = status?.id;
  if (typeof id !== 'number' || !Number.isInteger(id)) {
    throw new Error('eToro gaf een orderstatus die Kader niet kan lezen.');
  }
  const reden = typeof status?.errorMessage === 'string' ? status.errorMessage.trim() : '';
  return {
    id,
    naam: typeof status?.name === 'string' ? status.name.trim() : '',
    foutCode: typeof status?.errorCode === 'number' && isFinite(status.errorCode) ? status.errorCode : null,
    reden: reden ? reden.slice(0, 200) : null,
    definitief: isDefinitieveStatus(id),
    orderId: positiefGetal(data?.orderId ?? data?.orderID),
    positieIds: (Array.isArray(data?.positionExecutions) ? data.positionExecutions : [])
      .map(e => positiefGetal(e?.positionId ?? e?.positionID))
      .filter((p): p is number => p !== null),
  };
}

// ---------- Stop-loss-limieten ----------

interface EligibilityRespons {
  eligibilities?: EtoroEligibility[];
  notFoundSymbols?: string[];
}

// eToro staat maximaal 100 symbolen per aanroep toe, en dit endpoint heeft een eigen quotum van
// 20 requests per 60 seconden. Daarom in één keer alles opvragen en een dag cachen (zie
// state/useStopLossLimiet.ts); de limieten veranderen zelden.
const MAX_SYMBOLEN = 100;

// Geeft per symbool de stop-loss-grenzen die eToro hanteert. Symbolen die eToro niet kent komen
// terug in notFoundSymbols en staan dus simpelweg niet in de kaart: geen limiet, geen waarschuwing.
export async function haalStopLossLimieten(
  symbolen: string[],
  sleutels: EtoroSleutels,
): Promise<Record<string, StopLossLimiet>> {
  // eToro verwacht hier zijn eigen schrijfwijze (bijv. SHIBxM), dus niet zomaar uppercasen zoals de
  // rest van dit bestand doet: naarEtoroSymbool levert de exacte schrijfwijze, en ontdubbelt daarop.
  const uniek = [...new Set(symbolen.map(s => naarEtoroSymbool(s)))];
  if (uniek.length === 0) return {};

  // In blokken van 100, na elkaar: twee of drie aanroepen blijven ruim binnen het quotum van 20 per
  // minuut. Vroeger viel alles na het honderdste symbool stil weg.
  const eligibilities: EtoroEligibility[] = [];
  for (let i = 0; i < uniek.length; i += MAX_SYMBOLEN) {
    const data = await etoroFetch<EligibilityRespons>('/trading/info/eligibility', sleutels, {
      versie: 'v2',
      body: { symbols: uniek.slice(i, i + MAX_SYMBOLEN), currency: 'USD' },
    });
    eligibilities.push(...(data.eligibilities ?? []));
  }

  // Grenzen zijn percentages van de inleg, dus geen koers om om te rekenen; wel moet het symbool
  // zelf terug naar Kaders eigen naam, anders staat de grens onder SHIBxM in de kaart terwijl
  // de rest van de app onder SHIB zoekt, en komt hij ook zo in uitlegteksten terecht.
  const kaart: Record<string, StopLossLimiet> = {};
  for (const item of eligibilities) {
    const ruw = kiesLimiet(item);
    if (!ruw) continue;
    const limiet: StopLossLimiet = { ...ruw, symbool: vanEtoroSymbool(ruw.symbool) };
    kaart[limiet.symbool] = limiet;
  }
  return kaart;
}

export async function haalInstrumenten(ids: number[], sleutels: EtoroSleutels): Promise<Map<number, EtoroInstrument>> {
  const kaart = new Map<number, EtoroInstrument>();
  if (ids.length === 0) return kaart;
  // De respons komt terug onder instrumentDisplayDatas (geverifieerd tegen de echte API-respons).
  const data = await etoroFetch<{ instrumentDisplayDatas?: EtoroInstrument[] } | EtoroInstrument[]>(
    `/market-data/instruments?instrumentIds=${ids.join(',')}`,
    sleutels,
  );
  const lijst = Array.isArray(data) ? data : (data.instrumentDisplayDatas ?? []);
  for (const instr of lijst) kaart.set(instr.instrumentID, instr);
  return kaart;
}

// Live bied- en laatkoers van één instrument, voor de spread in de kooporder (engine/spread.ts).
// Valt onder dezelfde market-data-scope als de instrumentenlijst hierboven. Gooit bij een fout; de
// aanroeper toont dan niets.
export async function haalKoersRuw(instrumentId: number, sleutels: EtoroSleutels): Promise<unknown> {
  return etoroFetch<unknown>(`/market-data/instruments/rates?instrumentIds=${instrumentId}`, sleutels);
}

// De crypto-instrumentTypeID staat niet vast gedocumenteerd; we vragen 'm live op zodat we niet
// hoeven te gokken (en zodat het blijft werken als eToro de nummering ooit wijzigt).
// ponytail: lukt de herkenning niet (onverwachte responsvorm), dan filteren we niet op type en
// nemen we liever een aandeel te veel mee dan een crypto te missen.
export async function haalCryptoTypeIds(sleutels: EtoroSleutels): Promise<Set<number> | null> {
  try {
    const data = await etoroFetch<unknown>('/market-data/instrument-types', sleutels);
    const lijst = Array.isArray(data) ? data : Array.isArray((data as any)?.instrumentTypes) ? (data as any).instrumentTypes : null;
    if (!lijst) return null;

    const ids = new Set<number>();
    for (const item of lijst) {
      if (!item || typeof item !== 'object') continue;
      const isCrypto = Object.values(item).some(v => typeof v === 'string' && /crypto/i.test(v));
      if (!isCrypto) continue;
      const idVeld = Object.entries(item).find(([k, v]) => /id$/i.test(k) && typeof v === 'number');
      if (idVeld) ids.add(idVeld[1] as number);
    }
    return ids.size > 0 ? ids : null;
  } catch {
    return null;
  }
}

export function symboolVan(instrument: EtoroInstrument | undefined): string {
  const ruw = instrument?.ticker ?? instrument?.symbolFull ?? '';
  return ruw.replace(/\/.*$/, '').toUpperCase(); // "BTC/USD" -> "BTC"
}

// eToro stuurt bij een positie zonder stop geen leeg veld maar een onzinkoers, gemeten bij een
// long: 0.0000000892 voor APT. Die als stop tonen suggereert een kader dat er niet is. Een stop of
// doel meer dan 100x van de instap af is in de praktijk "geen", dus 0, net als een handmatige
// trade zonder stop.
const ONZIN_FACTOR = 100;
export function echtNiveau(ruw: number | undefined, openRate: number, soort: 'stop' | 'doel', geen?: boolean): number {
  if (geen === true || typeof ruw !== 'number' || !(ruw > 0) || !(openRate > 0)) return 0;
  // De stop ligt onder de instap, het doel erboven.
  if (soort === 'stop' ? ruw < openRate / ONZIN_FACTOR : ruw > openRate * ONZIN_FACTOR) return 0;
  return ruw;
}

function berekenRR(stopLoss: number, takeProfit: number, openRate: number): number {
  if (stopLoss <= 0 || takeProfit <= 0) return 0;
  if (openRate <= stopLoss) return 0;
  return Math.round(((takeProfit - openRate) / (openRate - stopLoss)) * 10) / 10;
}

export function naarPortfolioTrade(positie: EtoroPositie, symbool: string, omgeving: EtoroOmgeving = 'real'): PortfolioTrade {
  // eToro levert koers en aantal in zijn eigen eenheid (SHIB en PEPE bijvoorbeeld per miljoen
  // munten); hier rekenen we ze terug naar Kaders eigen koers per coin, zie engine/etoroSymbolen.ts.
  // Voor elke andere coin is de factor 1 en verandert er niets.
  const factor = koersFactor(symbool);
  const openRate = positie.openRate / factor;
  const stopLoss = echtNiveau((positie.stopLossRate ?? 0) / factor, openRate, 'stop', positie.isNoStopLoss);
  const takeProfit = echtNiveau((positie.takeProfitRate ?? 0) / factor, openRate, 'doel', positie.isNoTakeProfit);
  const rr = berekenRR(stopLoss, takeProfit, openRate);

  return {
    id: nieuweId(),
    symbool,
    naam: COIN_INFO[symbool]?.naam ?? symbool,
    entryPrijs: openRate,
    stopLoss,
    takeProfit,
    rr,
    datum: new Date(positie.openDateTime).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', year: 'numeric' }),
    // Het ruwe tijdstip naast de opgemaakte datum: het resultaat over een periode moet kunnen zien
    // of deze positie er aan het begin van die periode al was, en dat is uit de tekst niet te halen.
    openTijd: Number.isNaN(Date.parse(positie.openDateTime)) ? undefined : Date.parse(positie.openDateTime),
    status: 'open',
    bedragUsd: positie.amount ?? positie.initialAmountInDollars ?? 0,
    aantalCoins: positie.units * factor,
    etoroPositionID: positie.positionID,
    // Allebei nodig om deze positie later te kunnen sluiten: het sluit-endpoint wil naast het
    // positionID ook het instrumentID, en het positionID hoort bij precies één omgeving.
    etoroInstrumentID: positie.instrumentID,
    etoroOmgeving: omgeving,
    bron: 'etoro',
  };
}

export interface EtoroOvergeslagenPositie {
  naam: string;
  reden: 'short' | 'geen-crypto';
}

export interface EtoroImportResultaat {
  trades: PortfolioTrade[];
  overgeslagen: EtoroOvergeslagenPositie[];
}

// Gedeeld door de portfolio- en de historie-import: welk symbool hoort bij dit instrument, en
// is het crypto? Alleen filteren op instrumentType als de herkenning is gelukt; anders (null)
// niet gokken (zie haalCryptoTypeIds).
function duidInstrument(
  instrumentID: number,
  instrumentKaart: Map<number, EtoroInstrument>,
  cryptoTypeIds: Set<number> | null,
): { symbool: string; naam: string; isCrypto: boolean } {
  const instrument = instrumentKaart.get(instrumentID);
  // eToro levert hier zijn eigen symbool (bijv. SHIBxM); vanEtoroSymbool zet dat terug naar Kaders
  // eigen naam, anders herkent ETORO_TRADABLE de coin niet en klopt de naam uit COIN_INFO niet meer.
  const symbool = vanEtoroSymbool(symboolVan(instrument));
  const naam = instrument?.instrumentDisplayName || symbool || `instrument ${instrumentID}`;
  const isCrypto = !cryptoTypeIds || (instrument?.instrumentTypeID !== undefined && cryptoTypeIds.has(instrument.instrumentTypeID))
    || ETORO_TRADABLE.has(symbool);
  return { symbool, naam, isCrypto };
}

function bouwOpenTrades(
  posities: EtoroPositie[],
  instrumentKaart: Map<number, EtoroInstrument>,
  cryptoTypeIds: Set<number> | null,
  omgeving: EtoroOmgeving,
): EtoroImportResultaat {
  const trades: PortfolioTrade[] = [];
  const overgeslagen: EtoroOvergeslagenPositie[] = [];

  for (const positie of posities) {
    const { symbool, naam, isCrypto } = duidInstrument(positie.instrumentID, instrumentKaart, cryptoTypeIds);

    if (!symbool || !isCrypto) { overgeslagen.push({ naam, reden: 'geen-crypto' }); continue; }
    // Kader doet niets met shorts. Bewust `=== false`: ontbreekt isBuy in de respons, dan is het
    // een gewone koop, en met een waarheidstest zou die stilzwijgend wegvallen.
    if (positie.isBuy === false) { overgeslagen.push({ naam, reden: 'short' }); continue; }
    trades.push(naarPortfolioTrade(positie, symbool, omgeving));
  }

  return { trades, overgeslagen };
}

// ---------- Gesloten posities (trade-historie) ----------

// Let op: deze endpoint levert `positionId` en `instrumentId` (kleine d), terwijl
// /trading/info/portfolio `positionID` en `instrumentID` gebruikt. We lezen beide varianten uit
// zodat een casing-wijziging aan eToro's kant ons niet stilzwijgend de historie kost.
interface EtoroHistorieRegel {
  positionId?: number;
  positionID?: number;
  instrumentId?: number;
  instrumentID?: number;
  isBuy?: boolean;
  openRate?: number;
  closeRate?: number;
  openTimestamp?: string;
  closeTimestamp?: string;
  netProfit?: number;
  units?: number;
  investment?: number;
  initialInvestment?: number;
  stopLossRate?: number;
  takeProfitRate?: number;
}

const positieIdVan = (r: EtoroHistorieRegel) => r.positionId ?? r.positionID;
const instrumentIdVan = (r: EtoroHistorieRegel) => r.instrumentId ?? r.instrumentID;

// ponytail: vast venster van 1 jaar en één pagina van 1000. PortfolioTrade.datum is een
// gelokaliseerde string ("15 jan 2026") en dus niet te parsen tot een scherpere ondergrens.
// Pagineer pas als iemand meer dan 1000 trades per jaar sluit.
const HISTORIE_VENSTER_MS = 365 * 24 * 60 * 60 * 1000;

async function haalHistorieRegels(sleutels: EtoroSleutels): Promise<EtoroHistorieRegel[]> {
  const minDate = new Date(Date.now() - HISTORIE_VENSTER_MS).toISOString().slice(0, 10);
  const data = await etoroFetch<EtoroHistorieRegel[] | { trades?: EtoroHistorieRegel[] }>(
    `/trading/info/trade/history?minDate=${minDate}&page=1&pageSize=1000`,
    sleutels,
  );
  return Array.isArray(data) ? data : (data.trades ?? []);
}

const nlDatum = (ms: number) =>
  new Date(ms).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', year: 'numeric' });

// netProfit is inclusief kosten en bepaalt daarom of het een winst of verlies was, niet de
// vergelijking van closeRate met openRate.
export function naarGeslotenTrade(regel: EtoroHistorieRegel, symbool: string, omgeving: EtoroOmgeving = 'real'): PortfolioTrade | null {
  const positionID = positieIdVan(regel);
  const slotTijd = regel.closeTimestamp ? Date.parse(regel.closeTimestamp) : NaN;
  const openTijd = regel.openTimestamp ? Date.parse(regel.openTimestamp) : NaN;
  if (typeof positionID !== 'number' || typeof regel.openRate !== 'number'
    || typeof regel.closeRate !== 'number' || isNaN(slotTijd)) return null;

  // Zelfde omrekening als naarPortfolioTrade hierboven: eToro's koers en aantal terug naar Kaders
  // eigen koers per coin.
  const factor = koersFactor(symbool);
  const openRate = regel.openRate / factor;
  const closeRate = regel.closeRate / factor;
  const stopLoss = echtNiveau((regel.stopLossRate ?? 0) / factor, openRate, 'stop');
  const takeProfit = echtNiveau((regel.takeProfitRate ?? 0) / factor, openRate, 'doel');
  const rr = berekenRR(stopLoss, takeProfit, openRate);
  const netProfit = regel.netProfit ?? 0;

  return {
    id: nieuweId(),
    symbool,
    naam: COIN_INFO[symbool]?.naam ?? symbool,
    entryPrijs: openRate,
    stopLoss,
    takeProfit,
    rr,
    datum: nlDatum(isNaN(openTijd) ? slotTijd : openTijd),
    status: netProfit >= 0 ? 'gewonnen' : 'verloren',
    bedragUsd: regel.investment ?? regel.initialInvestment ?? 0,
    aantalCoins: typeof regel.units === 'number' ? regel.units * factor : regel.units,
    exitPrijs: closeRate,
    slotDatum: nlDatum(slotTijd),
    slotTijd,
    // Alleen bewaren als eToro het echt meestuurde. Een ontbrekende netProfit als 0 wegschrijven
    // zou het totaalresultaat vervuilen met nepwinsten van precies nul.
    resultaatUsd: typeof regel.netProfit === 'number' ? regel.netProfit : undefined,
    etoroPositionID: positionID,
    etoroInstrumentID: instrumentIdVan(regel),
    etoroOmgeving: omgeving,
    bron: 'etoro',
  };
}

function bouwGeslotenTrades(
  regels: EtoroHistorieRegel[],
  instrumentKaart: Map<number, EtoroInstrument>,
  cryptoTypeIds: Set<number> | null,
  omgeving: EtoroOmgeving,
): EtoroImportResultaat {
  const trades: PortfolioTrade[] = [];
  const overgeslagen: EtoroOvergeslagenPositie[] = [];

  for (const regel of regels) {
    const instrumentID = instrumentIdVan(regel);
    if (instrumentID === undefined) continue;
    const { symbool, naam, isCrypto } = duidInstrument(instrumentID, instrumentKaart, cryptoTypeIds);

    if (!symbool || !isCrypto) { overgeslagen.push({ naam, reden: 'geen-crypto' }); continue; }
    if (regel.isBuy === false) { overgeslagen.push({ naam, reden: 'short' }); continue; }
    const trade = naarGeslotenTrade(regel, symbool, omgeving);
    if (trade) trades.push(trade);
  }

  return { trades, overgeslagen };
}

export interface EtoroSyncResultaat {
  open: EtoroImportResultaat;       // wat er nu open staat op eToro
  historie: EtoroImportResultaat;   // wat er het afgelopen jaar is gesloten
  // clientPortfolio.credit min wat er vastzit in wachtende orders, of null als eToro `credit` niet
  // meestuurt. Nooit 0 invullen: een verzonnen saldo is erger dan geen saldo, want er wordt een
  // totaal vermogen op gebaseerd.
  vrijSaldoUsd: number | null;
  // Het kale clientPortfolio.credit, zodat PortfolioProvider het besteedbare bedrag opnieuw kan
  // uitrekenen over de orders die na isAfgerond nog in beeld blijven.
  creditUsd: number | null;
  // Wat er vastzit in orders die nog niet gevuld zijn, en hoeveel dat er zijn. Zie bepaalSaldoStand.
  gereserveerdUsd: number | null;
  wachtendeOrders: number;
  // Diezelfde orders een voor een, nieuwste eerst. Ook orders op aandelen en andere niet-crypto:
  // het geld dat daarin vastzit is net zo goed weg uit het besteedbare saldo.
  wachtendeOrderLijst: WachtendeOrder[];
  // Het totaal op je account als handelskapitaal, of null als eToro geen credit meestuurde.
  kapitaal: HandelskapitaalStand | null;
}

// Een order zonder tijd achteraan: die is niet te plaatsen, en bovenaan zou hij doen alsof hij net
// geplaatst is.
function bouwWachtendeOrders(
  ruw: WachtendeOrderRuw[],
  instrumentKaart: Map<number, EtoroInstrument>,
  cryptoTypeIds: Set<number> | null,
  omgeving: EtoroOmgeving,
): WachtendeOrder[] {
  return ruw
    .map(order => {
      const { symbool, naam } = order.instrumentId === null
        ? { symbool: '', naam: 'onbekend instrument' }
        : duidInstrument(order.instrumentId, instrumentKaart, cryptoTypeIds);
      const uiteindelijkSymbool = symbool || naam;
      // limietKoers, stopLoss en takeProfit komen nog in eToro's eenheid binnen (zelfde omrekening
      // als bij naarPortfolioTrade hierboven); bedragUsd is dollars en blijft ongemoeid.
      const factor = koersFactor(uiteindelijkSymbool);
      return {
        ...order,
        symbool: uiteindelijkSymbool,
        naam,
        omgeving,
        limietKoers: order.limietKoers !== null ? order.limietKoers / factor : null,
        stopLoss: order.stopLoss !== null ? order.stopLoss / factor : null,
        takeProfit: order.takeProfit !== null ? order.takeProfit / factor : null,
      };
    })
    .sort((a, b) => (b.openTijd ?? 0) - (a.openTijd ?? 0));
}

// Eenmalig per app-start, alleen in een dev-build: de ruwe orderlijsten plus de orderID per positie.
// Open punt (TODO.md): in welke lijst blijft een gevulde marktorder met SL/TP staan, en draagt de
// positie dan hetzelfde orderID? Pas met een echte respons weten we of de koppeling hierboven werkt.
let orderlijstenGelogd = false;
function logOrderlijstenEenmalig(portfolio: EtoroPortfolioRespons): void {
  if (orderlijstenGelogd || typeof __DEV__ === 'undefined' || !__DEV__) return;
  orderlijstenGelogd = true;
  const cp = (portfolio.clientPortfolio ?? {}) as Record<string, unknown>;
  const lijsten = Object.fromEntries(Object.entries(cp).filter(([sleutel, waarde]) => Array.isArray(waarde) && sleutel !== 'positions'));
  const posities = (portfolio.clientPortfolio?.positions ?? []).map(p => {
    const { positionID, instrumentID, orderID, orderId, openDateTime } = p ?? {} as EtoroPositie;
    return { positionID, instrumentID, orderID, orderId, openDateTime };
  });
  console.log('[Kader] eToro orderlijsten (eenmalig):', JSON.stringify({ lijsten, posities }, null, 2));
}

// Open posities en gesloten historie in één keer. Bewust één functie en niet twee losse imports:
// beide hebben dezelfde instrument- en instrumenttype-lookups nodig, en die endpoints delen een
// quotum van 60 requests per 60 seconden. Los aanroepen deed elke sync die twee calls dubbel.
export async function importeerEtoroAlles(sleutels: EtoroSleutels): Promise<EtoroSyncResultaat> {
  const [portfolio, regels] = await Promise.all([
    haalEtoroPortfolio(sleutels),
    haalHistorieRegels(sleutels),
  ]);
  const posities = portfolio.clientPortfolio?.positions ?? [];
  const orders = leesWachtendeOrders(portfolio);
  logOrderlijstenEenmalig(portfolio);

  // De orders gaan mee in dezelfde instrument-lookup: geen extra request op het gedeelde quotum.
  const ids = [...new Set([
    ...posities.map(p => p.instrumentID),
    ...regels.map(instrumentIdVan).filter((id): id is number => typeof id === 'number'),
    ...orders.map(o => o.instrumentId).filter((id): id is number => id !== null),
  ])];
  const [instrumentKaart, cryptoTypeIds] = await Promise.all([
    haalInstrumenten(ids, sleutels),
    haalCryptoTypeIds(sleutels),
  ]);

  // De omgeving van de sleutels waarmee we net opgehaald hebben, zodat elke geïmporteerde trade
  // weet waar hij vandaan komt. Zonder dat veld kun je een demo-positie niet onderscheiden van een
  // echte, en zou de verkoopknop een demo-ID naar het echte endpoint kunnen sturen.
  const omgeving = sleutels.omgeving ?? 'real';

  // Het saldo komt uit dezelfde portfolio-respons die we hierboven al hebben. haalSaldoStand()
  // zou hem opnieuw ophalen, en dat is een extra request per sync op een endpoint met een quotum
  // van 60 per minuut. Die functie blijft bestaan voor KooporderSheet, die geen sync doet.
  const saldo = bepaalSaldoStand(portfolio);

  return {
    open: bouwOpenTrades(posities, instrumentKaart, cryptoTypeIds, omgeving),
    historie: bouwGeslotenTrades(regels, instrumentKaart, cryptoTypeIds, omgeving),
    vrijSaldoUsd: saldo.besteedbaarUsd,
    creditUsd: saldo.creditUsd,
    gereserveerdUsd: saldo.gereserveerdUsd,
    wachtendeOrders: saldo.wachtendeOrders,
    wachtendeOrderLijst: bouwWachtendeOrders(orders, instrumentKaart, cryptoTypeIds, omgeving),
    kapitaal: berekenHandelskapitaal(portfolio),
  };
}
