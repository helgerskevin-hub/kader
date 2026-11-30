// Het gedeelde loopscript van de verbeterloop van het Markt-algoritme (docs/algoritme-loop-plan.md,
// paragraaf 3 en 8). Wordt in stap 0 bevroren, samen met beoordeel.ts. Hier staan:
//   - datavastheid: de vaste einddatum, het manifest (SHA-256 per databestand) en de controle
//     daartegen, en het kopiëren van de vaste data naar een andere worktree;
//   - het laden van de sets (alle met `tot` = de einddatum) en de periode;
//   - de portefeuillesimulator met de haken waar een hypothese (H1 tot en met H8) op aansluit;
//   - het type van een hypothese, dat de baanbestanden gebruiken;
//   - de zelftoets en de commando's.
//
// Gebruik (vanuit app/):
//   npx tsx scripts/loop/loop.ts manifest [--data <map>] [--uit <bestand>] [--overschrijf]
//   npx tsx scripts/loop/loop.ts controleer [--data <map>] [--manifest <bestand>]
//   npx tsx scripts/loop/loop.ts kopieer-data [--van <map>] [--naar <map>] [--manifest <bestand>]
//   npx tsx scripts/loop/loop.ts zelftoets
//
// Het harnas (meting-algoritme.ts en meting-kansen.ts) leest bij het importeren al marktdata. Het wordt
// daarom pas geladen (laadHarnas) nadat de data tegen het manifest is gecontroleerd; de commando's
// voor het manifest en het kopiëren werken ook zonder data.

import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { KLIMAAT_UNIVERSUM, STANDAARD_UNIVERSUM } from '../../src/engine/analyzer';
import { ema } from '../../src/engine/indicators';
import type { Candle } from '../../src/engine/types';
import type { Bar, Coin, Curve, ReparatieSoort, Strategie, Trade, Uitstap } from '../meting-algoritme';

const HIER = dirname(fileURLToPath(import.meta.url));
const DAG_MS = 86_400_000;
const datumVan = (t: number | undefined) => new Date(t as number).toISOString().slice(0, 10);

// --- datavastheid -----------------------------------------------------------------------------

// De laatste dag waarop BTC in data/historie/ een candle had bij het vastleggen (contract paragraaf 4).
export const EINDDATUM = '2026-11-29';
// De eerste dag van de periode: vanaf dan is de poort te bepalen (contract paragraaf 4).
export const EERSTE_DAG = '2019-11-15';
export const DATA_ROOT = join(HIER, '..', '..', '..', 'data');
export const MANIFEST = join(HIER, 'data-manifest.json');
// De vaste kopie buiten de worktrees, waar kopieer-data standaard uit leest.
export const VASTE_DATA = '/home/thom/dev/Kader-loop-data';
const SETMAPPEN = ['historie', 'holdout'] as const;

export interface Manifest { einddatum: string; aantal: number; bestanden: Record<string, { sha256: string; grootte: number }> }

export class DataFout extends Error {}

const sha256 = (buf: Buffer | string) => createHash('sha256').update(buf).digest('hex');

// Alle bestanden onder historie/ en holdout/, als 'historie/BTC.json'. Een submap is een fout.
function bestandenIn(root: string): string[] {
  const uit: string[] = [];
  for (const m of SETMAPPEN) {
    const map = join(root, m);
    if (!existsSync(map)) continue;
    for (const e of readdirSync(map, { withFileTypes: true })) {
      if (!e.isFile()) throw new DataFout(`${m}/${e.name} is geen gewoon bestand`);
      uit.push(`${m}/${e.name}`);
    }
  }
  return uit.sort();
}

export function leesManifest(pad = MANIFEST): Manifest {
  if (!existsSync(pad)) throw new DataFout(`Geen manifest op ${pad}. Maak hem met het commando manifest.`);
  return JSON.parse(readFileSync(pad, 'utf8')) as Manifest;
}

// Per bestand van een set: de laatste dag met een candle, of null bij een leeg bestand. Bestanden
// die met '_' beginnen (_fng.json, _verslag.json) zijn geen candles en tellen hier niet mee.
interface Einde { bestand: string; laatste: string | null; naEinde: number }
function eindesVan(root: string, m: string, eind: string): Einde[] {
  const map = join(root, m);
  return readdirSync(map).filter(x => x.endsWith('.json') && !x.startsWith('_')).sort().map(x => {
    const c = JSON.parse(readFileSync(join(map, x), 'utf8')) as Candle[];
    let max = -Infinity, naEinde = 0;
    for (const k of c) { max = Math.max(max, k.tijd as number); if (datumVan(k.tijd) > eind) naEinde++; }
    return { bestand: `${m}/${x}`, laatste: c.length ? datumVan(max) : null, naEinde };
  });
}

// De controles op de einddatum (reviewbevinding bij fase 2): de laatste BTC-dag is de einddatum, geen
// bestand heeft een candle na de einddatum, en de meest voorkomende laatste dag van de holdout is de
// einddatum. Geeft de regels voor het scherm terug en de fouten.
function controleerEinde(root: string, eind: string): { regels: string[]; fouten: string[] } {
  const regels: string[] = [], fouten: string[] = [];
  for (const m of SETMAPPEN) {
    const eindes = eindesVan(root, m, eind);
    const tel = { op: 0, kort: 0, weg: 0, leeg: 0, na: 0 };
    for (const e of eindes) {
      if (e.naEinde > 0) { tel.na++; fouten.push(`${e.bestand} heeft ${e.naEinde} candle(s) na de einddatum ${eind}`); }
      if (e.laatste === null) { tel.leeg++; continue; }
      const dagen = (Date.parse(eind) - Date.parse(e.laatste)) / DAG_MS;
      if (dagen === 0) tel.op++; else if (dagen > 0 && dagen <= 3) tel.kort++; else if (dagen > 3) tel.weg++;
    }
    regels.push(`${m}: ${eindes.length} coinbestanden; laatste candle op de einddatum ${tel.op}, 1 tot 3 dagen ervoor ${tel.kort}, `
      + `meer dan 3 dagen ervoor ${tel.weg}, leeg ${tel.leeg}, met een candle na de einddatum ${tel.na}`);
    if (m === 'historie') {
      const btc = eindes.find(e => e.bestand === 'historie/BTC.json');
      if (!btc) fouten.push('historie/BTC.json ontbreekt');
      else if (btc.laatste !== eind) fouten.push(`de laatste BTC-dag is ${btc.laatste}, niet de einddatum ${eind}`);
    }
    if (m === 'holdout') {
      const freq = new Map<string, number>();
      for (const e of eindes) if (e.laatste) freq.set(e.laatste, (freq.get(e.laatste) ?? 0) + 1);
      // Bij gelijke aantallen telt de vroegste dag, zodat een gelijkspel nooit stil goedkeurt.
      const top = [...freq].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0];
      if (!top || top[0] !== eind) fouten.push(`de meest voorkomende laatste dag van de holdout is ${top ? `${top[0]} (${top[1]} bestanden)` : 'er niet'}, niet de einddatum ${eind}`);
      else regels.push(`holdout: meest voorkomende laatste dag ${top[0]} (${top[1]} bestanden)`);
    }
  }
  return { regels, fouten };
}

export function maakManifest(root = DATA_ROOT): Manifest {
  const { fouten } = controleerEinde(root, EINDDATUM);
  if (fouten.length) throw new DataFout(`Geen manifest gemaakt:\n  ${fouten.join('\n  ')}`);
  const bestanden: Manifest['bestanden'] = {};
  for (const b of bestandenIn(root)) {
    const buf = readFileSync(join(root, b));
    bestanden[b] = { sha256: sha256(buf), grootte: buf.length };
  }
  return { einddatum: EINDDATUM, aantal: Object.keys(bestanden).length, bestanden };
}

// De controle vóór elke run, zelftoets en bevriezing: elk bestand gelijk aan het manifest (geen
// extra, geen ontbrekend, geen afwijkende hash of grootte), de einddatum van het manifest is de vaste
// einddatum, en de controles op de einddatum. Gooit een DataFout met alle afwijkingen; geeft anders
// de regels voor het scherm terug.
export function controleerData(root = DATA_ROOT, manifestPad = MANIFEST): string[] {
  const m = leesManifest(manifestPad);
  const fouten: string[] = [];
  if (m.einddatum !== EINDDATUM) fouten.push(`het manifest heeft einddatum ${m.einddatum}, het script ${EINDDATUM}`);
  const aanwezig = bestandenIn(root);
  const verwacht = Object.keys(m.bestanden).sort();
  if (m.aantal !== verwacht.length) fouten.push(`het manifest noemt ${m.aantal} bestanden maar bevat er ${verwacht.length}`);
  const inData = new Set(aanwezig);
  for (const b of verwacht) if (!inData.has(b)) fouten.push(`${b} ontbreekt`);
  for (const b of aanwezig) {
    const v = m.bestanden[b];
    if (!v) { fouten.push(`${b} staat niet in het manifest (extra bestand)`); continue; }
    const buf = readFileSync(join(root, b));
    if (buf.length !== v.grootte || sha256(buf) !== v.sha256) fouten.push(`${b} wijkt af van het manifest`);
  }
  // De einddatumcontroles alleen op data die met het manifest klopt: anders zeggen ze niets.
  const einde = fouten.length ? { regels: [], fouten: [] } : controleerEinde(root, EINDDATUM);
  fouten.push(...einde.fouten);
  if (fouten.length) {
    const toon = fouten.slice(0, 30);
    throw new DataFout(`Data in ${root} klopt niet met het manifest ${manifestPad} (${fouten.length} afwijking(en)):\n  ${toon.join('\n  ')}${fouten.length > toon.length ? `\n  ... en ${fouten.length - toon.length} meer` : ''}`);
  }
  return [
    `Data: ${root}`,
    `Manifest: ${manifestPad}, sha256 ${sha256(readFileSync(manifestPad))}`,
    `Bestanden: ${aanwezig.length} van ${verwacht.length} gelijk aan het manifest (SHA-256 en grootte). Einddatum ${EINDDATUM}.`,
    ...einde.regels,
  ];
}

// Een andere worktree komt aan dezelfde data door hem uit de vaste kopie te kopiëren, niet door
// opnieuw op te halen (dat geeft andere data). Eerst de bron tegen het manifest, dan kopiëren naar
// een lege doelmap, dan het doel opnieuw controleren.
export function kopieerData(van = VASTE_DATA, naar = DATA_ROOT, manifestPad = MANIFEST, print = console.log): void {
  print(`Bron controleren: ${van}`);
  for (const r of controleerData(van, manifestPad)) print(`  ${r}`);
  for (const m of SETMAPPEN) {
    const map = join(naar, m);
    if (existsSync(map) && readdirSync(map).length > 0) throw new DataFout(`${map} bestaat al en is niet leeg; kopieer alleen naar een lege map`);
  }
  const m = leesManifest(manifestPad);
  for (const b of Object.keys(m.bestanden).sort()) {
    mkdirSync(dirname(join(naar, b)), { recursive: true });
    copyFileSync(join(van, b), join(naar, b));
  }
  print(`${Object.keys(m.bestanden).length} bestanden gekopieerd naar ${naar}. Doel controleren:`);
  for (const r of controleerData(naar, manifestPad)) print(`  ${r}`);
}

