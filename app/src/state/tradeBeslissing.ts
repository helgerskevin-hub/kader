// De beslislogica achter de trade-meldingen (notifications/tradeChecks.ts), zonder opslag, netwerk,
// meldingen of klok. Alles wat hier staat krijgt zijn invoer mee (ook de tijd, als `nu`) en geeft een
// uitkomst terug; tradeChecks.ts haalt de data op, roept deze functies aan en doet de rest (opslaan,
// versturen, loggen). Zo zijn de regels los te toetsen (docs/testregels.md, TB) en mee te nemen in
// de mutatietests.
import type { PortfolioTrade } from './portfolioTypes';
import { risicoStop } from './portfolioTypes';
import { voorstelTrailingStop, voorstelMandjeStop, bepaalAfbouwAdvies } from './afbouw';
import { isGenegeerd } from './positieSleutel';
import type { Prijsalert } from './prijsalerts';
import type { Candle, Trade } from '../engine/types';
import type { Klimaat } from '../engine/marktklimaat';
import { fmtPrijs } from '../engine/format';
import { leesDoel, type MeldingDoel } from '../notifications/meldingDoel';

// 'verhoogTP', 'klimaat' en 'portfolioRisico' bestonden tot 0.1.x. Ze worden niet meer verstuurd;
// oude regels in het meldingenlog blijven gewoon leesbaar (het log bewaart titel en tekst, niet het
// type), en oude suppressie-sleutels ruimt snoei na zes uur vanzelf op.
export type TriggerType = 'trekStopAan' | 'sterkeKoop' | 'afbouwen' | 'mandjeStop';

// Per trade + trigger het epoch-ms van de laatst verstuurde melding.
export type SuppressieState = Record<string, number>;

export interface Melding {
  sleutel: string;
  titel: string;
  tekst: string;
  // Waar deze melding over gaat, zodat je er in het meldingenlog naartoe kunt tikken.
  doel: MeldingDoel;
}

export interface MeldingLogEntry {
  tijd: number;
  titel: string;
  tekst: string;
  // Ontbreekt bij alles wat vóór deze versie gelogd is; zo'n regel blijft leesbaar maar is niet
  // aantikbaar. Bewust optioneel gehouden in plaats van een migratie: het log is een historie,
  // en er is geen manier om achteraf te bepalen over welke trade een oude regel ging.
  doel?: MeldingDoel;
}

// Dezelfde melding hooguit eens per zes uur (geldt voor 'trekStopAan', 'mandjeStop' en 'sterkeKoop';
// 'afbouwen' werkt niet met dit venster maar met een aan/uit-stand per trade, zie
// SLEUTELS.afbouwGemeld). Hier zat eerder een uitzondering op: verschoof het voorgestelde niveau meer
// dan 2%, dan mocht de melding er binnen dat venster tóch door. In de praktijk herlaadde de
// suppressie zichzelf daarmee op ruis (crypto beweegt routineus 2% per uur) en meldde dezelfde trade
// elke ronde opnieuw. Het venster is nu hard.
export const HERHAAL_VENSTER_MS = 6 * 60 * 60 * 1000;

// Eén trade-melding per uur, over alle open trades en koopsignalen heen. De suppressie hierboven
// voorkomt dat dezelfde melding zich herhaalt; deze rem voorkomt een stapel verschillende.
export const MELDING_COOLDOWN_MS = 60 * 60 * 1000;

// De sterke-koop-scan loopt over het hele universum en is daarmee veruit de duurste stap. Hooguit
// één keer per uur, ongeacht hoe vaak de check verder draait.
export const STERKE_KOOP_SCAN_VENSTER_MS = 60 * 60 * 1000;

// Hoeveel nieuwe koopsignalen we maximaal uit één scan melden. Zonder deze grens kan een sterke
// marktdag tien koopsignalen tegelijk opleveren en dat leest niemand.
export const MAX_KOOP_MELDINGEN = 3;

export const MAX_LOG_ENTRIES = 50;

const AFBOUW_SUFFIX = ':afbouwen';

// ---------- Tijd en remmen ----------

