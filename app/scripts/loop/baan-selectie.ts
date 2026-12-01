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
import type { Blik, Haken, Waarde } from './loop';

export type { Hypothese } from './loop';

// --- H1. BTC-kern plus mandje (contract paragraaf 7) --------------------------------------------
//
// Regel-alinea, zin voor zin, en waar hij staat:
//   "een BTC-deel van 60% van het vermogen is belegd in BTC zolang het BTC-slot van gisteren boven
//   de EMA200 van BTC ligt (kopen op de open als dat begint en nog niet belegd, alles verkopen op de
//   open als het eindigt)": de kernhaak in h1Regel, `deel` uit de instelling BTC-deel en `aan` op
//   bl.btcBoven200() (het slot van de signaaldag, dus van gisteren, boven de EMA200 uit de Markt). De
//   simulator koopt op de open als `aan` waar is en er geen kernpositie is, met
//   min(deel x vermogen van gisteren, kas), en verkoopt de hele kernpositie op de open als `aan`
//   onwaar is (handleiding, lezing 18; contract lezing 6 en 12).
//   "Het mandje (regel C) draait op de resterende 40%: elke plek is 40%/5 = 8% van het vermogen bij
//   instap": de bedraghaak in h1Regel, (1 - deel) / 5 maal het vermogen van gisteren (het laatste
//   slotvermogen uit de Blik, zoals de kampioen zijn 1/5 rekent). Selectie, instap, poort, uitstap
//   en de 5 plekken blijven die van de kampioen.
//   "De rest is cash ...": niets te doen, wat niet gekocht wordt blijft in de kas.
//   "Geen herbalanceren: de bedragen worden bij instap bepaald": de bedraghaak wordt alleen bij een
//   nieuwe instap aangeroepen en de kern alleen bij het kopen; er is geen haak die een open positie
//   bijstelt.
//   "Het mandje mag zelf ook BTC kopen, naast de kern": niets uitgesloten; de simulator houdt kern en
//   mandje als aparte posities bij (herkomst kern of mandje).
//   "Elk bedrag blijft begrensd door de kas, zoals in het harnas (ook de herinstap van de kern)": de
//   simulator neemt voor de kern en voor elke mandjepositie het minimum met de kas.
// Volgorde op de open (contract lezing 6): eigen uitstappen, verkopen door een regel, de kern, dan het
// mandje. Dat doet de simulator; H1 heeft geen poort- en geen daghaak en verandert die volgorde niet.

// Het aantal plekken van het mandje (regel C): de 5 in "40%/5", een vast getal uit de regel-alinea.
const H1_PLEKKEN = 5;

function h1Regel(w: Readonly<Record<string, Waarde>>): Haken {
  const h1Deel = w['BTC-deel'] as number;
  const h1Plek = (1 - h1Deel) / H1_PLEKKEN;
  return {
    kern: { sym: 'BTC', deel: h1Deel, aan: (bl: Blik) => bl.btcBoven200() },
    bedrag: (bl: Blik) => {
      const h1Vermogen = bl.vermogen();
      return h1Plek * h1Vermogen[h1Vermogen.length - 1];
    },
  };
}

export const HYPOTHESES: readonly Hypothese[] = [
  {
    id: 'H1',
    baan: 'selectie',
    zin: 'Een vaste BTC-kern van 60% van het vermogen zolang het BTC-slot van gisteren boven de EMA200 van BTC ligt, met het mandje (regel C) op de resterende 40%, 8% per plek.',
    instellingen: [{ naam: 'BTC-deel', soort: 'procent', midden: 0.6, buren: [0.42, 0.84] }],
    regel: h1Regel,
    K: 41,
  },
];