// --- het harnas laden -------------------------------------------------------------------------

type MA = typeof import('../meting-algoritme');
type MK = typeof import('../meting-kansen');
let harnas: { ma: MA; mk: MK } | undefined;

// Controleert de data en laadt daarna pas meting-algoritme.ts en meting-kansen.ts (die bij het
// importeren data lezen). Geeft de regels van de datacontrole terug. Een tweede aanroep laadt niets opnieuw.
export async function laadHarnas(print = console.log): Promise<{ ma: MA; mk: MK }> {
  if (harnas) return harnas;
  for (const r of controleerData()) print(r);
  const ma = await import('../meting-algoritme');
  const mk = await import('../meting-kansen');
  harnas = { ma, mk };
  return harnas;
}
function H(): { ma: MA; mk: MK } {
  if (!harnas) throw new Error('Het harnas is niet geladen: roep eerst laadHarnas() aan');
  return harnas;
}

// --- sets en periode --------------------------------------------------------------------------

export const ANDERE_91 = STANDAARD_UNIVERSUM.filter(s => !KLIMAAT_UNIVERSUM.includes(s));

// De marktgegevens die een hypothese naast de handelset mag lezen, op de hoofdset bepaald (ook als
// er op de holdout gehandeld wordt): BTC en de twee delen van de kampioenpoort.
export interface Markt { btc: Coin; btc50: (d: string) => boolean; breedteStijgt: (d: string) => boolean }

export interface Sets { set57: Coin[]; set148: Coin[]; holdout: Coin[]; btc: Coin; datums: string[]; markt: Markt }

// Alle sets met `tot` = de einddatum (gekozen lezing 15). De 148 zoals onderdeel `lat`: eerst de 57,
// dan de andere 91 van STANDAARD_UNIVERSUM.
export function laadSets(): Sets {
  const { ma, mk } = H();
  const set57 = ma.laadSet(ma.MAP_57, KLIMAAT_UNIVERSUM, EINDDATUM);
  const set148 = [...set57, ...ma.laadSet(ma.MAP_57, ANDERE_91, EINDDATUM)];
  const holdout = ma.laadSet(ma.MAP_HOLDOUT, undefined, EINDDATUM);
  const btc = set57.find(c => c.sym === 'BTC');
  if (!btc) throw new Error('Geen BTC in de 57');
  const datums = btc.datum.filter(mk.poortBekend);
  if (datums[0] !== EERSTE_DAG || datums[datums.length - 1] !== EINDDATUM)
    throw new Error(`De periode loopt van ${datums[0]} t/m ${datums[datums.length - 1]}, verwacht ${EERSTE_DAG} t/m ${EINDDATUM}`);
  return { set57, set148, holdout, btc, datums, markt: bouwMarkt(btc) };
}

// De twee delen van poortOpen() uit meting-kansen.ts, op dezelfde manier uit de ruwe bestanden van
// de 57 berekend (dat bestand exporteert ze niet los). De zelftoets controleert dat
// btc50(d) && breedteStijgt(d) op elke BTC-dag gelijk is aan poortOpen(d).
function bouwMarkt(btc: Coin): Markt {
  const { ma } = H();
  const tel: Record<string, { boven: number; totaal: number }> = {};
  const btc50 = new Set<string>();
  for (const s of KLIMAAT_UNIVERSUM) {
    const pad = join(ma.MAP_57, `${s}.json`);
    if (!existsSync(pad)) continue;
    const c = (JSON.parse(readFileSync(pad, 'utf8')) as Candle[]).filter(x => datumVan(x.tijd) <= EINDDATUM);
    const e50 = ema(c.map(x => x.close), 50);
    for (let i = 50; i < c.length; i++) {
      const d = datumVan(c[i].tijd);
      const t = (tel[d] ??= { boven: 0, totaal: 0 });
      t.totaal++;
      if (c[i].close > e50[i]) t.boven++;
      if (s === 'BTC' && c[i].close > e50[i]) btc50.add(d);
    }
  }
  const breedte: Record<string, number> = {};
  for (const [d, t] of Object.entries(tel)) if (t.totaal >= 20) breedte[d] = t.boven / t.totaal;
  const dagen = Object.keys(breedte).sort();
  const stijgt = new Set<string>();
  for (let i = 20; i < dagen.length; i++) if (breedte[dagen[i]] > breedte[dagen[i - 20]]) stijgt.add(dagen[i]);
  return { btc, btc50: d => btc50.has(d), breedteStijgt: d => stijgt.has(d) };
}

// De kampioen en Nu (contract paragraaf 2), met 1,5% per kant en de reparatie aan.
export const KOSTEN = 0.015;
export function kampioen(): Strategie {
  const { ma } = H();
  return { naam: 'Kampioen: regel C (I1 + U4, 5 plekken, rustig eerst)', instap: ma.INSTAPPEN.I1, uitstap: ma.UITSTAPPEN.U4, plekken: 5, rang: 'rustig', kosten: KOSTEN, reparatie: true };
}
export function nu(): Strategie {
  const { ma } = H();
  return { naam: 'Nu: I0 + U0, 10 plekken', instap: ma.INSTAPPEN.I0, uitstap: ma.UITSTAPPEN.U0, plekken: 10, kosten: KOSTEN, reparatie: true };
}
// De ijklijnen BTC houden en BTC boven EMA200, zoals eenMunt() ze rekent.
export function ijklijnen(sets: Sets): { btcHouden: Curve; btcBoven200: Curve } {
  const { ma, mk } = H();
  return { btcHouden: ma.eenMunt(sets.btc, () => true, sets.datums, KOSTEN), btcBoven200: ma.eenMunt(sets.btc, mk.btcBoven200, sets.datums, KOSTEN) };
}

// Wat een coin is voor eis d(2), de BTC-kern en het uitsluiten: het symbool vóór '#'.
export const coinVan = (sym: string) => sym.split('#')[0];

// --- de simulator -----------------------------------------------------------------------------
//
// simuleer() is portefeuille() uit meting-algoritme.ts in dezelfde rekenvolgorde, met haken. Zonder
// haken, zonder uitsluiten en zonder kern geeft hij elke dagwaarde bit voor bit gelijk aan
// portefeuille() (zelfcontrole e). Een dag k gaat zo:
//   open: 1. posities die volgens hun uitstap op deze open uitgaan (zoals portefeuille);
//         2. de poorthaak (één keer per dag), dan de daghaak: verkopen op deze open;
//         3. de kern: verkopen als hij uit moet, kopen als hij aan moet en niet belegd is;
//         4. nieuwe mandjeposities uit de kandidaten van de signaaldag (dag k-1), tot de plekken vol zijn;
//   slot: posities die op stop, doel, houdtijd of een reparatie-uitstap uitgaan; de rest tegen het slot.
// Elke haak krijgt een Blik: alleen data t/m het slot van dag k-1. Een uitstap is vooraf uitgerekend
// met handel() (zoals in portefeuille); een verkoop door een regel vervangt die uitstap door de open
// van de eerste candle van de coin op of na de beslisdag, als die eerder valt dan de eigen uitstap.

export type Herkomst = 'kern' | 'mandje';

// Een bar van de signaaldag zonder `instap` (dat is de open van de beslisdag).
export type BarBlik = Readonly<Omit<Bar, 'instap'>>;
export interface PositieBlik {
  readonly id: number; readonly coin: string; readonly herkomst: Herkomst; readonly deel: number; readonly delen: number;
  readonly inDatum: string; readonly instap: number; readonly bedrag: number; readonly stuks: number;
  readonly laatste: number;   // het slot waartegen hij na dag k-1 gewaardeerd stond
}
export interface Blik {
  readonly dag: number;          // k, de beslisdag (de open van datum)
  readonly datum: string;        // datums[k]: alleen de datum, geen data van die dag
  readonly signaaldag: string;   // datums[k-1]
  vermogen(): readonly number[];                       // slotvermogen van dag 0 t/m k-1
  poort(): boolean;              // de poort van de signaaldag (poorthaak, anders poortOpen); niet in de poorthaak zelf
  bars(): readonly BarBlik[];    // alle coins met een bar op de signaaldag, op de rangorde van de strategie (ook uitgesloten coins)
  standaard(): readonly BarBlik[];   // de bars die de instap van de strategie kiest, met poort(): de kandidaten zonder daghaak
  candles(sym: string, n?: number): readonly Candle[];   // candles van een coin uit de set t/m de signaaldag (de laatste n)
  aantalCandles(sym: string): number;                    // aantal candles van die coin t/m de signaaldag
  omzetMediaan(sym: string, dagen: number): number | null;   // mediaan van slot x volume over de laatste `dagen` candles t/m de signaaldag; null bij minder candles
  btcCandles(n?: number): readonly Candle[];             // BTC van de hoofdset t/m de signaaldag
  btcBoven200(): boolean; btc50(): boolean; breedteStijgt(): boolean;   // op de signaaldag
  posities(): readonly PositieBlik[];                    // open posities na het slot van dag k-1, elk deel apart
}
export interface DagBesluit {
  verkoop?: readonly number[];          // id's van posities die op deze open verkocht worden (alle delen)
  kandidaten?: readonly BarBlik[];      // nieuwe mandjeposities, in volgorde; weglaten = blik.standaard()
}
export interface Haken {
  // Andere poort: een fabriek die per run een verse toestand maakt. De functie wordt op elke dag
  // k >= 1 precies één keer aangeroepen, in volgorde, en geeft de poort van de signaaldag. Hij stuurt
  // alleen de instap (via standaard()), nooit een verkoop.
  poort?: () => (blik: Blik) => boolean;
  // Portefeuille-brede regels: een fabriek met eigen toestand, op elke dag k >= 1 één keer aangeroepen.
  dag?: () => (blik: Blik) => DagBesluit;
  // Het gewenste bedrag van een nieuwe mandjepositie (zonder haak: vermogen van gisteren / plekken).
  // Altijd begrensd door de kas. Een bedrag onder 1e-9 slaat de kandidaat over.
  bedrag?: (blik: Blik, kandidaat: BarBlik, lijst: readonly BarBlik[]) => number;
  // Deelposities: elke mandjepositie in zoveel gelijke delen, elk deel met een meelopende stop op het
  // laagste van zoveel dagen (inclusief de dag zelf). Vraagt een uitstap van soort 'low20'.
  delen?: readonly number[];
  // Een kern: `deel` van het vermogen van gisteren in de coin `sym` (een stuknaam uit de set) zolang
  // aan(blik) waar is, kopen en verkopen op de open. Geen stop en geen houdtijd.
  kern?: { readonly sym: string; readonly deel: number; aan: (blik: Blik) => boolean };
}
export interface SimOpties {
  haken?: Haken;
  // Coins (symbool vóór '#') die niet gekocht worden, voor elke herkomst (eis d(2)).
  uitgesloten?: ReadonlySet<string>;
  // De marktgegevens van de hoofdset voor btcCandles, btcBoven200, btc50 en breedteStijgt.
  markt?: Markt;
  // Waar de kern zijn coin zoekt; standaard de handelset.
  kernCoins?: readonly Coin[];
}
export interface PositieUit {
  id: number;                     // positie-id; de delen van één positie delen het id
  coin: string;                   // stuknaam (SYM of SYM#k); coinVan() geeft de coin voor eis d(2)
  herkomst: Herkomst;
  deel: number; delen: number;    // deel 1..delen; zonder deelposities 1 van 1
  bedrag: number;                 // wat bij instap uit de kas ging, inclusief instapkosten
  stuks: number;
  signaalDatum: string; inDatum: string; instap: number;
  uitDatum: string; uitPrijs: number;   // de uitstap zoals hij gold (bij `open`: zoals handel() hem na de periode zag)
  uitReden: 'uitstap' | 'regel';  // eigen uitstap, of verkocht door een regel (daghaak of kern)
  af: boolean; reparatie?: ReparatieSoort; delisting: boolean;
  // true: stond na de laatste dag nog in de open posities (contract eis d: dan telt `laatste`).
  open: boolean;
  laatste: number;                // het slot van de laatste dag t/m de einddatum waarop hij een candle had (Positie.laatste)
}
export interface SimUitkomst {
  datums: string[]; vermogen: number[]; belegd: number[];
  posities: PositieUit[];         // elk deel apart, in volgorde van instap
  trades: number;                 // geopende posities (id's): delen samen één, lopende en kernposities tellen mee
}

