// Baan "poort" van de verbeterloop (docs/algoritme-loop-plan.md, paragraaf 8): H2 en H8 en hun
// verwante varianten, over de poort.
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
import type { DagBesluit } from './loop';

export type { Hypothese } from './loop';

// --- H2. Poort op drie termijnen met marge (contract paragraaf 7) --------------------------------
//
// Regel-alinea, zin voor zin, met de plek hieronder die hem uitvoert:
//   (1) "de BTC-voorwaarde van de poort wordt een toestand met een drempel": h2Poort houdt de toestand
//       `aan` bij in de fabriek (per simulatie vers) en werkt hem per BTC-candle bij;
//   (2) "aan als BTC bij ten minste 2 van de 3 gemiddelden (EMA50, EMA100, EMA200) meer dan 3% erboven
//       staat (slot > gemiddelde x 1,03)": `boven` en `naarAan` in h2Stap;
//   (3) "uit als het bij ten minste 2 van de 3 meer dan 3% eronder staat (slot < gemiddelde x 0,97)":
//       `onder` en `naarUit` in h2Stap;
//   (4) "daartussen blijft de toestand zoals hij was, en zijn beide voorwaarden tegelijk waar ... dan
//       blijft hij ook zoals hij was": de laatste regel van h2Stap (alleen precies één van beide wisselt);
//   (5) "de toestand begint uit op de eerste dag waarop het langste gemiddelde van de set bestaat
//       (candle-index 200 bij EMA200; 280 bij de buur met EMA280) en loopt vanaf daar door": `begin` in
//       h2Poort; vóór die candle is de poort dicht;
//   (6) "de breedte-eis blijft ongewijzigd en staat ernaast: open als de toestand aan is en de
//       breedte-eis klopt": `aan && bl.breedteStijgt()` (de functie van loop.ts, contract paragraaf 8);
//   (7) "de poort stuurt alleen de instap": de regel geeft alleen de poorthaak, die de simulator alleen
//       voor de instap gebruikt (Haken.poort).
// De instellingen sturen alles: `marge` (de 3%), `gemiddelden` (de drie lengtes, en via de langste het
// begin) en `tenMinste` (de 2 van de 3). Er staat geen vast getal in hun plaats.
//
// Gekozen lezing (H2-a, gemarkeerd voor de integrator): "de toestand begint uit op de eerste dag waarop
// het langste gemiddelde bestaat" is gelezen als: op die candle IS de toestand uit, en de regel van
// zin (2) tot en met (4) werkt vanaf de candle erna. De andere lezing (op die candle al de regel toepassen,
// met uit als vorige toestand) verschilt daarvan tot de eerste beslissende candle na het begin (de
// eerste candle waarop precies één van de twee voorwaarden waar is). Het begin ligt ruim vóór de
// eerste dag van elke periode.
// Gekozen lezing (H2-b): op een signaaldag zonder eigen BTC-candle geldt de toestand van de laatste
// BTC-candle ervoor (de Blik geeft BTC t/m de signaaldag). In de loop komt dat niet voor: de datums van
// de periode zijn de datums van BTC.

// Eén stap van de toestand op één BTC-candle: slot en de drie gemiddelden op die candle.
function h2Stap(aan: boolean, slot: number, gemiddelden: readonly number[], marge: number, tenMinste: number): boolean {
  let boven = 0;
  let onder = 0;
  for (const g of gemiddelden) {
    if (slot > g * (1 + marge)) boven++;
    if (slot < g * (1 - marge)) onder++;
  }
  const naarAan = boven >= tenMinste;
  const naarUit = onder >= tenMinste;
  if (naarAan && !naarUit) return true;
  if (naarUit && !naarAan) return false;
  return aan;
}

// De poorthaak van H2: een fabriek die per simulatie een verse toestand maakt. De simulator roept de
// functie op elke dag k >= 1 één keer aan, in volgorde; hij geeft de poort van de signaaldag (dag k-1)
// en leest alleen via de Blik (BTC t/m het slot van de signaaldag).
function h2Poort(w: Readonly<Record<string, Waarde>>): () => (bl: Blik) => boolean {
  const marge = w.marge as number;
  const lengtes = w.gemiddelden as readonly number[];
  const tenMinste = w.tenMinste as number;
  const begin = Math.max(...lengtes);   // candle-index van het langste gemiddelde (zin 5)
  return () => {
    let aan = false;
    let verwerkt = -1;                   // de laatste BTC-candle-index die in de toestand zit
    return (bl: Blik) => {
      const emas = lengtes.map(n => bl.btcEma(n));
      const aantal = emas[0].length;     // aantal BTC-candles t/m de signaaldag
      if (aantal - 1 < begin) return false;   // de toestand bestaat nog niet: de poort is dicht
      const vanaf = Math.max(verwerkt + 1, begin);
      if (vanaf < aantal) {
        const nieuw = bl.btcCandles(aantal - vanaf);   // candle-index vanaf t/m aantal - 1
        for (let i = vanaf; i < aantal; i++) {
          if (i === begin) aan = false;
          else aan = h2Stap(aan, nieuw[i - vanaf].close, emas.map(e => e[i] as number), marge, tenMinste);
        }
        verwerkt = aantal - 1;
      }
      return aan && bl.breedteStijgt();
    };
  };
}

