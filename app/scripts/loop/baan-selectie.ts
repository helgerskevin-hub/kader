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
import type { BarBlik, DagBesluit } from './loop';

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

// --- H4. Selectie per maand met band ------------------------------------------------------------
//
// Regel (contract paragraaf 7, H4): het mandje wordt alleen herzien op de eerste dag van de
// kalendermaand, op de open, met de rangorde van het slot van de dag ervoor (de laatste dag van de
// vorige maand). Dat is de enige dag waarop nieuwe posities worden genomen of een coin op grond van de
// rangorde verkocht wordt. Is de poort die dag dicht, dan verandert er niets. Anders: een coin in het
// mandje wordt pas vervangen als hij buiten de rustigste 40% valt van alle coins met data op die dag
// (rang > 40% van het aantal coins met een bar, naar boven afgerond); een coin zonder bar die dag blijft
// staan. Een vervangen coin wordt op die open verkocht; open plekken worden gevuld met de rustigste
// coins die nog niet in het mandje zitten, tot 5 plekken. De meelopende stop blijft elke dag werken en
// kan een plek tussen twee herzieningen leeg maken; die plek blijft leeg tot de volgende herzieningsdag.
//
// Alles wat de regel niet noemt blijft van de kampioen: instap I1 met de poort, uitstap U4 (beginstop
// 3x ATR, stop mee met het laagste punt van 20 dagen, hoogstens 365 dagen), 5 plekken, 1/5 van het
// vermogen van gisteren per instap, 1,5% kosten per kant. LEZING: ook de houdtijd van hoogstens 365
// dagen hoort bij die uitstap en blijft dus werken; een plek die zo vrijkomt blijft leeg tot de
// volgende herzieningsdag, net als een plek die de stop leeg maakt.

// "De eerste dag van de kalendermaand" is de beslisdag (de open van bl.datum) waarvan de maand anders
// is dan die van de signaaldag (het slot van de dag ervoor). Zo telt ook een maand waarin de eerste
// kalenderdag geen candle heeft: dan is de eerste beslisdag van die maand de herzieningsdag. Een
// jaarwisseling telt ook (jaar en maand samen: de eerste 7 tekens van de datum).
// LEZING: nieuwe posities alleen op de herzieningsdag, dus de eerste aankoop valt op de eerste
// herzieningsdag van de periode en tot dan staat de regel in cash.
function h4Herzieningsdag(bl: Blik): boolean {
  return bl.datum.slice(0, 7) !== bl.signaaldag.slice(0, 7);
}

// De band: een coin valt erbuiten als zijn rang groter is dan band x aantal, naar boven afgerond. De
// band is een heel percentage (eis f rondt een percentage af op een heel procent; midden 40%, buren 28%
// en 56%), dus met gehele getallen: ceil(p x n / 100) = floor((p x n + 99) / 100). Zo geeft 28% van 25
// coins 7 en niet 8 (0,28 x 25 is in drijvende komma 7,000000000000001). Een band die geen heel
// procent is vraagt een eigen grensfunctie.
function h4Grens(band: number, aantal: number): number {
  const procent = Math.round(band * 100);
  return Math.floor((procent * aantal + 99) / 100);
}

function h4Besluit(bl: Blik, band: number): DagBesluit {
  // Alleen op de herzieningsdag worden posities genomen of op de rangorde verkocht.
  if (!h4Herzieningsdag(bl)) return { kandidaten: [] };
  // LEZING: "de poort die dag" is de poort waarmee de kampioen op deze open instapt, die van de
  // signaaldag (bl.poort()). Dicht: er verandert niets, geen verkoop en geen instap.
  if (!bl.poort()) return { kandidaten: [] };
  // De rangorde van het slot van de dag ervoor: bl.bars(), alle coins met een bar op de signaaldag
  // (contract lezing 7), rustigste eerst, zoals de kampioen rangschikt. LEZING: ook een coin die door
  // eis d(2) is uitgesloten telt hier mee (bl.bars() geeft hem), want uitsluiten betekent alleen dat hij
  // niet gekocht wordt (contract eis d).
  const bars = bl.bars();
  const grens = h4Grens(band, bars.length);
  const rang = new Map<string, number>(bars.map((b, k) => [b.sym, k + 1]));
  const verkoop: number[] = [];
  const inMandje = new Set<string>();
  for (const p of bl.posities()) {
    if (p.herkomst !== 'mandje') continue;
    inMandje.add(p.coin);
    const r = rang.get(p.coin);
    // Buiten de band: verkopen op deze open. Een coin zonder bar die dag (r onbekend) blijft staan,
    // een coin binnen de band ook.
    if (r !== undefined && r > grens && !verkoop.includes(p.id)) verkoop.push(p.id);
  }
  // Open plekken (ook een plek die de stop sinds de vorige herziening leeg maakte) worden gevuld met de
  // rustigste coins die nog niet in het mandje zitten; de simulator koopt ze in deze volgorde, met de
  // poort van die dag, tot de 5 plekken vol zijn. Een coin die op deze open verkocht wordt, zat in het
  // mandje en komt er dus niet weer in.
  const kandidaten: BarBlik[] = bars.filter(b => !inMandje.has(b.sym));
  return { verkoop, kandidaten };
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
  {
    id: 'H4',
    baan: 'selectie',
    zin: 'Het mandje wordt alleen op de eerste dag van de kalendermaand herzien, en een coin gaat er pas uit als hij buiten de rustigste 40% valt.',
    instellingen: [{ naam: 'band', soort: 'procent', midden: 0.4, buren: [0.28, 0.56] }],
    regel: w => ({ dag: () => bl => h4Besluit(bl, w.band as number) }),
    K: 44,
  },
];
