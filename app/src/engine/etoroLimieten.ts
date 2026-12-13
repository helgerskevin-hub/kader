// eToro weigert een order als de stop-loss te dicht bij of te ver van je entry ligt. Die grenzen
// verzinnen we niet: ze komen per instrument uit POST /api/v2/trading/info/eligibility.
//
// Dit bestand is bewust puur (geen netwerk, geen AsyncStorage): het ophalen zit in etoro.ts en het
// cachen in state/useStopLossLimiet.ts, zodat de rekenregels los te draaien zijn met de tests in etoroLimieten.test.ts
// onderaan.
import { fmtPrijs } from './format';

// Deze adviezen verschijnen alleen op de orderschermen (koop, verkoop-niveaus, trade toevoegen) en
// die rekenen in dollars, omdat eToro dat doet. Dus hier expliciet dollars, ook als de gebruiker
// de app op euro's heeft staan: het getal moet één op één matchen met wat hij intikt.
const DOLLARS = { valuta: 'USD' } as const;

// Alle velden optioneel: eToro mag er morgen een weglaten zonder dat wij crashen.
export interface EtoroLeverageConfig {
  settlementType?: string;
  direction?: string;
  leverageValues?: number[];
  allowEditStopLoss?: boolean;
  minStopLossPercentage?: number;
  maxStopLossPercentage?: number;
  defaultStopLossPercentage?: number;
}

export interface EtoroEligibility {
  instrumentId?: number;
  symbol?: string;
  leverageConfigs?: EtoroLeverageConfig[];
}

export interface StopLossLimiet {
  symbool: string;
  // false = eToro zet de stop zelf en laat 'm niet aanpassen.
  bewerkbaar: boolean;
  // Percentage van je inleg, of null als eToro geen grens meegaf.
  minPct: number | null;
  maxPct: number | null;
}

const isKoop = (richting?: string) => !richting || /buy|long/i.test(richting);

// Alleen echte, positieve getallen tellen als grens. Een 0 of een null uit de API betekent
// "geen grens", niet "stop op 0% van de entry".
export const grens = (waarde: unknown): number | null =>
  typeof waarde === 'number' && isFinite(waarde) && waarde > 0 ? waarde : null;

// eToro geeft per instrument meerdere leverageConfigs terug (per hefboom en per richting). Kader
// koopt alleen en rekent altijd zonder hefboom, dus we zoeken de koop-config met hefboom x1. Dat is belangrijk voor de vergelijking verderop: bij x1 is het verliespercentage van je
// inleg gelijk aan de koersdaling, bij x5 zou een stop van 2% onder de entry 10% van je inleg zijn.
export function kiesLimiet(item: EtoroEligibility): StopLossLimiet | null {
  const symbool = (item.symbol ?? '').toUpperCase();
  // Mutation note (no difference found): de lege lijst als terugval vervangen door een lijst met een tekst. Een lege of onbruikbare lijst vindt hieronder geen koop-config en geeft dus ook null. Tried: E8 en kiesLimiet zonder leverageConfigs.
  const configs = item.leverageConfigs ?? [];
  // Mutation note (no difference found): `configs.length === 0` vervangen door false. Een lege of onbruikbare lijst vindt hieronder geen koop-config en geeft dus ook null. Tried: E8 en kiesLimiet zonder leverageConfigs.
  if (!symbool || configs.length === 0) return null;

  // Geen terugval op de verkoop-config: die heeft andere grenzen, en een verkeerde grens is erger
  // dan geen grens.
  const config = configs.find(c => isKoop(c.direction) && c.leverageValues?.includes(1));
  if (!config) return null;

  return {
    symbool,
    // Ontbreekt het veld, dan gaan we ervan uit dat je 'm mag zetten: liever geen waarschuwing dan
    // een onterechte.
    bewerkbaar: config.allowEditStopLoss !== false,
    minPct: grens(config.minStopLossPercentage),
    maxPct: grens(config.maxStopLossPercentage),
  };
}

const pct = (waarde: number) => `${waarde.toFixed(1).replace('.', ',')}%`;

export type StopAdvies =
  | { soort: 'ok' }
  | { soort: 'vast'; uitleg: string }
  | { soort: 'aangepast'; stop: number; uitleg: string }
  | { soort: 'waarschuwing'; uitleg: string };