// De kern heeft geen stop (0), geen doel en geen houdtijd: hij gaat alleen uit door een regel, een
// reparatie-uitstap of het einde van de periode.
const KERN_UITSTAP: Uitstap = { naam: 'kern', soort: 'doel', maxDagen: Infinity, niveaus: () => ({ stop: 0, doel: Infinity }) };

// Index van de laatste candle met datum <= d (datums oplopend), of -1.
function tmIndex(datum: readonly string[], d: string): number {
  let lo = 0, hi = datum.length - 1, uit = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (datum[m] <= d) { uit = m; lo = m + 1; } else hi = m - 1; }
  return uit;
}
// Het laagste low van de laatste n candles, inclusief de candle zelf (zoals low20 in laadCoin).
function lowN(c: readonly Candle[], n: number): number[] {
  return c.map((_, i) => { let m = Infinity; for (let j = Math.max(0, i - n + 1); j <= i; j++) m = Math.min(m, c[j].low); return m; });
}
const bevroren = <T extends object>(x: T): T => Object.freeze(x);
const zonderInstap = (b: Bar): BarBlik => { const { instap: _weg, ...rest } = b; return bevroren(rest); };

export function simuleer(set: readonly Coin[], s: Strategie, datums: string[], opties: SimOpties = {}): SimUitkomst {
  const { ma, mk } = H();
  const haken = opties.haken ?? {};
  if (s.knipVerlies !== undefined) throw new Error('simuleer(): knipVerlies hoort bij meting R, niet bij de loop');
  if (s.delistingVerlies !== undefined && !s.reparatie) throw new Error(`Strategie "${s.naam}": delistingVerlies werkt alleen met reparatie aan`);
  if (s.delistingVerlies !== undefined && !(s.delistingVerlies >= 0 && s.delistingVerlies <= 1)) throw new Error(`Strategie "${s.naam}": delistingVerlies ${s.delistingVerlies} ligt buiten 0 tot 1`);
  if (haken.delen) {
    if (!haken.delen.length || haken.delen.some(n => !Number.isInteger(n) || n < 1)) throw new Error(`simuleer(): delen ${haken.delen} moeten hele getallen >= 1 zijn`);
    if (s.uitstap.soort !== 'low20') throw new Error(`simuleer(): delen vragen een uitstap van soort low20, niet ${s.uitstap.soort}`);
  }
  if (haken.kern && !(haken.kern.deel > 0 && haken.kern.deel <= 1)) throw new Error(`simuleer(): kerndeel ${haken.kern.deel} ligt niet in (0, 1]`);
  const kosten = s.kosten ?? mk.KOSTEN_ETORO, minStop = s.minStop ?? 0;
  const N = s.plekken ?? 10;
  const rang = ma.RANGORDES[s.rang ?? 'score'];
  const eind = datums[datums.length - 1];
  const index = new Map(datums.map((d, k) => [d, k]));
  const handelOpties = { reparatie: s.reparatie, delistingVerlies: s.delistingVerlies };
  const uit = opties.uitgesloten;
  const sorteer = (l: { coin: Coin; b: Bar }[]) => l.sort((x, y) => rang(y.b) - rang(x.b) || (x.b.sym < y.b.sym ? -1 : 1));
  // Signalen per dag, precies als portefeuille().
  const signalen = new Map<string, { coin: Coin; b: Bar }[]>();
  for (const coin of set) for (const b of coin.bars) {
    if (!index.has(b.datum) || !s.instap.kiest(b)) continue;
    (signalen.get(b.datum) ?? signalen.set(b.datum, []).get(b.datum)!).push({ coin, b });
  }
  for (const lijst of signalen.values()) sorteer(lijst);

  const metBlik = !!(haken.poort || haken.dag || haken.bedrag || haken.kern);
  // Alleen met haken: alle bars per dag (ongeacht de instap), voor bars() en een andere poort.
  const allePerDag = new Map<string, { coin: Coin; b: Bar }[]>();
  const perSym = new Map(set.map(c => [c.sym, c]));
  if (metBlik) {
    for (const coin of set) for (const b of coin.bars) {
      if (!index.has(b.datum)) continue;
      (allePerDag.get(b.datum) ?? allePerDag.set(b.datum, []).get(b.datum)!).push({ coin, b });
    }
    for (const lijst of allePerDag.values()) sorteer(lijst);
  }
  // Deelposities: per coin en aantal dagen een kopie van de coin met low20 vervangen door lowN.
  const deelCoins = new Map<Coin, Map<number, Coin>>();
  const deelCoin = (coin: Coin, n: number): Coin => {
    const m = deelCoins.get(coin) ?? deelCoins.set(coin, new Map()).get(coin)!;
    return m.get(n) ?? m.set(n, { ...coin, low20: lowN(coin.c, n) }).get(n)!;
  };

  interface Deel { sleutel: string; id: number; nr: number; delen: number; coin: Coin; t: Trade; stuks: number; laatste: number; herkomst: Herkomst; bedrag: number; regel: boolean }
  interface Pos { herkomst: Herkomst; sym: string; nogOpen: number; maxUitIdx: number }
  const open = new Map<string, Deel>();
  const posities = new Map<number, Pos>();
  const mandjeSyms = new Set<string>();
  let mandjeOpen = 0;
  const vrijNa = new Map<string, number>();
  const alleDelen: Deel[] = [];
  let kas = 1, volgendId = 1;
  const vermogen: number[] = [], belegd: number[] = [];
  const waarde = () => [...open.values()].reduce((x, p) => x + p.stuks * p.laatste, 0);
  const sluit = (p: Deel) => {
    kas += p.stuks * p.t.uitPrijs * (1 - kosten);
    open.delete(p.sleutel);
    const pos = posities.get(p.id)!;
    pos.nogOpen--; pos.maxUitIdx = Math.max(pos.maxUitIdx, p.t.uitIdx);
    if (pos.nogOpen === 0) {
      posities.delete(p.id);
      if (pos.herkomst === 'mandje') { mandjeSyms.delete(pos.sym); mandjeOpen--; }
      vrijNa.set(`${pos.herkomst}|${pos.sym}`, pos.maxUitIdx);
    }
  };
  // Verkopen door een regel op de open van dag d: op de open van de eerste candle van de coin op of na
  // d, als dat eerder is dan de eigen uitstap. Heeft het stuk geen candle meer, dan blijft de eigen
  // uitstap staan (gat-uitstap, delisting of doorlopend); een gat-uitstap is dan zelf de eerste open.
  const forceer = (p: Deel, d: string) => {
    const t = p.t, c = p.coin;
    let j = -1;
    for (let x = t.inIdx; x < c.datum.length; x++) if (c.datum[x] >= d) { j = x; break; }
    if (j < 0 || !(j < t.uitIdx || (j === t.uitIdx && !t.uitOpOpen))) return;
    const prijs = c.c[j].open;
    p.t = { ...t, uitIdx: j, uitPrijs: prijs, uitOpOpen: true, uitDatum: c.datum[j], af: true, opKnip: false, delisting: false, reparatie: undefined,
      bruto: (prijs - t.instap) / t.risico, r: (prijs - t.instap - kosten * (t.instap + prijs)) / t.risico };
    p.regel = true;
  };
  const verkoopPositie = (id: number, d: string) => {
    for (const p of [...open.values()]) if (p.id === id) { forceer(p, d); if (p.t.uitDatum === d && p.t.uitOpOpen) sluit(p); }
  };
  const koop = (coin: Coin, delen: Trade[], coins: Coin[], herkomst: Herkomst, bedrag: number) => {
    const id = volgendId++;
    posities.set(id, { herkomst, sym: coin.sym, nogOpen: delen.length, maxUitIdx: -1 });
    if (herkomst === 'mandje') { mandjeSyms.add(coin.sym); mandjeOpen++; }
    delen.forEach((t, x) => {
      const deelBedrag = bedrag / delen.length;
      const p: Deel = { sleutel: `${id}.${x + 1}`, id, nr: x + 1, delen: delen.length, coin: coins[x], t, stuks: deelBedrag / (t.instap * (1 + kosten)), laatste: t.instap, herkomst, bedrag: deelBedrag, regel: false };
      open.set(p.sleutel, p);
      alleDelen.push(p);
    });
  };

  // De blik van dag k: alleen data t/m het slot van dag k-1.
  const maakBlik = (k: number, poortWaarde: { v?: boolean }, posSnap: readonly PositieBlik[]): Blik => {
    const sd = datums[k - 1];
    let barsCache: readonly BarBlik[] | undefined, stdCache: readonly BarBlik[] | undefined;
    const coinVoor = (sym: string) => { const c = perSym.get(sym); if (!c) throw new Error(`blik: geen coin ${sym} in de set`); return c; };
    const knip = (c: Coin, n?: number) => {
      const j = tmIndex(c.datum, sd);
      const van = n === undefined ? 0 : Math.max(0, j + 1 - n);
      return bevroren(c.c.slice(van, j + 1).map(x => bevroren({ ...x })));
    };
    const markt = () => { if (!opties.markt) throw new Error('blik: geen markt meegegeven'); return opties.markt; };
    return bevroren({
      dag: k, datum: datums[k], signaaldag: sd,
      vermogen: () => bevroren(vermogen.slice(0, k)),
      poort: () => { if (poortWaarde.v === undefined) throw new Error('blik: de poort is nog niet bepaald (in de poorthaak zelf)'); return poortWaarde.v; },
      bars: () => (barsCache ??= bevroren((allePerDag.get(sd) ?? []).map(x => zonderInstap(x.b)))),
      standaard: () => {
        if (poortWaarde.v === undefined) throw new Error('blik: de standaardkandidaten hangen af van de poort, die nog niet bepaald is (in de poorthaak zelf)');
        return (stdCache ??= bevroren(standaardLijst(sd, poortWaarde.v).map(x => zonderInstap(x.b))));
      },
      candles: (sym: string, n?: number) => knip(coinVoor(sym), n),
      aantalCandles: (sym: string) => tmIndex(coinVoor(sym).datum, sd) + 1,
      omzetMediaan: (sym: string, dagen: number) => {
        const c = coinVoor(sym), j = tmIndex(c.datum, sd);
        if (!Number.isInteger(dagen) || dagen < 1) throw new Error(`blik: omzetMediaan over ${dagen} dagen`);
        if (j + 1 < dagen) return null;
        const w = c.c.slice(j + 1 - dagen, j + 1).map(x => x.close * x.volume).sort((a, b) => a - b);
        return dagen % 2 ? w[(dagen - 1) / 2] : (w[dagen / 2 - 1] + w[dagen / 2]) / 2;
      },
      btcCandles: (n?: number) => knip(markt().btc, n),
      btcBoven200: () => mk.btcBoven200(sd),
      btc50: () => markt().btc50(sd),
      breedteStijgt: () => markt().breedteStijgt(sd),
      posities: () => posSnap,
    });
  };
  // De standaardkandidaten van een signaaldag: zonder poorthaak precies de signalen van portefeuille().
  const standaardLijst = (sd: string, poortWaarde: boolean | undefined) => {
    if (!haken.poort) return signalen.get(sd) ?? [];
    return (allePerDag.get(sd) ?? []).filter(x => s.instap.kiest({ ...x.b, poort: poortWaarde as boolean }));
  };
  const poortFn = haken.poort?.(), dagFn = haken.dag?.();
  const kernCoins = opties.kernCoins ?? set;
  const kernCoin = haken.kern ? kernCoins.find(c => c.sym === haken.kern!.sym) : undefined;
  if (haken.kern && !kernCoin) throw new Error(`simuleer(): kerncoin ${haken.kern.sym} staat niet in de set`);

  for (let k = 0; k < datums.length; k++) {
    const d = datums[k];
    const vorigVermogen = k === 0 ? 1 : vermogen[k - 1];
    // De stand na het slot van gisteren, voor de blik (vóór de verkopen op deze open).
    const posSnap = metBlik && k > 0 ? bevroren([...open.values()].map(p => bevroren({ id: p.id, coin: p.coin.sym, herkomst: p.herkomst, deel: p.nr, delen: p.delen,
      inDatum: p.coin.datum[p.t.inIdx], instap: p.t.instap, bedrag: p.bedrag, stuks: p.stuks, laatste: p.laatste }))) : [];
    // Open: verkopen op de open.
    for (const p of [...open.values()]) if (p.t.uitDatum === d && p.t.uitOpOpen) sluit(p);
    let lijst: readonly { coin: Coin; b: Bar }[] = k > 0 ? signalen.get(datums[k - 1]) ?? [] : [];
    let blik: Blik | undefined;
    if (k > 0 && metBlik) {
      const pw: { v?: boolean } = {};
      blik = maakBlik(k, pw, posSnap);
      pw.v = poortFn ? poortFn(blik) : mk.poortOpen(datums[k - 1]);
      if (typeof pw.v !== 'boolean') throw new Error('simuleer(): de poorthaak gaf geen boolean');
      const besluit = dagFn ? dagFn(blik) : {};
      for (const id of besluit.verkoop ?? []) verkoopPositie(id, d);
      if (haken.kern && kernCoin) {
        const wil = haken.kern.aan(blik);
        const kernId = [...posities].find(([, p]) => p.herkomst === 'kern')?.[0];
        if (!wil && kernId !== undefined) verkoopPositie(kernId, d);
        const j = kernCoin.datum.indexOf(d);
        if (wil && kernId === undefined && !uit?.has(coinVan(kernCoin.sym)) && j >= 1) {
          const t = ma.handel(kernCoin, { sym: kernCoin.sym, i: j - 1, datum: kernCoin.datum[j - 1], instap: kernCoin.c[j].open } as Bar, KERN_UITSTAP, kosten, 0, eind, s.crash, handelOpties);
          const bedrag = Math.min(haken.kern.deel * vorigVermogen, kas);
          if (t && bedrag >= 1e-9) { kas -= bedrag; koop(kernCoin, [t], [kernCoin], 'kern', bedrag); }
        }
      }
      const sd = datums[k - 1];
      if (besluit.kandidaten) {
        const opDag = new Map((allePerDag.get(sd) ?? []).map(x => [`${x.b.sym}|${x.b.i}`, x]));
        lijst = besluit.kandidaten.map(x => {
          const y = opDag.get(`${x.sym}|${x.i}`);
          if (!y) throw new Error(`simuleer(): kandidaat ${x.sym} (${x.datum}) is geen bar van de signaaldag ${sd}`);
          return y;
        });
      } else lijst = standaardLijst(sd, pw.v);
    }
    const lijstBlik = haken.bedrag && blik ? lijst.map(x => zonderInstap(x.b)) : [];
    // Open: kopen op de signalen van gisteren.
    if (k > 0) for (let x = 0; x < lijst.length; x++) {
      const { coin, b } = lijst[x];
      if (mandjeOpen >= N) break;
      if (uit && uit.has(coinVan(coin.sym))) continue;
      if (mandjeSyms.has(coin.sym) || b.i <= (vrijNa.get(`mandje|${coin.sym}`) ?? -1) || coin.datum[b.i + 1] !== d) continue;
      let ts: Trade[], cs: Coin[];
      if (haken.delen) {
        cs = haken.delen.map(n => deelCoin(coin, n));
        const r = cs.map(c => ma.handel(c, b, s.uitstap, kosten, minStop, eind, s.crash, handelOpties));
        if (r.some(t => !t)) continue;
        ts = r as Trade[];
      } else {
        const t = ma.handel(coin, b, s.uitstap, kosten, minStop, eind, s.crash, handelOpties);
        if (!t) continue;
        ts = [t]; cs = [coin];
      }
      const t = ts[0];
      let bedrag = haken.bedrag ? haken.bedrag(blik!, lijstBlik[x], lijstBlik) : vorigVermogen / N;
      if (!(bedrag >= 0) || !Number.isFinite(bedrag)) throw new Error(`simuleer(): de bedraghaak gaf ${bedrag}`);
      if (s.grootte === 'risico') bedrag = Math.min(bedrag, (0.02 * vorigVermogen) / (t.risico / t.instap));
      bedrag = Math.min(bedrag, kas);
      if (bedrag < 1e-9) { if (kas < 1e-9 || !haken.bedrag) break; continue; }
      kas -= bedrag;
      koop(coin, ts, cs, 'mandje', bedrag);
    }
    // Slot: uitgegaan op stop, doel, houdtijd of een reparatie-uitstap; de rest waarderen.
    for (const p of [...open.values()]) {
      const j = p.coin.datum.indexOf(d, p.t.inIdx);
      if (j >= 0) p.laatste = p.coin.c[j].close;
      if (p.t.uitDatum === d && !p.t.uitOpOpen) sluit(p);
      else if (p.t.uitDatum < d) sluit(p);   // vangnet: coin had die dag geen candle
    }
    vermogen.push(kas + waarde());
    belegd.push(posities.size);
  }
  const posUit: PositieUit[] = alleDelen.map(p => ({
    id: p.id, coin: p.coin.sym, herkomst: p.herkomst, deel: p.nr, delen: p.delen, bedrag: p.bedrag, stuks: p.stuks,
    signaalDatum: p.t.datum, inDatum: p.coin.datum[p.t.inIdx], instap: p.t.instap, uitDatum: p.t.uitDatum, uitPrijs: p.t.uitPrijs,
    uitReden: p.regel ? 'regel' : 'uitstap', af: p.t.af, reparatie: p.t.reparatie, delisting: p.t.delisting,
    open: open.has(p.sleutel), laatste: p.laatste,
  }));
  return { datums, vermogen, belegd, posities: posUit, trades: volgendId - 1 };
}

