// Het beoordeelscript van de verbeterloop (docs/algoritme-loop-plan.md, paragraaf 5, 6 en 8). Wordt in
// stap 0 bevroren, samen met loop.ts. Hier staan:
//   - de afronding van eis f per soort getal en de controle van de buren (een weigering vóór het rekenen);
//   - eis a tot en met i en de uitkomst (verworpen, kandidaat, bewezen, of "gemeten" bij H6);
//   - de keuze van de 3 coins voor eis d(2) (bijdrage per coin in geld);
//   - de variantcontrole (paragraaf 6).
//
// Alles hier is puur: de reeksen en posities komen uit loop.ts (simuleer, het bevriezingsbestand). De
// blokbootstrap zelf staat in loop.ts (paragraaf 8: "laden, simuleren, bootstrap").

import type { Eis, Hypothese, Instelling, InstellingSoort, PositieUit, Waarde } from './loop';
import { BOOTSTRAP, bootstrapAantal, coinVan } from './loop';

// --- afronding van eis f ------------------------------------------------------------------------
//
// Contract eis f: hele getallen voor dagen, coins, candles en andere aantallen; een heel procent voor
// percentages (als fractie, 0,35 = 35%); op 0,1 voor factoren (zoals een ATR-veelvoud); halven omhoog.
// Eerst op 12 cijfers, zodat 0,7 x 35 = 24,499999... als 24,5 telt en 0,7 x 3 = 2,0999... als 2,1.

const EENHEID: Record<InstellingSoort, number> = { aantal: 1, procent: 100, factor: 10 };
export function rondAf(x: number, soort: InstellingSoort): number {
  const e = EENHEID[soort];
  if (e === undefined) throw new Error(`rondAf(): onbekende soort ${String(soort)}`);
  const y = Number((x * e).toPrecision(12));
  return Math.floor(y + 0.5) / e;
}
export function rondAfWaarde(w: Waarde, soort: InstellingSoort): Waarde {
  return typeof w === 'number' ? rondAf(w, soort) : w.map(x => rondAf(x, soort));
}
const gelijkeWaarde = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const keer = (w: Waarde, f: number): Waarde => (typeof w === 'number' ? w * f : w.map(x => x * f));

// De buren zoals eis f ze uitrekent: 0,7 en 1,4 keer het midden, afgerond naar de soort.
export function verwachteBuren(i: Instelling): [Waarde, Waarde] {
  return [rondAfWaarde(keer(i.midden, 0.7), i.soort), rondAfWaarde(keer(i.midden, 1.4), i.soort)];
}
// Controleert de buren van elke instelling (eis f en paragraaf 6, voorwaarde 1). Geeft de redenen voor
// een weigering terug; leeg is goed. Een buur die niet exact 0,7x of 1,4x afgerond is, of die na
// afronding samenvalt met het midden, is een weigering (bij een variant: voorwaarde 1 is nee; bij een
// hypothese uit paragraaf 7 komt het niet voor, en ook daar weigert het script).
// Een percentage heeft één schrijfwijze: een fractie in het halfopen interval (0, 1] (0,35 = 35%).
const getallenVan = (w: Waarde): readonly number[] => (typeof w === 'number' ? [w] : w);
export function burenFouten(h: Hypothese): string[] {
  const uit: string[] = [];
  for (const i of h.instellingen) {
    if (!(i.soort in EENHEID)) { uit.push(`instelling ${i.naam}: soort ${String(i.soort)} is geen aantal, procent of factor`); continue; }
    if (i.soort === 'procent') {
      const buiten = [i.midden, ...i.buren].flatMap(getallenVan).filter(x => !(x > 0 && x <= 1));
      if (buiten.length) { uit.push(`instelling ${i.naam} (procent): ${buiten.join(', ')} ligt niet in (0, 1]; een percentage staat als fractie (0,35 = 35%)`); continue; }
    }
    const [a, b] = verwachteBuren(i);
    if (!gelijkeWaarde(i.buren[0], a) || !gelijkeWaarde(i.buren[1], b))
      uit.push(`instelling ${i.naam} (${i.soort}): buren ${JSON.stringify(i.buren)}, eis f rekent ${JSON.stringify([a, b])} (0,7x en 1,4x, afgerond)`);
    const m = rondAfWaarde(i.midden, i.soort);
    for (const [k, buur] of [a, b].entries())
      if (gelijkeWaarde(buur, m)) uit.push(`instelling ${i.naam}: de ${k === 0 ? 'lage' : 'hoge'} buur ${JSON.stringify(buur)} valt na afronding samen met het midden${h.variant ? ' (voorwaarde 1 van een variant is dan nee)' : ''}`);
  }
  return uit;
}

