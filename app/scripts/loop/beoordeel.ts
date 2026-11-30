// Het beoordeelscript van de verbeterloop (docs/algoritme-loop-plan.md, paragraaf 5, 6 en 8). Wordt in
// stap 0 bevroren, samen met loop.ts. Hier staan:
//   - eis a tot en met i en de uitkomst (verworpen, kandidaat, bewezen, of "gemeten" bij een controle);
//   - de keuze van de 3 coins voor eis d(2) (bijdrage per coin in geld);
//   - de variantcontrole (paragraaf 6), met de schakelaar voor open punt 4 van paragraaf 14.
//
// Alles hier is puur: de reeksen en posities komen uit loop.ts (simuleer, het bevriezingsbestand). De
// blokbootstrap zelf staat in loop.ts (paragraaf 8: "laden, simuleren, bootstrap").

import type { Eis, Hypothese, Instelling, PositieUit, Waarde } from './loop';
import { BOOTSTRAP, bootstrapAantal, coinVan } from './loop';

// --- schakelaar voor open punt 4 (contract paragraaf 14) -----------------------------------------
//
// Mag een verwante variant een vast getal uit de regel wijzigen?
//   'met-buren':    ja, en dat getal krijgt voor die variant buren op 0,7x en 1,4x en moet eis f halen
//                   (besluit van Thom, 30 nov 2026);
//   'zonder-buren': ja, het getal blijft vast en krijgt geen buren (de tekst van paragraaf 6 bij het
//                   schrijven van het contract);
//   'verboden':     nee, een variant wijzigt alleen een instelling of een voorwaarde.
// Het besluit zetten is deze ene regel wijzigen.
export type VastGetalStand = 'met-buren' | 'zonder-buren' | 'verboden';
export const VAST_GETAL_IN_VARIANT: VastGetalStand = 'met-buren';

// --- afronding van eis f ------------------------------------------------------------------------

// Dichtstbijzijnde hele getal, halven omhoog; een percentage (als fractie, 0,35 = 35%) op een heel
// procent. Eerst op 12 cijfers, zodat 0,7 x 35 = 24,499999... als 24,5 telt.
export function rondAf(x: number, procent = false): number {
  const y = Number((procent ? x * 100 : x).toPrecision(12));
  const r = Math.floor(y + 0.5);
  return procent ? r / 100 : r;
}
export function rondAfWaarde(w: Waarde, procent = false): Waarde {
  return typeof w === 'number' ? rondAf(w, procent) : w.map(x => rondAf(x, procent));
}
const gelijkeWaarde = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const keer = (w: Waarde, f: number): Waarde => (typeof w === 'number' ? w * f : w.map(x => x * f));

// De buren zoals eis f ze uitrekent. Een afwijking is een waarschuwing (het contract zegt in paragraaf 7
// "afgerond op een bruikbaar getal"), behalve bij een vast getal in een variant (zie controleerVariant).
export function verwachteBuren(i: Instelling): [Waarde, Waarde] {
  return [rondAfWaarde(keer(i.midden, 0.7), i.procent), rondAfWaarde(keer(i.midden, 1.4), i.procent)];
}
export function burenWaarschuwingen(h: Hypothese): string[] {
  const uit: string[] = [];
  for (const i of h.instellingen) {
    const [a, b] = verwachteBuren(i);
    if (!gelijkeWaarde(i.buren[0], a) || !gelijkeWaarde(i.buren[1], b))
      uit.push(`instelling ${i.naam}: buren ${JSON.stringify(i.buren)}, eis f rekent ${JSON.stringify([a, b])} (0,7x en 1,4x, afgerond)`);
  }
  return uit;
}

// --- begrippen ----------------------------------------------------------------------------------

// g(t) = ln(V(t) / V(t-1)) voor t = 1..n.
export function groei(v: readonly number[]): number[] {
  const g: number[] = [];
  for (let t = 1; t < v.length; t++) g.push(Math.log(v[t] / v[t - 1]));
  return g;
}
export function verschil(uit: readonly number[], kamp: readonly number[]): number[] {
  if (uit.length !== kamp.length) throw new Error(`verschil(): reeksen van ${uit.length} en ${kamp.length} dagen`);
  const gu = groei(uit), gk = groei(kamp);
  return gu.map((x, k) => x - gk[k]);
}
const som = (a: readonly number[]) => { let s = 0; for (const x of a) s += x; return s; };
const gemiddelde = (a: readonly number[]) => (a.length ? som(a) / a.length : NaN);
export const hoofdgetal = (uit: readonly number[], kamp: readonly number[]) => gemiddelde(verschil(uit, kamp));