// Een SimUitkomst als Curve, voor uitslag() uit meting-algoritme.ts.
export function alsCurve(u: SimUitkomst): Curve {
  return { datums: u.datums, vermogen: u.vermogen, belegd: u.belegd, trades: new Array(u.trades) };
}

// --- het type van een hypothese (voor de baanbestanden) ----------------------------------------

export type Baan = 'poort' | 'uitstap' | 'selectie';
export type Eis = 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 'h' | 'i';
// Een getalsinstelling, of een rijtje dat samen verschuift (één instelling, contract paragraaf 6).
export type Waarde = number | readonly number[];
// Een getalsinstelling met haar midden en de twee buren voor eis f, expliciet en al afgerond.
export interface Instelling { readonly naam: string; readonly midden: Waarde; readonly buren: readonly [Waarde, Waarde] }
// De velden van een verwante variant (contract paragraaf 6). De controle bouwt beoordeel.ts.
export interface VariantDef {
  readonly variantVan: string;                // id van de verworpen hypothese
  readonly wijziging: {
    readonly soort: 'instelling' | 'regelonderdeel' | 'vast getal';
    readonly onderdeel: string;               // de naam van de instelling, of het onderdeel van de regel
    readonly was: Waarde | string; readonly wordt: Waarde | string;
  };
  readonly faaleis: Eis;                      // de eis waarop de ouder faalde
  readonly faalzin: string;                   // welk gemeten getal van die eis de wijziging moet veranderen
  readonly aftekening: { readonly voorwaarde1: boolean; readonly voorwaarde2: boolean; readonly voorwaarde3: boolean };
}
export interface Hypothese {
  readonly id: string;                        // H1, H2, ..., een variant eindigt op 'v' (H3v)
  readonly baan: Baan;
  readonly zin: string;                       // de hypothese in één zin
  readonly instellingen: readonly Instelling[];   // precies die onder "Instellingen en buren" in paragraaf 7
  // De regel als haken op de kampioen, bij de gegeven waarden (een per instelling, op naam).
  readonly regel: (w: Readonly<Record<string, Waarde>>) => Haken;
  readonly K: number;                         // het K-getal van de integrator bij de commit vóór de run
  readonly controle?: { readonly vraag: string };   // een controlehypothese (H6): uitkomst alleen "gemeten"
  // Walk-forward (contract paragraaf 4): een verzameling instellingen om uit te kiezen. Niet gebouwd:
  // een hypothese met een keuzeset wordt geweigerd.
  readonly keuzeset?: readonly Readonly<Record<string, Waarde>>[];
  readonly variant?: VariantDef;
}