/**
 * Leest een opgeslagen epoch-ms. Een corrupte waarde telt als "lang geleden" (0): dat is de veilige
 * kant voor een rem (hooguit één melding te vroeg) en houdt het gedrag van de scan gelijk.
 */
export function leesTijdstip(tekst: string): number {
  const waarde = Number(tekst);
  return Number.isFinite(waarde) ? waarde : 0;
}

/** Loopt de uur-cooldown na de vorige verstuurde melding nog? Dan mag er niets gebeuren. */
export function cooldownLoopt(nu: number, laatsteMelding: number): boolean {
  return nu - laatsteMelding < MELDING_COOLDOWN_MS;
}

/** Mag de marktbrede scan weer draaien? Hooguit eens per STERKE_KOOP_SCAN_VENSTER_MS. */
export function scanMag(nu: number, laatsteScan: number): boolean {
  return nu - laatsteScan >= STERKE_KOOP_SCAN_VENSTER_MS;
}

// ---------- Suppressie ----------

// Tot en met 0.1.8 stond hier per sleutel een object ({tijd, niveau}) omdat de driftuitzondering
// het voorgestelde niveau nodig had. Die uitzondering is weg, dus het niveau ook. Zonder deze
// vertaling zou een bestaande installatie zijn oude regels als getal lezen: elke vergelijking geeft
// dan NaN, magSturen wordt daardoor altijd onwaar en snoei ruimt de regel nooit op, dus die trades
// zouden nooit meer een melding krijgen. Het tijdstip nemen we mee, zodat een melding die net
// verstuurd is niet alsnog meteen herhaald wordt.
export function leesSuppressie(ruw: Record<string, unknown> | null): SuppressieState {
  const schoon: SuppressieState = {};
  for (const [sleutel, waarde] of Object.entries(ruw ?? {})) {
    if (typeof waarde === 'number') {
      schoon[sleutel] = waarde;
    } else if (waarde !== null && typeof waarde === 'object' && typeof (waarde as { tijd?: unknown }).tijd === 'number') {
      schoon[sleutel] = (waarde as { tijd: number }).tijd;
    }
    // Alles wat geen van beide is telt als "niets bekend": de melding mag dan gewoon door.
  }
  return schoon;
}

export function sleutelVoor(id: string, trigger: TriggerType): string {
  return `${id}:${trigger}`;
}

export function magSturen(state: SuppressieState, sleutel: string, nu: number): boolean {
  const vorig = state[sleutel];
  return vorig === undefined || nu - vorig > HERHAAL_VENSTER_MS;
}

/** De kandidaten die de suppressie doorlaat. */
export function teVersturen(kandidaten: Melding[], state: SuppressieState, nu: number): Melding[] {
  return kandidaten.filter(m => magSturen(state, m.sleutel, nu));
}

/**
 * Ruimt regels op die bij een trade horen die niet meer open staat, zodat de state niet eeuwig
 * blijft groeien met gesloten trades. Een regel blijft zolang hij bij een levende sleutel hoort of
 * nog binnen het herhaalvenster valt.
 */
export function snoei(state: SuppressieState, levendeSleutels: Set<string>, nu: number): SuppressieState {
  const schoon: SuppressieState = {};
  for (const [sleutel, tijd] of Object.entries(state)) {
    const verlopen = nu - tijd > HERHAAL_VENSTER_MS;
    if (levendeSleutels.has(sleutel) || !verlopen) schoon[sleutel] = tijd;
  }
  return schoon;
}

/** De suppressie-sleutels die bij de open trades horen; die overleven snoei altijd. */
export function levendeSleutels(open: PortfolioTrade[]): Set<string> {
  return new Set(
    open.flatMap(t => [sleutelVoor(t.id, 'trekStopAan'), sleutelVoor(t.id, 'afbouwen'), sleutelVoor(t.id, 'mandjeStop')]),
  );
}

/**
 * Oude installaties hadden voor 'afbouwen' een tijdstip in de suppressie-state. Dat telt als
 * "al gemeld", zodat de update geen extra melding oplevert, en gaat over naar de aparte lijst.
 * Geeft een nieuwe state en een nieuwe set terug; de invoer blijft ongemoeid.
 */
