// Baan "uitstap" van de verbeterloop (docs/algoritme-loop-plan.md, paragraaf 8): H3 en hun
// verwante varianten, over de uitstap.
//
// Hoe een hypothese erin komt (contract paragraaf 6 en 7):
//   1. De hypothese staat in paragraaf 7 van het contract (H1 tot en met H8; na H8 komt er niets meer,
//      paragraaf 7 onder "Verder"), of is een verwante variant in de variantronde (paragraaf 6 en 9).
//      Hier komt alleen de regel uit die tekst, niets anders.
//   2. Voeg één object van het type Hypothese (loop.ts) toe aan HYPOTHESES hieronder:
//        - `id` en `baan` (deze baan), `zin` (de hypothese in één zin);
//        - `instellingen`: precies de getallen onder "Instellingen en buren", met de namen, soort,
//          midden en buren van PARAGRAAF7 in beoordeel.ts (een percentage als fractie, 0,35 = 35%).
//          Een rijtje dat samen verschuift is één instelling met een rijtje als waarde;
//        - `regel`: een functie van de waarden (op naam) naar de haken van de simulator (Haken in
//          loop.ts). Alles wat niet genoemd is blijft zoals bij de kampioen. Een haak leest alleen
//          via de Blik (data t/m het slot van gisteren);
//        - `K`: het getal dat de integrator uitgeeft;
//        - `controle` alleen voor een controlehypothese (H6);
//        - `variant` alleen voor een verwante variant (id op 'v'), met de ene wijziging, de faaleis
//          en de drie aftekeningen van de integrator;
//        - geen `keuzeset`: walk-forward is niet gebouwd en zo'n hypothese wordt geweigerd.
//      HYPOTHESES is een letterlijke lijst; op het hoogste niveau staat buiten een functielichaam geen
//      aanroep en geen new (de afscherming in loop.ts).
//   3. Commit dit bestand vóór de run, samen met de logboekregel en het K-getal. Een codefix na een
//      technisch mislukte run is een nieuwe commit vóór de run en raakt alleen dit bestand.
//   4. Een baan raakt de bestanden van een andere baan niet aan. Wat een regel uit een andere baan
//      nodig heeft (H1 en H5 raken de selectie, H2 en H8 de poort) wordt hier opnieuw opgebouwd uit
//      de haken van loop.ts, niet geïmporteerd uit een ander baanbestand.
//
// Nooit een hypothese "even proberen" op echte data: elke run telt in K en hoort in het logboek.

import type { Hypothese } from './loop';
import type { Haken, Waarde } from './loop';

export type { Hypothese } from './loop';

// --- H3. Uitstap op drie termijnen (contract paragraaf 7) ---------------------------------------
//
// De regel-alinea, zin voor zin, en waar het harnas hem uitvoert. De regel zet alleen de haak
// `delen` van de simulator (simuleer() in loop.ts); al het andere blijft de kampioen (I1, U4, 5
// plekken, rustigste eerst, 1,5% per kant, de reparatie aan), zoals uitdagerVan() hem draait.
//
//   "bij instap wordt de positie in drie gelijke delen gesplitst": `delen` heeft drie elementen;
//     simuleer() bepaalt het bedrag van de positie zoals bij de kampioen (vermogen van gisteren / 5,
//     begrensd door de kas) en geeft elk deel bedrag / 3 (koop() in simuleer()).
//   "Elk deel heeft de beginstop 3x ATR van de kampioen": elk deel is een eigen handel() met de
//     uitstap U4 van de kampioen op dezelfde signaalbar, dus dezelfde beginstop instap - 3 x ATR.
//   "en een eigen meelopende stop (alleen omhoog): het laagste punt van de laatste 20, 50 en 100
//     dagen (inclusief de dag zelf, zoals low20 in het harnas)": per deel een kopie van de coin met
//     low20 vervangen door lowN(n) (deelCoin() in simuleer()); handel() zet na elk slot
//     stop = max(stop, lowN), dus de stop gaat alleen omhoog en zakt nooit onder de beginstop.
//   "De delen gaan los uit": elk deel heeft zijn eigen handel() en wordt apart gesloten (sluit()).
//   "de kosten van 1,5% gelden per deel over zijn eigen bedrag": stuks = deelbedrag / (instap x
//     1,015) bij instap en kas += stuks x uitprijs x 0,985 bij uitstap, per deel.
//   "De plek is pas vrij als alle drie de delen uit zijn": een positie telt als plek tot nogOpen 0
//     is (sluit() in simuleer()).
//   "Hoogstens 365 dagen": maxDagen 365 van U4, per deel.
//
// GEKOZEN LEZING (zie het rapport, "Lezingen die een besluit vragen"): "20, 50 en 100 dagen" en
// "365 dagen" tellen in candles van het stuk, zoals low20 en maxDagen van de kampioen; niet in
// kalenderdagen. Binnen een stuk zit hoogstens een gat van 3 dagen (stukken() knipt bij meer).
//
// Instelling: `dagen`, het rijtje 20/50/100, samen verschoven (buren 14/35/70 en 28/70/140),
// precies zoals PARAGRAAF7 in beoordeel.ts. De regel leest de dagen uit het waardenobject.

// De drie termijnen uit het waardenobject, als nieuw rijtje (het waardenobject is bevroren). Is
// `dagen` geen rijtje, dan geeft dit een leeg rijtje en weigert simuleer() de haak `delen` zelf
// ("delen moeten hele getallen >= 1 zijn"); dit bestand gooit niets.
function h3Termijnen(w: Readonly<Record<string, Waarde>>): number[] {
  const dagen = w.dagen;
  return typeof dagen === 'number' ? [] : [...dagen];
}

// De haken van H3 bij de gegeven waarden: alleen de deelposities. Geen toestand: elke aanroep maakt
// een nieuw object, en de haak `delen` heeft geen fabriek of geheugen.
function h3Regel(w: Readonly<Record<string, Waarde>>): Haken {
  return { delen: h3Termijnen(w) };
}

export const HYPOTHESES: readonly Hypothese[] = [
  {
    id: 'H3',
    baan: 'uitstap',
    zin: 'Een positie in drie gelijke delen, elk met een eigen meelopende stop op het laagste punt van 20, 50 en 100 dagen, verslaat de kampioen met één stop op het laagste van 20 dagen.',
    instellingen: [
      { naam: 'dagen', soort: 'aantal', midden: [20, 50, 100], buren: [[14, 35, 70], [28, 70, 140]] },
    ],
    regel: h3Regel,
    K: 43,
  },
];
