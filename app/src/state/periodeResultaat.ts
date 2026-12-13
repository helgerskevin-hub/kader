import { PortfolioTrade } from './portfolioTypes';

// Je resultaat over een tijdvak, en dat is iets anders dan de twee getallen die de portfoliokaart
// al toont. Het grote bedrag is je vermogen nu, de groene of rode regel eronder is het
// ongerealiseerde resultaat van je open posities sinds je ze kocht. Geen van beide heeft een
// tijdvak: ze zijn altijd "nu" en "sinds altijd".
//
// Dit bestand rekent wél over een tijdvak, en telt daarvoor twee dingen bij elkaar op:
//
//   1. Gerealiseerd: wat je in die periode hebt afgesloten. Lokaal en exact, want een gesloten
//      trade heeft een slotTijd en een resultaat.
//   2. Ongerealiseerd: hoeveel je nog open posities in diezelfde periode zijn bewogen. Daarvoor is
//      per positie een referentiekoers nodig, de slotkoers op de dag waarop de periode begon.
//
// Wat hier nadrukkelijk NIET gebeurt, is een vermogenscurve reconstrueren. Kader kent geen
// historie van je cashsaldo, dus "wat was ik een jaar geleden waard" is hier niet te beantwoorden.
// Dit is de eerlijke variant van dezelfde vraag: wat heeft het geld dat in die periode aan het
// werk was, opgeleverd. De waardegrafiek in Historie (portfolioWaarde.ts) doet het wel, met
// dagelijkse momentopnames en een teruggerekend stuk ervoor dat zegt dat het teruggerekend is.

export type PeriodeId = 'dag' | '1M' | '3M' | '6M' | '1J' | 'alles';

export interface Periode {
  id: PeriodeId;
  label: string;
  // null = geen ondergrens. Bij 'dag' betekent null niet "alles" maar "vanaf middernacht", zie
  // periodeGrens: een kalenderdag is geen vast aantal dagen terug.
  dagen: number | null;
}

// Labels in dezelfde schrijfwijze als BEREIKEN in engine/grafiekBereik.ts, dat op de koersgrafiek
// al 1M/3M/6M/Alles gebruikt. Twee woorden voor hetzelfde tijdvak op twee plekken in dezelfde app
// is een verschil zonder reden.
export const PERIODES: readonly Periode[] = [
  { id: 'dag', label: 'Dag', dagen: null },
  { id: '1M', label: '1M', dagen: 30 },
  { id: '3M', label: '3M', dagen: 90 },
  { id: '6M', label: '6M', dagen: 180 },
  { id: '1J', label: '1J', dagen: 365 },
  { id: 'alles', label: 'Alles', dagen: null },
];

// Een maand als eerste keuze. 'Dag' staat vaak leeg en is een zwakke eerste indruk, 'Alles' zegt
// weinig over hoe het nu gaat.
export const STANDAARD_PERIODE: PeriodeId = '1M';

// Hoeveel dagen historie er maximaal nodig is om elke periode te kunnen uitrekenen, met wat marge
// voor dagen waarop de beurs of de bron niets teruggaf.
export const HISTORIE_DAGEN = 400;

export interface KoersPunt {
  tijd: number;   // epoch ms
  close: number;
}

// Hoe compleet het cijfer is. Bewust onderdeel van de uitkomst en niet iets dat de kaart zelf moet
// afleiden: of een getal de hele vraag beantwoordt of maar de helft, hoort bij het getal.
//
// 'alleen-gerealiseerd' is de faalstaat die er het meest toe doet. Gerealiseerd plus nul
// ongerealiseerd ziet er precies zo uit als een compleet cijfer waarin de koersen toevallig
// stilstonden, en dat verschil mag niet in een voetnoot verdwijnen: de kaart zet bij deze status ook
// een andere kop boven het getal.
export type PeriodeStatus = 'leeg' | 'compleet' | 'deels' | 'alleen-gerealiseerd';

export interface PeriodeResultaat {
  status: PeriodeStatus;
  // Gesloten trades in deze periode.
  gerealiseerdUsd: number;
  gesloten: number;
  // Beweging van de nu nog open posities over deze periode.
  ongerealiseerdUsd: number;
  meegewogen: number;
  // Gewaardeerde open posities (aantal én live koers bekend) waarvoor toch geen referentiekoers op de
  // periodegrens te bepalen was: geen historie ver genoeg terug, of een onbekend openingstijdstip
  // waardoor niet vast te stellen is of de positie er aan het begin van de periode al was.
  //
  // Posities zonder aantal of zonder live koers zitten hier NIET in. Die kan de kaart sowieso niet
  // waarderen en daar heeft hij al een eigen regel voor; ze hier nog een keer melden zou dezelfde
  // tekortkoming twee keer op één kaart zetten.
  zonderReferentie: number;
  // De som van de twee, of null als er in deze periode niets te melden valt. Bewust null en niet 0:
  // nul leest als "quitte gespeeld" en dat is iets anders dan "niets gebeurd".
  totaalUsd: number | null;
  // Resultaat afgezet tegen het geld dat in deze periode aan het werk was: de waarde van de
  // meegewogen open posities op de periodegrens, plus de inleg van de trades die erin gesloten
  // zijn. Null als die basis nul is, want dan valt er niets in te delen.
  pct: number | null;
}