const vorm = (w: Waarde) => (typeof w === 'number' ? 'getal' : `rijtje van ${w.length}`);
// Controleert de vorm van een hypothese. Weigert walk-forward. De eisen aan K en de variant controleert beoordeel.ts.
export function controleerHypothese(h: Hypothese): void {
  if (h.keuzeset !== undefined) throw new Error(`Hypothese ${h.id}: een keuzeset vraagt walk-forward (contract paragraaf 4), en die is niet gebouwd. Open punt; deze hypothese draait niet.`);
  if (!/^H\d+v?$/.test(h.id)) throw new Error(`Hypothese ${h.id}: een id is H plus een getal, met een 'v' voor een variant`);
  if ((h.variant !== undefined) !== h.id.endsWith('v')) throw new Error(`Hypothese ${h.id}: een variant (id op 'v') heeft variantvelden, een andere hypothese niet`);
  const namen = new Set<string>();
  for (const i of h.instellingen) {
    if (namen.has(i.naam)) throw new Error(`Hypothese ${h.id}: instelling ${i.naam} staat er twee keer in`);
    namen.add(i.naam);
    for (const b of i.buren) if (vorm(b) !== vorm(i.midden)) throw new Error(`Hypothese ${h.id}: buur van ${i.naam} is een ${vorm(b)}, het midden een ${vorm(i.midden)}`);
  }
}
// De waarden voor een run: alles op het midden, of één instelling op een buur (eis f).
export function waardenVan(h: Hypothese, buur?: { naam: string; welke: 0 | 1 }): Record<string, Waarde> {
  const w: Record<string, Waarde> = {};
  for (const i of h.instellingen) w[i.naam] = i.midden;
  if (buur) {
    const i = h.instellingen.find(x => x.naam === buur.naam);
    if (!i) throw new Error(`Hypothese ${h.id}: geen instelling ${buur.naam}`);
    w[buur.naam] = i.buren[buur.welke];
  }
  return w;
}

// --- zelftoets --------------------------------------------------------------------------------

type Controle = { naam: string; ok: boolean; extra?: string };

const bijna = (a: number, b: number) => Math.abs(a - b) <= 1e-12 * Math.max(1, Math.abs(b));
const reeksGelijk = (a: readonly number[], b: readonly number[]) => {
  let gelijk = 0;
  for (let k = 0; k < Math.min(a.length, b.length); k++) if (Object.is(a[k], b[k])) gelijk++;
  return { dagen: Math.max(a.length, b.length), gelijk };
};
const dagT = (k: number) => Date.UTC(2020, 0, 1 + k);
const dD = (k: number) => datumVan(dagT(k));

// Een gemaakte coin. `rijen`: [open, high, low, close, volume?] per candle; `dagen`: de dagnummers
// (standaard 0, 1, 2, ...). Bars op elke candle waarvan de volgende candle de dag erna is.
interface SynthOpties { dagen?: number[]; atr?: number; natr?: (i: number) => number; ruwNa?: Candle[] }
function synth(sym: string, rijen: number[][], o: SynthOpties = {}): Coin {
  const c: Candle[] = rijen.map((r, k) => ({ open: r[0], high: r[1], low: r[2], close: r[3], volume: r[4] ?? 1, tijd: dagT(o.dagen ? o.dagen[k] : k) }));
  const datum = c.map(x => datumVan(x.tijd));
  const atr = o.atr ?? 2;
  const bars: Bar[] = [];
  for (let i = 0; i + 1 < c.length; i++) {
    if ((c[i + 1].tijd as number) - (c[i].tijd as number) !== DAG_MS) continue;
    bars.push({ sym, i, datum: datum[i], close: c[i].close, instap: c[i + 1].open, atr, score: 0, ema50: 0, ema200: 0, hh50: null, hh100: null,
      ret90: null, ret30: null, natr: o.natr ? o.natr(i) : atr / c[i].close, poort: true, stopMarkt: 0, rrMarkt: 0 });
  }
  return { sym, c, datum, atr: c.map(() => atr), ema50: c.map(() => 0), low20: lowN(c, 20), bars, barOp: new Map(bars.map(b => [b.i, b])),
    laatsteDatum: datum[datum.length - 1], ruw: [...c, ...(o.ruwNa ?? [])], ruwStart: 0, laatsteStuk: true };
}
const vlak = (n: number, p = 100) => Array.from({ length: n }, () => [p, p + 1, p - 1, p]);