// Maximale terugval, zoals uitslag() in meting-algoritme.ts: lopende piek vanaf de eerste dag.
export function terugval(v: readonly number[]): number {
  let piek = -Infinity, dd = 0;
  for (const x of v) { piek = Math.max(piek, x); dd = Math.min(dd, x / piek - 1); }
  return dd;
}

// --- eis a: grenzen met gehele getallen ---------------------------------------------------------

export const aK = (aantal: number, K: number) => aantal * K < 2000;
export const a005 = (aantal: number) => aantal < 1000;
export const pTekst = (aantal: number) => (aantal === 0 ? `kleiner dan 1/${BOOTSTRAP.trekkingen}` : String(aantal / BOOTSTRAP.trekkingen));
export function controleerK(K: number): void {
  if (!Number.isInteger(K) || K < 41) throw new Error(`K = ${K}: K moet een geheel getal van minstens 41 zijn (contract paragraaf 5)`);
}

// --- eis d(2): de 3 coins -----------------------------------------------------------------------

// Bijdrage per coin in geld: per positie stuks x uitprijs x (1 - kosten) - bedrag. Met `tot` = de
// einddatum sluit elke positie uiterlijk op het slot van de laatste dag, en dan is de uitprijs dat slot
// (`laatste`); er staat na de laatste dag nooit nog een positie open. Daarom altijd de uitprijs, met
// verkoopkosten (gekozen lezing; de zelftoets toont op de echte data dat `open` nooit waar is).
export function bijdragePerCoin(posities: readonly PositieUit[], kosten: number): Map<string, number> {
  const m = new Map<string, number>();
  for (const p of posities) {
    const prijs = p.uitPrijs;
    const c = coinVan(p.coin);
    m.set(c, (m.get(c) ?? 0) + (p.stuks * prijs * (1 - kosten) - p.bedrag));
  }
  return m;
}
// De 3 coins met de grootste bijdrage, hoogste eerst, gelijkspel op tekencode. Met een vaste BTC-kern
// valt BTC (alle BTC-posities, ook die van het mandje) buiten de keuze. Minder dan 3: al die coins.
export function kiesDrie(posities: readonly PositieUit[], kosten: number, metKern: boolean): { coins: string[]; bijdragen: [string, number][] } {
  const rij = [...bijdragePerCoin(posities, kosten)].filter(([c]) => !(metKern && c === 'BTC'));
  rij.sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0));
  const drie = rij.slice(0, 3);
  return { coins: drie.map(x => x[0]), bijdragen: drie };
}

// --- de beoordeling -----------------------------------------------------------------------------

export interface Buur { naam: string; welke: 0 | 1; waarde: Waarde; vermogen: readonly number[] }
export interface BeoordeelInvoer {
  datums: readonly string[];
  bull: readonly boolean[];               // index t-1 voor dag t = 1..n: btcBoven200(datum[t-1])
  uitdager: readonly number[];            // vermogen op de hoofdset
  kampioen: readonly number[];            // de bevroren kampioenreeks op de hoofdset
  btcHouden: readonly number[];           // de bevroren ijklijn BTC houden
  trades: number;
  d2: { coins: readonly string[]; uitdager: readonly number[]; kampioen: readonly number[] };
  instellingen: readonly Instelling[];
  buren: readonly Buur[];
  holdout: { uitdager: readonly number[]; kampioen: readonly number[] };
  delisting: { uitdager: readonly number[]; kampioen: readonly number[] };
  K: number;
  controle?: { vraag: string };
}
export interface EisUitslag { ja: boolean; getal: number; [k: string]: unknown }
export type Uitkomst = 'verworpen' | 'kandidaat' | 'bewezen' | 'gemeten';
export interface Beoordeling {
  hoofdgetal: number;
  hoofdgetal2020: number;                 // over 1 jan 2020 t/m de einddatum (paragraaf 9, "sterkste")
  eisen: Record<Eis, EisUitslag>;
  uitkomst: Uitkomst;
  controleAntwoord?: string;
  K: number;
}

