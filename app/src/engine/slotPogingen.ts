// De wachttrap na foute pincodes, puur: geen React, geen opslag, geen native klok. De aanroeper
// (state/slotOpslag.ts en de provider) leest de klok en schrijft de stand weg; hier zit alleen de
// rekenregel. Alle types en de trap zelf staan in het contract (state/vergrendelTypes.ts).
//
// Klokregels (zie ook Blokkade in het contract):
// - Zelfde bootTeller (niet -1) en bron 'monotoon': de monotone klok beslist, onverzetbaar.
// - Anders (reboot, onbekende teller, geen monotone klok): de wandklok via het anker, maar nooit
//   meer dan de monotone tijd. Bij een zekere reboot (beide tellers bekend en verschillend) telt
//   alleen de tijd sinds het opstarten (klok.monotoon). Bij een onbekende teller telt het
//   monotone verschil sinds het anker, of klok.monotoon als dat negatief is (dan is er herstart).
//   De tijd dat het toestel uit stond en de wandklok zijn niet te vertrouwen: een vooruitgezette
//   wandklok levert nooit winst op zolang de monotone klok doorloopt.
// - Met een monotone klok telt het monotone verschil altijd, ook als de wandklok is teruggezet.
//   Zonder monotone klok en met een teruggezette wandklok wordt er niets afgetrokken (herankeren).
// - Fail-closed: is een klokwaarde niet eindig, dan geldt de volle duur. Is de opgeslagen blokkade
//   kapot of weg terwijl er 5 of meer fouten zijn, dan komt er bij een eindige klok een verse
//   blokkade van de bijbehorende trede vanaf nu (hooguit één wachttijd extra, nooit permanent).
//
// Let op, bewust conservatief: na een ONOPGEMERKTE reboot met dezelfde teller (de teller werd niet
// opgehoogd of de blokkade is vlak na een boot gelegd) kan totMonotoon - nu.monotoon groter zijn dan
// de echte rest. De wachttijd kan dan langer duren dan nodig, maar nooit korter; de uitkomst wordt
// geclampt op [0, duurMs], dus ook niet langer dan één volle trede.
import {
  Blokkade,
  FOUTEN_VOOR_BLOKKADE,
  KlokStand,
  LEGE_POGINGEN,
  PogingenStand,
  WACHTTRAP_MS,
} from '../state/vergrendelTypes';

// Duur van de trede die bij dit aantal fouten hoort (5e fout 30 s, 6e 1 min, 7e 5 min, 8e+ 15 min).
function duurVoorFouten(fouten: number): number {
  const trede = Math.min(fouten - FOUTEN_VOOR_BLOKKADE, WACHTTRAP_MS.length - 1);
  return WACHTTRAP_MS[trede];
}

function eindig(...getallen: number[]): boolean {
  return getallen.every((n) => typeof n === 'number' && Number.isFinite(n));
}

function monotoonVergelijkbaar(b: Blokkade, klok: KlokStand): boolean {
  return klok.bron === 'monotoon' && klok.bootTeller !== -1 && b.bootTeller === klok.bootTeller;
}

// Duur voor een kapotte of ontbrekende blokkade: die van de blokkade zelf als die klopt (nooit langer
// dan de langste trede), anders de trede die bij het aantal fouten hoort, anders de langste trede.
function terugvalDuur(b: Blokkade | null, fouten: number): number {
  if (b && eindig(b.duurMs) && b.duurMs > 0) return Math.min(b.duurMs, WACHTTRAP_MS[WACHTTRAP_MS.length - 1]);
  if (eindig(fouten) && fouten >= FOUTEN_VOOR_BLOKKADE) return duurVoorFouten(fouten);
  return WACHTTRAP_MS[WACHTTRAP_MS.length - 1];
}

// Er hoort een blokkade te zijn (vanaf de 5e fout), ook als hij ontbreekt of kapot is.
function blokkadeVerwacht(stand: PogingenStand): boolean {
  return stand.blokkade != null || (eindig(stand.fouten) && stand.fouten >= FOUTEN_VOOR_BLOKKADE);
}

