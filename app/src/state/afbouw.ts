import { Trade, Candle } from '../engine/types';
import { NALOOP_LOW_DAGEN } from '../engine/naloopRustig';
import { Klimaat } from '../engine/marktklimaat';
import { STOP_OPTREKKEN_BEWEZEN } from '../engine/drempels';
import { PortfolioTrade } from './portfolioTypes';

// Wat te doen met posities die je al hebt, als de markt draait.
//
// De rest van de app kijkt vooruit: wat is er te kopen. Zodra het klimaat ongunstig wordt is dat
// precies de verkeerde vraag, want dan is er niets te kopen en gaat het alleen nog over wat je al
// in de markt hebt staan. Deze module beantwoordt die vraag.

/**
 * De stop die winst vastzet zonder de trade meteen uit te stoppen: break-even of één ATR onder de
 * koers, welke van die twee het hoogst is.
 *
 * Geeft null als het voorstel de stop niet echt richting winst brengt, of als het voorstel aan de
 * verkeerde kant van de koers zou liggen (dan zou je jezelf onmiddellijk uitstoppen).
 *
 * Alleen de berekening. Of Kader het voorstel ook doet, beslist voorstelTrailingStop hieronder.
 */
export function rekenTrailingStop(
  entryPrijs: number,
  koers: number,
  atr: number,
  huidigeStop: number,
): number | null {
  if (!(atr > 0) || !(koers > 0)) return null;
  const voorstel = Math.max(entryPrijs, koers - atr);
  if (voorstel <= huidigeStop || voorstel >= koers) return null;
  return voorstel;
}

/**
 * Het voorstel dat Kader doet om de stop op te trekken, of null als het er geen doet.
 *
 * Geeft altijd null zolang STOP_OPTREKKEN_BEWEZEN uit staat (zie drempels.ts): het plan is gemeten
 * met een stop die blijft staan. Het afbouwadvies, de kaart op Vandaag en de meldingen halen hun
 * voorstel allemaal hier, dus met de schakelaar uit noemt geen van drie nog een nieuwe stop.
 *
 * Gedeeld met notifications/tradeChecks.ts en state/eenDing.ts. Meerdere kopieën van deze
 * berekening zouden uiteen lopen en dan zou de melding een ander niveau voorstellen dan het scherm,
 * wat het vertrouwen in allebei kost.
 */
export function voorstelTrailingStop(
  entryPrijs: number,
  koers: number,
  atr: number,
  huidigeStop: number,
): number | null {
  if (!STOP_OPTREKKEN_BEWEZEN) return null;
  return rekenTrailingStop(entryPrijs, koers, atr, huidigeStop);
}

/**
 * De stop voor een coin uit het Kader-mandje: het laagste punt van de laatste 20 afgesloten
 * dagcandles, alleen omhoog (docs/mandje-lat.md, zelfde regel als volg() in engine/naloopRustig.ts).
 * Los van STOP_OPTREKKEN_BEWEZEN: die gaat over het oude plan met een vast doel; deze meelopende
 * stop is gemeten in meting O. Geeft null als er niets te verhogen valt of de stop boven de koers
 * zou komen.
 */
export function voorstelMandjeStop(candles: Candle[], huidigeStop: number, koers: number, nu: number): number | null {
  const af = candles.filter(c => typeof c.tijd === 'number' && (c.tijd as number) + 86_400_000 <= nu);
  if (af.length < NALOOP_LOW_DAGEN) return null;
  const laagste = Math.min(...af.slice(-NALOOP_LOW_DAGEN).map(c => c.low));
  if (!(laagste > huidigeStop) || !(laagste < koers)) return null;
  return laagste;
}

export type AfbouwNiveau = 'houden' | 'letOp' | 'afbouwen';

export interface AfbouwAdvies {
  niveau: AfbouwNiveau;
  // Korte versie voor een badge of een compacte regel.
  kort: string;
  tekst: string;
  // Voorgestelde nieuwe stop, als die winst vastzet. Ontbreekt als er niets te verhogen valt.
  trailingStop?: number;
}