// Begin van de periode als epoch ms, of null bij 'alles'. 'Dag' is de kalenderdag en niet
// "24 uur terug": wie 's ochtends kijkt wil weten wat vandaag deed, niet wat er sinds gisterochtend
// gebeurde.
export function periodeGrens(periode: PeriodeId, nu: number): number | null {
  // Mutation note (no difference found): de vroege return voor 'alles' weggelaten. Voor 'alles' is `dagen` null en geeft de controle op `!dagen` hieronder dezelfde null. Tried: PR1.
  if (periode === 'alles') return null;
  if (periode === 'dag') {
    const d = new Date(nu);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }
  // Mutation note (no difference found): `?.dagen` vervangen door `.dagen`. Elke geldige PeriodeId die hier komt ('dag' en 'alles' zijn al afgehandeld) staat in PERIODES; alleen een id buiten het type zou nu een fout geven. Tried: PR1.
  const dagen = PERIODES.find(p => p.id === periode)?.dagen;
  // Mutation note (no difference found): `!dagen` vervangen door false. Alleen 'alles' heeft hier dagen null en die is hierboven al afgehandeld. Tried: PR1.
  if (!dagen) return null;
  return nu - dagen * 24 * 60 * 60 * 1000;
}

// De laatst bekende slotkoers op of vóór een tijdstip. Reeks mag ongesorteerd binnenkomen; er wordt
// niet geïnterpoleerd en niet vooruitgekeken. Is er geen enkel punt van vóór dat tijdstip, dan
// reikt de historie niet ver genoeg terug en is het antwoord null, niet het oudste punt dat er
// toevallig wel is: dat zou een koers van ná de grens als koers van vóór de grens presenteren.
export function koersOp(reeks: KoersPunt[] | undefined, tijd: number): number | null {
  // Mutation note (no difference found): `reeks.length === 0` vervangen door false. Een lege reeks geeft in de lus geen enkel punt, dus `beste` blijft null en het antwoord is hetzelfde null. Tried: PR2 met een lege reeks.
  if (!reeks || reeks.length === 0) return null;
  let beste: KoersPunt | null = null;
  for (const punt of reeks) {
    if (punt.tijd > tijd) continue;
    if (typeof punt.close !== 'number' || !isFinite(punt.close) || punt.close <= 0) continue;
    // Mutation note (open survivor): `punt.tijd > beste.tijd` vervangen door `>=`. Het verschilt alleen als twee punten precies dezelfde tijd hebben en een andere slotkoers; welke dan wint is nergens vastgelegd, en echte reeksen hebben één punt per tijd.
    if (beste === null || punt.tijd > beste.tijd) beste = punt;
  }
  return beste === null ? null : beste.close;
}

// Het werkelijke resultaat van een gesloten trade in dollars. Zelfde regels als in statistieken.ts:
// eToro's netProfit is inclusief kosten en gaat dus voor; voor handmatige trades blijft het bruto
// koersverschil de beste schatting.
function resultaatVan(t: PortfolioTrade): number | null {
  if (typeof t.resultaatUsd === 'number') return t.resultaatUsd;
  const exit = t.exitPrijs ?? (t.status === 'gewonnen' ? t.takeProfit : t.stopLoss);
  // Mutation note (no difference found): de `typeof`-controle vervangen door true, of `> 0` door `>= 0`. Zonder aantal is `undefined > 0` al onwaar, en bij aantal 0 is het koersverschil maal 0 ook 0, zoals null in de som. Tried: PR5 en PR11 met aantal 0 en zonder aantal.
  if (typeof t.aantalCoins === 'number' && t.aantalCoins > 0) {
    return (exit - t.entryPrijs) * t.aantalCoins;
  }
  return null;
}