// De instellingen van paragraaf 7 van het contract, per hypothese: naam, soort, midden en de twee
// buren. Een hypothese H1 tot en met H8 heeft precies deze instellingen (zelfde namen, soort, midden en
// buren; de volgorde telt niet). Een percentage staat als fractie.
type Rij = readonly [string, InstellingSoort, Waarde, Waarde, Waarde];
const PAR7: Readonly<Record<string, readonly Rij[]>> = {
  H1: [['BTC-deel', 'procent', 0.6, 0.42, 0.84]],
  H2: [['marge', 'procent', 0.03, 0.02, 0.04], ['gemiddelden', 'aantal', [50, 100, 200], [35, 70, 140], [70, 140, 280]], ['tenMinste', 'aantal', 2, 1, 3]],
  H3: [['dagen', 'aantal', [20, 50, 100], [14, 35, 70], [28, 70, 140]]],
  H4: [['band', 'procent', 0.4, 0.28, 0.56]],
  H5: [['coins', 'aantal', 40, 28, 56], ['dagen', 'aantal', 90, 63, 126]],
  H6: [['coins', 'aantal', 5, 4, 7], ['dagen', 'aantal', 90, 63, 126]],
  H7: [['bovengrens', 'procent', 0.35, 0.25, 0.49]],
  H8: [['rem', 'procent', 0.25, 0.18, 0.35]],
};
export const PARAGRAAF7: Readonly<Record<string, readonly Instelling[]>> = Object.fromEntries(Object.entries(PAR7).map(([id, rijen]) =>
  [id, rijen.map(([naam, soort, midden, b0, b1]) => ({ naam, soort, midden, buren: [b0, b1] as const }))]));