// De toetsen op gemaakte candles. Elke verwachte waarde is met de hand uitgerekend (de som staat
// erbij); niets is uit de code afgeleid.
function synthetischeToetsen(): Controle[] {
  const { ma } = H();
  const uit: Controle[] = [];
  const t = (naam: string, f: () => [boolean, unknown?]) => {
    try { const [ok, extra] = f(); uit.push({ naam, ok, extra: ok ? undefined : JSON.stringify(extra) }); }
    catch (e) { uit.push({ naam, ok: false, extra: `onverwachte fout: ${e instanceof Error ? e.message : String(e)}` }); }
  };
  const datums = (n: number) => Array.from({ length: n }, (_, k) => dD(k));
  // Vast: beginstop 3x ATR onder de instap, een doel dat nooit geraakt wordt, 365 dagen.
  const VAST: Uitstap = { naam: 'vast', soort: 'doel', doelR: 1000, maxDagen: 365 };
  const basis = (o: Partial<Strategie> = {}): Strategie => ({ naam: 'toets', instap: { naam: 'poort', kiest: b => b.poort }, uitstap: VAST, plekken: 1, rang: 'rustig', kosten: 0, reparatie: true, ...o });
  const gooit = (f: () => unknown, deel: string) => { try { f(); return false; } catch (e) { return e instanceof Error && e.message.includes(deel); } };

  // Vier candles met stijgende lows (99, 100, 101, 102): met U4 blijft de meelopende stop op 99 en
  // raakt niets, zodat het stuk ophoudt terwijl de positie loopt.
  const stijgend = [[100, 101, 99, 100], [100, 102, 100, 101], [101, 103, 101, 102], [102, 104, 102, 103]];

  // 0. Zonder haken gelijk aan portefeuille(), ook met deelposities van één deel op 20 dagen (lowN(20)
  // is dezelfde reeks als low20). Drie coins, 1% kosten, U4, tien dagen. G heeft een gat-uitstap op
  // d8; A en B houden op d7 op, twee dagen voor de einddatum d9 (doorlopend).
  t('zonder haken gelijk aan portefeuille() op gemaakte candles (ook met één deel van 20 dagen)', () => {
    const pad = [[100, 101, 99, 100], [100, 106, 99, 105], [105, 111, 104, 110], [110, 116, 109, 115], [115, 116, 103, 104], [104, 105, 102, 103], [103, 104, 102, 103], [103, 104, 102, 103]];
    const a = synth('A', pad, { atr: 2 }), b = synth('B', vlak(8), { atr: 3 });
    const g = synth('G', stijgend, { atr: 1, ruwNa: [{ open: 90, high: 91, low: 89, close: 90, volume: 1, tijd: dagT(8) }] });
    const st = basis({ uitstap: ma.UITSTAPPEN.U4, plekken: 2, kosten: 0.01 });
    const ds = datums(10);
    const pf = ma.portefeuille([a, b, g], st, ds), sim = simuleer([a, b, g], st, ds), s1 = simuleer([a, b, g], st, ds, { haken: { delen: [20] } });
    const r = reeksGelijk(pf.vermogen, sim.vermogen), r1 = reeksGelijk(pf.vermogen, s1.vermogen);
    return [r.gelijk === 10 && r1.gelijk === 10 && pf.trades.length === sim.trades && sim.posities.some(p => p.reparatie === 'gat') && sim.posities.some(p => p.reparatie === 'doorlopend'),
      { pf: pf.vermogen, sim: sim.vermogen, s1: s1.vermogen, p: sim.posities }];
  });

  // 1. Kern en mandje in dezelfde coin, elk met een eigen id en herkomst; de kern gaat uit op de open.
  // A: d0 100, d1 open 100 slot 110, d2 open 110 slot 120, d3 open 130 slot 120, d4 120. Kosten 0.
  // Kern 0,6 aan zolang de signaaldag vóór d2 ligt (k = 1 en 2), uit vanaf k = 3. Mandje 1 plek,
  // bedrag vorig/1 = 1, begrensd door de kas 0,4. d1: kern 0,6/100 = 0,006 stuks, mandje 0,004 stuks;
  // slot 0,01 x 110 = 1,1. d2: 1,2. d3: kern verkocht op 130: kas 0,78; mandje 0,004 x 120 = 0,48:
  // 1,26. d4: 1,26 (mandje op het slot 120 gesloten, geen kosten). Twee trades.
  t('kern en mandje in dezelfde coin: eigen id, herkomst, bedragen begrensd door de kas, kern verkocht op de open', () => {
    const a = synth('A', [[100, 101, 99, 100], [100, 111, 99, 110], [110, 121, 109, 120], [130, 131, 119, 120], [120, 121, 119, 120]]);
    const sim = simuleer([a], basis(), datums(5), { haken: { kern: { sym: 'A', deel: 0.6, aan: bl => bl.signaaldag < dD(2) } } });
    const v = [1, 1.1, 1.2, 1.26, 1.26];
    const kern = sim.posities.find(p => p.herkomst === 'kern'), mandje = sim.posities.find(p => p.herkomst === 'mandje');
    return [sim.vermogen.every((x, k) => bijna(x, v[k])) && sim.trades === 2 && !!kern && !!mandje && kern.id !== mandje.id && kern.coin === 'A' && mandje.coin === 'A' &&
      bijna(kern.bedrag, 0.6) && bijna(mandje.bedrag, 0.4) && kern.uitDatum === dD(3) && kern.uitPrijs === 130 && kern.uitReden === 'regel' && mandje.uitDatum === dD(4) && !kern.open,
    { v: sim.vermogen, p: sim.posities }];
  });

  // 2. Ongelijke bedragen via de bedraghaak, begrensd door de kas. A, B, C vlak op 100, rustig in die
  // volgorde (ATR 1, 2, 3), 3 plekken, kosten 1%. Haak: A 0,7, B 0 (overgeslagen), C 0,7 -> kas 0,3.
  // d1 slot: (0,7 + 0,3) / (100 x 1,01) x 100 = 1/1,01. d2 (laatste dag) op het slot verkocht: x 0,99.
  t('bedraghaak: ongelijke bedragen, overslaan bij 0, begrensd door de kas', () => {
    const cs = [synth('A', vlak(3), { atr: 1 }), synth('B', vlak(3), { atr: 2 }), synth('C', vlak(3), { atr: 3 })];
    const sim = simuleer(cs, basis({ plekken: 3, kosten: 0.01 }), datums(3), { haken: { bedrag: (_bl, kand) => (kand.sym === 'B' ? 0 : 0.7) } });
    const pa = sim.posities.find(p => p.coin === 'A'), pc = sim.posities.find(p => p.coin === 'C');
    return [sim.trades === 2 && !sim.posities.some(p => p.coin === 'B') && !!pa && !!pc && bijna(pa.bedrag, 0.7) && bijna(pc.bedrag, 0.3) &&
      bijna(sim.vermogen[1], 1 / 1.01) && bijna(sim.vermogen[2], 0.99 / 1.01), { v: sim.vermogen, p: sim.posities }];
  });

  // 3. Deelposities, U4-beginstop 3x ATR (ATR 2, stop 94), meelopende stop op het laagste van 2 en 3
  // dagen. Lows A: 99, 99, 104, 109, 103, 102, 102. low2 = 99, 99, 99, 104, 103, 102; low3 = 99, 99,
  // 99, 99, 103, 102. Instap d1 op 100. Na slot d3: stop deel 1 = 104, deel 2 = 99. d4 low 103:
  // deel 1 uit op 104 (open 115 hoger). Na slot d4 stop deel 2 = 103; d5 open 104, low 102: deel 2 uit
  // op 103. Kosten 1%, bedrag 1, elk deel 0,5, stuks 0,5 / 101.
  // Vermogen: d1 105/101, d2 110/101, d3 115/101, d4 (0,5/101 x 104 x 0,99 + 0,5/101 x 104) =
  // 103,48/101, d5 (51,48 + 0,5 x 103 x 0,99)/101 = 102,465/101. B (vlak, ATR 5, minder rustig) kan pas
  // als beide delen uit zijn: instap d6 met bedrag 102,465/101; d6 is de laatste dag, op het slot
  // 100 verkocht: 102,465/101 x 0,99/1,01. Twee trades, vier delen.
  t('deelposities: eigen meelopende stop per deel, kosten per deel, plek pas vrij als alle delen uit zijn', () => {
    const a = synth('A', [[100, 101, 99, 100], [100, 106, 99, 105], [105, 111, 104, 110], [110, 116, 109, 115], [115, 116, 103, 104], [104, 105, 102, 103], [103, 104, 102, 103]]);
    const b = synth('B', vlak(7), { atr: 5 });
    const sim = simuleer([a, b], basis({ uitstap: ma.UITSTAPPEN.U4, kosten: 0.01 }), datums(7), { haken: { delen: [2, 3] } });
    const v = [1, 105 / 101, 110 / 101, 115 / 101, 103.48 / 101, 102.465 / 101, (102.465 / 101) * (0.99 / 1.01)];
    const da = sim.posities.filter(p => p.coin === 'A'), db = sim.posities.filter(p => p.coin === 'B');
    return [sim.vermogen.every((x, k) => bijna(x, v[k])) && sim.trades === 2 && da.length === 2 && db.length === 2 &&
      da[0].uitPrijs === 104 && da[0].uitDatum === dD(4) && da[1].uitPrijs === 103 && da[1].uitDatum === dD(5) && bijna(da[0].bedrag, 0.5) && da[0].id === da[1].id &&
      db[0].inDatum === dD(6) && da.every(p => p.delen === 2), { v: sim.vermogen, p: sim.posities }];
  });

  // 3b. De reparatie per deel: A met stijgende lows (d0 t/m d3; stop deel 1 na slot d3 = 101, deel 2 =
  // 100, niets geraakt), dan een gat tot d8 met open 90. Beide delen gaan op de open na het gat uit
  // (90, d8), met reparatie 'gat'. Instap d1 op 100 met 1: op d8 0,01 x 90 = 0,9.
  t('deelposities: reparatie per deel (gat-uitstap)', () => {
    const a = synth('A', stijgend, { ruwNa: [{ open: 90, high: 91, low: 89, close: 90, volume: 1, tijd: dagT(8) }] });
    const sim = simuleer([a], basis({ uitstap: ma.UITSTAPPEN.U4 }), datums(10), { haken: { delen: [2, 3] } });
    return [sim.posities.length === 2 && sim.posities.every(p => p.uitPrijs === 90 && p.uitDatum === dD(8) && p.reparatie === 'gat') && bijna(sim.vermogen[8], 0.9), sim.posities];
  });

  // 4. Een andere poort met doorlopende toestand, alleen voor de instap. De bars zelf hebben poort
  // false; de haak telt zijn aanroepen: dicht bij aanroep 1 (signaaldag d0), open bij 2 en 3 (d1, d2),
  // dicht vanaf 4. A wordt op d2 gekocht (signaal d1) en blijft open als de poort dichtgaat. Zes dagen:
  // vijf aanroepen, met signaaldag d0 t/m d4 in volgorde.
  t('poorthaak: één keer per dag in volgorde, doorlopende toestand, stuurt alleen de instap', () => {
    const a = synth('A', vlak(6));
    for (const b of a.bars) b.poort = false;
    const gezien: string[] = [];
    const sim = simuleer([a], basis(), datums(6), { haken: { poort: () => { let n = 0; return bl => { n++; gezien.push(bl.signaaldag); return n === 2 || n === 3; }; } } });
    const p = sim.posities;
    return [p.length === 1 && p[0].inDatum === dD(2) && p[0].uitDatum === dD(5) && p[0].uitReden === 'uitstap' && gezien.join() === [0, 1, 2, 3, 4].map(dD).join(), { p, gezien }];
  });

  // 5. Selectie uit de bars van de signaaldag met een eigen filter, en de mediane dagomzet.
  // A: slot 10, 20, 30, 40, 50 met volume 1 (omzet 10 t/m 50), rustigst (ATR 1). B: slot 100, volume 10
  // (omzet 1000), natr 0,05; A heeft natr 0,001. Mediaan op signaaldag d3 over 3 candles: 20, 30, 40
  // -> 30; over 4: (10 + 20 + 30 + 40) -> (20 + 30) / 2 = 25; over 5 op d3: null (4 candles). Op d1
  // over 2: (10 + 20) / 2 = 15. De haak zet de hoogste omzet van de signaaldag voorop: B (1000) in
  // plaats van de rustigste A (10).
  t('selectie: eigen filter op de bars van de signaaldag, mediane dagomzet en minimum aantal candles', () => {
    const a = synth('A', [10, 20, 30, 40, 50].map(p => [p, p + 1, p - 1, p, 1]), { atr: 1, natr: () => 0.001 });
    const b = synth('B', vlak(5).map(r => [...r, 10]), { atr: 5 });
    const meting: Record<string, (number | null)[]> = {};
    const sim = simuleer([a, b], basis(), datums(5), {
      haken: {
        dag: () => bl => {
          meting[bl.signaaldag] = [bl.omzetMediaan('A', 2), bl.omzetMediaan('A', 3), bl.omzetMediaan('A', 4), bl.omzetMediaan('A', 5), bl.aantalCandles('A')];
          return { kandidaten: [...bl.bars()].sort((x, y) => (bl.omzetMediaan(y.sym, 1) ?? -1) - (bl.omzetMediaan(x.sym, 1) ?? -1)) };
        },
      },
    });
    const m1 = meting[dD(1)], m3 = meting[dD(3)];
    return [m1[0] === 15 && m3[1] === 30 && m3[2] === 25 && m3[3] === null && m3[4] === 4 && sim.posities[0].coin === 'B', { meting, p: sim.posities }];
  });

  // 5b. Herziening op de eerste dag van de maand met band (de mechaniek: verkopen en kopen op dezelfde
  // open). Datums 2020-01-31 t/m 2020-03-02 (32 dagen). A, B, C vlak op 100; A open op 1 maart 101.
  // natr A 0,01 tot en met 28 feb en 0,05 op 29 feb; B 0,02; C 0,03. Haak: alleen op de 1e van de
  // maand; verkoop een positie met rang > ceil(0,4 x 3) = 2; vul tot 1 plek met de rustigste die er niet
  // in zit. 1 feb: A (rustigst) gekocht op 100, stuks 0,01. 1 maart (rang op 29 feb: B, C, A): A rang 3
  // verkocht op 101 (kas 1,01); B gekocht met vermogen van gisteren 1 (stuks 0,01), kas 0,01. Slot 1
  // maart: 0,01 + 0,01 x 100 = 1,01. Kosten 0.
  t('portefeuille-brede regel: verkopen en kopen op dezelfde open (herziening met band)', () => {
    const n = 32, start = 30;   // dag 30 = 2020-01-31
    const ds = Array.from({ length: n }, (_, k) => dD(start + k));
    const maart = ds.indexOf('2020-03-01'), feb29 = ds.indexOf('2020-02-29');
    const rij = (k: number, o = 100) => [o, Math.max(o, 100) + 1, 99, 100];
    const mk3 = (sym: string, natr: (i: number) => number, open1maart = 100) =>
      synth(sym, Array.from({ length: n }, (_, k) => rij(k, k === maart ? open1maart : 100)), { dagen: ds.map((_, k) => start + k), natr });
    const cs = [mk3('A', i => (i < feb29 ? 0.01 : 0.05), 101), mk3('B', () => 0.02), mk3('C', () => 0.03)];
    const sim = simuleer(cs, basis(), ds, {
      haken: {
        dag: () => bl => {
          if (!bl.datum.endsWith('-01')) return { kandidaten: [] };
          const bars = bl.bars(), grens = Math.ceil(0.4 * bars.length);
          const rangVan = (sym: string) => bars.findIndex(b => b.sym === sym) + 1;
          const weg = bl.posities().filter(p => rangVan(p.coin) > grens);
          const blijft = new Set(bl.posities().filter(p => !weg.includes(p)).map(p => p.coin));
          return { verkoop: weg.map(p => p.id), kandidaten: bars.filter(b => !blijft.has(b.sym)) };
        },
      },
    });
    const pa = sim.posities.find(p => p.coin === 'A'), pb = sim.posities.find(p => p.coin === 'B');
    return [sim.trades === 2 && !!pa && !!pb && pa.inDatum === '2020-02-01' && pa.uitDatum === '2020-03-01' && pa.uitPrijs === 101 && pa.uitReden === 'regel' &&
      pb.inDatum === '2020-03-01' && bijna(sim.vermogen[maart], 1.01), { v: sim.vermogen.slice(maart - 1), p: sim.posities }];
  });

  // 6. Noodrem op het slotvermogen tegen de top, alles verkopen op de volgende open, geen instap tot de
  // poort van dicht naar open springt. A: d0 100, d1 100, d2 slot 70 (low 69, ATR 11: stop 67), d3 t/m
  // d6 open en slot 72, d7 slot 80. Poort (haak) op signaaldag: open d0 t/m d2, dicht d3 en d4, open
  // d5 en d6. d1 A gekocht op 100 (0,01 stuks): 1. d2: 0,7 <= 0,75 x 1. d3 alles verkocht op 72:
  // 0,72. d4, d5: 0,72. d6 (signaaldag d5: de poort springt open): top = 0,72, A gekocht op 72 met
  // 0,72 (0,01 stuks): 0,72. d7: 0,8. Kosten 0.
  t('noodrem: verkopen op de volgende open en geen instap tot de poort van dicht naar open springt', () => {
    const a = synth('A', [[100, 101, 99, 100], [100, 101, 99, 100], [100, 100, 69, 70], [72, 73, 71, 72], [72, 73, 71, 72], [72, 73, 71, 72], [72, 73, 71, 72], [80, 81, 79, 80]], { atr: 11 });
    const poortOp = new Set([dD(0), dD(1), dD(2), dD(5), dD(6)]);
    const sim = simuleer([a], basis(), datums(8), {
      haken: {
        poort: () => bl => poortOp.has(bl.signaaldag),
        dag: () => {
          let top = -Infinity, geremd = false, vorige: boolean | undefined;
          return bl => {
            const v = bl.vermogen(), nu = v[v.length - 1], p = bl.poort();
            const sprong = vorige === false && p;
            vorige = p;
            if (geremd) {
              if (!sprong) return { kandidaten: [] };
              geremd = false; top = nu;
            }
            top = Math.max(top, nu);
            if (nu <= 0.75 * top) { geremd = true; return { verkoop: bl.posities().map(x => x.id), kandidaten: [] }; }
            return {};
          };
        },
      },
    });
    const v = [1, 1, 0.7, 0.72, 0.72, 0.72, 0.72, 0.8];
    const [p1, p2] = sim.posities;
    return [sim.vermogen.every((x, k) => bijna(x, v[k])) && sim.trades === 2 && p1.uitDatum === dD(3) && p1.uitPrijs === 72 && p1.uitReden === 'regel' && p2.inDatum === dD(6),
      { v: sim.vermogen, p: sim.posities }];
  });

  // 6b. Verkopen door een regel als de coin die open geen candle heeft: dan op de open van zijn eerste
  // candle daarna. B heeft d0, d1, d2, d4, d5 (d3 ontbreekt, gat van 2 dagen, één stuk). Verkoop op
  // k = 3 (d3): uit op de open van d4 (95). Op d3 staat B op het slot van d2 (100): vermogen 1.
  // d4: 0,01 x 95 = 0,95. Kosten 0.
  t('verkopen door een regel zonder candle op die open: op de eerste open daarna', () => {
    const b = synth('B', [[100, 101, 99, 100], [100, 101, 99, 100], [100, 101, 99, 100], [95, 96, 94, 95], [95, 96, 94, 95]], { dagen: [0, 1, 2, 4, 5] });
    const sim = simuleer([b], basis(), datums(6), { haken: { dag: () => bl => (bl.dag === 3 ? { verkoop: bl.posities().map(p => p.id), kandidaten: [] } : bl.dag > 3 ? { kandidaten: [] } : {}) } });
    const p = sim.posities[0];
    return [sim.posities.length === 1 && p.uitDatum === dD(4) && p.uitPrijs === 95 && p.uitReden === 'regel' && bijna(sim.vermogen[3], 1) && bijna(sim.vermogen[4], 0.95), { v: sim.vermogen, p: sim.posities }];
  });

  // 6c. Verkopen door een regel nadat het stuk is opgehouden en vóór een gat-uitstap: de eigen uitstap
  // (de open na het gat) blijft staan. C vlak d0 t/m d2, gat, ruw bestand verder op d8 met open 90.
  // Verkoop gevraagd op d4: geen candle meer in het stuk, dus uit op d8 op 90 (reparatie gat).
  t('verkopen door een regel tijdens een gat: de gat-uitstap blijft staan', () => {
    const c = synth('C', vlak(3), { ruwNa: [{ open: 90, high: 91, low: 89, close: 90, volume: 1, tijd: dagT(8) }] });
    const sim = simuleer([c], basis(), datums(10), { haken: { dag: () => bl => (bl.dag === 4 ? { verkoop: bl.posities().map(p => p.id) } : {}) } });
    const p = sim.posities[0];
    return [sim.posities.length === 1 && p.uitDatum === dD(8) && p.uitPrijs === 90 && p.reparatie === 'gat' && p.uitReden === 'uitstap' && bijna(sim.vermogen[8], 0.9), sim.posities];
  });

  // 7. Uitsluiten voor elke herkomst, op het symbool vóór '#': X#1 en X#2 (kern op X#1, mandje) worden
  // niet gekocht, Y wel. 2 plekken, alles vlak op 100, kosten 0.
  t('uitsluiten: geen kern en geen mandje in X#1 of X#2, wel in Y', () => {
    const cs = [synth('X#1', vlak(4), { atr: 1 }), synth('X#2', vlak(4), { atr: 1.5 }), synth('Y', vlak(4), { atr: 3 })];
    const sim = simuleer(cs, basis({ plekken: 2 }), datums(4), { uitgesloten: new Set(['X']), haken: { kern: { sym: 'X#1', deel: 0.5, aan: () => true } } });
    return [sim.posities.length === 1 && sim.posities[0].coin === 'Y' && sim.trades === 1, sim.posities];
  });

  // 8. Geen vooruitkijken. Elke haak leest alles wat de blik geeft en noteert de laatste datum die hij
  // ziet; die moet vóór de beslisdag liggen, het vermogen moet precies k dagen hebben, een bar heeft
  // geen `instap`, en wat de blik geeft is bevroren. Daarna dezelfde controle op een blik die de candle
  // van de beslisdag lekt: die moet de controle laten falen (anders bewijst de controle niets).
  t('geen vooruitkijken: een haak ziet alleen data t/m het slot van gisteren', () => {
    const lek: string[] = [];
    const kijk = (bl: Blik, waar: string) => {
      const data: string[] = [];
      for (const b of bl.bars()) { data.push(b.datum); if ('instap' in b) lek.push(`${waar}: bar met instap`); }
      if (waar !== 'poort') for (const b of bl.standaard()) data.push(b.datum);
      for (const sym of ['A', 'B']) for (const c of bl.candles(sym)) data.push(datumVan(c.tijd));
      for (const p of bl.posities()) data.push(p.inDatum);
      if (bl.vermogen().length !== bl.dag) lek.push(`${waar}: vermogen heeft ${bl.vermogen().length} dagen op dag ${bl.dag}`);
      const max = data.reduce((m, x) => (x > m ? x : m), '');
      if (max >= bl.datum) lek.push(`${waar}: ziet ${max} op beslisdag ${bl.datum}`);
      const cs = bl.candles('A');
      if (!Object.isFrozen(cs) || !Object.isFrozen(cs[0]) || !Object.isFrozen(bl.bars()) || bl.posities().some(p => !Object.isFrozen(p))) lek.push(`${waar}: de blik geeft iets dat niet bevroren is`);
    };
    const a = synth('A', [[100, 101, 99, 100], [100, 106, 99, 105], [105, 111, 104, 110], [110, 116, 109, 115], [115, 116, 103, 104], [104, 105, 102, 103]]);
    const b = synth('B', vlak(6), { atr: 5 });
    simuleer([a, b], basis({ plekken: 2 }), datums(6), {
      haken: {
        poort: () => bl => { kijk(bl, 'poort'); return true; },
        dag: () => bl => { kijk(bl, 'dag'); return {}; },
        bedrag: (bl, kand) => { kijk(bl, 'bedrag'); if ('instap' in kand) lek.push('bedrag: kandidaat met instap'); return 0.5; },
        kern: { sym: 'B', deel: 0.2, aan: bl => { kijk(bl, 'kern'); return true; } },
      },
    });
    const ongewijzigd = a.c[0].close === 100;
    // De controle zelf: een gemaakte blik die op beslisdag d3 de candle van d3 teruggeeft.
    const voor = lek.length;
    const lekBlik = { dag: 3, datum: dD(3), signaaldag: dD(2), vermogen: () => [1, 1, 1], poort: () => true, bars: () => [], standaard: () => [],
      candles: () => Object.freeze(a.c.slice(0, 4).map(x => Object.freeze({ ...x }))), posities: () => [] } as unknown as Blik;
    kijk(lekBlik, 'lekproef');
    const lekGevonden = lek.length > voor && lek.slice(voor).every(x => x.startsWith('lekproef'));
    return [voor === 0 && ongewijzigd && lekGevonden, lek];
  });

  // 9. Een trade is een geopende positie: delen samen één, kern telt mee, lopende tellen mee. In 1: 2
  // trades (kern + mandje), in 3: 2 trades met 4 delen. Hier: een positie die na de laatste dag nog loopt
  // telt mee. A vlak, 3 dagen: 1 trade, af = false op de laatste dag.
  t('een lopende positie telt als trade', () => {
    const sim = simuleer([synth('A', vlak(3))], basis(), datums(3));
    return [sim.trades === 1 && sim.posities.length === 1 && sim.posities[0].af === false && sim.posities[0].uitDatum === dD(2), sim.posities];
  });

  // 10. Weigeringen: walk-forward (keuzeset), delen zonder low20-uitstap, kern buiten de set.
  t('weigert walk-forward, delen zonder low20-uitstap en een onbekende kerncoin', () => {
    const h: Hypothese = { id: 'H99', baan: 'poort', zin: 'toets', instellingen: [], regel: () => ({}), K: 41, keuzeset: [{}] };
    const a = synth('A', vlak(3));
    return [gooit(() => controleerHypothese(h), 'walk-forward') && gooit(() => simuleer([a], basis(), datums(3), { haken: { delen: [2] } }), 'soort low20') &&
      gooit(() => simuleer([a], basis(), datums(3), { haken: { kern: { sym: 'Q', deel: 0.5, aan: () => true } } }), 'staat niet in de set')];
  });

  // 11. Waarden voor eis f: alles op het midden, één instelling (ook een rijtje) op een buur.
  t('waardenVan: midden en één buur per keer, een rijtje als één instelling', () => {
    const h: Hypothese = { id: 'H98', baan: 'uitstap', zin: 'toets', K: 41, regel: () => ({}),
      instellingen: [{ naam: 'dagen', midden: [20, 50, 100], buren: [[14, 35, 70], [28, 70, 140]] }, { naam: 'marge', midden: 3, buren: [2, 4] }] };
    controleerHypothese(h);
    const m = waardenVan(h), b = waardenVan(h, { naam: 'dagen', welke: 1 }), c = waardenVan(h, { naam: 'marge', welke: 0 });
    return [JSON.stringify(m) === '{"dagen":[20,50,100],"marge":3}' && JSON.stringify(b) === '{"dagen":[28,70,140],"marge":3}' && JSON.stringify(c) === '{"dagen":[20,50,100],"marge":2}' &&
      gooit(() => controleerHypothese({ ...h, instellingen: [{ naam: 'x', midden: 3, buren: [[2], 4] }] }), 'buur van x'), { m, b, c }];
  });
  return uit;
}