// Resterende tijd en de vraag of het anker vernieuwd moet worden. Altijd geclampt op [0, duur].
// Een kapotte of ontbrekende blokkade (null, NaN) bij een eindige klok geeft de volle duur met
// herankeren: er komt een verse blokkade vanaf nu, dus hooguit één wachttijd extra en nooit een
// permanente. Bij een niet-eindige klok geldt de volle duur zonder herankeren (niets te schrijven).
function reken(
  b: Blokkade | null,
  klok: KlokStand,
  fouten: number,
): { rest: number; herankeren: boolean; duur: number } {
  const duur = terugvalDuur(b, fouten);
  const clamp = (ms: number) => Math.max(0, Math.min(duur, ms));
  if (!eindig(klok.monotoon, klok.wand, klok.bootTeller)) return { rest: duur, herankeren: false, duur };
  if (!b || !eindig(b.totMonotoon, b.bootTeller, b.wandAnker, b.resterendBijAnker)) {
    return { rest: duur, herankeren: true, duur };
  }
  if (monotoonVergelijkbaar(b, klok)) {
    return { rest: clamp(b.totMonotoon - klok.monotoon), herankeren: false, duur };
  }
  const wandVerschil = klok.wand - b.wandAnker;
  const zelfdeTeller = b.bootTeller === klok.bootTeller;
  // Herankeren als de teller verschilt of de wandklok terugsprong: bij -1 en -1 blijft het anker
  // gelden en hoeft er niet elke tick iets naar de kluis.
  const herankeren = !zelfdeTeller || wandVerschil < 0;
  let verstreken: number;
  if (klok.bron === 'monotoon') {
    // Het monotone verschil sinds het anker telt altijd, ook bij een teruggezette wandklok; een
    // vooruitgezette wandklok levert nooit meer op dan dat (min). Bij een zekere herstart (beide
    // tellers bekend en verschillend) of een negatief verschil telt alleen de tijd sinds opstarten.
    const zekerHerstart = b.bootTeller !== -1 && klok.bootTeller !== -1 && !zelfdeTeller;
    const monoVerschil = klok.monotoon - (b.totMonotoon - b.resterendBijAnker);
    const monoVerstreken = !zekerHerstart && monoVerschil >= 0 ? monoVerschil : Math.max(0, klok.monotoon);
    verstreken = wandVerschil < 0 ? monoVerstreken : Math.min(wandVerschil, monoVerstreken);
  } else {
    // Geen monotone klok: alleen de wandklok. Teruggezet telt niets (herankeren, rest ongewijzigd).
    verstreken = Math.max(0, wandVerschil);
  }
  return { rest: clamp(b.resterendBijAnker - verstreken), herankeren, duur };
}

// Resterende wachttijd in ms (0 als er geen loopt of hij voorbij is).
export function resterendeBlokkade(stand: PogingenStand, klok: KlokStand): number {
  if (!blokkadeVerwacht(stand)) return 0;
  return reken(stand.blokkade, klok, stand.fouten).rest;
}

// Geeft de stand terug met een blokkade die weer op de actuele klok leunt, als dat nodig is (na
// een reboot, bij een gewijzigde teller, een teruggezette wandklok of een kapotte blokkade). Is er
// niets te vernieuwen, dan komt precies dezelfde stand (===) terug: schrijf dan niets weg. Een
// verlopen blokkade blijft ongemoeid (de fouten tellen toch door).
export function herankerStand(stand: PogingenStand, klok: KlokStand): PogingenStand {
  if (!blokkadeVerwacht(stand)) return stand;
  const { rest, herankeren, duur } = reken(stand.blokkade, klok, stand.fouten);
  if (!herankeren || rest <= 0) return stand;
  return {
    ...stand,
    blokkade: {
      totMonotoon: klok.monotoon + rest,
      bootTeller: klok.bootTeller,
      wandAnker: klok.wand,
      resterendBijAnker: rest,
      duurMs: duur,
    },
  };
}

// Een foute pincode erbij. Vanaf de 5e fout volgt een nieuwe wachttijd, ook als de vorige net
// afliep (één poging per wachttijd). De aanroeper schrijft dit weg VOOR hij verifieert.
export function registreerFout(stand: PogingenStand, klok: KlokStand): PogingenStand {
  // Een niet-eindig of negatief aantal fouten telt als "net onder de grens": de volgende fout blokkeert.
  const basis = eindig(stand.fouten) && stand.fouten >= 0 ? stand.fouten : FOUTEN_VOOR_BLOKKADE - 1;
  const fouten = basis + 1;
  if (fouten < FOUTEN_VOOR_BLOKKADE) return { ...stand, fouten };
  const duurMs = duurVoorFouten(fouten);
  return {
    ...stand,
    fouten,
    blokkade: {
      totMonotoon: klok.monotoon + duurMs,
      bootTeller: klok.bootTeller,
      wandAnker: klok.wand,
      resterendBijAnker: duurMs,
      duurMs,
    },
  };
}

// Een goede pincode zet alles terug. Altijd een nieuw object, nooit de gedeelde constante zelf.
export function registreerSucces(): PogingenStand {
  return { ...LEGE_POGINGEN };
}

// Pogingen tot de eerstvolgende wachttijd, voor "Nog 2 pogingen." / "Nog 1 poging.". Bedoeld om
// na registreerFout aan te roepen: 3 fouten geeft 2, 4 fouten geeft 1, vanaf 5 fouten 0 (die
// laatste fout startte de wachttijd; na afloop is er weer precies één poging).
export function pogingenTotBlokkade(stand: PogingenStand): number {
  if (!eindig(stand.fouten)) return 0;
  return Math.max(0, FOUTEN_VOOR_BLOKKADE - stand.fouten);
}