export function beoordeel(x: BeoordeelInvoer): Beoordeling {
  controleerK(x.K);
  const n1 = x.datums.length;
  for (const [naam, v] of [['uitdager', x.uitdager], ['kampioen', x.kampioen], ['btcHouden', x.btcHouden], ['d2 uitdager', x.d2.uitdager], ['d2 kampioen', x.d2.kampioen],
    ['holdout uitdager', x.holdout.uitdager], ['holdout kampioen', x.holdout.kampioen], ['delisting uitdager', x.delisting.uitdager], ['delisting kampioen', x.delisting.kampioen],
    ...x.buren.map(b => [`buur ${b.naam}`, b.vermogen])] as [string, readonly number[]][])
    if (v.length !== n1) throw new Error(`beoordeel(): ${naam} heeft ${v.length} dagen, de periode ${n1}`);
  if (x.bull.length !== n1 - 1) throw new Error(`beoordeel(): bull heeft ${x.bull.length} dagen, verwacht ${n1 - 1}`);

  const d = verschil(x.uitdager, x.kampioen);
  const hg = gemiddelde(d);
  const gu = groei(x.uitdager), gk = groei(x.kampioen);

  // a
  const aantal = bootstrapAantal(d);
  const ak = hg > 0 && aK(aantal, x.K), a05 = hg > 0 && a005(aantal);
  const a: EisUitslag = { ja: ak, getal: hg, aantal, p: aantal / BOOTSTRAP.trekkingen, pTekst: pTekst(aantal), aK: ak, a005: a05, K: x.K };

  // b
  let bearU = 0, bearK = 0, bullU = 0, bullK = 0;
  for (let t = 0; t < gu.length; t++) { if (x.bull[t]) { bullU += gu[t]; bullK += gk[t]; } else { bearU += gu[t]; bearK += gk[t]; } }
  const bullOk = bullK > 0 ? bullU >= 0.9 * bullK : bullU >= bullK;
  const b: EisUitslag = { ja: bearU >= bearK && bullOk, getal: bearU - bearK, bearUitdager: bearU, bearKampioen: bearK, bullUitdager: bullU, bullKampioen: bullK };

  // c: dagen t met datum[t] op of na 1 jan 2023
  let cU = 0, cK = 0;
  for (let t = 1; t < n1; t++) if (x.datums[t] >= '2023-01-01') { cU += gu[t - 1]; cK += gk[t - 1]; }
  const c: EisUitslag = { ja: cU > cK, getal: cU - cK, uitdager: cU, kampioen: cK };

  // d(1): het kalenderjaar met de grootste som van d (gelijk: het vroegste), dan het gemiddelde zonder dat jaar
  const perJaar = new Map<string, number>();
  for (let t = 1; t < n1; t++) { const j = x.datums[t].slice(0, 4); perJaar.set(j, (perJaar.get(j) ?? 0) + d[t - 1]); }
  let besteJaar = '', besteSom = -Infinity;
  for (const j of [...perJaar.keys()].sort()) if (perJaar.get(j)! > besteSom) { besteSom = perJaar.get(j)!; besteJaar = j; }
  const zonder: number[] = [];
  for (let t = 1; t < n1; t++) if (x.datums[t].slice(0, 4) !== besteJaar) zonder.push(d[t - 1]);
  const d1 = gemiddelde(zonder);
  const d2 = hoofdgetal(x.d2.uitdager, x.d2.kampioen);
  const dEis: EisUitslag = { ja: d1 > 0 && d2 > 0, getal: Math.min(d1, d2), d1, besteJaar, d2, coins: [...x.d2.coins] };

  // e
  const ddU = terugval(x.uitdager), ddK = terugval(x.kampioen), ddB = terugval(x.btcHouden);
  const grens = Math.max(ddK - 0.05, ddB);
  const e: EisUitslag = { ja: ddU >= grens, getal: ddU, kampioen: ddK, btcHouden: ddB, grens };

  // f: elke buur hoofdgetal > 0 en het laagste minstens de helft van het midden. Geen instellingen: geen
  // buren, dan is de eis waar (er is geen buur die faalt).
  const burenHg = x.buren.map(bu => ({ naam: bu.naam, welke: bu.welke, waarde: bu.waarde, hoofdgetal: hoofdgetal(bu.vermogen, x.kampioen) }));
  const verwacht = x.instellingen.length * 2;
  if (x.buren.length !== verwacht) throw new Error(`beoordeel(): ${x.buren.length} buren voor ${x.instellingen.length} instellingen`);
  const laagste = burenHg.length ? Math.min(...burenHg.map(z => z.hoofdgetal)) : NaN;
  const fJa = burenHg.every(z => z.hoofdgetal > 0) && (burenHg.length === 0 || laagste >= 0.5 * hg);
  const f: EisUitslag = { ja: fJa, getal: laagste, midden: hg, buren: burenHg, geenInstellingen: burenHg.length === 0 };

  // g
  const g: EisUitslag = { ja: x.trades >= 100, getal: x.trades };
  // h, i: alleen het teken
  const hHg = hoofdgetal(x.holdout.uitdager, x.holdout.kampioen);
  const h: EisUitslag = { ja: hHg > 0, getal: hHg };
  const iHg = hoofdgetal(x.delisting.uitdager, x.delisting.kampioen);
  const i: EisUitslag = { ja: iHg > 0, getal: iHg };

  const eisen: Record<Eis, EisUitslag> = { a, b, c, d: dEis, e, f, g, h, i };
  const hg2020 = gemiddelde(d.filter((_, k) => x.datums[k + 1] >= '2020-01-01'));
  return { hoofdgetal: hg, hoofdgetal2020: hg2020, eisen, K: x.K, ...uitkomstVan(eisen, hg, aantal, x.K, x.controle) };
}