// De controles op echte data: alleen de kampioen, Nu en de ijklijnen (die zijn al bekeken).
function echteToetsen(print: (s: string) => void): Controle[] {
  const { ma, mk } = H();
  const uit: Controle[] = [];
  const sets = laadSets();
  uit.push({ naam: `periode ${sets.datums[0]} t/m ${sets.datums[sets.datums.length - 1]} (${sets.datums.length} dagen), eerste dag ${EERSTE_DAG}`, ok: sets.datums[0] === EERSTE_DAG });
  {
    const fout = sets.btc.datum.filter(d => (sets.markt.btc50(d) && sets.markt.breedteStijgt(d)) !== mk.poortOpen(d)).length;
    uit.push({ naam: `marktgegevens: btc50 en breedteStijgt samen gelijk aan poortOpen() op ${sets.btc.datum.length - fout} van ${sets.btc.datum.length} BTC-dagen`, ok: fout === 0 });
  }
  // (e) De simulator met de hypothese uitgeschakeld tegen portefeuille(), bit voor bit.
  const regels: string[] = [];
  for (const [sNaam, s0] of [['kampioen', kampioen()], ['Nu', nu()]] as [string, Strategie][]) {
    for (const [setNaam, set] of [['hoofdset', sets.set148], ['holdout', sets.holdout]] as [string, Coin[]][]) {
      for (const dv of [undefined, 0.9]) {
        const s = dv === undefined ? s0 : { ...s0, delistingVerlies: dv };
        const pf = ma.portefeuille(set, s, sets.datums), sim = simuleer(set, s, sets.datums, { markt: sets.markt });
        const r = reeksGelijk(pf.vermogen, sim.vermogen), bl = reeksGelijk(pf.belegd, sim.belegd);
        let trGelijk = 0;
        pf.trades.forEach((t, x) => { const p = sim.posities[x]; if (p && p.coin === t.sym && p.signaalDatum === t.datum && Object.is(p.instap, t.instap) && Object.is(p.uitPrijs, t.uitPrijs) && p.uitDatum === t.uitDatum) trGelijk++; });
        const ok = r.gelijk === r.dagen && r.dagen === sets.datums.length && bl.gelijk === bl.dagen && trGelijk === pf.trades.length && sim.trades === pf.trades.length && sim.posities.length === pf.trades.length;
        uit.push({ naam: `(e) ${sNaam}, ${setNaam}${dv === undefined ? '' : ', delisting -90%'}: ${r.gelijk} van ${r.dagen} dagen gelijk (Object.is), ${trGelijk} van ${pf.trades.length} trades gelijk`, ok });
        if (dv === undefined) {
          const u = ma.uitslag(pf);
          regels.push(`${sNaam}, ${setNaam}: CAGR ${ma.pct(u.cagr, 1)}, terugval ${ma.pct(u.dd)}, eindvermogen ${u.eind.toFixed(2)}, ${pf.trades.length} trades`);
        } else {
          const u = ma.uitslag(pf);
          regels.push(`${sNaam}, ${setNaam}, delisting -90%: CAGR ${ma.pct(u.cagr, 1)}, terugval ${ma.pct(u.dd)}, eindvermogen ${u.eind.toFixed(2)}, ${pf.trades.length} trades`);
        }
      }
    }
  }
  // (e) via de haken: de kampioen met een poorthaak die poortOpen() teruggeeft en een daghaak zonder
  // besluit. Dat is de kampioen zelf; de controle toont dat de route met blik bit voor bit gelijk blijft.
  {
    const s = kampioen();
    const pf = ma.portefeuille(sets.set148, s, sets.datums);
    const sim = simuleer(sets.set148, s, sets.datums, { markt: sets.markt, haken: { poort: () => bl => mk.poortOpen(bl.signaaldag), dag: () => () => ({}) } });
    const r = reeksGelijk(pf.vermogen, sim.vermogen);
    uit.push({ naam: `(e) kampioen via de haken (poorthaak = poortOpen, daghaak zonder besluit), hoofdset: ${r.gelijk} van ${r.dagen} dagen gelijk`, ok: r.gelijk === r.dagen && sim.trades === pf.trades.length });
  }
  // Gekozen lezing 15: de kampioen zoals onderdeel `lat` hem bouwt (reparatie uit) op de 148 met en
  // zonder `tot` = de einddatum.
  {
    const lat: Strategie = { naam: 'C', instap: ma.INSTAPPEN.I1, uitstap: ma.UITSTAPPEN.U4, plekken: 5, rang: 'rustig', kosten: KOSTEN };
    const zonder57 = ma.laadSet(ma.MAP_57, KLIMAAT_UNIVERSUM);
    const zonder = [...zonder57, ...ma.laadSet(ma.MAP_57, ANDERE_91)];
    const datumsZonder = zonder57.find(c => c.sym === 'BTC')!.datum.filter(mk.poortBekend);
    const a = ma.portefeuille(sets.set148, lat, sets.datums), b = ma.portefeuille(zonder, lat, datumsZonder);
    const r = reeksGelijk(a.vermogen, b.vermogen);
    uit.push({ naam: `kampioen zoals lat (reparatie uit), met en zonder tot: ${r.gelijk} van ${r.dagen} dagen gelijk, periode ${datumsZonder[0]} t/m ${datumsZonder[datumsZonder.length - 1]} zonder tot`,
      ok: r.gelijk === r.dagen && a.datums.join() === b.datums.join() && a.trades.length === b.trades.length });
  }
  const ij = ijklijnen(sets);
  for (const [n, cv] of [['BTC houden', ij.btcHouden], ['BTC boven EMA200', ij.btcBoven200]] as [string, Curve][]) {
    const u = ma.uitslag(cv);
    regels.push(`${n}: CAGR ${ma.pct(u.cagr, 1)}, terugval ${ma.pct(u.dd)}, eindvermogen ${u.eind.toFixed(2)}`);
  }
  print('\nEindcijfers (1,5% per kant, reparatie aan; al bekeken, geen hypothese):');
  for (const r of regels) print(`  ${r}`);
  return uit;
}