export function verhuisAfbouwSuppressie(
  state: SuppressieState,
  afbouwGemeld: Iterable<string>,
): { state: SuppressieState; afbouwGemeld: Set<string> } {
  const rest: SuppressieState = {};
  const gemeld = new Set(afbouwGemeld);
  for (const [sleutel, tijd] of Object.entries(state)) {
    if (sleutel.endsWith(AFBOUW_SUFFIX)) gemeld.add(sleutel.slice(0, -AFBOUW_SUFFIX.length));
    else rest[sleutel] = tijd;
  }
  return { state: rest, afbouwGemeld: gemeld };
}

/**
 * Na een gelukte verzending: elke melding met een tijdvenster krijgt `nu` in de suppressie, een
 * 'afbouwen'-melding gaat als trade-id naar de gemeld-lijst (die heeft geen tijdvenster).
 */
export function verwerkVerstuurd(
  state: SuppressieState,
  verstuurd: Melding[],
  nu: number,
): { state: SuppressieState; afbouwVerstuurd: string[] } {
  const bijgewerkt: SuppressieState = { ...state };
  const afbouwVerstuurd: string[] = [];
  for (const melding of verstuurd) {
    if (melding.sleutel.endsWith(AFBOUW_SUFFIX)) afbouwVerstuurd.push(melding.sleutel.slice(0, -AFBOUW_SUFFIX.length));
    else bijgewerkt[melding.sleutel] = nu;
  }
  return { state: bijgewerkt, afbouwVerstuurd };
}

// ---------- Welke trades ----------

/**
 * De trades die beoordeeld worden: open, en geen eToro-positie waarvan de sluiting al gemeld (of
 * stil afgedaan, zie sluitingen.ts) is. Zo'n positie staat in het opgeslagen portfolio soms nog
 * open, want alleen de voorgrond-sync werkt het portfolio bij.
 */
export function openTeBeoordelen(alle: PortfolioTrade[], gesloten: Set<number | string>): PortfolioTrade[] {
  return alle.filter(t => t.status === 'open' && !(t.bron === 'etoro' && isGenegeerd(gesloten, t)));
}

// Een eindig getal boven nul: alles wat als prijs bruikbaar is.
const bruikbaar = (waarde: number) => Number.isFinite(waarde) && waarde > 0;

/**
 * Vormcontrole vóór er data opgehaald wordt: entry, stop en doel zijn eindige getallen boven nul en
 * stop < entry < doel. Klopt dat niet, dan is de trade niet te beoordelen en sturen we liever geen
 * melding dan een verkeerde. Eerder liet de controle NaN door (elke vergelijking met NaN is onwaar),
 * en dan noemde een melding "$NaN" of liep fmtPrijs vast.
 */
export function tradeTeBeoordelen(trade: PortfolioTrade): boolean {
  if (!bruikbaar(trade.entryPrijs) || !bruikbaar(trade.stopLoss) || !bruikbaar(trade.takeProfit)) return false;
  return trade.stopLoss < trade.entryPrijs && trade.entryPrijs < trade.takeProfit;
}

/** Een mandje-trade heeft geen doel nodig, alleen een stop boven nul. */
export function mandjeTeBeoordelen(trade: PortfolioTrade): boolean {
  return trade.stopLoss > 0;
}

// ---------- Meldingen per trade ----------

export interface VerseMarkt {
  // De koers volgens de verse analyse.
  koers: number;
  atr: number;
  // Het MACD-histogram over de candles, oudste eerst.
  histogram: number[];
}

// Wat het voorstel voor een hogere stop berekent. Standaard voorstelTrailingStop (staat uit zolang
// STOP_OPTREKKEN_BEWEZEN uit staat); los mee te geven zodat de tekst en het doel te toetsen zijn.
export type StopVoorsteller = (entry: number, koers: number, atr: number, huidigeStop: number) => number | null;