export function uitkomstVan(eisen: Record<Eis, EisUitslag>, hg: number, aantal: number, K: number, controle?: { vraag: string }): { uitkomst: Uitkomst; controleAntwoord?: string } {
  if (controle) return { uitkomst: 'gemeten', controleAntwoord: hg >= 0 ? 'ja, rustig is gewoon groot' : 'nee' };
  const bTotI = (['b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'] as Eis[]).every(k => eisen[k].ja);
  if (!bTotI || !(hg > 0) || !a005(aantal)) return { uitkomst: 'verworpen' };
  return { uitkomst: aK(aantal, K) ? 'bewezen' : 'kandidaat' };
}

const fmt = (x: number) => (Number.isFinite(x) ? x.toExponential(4) : String(x));
const pc = (x: number) => `${(x * 100).toFixed(1)}%`;
export function beschrijf(b: Beoordeling): string[] {
  const E = b.eisen, jn = (v: boolean) => (v ? 'ja ' : 'nee');
  return [
    `hoofdgetal ${fmt(b.hoofdgetal)} per dag; over 1 jan 2020 t/m de einddatum ${fmt(b.hoofdgetal2020)}`,
    `a  ${jn(E.a.ja)} aantal ${E.a.aantal} van ${BOOTSTRAP.trekkingen}, p ${E.a.pTekst}; a-K (K = ${b.K}) ${E.a.aK ? 'ja' : 'nee'}, a-0,05 ${E.a.a005 ? 'ja' : 'nee'}`,
    `b  ${jn(E.b.ja)} bear: uitdager ${fmt(E.b.bearUitdager as number)}, kampioen ${fmt(E.b.bearKampioen as number)}; bull: uitdager ${fmt(E.b.bullUitdager as number)}, kampioen ${fmt(E.b.bullKampioen as number)}`,
    `c  ${jn(E.c.ja)} som van g vanaf 2023: uitdager ${fmt(E.c.uitdager as number)}, kampioen ${fmt(E.c.kampioen as number)}`,
    `d  ${jn(E.d.ja)} d(1) zonder ${E.d.besteJaar}: ${fmt(E.d.d1 as number)}; d(2) zonder ${(E.d.coins as string[]).join(', ') || 'geen coins'}: ${fmt(E.d.d2 as number)}`,
    `e  ${jn(E.e.ja)} terugval uitdager ${pc(E.e.getal)}, kampioen ${pc(E.e.kampioen as number)}, BTC houden ${pc(E.e.btcHouden as number)}, grens ${pc(E.e.grens as number)}`,
    `f  ${jn(E.f.ja)} ${E.f.geenInstellingen ? 'geen getalsinstellingen, dus geen buren' : `laagste buur ${fmt(E.f.getal)}, midden ${fmt(E.f.midden as number)}; ` + (E.f.buren as { naam: string; waarde: Waarde; hoofdgetal: number }[]).map(z => `${z.naam}=${JSON.stringify(z.waarde)}: ${fmt(z.hoofdgetal)}`).join('; ')}`,
    `g  ${jn(E.g.ja)} ${E.g.getal} trades`,
    `h  ${jn(E.h.ja)} hoofdgetal op de holdout ${fmt(E.h.getal)}`,
    `i  ${jn(E.i.ja)} hoofdgetal met delisting op -90% ${fmt(E.i.getal)}`,
    `uitkomst: ${b.uitkomst}${b.controleAntwoord ? ` (controlevraag: ${b.controleAntwoord})` : ''}`,
  ];
}

