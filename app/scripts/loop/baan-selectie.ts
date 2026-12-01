// Baan "selectie" van de verbeterloop (docs/algoritme-loop-plan.md, paragraaf 8): H1, H4, H5, H6 en H7 en hun
// verwante varianten, over de selectie en de verdeling.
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

export type { Hypothese } from './loop';

export const HYPOTHESES: readonly Hypothese[] = [];