/**
 * Beoordeelt één open positie in het licht van het huidige marktklimaat.
 *
 * `markt` is de verse analyse van dezelfde coin uit de marktscan (voor EMA50 en ATR). Zonder die
 * data valt er niets technisch te zeggen en geeft deze functie null terug.
 *
 * Geeft ook null terug als er niets bijzonders aan de hand is. Dat is met opzet: het bestaande
 * advieslabel uit advies.ts blijft de hoofdregel, en dit advies verschijnt alleen als het echt iets
 * toevoegt. Anders staat er bij elke trade in een stijgende markt een tweede zin die niets zegt.
 */
export function bepaalAfbouwAdvies(
  trade: PortfolioTrade,
  livePrijs: number | undefined,
  markt: Trade | undefined,
  klimaat: Klimaat | null,
): AfbouwAdvies | null {
  if (livePrijs === undefined || !markt) return null;
  // Entry, stop en doel moeten eindige getallen boven nul zijn. Een vergelijking met NaN is altijd
  // onwaar, dus zonder deze controle kwam een trade met een NaN-stop of NaN-doel door de vormcontrole
  // hieronder en kreeg hij gewoon advies.
  if (![trade.entryPrijs, trade.stopLoss, trade.takeProfit].every(w => Number.isFinite(w) && w > 0)) return null;

  // Vormcontrole: stop < entry < doel. Klopt dat niet, dan is de trade niet te beoordelen en
  // zwijgen we, in plaats van een advies te geven dat de verkeerde kant op wijst.
  if (trade.stopLoss >= trade.entryPrijs || trade.takeProfit <= trade.entryPrijs) return null;

  const inWinst = livePrijs > trade.entryPrijs;
  const trendGebroken = livePrijs < markt.ema50;
  const trailing = voorstelTrailingStop(trade.entryPrijs, livePrijs, markt.atr, trade.stopLoss) ?? undefined;
  const klimaatTegen = klimaat === 'ongunstig';
  const trendTekst = 'onder zijn 50-daags gemiddelde gezakt';

  // In winst, maar de coin verliest zijn eigen trend in een dalende markt. Dit is het geval waarin
  // vasthouden tot het doel het vaakst omslaat in de hele winst weer teruggeven.
  if (klimaatTegen && trendGebroken && inWinst) {
    return {
      niveau: 'afbouwen',
      kort: 'Winst beschermen',
      tekst: trailing
        ? `${trade.symbool} staat in winst maar is ${trendTekst}, in een dalende markt. Overweeg (deels) winst te nemen of je stop op te trekken.`
        : `${trade.symbool} staat in winst maar is ${trendTekst}, in een dalende markt. Overweeg (deels) winst te nemen.`,
      trailingStop: trailing,
    };
  }

  // Onder water én zonder trend, in een dalende markt. Hier is de verleiding om bij te kopen of de
  // stop te verplaatsen het grootst, en dat is precies wat je niet moet doen.
  if (klimaatTegen && trendGebroken && !inWinst) {
    return {
      niveau: 'letOp',
      kort: 'Plan volgen',
      tekst: `${trade.symbool} staat onder je entry en onder zijn 50-daags gemiddelde. Je stop is je plan: niet verlagen en je positie niet vergroten om het gemiddelde te drukken.`,
    };
  }

  // Buiten een dalende markt alleen iets zeggen als er echt winst te beschermen valt.
  if (inWinst && trendGebroken && trailing) {
    return {
      niveau: 'letOp',
      kort: 'Stop optrekken',
      tekst: `${trade.symbool} staat in winst maar is ${trendTekst}. Overweeg je stop te verhogen om die winst vast te zetten.`,
      trailingStop: trailing,
    };
  }

  // Standhouden terwijl de markt daalt is het vermelden waard: dat is precies het gedrag dat je in
  // een bearmarkt wil zien bij wat je aanhoudt.
  if (klimaatTegen && !trendGebroken) {
    return {
      niveau: 'houden',
      kort: 'Houdt stand',
      tekst: `${trade.symbool} staat nog boven zijn 50-daags gemiddelde terwijl de markt daalt. Geen reden om nu iets te doen.`,
      trailingStop: trailing,
    };
  }

  return null;
}