// --- het uitslagbestand (wat de variantcontrole ervan leest) -------------------------------------

export interface UitslagBestand {
  id: string; baan: string; zin: string; K: number;
  variantVan?: string;
  instellingen: readonly Instelling[];
  beoordeling: Beoordeling;
  [k: string]: unknown;
}

// --- variantcontrole (contract paragraaf 6) -----------------------------------------------------

// Controleert wat mechanisch te controleren is en gooit anders een fout met de reden. `ouder` is de
// definitie uit een baanbestand (undefined als hij niet bestaat), `ouderUitslag` zijn uitslagbestand.
export function controleerVariant(h: Hypothese, ouder: Hypothese | undefined, ouderUitslag: UitslagBestand | undefined, stand: VastGetalStand = VAST_GETAL_IN_VARIANT): void {
  const v = h.variant;
  if (!v) return;
  const nee = (r: string): never => { throw new Error(`Variant ${h.id} geweigerd: ${r}`); };
  if (v.variantVan.endsWith('v')) nee(`${v.variantVan} is zelf een variant, en een variant krijgt geen variant`);
  if (h.id !== `${v.variantVan}v`) nee(`het id van een variant is het id van de ouder met een 'v' (${v.variantVan}v), niet ${h.id}`);
  if (!ouder) nee(`de ouder ${v.variantVan} staat in geen baanbestand`);
  if (ouder!.variant) nee(`${v.variantVan} is zelf een variant, en een variant krijgt geen variant`);
  if (ouder!.baan !== h.baan) nee(`de ouder ${v.variantVan} hoort bij baan ${ouder!.baan}, de variant bij ${h.baan}`);
  if (!ouderUitslag) nee(`de ouder ${v.variantVan} heeft geen uitslagbestand`);
  const ou = ouderUitslag!;
  if (ou.id !== v.variantVan) nee(`het uitslagbestand van de ouder heeft id ${ou.id}`);
  if (ou.beoordeling.uitkomst !== 'verworpen') nee(`de uitkomst van ${v.variantVan} is ${ou.beoordeling.uitkomst}, niet verworpen`);
  const fe = ou.beoordeling.eisen[v.faaleis];
  if (!fe) nee(`eis ${v.faaleis} bestaat niet`);
  if (fe.ja) nee(`eis ${v.faaleis} staat bij ${v.variantVan} als ja, niet als nee`);
  if (!v.faalzin.trim()) nee('de zin over het gemeten getal van de faaleis ontbreekt');
  const { voorwaarde1, voorwaarde2, voorwaarde3 } = v.aftekening;
  if (!(voorwaarde1 && voorwaarde2 && voorwaarde3)) nee(`niet alle drie de voorwaarden zijn met ja afgetekend (1: ${voorwaarde1 ? 'ja' : 'nee'}, 2: ${voorwaarde2 ? 'ja' : 'nee'}, 3: ${voorwaarde3 ? 'ja' : 'nee'})`);
  if (gelijkeWaarde(v.wijziging.was, v.wijziging.wordt)) nee('de wijziging verandert niets (was en wordt zijn gelijk)');

  // Gemeten = de instellingen in het uitslagbestand van de ouder (midden en buren).
  const gemeten = new Map(ou.instellingen.map(i => [i.naam, i]));
  const eigen = new Map(h.instellingen.map(i => [i.naam, i]));
  const ongewijzigd = (naam: string) => {
    const a = eigen.get(naam), b = gemeten.get(naam);
    return !!a && !!b && gelijkeWaarde(a.midden, b.midden) && gelijkeWaarde(a.buren, b.buren) && !!a.procent === !!b.procent;
  };
  for (const naam of gemeten.keys()) if (!eigen.has(naam)) nee(`instelling ${naam} van de ouder ontbreekt`);
  const nieuw = [...eigen.keys()].filter(n => !gemeten.has(n));
  const w = v.wijziging;

  if (w.soort === 'instelling') {
    if (nieuw.length) nee(`nieuwe instelling(en) ${nieuw.join(', ')}; een variant voegt geen instelling toe`);
    const o = gemeten.get(w.onderdeel), e = eigen.get(w.onderdeel);
    if (!o || !e) nee(`${w.onderdeel} is geen instelling van ${v.variantVan}`);
    for (const naam of gemeten.keys()) if (naam !== w.onderdeel && !ongewijzigd(naam)) nee(`instelling ${naam} wijkt af van de ouder; een variant wijzigt precies één onderdeel`);
    if (!gelijkeWaarde(w.was, o!.midden)) nee(`"was" (${JSON.stringify(w.was)}) is niet het midden van de ouder (${JSON.stringify(o!.midden)})`);
    if (!gelijkeWaarde(w.wordt, e!.midden)) nee(`"wordt" (${JSON.stringify(w.wordt)}) is niet het midden van de variant (${JSON.stringify(e!.midden)})`);
    if (!!o!.procent !== !!e!.procent) nee(`instelling ${w.onderdeel} wisselt van eenheid (procent)`);
    // Voorwaarde 2: het nieuwe midden, afgerond zoals eis f, is geen gemeten midden of buur.
    const nieuwM = rondAfWaarde(e!.midden, e!.procent);
    for (const m of [o!.midden, ...o!.buren]) if (gelijkeWaarde(nieuwM, rondAfWaarde(m, o!.procent))) nee(`het nieuwe midden ${JSON.stringify(e!.midden)} is na afronding ${JSON.stringify(nieuwM)}, al gemeten bij ${v.variantVan}`);
  } else if (w.soort === 'regelonderdeel') {
    if (nieuw.length) nee(`nieuwe instelling(en) ${nieuw.join(', ')}; een variant voegt geen instelling toe`);
    for (const naam of gemeten.keys()) if (!ongewijzigd(naam)) nee(`instelling ${naam} wijkt af van de ouder; een variant wijzigt precies één onderdeel`);
  } else {
    // Een vast getal (open punt 4).
    if (stand === 'verboden') nee('een variant mag geen vast getal wijzigen (schakelaar VAST_GETAL_IN_VARIANT = verboden)');
    if (typeof w.wordt !== 'number' || typeof w.was !== 'number') nee('een vast getal is één getal');
    for (const naam of gemeten.keys()) if (!ongewijzigd(naam)) nee(`instelling ${naam} wijkt af van de ouder; een variant wijzigt precies één onderdeel`);
    if (stand === 'zonder-buren') {
      if (nieuw.length) nee(`nieuwe instelling(en) ${nieuw.join(', ')}; het gewijzigde vaste getal blijft vast en krijgt geen buren (schakelaar zonder-buren)`);
    } else {
      // met-buren: het vaste getal staat als enige nieuwe instelling erbij, met dezelfde naam, midden
      // gelijk aan "wordt" en de buren op 0,7x en 1,4x zoals eis f ze afrondt.
      if (nieuw.length !== 1 || nieuw[0] !== w.onderdeel) nee(`het gewijzigde vaste getal ${w.onderdeel} moet als enige nieuwe instelling met zijn twee buren staan (schakelaar met-buren); nieuw: ${nieuw.join(', ') || 'geen'}`);
      const e = eigen.get(w.onderdeel)!;
      if (!gelijkeWaarde(e.midden, w.wordt)) nee(`het midden van ${w.onderdeel} (${JSON.stringify(e.midden)}) is niet "wordt" (${w.wordt})`);
      const [b0, b1] = verwachteBuren(e);
      if (!gelijkeWaarde(e.buren[0], b0) || !gelijkeWaarde(e.buren[1], b1)) nee(`de buren van ${w.onderdeel} zijn ${JSON.stringify(e.buren)}, eis f rekent ${JSON.stringify([b0, b1])} (0,7x en 1,4x, afgerond)`);
    }
  }
}