export function berekenPeriodeResultaat(
  trades: PortfolioTrade[],
  livePrijzen: Record<string, number>,
  historie: Record<string, KoersPunt[]>,
  periode: PeriodeId,
  nu: number = Date.now(),
): PeriodeResultaat {
  const grens = periodeGrens(periode, nu);

  // ---------- Gerealiseerd ----------
  // Een gesloten trade zonder slotTijd is niet in een tijdvak te plaatsen. Die telt daarom alleen
  // mee bij 'alles'. Dat is geen gok maar precies het punt: zonder tijdstip weet Kader niet of hij
  // in deze periode valt, dus hoort hij niet in een periode-antwoord.
  const gesloten = trades.filter(t => {
    if (t.status === 'open') return false;
    if (grens === null) return true;
    // Mutation note (no difference found): de `typeof`-controle vervangen door true. Zonder slotTijd is `undefined >= grens` onwaar. Tried: PR4 met een trade zonder slotTijd.
    return typeof t.slotTijd === 'number' && t.slotTijd >= grens;
  });

  let gerealiseerdUsd = 0;
  let gerealiseerdeBasis = 0;
  for (const t of gesloten) {
    const r = resultaatVan(t);
    // Mutation note (no difference found): `r !== null` vervangen door true. Optellen van null telt als 0, dus de som blijft gelijk. Tried: PR5 met een trade zonder aantal.
    if (r !== null) gerealiseerdUsd += r;
    // Mutation note (no difference found): de `typeof`-controle vervangen door true, of `> 0` door `>= 0`. Zonder aantal is `undefined > 0` onwaar, en bij aantal 0 komt er 0 bij de basis. Tried: PR11 en PR12.
    if (typeof t.aantalCoins === 'number' && t.aantalCoins > 0) {
      gerealiseerdeBasis += t.entryPrijs * t.aantalCoins;
    }
  }

  // ---------- Ongerealiseerd ----------
  const open = trades.filter(t => t.status === 'open');
  let ongerealiseerdUsd = 0;
  let openBasis = 0;
  let meegewogen = 0;
  let zonderReferentie = 0;

  // Alleen posities die de kaart überhaupt kan waarderen doen mee aan deze telling. Een positie
  // zonder aantal of zonder live koers is geen tekortkoming van dit blok maar van de waardering, en
  // staat al in een eigen regel op de kaart.
  let gewaardeerd = 0;

  for (const t of open) {
    const live = livePrijzen[t.symbool];
    // Mutation note (no difference found): de `typeof`-controle vervangen door true. Zonder aantal is `undefined > 0` onwaar. Tried: PR6 met een positie zonder aantal.
    const heeftAantal = typeof t.aantalCoins === 'number' && t.aantalCoins > 0;
    if (!heeftAantal || typeof live !== 'number') continue;
    gewaardeerd += 1;

    const referentie = referentiePrijs(t, historie, grens);
    if (referentie === null) {
      zonderReferentie += 1;
      continue;
    }

    ongerealiseerdUsd += (live - referentie) * t.aantalCoins!;
    openBasis += referentie * t.aantalCoins!;
    meegewogen += 1;
  }

  // 'leeg' is niet hetzelfde als een resultaat van nul: er valt in deze periode niets te melden,
  // niet "het leverde niets op". De kaart toont daar een streepje en geen bedrag.
  const status: PeriodeStatus =
    gesloten.length === 0 && gewaardeerd === 0 ? 'leeg'
    : gewaardeerd > 0 && meegewogen === 0 ? 'alleen-gerealiseerd'
    : zonderReferentie > 0 ? 'deels'
    : 'compleet';

  const totaalUsd = status === 'leeg' ? null : gerealiseerdUsd + ongerealiseerdUsd;
  const basis = gerealiseerdeBasis + openBasis;
  // Mutation note (no difference found): `totaalUsd !== null` vervangen door true. Is totaalUsd null, dan is de status leeg en dus de basis 0, en `basis > 0` houdt het percentage al op null. Tried: PR9 met een lege periode.
  const pct = totaalUsd !== null && basis > 0 ? (totaalUsd / basis) * 100 : null;

  return {
    status,
    gerealiseerdUsd,
    gesloten: gesloten.length,
    ongerealiseerdUsd,
    meegewogen,
    zonderReferentie,
    totaalUsd,
    pct,
  };
}

// Waartegen de huidige koers van een open positie afgezet wordt.
//
// Bij 'alles' is dat altijd de entryprijs, en dan komt er precies het ongerealiseerde resultaat uit
// dat de kaart bovenaan al toont. Dat is de bedoeling en meteen de beste controle op deze functie.
//
// Binnen een tijdvak hangt het ervan af of de positie er aan het begin van de periode al was. Was
// hij er al, dan is de koers op de grens de referentie. Is hij er ná de grens bij gekomen, dan is
// het je entryprijs: de beweging van daarvoor is niet van jou geweest.
//
// Weten we het openingstijdstip niet (posities van vóór het openTijd-veld), dan is er geen keuze te
// maken. Beide takken zouden fout kunnen zijn: de koers op de grens rekent beweging mee die je
// misschien niet bezat, de entryprijs zou bij 'Dag' de hele looptijd van de positie als resultaat
// van vandaag presenteren. Dan telt de positie niet mee en zegt de kaart dat erbij. eToro-posities
// lossen dit vanzelf op: de eerstvolgende sync vervangt ze door een versie mét openTijd.
function referentiePrijs(
  t: PortfolioTrade,
  historie: Record<string, KoersPunt[]>,
  grens: number | null,
): number | null {
  if (grens === null) return t.entryPrijs > 0 ? t.entryPrijs : null;
  if (typeof t.openTijd !== 'number') return null;
  if (t.openTijd >= grens) return t.entryPrijs > 0 ? t.entryPrijs : null;
  return koersOp(historie[t.symbool], grens);
}