// Kader rekent zijn eigen stop uit, eToro accepteert niet elke afstand. Waar het kan schuiven we de
// stop naar de dichtstbijzijnde waarde die eToro wel neemt, zodat het formulier geen niveau toont
// dat het tegelijk afkeurt. Zonder limiet (geen koppeling of een API-fout) zeggen we niets over
// eToro's grens: een verzonnen grens is erger dan geen grens. Uitzondering is invoer die zelf niet
// deugt (een entry of stop die geen getal boven nul is): die krijgt ook zonder limiet een
// waarschuwing.
//
// `referentie` is de huidige koers, alleen voor het wijzigen van de stop van een LOPENDE positie. Bij
// het openen meet eToro de afstand tegen de aankoopprijs, bij het wijzigen vermoedelijk tegen de
// koers. Meting in demo op 1 okt 2026 (BTC, open 84390.07, minimum 10%): een stop van 80170.57 via
// PATCH werd stil verschoven naar 75992.53, precies 10% onder de koers van dat moment (84436.14)
// en 9,95% onder de aankoopprijs. Sterke aanwijzing, geen hard bewijs, want de koers lag dicht bij
// de aankoopprijs. Zie docs/etoro-direct-handelen-plan.md §12.
export function bepaalStop(
  entry: number,
  stop: number,
  limiet: StopLossLimiet | null,
  referentie?: number,
): StopAdvies {
  // Een entry of stop die geen getal boven nul is, is nooit 'ok': dan ging er een stop van NaN of
  // nul naar eToro (de kooporder en het stop-venster sturen bij 'ok' de stop zoals hij is). Een
  // waarschuwing blokkeert het versturen en noemt geen verzonnen niveau. Dit geldt ook zonder
  // limiet, want het gaat om de invoer zelf, niet om eToro's grens.
  if (!isFinite(entry) || !isFinite(stop) || entry <= 0 || stop <= 0) {
    return {
      soort: 'waarschuwing',
      uitleg: 'De aankoopprijs of de stop is geen geldig getal boven nul. Kijk beide na voor je verder gaat.',
    };
  }
  if (!limiet) return { soort: 'ok' };

  if (!limiet.bewerkbaar) {
    return {
      soort: 'vast',
      uitleg: `eToro laat de stop-loss voor ${limiet.symbool} niet zelf instellen. Je houdt de standaardstop van eToro. Het niveau hierboven is dat van Kader, je ziet het terug bij je trade in het portfolio.`,
    };
  }

  // De stop hoort onder de basis (de koers als die als referentie meekomt, anders de aankoopprijs).
  // Staat hij aan de verkeerde kant, dan verzinnen we geen niveau: geen van eToro's grenzen is dan
  // een zinnig antwoord (het minimum is ruis-krap, het maximum is het maximale verlies). Zeggen wat
  // er mis is en de gebruiker zijn prijs laten nakijken.
  // Alleen met een bruikbare koers meten we vanaf die koers; anders blijft alles op de entry.
  // Mutation note (no difference found): `referentie !== undefined` vervangen door true. isFinite(undefined) is onwaar, dus zonder koers blijft metKoers onwaar. Tried: E9 zonder en met referentie.
  const metKoers = referentie !== undefined && isFinite(referentie) && referentie > 0;
  const basis = metKoers ? referentie : entry;
  const kant = 'onder';
  if (stop >= basis) {
    return {
      soort: 'waarschuwing',
      uitleg: metKoers
        ? `Je stop ligt op of boven de huidige koers. Een stop hoort eronder te liggen, anders sluit eToro je positie meteen.`
        : `Je stop ligt op of boven de aankoopprijs. Kijk je aankoopprijs na, een stop hoort daaronder te liggen.`,
    };
  }

  const naar = (grensPct: number, reden: string): StopAdvies => {
    const nieuw = basis * (1 - grensPct / 100);
    return { soort: 'aangepast', stop: nieuw, uitleg: `Stop aangepast naar ${fmtPrijs(nieuw, DOLLARS)}. ${reden}` };
  };

  const afstand = ((basis - stop) / basis) * 100;
  const prijsNaam = metKoers ? 'de huidige koers' : 'je aankoopprijs';

  // Mutation note (no difference found): `limiet.minPct !== null` vervangen door true. afstand < null is afstand < 0, en hier is afstand al positief omdat de stop onder de basis ligt. Tried: E10 met en zonder minimum.
  if (limiet.minPct !== null && afstand < limiet.minPct) {
    return naar(limiet.minPct, `eToro accepteert voor ${limiet.symbool} minimaal ${pct(limiet.minPct)} ${kant} ${prijsNaam}, jouw stop lag ${pct(afstand)} er${kant}.`);
  }

  if (limiet.maxPct !== null && afstand > limiet.maxPct) {
    return naar(limiet.maxPct, `eToro accepteert voor ${limiet.symbool} maximaal ${pct(limiet.maxPct)} ${kant} ${prijsNaam}, jouw stop lag ${pct(afstand)} er${kant}.`);
  }

  return { soort: 'ok' };
}