// De afwijkingen van een hypothese H1 tot en met H8 van de tabel; leeg is goed. Een variant (id op 'v')
// wordt hier niet getoetst: die controleert controleerVariant tegen haar ouder.
export function paragraaf7Fouten(h: Hypothese): string[] {
  const tabel = PARAGRAAF7[h.id];
  if (!tabel) return h.id.endsWith('v') ? [] : [`${h.id} staat niet in paragraaf 7`];
  const uit: string[] = [];
  const eigen = new Map(h.instellingen.map(i => [i.naam, i]));
  if (h.instellingen.length !== tabel.length) uit.push(`${h.id} heeft ${h.instellingen.length} instelling(en), paragraaf 7 noemt er ${tabel.length} (${tabel.map(i => i.naam).join(', ')})`);
  for (const t of tabel) {
    const i = eigen.get(t.naam);
    if (!i) { uit.push(`${h.id}: instelling ${t.naam} ontbreekt (paragraaf 7)`); continue; }
    if (i.soort !== t.soort || !gelijkeWaarde(i.midden, t.midden) || !gelijkeWaarde(i.buren, t.buren))
      uit.push(`${h.id}: instelling ${t.naam} is ${i.soort} ${JSON.stringify(i.midden)} met buren ${JSON.stringify(i.buren)}, paragraaf 7 zegt ${t.soort} ${JSON.stringify(t.midden)} met buren ${JSON.stringify(t.buren)}`);
  }
  for (const n of eigen.keys()) if (!tabel.some(t => t.naam === n)) uit.push(`${h.id}: instelling ${n} staat niet in paragraaf 7`);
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
// Twee dagreeksen bit voor bit gelijk (Object.is per dag).
export const bitGelijk = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((x, k) => Object.is(x, b[k]));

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

// Bijdrage per coin in geld (contract eis d): per positie stuks x prijs x (1 - kosten) - bedrag. Een
// positie die na de laatste dag nog in de open posities van de simulator staat (`open`) telt tegen
// `laatste`, het slot van de laatste dag t/m de einddatum waarop hij een candle had; elke andere
// tegen haar uitprijs. Met `tot` = de einddatum is `open` op de echte sets nooit waar (zelftoets).
export function bijdragePerCoin(posities: readonly PositieUit[], kosten: number): Map<string, number> {
  const m = new Map<string, number>();
  for (const p of posities) {
    const prijs = p.open ? p.laatste : p.uitPrijs;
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
  // Eis i (contract paragraaf 5): op de HOLDOUT met delisting op -90%, de kampioen uit de bevroren
  // holdoutreeks met die regel.
  delisting: { uitdager: readonly number[]; kampioen: readonly number[] };
  K: number;
  controle?: { vraag: string };
}
export interface EisUitslag { ja: boolean; getal: number; [k: string]: unknown }
export type Uitkomst = 'verworpen' | 'kandidaat' | 'bewezen' | 'gemeten';
export interface Beoordeling {
  hoofdgetal: number;
  hoofdgetal2020: number;                 // over 1 jan 2020 t/m de einddatum (ter informatie)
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

  // f: elke buur hoofdgetal > 0, het laagste minstens de helft van het midden, en geen buur met een
  // dagreeks die bit voor bit gelijk is aan die van het midden (de instelling doet dan niets). Geen
  // getalsinstellingen: ja (contract eis f en lezing 14).
  const burenHg = x.buren.map(bu => ({ naam: bu.naam, welke: bu.welke, waarde: bu.waarde, hoofdgetal: hoofdgetal(bu.vermogen, x.kampioen), gelijkAanMidden: bitGelijk(bu.vermogen, x.uitdager) }));
  const verwacht = x.instellingen.length * 2;
  if (x.buren.length !== verwacht) throw new Error(`beoordeel(): ${x.buren.length} buren voor ${x.instellingen.length} instellingen`);
  const laagste = burenHg.length ? Math.min(...burenHg.map(z => z.hoofdgetal)) : NaN;
  const doetNiets = burenHg.filter(z => z.gelijkAanMidden).map(z => `${z.naam}=${JSON.stringify(z.waarde)}`);
  const fJa = burenHg.every(z => z.hoofdgetal > 0) && (burenHg.length === 0 || laagste >= 0.5 * hg) && doetNiets.length === 0;
  const f: EisUitslag = { ja: fJa, getal: laagste, midden: hg, buren: burenHg, geenInstellingen: burenHg.length === 0, gelijkAanMidden: doetNiets };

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
  const fBuren = (E.f.buren as { naam: string; waarde: Waarde; hoofdgetal: number; gelijkAanMidden: boolean }[])
    .map(z => `${z.naam}=${JSON.stringify(z.waarde)}: ${fmt(z.hoofdgetal)}${z.gelijkAanMidden ? ' (bit voor bit gelijk aan het midden)' : ''}`).join('; ');
  return [
    `hoofdgetal ${fmt(b.hoofdgetal)} per dag; over 1 jan 2020 t/m de einddatum ${fmt(b.hoofdgetal2020)}`,
    `a  ${jn(E.a.ja)} aantal ${E.a.aantal} van ${BOOTSTRAP.trekkingen}, p ${E.a.pTekst}; a-K (K = ${b.K}) ${E.a.aK ? 'ja' : 'nee'}, a-0,05 ${E.a.a005 ? 'ja' : 'nee'}`,
    `b  ${jn(E.b.ja)} bear: uitdager ${fmt(E.b.bearUitdager as number)}, kampioen ${fmt(E.b.bearKampioen as number)}; bull: uitdager ${fmt(E.b.bullUitdager as number)}, kampioen ${fmt(E.b.bullKampioen as number)}`,
    `c  ${jn(E.c.ja)} som van g vanaf 2023: uitdager ${fmt(E.c.uitdager as number)}, kampioen ${fmt(E.c.kampioen as number)}`,
    `d  ${jn(E.d.ja)} d(1) zonder ${E.d.besteJaar}: ${fmt(E.d.d1 as number)}; d(2) zonder ${(E.d.coins as string[]).join(', ') || 'geen coins'}: ${fmt(E.d.d2 as number)}`,
    `e  ${jn(E.e.ja)} terugval uitdager ${pc(E.e.getal)}, kampioen ${pc(E.e.kampioen as number)}, BTC houden ${pc(E.e.btcHouden as number)}, grens ${pc(E.e.grens as number)}`,
    `f  ${jn(E.f.ja)} ${E.f.geenInstellingen ? 'geen getalsinstellingen, dus geen buren' : `laagste buur ${fmt(E.f.getal)}, midden ${fmt(E.f.midden as number)}; ${fBuren}`}`,
    `g  ${jn(E.g.ja)} ${E.g.getal} trades`,
    `h  ${jn(E.h.ja)} hoofdgetal op de holdout ${fmt(E.h.getal)}`,
    `i  ${jn(E.i.ja)} hoofdgetal op de holdout met delisting op -90% ${fmt(E.i.getal)}`,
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

// De getallen in een tekst, met een komma of punt als decimaalteken ("0,97" en "0.97" zijn 0,97;
// "EMA200" is 200). Een getal met een procentteken erachter is een percentage en staat als fractie,
// zoals een instelling van soort procent: "3%" is 0,03 en "8%" is 0,08 (deling door 100 geeft hetzelfde
// getal als de tekst "0.08").
export function getallenIn(tekst: string): number[] {
  return [...tekst.matchAll(/(\d+(?:[.,]\d+)?)(\s*%)?/g)].map(m => { const x = Number(m[1].replace(',', '.')); return m[2] ? x / 100 : x; });
}
// Twee teksten die alleen in hun getallen verschillen ("EMA200" en "EMA150").
export const alleenGetallenAnders = (a: string, b: string) => a.replace(/\d+(?:[.,]\d+)?/g, '#') === b.replace(/\d+(?:[.,]\d+)?/g, '#');

// Een rijtje dat met één factor verschuift (paragraaf 6): er is een factor f met
// rondAf(ouder[k] x f) = nieuw[k] voor elk element. Halven omhoog: rondAf(y) = n precies als
// n - 0,5 <= y < n + 0,5 (in de eenheid van de soort), dus f ligt per element in
// [(n - 0,5) / o, (n + 0,5) / o); de doorsnede moet niet leeg zijn, en het midden ervan wordt
// daarna nog met rondAf nagerekend.
export function eenFactor(ouder: readonly number[], nieuw: readonly number[], soort: InstellingSoort): { ok: boolean; factor?: number; reden?: string } {
  if (ouder.length !== nieuw.length) return { ok: false, reden: `het rijtje heeft ${nieuw.length} elementen, de ouder ${ouder.length}` };
  const e = EENHEID[soort];
  let lo = -Infinity, hi = Infinity;
  for (let k = 0; k < ouder.length; k++) {
    const o = ouder[k] * e, n = Number((nieuw[k] * e).toPrecision(12));
    if (!(o > 0)) return { ok: false, reden: `element ${k + 1} van de ouder is niet positief` };
    if (!Number.isInteger(n)) return { ok: false, reden: `element ${k + 1} (${nieuw[k]}) is niet afgerond zoals eis f (${soort})` };
    lo = Math.max(lo, (n - 0.5) / o); hi = Math.min(hi, (n + 0.5) / o);
  }
  if (!(lo < hi)) return { ok: false, reden: 'er is geen factor waarmee elk element van de ouder, afgerond zoals eis f, het nieuwe element geeft' };
  const f = (lo + hi) / 2;
  if (!ouder.every((o, k) => rondAf(o * f, soort) === rondAf(nieuw[k], soort))) return { ok: false, reden: `de factor ${f} geeft na afronding niet het nieuwe rijtje` };
  return { ok: true, factor: f };
}

// Controleert wat mechanisch te controleren is en gooit anders een fout met de reden. `ouder` is de
// definitie uit een baanbestand (undefined als hij niet bestaat), `ouderUitslag` zijn uitslagbestand,
// `regelAlinea` de regel-alinea van de ouder in paragraaf 7 van het contract (voor de getallen die al
// in de regel staan). Een vast getal krijgt altijd buren op 0,7x en 1,4x en eis f (besluit van Thom,
// paragraaf 14 punt 4).
export function controleerVariant(h: Hypothese, ouder: Hypothese | undefined, ouderUitslag: UitslagBestand | undefined, regelAlinea: string | undefined): void {
  const v = h.variant;
  if (!v) return;
  const nee = (r: string): never => { throw new Error(`Variant ${h.id} geweigerd: ${r}`); };
  if (v.variantVan.endsWith('v')) nee(`${v.variantVan} is zelf een variant, en een variant krijgt geen variant`);
  if (h.id !== `${v.variantVan}v`) nee(`het id van een variant is het id van de ouder met een 'v' (${v.variantVan}v), niet ${h.id}`);
  if (v.variantVan === 'H6') nee('H6 is een controle, kan niet verworpen worden en krijgt geen variant (paragraaf 9)');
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
  // Lezing 16: eis a staat als nee zodra a-K niet klopt, maar mag alleen genoemd worden als a-0,05 niet
  // klopte of het hoofdgetal niet groter dan 0 was.
  if (v.faaleis === 'a' && fe.a005 === true && ou.beoordeling.hoofdgetal > 0)
    nee(`eis a mag alleen genoemd worden als a-0,05 niet klopte of het hoofdgetal niet groter dan 0 was; bij ${v.variantVan} klopte a-0,05 en was het hoofdgetal positief (lezing 16)`);
  if (!v.faalzin.trim()) nee('de zin over het gemeten getal van de faaleis ontbreekt');
  const { voorwaarde1, voorwaarde2, voorwaarde3 } = v.aftekening;
  if (!(voorwaarde1 && voorwaarde2 && voorwaarde3)) nee(`niet alle drie de voorwaarden zijn met ja afgetekend (1: ${voorwaarde1 ? 'ja' : 'nee'}, 2: ${voorwaarde2 ? 'ja' : 'nee'}, 3: ${voorwaarde3 ? 'ja' : 'nee'})`);
  if (gelijkeWaarde(v.wijziging.was, v.wijziging.wordt)) nee('de wijziging verandert niets (was en wordt zijn gelijk)');

  // Gemeten = de instellingen in het uitslagbestand van de ouder (midden en buren).
  const gemeten = new Map(ou.instellingen.map(i => [i.naam, i]));
  const eigen = new Map(h.instellingen.map(i => [i.naam, i]));
  const ongewijzigd = (naam: string) => {
    const a = eigen.get(naam), b = gemeten.get(naam);
    return !!a && !!b && gelijkeWaarde(a.midden, b.midden) && gelijkeWaarde(a.buren, b.buren) && a.soort === b.soort;
  };
  for (const naam of gemeten.keys()) if (!eigen.has(naam)) nee(`instelling ${naam} van de ouder ontbreekt`);
  const nieuw = [...eigen.keys()].filter(n => !gemeten.has(n));
  const w = v.wijziging;
  const regelGetallen = regelAlinea === undefined ? undefined : getallenIn(regelAlinea);

  if (w.soort === 'instelling') {
    if (nieuw.length) nee(`nieuwe instelling(en) ${nieuw.join(', ')}; een variant voegt geen instelling toe`);
    const o = gemeten.get(w.onderdeel), e = eigen.get(w.onderdeel);
    if (!o || !e) nee(`${w.onderdeel} is geen instelling van ${v.variantVan}`);
    for (const naam of gemeten.keys()) if (naam !== w.onderdeel && !ongewijzigd(naam)) nee(`instelling ${naam} wijkt af van de ouder; een variant wijzigt precies één onderdeel`);
    if (!gelijkeWaarde(w.was, o!.midden)) nee(`"was" (${JSON.stringify(w.was)}) is niet het midden van de ouder (${JSON.stringify(o!.midden)})`);
    if (!gelijkeWaarde(w.wordt, e!.midden)) nee(`"wordt" (${JSON.stringify(w.wordt)}) is niet het midden van de variant (${JSON.stringify(e!.midden)})`);
    if (o!.soort !== e!.soort) nee(`instelling ${w.onderdeel} wisselt van soort (${o!.soort} naar ${e!.soort})`);
    // Een rijtje houdt zijn aantal elementen en verschuift met één factor.
    if (typeof o!.midden !== 'number') {
      if (typeof e!.midden === 'number') nee(`instelling ${w.onderdeel} is bij de ouder een rijtje en bij de variant één getal`);
      const r = eenFactor(o!.midden, e!.midden as readonly number[], e!.soort);
      if (!r.ok) nee(`het rijtje ${w.onderdeel} verschuift niet met één factor: ${r.reden}`);
    } else if (typeof e!.midden !== 'number') nee(`instelling ${w.onderdeel} is bij de ouder één getal en bij de variant een rijtje`);
    // Voorwaarde 2: het nieuwe midden, afgerond zoals eis f, is geen gemeten midden of buur.
    const nieuwM = rondAfWaarde(e!.midden, e!.soort);
    for (const m of [o!.midden, ...o!.buren]) if (gelijkeWaarde(nieuwM, rondAfWaarde(m, o!.soort))) nee(`het nieuwe midden ${JSON.stringify(e!.midden)} is na afronding ${JSON.stringify(nieuwM)}, al gemeten bij ${v.variantVan}`);
  } else if (w.soort === 'regelonderdeel') {
    if (typeof w.was !== 'string' || typeof w.wordt !== 'string') nee('een regelonderdeel is een tekst (was en wordt)');
    if (alleenGetallenAnders(w.was as string, w.wordt as string)) nee(`"${w.was}" en "${w.wordt}" verschillen alleen in een getal: dat is een vast getal, geen regelonderdeel`);
    for (const naam of gemeten.keys()) if (!ongewijzigd(naam)) nee(`instelling ${naam} wijkt af van de ouder; een variant wijzigt precies één onderdeel`);
    if (!regelGetallen) nee(`de regel-alinea van ${v.variantVan} is niet gevonden`);
    // Paragraaf 6: een getal in de gewijzigde voorwaarde dat niet in de regel stond, is een vast getal
    // met buren en eis f. Dan staat er voor elk zo'n getal een nieuwe instelling met dat getal als
    // midden (soort en buren, die burenFouten en verwachteBuren nakijken); geen andere nieuwe instelling.
    const vreemd = [...new Set(getallenIn(w.wordt as string).filter(x => !regelGetallen!.includes(x)))];
    for (const x of vreemd) {
      const bij = nieuw.filter(n => eigen.get(n)!.midden === x);
      if (bij.length !== 1) nee(`de gewijzigde voorwaarde bevat ${x}, dat niet in de regel van ${v.variantVan} stond, ${bij.length ? 'met meer dan één' : 'zonder'} nieuwe instelling met dat midden: een nieuw getal is een vast getal met buren en eis f (paragraaf 6)`);
      const e = eigen.get(bij[0])!;
      const [b0, b1] = verwachteBuren(e);
      if (!gelijkeWaarde(e.buren[0], b0) || !gelijkeWaarde(e.buren[1], b1)) nee(`de buren van ${e.naam} zijn ${JSON.stringify(e.buren)}, eis f rekent ${JSON.stringify([b0, b1])} (0,7x en 1,4x, afgerond)`);
    }
    const zonderGetal = nieuw.filter(n => !vreemd.includes(eigen.get(n)!.midden as number));
    if (zonderGetal.length) nee(`nieuwe instelling(en) ${zonderGetal.join(', ')} zonder nieuw getal in de gewijzigde voorwaarde; een variant voegt geen instelling toe`);
  } else {
    // Een vast getal: het staat als enige nieuwe instelling erbij, met dezelfde naam, midden gelijk
    // aan "wordt" en de buren op 0,7x en 1,4x zoals eis f ze afrondt (die controleert burenFouten).
    if (typeof w.wordt !== 'number' || typeof w.was !== 'number') nee('een vast getal is één getal');
    if (!regelGetallen) nee(`de regel-alinea van ${v.variantVan} is niet gevonden`);
    if (!regelGetallen!.includes(w.was as number)) nee(`"was" (${w.was}) staat niet als getal in de regel van ${v.variantVan}`);
    for (const naam of gemeten.keys()) if (!ongewijzigd(naam)) nee(`instelling ${naam} wijkt af van de ouder; een variant wijzigt precies één onderdeel`);
    if (nieuw.length !== 1 || nieuw[0] !== w.onderdeel) nee(`het gewijzigde vaste getal ${w.onderdeel} moet als enige nieuwe instelling met zijn twee buren staan; nieuw: ${nieuw.join(', ') || 'geen'}`);
    const e = eigen.get(w.onderdeel)!;
    if (!gelijkeWaarde(e.midden, w.wordt)) nee(`het midden van ${w.onderdeel} (${JSON.stringify(e.midden)}) is niet "wordt" (${w.wordt})`);
    const [b0, b1] = verwachteBuren(e);
    if (!gelijkeWaarde(e.buren[0], b0) || !gelijkeWaarde(e.buren[1], b1)) nee(`de buren van ${w.onderdeel} zijn ${JSON.stringify(e.buren)}, eis f rekent ${JSON.stringify([b0, b1])} (0,7x en 1,4x, afgerond)`);
  }
}
