// De platforms waar een positie kan staan en waar een coin te koop is.
//
// Vandaag zijn dat er twee (eToro en handmatig ingevoerd), maar fase 4b van de to-do voegt er
// platforms aan toe en dan moet je kunnen kiezen waar een order heen gaat. Alles hier telt daarom
// op een id met een register erachter, en niet op "eToro of anders". Een nieuw platform is een
// regel in PLATFORMS plus een regel in handelbaarOp().
//
// Puur, geen React en geen thema: de kleur staat hier als INDEX in colors.verdeling, want welke
// hexwaarde daarbij hoort verschilt per thema en dat is een keuze van de themalaag.

import { PortfolioTrade, bronVan } from '../state/portfolioTypes';
import { ETORO_TRADABLE } from './opportunities';

export type PlatformId = 'etoro' | 'etoro-demo' | 'handmatig';

export interface PlatformInfo {
  id: PlatformId;
  naam: string;
  // Eén hoofdletter voor in de chip. Alleen zichtbaar als er geen echt logo van dit platform in de
  // app zit; welke dat zijn staat in LOGOS in PlatformChip.tsx, want een PNG hoort niet in dit
  // bestand. Nooit een nagetekend merk: alleen het echte bestand of een letter.
  monogram: string;
  // Index in colors.verdeling, of -1 voor het neutrale grijs.
  //
  // Bewust niet index 0 of 1: die zijn in een van beide thema's gelijk aan colors.primair of
  // colors.cta, en een merkje in exact de CTA-kleur leest als een knop.
  kleurIndex: number;
  // Speelgeld. Krijgt een DEMO-pil naast de naam, zodat een bedrag nooit voor echt geld doorgaat.
  demo?: boolean;
}

export const PLATFORMS: Record<PlatformId, PlatformInfo> = {
  etoro: { id: 'etoro', naam: 'eToro', monogram: 'E', kleurIndex: 2 },
  'etoro-demo': { id: 'etoro-demo', naam: 'eToro demo', monogram: 'E', kleurIndex: 2, demo: true },
  // Handmatig is geen platform met een merk, dus het krijgt ook geen merkkleur.
  handmatig: { id: 'handmatig', naam: 'Handmatig', monogram: 'H', kleurIndex: -1 },
};

export function platformInfo(id: PlatformId): PlatformInfo {
  return PLATFORMS[id] ?? PLATFORMS.handmatig;
}

export function platformNaam(id: PlatformId): string {
  return platformInfo(id).naam;
}

// Waar staat deze positie? Een eToro-positie zonder omgeving is per definitie echt: alles van vóór
// de demo-schakelaar kwam uit een echt account (zie etoroOmgeving in portfolioTypes.ts).
export function platformVanTrade(t: PortfolioTrade): PlatformId {
  if (bronVan(t) !== 'etoro') return 'handmatig';
  return (t.etoroOmgeving ?? 'real') === 'demo' ? 'etoro-demo' : 'etoro';
}

// Op welke platforms is deze coin te koop? Dit is kennis uit Kaders eigen lijsten en hangt dus
// niet af van een koppeling: ook zonder eToro-sleutel klopt het antwoord.
//
// Demo staat er bewust niet bij. "Verhandelbaar op eToro demo" is geen eigenschap van de coin maar
// van je account, en op een tradekaart zou dat beweren dat het een ander platform is.
export function handelbaarOp(symbool: string): PlatformId[] {
  const s = symbool.toUpperCase();
  return ETORO_TRADABLE.has(s) && !ALLEEN_BEKIJKEN.has(s) ? ['etoro'] : [];
}

// Coins die eToro wel toont maar waar je niet in kunt kopen ("deze activa is beperkt tot de modus
// alleen bekijken"). Een kooporder wordt dan een tijdje later door eToro geannuleerd.
//
// Gemeten op 30 sep 2026 met een echte sleutel over alle 57 coins van STANDAARD_UNIVERSUM
// (scripts/etoro-handelbaarheid.ts): precies drie vallen af. FLOW heeft in de zoekrespons
// isInternalInstrument true en buyHoldingPct 0, terwijl isBuyEnabled gewoon true is. ENJ en THETA
// hebben isBuyEnabled false en in de eligibility allowOpenPosition false. Alle andere 54 coins zijn
// op elk van die velden gelijk. kiesInstrumentTreffer in etoro.ts keurt dezelfde gevallen live af;
// deze lijst zorgt ervoor dat de knoppen en de aanbeveling ook zonder koppeling kloppen.
// ETORO_TRADABLE blijft ongemoeid: die bepaalt bij een import of een positie crypto is, en een
// bestaande positie moet herkend blijven.
export const ALLEEN_BEKIJKEN = new Set(['FLOW', 'ENJ', 'THETA']);

export function isAlleenBekijken(symbool: string): boolean {
  return ALLEEN_BEKIJKEN.has(symbool.toUpperCase());
}

// Voor de schermlezer: "eToro en Bitvavo", "eToro, Bitvavo en Coinbase". Een opsomming met een
// komma leest de schermlezer als een lijst zonder einde; het woord "en" maakt er een zin van.
export function noemPlatforms(ids: PlatformId[]): string {
  const namen = ids.map(platformNaam);
  if (namen.length === 0) return '';
  if (namen.length === 1) return namen[0];
  return `${namen.slice(0, -1).join(', ')} en ${namen[namen.length - 1]}`;
}