function h2Regel(w: Readonly<Record<string, Waarde>>): Haken {
  return { poort: h2Poort(w) };
}

// --- H8. Noodrem op de portefeuille (contract paragraaf 7) ---------------------------------------
//
// Regel-alinea, zin voor zin, met de plek hieronder die hem uitvoert:
//   (1) "de top is het hoogste slotvermogen sinds de start van de periode": `topVermogen`, bijgewerkt
//       met elk nieuw slotvermogen uit bl.vermogen() (dag 0 inbegrepen);
//   (2) "zakt het slotvermogen 25% of meer onder de top (vermogen <= 0,75 x top), dan worden alle
//       posities op de open van de volgende dag verkocht en worden er geen nieuwe genomen": de toets
//       `nu <= (1 - rem) * topVermogen` op het slotvermogen van de signaaldag; het besluit op de open van
//       de dag erna verkoopt alle open posities en geeft een lege kandidatenlijst. Een coin zonder candle
//       op die open gaat uit op zijn eerste open daarna, of volgens zijn eigen uitstap (contract lezing
//       12; dat doet de simulator);
//   (3) "dat duurt tot de poort opnieuw opengaat, dat wil zeggen tot de eerste dag na de rem waarop de
//       poort van gesloten naar open springt": `geremd` blijft waar (lege kandidatenlijst) tot een
//       signaaldag na de remdag waarop de poort open is en op de signaaldag ervoor dicht was (`sprong`),
//       ook als de poort de hele tijd open bleef (contract paragraaf 14, kleinere keuzes);
//   (4) "op die dag wordt de top gelijkgesteld aan het slotvermogen en begint alles opnieuw": op die
//       signaaldag wordt `topVermogen` het slotvermogen van die signaaldag (contract lezing 11), de rem
//       is los, er mag op de open erna weer gekocht worden, en de rem van zin (2) geldt weer.
// De instelling `rem` (de 25%) stuurt de toets; er staat geen vast getal in haar plaats.
//
// Gekozen lezing (H8-a): tijdens de blokkade loopt de top niet mee (er wordt niet op gerekend); bij het
// einde van de blokkade wordt hij toch gelijkgesteld aan het slotvermogen van die dag, dus dat verandert
// niets aan de uitkomst.

// De daghaak van H8: een fabriek die per simulatie een verse toestand maakt; op elke dag k >= 1 één
// keer aangeroepen, in volgorde. Hij leest alleen via de Blik (t/m het slot van dag k-1).
function h8Dag(w: Readonly<Record<string, Waarde>>): () => (bl: Blik) => DagBesluit {
  const rem = w.rem as number;
  return () => {
    let topVermogen = -Infinity;
    let gezien = 0;                          // aantal slotvermogens dat al in de top zit
    let geremd = false;
    let vorigePoort: boolean | undefined;    // de poort van de vorige signaaldag
    return (bl: Blik) => {
      const v = bl.vermogen();
      const nu = v[v.length - 1];            // slotvermogen van de signaaldag
      const poort = bl.poort();              // de poort van de signaaldag
      const sprong = vorigePoort === false && poort;
      vorigePoort = poort;
      if (geremd) {
        if (!sprong) return { kandidaten: [] };
        // Zin (4): de top wordt het slotvermogen van deze signaaldag en alles begint opnieuw.
        geremd = false;
        topVermogen = nu;
        gezien = v.length;
        return {};
      }
      for (; gezien < v.length; gezien++) topVermogen = Math.max(topVermogen, v[gezien]);
      if (nu <= (1 - rem) * topVermogen) {
        geremd = true;
        return { verkoop: bl.posities().map(p => p.id), kandidaten: [] };
      }
      return {};
    };
  };
}

function h8Regel(w: Readonly<Record<string, Waarde>>): Haken {
  return { dag: h8Dag(w) };
}

export const HYPOTHESES: readonly Hypothese[] = [
  {
    id: 'H2',
    baan: 'poort',
    zin: 'De BTC-voorwaarde van de poort wordt een toestand met een drempel: aan boven en uit onder een marge van 3% rond ten minste 2 van de 3 gemiddelden EMA50, EMA100 en EMA200, met de breedte-eis ongewijzigd ernaast.',
    instellingen: [
      { naam: 'marge', soort: 'procent', midden: 0.03, buren: [0.02, 0.04] },
      { naam: 'gemiddelden', soort: 'aantal', midden: [50, 100, 200], buren: [[35, 70, 140], [70, 140, 280]] },
      { naam: 'tenMinste', soort: 'aantal', midden: 2, buren: [1, 3] },
    ],
    regel: w => h2Regel(w),
    K: 42,
  },
  {
    id: 'H8',
    baan: 'poort',
    zin: 'Een noodrem op de portefeuille: zakt het slotvermogen 25% of meer onder de top, dan gaan alle posities op de volgende open uit en komt er niets bij tot de poort van dicht naar open springt.',
    instellingen: [
      { naam: 'rem', soort: 'procent', midden: 0.25, buren: [0.18, 0.35] },
    ],
    regel: w => h8Regel(w),
    K: 48,
  },
];