/**
 * Stop aantrekken: de positie staat minstens 1R in winst (de koers ligt minstens één stop-afstand
 * voorbij de entry), of hij staat in winst en het momentum vlakt af. Eén melding per trade voor
 * beide redenen, en alleen als het voorstel de stop echt richting winst brengt.
 *
 * De R rekent met de oorspronkelijke stop (initieleStop, zie risicoStop), niet met de huidige. Met
 * de huidige stop gaf een stop die al vlak onder de instap stond een risico van bijna nul, en
 * daarmee meldde INJ "16,2R" bij een winst van nog geen 1R. Zonder bruikbare oorspronkelijke stop
 * noemt de melding geen R en telt alleen het momentum.
 *
 * Dit is alleen advies. Er gaat niets naar eToro: een tik op de melding opent het stop-venster met
 * het voorstel ingevuld, en pas de bevestigknop daar verzet de stop.
 */
export function stopMelding(
  trade: PortfolioTrade,
  markt: VerseMarkt,
  voorstelStop: StopVoorsteller = voorstelTrailingStop,
): Melding[] {
  const { koers, atr, histogram } = markt;
  // Dezelfde vormcontrole als vóór het ophalen, zodat deze functie ook los nooit iets meldt over een
  // trade met onbruikbare niveaus; en zonder bruikbare koers valt er niets te zeggen.
  if (!tradeTeBeoordelen(trade) || !bruikbaar(koers)) return [];
  const n = histogram.length;
  if (n < 2) return [];
  const histogramStijgt = histogram[n - 1] > histogram[n - 2];

  const winstAfstand = koers - trade.entryPrijs;
  const basisStop = risicoStop(trade);
  const risicoAfstand = basisStop === null ? 0 : trade.entryPrijs - basisStop;
  const inWinst = winstAfstand > 0;
  const eenRWinst = risicoAfstand > 0 && winstAfstand >= risicoAfstand;
  const momentumVlaktAf = !histogramStijgt;
  if (!inWinst || !(eenRWinst || momentumVlaktAf)) return [];

  // Zelfde berekening als het afbouwadvies in het Portfolio-scherm, bewust uit één bron: een
  // melding die een ander niveau noemt dan het scherm kost het vertrouwen in allebei.
  const voorstel = voorstelStop(trade.entryPrijs, koers, atr, trade.stopLoss);
  if (voorstel === null) return [];

  const breakEven = Math.abs(voorstel - trade.entryPrijs) < 1e-9;
  const niveau = breakEven
    ? `${fmtPrijs(voorstel)}, je instapprijs (break-even)`
    : `${fmtPrijs(voorstel)}, dan staat de winst tot daar vast`;
  const r = (winstAfstand / risicoAfstand).toFixed(1).replace('.', ',');
  // Een eToro-trade kan NiveausSheet zelf bevestigen, in demo en in je echte account. Een
  // handmatige trade niet: daar opent de tik gewoon de trade.
  const bevestigbaar = trade.bron === 'etoro';
  const slot = bevestigbaar
    ? ' Tik om het voorstel te bekijken en te bevestigen.'
    : ' Pas de stop aan via Aanpassen bij de trade.';
  return [{
    sleutel: sleutelVoor(trade.id, 'trekStopAan'),
    doel: bevestigbaar
      ? { soort: 'trade', tradeId: trade.id, symbool: trade.symbool, voorstelStop: voorstel }
      : { soort: 'trade', tradeId: trade.id, symbool: trade.symbool },
    titel: eenRWinst ? `${trade.symbool}: zet je winst vast` : `${trade.symbool}: momentum vlakt af`,
    tekst: eenRWinst
      ? `Je staat ${r}R in winst (koers ${fmtPrijs(koers)}). Overweeg je stop te verhogen van ${fmtPrijs(trade.stopLoss)} naar ${niveau}.${slot}`
      : `Je staat in winst (koers ${fmtPrijs(koers)}), maar het momentum neemt af. Overweeg je stop te verhogen van ${fmtPrijs(trade.stopLoss)} naar ${niveau}.${slot}`,
  }];
}

/**
 * Een positie in een coin uit het Kader-mandje: geen doel, alleen de stop die elke dag meeschuift
 * naar het laagste punt van 20 dagen (docs/mandje-lat.md). Eén melding als hij omhoog kan. Alleen
 * op dagcandles van Binance: de CoinGecko-terugval levert vier-uurs candles. De koers is de close
 * van de laatste candle; `nu` bepaalt welke candles al afgesloten zijn.
 */