export interface PortfolioRisico {
  // Aantal open posities waarvoor we verse marktdata én een live prijs hebben. De rest kunnen we
  // niet beoordelen en telt nergens in mee.
  beoordeeld: number;
  // Posities onder hun eigen 50-daags EMA: hun eigen trend is gebroken.
  zwak: number;
  onderEntry: number;
  // Posities die binnen één ATR van hun stop staan: die kunnen op een normale dagbeweging afgaan.
  dichtBijStop: number;
}

export function beoordeelPortfolioRisico(
  openTrades: PortfolioTrade[],
  livePrijzen: Record<string, number>,
  marktPerSymbool: Record<string, Trade>,
): PortfolioRisico {
  let beoordeeld = 0;
  let zwak = 0;
  let onderEntry = 0;
  let dichtBijStop = 0;

  for (const trade of openTrades) {
    const koers = livePrijzen[trade.symbool];
    const markt = marktPerSymbool[trade.symbool];
    if (koers === undefined || !markt) continue;
    beoordeeld += 1;
    if (koers < markt.ema50) zwak += 1;
    if (koers < trade.entryPrijs) onderEntry += 1;
    if (trade.stopLoss > 0 && markt.atr > 0 && koers - trade.stopLoss < markt.atr) dichtBijStop += 1;
  }

  return { beoordeeld, zwak, onderEntry, dichtBijStop };
}

/**
 * Houdt bij voor welke open trades "winst beschermen" al gemeld is en nog steeds geldt.
 *
 * De melding gaat één keer uit op het moment dat de situatie ontstaat en blijft daarna stil, ook
 * als die weken aanhoudt (een bearmarkt). Een tijdvenster werkte hier niet: de voorwaarde (ongunstig
 * klimaat, onder EMA50, in winst) blijft in zo'n markt gewoon waar, dus dezelfde melding kwam elke
 * zes uur terug. Pas als een ronde de trade wél kon beoordelen en het advies niet meer 'afbouwen'
 * was (`hersteld`), hoort een volgende keer weer een melding. Een ronde zonder bruikbare data of
 * zonder scan komt hier dus niet in voor: flakkerende data mag niet herhalen.
 *
 * Wat `verstuurd` is geworden telt als gemeld; een kandidaat die niet is verstuurd (mislukt of door
 * de cooldown tegengehouden) staat daar niet in en blijft dus kandidaat. Trades die niet meer open
 * staan vallen weg, zodat de lijst niet eeuwig groeit.
 *
 * Opruimen gebeurt alleen als de trade echt weg is: in `alle` met een andere status dan open, of
 * niet in `alle` terwijl die lijst gevuld is. Een lege of gedeeltelijke lijst (leesfout in de
 * achtergrondtaak, verouderde lijst op de voorgrond, een weggefilterde eToro-positie) mag de
 * gemeld-stand niet wissen, anders komt dezelfde melding gewoon terug.
 */
export function werkAfbouwGemeldBij(
  gemeld: Iterable<string>,
  alle: ReadonlyArray<{ id: string; status: string }>,
  hersteld: Iterable<string>,
  verstuurd: Iterable<string>,
): string[] {
  const uit = new Set(gemeld);
  for (const id of verstuurd) uit.add(id);
  for (const id of hersteld) uit.delete(id);
  if (alle.length === 0) return [...uit];
  const status = new Map(alle.map(t => [t.id, t.status]));
  return [...uit].filter(id => status.get(id) === 'open');
}