export async function zelftoets(print = console.log): Promise<boolean> {
  print('Zelftoets van het loopscript.\n');
  const alle: Controle[] = [];
  try {
    await laadHarnas(print);
    alle.push({ naam: 'datavastheid: data gelijk aan het manifest, einddatumcontroles', ok: true });
  } catch (e) {
    print(`nee  datavastheid: ${e instanceof Error ? e.message : String(e)}`);
    return false;
  }
  alle.push({ naam: 'zelftoets van meting-algoritme.ts bij het importeren (stil, exitcode niet 1)', ok: process.exitCode !== 1 });
  print('');
  alle.push(...synthetischeToetsen());
  alle.push(...echteToetsen(print));
  print('');
  for (const c of alle) print(`${c.ok ? 'ja ' : 'nee'}  ${c.naam}${c.extra ? `\n       ${c.extra}` : ''}`);
  const fout = alle.filter(c => !c.ok).length;
  print(`\n${alle.length - fout} van ${alle.length} controles ja.`);
  return fout === 0;
}

// --- commando's -------------------------------------------------------------------------------

function optie(args: string[], naam: string): string | undefined {
  const k = args.indexOf(naam);
  if (k < 0) return undefined;
  const w = args[k + 1];
  if (w === undefined || w.startsWith('--')) throw new Error(`${naam} vraagt een waarde`);
  return resolve(w);
}

export const COMMANDOS: Record<string, (args: string[]) => Promise<number>> = {
  async manifest(args) {
    const root = optie(args, '--data') ?? DATA_ROOT, pad = optie(args, '--uit') ?? MANIFEST;
    if (existsSync(pad) && !args.includes('--overschrijf')) throw new DataFout(`${pad} bestaat al; gebruik --overschrijf om hem te vervangen`);
    const m = maakManifest(root);
    writeFileSync(pad, JSON.stringify(m, null, 2) + '\n');
    console.log(`Manifest geschreven: ${pad} (${m.aantal} bestanden, einddatum ${m.einddatum}, sha256 ${sha256(readFileSync(pad))})`);
    for (const r of controleerEinde(root, EINDDATUM).regels) console.log(`  ${r}`);
    return 0;
  },
  async controleer(args) {
    for (const r of controleerData(optie(args, '--data') ?? DATA_ROOT, optie(args, '--manifest') ?? MANIFEST)) console.log(r);
    return 0;
  },
  async 'kopieer-data'(args) {
    kopieerData(optie(args, '--van') ?? VASTE_DATA, optie(args, '--naar') ?? DATA_ROOT, optie(args, '--manifest') ?? MANIFEST);
    return 0;
  },
  async zelftoets() {
    return (await zelftoets()) ? 0 : 1;
  },
};

const alsScript = process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (alsScript) {
  const [cmd, ...args] = process.argv.slice(2);
  const f = cmd ? COMMANDOS[cmd] : undefined;
  if (!f) {
    console.error(`Gebruik: npx tsx scripts/loop/loop.ts <${Object.keys(COMMANDOS).join('|')}> [opties]`);
    process.exit(1);
  }
  f(args).then(code => { process.exitCode = code || process.exitCode; }, e => {
    console.error(e instanceof DataFout ? `GEWEIGERD: ${e.message}` : e);
    process.exitCode = 1;
  });
}