// Voor een formulier waarvan de gebruiker de entry zelf typt (GetradeFormulier): een leeg of half
// getypt veld (leeg, "0", "0,") is nog geen fout, dus dan zwijgen we. Dat formulier stuurt niets naar
// eToro en toetst de prijs bij het opslaan zelf. Alleen een bruikbare entry gaat door bepaalStop.
export function bepaalStopBijEntryveld(
  entry: number,
  stop: number,
  limiet: StopLossLimiet | null,
): StopAdvies {
  if (!isFinite(entry) || entry <= 0) return { soort: 'ok' };
  return bepaalStop(entry, stop, limiet);
}

// De stop van Kader is een structuurniveau (net onder de swing low), de grenzen van eToro zijn een
// percentage van je entry. Die twee botsen vaker wel dan niet: voor BTC x1 eist eToro minimaal 10%
// en Kaders ATR-stop ligt daar meestal ruim binnen. Tot nu toe corrigeerde alleen de kooporder-sheet
// dat, dus de rest van de app toonde een stop die je bij eToro nooit kon zetten, met een R/R die
// daarop gebaseerd was.
//
// Deze functie is het gedeelde antwoord: geef 'm Kaders eigen niveaus en de grens van eToro, en je
// krijgt terug wat er werkelijk te zetten valt, met de R/R die daarbij hoort. Zonder limiet (geen
// koppeling, of een API-fout) komt Kaders eigen stop er onveranderd uit.
export interface EtoroNiveaus {
  // De stop zoals hij bij eToro te zetten is. Gelijk aan de eigen stop als er niets te corrigeren viel.
  stop: number;
  // Risico tegenover beloning bij DIE stop. Verschilt van trade.rr zodra de stop verschoven is.
  rr: number;
  // Is de stop verschoven ten opzichte van wat Kader zelf berekende?
  aangepast: boolean;
  // eToro laat de stop voor deze coin helemaal niet instellen; het niveau blijft dat van Kader.
  vast: boolean;
  // Eén regel uitleg, of leeg als er niets te melden valt.
  uitleg: string;
}

export function etoroNiveaus(
  entry: number,
  eigenStop: number,
  doel: number,
  limiet: StopLossLimiet | null,
): EtoroNiveaus {
  const risico = Math.abs(entry - eigenStop);
  const beloning = Math.abs(doel - entry);
  const eigen: EtoroNiveaus = {
    stop: eigenStop,
    rr: risico > 0 ? beloning / risico : 0,
    aangepast: false,
    vast: false,
    uitleg: '',
  };

  const advies = bepaalStop(entry, eigenStop, limiet);

  // 'waarschuwing' betekent dat de stop aan de verkeerde kant van de entry ligt, of dat entry of stop
  // geen getal boven nul is. Dat komt uit de engine niet voor, en als het toch gebeurt is Kaders
  // eigen niveau tonen eerlijker dan een verzonnen correctie.
  if (advies.soort === 'ok' || advies.soort === 'waarschuwing') return eigen;

  if (advies.soort === 'vast') {
    return { ...eigen, vast: true, uitleg: advies.uitleg };
  }

  const nieuwRisico = Math.abs(entry - advies.stop);
  return {
    stop: advies.stop,
    // Mutation note (no difference found): `nieuwRisico > 0` vervangen door true of >= 0. De aangepaste stop ligt altijd op een positief percentage onder de basis, dus nieuwRisico is nooit nul. Tried: E11.
    rr: nieuwRisico > 0 ? beloning / nieuwRisico : 0,
    aangepast: true,
    vast: false,
    // Geen uitleg: voor de gebruiker is dit gewoon de stop. Dat Kaders eigen niveau krapper lag,
    // doet er bij het handelen niet toe; alleen de R/R beweegt mee.
    uitleg: '',
  };
}