export function mandjeMelding(
  trade: PortfolioTrade,
  data: { candles: Candle[]; bron: string },
  nu: number,
): Melding[] {
  if (data.bron !== 'Binance' || data.candles.length === 0) return [];
  const koers = data.candles[data.candles.length - 1].close;
  const voorstel = voorstelMandjeStop(data.candles, trade.stopLoss, koers, nu);
  if (voorstel === null) return [];
  const bevestigbaar = trade.bron === 'etoro';
  return [{
    sleutel: sleutelVoor(trade.id, 'mandjeStop'),
    doel: bevestigbaar
      ? { soort: 'trade', tradeId: trade.id, symbool: trade.symbool, voorstelStop: voorstel }
      : { soort: 'trade', tradeId: trade.id, symbool: trade.symbool },
    titel: `${trade.symbool}: stop omhoog`,
    tekst: `Mandje-plan: zet je stop van ${fmtPrijs(trade.stopLoss)} naar ${fmtPrijs(voorstel)}, het laagste punt van de laatste 20 dagen.`
      + (bevestigbaar ? ' Tik om te bekijken en te bevestigen.' : ' Pas de stop aan via Aanpassen bij de trade.'),
  }];
}

// ---------- Marktbrede meldingen ----------

/**
 * Sterke koopsignalen uit de marktscan: alleen high conviction met signaal KOOP, niet in een coin
 * waar al een open positie in staat, en hooguit MAX_KOOP_MELDINGEN, in de volgorde van de scan.
 *
 * Een signaal zonder bruikbaar plan (entry, stop of doel geen eindig getal boven nul, of niet
 * stop < entry < doel) valt weg. De analyse levert dat niet (regels C1 en A1), maar gebeurt het toch,
 * dan liep fmtPrijs erop vast en ging de hele marktronde verloren, ook de afbouwmeldingen.
 */
export function koopMeldingen(scan: Trade[], open: PortfolioTrade[]): Melding[] {
  const openSymbolen = new Set(open.map(t => t.symbool));
  const goedPlan = (t: Trade) => bruikbaar(t.entry) && bruikbaar(t.stopLoss) && bruikbaar(t.takeProfit)
    && t.stopLoss < t.entry && t.entry < t.takeProfit;
  return scan
    .filter(t => t.highConviction && t.signaal === 'KOOP' && !openSymbolen.has(t.symbool) && goedPlan(t))
    .slice(0, MAX_KOOP_MELDINGEN)
    .map(t => ({
      sleutel: sleutelVoor(t.symbool, 'sterkeKoop'),
      doel: { soort: 'coin', symbool: t.symbool },
      titel: `Sterk koopsignaal: ${t.symbool}`,
      tekst: `${t.symbool} scoort ${t.score} van de 100. Trend, MACD en volume staan mee. Entry ${fmtPrijs(t.entry)}, stop ${fmtPrijs(t.stopLoss)}, doel ${fmtPrijs(t.takeProfit)}.`,
    }));
}

/**
 * Het afbouwadvies over de open posities, met dezelfde berekening als het Portfolio-scherm. Alleen
 * niveau 'afbouwen' geeft een melding, en niet voor trades in `afbouwGemeld` (al gemeld).
 *
 * `hersteld` zijn de trade-id's die beoordeeld zijn (marktdata en een eindige koers aanwezig) en
 * geen afbouwadvies meer hebben; alleen die zetten de melding weer klaar. Een trade zonder
 * marktdata of koers telt nergens mee.
 */
export function afbouwMeldingen(
  open: PortfolioTrade[],
  alle: Trade[],
  klimaat: Klimaat,
  afbouwGemeld: ReadonlySet<string>,
): { meldingen: Melding[]; hersteld: string[] } {
  const meldingen: Melding[] = [];
  const hersteld: string[] = [];
  const marktPerSymbool = Object.fromEntries(alle.map(t => [t.symbool, t]));
  for (const trade of open) {
    const markt = marktPerSymbool[trade.symbool];
    if (!markt || !Number.isFinite(markt.prijs)) continue;
    const advies = bepaalAfbouwAdvies(trade, markt.prijs, markt, klimaat);
    if (advies?.niveau !== 'afbouwen') {
      hersteld.push(trade.id);
      continue;
    }
    if (afbouwGemeld.has(trade.id)) continue;
    meldingen.push({
      sleutel: sleutelVoor(trade.id, 'afbouwen'),
      doel: { soort: 'trade', tradeId: trade.id, symbool: trade.symbool },
      titel: `${trade.symbool}: winst beschermen`,
      tekst: advies.tekst,
    });
  }
  return { meldingen, hersteld };
}

