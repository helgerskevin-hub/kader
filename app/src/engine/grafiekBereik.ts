// Welke periode de prijsgrafiek toont, en welke keuzes daarvoor überhaupt zin hebben.
//
// Apart van de grafiek zelf omdat het rekenwerk is dat fout kan gaan op de randen: een bron die
// minder historie teruggeeft dan de knop belooft, candles zonder tijdstempel, of een filter dat zo
// weinig punten overhoudt dat er geen lijn meer te tekenen valt. PrijsGrafiek.tsx trekt
// react-native binnen en draait daardoor niet in Node; dit bestand wel, met de tests in grafiekBereik.test.ts.
//
// Achtergrond: de grafiek toonde altijd de laatste 90 candles, zonder keuze. Bij Binance is dat
// ongeveer drie maanden, en dat blijft hier de standaard, zodat het scherm er hetzelfde uitziet
// als je niets aanraakt.
import { Candle } from './types';

// 24U en 7D tonen intraday-candles (kwartier- en uurcandles) die de grafiek apart ophaalt; de
// dagcandles van de analyse hebben op een dag maar een of twee punten.
export type IntradayId = '24U' | '7D';
export type BereikId = IntradayId | '1M' | '3M' | '6M' | 'alles';

export interface Bereik {
  id: BereikId;
  label: string;
  // null = alles wat de bron teruggaf.
  dagen: number | null;
}

export const INTRADAY_BEREIKEN: readonly Bereik[] = [
  { id: '24U', label: '24U', dagen: 1 },
  { id: '7D', label: '7D', dagen: 7 },
];

export function isIntraday(id: BereikId): id is IntradayId {
  return id === '24U' || id === '7D';
}

export const BEREIKEN: readonly Bereik[] = [
  { id: '1M', label: '1M', dagen: 30 },
  { id: '3M', label: '3M', dagen: 90 },
  { id: '6M', label: '6M', dagen: 180 },
  { id: 'alles', label: 'Alles', dagen: null },
];

export const STANDAARD_BEREIK: BereikId = '3M';

// De grafiek heeft minstens twee punten nodig, anders is er geen lijn.
const MIN_PUNTEN = 2;
const DAG_MS = 86_400_000;

// Hoeveel dagen historie zit er in deze candles? 0 als de bron geen tijdstempels meegeeft.
export function spanInDagen(candles: Candle[]): number {
  if (candles.length < MIN_PUNTEN) return 0;
  const eerste = candles[0]?.tijd;
  const laatste = candles[candles.length - 1]?.tijd;
  if (!eerste || !laatste || laatste <= eerste) return 0;
  return (laatste - eerste) / DAG_MS;
}

// Alleen knoppen tonen die daadwerkelijk iets wegsnijden. Een "6M" naast een "Alles" die exact
// hetzelfde laten zien is geen keuze maar een knop die niets doet, en dat is precies het soort
// ding waarvan je gaat denken dat de app kapot is.
//
// De marge van één dag vangt op dat de laatste candle van vandaag is: 200 dagelijkse candles
// spannen 199 dagen, en dan hoort 180 er nog gewoon bij te staan.
//
// Met `metIntraday` staan 24U en 7D vooraan. Die halen hun eigen data op, dus ze staan er ook als de
// dagcandles zelf niets te kiezen geven; dan blijft van de dagknoppen alleen Alles over.
export function beschikbareBereiken(candles: Candle[], metIntraday = false): Bereik[] {
  const span = spanInDagen(candles);
  const bruikbaar = span <= 0 ? [] : BEREIKEN.filter(b => b.dagen === null || b.dagen < span - 1);
  if (metIntraday) {
    const dag = bruikbaar.length < 2 ? BEREIKEN.filter(b => b.dagen === null) : bruikbaar;
    return [...INTRADAY_BEREIKEN, ...dag];
  }
  // Blijft alleen "Alles" over, dan valt er niets te kiezen en hoort de rij helemaal weg.
  return bruikbaar.length < 2 ? [] : bruikbaar;
}

// Welk bereik er echt getoond wordt. Staat de keuze op iets wat deze coin niet kan leveren (een
// andere coin met minder historie, of een bron die terugvalt op CoinGecko), dan zakt hij terug naar
// 'alles' in plaats van een lege grafiek te tonen.
export function geldigBereik(candles: Candle[], gekozen: BereikId, metIntraday = false): BereikId {
  if (isIntraday(gekozen)) return metIntraday ? gekozen : 'alles';
  const beschikbaar = beschikbareBereiken(candles);
  if (beschikbaar.length === 0) return 'alles';
  return beschikbaar.some(b => b.id === gekozen) ? gekozen : 'alles';
}

// De candles die bij dit bereik horen. Filtert op tijd en niet op aantal, want de CoinGecko-fallback
// levert vier-uurs candles: "de laatste 90" is daar drie weken en niet drie maanden.
export function reeksVoorBereik(candles: Candle[], gekozen: BereikId): Candle[] {
  if (candles.length < MIN_PUNTEN) return candles;

  // Een intraday-keuze hoort bij een andere reeks; op dagcandles is dat gewoon alles.
  const id = isIntraday(gekozen) ? 'alles' : geldigBereik(candles, gekozen);
  const bereik = BEREIKEN.find(b => b.id === id);
  if (!bereik || bereik.dagen === null) return candles;

  const laatste = candles[candles.length - 1]?.tijd;
  if (!laatste) return candles;

  const vanaf = laatste - bereik.dagen * DAG_MS;
  const gefilterd = candles.filter(c => typeof c.tijd === 'number' && c.tijd >= vanaf);
  // Te weinig over om een lijn van te maken: dan liever de hele reeks dan een kapotte grafiek.
  return gefilterd.length >= MIN_PUNTEN ? gefilterd : candles;
}