// ---------- Bundelen en loggen ----------

/**
 * Eén melding voor de hele ronde. Een enkele melding houdt zijn eigen titel, tekst en doel; meer
 * dan één wordt een bundel met `meervoudTitel(aantal)`, de titels als tekst en geen doel (een
 * bundel gaat over meerdere dingen en opent gewoon de app). Leeg geeft null: niets te sturen.
 */
export function bundel(
  meldingen: Melding[],
  meervoudTitel: (aantal: number) => string,
): { titel: string; tekst: string; doel?: MeldingDoel } | null {
  if (meldingen.length === 0) return null;
  if (meldingen.length === 1) {
    const [enige] = meldingen;
    return { titel: enige.titel, tekst: enige.tekst, doel: enige.doel };
  }
  return {
    titel: meervoudTitel(meldingen.length),
    tekst: `${meldingen.map(m => m.titel).join(', ')}. Open de app voor details.`,
  };
}

export const updatesTitel = (aantal: number) => `Kader heeft ${aantal} updates voor je`;
export const alertsTitel = (aantal: number) => `${aantal} prijsalerts geraakt`;

/** De meldingen voor geraakte prijsalerts, één per alert (de alert-id in de sleutel). */
export function alertMeldingen(geraakt: { alert: Prijsalert; koers: number }[]): Melding[] {
  return geraakt.map(({ alert, koers }) => ({
    // De alert-id in de sleutel, niet het symbool: twee alerts op dezelfde coin zijn twee
    // verschillende meldingen. De suppressie van checkOpenTrades raakt dit sowieso niet.
    sleutel: `alert:${alert.id}`,
    doel: { soort: 'coin', symbool: alert.symbool },
    titel: `${alert.symbool} ${alert.richting === 'boven' ? 'boven' : 'onder'} ${fmtPrijs(alert.prijs)}`,
    tekst: `Je prijsalert is geraakt: ${alert.symbool} staat op ${fmtPrijs(koers)}.`,
  }));
}

/** De alerts na een gelukte melding: elke geraakte alert is afgegaan op `nu` bij zijn koers. */
export function markeerAfgegaan(
  alerts: Prijsalert[],
  geraakt: { alert: Prijsalert; koers: number }[],
  nu: number,
): Prijsalert[] {
  const geraakteKoersen = new Map(geraakt.map(g => [g.alert.id, g.koers]));
  return alerts.map(a => {
    const koers = geraakteKoersen.get(a.id);
    return koers === undefined ? a : { ...a, afgegaanOp: nu, afgegaanBij: koers };
  });
}

/** Het log na deze meldingen: nieuwste eerst, hooguit MAX_LOG_ENTRIES regels. */
export function nieuwLog(meldingen: Melding[], bestaand: MeldingLogEntry[], nu: number): MeldingLogEntry[] {
  const nieuw = meldingen.map(m => ({ tijd: nu, titel: m.titel, tekst: m.tekst, doel: m.doel }));
  return [...nieuw, ...bestaand].slice(0, MAX_LOG_ENTRIES);
}

/**
 * Schoont een opgeslagen log op: een doel dat niet (meer) te lezen is valt weg, zodat de regel
 * leesbaar blijft maar niet aantikbaar is, in plaats van dat een tik nergens op uitkomt.
 */
export function schoonLog(ruw: (MeldingLogEntry & { doel?: unknown })[]): MeldingLogEntry[] {
  return ruw.map(entry => {
    const doel = leesDoel(entry.doel);
    return doel ? { ...entry, doel } : { tijd: entry.tijd, titel: entry.titel, tekst: entry.tekst };
  });
}
