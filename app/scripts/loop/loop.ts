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
//   npx tsx scripts/loop/loop.ts kopieer-data --van <map> [--naar <map>] [--manifest <bestand>]   (of KADER_LOOP_DATA=<map>)
//   npx tsx scripts/loop/loop.ts zelftoets
//   npx tsx scripts/loop/loop.ts telling [--data <map>]
//   npx tsx scripts/loop/loop.ts contract [--pad <bestand>]
//   npx tsx scripts/loop/loop.ts bevries [--proef --uit <map>]
// Een run, controle vooraf en reproductie starten met codegeneratie uit tekst uitgeschakeld:
//   node --disallow-code-generation-from-strings --import tsx scripts/loop/loop.ts run <baan> <id>      (echte run, H1 tot en met H8v)
//   node --disallow-code-generation-from-strings --import tsx scripts/loop/loop.ts run <baan> <Pn> --bevroren <bestand> --proef-uitdager nu|opslag
//   node --disallow-code-generation-from-strings --import tsx scripts/loop/loop.ts controleer-run <baan> <id> [zelfde opties]
//   node --disallow-code-generation-from-strings --import tsx scripts/loop/loop.ts reproduceer <uitslagbestand> [--bevroren <proefbevriezing>]
//
// Het harnas (meting-algoritme.ts en meting-kansen.ts) leest bij het importeren al marktdata. Het wordt
// daarom pas geladen (laadHarnas) nadat de data tegen het manifest is gecontroleerd; de commando's
// voor het manifest en het kopiëren werken ook zonder data.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';
import { KLIMAAT_UNIVERSUM, STANDAARD_UNIVERSUM } from '../../src/engine/analyzer';
import { ema } from '../../src/engine/indicators';
import type { Candle } from '../../src/engine/types';
import type { Bar, Coin, Curve, ReparatieSoort, Strategie, Trade, Uitstap } from '../meting-algoritme';
import * as B from './beoordeel';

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
// De vaste kopie buiten de worktrees geeft kopieer-data mee met --van, of met deze omgevingsvariabele.
// Er is bewust geen standaardpad in de code.
export const DATA_VAR = 'KADER_LOOP_DATA';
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
export interface EindTelling { op: number; kort: number; weg: number; leeg: number; na: number }
function controleerEinde(root: string, eind: string): { regels: string[]; fouten: string[]; tellingen: Record<string, EindTelling> } {
  const regels: string[] = [], fouten: string[] = [];
  const tellingen: Record<string, EindTelling> = {};
  for (const m of SETMAPPEN) {
    const eindes = eindesVan(root, m, eind);
    const tel: EindTelling = (tellingen[m] = { op: 0, kort: 0, weg: 0, leeg: 0, na: 0 });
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
  return { regels, fouten, tellingen };
}
// Het aantal coinbestanden per einddag-categorie, per set (voor het bevriezingsbestand).
export const eindTellingen = (root = DATA_ROOT) => controleerEinde(root, EINDDATUM).tellingen;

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
  const einde = fouten.length ? { regels: [], fouten: [], tellingen: {} } : controleerEinde(root, EINDDATUM);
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
export function kopieerData(van: string, naar = DATA_ROOT, manifestPad = MANIFEST, print = console.log): void {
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
  // Het harnas heeft bij het importeren data gelezen: opnieuw controleren sluit het venster tussen de
  // controle en het inlezen.
  controleerData();
  print('Data na het inlezen door het harnas opnieuw gecontroleerd tegen het manifest: ja');
  harnas = { ma, mk };
  return harnas;
}
function H(): { ma: MA; mk: MK } {
  if (!harnas) throw new Error('Het harnas is niet geladen: roep eerst laadHarnas() aan');
  return harnas;
}

// --- sets en periode --------------------------------------------------------------------------

export const ANDERE_91 = STANDAARD_UNIVERSUM.filter(s => !KLIMAAT_UNIVERSUM.includes(s));

// De marktgegevens van één run: alles wat de poort, de kern, de bull-dagen en de ijklijnen lezen.
// Voor de loop is dat BTC van de hoofdset en de breedte van de 57 (ook als er op de holdout gehandeld
// wordt); de kluis bouwt met bouwMarkt() een eigen Markt op zijn eigen BTC-reeks. De simulator, de
// Blik, de ijklijnen en bullDagen() lezen BTC en de poort alleen hieruit, nooit vast uit data/historie.
export interface BtcReeks { readonly sym: string; readonly c: readonly Candle[]; readonly datum: readonly string[] }
export interface Markt {
  readonly btc: BtcReeks;                          // de BTC-candles van deze markt, oplopend
  readonly btcBoven200: (d: string) => boolean;    // slot boven EMA200 (vanaf candle-index 200)
  readonly btc50: (d: string) => boolean;          // slot boven EMA50 (vanaf candle-index 50)
  // De breedte-eis van de poort: "klopt" (waar) als de breedte hoger is dan 20 breedtedagen eerder
  // (alleen dagen met minstens 20 coins met een EMA50), en met de optie breedteVervaltOnder20 ook op
  // elke dag waarop de breedte-eis vervalt. Een poort in een baanbestand gebruikt deze functie (via de
  // Blik) en rekent de breedte-eis niet zelf uit (contract paragraaf 8 en 10 punt 4).
  readonly breedteStijgt: (d: string) => boolean;
  readonly breedteVervalt: (d: string) => boolean; // de breedte-eis vervalt die dag (alleen met de optie; anders nooit)
  readonly poortOpen: (d: string) => boolean;      // de standaardpoort: btc50 en breedteStijgt
  // De EMA van het BTC-slot per candle, met de conventie van meting-kansen.ts: ema() vanaf de eerste
  // candle (startwaarde het eerste slot), en pas een waarde vanaf candle-index `lengte`; daarvoor null.
  readonly btcEma: (lengte: number) => readonly (number | null)[];
}
export interface MarktOpties {
  // De reeksen waarover de breedte telt (bij de loop de 57, BTC inbegrepen). Weglaten: geen breedte,
  // breedteStijgt is dan nooit waar.
  readonly breedte?: readonly (readonly Candle[])[];
  // De kluis (contract paragraaf 10 punt 4): de breedte-eis vervalt op elke dag waarop de breedte niet te
  // bepalen is (geen breedte op die dag, of geen 20e breedtedag ervoor om mee te vergelijken);
  // breedteStijgt is daar waar en de standaardpoort alleen de BTC-voorwaarde. Standaard uit: dan is alles precies als
  // poortOpen() van meting-kansen.ts (de Markt van de hoofdset).
  readonly breedteVervaltOnder20?: boolean;
}

// Bouwt een Markt uit een willekeurige lijst BTC-candles en optioneel breedtereeksen, precies zoals
// meting-kansen.ts poortOpen() en btcBoven200() rekent: ema() over de hele reeks, EMA50 vanaf index
// 50, EMA200 vanaf index 200, de breedte op dagen met minstens 20 coins boven hun EMA50 (vanaf hun
// index 50), en "stijgt" ten opzichte van de 20e breedtedag ervoor. De candles moeten al t/m de
// einddatum afgekapt zijn. Leest geen bestanden en hangt niet af van het geladen harnas.
export function bouwMarkt(btc: readonly Candle[], opties: MarktOpties = {}): Markt {
  const datum = btc.map(x => datumVan(x.tijd));
  for (let i = 1; i < datum.length; i++) if (!(datum[i] > datum[i - 1])) throw new Error(`bouwMarkt(): BTC-candles niet oplopend bij ${datum[i]}`);
  const slot = btc.map(x => x.close);
  const e50 = ema(slot, 50), e200 = ema(slot, 200);
  const boven50 = new Set<string>(), boven200 = new Set<string>();
  for (let i = 50; i < btc.length; i++) if (slot[i] > e50[i]) boven50.add(datum[i]);
  for (let i = 200; i < btc.length; i++) if (slot[i] > e200[i]) boven200.add(datum[i]);
  const tel: Record<string, { boven: number; totaal: number }> = {};
  for (const c of opties.breedte ?? []) {
    const e = ema(c.map(x => x.close), 50);
    for (let i = 50; i < c.length; i++) {
      const t = (tel[datumVan(c[i].tijd)] ??= { boven: 0, totaal: 0 });
      t.totaal++;
      if (c[i].close > e[i]) t.boven++;
    }
  }
  const breedte: Record<string, number> = {};
  for (const [d, t] of Object.entries(tel)) if (t.totaal >= 20) breedte[d] = t.boven / t.totaal;
  const dagen = Object.keys(breedte).sort();
  const stijgt = new Set<string>();
  for (let i = 20; i < dagen.length; i++) if (breedte[dagen[i]] > breedte[dagen[i - 20]]) stijgt.add(dagen[i]);
  // De optie van de kluis: de breedte-eis vervalt op een dag waarop de breedte hierboven niet te
  // bepalen is: d heeft geen breedte (minder dan 20 coins met een EMA50), of de breedtedag waarmee d
  // vergeleken wordt (de 20e breedtedag ervoor) bestaat niet.
  const breedteIndex = new Map(dagen.map((d, i) => [d, i]));
  const vervalt = opties.breedteVervaltOnder20 ? (d: string) => { const i = breedteIndex.get(d); return i === undefined || i < 20; } : () => false;
  const emaCache = new Map<number, readonly (number | null)[]>();
  const btcEma = (lengte: number) => {
    if (!Number.isInteger(lengte) || lengte < 1) throw new Error(`btcEma(): lengte ${lengte} is geen geheel getal >= 1`);
    let r = emaCache.get(lengte);
    if (!r) { const e = ema(slot, lengte); r = Object.freeze(e.map((x, i) => (i >= lengte ? x : null))); emaCache.set(lengte, r); }
    return r;
  };
  const btc50 = (d: string) => boven50.has(d), breedteStijgt = (d: string) => vervalt(d) || stijgt.has(d);
  return Object.freeze({
    btc: Object.freeze({ sym: 'BTC', c: Object.freeze(btc.map(x => Object.freeze({ ...x }))), datum: Object.freeze(datum) }),
    btcBoven200: (d: string) => boven200.has(d), btc50, breedteStijgt, breedteVervalt: vervalt,
    poortOpen: (d: string) => btc50(d) && breedteStijgt(d), btcEma,
  });
}

// De bull-dagen van de beoordeling (contract paragraaf 5): dag t is bull als BTC op datum[t-1] boven
// zijn EMA200 sloot, uit de Markt van de run. Index t-1 voor dag t = 1..n.
export function bullDagen(markt: Markt, datums: readonly string[]): boolean[] {
  return datums.slice(0, -1).map(d => markt.btcBoven200(d));
}

// `kernCoins`: waar een vaste kern zijn BTC zoekt (bij de loop de hoofdset, ook op de holdout).
export interface Sets { set57: Coin[]; set148: Coin[]; holdout: Coin[]; btc: Coin; datums: string[]; markt: Markt; kernCoins: Coin[] }

// Een set uit ruwe candles per coin, zoals laadSet() hem uit bestanden bouwt: per coin de candles t/m
// `tot`, geknipt in stukken met coinsUitRuw() (stukken van minstens 400 candles). Voor een script dat
// zijn bestanden zelf leest (de kluis). De candles per coin moeten oplopend zijn.
export function setUitRuw(ruw: readonly (readonly [string, readonly Candle[]])[], tot: string): Coin[] {
  const { ma } = H();
  return ruw.flatMap(([s, c]) => ma.coinsUitRuw(s, c.filter(x => datumVan(x.tijd) <= tot), tot));
}

// De ruwe bestanden van de 57 (t/m de einddatum), voor de breedte en BTC van de Markt.
function leesRuw57(): [string, Candle[]][] {
  const { ma } = H();
  return KLIMAAT_UNIVERSUM.flatMap(s => {
    const pad = join(ma.MAP_57, `${s}.json`);
    if (!existsSync(pad)) return [];
    return [[s, (JSON.parse(readFileSync(pad, 'utf8')) as Candle[]).filter(x => datumVan(x.tijd) <= EINDDATUM)] as [string, Candle[]]];
  });
}

// Alle sets met `tot` = de einddatum (gekozen lezing 15). De 148 zoals onderdeel `lat`: eerst de 57,
// dan de andere 91 van STANDAARD_UNIVERSUM. Na het inlezen wordt de data opnieuw tegen het manifest
// gecontroleerd (het venster tussen controleren en inlezen).
export function laadSets(print: (s: string) => void = () => undefined): Sets {
  const { ma, mk } = H();
  const set57 = ma.laadSet(ma.MAP_57, KLIMAAT_UNIVERSUM, EINDDATUM);
  const set148 = [...set57, ...ma.laadSet(ma.MAP_57, ANDERE_91, EINDDATUM)];
  const holdout = ma.laadSet(ma.MAP_HOLDOUT, undefined, EINDDATUM);
  const btc = set57.find(c => c.sym === 'BTC');
  if (!btc) throw new Error('Geen BTC in de 57');
  const datums = btc.datum.filter(mk.poortBekend);
  if (datums[0] !== EERSTE_DAG || datums[datums.length - 1] !== EINDDATUM)
    throw new Error(`De periode loopt van ${datums[0]} t/m ${datums[datums.length - 1]}, verwacht ${EERSTE_DAG} t/m ${EINDDATUM}`);
  const ruw57 = leesRuw57();
  const btcRuw = ruw57.find(([s]) => s === 'BTC');
  if (!btcRuw) throw new Error('Geen BTC-bestand in de 57');
  const markt = bouwMarkt(btcRuw[1], { breedte: ruw57.map(([, c]) => c) });
  controleerData();
  print('Data na het laden van de sets opnieuw gecontroleerd tegen het manifest: ja');
  return { set57, set148, holdout, btc, datums, markt, kernCoins: set148 };
}

// De Sets voor een willekeurige set (een kluisscript): `set` is de handelset (als set148 en, tenzij
// anders gegeven, ook als holdout), `markt` geeft poort, BTC en de breedte, `kernCoins` waar een vaste
// kern zijn BTC zoekt (standaard de set zelf). set57 blijft leeg: de breedte zit al in de Markt.
export function setsVoor(o: { set: Coin[]; datums: string[]; markt: Markt; kernCoins?: Coin[]; holdout?: Coin[] }): Sets {
  if (!o.datums.length) throw new Error('setsVoor(): geen datums');
  return { set57: [], set148: o.set, holdout: o.holdout ?? o.set, btc: o.markt.btc as unknown as Coin, datums: o.datums, markt: o.markt, kernCoins: o.kernCoins ?? o.set };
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
// De ijklijnen BTC houden en BTC boven EMA200, zoals eenMunt() ze rekent, op BTC van de Markt.
// eenMunt() leest van de coin alleen `datum` en `c`.
export function ijklijnen(o: { markt: Markt; datums: string[] }): { btcHouden: Curve; btcBoven200: Curve } {
  const { ma } = H();
  const btc = o.markt.btc as unknown as Coin;
  return { btcHouden: ma.eenMunt(btc, () => true, o.datums, KOSTEN), btcBoven200: ma.eenMunt(btc, o.markt.btcBoven200, o.datums, KOSTEN) };
}

// Wat een coin is voor eis d(2), de BTC-kern en het uitsluiten: het symbool vóór '#'.
export const coinVan = (sym: string) => sym.split('#')[0];

// --- de simulator -----------------------------------------------------------------------------
//
// simuleer() is portefeuille() uit meting-algoritme.ts in dezelfde rekenvolgorde, met haken. Zonder
// haken, zonder uitsluiten en zonder kern geeft hij elke dagwaarde bit voor bit gelijk aan
// portefeuille() (zelfcontrole e). Met een Markt komt de poort van elke bar uit die Markt
// (markt.poortOpen op de datum van de bar), niet uit het veld `poort` dat laadCoin() met de hoofdset
// vulde; op de hoofdset is dat hetzelfde (getoetst). Een dag k gaat zo:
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
  poort(): boolean;              // de poort van de signaaldag (poorthaak, anders markt.poortOpen); niet in de poorthaak zelf
  bars(): readonly BarBlik[];    // alle coins met een bar op de signaaldag, op de rangorde van de strategie (ook uitgesloten coins)
  // De bars die de instap van de strategie kiest met poort(), zonder de uitgesloten coins (eis d(2)):
  // de kandidaten zonder daghaak, en de standaardselectie van H7.
  standaard(): readonly BarBlik[];
  candles(sym: string, n?: number): readonly Candle[];   // candles van een coin (stuk) uit de set t/m de signaaldag (de laatste n)
  aantalCandles(sym: string): number;                    // aantal candles van dat stuk t/m de signaaldag
  // Mediaan van slot x volume over de laatste `n` candles van het stuk t/m de signaaldag (candles, geen
  // kalenderdagen; bij een even aantal het gemiddelde van de twee middelste). De ondergrens van
  // OMZET_MIN_CANDLES (90) ligt vast: minder candles geeft null; 90 of meer maar minder dan n: de
  // mediaan over de candles die er zijn (contract lezing 8).
  omzetMediaan(sym: string, n: number): number | null;
  btcCandles(n?: number): readonly Candle[];             // BTC van de Markt t/m de signaaldag
  // De EMA van het BTC-slot t/m de signaaldag, één waarde per candle van btcCandles(), null vóór
  // candle-index `lengte` (de conventie van meting-kansen.ts, zie Markt.btcEma).
  btcEma(lengte: number): readonly (number | null)[];
  btcBoven200(): boolean; btc50(): boolean;   // op de signaaldag, uit de Markt
  // De breedte-eis van de poort op de signaaldag (Markt.breedteStijgt): de enige route naar de breedte;
  // "klopt" ook op een dag waarop hij in de kluis vervalt.
  breedteStijgt(): boolean;
  posities(): readonly PositieBlik[];                    // open posities na het slot van dag k-1, elk deel apart
}
// De vaste ondergrens van omzetMediaan() (contract paragraaf 7, H5, en lezing 8).
export const OMZET_MIN_CANDLES = 90;
export interface DagBesluit {
  verkoop?: readonly number[];          // id's van posities die op deze open verkocht worden (alle delen)
  // Nieuwe mandjeposities, in volgorde; weglaten = blik.standaard(). Ze gaan door de instapregel van
  // de strategie met de poort van die dag (zoals de kampioen), tenzij Haken.kandidatenZonderPoort.
  kandidaten?: readonly BarBlik[];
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
  // Een kern: `deel` van het vermogen van gisteren in de coin `sym` zolang aan(blik) waar is, kopen en
  // verkopen op de open. Geen stop en geen houdtijd. Alleen BTC (coinVan(sym) === 'BTC'); BTC mag dan
  // niet uitgesloten zijn, en zonder BTC in de handelset moet `kernCoins` meegegeven worden.
  kern?: { readonly sym: string; readonly deel: number; aan: (blik: Blik) => boolean };
  // De uitzondering op de poort voor de kandidaten van de daghaak: true laat ze zonder de instapregel
  // door (ook op een dag met de poort dicht). Een regel moet dit bewust aanzetten; H1 tot en met H8
  // hebben het niet nodig.
  kandidatenZonderPoort?: boolean;
}
export interface SimOpties {
  haken?: Haken;
  // Coins (symbool vóór '#') die niet gekocht worden, voor elke herkomst (eis d(2)).
  uitgesloten?: ReadonlySet<string>;
  // De Markt van de run: de poort van elke bar, de standaardpoort, en wat de Blik over BTC en de
  // breedte geeft. Verplicht zodra er haken zijn; zonder Markt geldt het veld `poort` van de bar.
  markt?: Markt;
  // Waar de kern zijn coin zoekt; standaard de handelset (die dan BTC moet bevatten).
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
  uitDatum: string; uitPrijs: number;   // de uitstap zoals hij gold (bij `open`: zoals handel() hem na de periode zag, ná de einddatum)
  uitReden: 'uitstap' | 'regel';  // eigen uitstap, of verkocht door een regel (daghaak of kern)
  af: boolean; reparatie?: ReparatieSoort; delisting: boolean;
  // true: stond na de laatste dag nog in de open posities (contract eis d: dan telt `laatste`). Dat kan
  // alleen als de coin candles na de laatste dag van de periode heeft, dus zonder `tot` = de einddatum
  // (gemaakte candles). Met de reparatie aan en `tot` gezet weigert handel() een `tot` na de
  // einddatum, en sluit elke positie uiterlijk op de laatste dag: op de echte sets is `open` nooit waar
  // (getoond in de zelftoets). Beide gevallen zijn getoetst.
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
  // De uitstap 'poort' leest de poort van de hoofdset in handel(), niet die van de Markt.
  if (s.uitstap.soort === 'poort') throw new Error('simuleer(): een uitstap van soort poort leest de poort van de hoofdset, niet die van de Markt; niet toegestaan');
  const markt = opties.markt;
  const metBlik = !!(haken.poort || haken.dag || haken.bedrag || haken.kern);
  if (metBlik && !markt) throw new Error('simuleer(): haken vragen een Markt (opties.markt)');
  const uit = opties.uitgesloten;
  if (haken.kern) {
    const ks = haken.kern.sym;
    if (coinVan(ks) !== 'BTC') throw new Error(`simuleer(): de vaste kern is een BTC-kern, niet ${ks} (contract paragraaf 5)`);
    if (uit?.has('BTC')) throw new Error('simuleer(): BTC staat bij de uitgesloten coins terwijl de regel een kern heeft; bij een kernregel wordt BTC nooit uitgesloten (eis d(2))');
    if (!opties.kernCoins && !set.some(c => coinVan(c.sym) === coinVan(ks))) throw new Error(`simuleer(): de kern zoekt ${ks} in de handelset, maar die heeft geen ${ks}; geef kernCoins mee (zoals op de holdout: BTC uit de hoofdset)`);
  }
  const kosten = s.kosten ?? mk.KOSTEN_ETORO, minStop = s.minStop ?? 0;
  const N = s.plekken ?? 10;
  const rang = ma.RANGORDES[s.rang ?? 'score'];
  const eind = datums[datums.length - 1];
  const index = new Map(datums.map((d, k) => [d, k]));
  const handelOpties = { reparatie: s.reparatie, delistingVerlies: s.delistingVerlies };
  const sorteer = (l: { coin: Coin; b: Bar }[]) => l.sort((x, y) => rang(y.b) - rang(x.b) || (x.b.sym < y.b.sym ? -1 : 1));
  // De poort van een bar uit de Markt; dezelfde bar als hij al klopt (op de hoofdset altijd).
  const metPoort = (b: Bar): Bar => { if (!markt) return b; const p = markt.poortOpen(b.datum); return p === b.poort ? b : { ...b, poort: p }; };
  const kiestMet = (b: Bar, poort: boolean) => s.instap.kiest(b.poort === poort ? b : { ...b, poort });
  // Signalen per dag, precies als portefeuille().
  const signalen = new Map<string, { coin: Coin; b: Bar }[]>();
  for (const coin of set) for (const b0 of coin.bars) {
    if (!index.has(b0.datum)) continue;
    const b = metPoort(b0);
    if (!s.instap.kiest(b)) continue;
    (signalen.get(b.datum) ?? signalen.set(b.datum, []).get(b.datum)!).push({ coin, b });
  }
  for (const lijst of signalen.values()) sorteer(lijst);

  // Alleen met haken: alle bars per dag (ongeacht de instap), voor bars() en een andere poort.
  const allePerDag = new Map<string, { coin: Coin; b: Bar }[]>();
  const perSym = new Map(set.map(c => [c.sym, c]));
  if (metBlik) {
    for (const coin of set) for (const b0 of coin.bars) {
      if (!index.has(b0.datum)) continue;
      (allePerDag.get(b0.datum) ?? allePerDag.set(b0.datum, []).get(b0.datum)!).push({ coin, b: metPoort(b0) });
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
    let barsCache: readonly BarBlik[] | undefined, stdCache: readonly BarBlik[] | undefined, vermCache: readonly number[] | undefined;
    const coinVoor = (sym: string) => { const c = perSym.get(sym); if (!c) throw new Error(`blik: geen coin ${sym} in de set`); return c; };
    const knip = (c: { readonly c: readonly Candle[]; readonly datum: readonly string[] }, n?: number) => {
      const j = tmIndex(c.datum, sd);
      const van = n === undefined ? 0 : Math.max(0, j + 1 - n);
      return bevroren(c.c.slice(van, j + 1).map(x => bevroren({ ...x })));
    };
    const m = markt!;
    return bevroren({
      dag: k, datum: datums[k], signaaldag: sd,
      vermogen: () => (vermCache ??= bevroren(vermogen.slice(0, k))),
      poort: () => { if (poortWaarde.v === undefined) throw new Error('blik: de poort is nog niet bepaald (in de poorthaak zelf)'); return poortWaarde.v; },
      bars: () => (barsCache ??= bevroren((allePerDag.get(sd) ?? []).map(x => zonderInstap(x.b)))),
      standaard: () => {
        if (poortWaarde.v === undefined) throw new Error('blik: de standaardkandidaten hangen af van de poort, die nog niet bepaald is (in de poorthaak zelf)');
        return (stdCache ??= bevroren(standaardLijst(sd, poortWaarde.v).filter(x => !uit?.has(coinVan(x.coin.sym))).map(x => zonderInstap(x.b))));
      },
      candles: (sym: string, n?: number) => knip(coinVoor(sym), n),
      aantalCandles: (sym: string) => tmIndex(coinVoor(sym).datum, sd) + 1,
      omzetMediaan: (sym: string, n: number) => {
        const c = coinVoor(sym), j = tmIndex(c.datum, sd);
        if (!Number.isInteger(n) || n < 1) throw new Error(`blik: omzetMediaan over ${n} candles`);
        if (j + 1 < OMZET_MIN_CANDLES) return null;
        const aantal = Math.min(n, j + 1);
        const w = c.c.slice(j + 1 - aantal, j + 1).map(x => x.close * x.volume).sort((a, b) => a - b);
        return aantal % 2 ? w[(aantal - 1) / 2] : (w[aantal / 2 - 1] + w[aantal / 2]) / 2;
      },
      btcCandles: (n?: number) => knip(m.btc, n),
      btcEma: (lengte: number) => bevroren(m.btcEma(lengte).slice(0, tmIndex(m.btc.datum, sd) + 1)),
      btcBoven200: () => m.btcBoven200(sd),
      btc50: () => m.btc50(sd),
      breedteStijgt: () => m.breedteStijgt(sd),
      posities: () => posSnap,
    });
  };
  // De standaardkandidaten van een signaaldag: zonder poorthaak precies de signalen van portefeuille().
  const standaardLijst = (sd: string, poortWaarde: boolean | undefined) => {
    if (!haken.poort) return signalen.get(sd) ?? [];
    return (allePerDag.get(sd) ?? []).filter(x => kiestMet(x.b, poortWaarde as boolean));
  };
  const poortFn = haken.poort?.(), dagFn = haken.dag?.();
  const kernCoins = opties.kernCoins ?? set;
  // De kern koopt in het stuk van zijn coin (SYM, SYM#1, ...) dat op de dag een candle heeft (en een
  // candle ervoor, voor het signaal). Een open kernpositie gaat uit zoals elke positie in haar eigen
  // stuk (de reparatie van paragraaf 3 per stuk); daarna mag de kern in het volgende stuk opnieuw
  // instappen als de kernregel aan staat.
  const kernStukken = haken.kern ? kernCoins.filter(c => coinVan(c.sym) === coinVan(haken.kern!.sym)) : [];
  if (haken.kern && !kernStukken.length) throw new Error(`simuleer(): kerncoin ${haken.kern.sym} staat niet in de set`);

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
      pw.v = poortFn ? poortFn(blik) : markt!.poortOpen(datums[k - 1]);
      if (typeof pw.v !== 'boolean') throw new Error('simuleer(): de poorthaak gaf geen boolean');
      const besluit = dagFn ? dagFn(blik) : {};
      for (const id of besluit.verkoop ?? []) verkoopPositie(id, d);
      if (haken.kern) {
        const wil = haken.kern.aan(blik);
        const kernId = [...posities].find(([, p]) => p.herkomst === 'kern')?.[0];
        if (!wil && kernId !== undefined) verkoopPositie(kernId, d);
        let kernCoin: Coin | undefined, j = -1;
        for (const c of kernStukken) { const x = c.datum.indexOf(d); if (x >= 1) { kernCoin = c; j = x; break; } }
        if (wil && kernId === undefined && kernCoin && !uit?.has(coinVan(kernCoin.sym))) {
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
        // Door de instapregel met de poort van die dag, zoals de kampioen, tenzij de regel dat bewust uitzet.
        if (!haken.kandidatenZonderPoort) lijst = lijst.filter(x => kiestMet(x.b, pw.v as boolean));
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

// --- de blokbootstrap van eis a (contract paragraaf 5) ------------------------------------------

export const BOOTSTRAP = { blok: 91, trekkingen: 20000, seed: 20261130 } as const;

// De generator van maandVerschil() in meting-algoritme.ts: s = s x 1664525 + 1013904223 mod 2^32, de
// update vóór het eerste getal, rnd = s / 2^32. De zelftoets legt hem naast de tekst in dat bestand.
export function generator(seed: number): () => number {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

// Het aantal van de 20000 trekkingen met een gemiddeld verschil van nul of lager. Per trekking
// ceil(n/91) blokken van 91 aaneengesloten dagen, elk met een start floor(rnd() x n) op een kring,
// afgekapt op n dagen. Elke aanroep begint de generator opnieuw met de vaste seed.
export function bootstrapAantal(d: readonly number[]): number {
  const n = d.length;
  if (n === 0) throw new Error('bootstrapAantal(): geen dagen');
  const rnd = generator(BOOTSTRAP.seed);
  const blokken = Math.ceil(n / BOOTSTRAP.blok);
  let aantal = 0;
  for (let r = 0; r < BOOTSTRAP.trekkingen; r++) {
    let som = 0, genomen = 0;
    for (let b = 0; b < blokken; b++) {
      const start = Math.floor(rnd() * n);
      const lengte = Math.min(BOOTSTRAP.blok, n - genomen);
      for (let j = 0; j < lengte; j++) som += d[(start + j) % n];
      genomen += lengte;
    }
    if (som / n <= 0) aantal++;
  }
  return aantal;
}

// --- het type van een hypothese (voor de baanbestanden) ----------------------------------------

export type Baan = 'poort' | 'uitstap' | 'selectie';
export type Eis = 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 'h' | 'i';
// Een getalsinstelling, of een rijtje dat samen verschuift (één instelling, contract paragraaf 6).
export type Waarde = number | readonly number[];
// De soort van een getalsinstelling bepaalt de afronding van eis f: 'aantal' (dagen, coins, candles en
// andere aantallen: hele getallen), 'procent' (een fractie, 0,35 = 35%: een heel procent) en 'factor'
// (zoals een ATR-veelvoud: op 0,1).
export type InstellingSoort = 'aantal' | 'procent' | 'factor';
// Een getalsinstelling met haar soort, het midden en de twee buren voor eis f, expliciet en al afgerond.
export interface Instelling { readonly naam: string; readonly soort: InstellingSoort; readonly midden: Waarde; readonly buren: readonly [Waarde, Waarde] }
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
  readonly controle?: { readonly vraag: string };   // precies bij H6 (de controle): uitkomst alleen "gemeten"
  // Walk-forward (contract paragraaf 4): een verzameling instellingen om uit te kiezen. Niet gebouwd:
  // een hypothese met een keuzeset wordt geweigerd.
  readonly keuzeset?: readonly Readonly<Record<string, Waarde>>[];
  readonly variant?: VariantDef;
}

const vorm = (w: Waarde) => (typeof w === 'number' ? 'getal' : `rijtje van ${w.length}`);
// Controleert de vorm van een hypothese. Weigert walk-forward. De eisen aan K en de variant controleert beoordeel.ts.
export function controleerHypothese(h: Hypothese): void {
  if (h.keuzeset !== undefined) throw new Error(`Hypothese ${h.id}: een keuzeset vraagt walk-forward (contract paragraaf 4), en die is niet gebouwd. Open punt; deze hypothese draait niet.`);
  if (!/^H[1-8]v?$/.test(h.id)) throw new Error(`Hypothese ${h.id}: een id is H1 tot en met H8, met een 'v' voor een variant (contract paragraaf 7 en 9)`);
  if ((h.variant !== undefined) !== h.id.endsWith('v')) throw new Error(`Hypothese ${h.id}: een variant (id op 'v') heeft variantvelden, een andere hypothese niet`);
  if ((h.controle !== undefined) !== (h.id === 'H6')) throw new Error(`Hypothese ${h.id}: ${h.id === 'H6' ? 'H6 is de controle en heeft het veld controle' : 'alleen H6 heeft het veld controle'} (contract paragraaf 5 en 7)`);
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

// --- de volledige beoordeling van een uitdager -------------------------------------------------

// De reeksen van de kampioen en BTC houden waartegen een uitdager gemeten wordt (uit het
// bevriezingsbestand bij een run, vers gerekend in de zelftoets).
// `delisting` is de kampioen op de HOLDOUT met delisting op -90% (eis i).
export interface KampReeksen { hoofd: readonly number[]; holdout: readonly number[]; delisting: readonly number[]; btcHouden: readonly number[] }

// Hoe een uitdager draait: op de hoofdset of de holdout, met of zonder delisting op -90%, met andere
// waarden (een buur) of zonder de 3 coins van eis d(2).
export interface DraaiOpties { waarden?: Readonly<Record<string, Waarde>>; set: 'hoofd' | 'holdout'; delisting?: boolean; uitgesloten?: ReadonlySet<string> }
export interface Uitdager {
  naam: string;
  instellingen: readonly Instelling[];
  metKern: boolean;                 // een vaste BTC-kern (H1, H1v): BTC valt buiten de keuze van d(2)
  draai(o: DraaiOpties): SimUitkomst;
}
export const DELISTING_VERLIES = 0.9;

const middenVan = (ins: readonly Instelling[]) => Object.fromEntries(ins.map(i => [i.naam, i.midden])) as Record<string, Waarde>;
const setVan = (sets: Sets, w: 'hoofd' | 'holdout') => (w === 'hoofd' ? sets.set148 : sets.holdout);
const metDelisting = (s: Strategie, aan?: boolean): Strategie => (aan ? { ...s, delistingVerlies: DELISTING_VERLIES } : s);

// Een hypothese als uitdager: de kampioen met de haken van haar regel. De kern koopt BTC uit
// `sets.kernCoins` (bij de loop de hoofdset, ook op de holdout, contract lezing 5); poort, breedte en
// BTC komen uit `sets.markt`. Alleen H1 en H1v mogen een kern instellen, en alleen op BTC (contract
// paragraaf 5, "Vaste BTC-kern"). Die controle geldt voor elke aanroep van de regel (midden, buren,
// holdout, delisting, d(2)), en de simulator controleert de kern daarna nog eens zelf.
function controleerKern(h: Hypothese, haken: Haken): boolean {
  if (!haken.kern) return false;
  if (!/^H1v?$/.test(h.id)) throw new Error(`Hypothese ${h.id}: alleen H1 en H1v mogen een vaste kern instellen (contract paragraaf 5)`);
  if (coinVan(haken.kern.sym) !== 'BTC') throw new Error(`Hypothese ${h.id}: de vaste kern is een BTC-kern, niet ${haken.kern.sym}`);
  return true;
}
// Een diep bevroren kopie van wat een baanbestand exporteert: gewone objecten en rijtjes worden
// gekopieerd (een getter wordt één keer gelezen) en bevroren, getallen en teksten blijven, functies
// blijven functies (bevroren). Elk ander soort object wordt geweigerd.
export function diepBevroren(x: unknown, pad: string): unknown {
  if (typeof x === 'function') return Object.freeze(x);
  if (x === null || typeof x !== 'object') return x;
  if (Array.isArray(x)) return Object.freeze(x.map((y, k) => diepBevroren(y, `${pad}[${k}]`)));
  const proto = Object.getPrototypeOf(x);
  if (proto !== Object.prototype && proto !== null) throw new DataFout(`${pad}: alleen gewone objecten, rijtjes, getallen, teksten en functies`);
  const uit: Record<string, unknown> = {};
  for (const k of Object.keys(x)) uit[k] = diepBevroren((x as Record<string, unknown>)[k], `${pad}.${k}`);
  return Object.freeze(uit);
}
export const bevrorenHypothese = (h: Hypothese): Hypothese => diepBevroren(h, `hypothese ${String(h?.id)}`) as Hypothese;
// Elke aanroep van de regel krijgt een nieuw bevroren object met de waarden.
const verseWaarden = (w: Readonly<Record<string, Waarde>>): Readonly<Record<string, Waarde>> =>
  Object.freeze(Object.fromEntries(Object.entries(w).map(([k, v]) => [k, typeof v === 'number' ? v : Object.freeze([...v])])));
export function uitdagerVan(h0: Hypothese, sets: Sets): Uitdager {
  const h = bevrorenHypothese(h0);
  const midden = middenVan(h.instellingen);
  const metKern = controleerKern(h, h.regel(verseWaarden(midden)));
  return {
    naam: h.id, instellingen: h.instellingen, metKern,
    draai: o => {
      const haken = h.regel(verseWaarden(o.waarden ?? midden));
      if (controleerKern(h, haken) !== metKern) throw new Error(`Hypothese ${h.id}: de regel heeft bij deze waarden ${metKern ? 'geen' : 'wel een'} kern, bij het midden ${metKern ? 'wel' : 'niet'}`);
      return simuleer(setVan(sets, o.set), metDelisting(kampioen(), o.delisting), sets.datums,
        { haken, markt: sets.markt, kernCoins: sets.kernCoins, uitgesloten: o.uitgesloten });
    },
  };
}

// Proefuitdagers die al bekeken zijn (Nu) of kunstmatig zijn (de kampioen met een vaste dagelijkse
// opslag in log-groei). Alleen voor de zelftoets en voor een proefrun tegen een proefbevriezing.
export const OPSLAG = 0.0001;
export type ProefSoort = 'nu' | 'opslag';
export function proefUitdager(soort: ProefSoort, sets: Sets): Uitdager {
  if (soort === 'nu') return { naam: 'Nu (proef)', instellingen: [], metKern: false,
    draai: o => simuleer(setVan(sets, o.set), metDelisting(nu(), o.delisting), sets.datums, { markt: sets.markt, uitgesloten: o.uitgesloten }) };
  return { naam: `kampioen plus ${OPSLAG} per dag (proef)`, instellingen: [], metKern: false,
    draai: o => {
      const u = simuleer(setVan(sets, o.set), metDelisting(kampioen(), o.delisting), sets.datums, { markt: sets.markt, uitgesloten: o.uitgesloten });
      return { ...u, vermogen: u.vermogen.map((v, t) => v * Math.exp(OPSLAG * t)) };
    } };
}

// Alle runs van één beoordeling en daarna eis a tot en met i. `voortgang` krijgt alleen de vaste namen
// van de stappen, geen getallen uit de uitslag. Eis i rekent op de holdout met delisting op -90%
// (contract paragraaf 5, eis i), tegen kamp.delisting (de bevroren holdoutreeks met die regel).
export function beoordeelUitdager(u: Uitdager, kamp: KampReeksen, sets: Sets, K: number, controle: { vraag: string } | undefined, voortgang: (s: string) => void): { beoordeling: B.Beoordeling; drie: [string, number][]; hoofd: SimUitkomst } {
  B.controleerK(K);
  voortgang('hoofdset, het midden');
  const hoofd = u.draai({ set: 'hoofd' });
  const buren: B.Buur[] = [];
  for (const i of u.instellingen) for (const welke of [0, 1] as const) {
    voortgang(`buur van ${i.naam}`);
    const waarden = { ...middenVan(u.instellingen), [i.naam]: i.buren[welke] };
    buren.push({ naam: i.naam, welke, waarde: i.buren[welke], vermogen: u.draai({ set: 'hoofd', waarden }).vermogen });
  }
  voortgang('holdout');
  const holdout = u.draai({ set: 'holdout' });
  voortgang('holdout met delisting op -90%');
  const delisting = u.draai({ set: 'holdout', delisting: true });
  voortgang('eis d(2): uitdager en kampioen opnieuw zonder de 3 coins');
  const keuze = B.kiesDrie(hoofd.posities, KOSTEN, u.metKern);
  const uitgesloten = new Set(keuze.coins);
  const d2u = u.draai({ set: 'hoofd', uitgesloten });
  const d2k = simuleer(sets.set148, kampioen(), sets.datums, { markt: sets.markt, uitgesloten });
  voortgang('eisen a tot en met i');
  const bull = bullDagen(sets.markt, sets.datums);
  const beoordeling = B.beoordeel({
    datums: sets.datums, bull, uitdager: hoofd.vermogen, kampioen: kamp.hoofd, btcHouden: kamp.btcHouden, trades: hoofd.trades,
    d2: { coins: keuze.coins, uitdager: d2u.vermogen, kampioen: d2k.vermogen }, instellingen: u.instellingen, buren,
    holdout: { uitdager: holdout.vermogen, kampioen: kamp.holdout }, delisting: { uitdager: delisting.vermogen, kampioen: kamp.delisting }, K, controle,
  });
  return { beoordeling, drie: keuze.bijdragen, hoofd };
}

// --- bevriezen (contract paragraaf 3, punt 1 en 2) ---------------------------------------------

const REPO = join(HIER, '..', '..', '..');
export const BEVROREN_REL = 'app/scripts/loop/bevroren.json';
export const BEVROREN = join(REPO, BEVROREN_REL);
export const UITSLAG = join(HIER, 'uitslag');
// Proefruns schrijven hier, nooit in uitslag/ (een proef-id kan zo nooit een echt id blokkeren).
export const UITSLAG_PROEF = join(HIER, 'uitslag-proef');
export const CONTRACT_REL = 'docs/algoritme-loop-plan.md';
export const CONTRACT = join(REPO, CONTRACT_REL);
export const LOGBOEK_REL = 'docs/algoritme-loop-logboek.md';
export const ENGINE_REL = 'app/src/engine';
// De bevroren bestanden (paragraaf 3 punt 1, plus het datamanifest, de tsconfig en package.json). De
// engine komt er apart bij: de tree en elk bestand.
export const BEVROREN_BESTANDEN = ['app/package-lock.json', 'app/scripts/meting-algoritme.ts', 'app/scripts/meting-kansen.ts', CONTRACT_REL,
  'app/scripts/loop/beoordeel.ts', 'app/scripts/loop/loop.ts', 'app/scripts/loop/data-manifest.json', 'app/tsconfig.json', 'app/package.json'] as const;

const git = (args: string[]) => execFileSync('git', args, { cwd: REPO, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const gitMag = (args: string[]): string | null => { try { return git(args); } catch { return null; } };
export const werkmapStatus = () => git(['status', '--porcelain']);

// Bestanden onder app/scripts en app/src die git niet als gewoon bestand ziet: genegeerd of
// uitgezonderd (`git status --porcelain --ignored`), of als ongewijzigd of skip-worktree gemarkeerd
// (`git ls-files -v`). node_modules en de data tellen niet mee.
export function verborgenBestanden(): string[] {
  const uit: string[] = [];
  const telt = (p: string) => !/(^|\/)node_modules(\/|$)/.test(p) && !/^data\//.test(p);
  for (const r of git(['status', '--porcelain', '--ignored', '--', 'app/scripts', 'app/src']).split('\n').filter(Boolean))
    if (r.startsWith('!! ') && telt(r.slice(3))) uit.push(`genegeerd of uitgezonderd: ${r.slice(3)}`);
  for (const r of git(['ls-files', '-v', '--', 'app/scripts', 'app/src']).split('\n').filter(Boolean)) {
    const tag = r[0], pad = r.slice(2);
    if (tag !== 'H' && telt(pad)) uit.push(`${/[a-z]/.test(tag) ? 'als ongewijzigd gemarkeerd' : tag === 'S' ? 'skip-worktree' : `git-status ${tag}`}: ${pad}`);
  }
  return uit;
}

// De git-blobhash van bestanden OP SCHIJF (`git hash-object`), niet uit HEAD.
export function schijfBlobs(paden: readonly string[]): string[] {
  if (!paden.length) return [];
  const uit = git(['hash-object', '--', ...paden]).split('\n');
  if (uit.length !== paden.length) throw new Error(`git hash-object gaf ${uit.length} hashes voor ${paden.length} bestanden`);
  return uit;
}
function bestandenOnder(rel: string): string[] {
  const uit: string[] = [];
  const loop = (r: string) => {
    for (const e of readdirSync(join(REPO, r), { withFileTypes: true })) {
      const p = `${r}/${e.name}`;
      if (e.isDirectory()) loop(p); else uit.push(p);
    }
  };
  loop(rel);
  return uit.sort();
}
// De hashes die de bevriezing vastlegt en elke run vergelijkt, van de bestanden op schijf. De engine:
// elk bestand op schijf heeft dezelfde blob als in de tree van HEAD en er is geen ander bestand; dan
// is de tree op schijf de tree van HEAD en geldt die hash (anders staat er 'afwijkend').
export function schijfHashes(): { hashes: Record<string, string>; engine: Record<string, string>; fouten: string[] } {
  const fouten: string[] = [];
  const opSchijf = bestandenOnder(ENGINE_REL), blobs = schijfBlobs(opSchijf);
  const engine = Object.fromEntries(opSchijf.map((p, k) => [p, blobs[k]]));
  const inHead = new Map(git(['ls-tree', '-r', 'HEAD', '--', ENGINE_REL]).split('\n').filter(Boolean).map(r => { const [meta, pad] = r.split('\t'); return [pad, meta.split(' ')[2]] as [string, string]; }));
  for (const [p, h] of Object.entries(engine)) if (inHead.get(p) !== h) fouten.push(`${p} op schijf wijkt af van HEAD`);
  for (const p of inHead.keys()) if (!(p in engine)) fouten.push(`${p} staat in HEAD maar niet op schijf`);
  const hashes: Record<string, string> = { [ENGINE_REL]: fouten.length ? 'afwijkend' : git(['rev-parse', `HEAD:${ENGINE_REL}`]) };
  const b = schijfBlobs(BEVROREN_BESTANDEN);
  BEVROREN_BESTANDEN.forEach((p, k) => { hashes[p] = b[k]; });
  return { hashes, engine, fouten };
}

// SHA-256 over de exacte doubles (8 bytes little-endian per dag).
export function reeksSha(v: readonly number[]): string {
  const buf = Buffer.alloc(8 * v.length);
  v.forEach((x, k) => buf.writeDoubleLE(x, 8 * k));
  return sha256(buf);
}

// De telling bij het bevriezen (contract paragraaf 4), uit de data van het manifest, alleen datums.
export interface SetTelling { bestanden: number; opEinde: number; kort: number; weg: number; leeg: number; naEinde: number }
export interface BevriesTelling {
  btcLaatste: string | null; btcNaEinde: number;
  historie: SetTelling; holdout: SetTelling;
  verslagNietTrading: number;            // coins in `bewaard` van holdout/_verslag.json met een status anders dan TRADING
  wegNietInVerslag: string[]; verslagNietWeg: string[];
}
export function bevriesTelling(root = DATA_ROOT): { telling: BevriesTelling; fouten: string[]; regels: string[] } {
  const fouten: string[] = [];
  const tel = (m: 'historie' | 'holdout') => {
    const eindes = eindesVan(root, m, EINDDATUM);
    const t: SetTelling = { bestanden: eindes.length, opEinde: 0, kort: 0, weg: 0, leeg: 0, naEinde: 0 };
    const weg: string[] = [];
    for (const e of eindes) {
      if (e.naEinde > 0) t.naEinde++;
      if (e.laatste === null) { t.leeg++; continue; }
      const dagen = (Date.parse(EINDDATUM) - Date.parse(e.laatste)) / DAG_MS;
      if (dagen === 0) t.opEinde++; else if (dagen >= 1 && dagen <= 3) t.kort++; else if (dagen > 3) { t.weg++; weg.push(e.bestand.slice(m.length + 1, -'.json'.length)); }
    }
    return { t, eindes, weg };
  };
  const h = tel('historie'), o = tel('holdout');
  const btc = h.eindes.find(e => e.bestand === 'historie/BTC.json');
  if (!btc) fouten.push('historie/BTC.json ontbreekt');
  else {
    if (btc.laatste !== EINDDATUM) fouten.push(`BTC heeft zijn laatste candle op ${btc.laatste}, niet op de einddatum ${EINDDATUM}`);
    if (btc.naEinde > 0) fouten.push(`BTC heeft ${btc.naEinde} candle(s) na de einddatum`);
  }
  for (const [m, x] of [['historie', h.t], ['holdout', o.t]] as const) {
    if (x.naEinde) fouten.push(`${m}: ${x.naEinde} bestand(en) met een candle na de einddatum`);
    if (x.leeg) fouten.push(`${m}: ${x.leeg} leeg bestand(en)`);
  }
  if (h.t.weg !== 0) fouten.push(`hoofdset: ${h.t.weg} bestand(en) houden meer dan 3 dagen vóór de einddatum op (moet 0 zijn): ${h.weg.join(', ')}`);
  if (o.t.kort !== 0) fouten.push(`holdout: ${o.t.kort} bestand(en) houden 1 tot 3 dagen vóór de einddatum op (moet 0 zijn)`);
  const vPad = join(root, 'holdout', '_verslag.json');
  let niet: string[] = [];
  if (!existsSync(vPad)) fouten.push('holdout/_verslag.json ontbreekt');
  else {
    const v = JSON.parse(readFileSync(vPad, 'utf8')) as { bewaard?: { coin: string; status: string }[] };
    if (!Array.isArray(v.bewaard)) fouten.push('holdout/_verslag.json heeft geen lijst bewaard');
    else niet = v.bewaard.filter(x => x.status !== 'TRADING').map(x => x.coin);
  }
  const wegSet = new Set(o.weg), nietSet = new Set(niet);
  const wegNietInVerslag = o.weg.filter(c => !nietSet.has(c)).sort(), verslagNietWeg = niet.filter(c => !wegSet.has(c)).sort();
  if (wegNietInVerslag.length || verslagNietWeg.length || wegSet.size !== nietSet.size)
    fouten.push(`holdout: de coins die meer dan 3 dagen vóór de einddatum ophouden zijn niet precies de niet-TRADING coins van _verslag.json (alleen bij de bestanden: ${wegNietInVerslag.join(', ') || 'geen'}; alleen in het verslag: ${verslagNietWeg.join(', ') || 'geen'})`);
  const telling: BevriesTelling = { btcLaatste: btc?.laatste ?? null, btcNaEinde: btc?.naEinde ?? 0, historie: h.t, holdout: o.t, verslagNietTrading: nietSet.size, wegNietInVerslag, verslagNietWeg };
  const r = (m: string, x: SetTelling) => `TELLING ${m}: ${x.bestanden} bestanden, op de einddatum ${x.opEinde}, 1 tot 3 dagen ervoor ${x.kort}, meer dan 3 dagen ervoor ${x.weg}, leeg ${x.leeg}, met een candle na de einddatum ${x.naEinde}`;
  const regels = [
    `TELLING einddatum ${EINDDATUM}; BTC laatste candle ${telling.btcLaatste}, candles erna ${telling.btcNaEinde}`,
    r('hoofdset (historie)', h.t), r('holdout', o.t),
    `TELLING holdout: niet-TRADING in _verslag.json ${telling.verslagNietTrading}; gelijk aan de bestanden die meer dan 3 dagen ervoor ophouden: ${wegNietInVerslag.length || verslagNietWeg.length || wegSet.size !== nietSet.size ? 'nee' : 'ja'}`,
  ];
  return { telling, fouten, regels };
}

export type ReeksNaam = 'kampioenHoofd' | 'kampioenHoldout' | 'kampioenHoofdDelisting' | 'kampioenHoldoutDelisting' | 'btcHouden' | 'btcBoven200' | 'nuHoofd';
// Het bevriezingsbestand. `soort` zit in de SHA-256 van het bestand, en die SHA-256 staat in het
// logboek (regel BEVROREN): een met de hand omgezette soort past daar niet meer bij. `tak` is de
// looptak: de TOP waaraan elke run het logboek leest (versie 3).
export interface Bevroren {
  versie: 3; soort: 'echt' | 'proef'; gemaakt: string; commit: string; tak: string; werkmapSchoon: boolean; node: string;
  hashes: Record<string, string>; engineBestanden: Record<string, string>;
  manifestSha256: string; einddatum: string; eindTellingen: Record<string, EindTelling>; telling: BevriesTelling;
  datums: string[];
  reeksen: Record<ReeksNaam, { vermogen: number[]; sha256: string }>;
}

export function berekenReeksen(sets: Sets): Record<ReeksNaam, number[]> {
  const o = { markt: sets.markt };
  const ij = ijklijnen(sets);
  return {
    kampioenHoofd: simuleer(sets.set148, kampioen(), sets.datums, o).vermogen,
    kampioenHoldout: simuleer(sets.holdout, kampioen(), sets.datums, o).vermogen,
    kampioenHoofdDelisting: simuleer(sets.set148, metDelisting(kampioen(), true), sets.datums, o).vermogen,
    kampioenHoldoutDelisting: simuleer(sets.holdout, metDelisting(kampioen(), true), sets.datums, o).vermogen,
    btcHouden: ij.btcHouden.vermogen, btcBoven200: ij.btcBoven200.vermogen,
    nuHoofd: simuleer(sets.set148, nu(), sets.datums, o).vermogen,
  };
}

// De reproductiecontrole (paragraaf 3, slot): de simulator met de hypothese uitgeschakeld geeft elke
// bevroren reeks bit voor bit terug, en elke bevroren reeks heeft nog zijn eigen SHA-256.
export function controleerReproductie(bev: Bevroren, sets: Sets): { ok: boolean; regels: string[] } {
  const regels: string[] = [];
  let ok = true;
  if (bev.datums.length !== sets.datums.length || bev.datums.some((d, k) => d !== sets.datums[k])) { ok = false; regels.push('nee  de datums wijken af van de bevroren datums'); }
  const nu = berekenReeksen(sets);
  for (const naam of Object.keys(nu) as ReeksNaam[]) {
    const b = bev.reeksen[naam];
    if (!b) { ok = false; regels.push(`nee  ${naam}: ontbreekt in het bevriezingsbestand`); continue; }
    const shaOk = reeksSha(b.vermogen) === b.sha256;
    const r = reeksGelijk(nu[naam], b.vermogen);
    const gelijk = r.gelijk === r.dagen && nu[naam].length === b.vermogen.length;
    if (!shaOk || !gelijk) ok = false;
    regels.push(`${shaOk && gelijk ? 'ja ' : 'nee'}  ${naam}: ${r.gelijk} van ${r.dagen} dagen bit voor bit gelijk, eigen SHA-256 ${shaOk ? 'klopt' : 'klopt niet'}`);
  }
  return { ok, regels };
}

// Paragraaf 10a en 14 van het contract moeten ingevuld zijn vóór een echte bevriezing: geen "OPEN" of
// "Nog niet ingevuld" in 10a, geen "(OPEN" in 14 (hoofdletters; "open posities" telt niet).
export function contractOpen(tekst: string): string[] {
  const deel = (van: RegExp, tot: RegExp) => {
    const a = tekst.search(van);
    if (a < 0) return null;
    const regelEinde = tekst.indexOf('\n', a);
    const kop = tekst.slice(a, regelEinde < 0 ? tekst.length : regelEinde);
    const rest = regelEinde < 0 ? '' : tekst.slice(regelEinde + 1), b = rest.search(tot);
    return kop + '\n' + (b < 0 ? rest : rest.slice(0, b));
  };
  const uit: string[] = [];
  const p10a = deel(/^### 10a\./m, /^## /m), p14 = deel(/^## 14\./m, /^(## |---)/m);
  if (p10a === null) uit.push('paragraaf 10a niet gevonden');
  else if (/\bOPEN\b/.test(p10a) || p10a.includes('Nog niet ingevuld')) uit.push('paragraaf 10a bevat nog "OPEN" of "Nog niet ingevuld"');
  if (p14 === null) uit.push('paragraaf 14 niet gevonden');
  else if (p14.includes('(OPEN')) uit.push('paragraaf 14 bevat nog "(OPEN"');
  return uit;
}

// De regel-alinea van een hypothese in paragraaf 7 van het contract: de alinea die begint met
// "*Regel*:" onder de kop "### Hn.", tot de eerstvolgende lege regel. Voor de variantcontrole (welke
// getallen al in de regel staan).
export function regelAlinea(tekst: string, id: string): string | undefined {
  const regels = tekst.split('\n');
  const kop = regels.findIndex(r => r.startsWith(`### ${id}.`));
  if (kop < 0) return undefined;
  for (let k = kop + 1; k < regels.length && !/^##/.test(regels[k]); k++) {
    if (!regels[k].startsWith('*Regel*:')) continue;
    const uit: string[] = [];
    for (let j = k; j < regels.length && regels[j].trim() !== ''; j++) uit.push(regels[j]);
    return uit.join('\n');
  }
  return undefined;
}

const binnen = (map: string, pad: string) => { const r = relative(resolve(map), resolve(pad)); return r === '' || (!r.startsWith('..') && !r.startsWith('/')); };

export async function bevries(pad: string, proef: boolean, print = console.log): Promise<Bevroren> {
  const redenen: string[] = [];
  if (existsSync(pad)) redenen.push(`${pad} bestaat al; een bevriezing wordt niet overschreven`);
  const status = werkmapStatus(), verborgen = verborgenBestanden();
  const sh = schijfHashes();
  const tak = gitMag(['symbolic-ref', '--short', '-q', 'HEAD']);
  if (!tak) redenen.push('HEAD staat los (geen tak); de bevriezing legt de looptak vast, dus bevries op de looptak');
  else if (!TAK_PATROON.test(tak)) redenen.push(`de tak ${tak} is geen geldige naam voor de looptak`);
  if (proef) {
    if (binnen(REPO, pad)) redenen.push('een proefbevriezing hoort buiten de repo (--uit <map>)');
  } else {
    if (resolve(pad) !== BEVROREN) redenen.push(`een echte bevriezing gaat naar ${BEVROREN_REL}`);
    if (status) redenen.push('de werkmap is niet schoon (git status --porcelain is niet leeg)');
    redenen.push(...verborgen.map(v => `onder app/scripts of app/src: ${v}`));
    redenen.push(...sh.fouten);
    redenen.push(...contractOpen(readFileSync(CONTRACT, 'utf8')).map(r => `het contract: ${r}`));
  }
  if (redenen.length) throw new DataFout(`Bevriezing geweigerd:\n  ${redenen.join('\n  ')}`);
  if (proef) print(`PROEFBEVRIEZING naar ${pad}. Niet voor een echte run.${status ? ' Let op: de werkmap is niet schoon.' : ''}`);
  const commit = git(['rev-parse', 'HEAD']);
  await laadHarnas(print);   // data tegen het manifest, en de controles op de einddatum
  const tl = bevriesTelling();
  for (const r of tl.regels) print(r);
  if (tl.fouten.length) throw new DataFout(`Bevriezing geweigerd: de telling van contract paragraaf 4 klopt niet:\n  ${tl.fouten.join('\n  ')}`);
  const sets = laadSets(print);
  const reeksen = berekenReeksen(sets);
  const bev: Bevroren = {
    versie: 3, soort: proef ? 'proef' : 'echt', gemaakt: new Date().toISOString(), commit, tak: tak!, werkmapSchoon: !status, node: process.version,
    hashes: sh.hashes, engineBestanden: sh.engine, manifestSha256: sha256(readFileSync(MANIFEST)), einddatum: EINDDATUM, eindTellingen: eindTellingen(), telling: tl.telling,
    datums: sets.datums,
    reeksen: Object.fromEntries(Object.entries(reeksen).map(([n, v]) => [n, { vermogen: v, sha256: reeksSha(v) }])) as Bevroren['reeksen'],
  };
  mkdirSync(dirname(pad), { recursive: true });
  writeFileSync(pad, JSON.stringify(bev) + '\n', { flag: 'wx' });
  const bevSha = sha256(readFileSync(pad));
  print(`Bevriezingsbestand geschreven: ${pad} (sha256 ${bevSha}), ${sets.datums.length} dagen.`);
  print('');
  print('Blok voor docs/algoritme-loop-logboek.md (zo overnemen, in een codeblok; alleen de regel BEVROREN wordt door het script gelezen):');
  print('');
  for (const r of logboekBlok(bev, bevSha)) print(r);
  return bev;
}
export function logboekBlok(bev: Bevroren, bevSha: string): string[] {
  return [
    `BEVROREN sha256=${bevSha} commit=${bev.commit} tak=${bev.tak}`,
    `soort ${bev.soort}, gemaakt ${bev.gemaakt}, werkmap schoon ${bev.werkmapSchoon ? 'ja' : 'nee'}, node ${bev.node}`,
    ...Object.entries(bev.hashes).map(([p, h]) => `${h}  ${p}`),
    `${Object.keys(bev.engineBestanden).length} bestanden onder ${ENGINE_REL}, elk met zijn blobhash in het bevriezingsbestand`,
    `data-manifest.json sha256 ${bev.manifestSha256}, einddatum ${bev.einddatum}, ${bev.datums.length} dagen (${bev.datums[0]} t/m ${bev.datums[bev.datums.length - 1]})`,
    `TELLING BTC laatste candle ${bev.telling.btcLaatste}, candles erna ${bev.telling.btcNaEinde}`,
    ...(['historie', 'holdout'] as const).map(m => { const x = bev.telling[m]; return `TELLING ${m}: ${x.bestanden} bestanden, op de einddatum ${x.opEinde}, 1 tot 3 dagen ervoor ${x.kort}, meer dan 3 dagen ervoor ${x.weg}`; }),
    `TELLING holdout: niet-TRADING in _verslag.json ${bev.telling.verslagNietTrading}, gelijk aan de bestanden die meer dan 3 dagen ervoor ophouden: ${bev.telling.wegNietInVerslag.length + bev.telling.verslagNietWeg.length === 0 ? 'ja' : 'nee'}`,
    ...Object.entries(bev.reeksen).map(([n, r]) => `reeks ${n}: sha256 ${r.sha256}`),
    'LEZING omzetMediaan (H5, H6): bij een even aantal candles het gemiddelde van de twee middelste (mediaan() in meting-kansen.ts neemt de bovenste; het contract zegt niets)',
  ];
}

// --- het logboek (contract paragraaf 6 en 9) ---------------------------------------------------
//
// Het script leest uit docs/algoritme-loop-logboek.md alleen regels die aan het begin van de regel
// met een van deze woorden beginnen (in een codeblok of los), precies in deze vorm, velden met één
// spatie ertussen:
//   BEVROREN sha256=<64 hex> commit=<40 hex> tak=<naam van de looptak>
//   VOOR-RUN id=<id> K=<geheel getal> baan=<poort|uitstap|selectie> baanhash=<40 hex>
//   CODEFIX id=<id> K=<geheel getal> baan=<poort|uitstap|selectie> baanhash=<40 hex>
//   ZONDER-UITSLAG id=<id>     een run die als run telt zonder uitslagbestand, of na drie technisch
//                              mislukte pogingen (paragraaf 6 en 9): verworpen, elke eis nee
//   GEEN-VARIANT id=<Hn>       in de variantronde: deze verworpen hypothese krijgt geen variant
//   VARIANTRONDE-DICHT         de variantronde is helemaal vastgelegd (paragraaf 9 punt 3)
// baanhash is `git hash-object app/scripts/loop/baan-<baan>.ts` van het baanbestand in die commit.
// Een regel die met zo'n woord begint maar niet in deze vorm staat, is een fout.

export interface LogRegel { soort: 'VOOR-RUN' | 'CODEFIX'; id: string; K: number; baan: Baan; baanhash: string; regel: number; tekst: string }
export interface Logboek {
  bevroren: { sha256: string; commit: string; tak: string; regel: number }[];
  regels: LogRegel[];
  zonder: { id: string; regel: number }[];
  geenVariant: { id: string; regel: number }[];
  dicht: number[];
  fouten: string[];
}
export const TAK_PATROON = /^[A-Za-z0-9][A-Za-z0-9._/-]*$/;
export function leesLogboek(tekst: string): Logboek {
  const lb: Logboek = { bevroren: [], regels: [], zonder: [], geenVariant: [], dicht: [], fouten: [] };
  tekst.split('\n').forEach((r0, k) => {
    const r = r0.replace(/\r$/, ''), nr = k + 1;
    if (/^BEVROREN\b/.test(r)) {
      const m = /^BEVROREN sha256=([0-9a-f]{64}) commit=([0-9a-f]{40}) tak=(\S+)$/.exec(r);
      if (!m || !TAK_PATROON.test(m[3])) lb.fouten.push(`regel ${nr}: BEVROREN niet in de vorm "BEVROREN sha256=<64 hex> commit=<40 hex> tak=<naam>"`);
      else lb.bevroren.push({ sha256: m[1], commit: m[2], tak: m[3], regel: nr });
    } else if (/^(VOOR-RUN|CODEFIX)\b/.test(r)) {
      const m = /^(VOOR-RUN|CODEFIX) id=([A-Za-z0-9]+) K=(\d+) baan=(poort|uitstap|selectie) baanhash=([0-9a-f]{40})$/.exec(r);
      if (!m) lb.fouten.push(`regel ${nr}: niet in de vorm "${r.split(' ')[0]} id=<id> K=<getal> baan=<baan> baanhash=<40 hex>"`);
      else lb.regels.push({ soort: m[1] as LogRegel['soort'], id: m[2], K: Number(m[3]), baan: m[4] as Baan, baanhash: m[5], regel: nr, tekst: r });
    } else if (/^ZONDER-UITSLAG\b/.test(r)) {
      const m = /^ZONDER-UITSLAG id=([A-Za-z0-9]+)$/.exec(r);
      if (!m) lb.fouten.push(`regel ${nr}: niet in de vorm "ZONDER-UITSLAG id=<id>"`);
      else lb.zonder.push({ id: m[1], regel: nr });
    } else if (/^GEEN-VARIANT\b/.test(r)) {
      const m = /^GEEN-VARIANT id=([A-Za-z0-9]+)$/.exec(r);
      if (!m) lb.fouten.push(`regel ${nr}: niet in de vorm "GEEN-VARIANT id=<Hn>"`);
      else lb.geenVariant.push({ id: m[1], regel: nr });
    } else if (/^VARIANTRONDE-DICHT\b/.test(r)) {
      if (r !== 'VARIANTRONDE-DICHT') lb.fouten.push(`regel ${nr}: niet in de vorm "VARIANTRONDE-DICHT"`);
      else lb.dicht.push(nr);
    }
  });
  return lb;
}
const nVan = (id: string) => Number(/^[HP](\d+)/.exec(id)?.[1]);
const ACHT = ['H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'H7', 'H8'] as const;
// De controles van paragraaf 6 en 9 op het hele logboek. Een echte run kijkt naar de ids H1 tot en met
// H8 en H1v tot en met H8v; een proefrun alleen naar P1, P2, ... (met dezelfde regel: Pn heeft K = 40 + n).
// Regels van de andere soort tellen niet mee, zodat een proef nooit een echt id raakt. GEEN-VARIANT en
// VARIANTRONDE-DICHT horen alleen bij de echte loop.
export function controleerLogboek(lb: Logboek, echt: boolean): string[] {
  const fouten = [...lb.fouten];
  const eigen = (id: string) => (echt ? /^H[1-8]v?$/.test(id) : /^P[1-9]\d*$/.test(id));
  const bekend = (id: string) => /^H[1-8]v?$/.test(id) || /^P[1-9]\d*$/.test(id);
  for (const r of [...lb.regels, ...lb.zonder]) if (!bekend(r.id)) fouten.push(`regel ${r.regel}: id ${r.id} is geen H1 tot en met H8, H1v tot en met H8v of proef-id`);
  const regels = lb.regels.filter(r => eigen(r.id));
  if (lb.bevroren.length !== 1) fouten.push(`het logboek heeft ${lb.bevroren.length} regels BEVROREN, verwacht precies 1`);
  else if (regels.length && regels[0].regel < lb.bevroren[0].regel) fouten.push('de regel BEVROREN staat na een regel VOOR-RUN of CODEFIX');
  const voor = regels.filter(r => r.soort === 'VOOR-RUN');
  const perId = new Map<string, LogRegel>();
  for (const r of voor) { if (perId.has(r.id)) fouten.push(`regel ${r.regel}: ${r.id} heeft al een regel VOOR-RUN (regel ${perId.get(r.id)!.regel})`); else perId.set(r.id, r); }
  const perK = new Map<number, string>();
  for (const r of voor) { const a = perK.get(r.K); if (a !== undefined && a !== r.id) fouten.push(`regel ${r.regel}: K = ${r.K} is al aan ${a} gegeven`); else perK.set(r.K, r.id); }
  const basis = voor.filter(r => !r.id.endsWith('v')), varianten = voor.filter(r => r.id.endsWith('v'));
  for (const r of basis) if (r.K !== 40 + nVan(r.id)) fouten.push(`regel ${r.regel}: ${r.id} heeft K = ${r.K}, verwacht ${40 + nVan(r.id)} (${echt ? 'H1 tot en met H8 hebben K = 41 tot en met 48' : 'Pn heeft K = 40 + n'})`);
  for (let k = 1; k < basis.length; k++) if (nVan(basis[k].id) < nVan(basis[k - 1].id)) fouten.push(`regel ${basis[k].regel}: ${basis[k].id} staat na ${basis[k - 1].id}; de volgorde is H1 tot en met H8`);
  varianten.forEach((r, k) => {
    if (!echt) { fouten.push(`regel ${r.regel}: een proef heeft geen variant`); return; }
    if (r.K !== 49 + k) fouten.push(`regel ${r.regel}: ${r.id} heeft K = ${r.K}, verwacht ${49 + k} (de K's van de varianten lopen zonder gat op vanaf 49, in de volgorde H1v tot en met H8v)`);
    if (k > 0 && nVan(r.id) <= nVan(varianten[k - 1].id)) fouten.push(`regel ${r.regel}: ${r.id} staat na ${varianten[k - 1].id}; de volgorde is H1v tot en met H8v`);
    for (const h of ACHT) { const x = perId.get(h); if (!x || x.regel > r.regel) { fouten.push(`regel ${r.regel}: de variant ${r.id} staat vóór de regel VOOR-RUN van ${h} (eerst alle acht, paragraaf 9)`); break; } }
  });
  for (const r of regels.filter(x => x.soort === 'CODEFIX')) {
    const v = perId.get(r.id);
    if (!v || v.regel > r.regel) fouten.push(`regel ${r.regel}: CODEFIX voor ${r.id} zonder eerdere regel VOOR-RUN`);
    else if (v.K !== r.K || v.baan !== r.baan) fouten.push(`regel ${r.regel}: CODEFIX voor ${r.id} met K = ${r.K} en baan ${r.baan}, de regel VOOR-RUN heeft K = ${v.K} en baan ${v.baan}`);
  }
  const zonderGezien = new Set<string>();
  for (const z of lb.zonder.filter(x => eigen(x.id))) {
    if (zonderGezien.has(z.id)) fouten.push(`regel ${z.regel}: ${z.id} heeft al een regel ZONDER-UITSLAG`);
    zonderGezien.add(z.id);
    const v = perId.get(z.id);
    if (!v || v.regel > z.regel) fouten.push(`regel ${z.regel}: ZONDER-UITSLAG voor ${z.id} zonder eerdere regel VOOR-RUN`);
  }
  if (!echt) return fouten;
  const geenGezien = new Set<string>();
  for (const g of lb.geenVariant) {
    if (!/^H[1-8]$/.test(g.id) || g.id === 'H6') fouten.push(`regel ${g.regel}: GEEN-VARIANT voor ${g.id}: alleen voor H1 tot en met H8, niet voor H6 (paragraaf 9)`);
    if (geenGezien.has(g.id)) fouten.push(`regel ${g.regel}: ${g.id} heeft al een regel GEEN-VARIANT`);
    geenGezien.add(g.id);
    if (perId.has(`${g.id}v`)) fouten.push(`regel ${g.regel}: ${g.id} heeft zowel een variant (${g.id}v) als een regel GEEN-VARIANT`);
    for (const h of ACHT) { const x = perId.get(h); if (!x || x.regel > g.regel) { fouten.push(`regel ${g.regel}: GEEN-VARIANT staat vóór de regel VOOR-RUN van ${h} (eerst alle acht, paragraaf 9)`); break; } }
  }
  if (lb.dicht.length > 1) fouten.push(`het logboek heeft ${lb.dicht.length} regels VARIANTRONDE-DICHT, hoogstens 1`);
  if (lb.dicht.length) {
    const d = lb.dicht[0];
    for (const h of ACHT) { const x = perId.get(h); if (!x || x.regel > d) { fouten.push(`regel ${d}: VARIANTRONDE-DICHT staat vóór de regel VOOR-RUN van ${h}`); break; } }
    for (const r of varianten) if (r.regel > d) fouten.push(`regel ${r.regel}: de variant ${r.id} staat na VARIANTRONDE-DICHT (regel ${d}); de variantronde wordt in één keer vastgelegd`);
    for (const g of lb.geenVariant) if (g.regel > d) fouten.push(`regel ${g.regel}: GEEN-VARIANT voor ${g.id} staat na VARIANTRONDE-DICHT (regel ${d})`);
  }
  return fouten;
}
// Wat het logboek over één run zegt: de K, en de laatste regel VOOR-RUN of CODEFIX voor dit id (na een
// codefix die van de codefix). De commit die die regel toevoegde is de EIGEN COMMIT van de run.
export function logboekVoorRun(lb: Logboek, id: string, baan: string): { K: number; baanhash: string; soort: LogRegel['soort']; regel: number; tekst: string } | string {
  const eigen = lb.regels.filter(r => r.id === id);
  const v = eigen.find(r => r.soort === 'VOOR-RUN');
  if (!v) return `het logboek aan de top heeft geen regel VOOR-RUN voor ${id}`;
  if (v.baan !== baan) return `het logboek zet ${id} in baan ${v.baan}, niet ${baan}`;
  const laatste = eigen[eigen.length - 1];
  return { K: v.K, baanhash: laatste.baanhash, soort: laatste.soort, regel: laatste.regel, tekst: laatste.tekst };
}

// De rondes van paragraaf 9, op het logboek aan de TOP van de looptak en de uitslagbestanden daar.
// `uitkomst(id)` is de uitkomst in uitslag/<id>.json aan de top (undefined als het bestand er niet
// is); `opEigen(id)` zegt of uitslag/<id>.json in de eigen commit van deze run staat.
//   - H1 tot en met H8: alle acht regels VOOR-RUN staan er (volgorde en K controleert controleerLogboek).
//   - Een variant: elk van de acht heeft een uitslagbestand of ZONDER-UITSLAG; minder dan twee
//     mogelijke finalisten (kandidaat of bewezen, zonder H6 en H5: H5 is een kandidaat zonder
//     kluistoets); elke verworpen hypothese met uitslagbestand heeft precies één van VOOR-RUN voor haar
//     variant of GEEN-VARIANT, een id met ZONDER-UITSLAG zonder uitslagbestand geen variant (GEEN-VARIANT
//     mag, hoeft niet), een andere geen van beide; VARIANTRONDE-DICHT staat er; en op de eigen commit van
//     de variant hadden alle acht al een definitieve uitslag.
//   - Een id met een regel ZONDER-UITSLAG draait niet meer.
export interface RondeStand { uitkomst(id: string): string | undefined; opEigen(id: string): boolean }
export function rondeFouten(lb: Logboek, id: string, stand: RondeStand): string[] {
  const f: string[] = [];
  const voor = new Map(lb.regels.filter(r => r.soort === 'VOOR-RUN').map(r => [r.id, r] as const));
  const zonder = new Map(lb.zonder.map(z => [z.id, z.regel] as const));
  if (zonder.has(id)) f.push(`${id} heeft een regel ZONDER-UITSLAG: deze run telt al als run zonder uitslagbestand (paragraaf 9)`);
  const ontbreekt = ACHT.filter(h => !voor.has(h));
  if (ontbreekt.length) f.push(`aan de top staat nog geen regel VOOR-RUN voor ${ontbreekt.join(', ')}; eerst alle acht commits vóór de run, dan pas de eerste run (paragraaf 9 punt 1)`);
  if (!id.endsWith('v')) return f;
  const uit = new Map(ACHT.map(h => [h, stand.uitkomst(h)] as const));
  const open = ACHT.filter(h => uit.get(h) === undefined && !zonder.has(h));
  if (open.length) f.push(`aan de top heeft ${open.join(', ')} nog geen definitieve uitslag (uitslagbestand of ZONDER-UITSLAG); de variantronde komt na alle acht (paragraaf 9 punt 1)`);
  const onleesbaar = ACHT.filter(h => { const u = uit.get(h); return u !== undefined && !['verworpen', 'kandidaat', 'bewezen', 'gemeten'].includes(u); });
  if (onleesbaar.length) f.push(`het uitslagbestand van ${onleesbaar.join(', ')} aan de top heeft geen leesbare uitkomst`);
  const finalisten = ACHT.filter(h => h !== 'H5' && h !== 'H6' && (uit.get(h) === 'kandidaat' || uit.get(h) === 'bewezen'));
  if (finalisten.length >= 2) f.push(`er zijn ${finalisten.length} mogelijke finalisten (${finalisten.join(', ')}): dan komen er geen varianten en stopt de loop (paragraaf 9 punt 2)`);
  const geen = new Set(lb.geenVariant.map(g => g.id));
  for (const h of ACHT) {
    const u = uit.get(h);
    const verworpen = u === 'verworpen';
    if (u === undefined && zonder.has(h) && voor.has(`${h}v`)) f.push(`${h} heeft een regel ZONDER-UITSLAG en geen uitslagbestand: deze run is verworpen en krijgt geen variant, dus geen regel VOOR-RUN voor ${h}v (paragraaf 9 punt 1)`);
    const n = (voor.has(`${h}v`) ? 1 : 0) + (geen.has(h) ? 1 : 0);
    if (verworpen && n !== 1) f.push(`${h} is verworpen en heeft ${n === 0 ? `geen regel VOOR-RUN voor ${h}v en geen regel GEEN-VARIANT` : 'zowel een variant als GEEN-VARIANT'}; de variantronde legt voor elke verworpen hypothese precies één van beide vast (paragraaf 9 punt 3)`);
    if (!verworpen && n > 0 && u !== undefined) f.push(`${h} heeft uitkomst ${u} en krijgt geen variant en geen regel GEEN-VARIANT (paragraaf 9 punt 3)`);
  }
  if (lb.dicht.length !== 1) f.push('aan de top staat geen regel VARIANTRONDE-DICHT; de variantronde wordt eerst helemaal vastgelegd, dan pas draait de eerste variant (paragraaf 9 punt 3)');
  const eigenRegel = voor.get(id);
  if (eigenRegel) {
    const nog = ACHT.filter(h => !stand.opEigen(h) && !((zonder.get(h) ?? Infinity) < eigenRegel.regel));
    if (nog.length) f.push(`op de commit vóór de run van ${id} had ${nog.join(', ')} nog geen definitieve uitslag; een variant wordt pas vastgelegd als alle acht er een hebben (paragraaf 9 punt 1)`);
  }
  return f;
}

// Hoogstens drie pogingen per id (paragraaf 9): elke poging heeft een eigen uitvoerbestand
// <id>.poging-<n>.uitvoer.txt. Geeft het nummer van de volgende poging, of de reden om te weigeren.
// `namen` zijn de bestandsnamen uit de vereniging van de map op schijf en alle refs (controleerGit).
export const MAX_POGINGEN = 3;
export function volgendePoging(namen: readonly string[], id: string): number | string {
  const nrs = [...new Set(namen)].map(n => new RegExp(`^${id}\\.poging-(\\d+)\\.uitvoer\\.txt$`).exec(n)).filter(Boolean).map(m => Number(m![1])).sort((a, b) => a - b);
  if (nrs.some((x, k) => x !== k + 1)) return `de uitvoerbestanden van ${id} hebben pogingnummers ${nrs.join(', ')}, verwacht 1 tot en met ${nrs.length}`;
  if (nrs.length >= MAX_POGINGEN) return `${id} heeft al ${nrs.length} technisch mislukte pogingen. Volgens contract paragraaf 9 telt deze run als run zonder uitslagbestand: verworpen, elke eis nee, geen variant. Zet de regel ZONDER-UITSLAG id=${id} in het logboek.`;
  return nrs.length + 1;
}

// --- de controles in git vóór een run (contract paragraaf 6 en 9) -----------------------------
//
// De EIGEN COMMIT van een id is de commit die de laatste regel VOOR-RUN of CODEFIX voor dat id aan het
// logboek toevoegde (git blame op het logboek aan de top). De TOP is de looptak die bij het bevriezen
// is vastgelegd. Een run eist:
//   - een schone werkmap;
//   - HEAD is de eigen commit, of een nakomeling die alleen uitvoerbestanden van eerdere pogingen van
//     dit id toevoegt (de herhaling van lezing 17);
//   - de eigen commit en de bevriezingscommit zijn voorouders van de top, de bevriezingscommit ook van HEAD;
//   - het logboek in HEAD, en in elke commit sinds de bevriezing die het logboek raakt, is een prefix van
//     het logboek aan de top (het logboek groeit alleen), en HEAD noemt de regel van dit id;
//   - het logboek aan de top klopt (controleerLogboek, de regel BEVROREN met deze bevriezing en tak, en
//     de rondes van paragraaf 9);
//   - de hash van het baanbestand op schijf is de baanhash van die regel;
//   - geen uitslag/<id>.json en hoogstens twee eerdere pogingen, over de map op schijf en alle refs.

export const UITSLAG_REL = 'app/scripts/loop/uitslag';
const gitRuwIn = (cwd: string) => (args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 28 });
const gitMagRuwIn = (cwd: string) => (args: string[]): string | null => { try { return gitRuwIn(cwd)(args); } catch { return null; } };
export interface GitInvoer {
  cwd: string; id: string; baan: Baan; echt: boolean; tak: string; bevSha: string; bevCommit: string;
  uitslagMap: string;            // de map voor uitslag en uitvoer, absoluut
  uitslagRel: string | null;     // dezelfde map relatief aan cwd, of null als hij buiten de repo ligt
}
export interface GitUitkomst {
  fouten: string[]; head?: string; eigen?: string; top?: string;
  regel?: { K: number; baanhash: string; soort: LogRegel['soort']; regel: number; tekst: string };
  baanHash?: string; poging?: number;
}
export function controleerGit(o: GitInvoer): GitUitkomst {
  const g = gitRuwIn(o.cwd), gm = gitMagRuwIn(o.cwd);
  const kort = (args: string[]) => gm(args)?.trim() ?? null;
  const isVoorouder = (a: string, b: string) => gm(['merge-base', '--is-ancestor', a, b]) !== null;
  const fouten: string[] = [];
  const uit: GitUitkomst = { fouten };
  const status = g(['status', '--porcelain']).trim();
  if (status) fouten.push(`de werkmap is niet schoon; commit eerst (git status --porcelain):\n${status}`);
  uit.head = g(['rev-parse', 'HEAD']).trim();
  if (!TAK_PATROON.test(o.tak)) { fouten.push(`de looptak "${o.tak}" uit de bevriezing is geen geldige naam`); return uit; }
  const top = kort(['rev-parse', '--verify', '--quiet', `refs/heads/${o.tak}^{commit}`]);
  if (!top) { fouten.push(`de looptak ${o.tak} (uit de bevriezing) bestaat niet in deze repo`); return uit; }
  uit.top = top;
  const topTekst = gm(['show', `${top}:${LOGBOEK_REL}`]);
  if (topTekst === null) { fouten.push(`${LOGBOEK_REL} staat niet aan de top van ${o.tak}`); return uit; }
  const lb = leesLogboek(topTekst);
  fouten.push(...controleerLogboek(lb, o.echt).map(f => `logboek aan de top: ${f}`));
  const bv = lb.bevroren[0];
  if (lb.bevroren.length === 1 && (bv.sha256 !== o.bevSha || bv.commit !== o.bevCommit || bv.tak !== o.tak))
    fouten.push(`logboek aan de top: de regel BEVROREN (sha256 ${bv.sha256}, commit ${bv.commit}, tak ${bv.tak}) past niet bij het bevriezingsbestand (sha256 ${o.bevSha}, commit ${o.bevCommit}, tak ${o.tak})`);
  if (!isVoorouder(o.bevCommit, uit.head)) fouten.push(`de commit van de bevriezing (${o.bevCommit}) is geen voorouder van HEAD`);
  if (!isVoorouder(o.bevCommit, top)) fouten.push(`de commit van de bevriezing (${o.bevCommit}) is geen voorouder van de top`);
  // Het logboek groeit alleen: HEAD en elke commit sinds de bevriezing die het logboek raakt.
  const headTekst = gm(['show', `HEAD:${LOGBOEK_REL}`]);
  if (headTekst === null) fouten.push(`${LOGBOEK_REL} staat niet in HEAD`);
  else if (!topTekst.startsWith(headTekst)) fouten.push('het logboek in HEAD is geen prefix van het logboek aan de top (het logboek groeit alleen)');
  for (const c of (kort(['rev-list', `${o.bevCommit}..${top}`, '--', LOGBOEK_REL]) ?? '').split('\n').filter(Boolean)) {
    const t = gm(['show', `${c}:${LOGBOEK_REL}`]);
    if (t === null || !topTekst.startsWith(t)) fouten.push(`het logboek in commit ${c} is geen prefix van het logboek aan de top (een commit heeft een regel gewijzigd of verwijderd)`);
  }
  // De regel van dit id en de eigen commit.
  const vr = logboekVoorRun(lb, o.id, o.baan);
  if (typeof vr === 'string') { fouten.push(`logboek: ${vr}`); return uit; }
  uit.regel = vr;
  const blame = kort(['blame', '--porcelain', '--ignore-revs-file', '', '-L', `${vr.regel},${vr.regel}`, top, '--', LOGBOEK_REL]);
  const eigen = blame?.split(' ')[0];
  if (!eigen || !/^[0-9a-f]{40}$/.test(eigen)) { fouten.push(`de commit die regel ${vr.regel} van het logboek toevoegde is niet te vinden`); return uit; }
  uit.eigen = eigen;
  if (!isVoorouder(eigen, top)) fouten.push(`de eigen commit ${eigen} is geen voorouder van de top`);
  if (eigen !== uit.head) {
    if (!isVoorouder(eigen, uit.head)) fouten.push(`HEAD (${uit.head}) is niet de eigen commit van ${o.id} (${eigen}, die regel ${vr.regel} van het logboek toevoegde: ${vr.soort}) en ook geen nakomeling ervan; draai de run in een eigen worktree op die commit`);
    else {
      const pogingPad = new RegExp(`^${(o.uitslagRel ?? '\u0000').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/${o.id}\\.poging-\\d+\\.uitvoer\\.txt$`);
      const anders = (kort(['diff', '--name-only', eigen, uit.head]) ?? '').split('\n').filter(p => p && !pogingPad.test(p));
      if (anders.length) fouten.push(`HEAD is een nakomeling van de eigen commit van ${o.id} (${eigen}) met andere wijzigingen dan uitvoerbestanden van ${o.id}: ${anders.join(', ')}`);
    }
  }
  if (headTekst !== null && !headTekst.split('\n').some(r => r.replace(/\r$/, '') === vr.tekst)) fouten.push(`het logboek in HEAD noemt de regel "${vr.tekst}" niet`);
  // De baanhash.
  uit.baanHash = g(['hash-object', '--', baanRel(o.baan)]).trim();
  if (uit.baanHash !== vr.baanhash) fouten.push(`de hash van ${baanRel(o.baan)} op schijf is ${uit.baanHash}, het logboek (regel ${vr.regel}, ${vr.soort}) noemt ${vr.baanhash}`);
  // De rondes van paragraaf 9 (alleen de echte loop).
  if (o.echt) {
    const rel = o.uitslagRel ?? UITSLAG_REL;
    const leesUitkomst = (ref: string, id: string) => {
      const t = gm(['show', `${ref}:${rel}/${id}.json`]);
      if (t === null) return undefined;
      try { const u = JSON.parse(t) as { beoordeling?: { uitkomst?: unknown } }; return typeof u.beoordeling?.uitkomst === 'string' ? u.beoordeling.uitkomst : 'onleesbaar'; } catch { return 'onleesbaar'; }
    };
    fouten.push(...rondeFouten(lb, o.id, { uitkomst: id => leesUitkomst(top, id), opEigen: id => leesUitkomst(eigen, id) !== undefined }).map(f => `ronde: ${f}`));
  }
  // Het uitslagbestand en de pogingen, over de map op schijf en de geschiedenis van alle refs.
  const namen = new Set<string>(existsSync(o.uitslagMap) ? readdirSync(o.uitslagMap) : []);
  if (o.uitslagRel !== null)
    for (const p of (gm(['log', '--all', '--format=', '--name-only', '--', o.uitslagRel]) ?? '').split('\n')) if (p.trim()) namen.add(p.trim().slice(p.trim().lastIndexOf('/') + 1));
  if (namen.has(`${o.id}.json`)) fouten.push(`${o.id}.json bestaat al (op schijf of in een ref): deze run is gedaan en definitief`);
  const p = volgendePoging([...namen], o.id);
  if (typeof p === 'string') fouten.push(p); else uit.poging = p;
  return uit;
}

// --- de afscherming van baanbestanden (contract paragraaf 8) ------------------------------------
//
// Mechanisch, met de syntaxboom van TypeScript (geen regexen). Toegestaan:
//   - import-declaraties uit './loop' met alleen namen uit TOEGESTAAN_UIT_LOOP (geen default- of
//     namespace-import, geen import zonder namen);
//   - `export type { ... } from './loop'` met namen uit de lijst;
//   - op het hoogste niveau verder alleen type- en interface-declaraties, function-declaraties en
//     const-declaraties met een naam.
// Verboden: elke andere import (ook dynamisch, `require`, `import.meta`), elk gebruik van de namen in
// VERBODEN_NAMEN (console, process, globalThis, eval, Function, Reflect, Proxy, fetch, timers, Date en
// meer), eigenschappen uit VERBODEN_EIGENSCHAPPEN (constructor, prototype, __proto__, random, ...),
// tekstconstanten met zo'n naam, en een berekende eigenschapsnaam uit tekst ('a' + b, `${x}`).
// Toestand op moduleniveau: geen `let` of `var` op het hoogste niveau; een const op het hoogste
// niveau die geen vast getal, tekst, waarheidswaarde of functie is (een object, een rijtje, de uitkomst
// van een aanroep) wordt nergens in het bestand gebruikt (alleen geëxporteerd, zoals HYPOTHESES); een
// toewijzing, ++, -- of delete mag alleen op een naam die binnen een functie gedeclareerd is.
// De integrator loopt het baanbestand daarnaast met de hand na in de commit vóór de run (verplicht).

export const TOEGESTAAN_UIT_LOOP = {
  typen: ['Hypothese', 'Haken', 'Blik', 'BarBlik', 'PositieBlik', 'DagBesluit', 'Instelling', 'InstellingSoort', 'Waarde', 'Baan', 'Eis', 'VariantDef', 'Herkomst'],
  waarden: ['coinVan', 'OMZET_MIN_CANDLES'],
} as const;
const VERBODEN_NAMEN = new Set(['console', 'process', 'global', 'globalThis', 'eval', 'Function', 'Reflect', 'Proxy', 'fetch', 'setTimeout', 'setInterval', 'setImmediate',
  'queueMicrotask', 'Date', 'require', 'module', 'exports', '__dirname', '__filename', 'Buffer', 'WebAssembly', 'Atomics', 'SharedArrayBuffer', 'WeakRef',
  'FinalizationRegistry', 'Intl', 'performance', 'crypto', 'navigator', 'self', 'window', 'document', 'XMLHttpRequest', 'WebSocket', 'Worker', 'import']);
const VERBODEN_EIGENSCHAPPEN = new Set(['constructor', 'prototype', '__proto__', '__defineGetter__', '__defineSetter__', '__lookupGetter__', '__lookupSetter__',
  'getPrototypeOf', 'setPrototypeOf', 'getOwnPropertyNames', 'getOwnPropertyDescriptor', 'getOwnPropertyDescriptors', 'defineProperty', 'defineProperties',
  'assign', 'caller', 'callee', 'prepareStackTrace', 'captureStackTrace', 'stackTraceLimit', 'random']);
const isFunctie = (n: ts.Node) => ts.isArrowFunction(n) || ts.isFunctionExpression(n) || ts.isFunctionDeclaration(n) || ts.isMethodDeclaration(n) || ts.isGetAccessorDeclaration(n) || ts.isSetAccessorDeclaration(n) || ts.isConstructorDeclaration(n);
const zonderOmhulsel = (e: ts.Expression): ts.Expression => (ts.isParenthesizedExpression(e) || ts.isAsExpression(e) || ts.isSatisfiesExpression(e) || ts.isTypeAssertionExpression(e) || ts.isNonNullExpression(e) ? zonderOmhulsel(e.expression) : e);
function wortel(e: ts.Expression): ts.Node {
  const x = zonderOmhulsel(e);
  return ts.isPropertyAccessExpression(x) || ts.isElementAccessExpression(x) ? wortel(x.expression) : x;
}
const isTekst = (e: ts.Expression): boolean => { const x = zonderOmhulsel(e); return ts.isStringLiteral(x) || ts.isNoSubstitutionTemplateLiteral(x) || ts.isTemplateExpression(x) || (ts.isBinaryExpression(x) && x.operatorToken.kind === ts.SyntaxKind.PlusToken && (isTekst(x.left) || isTekst(x.right))); };

export function controleerBaanBron(bron: string, naam = 'baanbestand.ts'): string[] {
  const fouten: string[] = [];
  const sf = ts.createSourceFile(naam, bron, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const waar = (n: ts.Node) => `regel ${sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1}`;
  const fout = (n: ts.Node, w: string) => fouten.push(`${waar(n)}: ${w}`);
  const syntax = (sf as unknown as { parseDiagnostics?: ts.Diagnostic[] }).parseDiagnostics ?? [];
  for (const d of syntax) fouten.push(`syntaxfout: ${ts.flattenDiagnosticMessageText(d.messageText, ' ')}`);
  const lijst = new Set<string>([...TOEGESTAAN_UIT_LOOP.typen, ...TOEGESTAAN_UIT_LOOP.waarden]);
  const typen = new Set<string>(TOEGESTAAN_UIT_LOOP.typen);
  // Het hoogste niveau.
  const top = new Map<string, 'vast' | 'functie' | 'object'>();
  for (const st of sf.statements) {
    if (ts.isImportDeclaration(st)) {
      const mod = ts.isStringLiteral(st.moduleSpecifier) ? st.moduleSpecifier.text : '?';
      if (mod !== './loop') { fout(st, `import uit ${mod}: alleen './loop' is toegestaan`); continue; }
      const ic = st.importClause;
      if (!ic) { fout(st, "een import uit './loop' zonder namen is niet toegestaan"); continue; }
      if (ic.name) fout(st, 'een default-import is niet toegestaan');
      if (!ic.namedBindings || !ts.isNamedImports(ic.namedBindings)) { if (ic.namedBindings) fout(st, 'een namespace-import (* as) is niet toegestaan'); continue; }
      for (const el of ic.namedBindings.elements) {
        const n = (el.propertyName ?? el.name).text;
        if (!lijst.has(n)) fout(el, `${n} uit './loop' staat niet op de lijst (toegestaan: ${[...lijst].join(', ')})`);
      }
    } else if (ts.isExportDeclaration(st)) {
      const mod = st.moduleSpecifier && ts.isStringLiteral(st.moduleSpecifier) ? st.moduleSpecifier.text : undefined;
      if (!st.isTypeOnly || mod !== './loop' || !st.exportClause || !ts.isNamedExports(st.exportClause)) { fout(st, "alleen `export type { ... } from './loop'` is toegestaan"); continue; }
      for (const el of st.exportClause.elements) { const n = (el.propertyName ?? el.name).text; if (!typen.has(n)) fout(el, `export type ${n}: staat niet op de lijst`); }
    } else if (ts.isTypeAliasDeclaration(st) || ts.isInterfaceDeclaration(st)) {
      // toegestaan
    } else if (ts.isFunctionDeclaration(st)) {
      if (!st.name || !st.body) fout(st, 'een function-declaratie heeft een naam en een body');
      else top.set(st.name.text, 'functie');
      if (st.modifiers?.some(m => m.kind === ts.SyntaxKind.DefaultKeyword)) fout(st, 'export default is niet toegestaan');
    } else if (ts.isVariableStatement(st)) {
      if (!(st.declarationList.flags & ts.NodeFlags.Const)) { fout(st, 'toestand op moduleniveau: let of var op het hoogste niveau'); continue; }
      for (const d of st.declarationList.declarations) {
        if (!ts.isIdentifier(d.name)) { fout(d, 'destructureren op het hoogste niveau is niet toegestaan'); continue; }
        const init = d.initializer ? zonderOmhulsel(d.initializer) : undefined;
        const vast = !!init && (ts.isNumericLiteral(init) || ts.isStringLiteral(init) || ts.isNoSubstitutionTemplateLiteral(init) || init.kind === ts.SyntaxKind.TrueKeyword || init.kind === ts.SyntaxKind.FalseKeyword
          || init.kind === ts.SyntaxKind.NullKeyword || (ts.isPrefixUnaryExpression(init) && init.operator === ts.SyntaxKind.MinusToken && ts.isNumericLiteral(init.operand)));
        top.set(d.name.text, vast ? 'vast' : init && (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) ? 'functie' : 'object');
        // Geen toestand in een closure via een aanroep op het hoogste niveau: buiten een functielichaam
        // geen aanroep, geen new en geen getagde template; HYPOTHESES is een letterlijke lijst.
        const zoek = (n: ts.Node): void => {
          if (ts.isFunctionLike(n)) return;
          if (ts.isCallExpression(n) || ts.isNewExpression(n) || ts.isTaggedTemplateExpression(n)) fout(n, `toestand op moduleniveau: ${d.name.getText(sf)} bevat buiten een functielichaam een aanroep of new`);
          ts.forEachChild(n, zoek);
        };
        if (d.initializer) zoek(d.initializer);
        if (d.name.text === 'HYPOTHESES' && !(init && ts.isArrayLiteralExpression(init))) fout(d, 'HYPOTHESES is een letterlijke lijst ([ ... ])');
      }
    } else fout(st, `${ts.SyntaxKind[st.kind]} op het hoogste niveau is niet toegestaan (alleen import, export type, type, interface, function en const)`);
  }
  // Namen die binnen een functie gedeclareerd zijn (variabelen, parameters, catch).
  const lokaal = new Set<string>();
  const verzamel = (n: ts.Node, inFunctie: boolean): void => {
    const f = inFunctie || isFunctie(n);
    if (f && (ts.isVariableDeclaration(n) || ts.isParameter(n) || ts.isBindingElement(n)) && ts.isIdentifier(n.name)) lokaal.add(n.name.text);
    if (ts.isCatchClause(n) && n.variableDeclaration && ts.isIdentifier(n.variableDeclaration.name)) lokaal.add(n.variableDeclaration.name.text);
    ts.forEachChild(n, c => verzamel(c, f));
  };
  verzamel(sf, false);
  const isNaamPositie = (id: ts.Identifier) => {
    const p = id.parent;
    return (ts.isPropertyAccessExpression(p) && p.name === id) || (ts.isPropertyAssignment(p) && p.name === id) || (ts.isMethodDeclaration(p) && p.name === id)
      || (ts.isPropertyDeclaration(p) && p.name === id) || (ts.isPropertySignature(p) && p.name === id) || (ts.isMethodSignature(p) && p.name === id)
      || (ts.isGetAccessorDeclaration(p) && p.name === id) || (ts.isSetAccessorDeclaration(p) && p.name === id) || (ts.isBindingElement(p) && p.propertyName === id)
      || (ts.isImportSpecifier(p) || ts.isExportSpecifier(p) || ts.isImportClause(p) || ts.isNamespaceImport(p));
  };
  const isDeclaratie = (id: ts.Identifier) => {
    const p = id.parent;
    return ((ts.isVariableDeclaration(p) || ts.isFunctionDeclaration(p) || ts.isParameter(p) || ts.isBindingElement(p) || ts.isFunctionExpression(p)) && p.name === id);
  };
  const wijzigt = (doel: ts.Expression, n: ts.Node) => {
    const w = wortel(doel);
    if (w.kind === ts.SyntaxKind.ThisKeyword) fout(n, 'een toewijzing aan this is niet toegestaan');
    else if (!ts.isIdentifier(w)) fout(n, 'een toewijzing aan iets anders dan een naam is niet toegestaan');
    else if (top.has(w.text)) fout(n, `toestand op moduleniveau: ${w.text} staat op het hoogste niveau en wordt gewijzigd`);
    else if (!lokaal.has(w.text)) fout(n, `${w.text} is niet binnen een functie gedeclareerd en wordt gewijzigd (een globale naam wijzigen is toestand)`);
  };
  const bezoek = (n: ts.Node): void => {
    if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) return;
    if (ts.isTypeNode(n) && !ts.isExpressionWithTypeArguments(n)) return;   // typen hebben geen gedrag
    if (ts.isInterfaceDeclaration(n) || ts.isTypeAliasDeclaration(n)) return;
    if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword) fout(n, 'een dynamische import is niet toegestaan');
    if (ts.isMetaProperty(n)) fout(n, `${n.getText(sf)} is niet toegestaan`);
    if (n.kind === ts.SyntaxKind.ThisKeyword) fout(n, 'this is niet toegestaan (buiten de strikte stand is het het globale object)');
    if (ts.isWithStatement(n)) fout(n, 'with is niet toegestaan');
    if (ts.isIdentifier(n)) {
      if (isNaamPositie(n)) {
        const p = n.parent;
        if (ts.isPropertyAccessExpression(p) && VERBODEN_EIGENSCHAPPEN.has(n.text)) fout(n, `de eigenschap ${n.text} is niet toegestaan`);
      } else {
        if (VERBODEN_NAMEN.has(n.text)) fout(n, `${n.text} is niet toegestaan`);
        if (!isDeclaratie(n) && top.get(n.text) === 'object') fout(n, `toestand op moduleniveau: ${n.text} is een object op het hoogste niveau en wordt gebruikt`);
      }
    }
    if (n.kind === ts.SyntaxKind.ImportKeyword && !ts.isCallExpression(n.parent)) fout(n, 'import buiten een import-declaratie');
    if ((ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) && !ts.isImportDeclaration(n.parent) && (VERBODEN_NAMEN.has(n.text) || VERBODEN_EIGENSCHAPPEN.has(n.text))) fout(n, `de tekst '${n.text}' is niet toegestaan`);
    if (ts.isElementAccessExpression(n) && isTekst(n.argumentExpression) && !ts.isStringLiteral(zonderOmhulsel(n.argumentExpression))) fout(n, 'een berekende eigenschapsnaam uit tekst is niet toegestaan');
    if (ts.isBinaryExpression(n) && n.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && n.operatorToken.kind <= ts.SyntaxKind.LastAssignment) wijzigt(n.left, n);
    if ((ts.isPrefixUnaryExpression(n) || ts.isPostfixUnaryExpression(n)) && (n.operator === ts.SyntaxKind.PlusPlusToken || n.operator === ts.SyntaxKind.MinusMinusToken)) wijzigt(n.operand, n);
    if (ts.isDeleteExpression(n)) wijzigt(n.expression, n);
    ts.forEachChild(n, bezoek);
  };
  ts.forEachChild(sf, bezoek);
  return fouten;
}

const BANEN: readonly Baan[] = ['poort', 'uitstap', 'selectie'];
const baanRel = (b: string) => `app/scripts/loop/baan-${b}.ts`;
// --- ingebouwde objecten bevriezen en codegeneratie uit tekst (contract paragraaf 8) -------------
//
// Vóór het importeren van een baanbestand bevriest het script de ingebouwde objecten die het harnas
// gebruikt, met hun prototypes. Een wijziging daarna (ook via een alias, `const m = Math; m.log = ...`)
// faalt in de strikte stand en heeft anders geen effect. Daarnaast legt het script een afdruk vast van
// elke eigen eigenschap van die objecten (en van hun naam op globalThis) vóór het importeren; na het
// importeren en na het rekenen moet de afdruk gelijk zijn, anders is de run ongeldig.
// Een run en een reproductie draaien alleen met codegeneratie uit tekst uitgeschakeld (de Node-optie
// --disallow-code-generation-from-strings): zo geeft een berekende sleutel naar `constructor` wel de
// functie Function, maar maakt die geen code meer uit een tekst.
const INGEBOUWDE: readonly (readonly [string, object])[] = [['Math', Math], ['JSON', JSON], ['Object', Object], ['Array', Array], ['Number', Number], ['String', String],
  ['Map', Map], ['Set', Set], ['Promise', Promise], ['Error', Error], ['Boolean', Boolean], ['Symbol', Symbol], ['RegExp', RegExp], ['Function', Function]];
const metPrototype = (naam: string, o: object): [string, object][] => {
  const p = (o as { prototype?: unknown }).prototype;
  return typeof p === 'object' && p !== null ? [[naam, o], [`${naam}.prototype`, p]] : [[naam, o]];
};
// Bevriest de lijst; geeft de namen terug die daarna niet bevroren zijn (leeg is goed).
export function bevriesIngebouwd(): string[] {
  const niet: string[] = [];
  for (const [naam, o] of INGEBOUWDE) for (const [n, x] of metPrototype(naam, o)) {
    try { Object.freeze(x); } catch { /* telt hieronder als niet bevroren */ }
    if (!Object.isFrozen(x)) niet.push(n);
  }
  return niet;
}
export function ingebouwdAfdruk(): Map<string, unknown> {
  const m = new Map<string, unknown>();
  const g = globalThis as unknown as Record<string, unknown>;
  for (const [naam, o] of INGEBOUWDE) {
    m.set(`globalThis.${naam}`, g[naam]);
    for (const [n, x] of metPrototype(naam, o)) for (const k of Reflect.ownKeys(x)) {
      const d = Object.getOwnPropertyDescriptor(x, k)!;
      if ('value' in d) m.set(`${n}.${String(k)}`, d.value);
      else { m.set(`${n}.${String(k)} (get)`, d.get); m.set(`${n}.${String(k)} (set)`, d.set); }
    }
  }
  return m;
}
export function ingebouwdVerschil(voor: ReadonlyMap<string, unknown>, na: ReadonlyMap<string, unknown>): string[] {
  return [...new Set([...voor.keys(), ...na.keys()])].filter(k => !voor.has(k) || !na.has(k) || !Object.is(voor.get(k), na.get(k))).sort();
}
export const NODE_OPTIE = '--disallow-code-generation-from-strings';
export const STARTCOMMANDO = `node ${NODE_OPTIE} --import tsx scripts/loop/loop.ts`;
export function codegeneratieUit(): boolean {
  try { return typeof new Function('return 1') !== 'function'; } catch { return true; }
}

// Laadt één baanbestand: eerst de afscherming op de bytes op schijf, dan de ingebouwde objecten
// bevriezen en de afdruk vastleggen, dan importeren met de extensie .ts (precies dat bestand), dan
// controleren dat de bytes en de afdruk niet veranderd zijn, en ten slotte HYPOTHESES diep bevroren
// kopiëren (de functies blijven functies). Alles wat daarna gebeurt, gebeurt op die kopie.
export async function laadBaanBestand(pad: string, naam: string): Promise<{ hypotheses: readonly Hypothese[]; melding: string; afdruk: Map<string, unknown> }> {
  const voor = readFileSync(pad);
  const f = controleerBaanBron(voor.toString('utf8'), naam);
  if (f.length) throw new DataFout(`Baanbestand ${naam} geweigerd door de afscherming:\n  ${f.join('\n  ')}`);
  const afdruk = ingebouwdAfdruk();
  const niet = bevriesIngebouwd();
  const mod = (await import(pathToFileURL(pad).href)) as { HYPOTHESES?: unknown };
  if (sha256(readFileSync(pad)) !== sha256(voor)) throw new DataFout(`${naam} veranderde tijdens het laden`);
  const verschil = ingebouwdVerschil(afdruk, ingebouwdAfdruk());
  if (verschil.length) throw new DataFout(`${naam} veranderde bij het importeren ingebouwde objecten: ${verschil.join(', ')}`);
  if (!Array.isArray(mod.HYPOTHESES)) throw new DataFout(`${naam} exporteert geen lijst HYPOTHESES`);
  const hypotheses = diepBevroren(mod.HYPOTHESES, 'HYPOTHESES') as readonly Hypothese[];
  const throws = (voor.toString('utf8').match(/\bthrow\b/g) ?? []).length;
  const melding = `Baanbestand ${naam}: afscherming ja; ingebouwde objecten bevroren${niet.length ? ` behalve ${niet.join(', ')} (die bewaakt alleen de afdruk)` : ''}; HYPOTHESES diep bevroren gekopieerd`
    + (throws ? `; het bestand bevat ${throws} keer het woord throw (een eigen afbreken telt volgens paragraaf 8 als run)` : '');
  return { hypotheses, melding, afdruk };
}
const laadBaan = (b: Baan) => laadBaanBestand(join(REPO, baanRel(b)), `baan-${b}.ts`);

// --- de stille stand (contract paragraaf 6) -----------------------------------------------------
//
// Tussen het begin van het rekenen en het uitslagbestand gaat alleen de eigen voortgang van het harnas
// (de vaste namen van de stappen) naar buiten. Elke andere schrijfactie naar process.stdout of
// process.stderr (ook via console) wordt onderschept: de eerste wordt vervangen door één vaste regel
// zonder inhoud, de rest door niets, en ze worden geteld (het aantal komt pas na het uitslagbestand).
// Een fout tijdens het rekenen geeft alleen de stap en de klasse van de fout (een ingebouwde klasse
// bij naam, anders "een andere klasse"), nooit de tekst.

export const ONDERDRUKT = '[onderdrukt: tijdens het rekenen schreef iets anders dan het harnas naar de uitvoer]';
export const BAAN_PATROON = /[\\/]baan-(poort|uitstap|selectie)\.ts\b/;
export interface StilUitkomst<T> { ok: boolean; waarde?: T; stap: string; vreemd: number; klasse?: string; eigen?: boolean }
const INGEBOUWD: [string, unknown][] = [['DataFout', DataFout], ['TypeError', TypeError], ['RangeError', RangeError], ['ReferenceError', ReferenceError],
  ['SyntaxError', SyntaxError], ['EvalError', EvalError], ['URIError', URIError], ['AggregateError', AggregateError], ['Error', Error]];
export function klasseVan(e: unknown): string {
  if (typeof e !== 'object' || e === null) return 'geen Error-object';
  const proto = Object.getPrototypeOf(e);
  for (const [n, c] of INGEBOUWD) if (proto === (c as { prototype: unknown }).prototype) return n;
  return 'een andere klasse';
}
// Ontstond de fout in code van een baanbestand? Ja als de bovenste regel van de stack (de plek van de
// throw) in een baanbestand ligt, of als er iets anders dan een Error-object gegooid is (het harnas
// gooit alleen Error-objecten). De stack wordt gelezen met de eigen getter van V8, niet via de klasse.
export function eigenFout(e: unknown, patroon: RegExp = BAAN_PATROON): boolean {
  if (!(e instanceof Error)) return true;
  const d = Object.getOwnPropertyDescriptor(e, 'stack');
  let st: unknown;
  try { st = d ? (d.get ? d.get.call(e) : d.value) : undefined; } catch { return true; }
  if (typeof st !== 'string') return true;
  const eerste = st.split('\n').find(r => /^\s+at /.test(r));
  return eerste !== undefined && patroon.test(eerste);
}
export function rekenStil<T>(f: (stap: (naam: string) => void) => T, schrijf: (s: string) => void, patroon: RegExp = BAAN_PATROON): StilUitkomst<T> {
  const oudOut = process.stdout.write, oudErr = process.stderr.write;
  let vreemd = 0, stap = 'begin';
  const vang = (() => { if (vreemd++ === 0) schrijf(`${ONDERDRUKT}\n`); return true; }) as unknown as typeof process.stdout.write;
  process.stdout.write = vang; process.stderr.write = vang;
  try {
    const waarde = f(naam => { stap = naam; schrijf(`  ${naam}\n`); });
    return { ok: true, waarde, stap, vreemd };
  } catch (e) {
    return { ok: false, stap, vreemd, klasse: klasseVan(e), eigen: eigenFout(e, patroon) };
  } finally {
    process.stdout.write = oudOut; process.stderr.write = oudErr;
  }
}

// --- het runprotocol (contract paragraaf 3, 6 en 9) --------------------------------------------

// Alles wat de run schrijft gaat ook naar het uitvoerbestand van deze poging (nieuw bestand). `direct`
// schrijft langs de onderschepping heen (voor de voortgang in de stille stand).
function startUitvoer(pad: string): { direct: (s: string) => void } {
  mkdirSync(dirname(pad), { recursive: true });
  writeFileSync(pad, '', { flag: 'wx' });
  const origOut = process.stdout.write.bind(process.stdout) as (s: string) => boolean;
  const haak = (stroom: NodeJS.WriteStream) => {
    const orig = stroom.write.bind(stroom) as (s: string) => boolean;
    stroom.write = ((chunk: string | Uint8Array) => {
      const s = typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8');
      appendFileSync(pad, s);
      return orig(s);
    }) as typeof stroom.write;
  };
  haak(process.stdout); haak(process.stderr);
  return { direct: s => { appendFileSync(pad, s); origOut(s); } };
}

export interface UitdagerReeks { datums: readonly string[]; vermogen: readonly number[]; sha256: string }
// Reproduceert de dagreeks van een uitdager op de hoofdset bit voor bit (paragraaf 10 punt 2).
export function reproduceerReeks(u: Uitdager, reeks: UitdagerReeks, datums: readonly string[]): { ok: boolean; regels: string[] } {
  const regels: string[] = [];
  const shaOk = reeksSha(reeks.vermogen) === reeks.sha256;
  const datumsOk = reeks.datums.length === datums.length && reeks.datums.every((d, k) => d === datums[k]);
  const v = u.draai({ set: 'hoofd' }).vermogen;
  const r = reeksGelijk(v, reeks.vermogen);
  const gelijk = r.gelijk === r.dagen && v.length === reeks.vermogen.length;
  regels.push(`${shaOk ? 'ja ' : 'nee'}  eigen SHA-256 van de reeks in het uitslagbestand`);
  regels.push(`${datumsOk ? 'ja ' : 'nee'}  datums gelijk aan de periode (${datums.length} dagen)`);
  regels.push(`${gelijk ? 'ja ' : 'nee'}  ${r.gelijk} van ${r.dagen} dagen bit voor bit gelijk`);
  return { ok: shaOk && datumsOk && gelijk, regels };
}

export interface RunOpties { bevroren?: string; proef?: ProefSoort; uitMap?: string }

// De bevriezing tegen de schijf (gedeeld door run, controleer-run en reproduceer): het bestand, de
// soort, de plek, gecommit, de werkmap bij het bevriezen, de looptak, alle hashes op schijf, het
// manifest, de Node-versie en het contract in HEAD.
interface BevStand { bev: Bevroren; bevSha: string; sh: ReturnType<typeof schijfHashes>; manifestSha: string; fouten: string[] }
function controleerBevriezing(bevPad: string, echt: boolean): BevStand {
  if (!existsSync(bevPad)) throw new DataFout(`Geen bevriezingsbestand op ${bevPad}`);
  const bevBytes = readFileSync(bevPad), bevSha = sha256(bevBytes);
  const bev = JSON.parse(bevBytes.toString('utf8')) as Bevroren;
  const fouten: string[] = [];
  if (bev.versie !== 3) fouten.push(`het bevriezingsbestand heeft versie ${String(bev.versie)}, verwacht 3`);
  if (typeof bev.tak !== 'string' || !TAK_PATROON.test(bev.tak)) fouten.push('het bevriezingsbestand noemt geen geldige looptak (tak)');
  if (echt) {
    if (bev.soort !== 'echt') fouten.push('dit is geen echte bevriezing; een echte hypothese draait alleen tegen de echte bevriezing');
    if (bevPad !== BEVROREN) fouten.push(`een echte run gebruikt ${BEVROREN_REL}`);
    else if (gitMag(['rev-parse', `HEAD:${BEVROREN_REL}`]) !== schijfBlobs([BEVROREN_REL])[0]) fouten.push(`${BEVROREN_REL} is niet het bestand dat in HEAD gecommit is`);
    if (bev.werkmapSchoon !== true) fouten.push('de bevriezing is niet gemaakt met een schone werkmap');
  } else if (bev.soort !== 'proef') fouten.push('een proefuitdager draait alleen tegen een proefbevriezing');
  const sh = schijfHashes();
  fouten.push(...sh.fouten);
  const afwijkend = [...new Set([...Object.keys(bev.hashes ?? {}), ...Object.keys(sh.hashes)])].filter(p => bev.hashes?.[p] !== sh.hashes[p]);
  const engineAf = [...new Set([...Object.keys(bev.engineBestanden ?? {}), ...Object.keys(sh.engine)])].filter(p => bev.engineBestanden?.[p] !== sh.engine[p]);
  const manifestSha = sha256(readFileSync(MANIFEST));
  if (afwijkend.length) fouten.push(`hash wijkt af van de bevriezing: ${afwijkend.join(', ')}`);
  if (engineAf.length) fouten.push(`bestanden onder ${ENGINE_REL} wijken af van de bevriezing: ${engineAf.join(', ')}`);
  if (manifestSha !== bev.manifestSha256) fouten.push('data-manifest.json (sha256) wijkt af van de bevriezing');
  if (process.version !== bev.node) fouten.push(`Node ${process.version}, de bevriezing ${bev.node}`);
  if (echt) fouten.push(...contractOpen(git(['show', `HEAD:${CONTRACT_REL}`])).map(r => `het contract: ${r}`));
  return { bev, bevSha, sh, manifestSha, fouten };
}
const codegeneratieFout = () => (codegeneratieUit() ? [] : [`codegeneratie uit tekst staat aan (new Function werkt); start met de Node-optie ${NODE_OPTIE}: ${STARTCOMMANDO} ...`]);

// De controles vooraf van een run: alles wat zonder marktdata kan. Een weigering kost geen poging en
// laat geen bestand achter. `controleer-run` doet precies dit en schrijft niets.
export interface Vooraf {
  echt: boolean; baan: Baan; id: string; bevPad: string; st: BevStand; g: GitUitkomst & { regel: NonNullable<GitUitkomst['regel']>; poging: number };
  map: string; uitslagPad: string; uitvoerPad: string; h?: Hypothese; meldingen: string[]; afdruk: Map<string, unknown>;
}
export async function controleerRunVooraf(baan: string, id: string, opties: RunOpties): Promise<Vooraf> {
  const echt = !opties.proef;
  if (!BANEN.includes(baan as Baan)) throw new DataFout(`Onbekende baan ${baan}; kies uit ${BANEN.join(', ')}`);
  if (echt ? !/^H[1-8]v?$/.test(id) : !/^P[1-9]\d*$/.test(id))
    throw new DataFout(echt ? `Ongeldig id ${id}: een echte run is H1 tot en met H8 of H1v tot en met H8v` : `Ongeldig proef-id ${id}: een proefrun heeft P1, P2, ... (nooit een echt id)`);
  const fouten: string[] = [...codegeneratieFout(), ...verborgenBestanden().map(v => `onder app/scripts of app/src: ${v}`)];
  const bevPad = resolve(opties.bevroren ?? BEVROREN);
  const st = controleerBevriezing(bevPad, echt);
  fouten.push(...st.fouten);
  const map = resolve(opties.uitMap ?? (echt ? UITSLAG : UITSLAG_PROEF));
  if (!echt && binnen(UITSLAG, map)) fouten.push('een proefrun schrijft niet in uitslag/');
  const g = controleerGit({ cwd: REPO, id, baan: baan as Baan, echt, tak: st.bev.tak, bevSha: st.bevSha, bevCommit: st.bev.commit, uitslagMap: map, uitslagRel: binnen(REPO, map) ? relative(REPO, map) : null });
  fouten.push(...g.fouten);
  if (fouten.length || !g.regel || g.poging === undefined) throw new DataFout(`Run ${id} draait niet:\n  ${fouten.join('\n  ')}`);
  // De afscherming van het baanbestand van DEZE baan zoals het op de eigen commit staat, dan de hypothese.
  const { hypotheses, melding, afdruk } = await laadBaan(baan as Baan);
  const meldingen = [melding];
  const hf: string[] = [];
  let h: Hypothese | undefined;
  if (!echt) {
    if (hypotheses.some(x => x.id === id)) hf.push(`een proefrun gebruikt een id dat in geen baanbestand staat; ${id} staat in baan-${baan}.ts`);
  } else {
    const treffers = hypotheses.filter(x => x.id === id);
    if (treffers.length !== 1) hf.push(`hypothese ${id} staat ${treffers.length} keer in baan-${baan}.ts`);
    else {
      h = treffers[0];
      try { controleerHypothese(h); B.controleerK(h.K); } catch (e) { hf.push(e instanceof Error ? e.message : String(e)); }
      if (h.baan !== baan) hf.push(`hypothese ${id} heeft baan ${h.baan}, niet ${baan}`);
      if (h.K !== g.regel.K) hf.push(`hypothese ${id} heeft K = ${h.K} in het baanbestand, het logboek ${g.regel.K}`);
      hf.push(...B.burenFouten(h).map(f => `eis f: ${f}`), ...B.paragraaf7Fouten(h).map(f => `paragraaf 7: ${f}`));
      if (h.variant) {
        const ouder = hypotheses.find(x => x.id === h!.variant!.variantVan);
        const t = gitMag(['show', `${g.top}:${UITSLAG_REL}/${h.variant.variantVan}.json`]);
        try {
          B.controleerVariant(h, ouder, t === null ? undefined : (JSON.parse(t) as B.UitslagBestand), regelAlinea(git(['show', `HEAD:${CONTRACT_REL}`]), h.variant.variantVan));
          meldingen.push('Variantcontrole: ja');
        } catch (e) { hf.push(e instanceof Error ? e.message : String(e)); }
      }
    }
  }
  if (hf.length) throw new DataFout(`Run ${id} draait niet (de hypothese, vóór het rekenen):\n  ${hf.join('\n  ')}`);
  return { echt, baan: baan as Baan, id, bevPad, st, g: g as Vooraf['g'], map, uitslagPad: join(map, `${id}.json`), uitvoerPad: join(map, `${id}.poging-${g.poging}.uitvoer.txt`), h, meldingen, afdruk };
}
function printVooraf(v: Vooraf, print: (s: string) => void): void {
  const { st, g } = v;
  print(`HEAD ${g.head}; eigen commit van ${v.id} ${g.eigen}${g.eigen === g.head ? '' : ' (HEAD is een nakomeling met alleen uitvoerbestanden van eerdere pogingen)'}; top ${st.bev.tak} = ${g.top}`);
  print(`Node ${process.version} (bevroren: ${st.bev.node}); codegeneratie uit tekst: uit`);
  for (const [p, h] of Object.entries(st.sh.hashes)) print(`ja   ${h}  ${p}`);
  print(`ja   ${Object.keys(st.sh.engine).length} bestanden onder ${ENGINE_REL} gelijk aan de bevriezing`);
  print(`ja   data-manifest.json sha256 ${st.manifestSha}`);
  print(`ja   bevriezingsbestand ${v.bevPad}, sha256 ${st.bevSha} (${st.bev.soort}), gelijk aan de regel BEVROREN aan de top`);
  if (v.echt) print('ja   het contract in HEAD heeft geen open plek');
  print(`ja   logboek aan de top: ${v.id} met K = ${g.regel.K}, baan ${v.baan}, regel ${g.regel.regel} (${g.regel.soort}); het logboek in HEAD is een prefix ervan${v.echt ? '; de rondes van paragraaf 9 kloppen' : ''}`);
  print(`ja   ${baanRel(v.baan)}: hash op schijf ${g.baanHash}, gelijk aan het logboek`);
  print(`ja   poging ${g.poging} van ${MAX_POGINGEN} (geteld over de map op schijf en alle refs)`);
  for (const m of v.meldingen) print(m);
  if (v.h) {
    print(`Hypothese ${v.h.id}: ${v.h.zin}`);
    print(`Instellingen: ${v.h.instellingen.map(i => `${i.naam} (${i.soort}) ${JSON.stringify(i.midden)}, buren ${JSON.stringify(i.buren)}`).join('; ') || 'geen'}`);
  }
}

export async function run(baan: string, id: string, opties: RunOpties): Promise<void> {
  const t0 = Date.now();
  const v = await controleerRunVooraf(baan, id, opties);
  const { st, g, h, echt } = v;
  const { bev, bevSha, sh, manifestSha } = st;
  // Vanaf hier is er uitvoer, en die gaat ook naar het uitvoerbestand van deze poging.
  const uitvoer = startUitvoer(v.uitvoerPad);
  const print = (s: string) => console.log(s);
  print(`=== run ${id}, baan ${baan}, poging ${g.poging} van ${MAX_POGINGEN}, ${new Date().toISOString()}${echt ? '' : ' (PROEF)'} ===`);
  printVooraf(v, print);
  if (!echt) print(`Proefuitdager: ${opties.proef}, K = ${g.regel.K}`);
  print(`Uitvoerbestand: ${v.uitvoerPad}`);
  // De data tegen het manifest, de einddatum en de tellingen tegen de bevriezing, de reproductie.
  await laadHarnas(print);
  if (bev.einddatum !== EINDDATUM) throw new DataFout(`Run ongeldig: einddatum ${EINDDATUM}, bevroren ${bev.einddatum}`);
  if (JSON.stringify(eindTellingen()) !== JSON.stringify(bev.eindTellingen)) throw new DataFout('Run ongeldig: de bestanden per einddag wijken af van de bevriezing');
  if (JSON.stringify(bevriesTelling().telling) !== JSON.stringify(bev.telling)) throw new DataFout('Run ongeldig: de telling van paragraaf 4 wijkt af van de bevriezing');
  const sets = laadSets(print);
  const u = h ? uitdagerVan(h, sets) : proefUitdager(opties.proef!, sets);
  print('Reproductie van de bevroren reeksen met de hypothese uitgeschakeld:');
  const rep = controleerReproductie(bev, sets);
  for (const r of rep.regels) print(`  ${r}`);
  if (!rep.ok) throw new DataFout('Run ongeldig: de bevroren reeksen worden niet bit voor bit gereproduceerd');
  // Rekenen, stil.
  const kamp: KampReeksen = { hoofd: bev.reeksen.kampioenHoofd.vermogen, holdout: bev.reeksen.kampioenHoldout.vermogen, delisting: bev.reeksen.kampioenHoldoutDelisting.vermogen, btcHouden: bev.reeksen.btcHouden.vermogen };
  print('Rekenen (stille stand: tot het uitslagbestand gaat alleen de naam van elke stap naar buiten):');
  const t1 = Date.now();
  const r = rekenStil(stap => beoordeelUitdager(u, kamp, sets, g.regel.K, h?.controle, stap), uitvoer.direct);
  if (!r.ok) {
    uitvoer.direct(`Technisch mislukt in stap ${r.stap} (${r.klasse}). De tekst van de foutmelding wordt niet getoond (stille stand).\n`);
    if (r.eigen) uitvoer.direct('De fout ontstond in code van het baanbestand. Een baanbestand dat zelf afbreekt op grond van zijn eigen tussenstand telt volgens contract paragraaf 8 als run, ook zonder uitslagbestand; de integrator beslist aan de hand van het logboek.\n');
    if (r.vreemd > 0) uitvoer.direct('Tijdens het rekenen schreef iets anders dan het harnas naar de uitvoer (onderdrukt). Schreef het baanbestand zelf, dan telt dit volgens contract paragraaf 8 als run; de integrator beslist aan de hand van het logboek.\n');
    throw new DataFout(`Run ${id} technisch mislukt in stap ${r.stap} (poging ${g.poging} van ${MAX_POGINGEN}); zie ${v.uitvoerPad}`);
  }
  const verschil = ingebouwdVerschil(v.afdruk, ingebouwdAfdruk());
  if (verschil.length) {
    uitvoer.direct(`Run ongeldig: tijdens het rekenen zijn ingebouwde objecten veranderd (${verschil.join(', ')}). Er wordt geen uitslagbestand geschreven. Deed het baanbestand dat, dan telt dit volgens contract paragraaf 8 als run; de integrator beslist aan de hand van het logboek.\n`);
    throw new DataFout(`Run ${id} ongeldig: ingebouwde objecten veranderd; zie ${v.uitvoerPad}`);
  }
  const { beoordeling, drie, hoofd } = r.waarde!;
  const rekentijd = (Date.now() - t1) / 1000;
  // Eén schrijfactie.
  const bestand: B.UitslagBestand = {
    id, baan, zin: h ? h.zin : `proefuitdager ${opties.proef}`, K: g.regel.K, variantVan: h?.variant?.variantVan, variant: h?.variant, instellingen: u.instellingen, controle: h?.controle,
    proefUitdager: opties.proef, poging: g.poging, commit: g.head, eigenCommit: g.eigen, tak: bev.tak, top: g.top, logboekregel: g.regel.tekst, node: process.version, hashes: sh.hashes, engineBestanden: sh.engine,
    baanbestand: { pad: baanRel(baan), hash: g.baanHash }, manifestSha256: manifestSha, einddatum: EINDDATUM, bevroren: { pad: v.bevPad, sha256: bevSha, soort: bev.soort }, vreemdeSchrijfacties: r.vreemd,
    d2Bijdragen: drie, rekentijdSeconden: rekentijd, geschreven: new Date().toISOString(), beoordeling,
    reeks: { datums: sets.datums, vermogen: hoofd.vermogen, sha256: reeksSha(hoofd.vermogen) },
  };
  writeFileSync(v.uitslagPad, JSON.stringify(bestand, null, 2) + '\n', { flag: 'wx' });
  print(`Uitslagbestand geschreven: ${v.uitslagPad}`);
  if (r.vreemd > 0) print(`Let op: tijdens het rekenen zijn ${r.vreemd} schrijfacties van buiten het harnas onderdrukt. Schreef het baanbestand zelf, dan telt dat volgens contract paragraaf 8; de integrator beslist aan de hand van het logboek.`);
  for (const x of B.beschrijf(beoordeling)) print(`  ${x}`);
  print(`  dagreeks van de uitdager op de hoofdset: sha256 ${(bestand.reeks as UitdagerReeks).sha256}`);
  print(`Rekentijd ${rekentijd.toFixed(1)} s, totaal ${((Date.now() - t0) / 1000).toFixed(1)} s.`);
}

// Reproduceert een run uit zijn uitslagbestand (paragraaf 10 punt 2). Alleen een uitslagbestand dat
// (a) in HEAD of aan de top gecommit is en byte voor byte gelijk aan het bestand op schijf, (b) een id
// heeft met een regel VOOR-RUN of CODEFIX aan de top waarvan de baanhash de hash van het baanbestand op
// schijf is, en (c) dezelfde hashes heeft als de bevriezing. Daarbij dezelfde controles vooraf als een
// run (codegeneratie uit, schone werkmap, bevriezing, afscherming, data). Het rekenen gaat in de stille
// stand. Een proefuitslag (P-id) reproduceert tegen de proefbevriezing (--bevroren). Geeft ja of nee.
export async function reproduceer(pad: string, opties: { bevroren?: string } = {}, print = console.log): Promise<boolean> {
  const echt = !opties.bevroren;
  let u0: B.UitslagBestand & { proefUitdager?: ProefSoort; hashes: Record<string, string>; baanbestand?: { pad: string; hash: string }; bevroren?: { sha256: string }; reeks: UitdagerReeks };
  try { u0 = JSON.parse(readFileSync(pad, 'utf8')); } catch { throw new DataFout(`${pad} is geen leesbaar uitslagbestand`); }
  const fouten: string[] = [];
  if (echt ? !/^H[1-8]v?$/.test(u0.id) : !/^P[1-9]\d*$/.test(u0.id)) fouten.push(echt ? `id ${u0.id}: een echte reproductie is H1 tot en met H8v (een proefuitslag vraagt --bevroren)` : `id ${u0.id}: een proefreproductie heeft een P-id`);
  if (echt === !!u0.proefUitdager) fouten.push(echt ? 'dit is een proefuitslag; die reproduceert alleen tegen de proefbevriezing (--bevroren)' : 'dit is geen proefuitslag');
  if (!BANEN.includes(u0.baan as Baan)) fouten.push(`onbekende baan ${u0.baan}`);
  fouten.push(...codegeneratieFout(), ...verborgenBestanden().map(v => `onder app/scripts of app/src: ${v}`));
  const status = werkmapStatus();
  if (status) fouten.push(`de werkmap is niet schoon; commit eerst (git status --porcelain):\n${status}`);
  const st = controleerBevriezing(resolve(opties.bevroren ?? BEVROREN), echt);
  fouten.push(...st.fouten);
  const tak = st.bev.tak;
  // (a) gecommit en byte voor byte gelijk.
  if (!binnen(REPO, pad)) fouten.push('het uitslagbestand staat buiten de repo; alleen een gecommit uitslagbestand telt');
  else {
    const rel = relative(REPO, resolve(pad)), blob = schijfBlobs([rel])[0];
    if (blob !== gitMag(['rev-parse', `HEAD:${rel}`]) && blob !== gitMag(['rev-parse', `refs/heads/${tak}:${rel}`])) fouten.push(`${rel} is niet byte voor byte het bestand dat in HEAD of aan de top (${tak}) gecommit is`);
  }
  // (b) de regel aan de top en de baanhash.
  const topTekst = gitMag(['show', `refs/heads/${tak}:${LOGBOEK_REL}`]);
  if (topTekst === null) fouten.push(`${LOGBOEK_REL} staat niet aan de top van ${tak}`);
  else if (BANEN.includes(u0.baan as Baan)) {
    const lb = leesLogboek(topTekst);
    fouten.push(...controleerLogboek(lb, echt).map(f => `logboek aan de top: ${f}`));
    if (lb.bevroren.length === 1 && lb.bevroren[0].sha256 !== st.bevSha) fouten.push(`logboek aan de top: de regel BEVROREN noemt sha256 ${lb.bevroren[0].sha256}, het bevriezingsbestand heeft ${st.bevSha}`);
    const vr = logboekVoorRun(lb, u0.id, u0.baan);
    if (typeof vr === 'string') fouten.push(`logboek: ${vr}`);
    else {
      const bh = schijfBlobs([baanRel(u0.baan)])[0];
      if (bh !== vr.baanhash) fouten.push(`de hash van ${baanRel(u0.baan)} op schijf is ${bh}, de laatste regel van ${u0.id} aan de top (regel ${vr.regel}) noemt ${vr.baanhash}`);
      if (u0.baanbestand?.pad !== baanRel(u0.baan) || u0.baanbestand?.hash !== vr.baanhash) fouten.push(`het uitslagbestand noemt baanbestand ${u0.baanbestand?.pad} met hash ${u0.baanbestand?.hash}, het logboek ${vr.baanhash}`);
      if (u0.K !== vr.K) fouten.push(`het uitslagbestand heeft K = ${u0.K}, het logboek ${vr.K}`);
    }
  }
  // (c) de hashes van de bevriezing.
  const af = [...new Set([...Object.keys(u0.hashes ?? {}), ...Object.keys(st.bev.hashes)])].filter(p => u0.hashes?.[p] !== st.bev.hashes[p]);
  if (af.length) fouten.push(`hashes in het uitslagbestand wijken af van de bevriezing: ${af.join(', ')}`);
  if (u0.bevroren?.sha256 !== st.bevSha) fouten.push('het uitslagbestand noemt een ander bevriezingsbestand');
  if (fouten.length) throw new DataFout(`Reproductie van ${u0.id} draait niet:\n  ${fouten.join('\n  ')}`);
  const { hypotheses, melding, afdruk } = await laadBaan(u0.baan as Baan);
  print(melding);
  let h: Hypothese | undefined;
  if (echt) {
    const treffers = hypotheses.filter(x => x.id === u0.id);
    if (treffers.length !== 1) throw new DataFout(`Reproductie van ${u0.id} draait niet: ${u0.id} staat ${treffers.length} keer in baan-${u0.baan}.ts`);
    h = treffers[0];
  }
  await laadHarnas(print);
  if (JSON.stringify(eindTellingen()) !== JSON.stringify(st.bev.eindTellingen) || JSON.stringify(bevriesTelling().telling) !== JSON.stringify(st.bev.telling))
    throw new DataFout('Reproductie ongeldig: de bestanden per einddag of de telling wijken af van de bevriezing');
  const sets = laadSets(print);
  const u = h ? uitdagerVan(h, sets) : proefUitdager(u0.proefUitdager!, sets);
  const direct = process.stdout.write.bind(process.stdout) as (s: string) => boolean;
  print('Rekenen (stille stand):');
  const r = rekenStil(stap => { stap('de dagreeks van de uitdager op de hoofdset'); return reproduceerReeks(u, u0.reeks, sets.datums); }, s => { direct(s); });
  if (!r.ok) { print(`Reproductie technisch mislukt in stap ${r.stap} (${r.klasse}); de tekst van de foutmelding wordt niet getoond.${r.eigen ? ' De fout ontstond in code van het baanbestand.' : ''}`); print(`Reproductie van ${u0.id}: nee`); return false; }
  const verschil = ingebouwdVerschil(afdruk, ingebouwdAfdruk());
  if (verschil.length) { print(`nee  ingebouwde objecten veranderd tijdens het rekenen: ${verschil.join(', ')}`); print(`Reproductie van ${u0.id}: nee`); return false; }
  if (r.vreemd > 0) print(`Let op: ${r.vreemd} schrijfacties van buiten het harnas onderdrukt.`);
  for (const x of r.waarde!.regels) print(x);
  print(`Reproductie van ${u0.id}: ${r.waarde!.ok ? 'ja' : 'nee'}`);
  return r.waarde!.ok;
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
// Een Markt voor gemaakte candles waar alleen de poort telt: open (standaard) of zoals `poort` zegt.
const vasteMarkt = (poort: (d: string) => boolean = () => true): Markt => ({
  btc: { sym: 'BTC', c: [], datum: [] }, btcBoven200: () => false, btc50: poort, breedteStijgt: () => true, breedteVervalt: () => false,
  poortOpen: poort, btcEma: () => [] });
const OPEN = vasteMarkt();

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

  // 1. Kern en mandje in dezelfde coin (BTC), elk met een eigen id en herkomst; de kern gaat uit op de
  // open. BTC: d0 100, d1 open 100 slot 110, d2 open 110 slot 120, d3 open 130 slot 120, d4 120. Kosten 0.
  // Kern 0,6 aan zolang de signaaldag vóór d2 ligt (k = 1 en 2), uit vanaf k = 3. Mandje 1 plek,
  // bedrag vorig/1 = 1, begrensd door de kas 0,4. d1: kern 0,6/100 = 0,006 stuks, mandje 0,004 stuks;
  // slot 0,01 x 110 = 1,1. d2: 1,2. d3: kern verkocht op 130: kas 0,78; mandje 0,004 x 120 = 0,48:
  // 1,26. d4: 1,26 (mandje op het slot 120 gesloten, geen kosten). Twee trades.
  // Met 1% kosten per kant: kern 0,6/(100 x 1,01) = 0,6/101 stuks, mandje 0,4/101. d1: 1/101 x 110 =
  // 110/101; d2: 120/101; d3: kern op 130 min 1%: 0,6/101 x 130 x 0,99 = 77,22/101, mandje 0,4/101 x
  // 120 = 48/101, samen 125,22/101; d4: mandje op het slot 120 min 1%: 0,4/101 x 120 x 0,99 = 47,52/101,
  // samen (77,22 + 47,52)/101 = 124,74/101.
  const kernPad = [[100, 101, 99, 100], [100, 111, 99, 110], [110, 121, 109, 120], [130, 131, 119, 120], [120, 121, 119, 120]];
  for (const [kosten, v] of [[0, [1, 1.1, 1.2, 1.26, 1.26]], [0.01, [1, 110 / 101, 120 / 101, 125.22 / 101, 124.74 / 101]]] as [number, number[]][]) {
    t(`kern en mandje in dezelfde coin: eigen id, herkomst, bedragen begrensd door de kas, kern verkocht op de open (kosten ${kosten})`, () => {
      const a = synth('BTC', kernPad);
      const sim = simuleer([a], basis({ kosten }), datums(5), { markt: OPEN, haken: { kern: { sym: 'BTC', deel: 0.6, aan: bl => bl.signaaldag < dD(2) } } });
      const kern = sim.posities.find(p => p.herkomst === 'kern'), mandje = sim.posities.find(p => p.herkomst === 'mandje');
      return [sim.vermogen.every((x, k) => bijna(x, v[k])) && sim.trades === 2 && !!kern && !!mandje && kern.id !== mandje.id && kern.coin === 'BTC' && mandje.coin === 'BTC' &&
        bijna(kern.bedrag, 0.6) && bijna(mandje.bedrag, 0.4) && kern.uitDatum === dD(3) && kern.uitPrijs === 130 && kern.uitReden === 'regel' && mandje.uitDatum === dD(4) && !kern.open,
      { v: sim.vermogen, p: sim.posities }];
    });
  }

  // 2. Ongelijke bedragen via de bedraghaak, begrensd door de kas. A, B, C vlak op 100, rustig in die
  // volgorde (ATR 1, 2, 3), 3 plekken, kosten 1%. Haak: A 0,7, B 0 (overgeslagen), C 0,7 -> kas 0,3.
  // d1 slot: (0,7 + 0,3) / (100 x 1,01) x 100 = 1/1,01. d2 (laatste dag) op het slot verkocht: x 0,99.
  t('bedraghaak: ongelijke bedragen, overslaan bij 0, begrensd door de kas', () => {
    const cs = [synth('A', vlak(3), { atr: 1 }), synth('B', vlak(3), { atr: 2 }), synth('C', vlak(3), { atr: 3 })];
    const sim = simuleer(cs, basis({ plekken: 3, kosten: 0.01 }), datums(3), { markt: OPEN, haken: { bedrag: (_bl, kand) => (kand.sym === 'B' ? 0 : 0.7) } });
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
    const sim = simuleer([a], basis(), datums(6), { markt: vasteMarkt(() => false), haken: { poort: () => { let n = 0; return bl => { n++; gezien.push(bl.signaaldag); return n === 2 || n === 3; }; } } });
    const p = sim.posities;
    return [p.length === 1 && p[0].inDatum === dD(2) && p[0].uitDatum === dD(5) && p[0].uitReden === 'uitstap' && gezien.join() === [0, 1, 2, 3, 4].map(dD).join(), { p, gezien }];
  });

  // 5. Selectie uit de bars van de signaaldag met een eigen filter, door de poort van de dag. A: slot
  // 10, 20, 30, 40, 50 met volume 1 (omzet 10 t/m 50), rustigst (ATR 1, natr 0,001). B: slot 100,
  // volume 10 (omzet 1000), ATR 5. De haak zet de hoogste omzet van de signaaldag (de laatste candle)
  // voorop: B vóór de rustigste A. De poorthaak is dicht op signaaldag d0 en open daarna. Zonder
  // uitzondering filtert de instapregel de kandidaten op d1 weg (poort dicht): B wordt pas op d2
  // gekocht, op de open 100. Met kandidatenZonderPoort gaat B al op d1 mee.
  for (const zonder of [false, true]) {
    t(`selectie: eigen filter op de bars van de signaaldag, ${zonder ? 'met kandidatenZonderPoort ook bij een dichte poort' : 'door de instapregel met de poort van de dag (dicht op d0)'}`, () => {
      const a = synth('A', [10, 20, 30, 40, 50].map(p => [p, p + 1, p - 1, p, 1]), { atr: 1, natr: () => 0.001 });
      const b = synth('B', vlak(5).map(r => [...r, 10]), { atr: 5 });
      const omzet = (bl: Blik, sym: string) => { const c = bl.candles(sym, 1)[0]; return c.close * c.volume; };
      const sim = simuleer([a, b], basis(), datums(5), {
        markt: OPEN,
        haken: {
          poort: () => bl => bl.signaaldag !== dD(0),
          dag: () => bl => ({ kandidaten: [...bl.bars()].sort((x, y) => omzet(bl, y.sym) - omzet(bl, x.sym)) }),
          ...(zonder ? { kandidatenZonderPoort: true } : {}),
        },
      });
      const p = sim.posities[0];
      return [sim.trades === 1 && p.coin === 'B' && p.inDatum === (zonder ? dD(1) : dD(2)) && p.instap === 100, sim.posities];
    });
  }

  // 5a. De mediane dagomzet (contract lezing 8). A: 200 candles met slot k + 1 (1 t/m 200) en volume 1,
  // dus omzet k + 1. Op signaaldag d88 heeft A 89 candles: null, ook voor 63 en 90 (de ondergrens van
  // 90 ligt vast). Op d89 (90 candles) over 90: de omzetten 1 t/m 90, mediaan (45 + 46)/2 = 45,5. Op d99
  // (100 candles) over 126: de 100 die er zijn, mediaan (50 + 51)/2 = 50,5. Op d199 (200 candles) over
  // 63: de laatste 63, omzet 138 t/m 200, de middelste (de 32e) is 169. Over 1 met 200 candles: 200.
  t('omzetMediaan: null onder 90 candles, minder dan N candles geeft de mediaan over wat er is, anders de laatste N', () => {
    const a = synth('A', Array.from({ length: 200 }, (_, k) => [k + 1, k + 2, k, k + 1, 1]));
    const m: Record<string, (number | null)[]> = {};
    simuleer([a], basis(), datums(201), { markt: OPEN, haken: { dag: () => bl => {
      if ([dD(88), dD(89), dD(99), dD(199)].includes(bl.signaaldag)) m[bl.signaaldag] = [bl.omzetMediaan('A', 63), bl.omzetMediaan('A', 90), bl.omzetMediaan('A', 126), bl.omzetMediaan('A', 1), bl.aantalCandles('A')];
      return { kandidaten: [] };
    } } });
    const [d88, d89, d99, d199] = [m[dD(88)], m[dD(89)], m[dD(99)], m[dD(199)]];
    return [d88[0] === null && d88[1] === null && d88[4] === 89 && d89[1] === 45.5 && d99[2] === 50.5 && d99[4] === 100 && d199[0] === 169 && d199[3] === 200 && d199[4] === 200 && OMZET_MIN_CANDLES === 90, m];
  });

  // 5c. standaard() zonder de uitgesloten coins, bars() met. A, B, C vlak, rustig in die volgorde, B
  // uitgesloten: op d1 geeft bars() A, B, C en standaard() A, C. Twee plekken: A en C gekocht.
  t('standaard() laat uitgesloten coins weg, bars() niet', () => {
    const cs = [synth('A', vlak(3), { atr: 1 }), synth('B', vlak(3), { atr: 2 }), synth('C', vlak(3), { atr: 3 })];
    const gezien: string[][] = [];
    const sim = simuleer(cs, basis({ plekken: 2 }), datums(3), { markt: OPEN, uitgesloten: new Set(['B']), haken: { dag: () => bl => {
      if (bl.dag === 1) gezien.push(bl.bars().map(b => b.sym), bl.standaard().map(b => b.sym));
      return {};
    } } });
    return [gezien[0]?.join() === 'A,B,C' && gezien[1]?.join() === 'A,C' && sim.posities.map(p => p.coin).join() === 'A,C', { gezien, p: sim.posities }];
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
      markt: OPEN,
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
  // Met 1% kosten per kant: d1 1/(100 x 1,01) = 1/101 stuks: 100/101. d2: 70/101 (0,693 <= 0,75 x 1;
  // de top is 1 van dag 0). d3 verkocht op 72 min 1%: 72 x 0,99/101 = 71,28/101. d4, d5: 71,28/101. d6:
  // top = 71,28/101, gekocht op 72 met 71,28/101: stuks 71,28/(101 x 72 x 1,01), waarde op het slot 72:
  // 71,28/(101 x 1,01). d7, de laatste dag, op het slot 80 min 1%: 71,28 x 80 x 0,99/(101 x 72 x 1,01).
  const noodremPad = [[100, 101, 99, 100], [100, 101, 99, 100], [100, 100, 69, 70], [72, 73, 71, 72], [72, 73, 71, 72], [72, 73, 71, 72], [72, 73, 71, 72], [80, 81, 79, 80]];
  const r71 = 71.28 / 101;
  for (const [kosten, v] of [[0, [1, 1, 0.7, 0.72, 0.72, 0.72, 0.72, 0.8]], [0.01, [1, 100 / 101, 70 / 101, r71, r71, r71, r71 / 1.01, (r71 * 80 * 0.99) / (72 * 1.01)]]] as [number, number[]][]) {
    t(`noodrem: verkopen op de volgende open en geen instap tot de poort van dicht naar open springt (kosten ${kosten})`, () => {
      const a = synth('A', noodremPad, { atr: 11 });
      const poortOp = new Set([dD(0), dD(1), dD(2), dD(5), dD(6)]);
      const sim = simuleer([a], basis({ kosten }), datums(8), {
        markt: OPEN,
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
      const [p1, p2] = sim.posities;
      return [sim.vermogen.every((x, k) => bijna(x, v[k])) && sim.trades === 2 && p1.uitDatum === dD(3) && p1.uitPrijs === 72 && p1.uitReden === 'regel' && p2.inDatum === dD(6),
        { v: sim.vermogen, p: sim.posities }];
    });
  }

  // 6b. Verkopen door een regel als de coin die open geen candle heeft: dan op de open van zijn eerste
  // candle daarna. B heeft d0, d1, d2, d4, d5 (d3 ontbreekt, gat van 2 dagen, één stuk). Verkoop op
  // k = 3 (d3): uit op de open van d4 (95). Op d3 staat B op het slot van d2 (100): vermogen 1.
  // d4: 0,01 x 95 = 0,95. Kosten 0.
  t('verkopen door een regel zonder candle op die open: op de eerste open daarna', () => {
    const b = synth('B', [[100, 101, 99, 100], [100, 101, 99, 100], [100, 101, 99, 100], [95, 96, 94, 95], [95, 96, 94, 95]], { dagen: [0, 1, 2, 4, 5] });
    const sim = simuleer([b], basis(), datums(6), { markt: OPEN, haken: { dag: () => bl => (bl.dag === 3 ? { verkoop: bl.posities().map(p => p.id), kandidaten: [] } : bl.dag > 3 ? { kandidaten: [] } : {}) } });
    const p = sim.posities[0];
    return [sim.posities.length === 1 && p.uitDatum === dD(4) && p.uitPrijs === 95 && p.uitReden === 'regel' && bijna(sim.vermogen[3], 1) && bijna(sim.vermogen[4], 0.95), { v: sim.vermogen, p: sim.posities }];
  });

  // 6c. Verkopen door een regel nadat het stuk is opgehouden en vóór een gat-uitstap: de eigen uitstap
  // (de open na het gat) blijft staan. C vlak d0 t/m d2, gat, ruw bestand verder op d8 met open 90.
  // Verkoop gevraagd op d4: geen candle meer in het stuk, dus uit op d8 op 90 (reparatie gat).
  t('verkopen door een regel tijdens een gat: de gat-uitstap blijft staan', () => {
    const c = synth('C', vlak(3), { ruwNa: [{ open: 90, high: 91, low: 89, close: 90, volume: 1, tijd: dagT(8) }] });
    const sim = simuleer([c], basis(), datums(10), { markt: OPEN, haken: { dag: () => bl => (bl.dag === 4 ? { verkoop: bl.posities().map(p => p.id) } : {}) } });
    const p = sim.posities[0];
    return [sim.posities.length === 1 && p.uitDatum === dD(8) && p.uitPrijs === 90 && p.reparatie === 'gat' && p.uitReden === 'uitstap' && bijna(sim.vermogen[8], 0.9), sim.posities];
  });

  // 7. Uitsluiten op het symbool vóór '#': X#1 en X#2 worden niet gekocht, Y wel. 2 plekken, alles vlak
  // op 100, kosten 0. Een kern op BTC#1 (0,5) koopt wel als X uitgesloten is; daarna koopt het mandje
  // Y met 0,5 (vorig / 2) en is de kas leeg, dus BTC#1 komt niet in het mandje: 2 trades. BTC
  // uitsluiten bij een kernregel weigert (bij een kernregel wordt BTC nooit uitgesloten).
  t('uitsluiten: geen mandje in X#1 of X#2, wel in Y; de kern blijft staan; BTC uitsluiten bij een kern weigert', () => {
    const cs = [synth('X#1', vlak(4), { atr: 1 }), synth('X#2', vlak(4), { atr: 1.5 }), synth('Y', vlak(4), { atr: 3 }), synth('BTC#1', vlak(4), { atr: 9 })];
    const kern = { kern: { sym: 'BTC#1', deel: 0.5, aan: () => true } };
    const sim = simuleer(cs, basis({ plekken: 2 }), datums(4), { markt: OPEN, uitgesloten: new Set(['X']), haken: kern });
    const mandje = sim.posities.filter(p => p.herkomst === 'mandje').map(p => p.coin).join();
    const k = sim.posities.filter(p => p.herkomst === 'kern').map(p => p.coin).join();
    return [mandje === 'Y' && k === 'BTC#1' && sim.trades === 2 &&
      gooit(() => simuleer(cs, basis(), datums(4), { markt: OPEN, uitgesloten: new Set(['BTC']), haken: kern }), 'nooit uitgesloten'), sim.posities];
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
      for (const sym of ['A', 'BTC']) for (const c of bl.candles(sym)) data.push(datumVan(c.tijd));
      for (const p of bl.posities()) data.push(p.inDatum);
      if (bl.vermogen().length !== bl.dag) lek.push(`${waar}: vermogen heeft ${bl.vermogen().length} dagen op dag ${bl.dag}`);
      const max = data.reduce((m, x) => (x > m ? x : m), '');
      if (max >= bl.datum) lek.push(`${waar}: ziet ${max} op beslisdag ${bl.datum}`);
      const cs = bl.candles('A');
      if (!Object.isFrozen(cs) || !Object.isFrozen(cs[0]) || !Object.isFrozen(bl.bars()) || bl.posities().some(p => !Object.isFrozen(p))) lek.push(`${waar}: de blik geeft iets dat niet bevroren is`);
    };
    const a = synth('A', [[100, 101, 99, 100], [100, 106, 99, 105], [105, 111, 104, 110], [110, 116, 109, 115], [115, 116, 103, 104], [104, 105, 102, 103]]);
    const b = synth('BTC', vlak(6), { atr: 5 });
    simuleer([a, b], basis({ plekken: 2 }), datums(6), {
      markt: OPEN,
      haken: {
        poort: () => bl => { kijk(bl, 'poort'); return true; },
        dag: () => bl => { kijk(bl, 'dag'); return {}; },
        bedrag: (bl, kand) => { kijk(bl, 'bedrag'); if ('instap' in kand) lek.push('bedrag: kandidaat met instap'); return 0.5; },
        kern: { sym: 'BTC', deel: 0.2, aan: bl => { kijk(bl, 'kern'); return true; } },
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

  // 10. Weigeringen: walk-forward (keuzeset), delen zonder low20-uitstap, haken zonder Markt, een
  // uitstap van soort poort, een kern die geen BTC is, een kern op een set zonder BTC zonder kernCoins,
  // en kernCoins zonder de kerncoin.
  t('weigert walk-forward, delen zonder low20-uitstap, haken zonder Markt, uitstap poort, een kern die geen BTC is of geen BTC vindt', () => {
    const { ma } = H();
    const h: Hypothese = { id: 'H99', baan: 'poort', zin: 'toets', instellingen: [], regel: () => ({}), K: 41, keuzeset: [{}] };
    const a = synth('A', vlak(3));
    const kern = (sym: string) => ({ kern: { sym, deel: 0.5, aan: () => true } });
    return [gooit(() => controleerHypothese(h), 'walk-forward') && gooit(() => simuleer([a], basis(), datums(3), { haken: { delen: [2] } }), 'soort low20') &&
      gooit(() => simuleer([a], basis(), datums(3), { haken: { dag: () => () => ({}) } }), 'vragen een Markt') &&
      gooit(() => simuleer([a], basis({ uitstap: ma.UITSTAPPEN.U6 }), datums(3)), 'soort poort') &&
      gooit(() => simuleer([a], basis(), datums(3), { markt: OPEN, haken: kern('A') }), 'BTC-kern, niet A') &&
      gooit(() => simuleer([a], basis(), datums(3), { markt: OPEN, haken: kern('BTC') }), 'geef kernCoins mee') &&
      gooit(() => simuleer([a], basis(), datums(3), { markt: OPEN, haken: kern('BTC'), kernCoins: [a] }), 'staat niet in de set')];
  });

  // 11. Waarden voor eis f: alles op het midden, één instelling (ook een rijtje) op een buur.
  t('waardenVan: midden en één buur per keer, een rijtje als één instelling', () => {
    const h: Hypothese = { id: 'H3', baan: 'uitstap', zin: 'toets', K: 43, regel: () => ({}),
      instellingen: [{ naam: 'dagen', soort: 'aantal', midden: [20, 50, 100], buren: [[14, 35, 70], [28, 70, 140]] }, { naam: 'marge', soort: 'aantal', midden: 3, buren: [2, 4] }] };
    controleerHypothese(h);
    const m = waardenVan(h), b = waardenVan(h, { naam: 'dagen', welke: 1 }), c = waardenVan(h, { naam: 'marge', welke: 0 });
    return [JSON.stringify(m) === '{"dagen":[20,50,100],"marge":3}' && JSON.stringify(b) === '{"dagen":[28,70,140],"marge":3}' && JSON.stringify(c) === '{"dagen":[20,50,100],"marge":2}' &&
      gooit(() => controleerHypothese({ ...h, instellingen: [{ naam: 'x', soort: 'aantal', midden: 3, buren: [[2], 4] }] }), 'buur van x'), { m, b, c }];
  });

  // 12. Een positie die na de laatste dag nog open staat. Dat kan alleen als de coin candles na de
  // laatste dag van de periode heeft (geen `tot`). A: slot 100, 101, ..., 105 op d0 t/m d5 (open = slot
  // van gisteren), de periode is d0 t/m d3, kosten 0, uitstap vast (stop 94, geen doel). Instap d1 op
  // 100 met 1: 0,01 stuks. handel() ziet de trade tot d5 lopen (uitprijs 105, af false); de simulator
  // sluit hem niet: open, `laatste` het slot van d3 (103), vermogen d3 0,01 x 103 = 1,03. Met `tot` = d5
  // (na de einddatum d3) weigert handel(); met `tot` = d3 sluit hij op d3 op 103 (open false).
  t('een positie die na de laatste dag open staat: open true, laatste het slot van de laatste dag, uitPrijs na de periode; met tot na de einddatum weigert handel()', () => {
    const rijen = [0, 1, 2, 3, 4, 5].map(k => [k === 0 ? 100 : 99 + k, 101 + k, 99 + k, 100 + k]);
    const a = synth('A', rijen);
    const sim = simuleer([a], basis(), datums(4));
    const p = sim.posities[0];
    const metTot = (tot: string) => ({ ...synth('A', rijen.slice(0, tot === dD(3) ? 4 : 6)), tot });
    const naEinde = gooit(() => simuleer([metTot(dD(5))], basis(), datums(4)), 'na de einddatum');
    const opEinde = simuleer([metTot(dD(3))], basis(), datums(4)).posities[0];
    return [sim.posities.length === 1 && p.open && p.laatste === 103 && p.uitPrijs === 105 && p.uitDatum === dD(5) && !p.af && bijna(sim.vermogen[3], 1.03) &&
      naEinde && !opEinde.open && opEinde.uitPrijs === 103 && opEinde.uitDatum === dD(3), { p, opEinde }];
  });

  // 13. De EMA van BTC via de Blik. BTC-slot 10, 20, 30, 40, 50, 60; EMA met lengte 3: alfa = 2/4 = 0,5,
  // startwaarde het eerste slot: 10, 15, 22,5, 31,25, 40,625, 50,3125. Volgens de conventie van
  // meting-kansen.ts bestaat hij pas vanaf candle-index 3. Op signaaldag d3 (k = 4): null, null, null,
  // 31,25; op d4: ook 40,625. markt.btcEma(3) heeft alle zes.
  t('btcEma: de EMA van BTC t/m de signaaldag, met de conventie van meting-kansen.ts (startwaarde en eerste index)', () => {
    const btc = synth('BTC', [10, 20, 30, 40, 50, 60].map(p => [p, p + 1, p - 1, p]));
    const markt = bouwMarkt(btc.c);
    const gezien: Record<string, readonly (number | null)[]> = {};
    simuleer([btc], basis(), datums(6), { markt, haken: { dag: () => bl => { gezien[bl.signaaldag] = bl.btcEma(3); return { kandidaten: [] }; } } });
    const s = (x: readonly (number | null)[] | undefined) => JSON.stringify(x);
    return [s(gezien[dD(3)]) === '[null,null,null,31.25]' && s(gezien[dD(4)]) === '[null,null,null,31.25,40.625]' && s(markt.btcEma(3)) === '[null,null,null,31.25,40.625,50.3125]', gezien];
  });

  uit.push(...kluisachtigeToets());
  uit.push(...verstoringsToets());
  return uit;
}

// Een kluisachtige run op gemaakte candles (contract paragraaf 10a): een eigen BTC-reeks die in 2014
// begint, zes coins, de breedte-eis vervallen (minder dan 20 breedtereeksen en de optie
// breedteVervaltOnder20: alleen BTC boven EMA50), een periode die later begint
// dan de eerste candle, de kampioen, een regel met een kern en de twee ijklijnen. Alles via de
// geëxporteerde route van een kluisscript: bouwMarkt() op de BTC-candles en setUitRuw() op de ruwe
// candles per coin (dus stukken() en laadCoin(), met `tot` = de einddatum).
//
// Dag t is 2014-01-01 plus t dagen; 430 candles, t = 0 t/m 429. De periode is t = 420 (2015-02-25) t/m
// 429: 420 candles opwarmen. Elke candle: open = slot van gisteren (t = 0: 100).
//   C1 t/m C6: slot 100 + t, high = max(open, slot) + r, low = min(open, slot) - r = 99 + t - r, met
//     r = 2 t/m 7. De ware range is 2r + 1, dus natr ongeveer (2r + 1) / slot: C1 is de rustigste, C6 de
//     onrustigste. De lows stijgen 1 per dag, dus de meelopende stop (het laagste van 20 dagen) wordt
//     nooit geraakt. C3 (r = 4) opent op t = 426 op 300 (0,57x het slot ervoor, geen knip) en blijft
//     300: zijn stop na t = 425 is max(520 - 3 x ATR, laagste low t406..t425 = 99 + 406 - 4 = 501) =
//     501, en de open 300 ligt eronder: uit op de open 300.
//   BTC: slot 100 + t t/m t = 424, slot 50 vanaf t = 425; high 1,25 x max(open, slot), low 0,75 x
//     min(open, slot): natr ongeveer 0,5, dus de onrustigste van allemaal (het mandje neemt hem niet).
//     Bij een lineair stijgend slot ligt de EMA50 vanaf index 50 meer dan 21 onder het slot (achterstand
//     (1 - alfa)/alfa x (1 - (1 - alfa)^i) met alfa = 2/51), de EMA200 vanaf index 200 meer dan 50
//     (alfa = 2/201). Op t = 425 is de EMA50 ongeveer 482 en de EMA200 ongeveer 427: slot 50 ligt onder
//     beide, en blijft daar t/m t = 429. Dus: poort (= BTC boven EMA50, breedte vervalt) open op de
//     signaaldagen t420 t/m t424 en dicht vanaf t425; btcBoven200 waar t/m t424 en onwaar vanaf t425.
// Het veld `poort` van de bars komt uit poortOpen() van de hoofdset (die heeft in 2015 geen BTC, dus
// onwaar); zonder de poort uit de Markt zou de kampioen hier niets kopen.
//
// Kampioen (1,5% per kant). t420 (k = 0): alleen kas, vermogen 1. t421: op de signalen van t420 de 5
// rustigste C1, C2, C3, C4, C5, elk 1/5 = 0,2 op de open 520: S = 0,2 / (520 x 1,015) stuks; de kas
// is dan (op afronding na) 0. Slot t421: 5 S x 521. t425: 5 S x 525. t426: C3 uit op de open 300 met
// 1,5%: kas S x 300 x 0,985; de poort van t425 is dicht, dus geen instap (C6 heeft wel een bar); slot
// S x 300 x 0,985 + 4 S x 526. t427 (poort dicht, plek vrij, geen instap): S x 300 x 0,985 + 4 S x 527.
// t429, de laatste dag: de vier lopende op het slot 529 met 1,5%: S x 300 x 0,985 + 4 S x 529 x 0,985.
//
// Met een kern (BTC, 0,6 van het vermogen zolang btcBoven200 van de signaaldag waar is; BTC uit de
// Markt van deze run). t421: eerst de kern, 0,6 op de open 520: K = 0,6 / (520 x 1,015) stuks; dan het
// mandje met 0,2 per plek uit de kas van 0,4: C1 en C2, daarna is de kas leeg en stopt het kopen.
// Slot t421: K x 521 + 2 S x 521. t425: K x 50 + 2 S x 525. t426: de kern uit op de open 50 met 1,5%:
// K x 50 x 0,985 + 2 S x 526 (geen instap, poort dicht). t429: K x 50 x 0,985 + 2 S x 529 x 0,985.
// Dezelfde regel op de zes coins zonder BTC met kernCoins = [BTC] geeft dezelfde reeks; zonder
// kernCoins weigert de simulator.
//
// Ijklijnen op BTC van de Markt. BTC houden: t420 1; t421 gekocht op de open 520: H = 1 / (520 x 1,015)
// stuks; t429: H x 50. BTC boven EMA200: tot t425 hetzelfde (t425: H x 50); t426 verkocht op de open 50:
// H x 50 x 0,985, en zo tot het einde.
function kluisachtigeToets(): Controle[] {
  const uit: Controle[] = [];
  const t = (naam: string, f: () => [boolean, unknown?]) => {
    try { const [ok, extra] = f(); uit.push({ naam, ok, extra: ok ? undefined : JSON.stringify(extra) }); }
    catch (e) { uit.push({ naam, ok: false, extra: `onverwachte fout: ${e instanceof Error ? e.message : String(e)}` }); }
  };
  const gooit = (f: () => unknown, deel: string) => { try { f(); return false; } catch (e) { return e instanceof Error && e.message.includes(deel); } };
  const T = (t: number) => Date.UTC(2014, 0, 1 + t), D = (t: number) => datumVan(T(t));
  const reeks = (slot: (t: number) => number, open0: number, hl: (o: number, c: number) => [number, number], openVan?: (t: number) => number | undefined): Candle[] =>
    Array.from({ length: 430 }, (_, t) => {
      const o = openVan?.(t) ?? (t === 0 ? open0 : slot(t - 1)), c = slot(t), [h, l] = hl(o, c);
      return { open: o, high: h, low: l, close: c, volume: 1, tijd: T(t) };
    });
  const munt = (r: number, c3 = false) => reeks(t => (c3 && t >= 426 ? 300 : 100 + t), 100, (o, c) => [Math.max(o, c) + r, Math.min(o, c) - r], t => (c3 && t === 426 ? 300 : undefined));
  const ruwBtc = reeks(t => (t >= 425 ? 50 : 100 + t), 100, (o, c) => [1.25 * Math.max(o, c), 0.75 * Math.min(o, c)]);
  const ruw: [string, Candle[]][] = [1, 2, 3, 4, 5, 6].map(c => [`C${c}`, munt(c + 1, c === 3)] as [string, Candle[]]);
  const eind = D(429);
  const ds = Array.from({ length: 10 }, (_, k) => D(420 + k));
  // Zeven breedtereeksen (BTC en de zes), minder dan 20: met de optie vervalt de breedte-eis elke dag.
  const breedte = [ruwBtc, ...ruw.map(([, c]) => c)];
  const markt = bouwMarkt(ruwBtc, { breedte, breedteVervaltOnder20: true });
  const zes = setUitRuw(ruw, eind), btcSet = setUitRuw([['BTC', ruwBtc]], eind);
  const alle = [...zes, ...btcSet];
  const S = 0.2 / (520 * 1.015), K = 0.6 / (520 * 1.015), H1 = 1 / (520 * 1.015);
  const uitC3 = S * 300 * 0.985;

  t('kluisachtige run: de Markt op een eigen BTC-reeks (poort zonder breedte, EMA50 en EMA200 opgewarmd vóór de periode), de set via setUitRuw', () => {
    const ok = zes.length === 6 && btcSet.length === 1 && btcSet[0].sym === 'BTC' && alle.every(c => c.c.length === 430 && c.tot === eind && c.barOp.has(420)) &&
      markt.poortOpen(D(424)) && !markt.poortOpen(D(425)) && !markt.poortOpen(D(429)) && markt.btcBoven200(D(424)) && !markt.btcBoven200(D(425)) &&
      markt.breedteStijgt(D(424)) && markt.breedteStijgt(D(425)) && markt.breedteVervalt(D(424)) && zes[5].bars.some(b => b.datum === D(426)) && zes.every(c => c.barOp.get(420)!.poort === false);
    return [ok, { poort: ds.map(markt.poortOpen), b200: ds.map(markt.btcBoven200), syms: alle.map(c => c.sym) }];
  });
  // De optie uit: dezelfde zeven breedtereeksen geven nooit een breedte (minder dan 20), dus de poort is
  // elke dag dicht. Met 21 willekeurige breedtereeksen die elke dag (t0 t/m t429) een candle hebben: een
  // EMA50 vanaf t50, dus een breedte (21 coins >= 20) vanaf t50, en een 20e breedtedag ervoor vanaf t70.
  // Met de optie vervalt de breedte-eis dus op t0 t/m t69 en vanaf t70 verandert de optie niets. Op t30
  // hebben 21 reeksen een candle maar geen enkele een EMA50: optie aan klopt, optie uit klopt niet.
  t('kluisachtige run: de optie breedteVervaltOnder20 (onder 20 reeksen alleen de BTC-voorwaarde, uit: dicht; 21 reeksen: vervalt t/m t69, vanaf t70 geen verschil; t30 met 21 candles en 0 EMA50)', () => {
    const uitgezet = bouwMarkt(ruwBtc, { breedte });
    const rnd = generator(5);
    const veel = Array.from({ length: 21 }, () => {
      const slot: number[] = [];
      for (let t = 0, p = 100; t < 430; t++) slot.push(p = p * (1 + (rnd() - 0.5) * 0.1));
      return reeks(t => slot[t], 100, (o, c) => [Math.max(o, c) + 1, Math.min(o, c) - 1]);
    });
    const aan = bouwMarkt(ruwBtc, { breedte: veel, breedteVervaltOnder20: true }), af = bouwMarkt(ruwBtc, { breedte: veel });
    const alleDagen = Array.from({ length: 430 }, (_, t) => D(t));
    const verschil = alleDagen.filter((d, t) => t >= 70 && (aan.breedteStijgt(d) !== af.breedteStijgt(d) || aan.poortOpen(d) !== af.poortOpen(d))).length;
    const varieert = alleDagen.some(d => af.breedteStijgt(d)) && alleDagen.some((d, t) => t >= 70 && !af.breedteStijgt(d));
    const vervalt = alleDagen.map((d, t) => [t, aan.breedteVervalt(d)] as const).filter(([, v]) => v).map(([t]) => t);
    const ok = markt.poortOpen(D(424)) && !markt.poortOpen(D(425)) && alleDagen.every(d => markt.breedteStijgt(d)) &&
      alleDagen.every(d => !uitgezet.poortOpen(d) && !uitgezet.breedteStijgt(d)) && verschil === 0 && varieert && aan.breedteStijgt(D(5)) && !af.breedteStijgt(D(5)) &&
      aan.breedteStijgt(D(30)) && !af.breedteStijgt(D(30)) && vervalt.length === 70 && vervalt[69] === 69 && !alleDagen.some(d => af.breedteVervalt(d));
    return [ok, { verschil, varieert, vervalt: vervalt.length }];
  });
  // Een poorthaak met een eigen BTC-voorwaarde (slot boven 1,03 x de EMA50 uit btcEma()) plus
  // bl.breedteStijgt(): in deze Markt stuurt hij alleen op BTC. Op signaaldag t420 t/m t424 ligt het slot
  // ongeveer 24,5 boven de EMA50 (bij t420: EMA ongeveer 495,5, x 1,03 = 510,4 < 520): open; vanaf t425
  // (slot 50) dicht. breedteStijgt() is elke dag waar. De kampioen met die poort koopt dus precies als
  // met de standaardpoort (dezelfde reeks als hieronder).
  t('kluisachtige run: een poorthaak met een eigen BTC-voorwaarde (marge op btcEma) plus breedteStijgt() stuurt alleen op BTC', () => {
    const gezien: [string, boolean, boolean][] = [];
    const poort = () => (bl: Blik) => {
      const c = bl.btcCandles(), e = bl.btcEma(50), j = c.length - 1;
      const btcOk = e[j] !== null && c[j].close > 1.03 * (e[j] as number), br = bl.breedteStijgt();
      gezien.push([bl.signaaldag, btcOk, br]);
      return btcOk && br;
    };
    const sim = simuleer(alle, kampioen(), ds, { markt, haken: { poort } });
    const std = simuleer(alle, kampioen(), ds, { markt });
    const r = reeksGelijk(sim.vermogen, std.vermogen);
    return [gezien.map(x => x[1]).join() === 'true,true,true,true,true,false,false,false,false' && gezien.every(x => x[2]) && r.gelijk === r.dagen && sim.trades === 5, gezien];
  });
  t('kluisachtige run: de kampioen (instapdag t421, poort dicht op t426 en t427, eindvermogen met de hand)', () => {
    const sim = simuleer(alle, kampioen(), ds, { markt });
    const v = [1, 5 * S * 521, 5 * S * 522, 5 * S * 523, 5 * S * 524, 5 * S * 525, uitC3 + 4 * S * 526, uitC3 + 4 * S * 527, uitC3 + 4 * S * 528, uitC3 + 4 * S * 529 * 0.985];
    const p = sim.posities;
    const ok = sim.vermogen.every((x, k) => bijna(x, v[k])) && sim.belegd[0] === 0 && sim.trades === 5 && p.map(x => x.coin).join() === 'C1,C2,C3,C4,C5' &&
      p.every(x => x.inDatum === D(421) && x.instap === 520 && bijna(x.bedrag, 0.2)) && p[2].uitDatum === D(426) && p[2].uitPrijs === 300 && sim.belegd[7] === 4;
    return [ok, { v: sim.vermogen, p }];
  });
  const kernRegel: Haken = { kern: { sym: 'BTC', deel: 0.6, aan: bl => bl.btcBoven200() } };
  const vKern = [1, K * 521 + 2 * S * 521, K * 522 + 2 * S * 522, K * 523 + 2 * S * 523, K * 524 + 2 * S * 524, K * 50 + 2 * S * 525,
    K * 50 * 0.985 + 2 * S * 526, K * 50 * 0.985 + 2 * S * 527, K * 50 * 0.985 + 2 * S * 528, K * 50 * 0.985 + 2 * S * 529 * 0.985];
  t('kluisachtige run: een regel met een kern op BTC van de Markt (aan op btcBoven200), met de hand', () => {
    const sim = simuleer(alle, kampioen(), ds, { markt, haken: kernRegel });
    const kern = sim.posities.find(x => x.herkomst === 'kern');
    const ok = sim.vermogen.every((x, k) => bijna(x, vKern[k])) && sim.trades === 3 && !!kern && kern.coin === 'BTC' && kern.inDatum === D(421) && bijna(kern.bedrag, 0.6) &&
      kern.uitDatum === D(426) && kern.uitPrijs === 50 && kern.uitReden === 'regel' && sim.posities.filter(x => x.herkomst === 'mandje').map(x => x.coin).join() === 'C1,C2';
    return [ok, { v: sim.vermogen, p: sim.posities }];
  });
  t('kluisachtige run: de kern op een set zonder BTC met kernCoins uit een andere set (zoals op de holdout); zonder kernCoins weigert hij', () => {
    const sim = simuleer(zes, kampioen(), ds, { markt, haken: kernRegel, kernCoins: btcSet });
    const ok = sim.vermogen.every((x, k) => bijna(x, vKern[k])) && sim.posities.some(x => x.herkomst === 'kern' && x.coin === 'BTC') &&
      gooit(() => simuleer(zes, kampioen(), ds, { markt, haken: kernRegel }), 'geef kernCoins mee');
    return [ok, sim.vermogen];
  });
  // setsVoor() bouwt de Sets voor een willekeurige set: H1 met dezelfde kern via uitdagerVan op die Sets
  // geeft de reeks van hierboven (vKern), en met de zes zonder BTC en kernCoins uit de BTC-set ook.
  t('kluisachtige run: setsVoor() en uitdagerVan op een eigen set (H1 met een kern, ook met kernCoins uit een andere set)', () => {
    const h1: Hypothese = { id: 'H1', baan: 'selectie', zin: 'toets', instellingen: [], K: 41, regel: () => kernRegel };
    const a = uitdagerVan(h1, setsVoor({ set: alle, datums: ds, markt })).draai({ set: 'hoofd' });
    const b = uitdagerVan(h1, setsVoor({ set: zes, datums: ds, markt, kernCoins: btcSet })).draai({ set: 'hoofd' });
    const sv = setsVoor({ set: zes, datums: ds, markt });
    return [a.vermogen.every((x, k) => bijna(x, vKern[k])) && b.vermogen.every((x, k) => bijna(x, vKern[k])) && sv.holdout === zes && sv.kernCoins === zes && sv.set57.length === 0, { a: a.vermogen, b: b.vermogen }];
  });
  // setUitRuw() met candles NA tot: de BTC-reeks met twee extra candles (t430 en t431) en tot = t429 geeft
  // hetzelfde stuk als zonder die candles (430 candles, laatste dag t429, dezelfde bars).
  t('kluisachtige run: setUitRuw() laat candles na tot weg', () => {
    const langer = [...ruwBtc, { ...ruwBtc[429], tijd: T(430) }, { ...ruwBtc[429], tijd: T(431), close: 999 }];
    const x = setUitRuw([['BTC', langer]], eind)[0], y = btcSet[0];
    const ok = x.c.length === 430 && x.datum[429] === eind && x.tot === eind && x.bars.length === y.bars.length &&
      x.bars.every((b, j) => b.datum === y.bars[j].datum && Object.is(b.instap, y.bars[j].instap) && Object.is(b.natr, y.bars[j].natr));
    return [ok, { n: x.c.length, laatste: x.datum[x.datum.length - 1] }];
  });
  // Een poorthaak die een ANDERE poort geeft dan de Markt, samen met kandidaten uit de daghaak: de
  // kandidaten gaan door de instapregel met de poort van de POORTHAAK (lezing 22). De Markt is open op
  // signaaldag t420 t/m t424 en dicht vanaf t425. (a) Poorthaak altijd dicht, kandidaten alle bars: geen
  // enkele trade (ook niet op de dagen dat de Markt open is). (b) Poorthaak open vanaf signaaldag t425
  // (waar de Markt dicht is), kandidaten alle bars: de vijf plekken vullen zich op de open van t426, niets
  // eerder (een plek die daarna vrijkomt mag later gevuld worden).
  t('kluisachtige run: poorthaak anders dan de Markt plus kandidaten uit de daghaak: de poort van de poorthaak geldt', () => {
    const dag = () => (bl: Blik) => ({ kandidaten: bl.bars() });
    const a = simuleer(alle, kampioen(), ds, { markt, haken: { poort: () => () => false, dag } });
    const b = simuleer(alle, kampioen(), ds, { markt, haken: { poort: () => bl => bl.signaaldag >= D(425), dag } });
    const ok = a.trades === 0 && b.posities.filter(p => p.inDatum === D(426)).length === 5 && b.posities.every(p => p.inDatum >= D(426));
    return [ok, { a: a.trades, b: b.posities.map(p => [p.coin, p.inDatum]) }];
  });
  // De kern over een BTC-reeks in twee stukken (BTC#1 en BTC#2, zoals stukken() knipt bij een gat van
  // meer dan 3 dagen). Kosten 0, kern 0,5, altijd aan, geen mandje. BTC#1: dag 0 t/m 4 op 100 (open =
  // slot = 100); BTC#2: dag 9 t/m 12 op 120. Dag 1: kern koopt in BTC#1 op de open 100 voor 0,5 (0,005
  // stuks); vermogen 0,5 + 0,005 x 100 = 1. BTC#1 houdt op met een gat van 5 dagen: de reparatie zet de
  // uitstap op de open van de eerste candle na het gat (dag 9, 120, binnen 0,2 tot 5 keer 100). Dag 9:
  // vermogen 0,5 + 0,005 x 120 = 1,1; geen instap (BTC#2 heeft op dag 9 zijn eerste candle, geen signaal).
  // Dag 10: instap in BTC#2 op de open 120 voor 0,5 x 1,1 = 0,55; daarna vlak: 1,1 t/m dag 12.
  t('kern over een BTC-reeks in twee stukken (BTC#1, BTC#2): uit op de open na het gat, opnieuw in het volgende stuk, met de hand', () => {
    const SD = (k: number) => datumVan(Date.UTC(2020, 0, 1 + k));
    const maak = (sym: string, dagen: number[], p: number, na: Candle[] = []): Coin => {
      const c: Candle[] = dagen.map(k => ({ open: p, high: p + 1, low: p - 1, close: p, volume: 1, tijd: Date.UTC(2020, 0, 1 + k) }));
      const datum = c.map(x => datumVan(x.tijd));
      return { sym, c, datum, atr: c.map(() => 1), ema50: c.map(() => 0), low20: lowN(c, 20), bars: [], barOp: new Map(), laatsteDatum: datum[datum.length - 1], ruw: [...c, ...na], ruwStart: 0, laatsteStuk: na.length === 0 };
    };
    const b2 = maak('BTC#2', [9, 10, 11, 12], 120), b1 = maak('BTC#1', [0, 1, 2, 3, 4], 100, b2.c);
    const st: Strategie = { naam: 'toets', instap: { naam: 'poort', kiest: b => b.poort }, uitstap: { naam: 'vast', soort: 'doel', doelR: 1000, maxDagen: 365 }, plekken: 2, rang: 'rustig', kosten: 0, reparatie: true };
    const datums = Array.from({ length: 13 }, (_, k) => SD(k));
    const sim = simuleer([], st, datums, { markt: OPEN, haken: { kern: { sym: 'BTC', deel: 0.5, aan: () => true } }, kernCoins: [b1, b2] });
    const v = [1, 1, 1, 1, 1, 1, 1, 1, 1, 1.1, 1.1, 1.1, 1.1];
    const [p1, p2] = sim.posities;
    const ok = sim.vermogen.every((x, k) => bijna(x, v[k])) && sim.posities.length === 2 && p1.coin === 'BTC#1' && p1.inDatum === SD(1) && p1.uitDatum === SD(9) && p1.uitPrijs === 120 &&
      p2.coin === 'BTC#2' && p2.inDatum === SD(10) && bijna(p2.bedrag, 0.55) && sim.posities.every(p => p.herkomst === 'kern');
    return [ok, { v: sim.vermogen, p: sim.posities }];
  });
  t('kluisachtige run: de ijklijnen BTC houden en BTC boven EMA200 op BTC van de Markt, met de hand', () => {
    const ij = ijklijnen({ markt, datums: ds });
    const h = [1, H1 * 521, H1 * 522, H1 * 523, H1 * 524, H1 * 50, H1 * 50, H1 * 50, H1 * 50, H1 * 50];
    const b = [...h.slice(0, 6), H1 * 50 * 0.985, H1 * 50 * 0.985, H1 * 50 * 0.985, H1 * 50 * 0.985];
    return [ij.btcHouden.vermogen.every((x, k) => bijna(x, h[k])) && ij.btcBoven200.vermogen.every((x, k) => bijna(x, b[k])), { h: ij.btcHouden.vermogen, b: ij.btcBoven200.vermogen }];
  });
  return uit;
}

// Verstoringstoets op vooruitkijken. Zeven gemaakte coins (A t/m F en BTC) en twintig extra
// breedtereeksen, 230 dagen, willekeurig maar vast (generator). Een regel met alle vier de haken roept
// elke methode van de Blik aan en legt per aanroep een SHA-256 vast van alles wat hij terugkrijgt. Run 1
// op de reeksen zelf; run 2 met alle candles NA dag k (prijzen en volumes, ook BTC en de breedte in de
// Markt) willekeurig veranderd. Wat de haken t/m beslisdag k terugkregen moet gelijk zijn, op beslisdag
// k + 1 (signaaldag k) ook voor de poort-, dag- en kernhaak, en het vermogen t/m dag k. Om te tonen dat de toets iets ziet: op beslisdag k + 2
// (signaaldag k + 1, veranderd) moet ten minste één aanroep iets anders terugkrijgen.
function verstoringsToets(): Controle[] {
  const uit: Controle[] = [];
  const N = 230;
  const syms = ['A', 'B', 'C', 'D', 'E', 'F', 'BTC'];
  const maakRijen = (seed: number, aantal: number) => {
    const rnd = generator(seed);
    return Array.from({ length: aantal }, (_, x) => {
      let p = 50 + 100 * rnd();
      return Array.from({ length: N }, () => {
        const o = p; p = p * (1 + (rnd() - 0.5) * 0.08);
        return [o, Math.max(o, p) * (1 + 0.02 * rnd()), Math.min(o, p) * (1 - 0.02 * rnd()), p, 1 + 1000 * rnd() * (x + 1)];
      });
    });
  };
  const basisRijen = maakRijen(11, syms.length + 20);
  const verstoor = (k: number) => {
    const rnd = generator(1000 + k);
    return basisRijen.map(rijen => rijen.map((r, j) => (j <= k ? r : [r[0] * (0.5 + rnd()), r[1] * (1.5 + rnd()), r[2] * (0.2 + 0.3 * rnd()), r[3] * (0.5 + rnd()), r[4] * (0.1 + 3 * rnd())])));
  };
  // `breed`: ook de paden deelposities (delen 20 en 50), een uitgesloten coin (C), kernCoins (de handelset
  // zonder BTC, de kern uit een aparte BTC-set) en de optie breedteVervaltOnder20.
  const draai = (rijen: number[][][], breed = false) => {
    const alleCoins = syms.map((s, x) => synth(s, rijen[x]));
    const btcCoin = alleCoins[syms.length - 1];
    const coins = breed ? alleCoins.slice(0, -1) : alleCoins;
    const markt = bouwMarkt(btcCoin.c, { breedte: rijen.map((r, x) => synth(`R${x}`, r).c), breedteVervaltOnder20: breed });
    const log: { dag: number; haak: string; h: string }[] = [];
    const inSet = coins.map(c => c.sym);
    const neem = (haak: string, bl: Blik, extra?: unknown) => {
      const data = {
        dag: bl.dag, datum: bl.datum, sd: bl.signaaldag, vermogen: bl.vermogen(), bars: bl.bars(),
        candles: inSet.map(s => bl.candles(s)), candles5: inSet.map(s => bl.candles(s, 5)), aantal: inSet.map(s => bl.aantalCandles(s)),
        omzet: inSet.map(s => [bl.omzetMediaan(s, 90), bl.omzetMediaan(s, 126), bl.omzetMediaan(s, 63)]),
        btc: bl.btcCandles(), btc7: bl.btcCandles(7), ema: [bl.btcEma(50), bl.btcEma(200)],
        b200: bl.btcBoven200(), b50: bl.btc50(), br: bl.breedteStijgt(), pos: bl.posities(),
        ...(haak === 'poort' ? {} : { poort: bl.poort(), std: bl.standaard() }), extra,
      };
      log.push({ dag: bl.dag, haak, h: sha256(JSON.stringify(data)) });
    };
    const haken: Haken = {
      poort: () => bl => { neem('poort', bl); return bl.btc50() && bl.breedteStijgt(); },
      dag: () => bl => {
        neem('dag', bl);
        const om = (sym: string) => bl.omzetMediaan(sym, 90) ?? -1;
        return { kandidaten: [...bl.standaard()].sort((x, y) => om(y.sym) - om(x.sym)) };
      },
      bedrag: (bl, kand, lijst) => { neem('bedrag', bl, [kand, lijst]); return bl.vermogen()[bl.dag - 1] / 6; },
      kern: { sym: 'BTC', deel: 0.3, aan: bl => { neem('kern', bl); return bl.btcBoven200(); } },
      ...(breed ? { delen: [20, 50] } : {}),
    };
    const sim = simuleer(coins, kampioen(), Array.from({ length: N }, (_, k) => dD(k)), { markt, haken, ...(breed ? { uitgesloten: new Set(['C']), kernCoins: [btcCoin] } : {}) });
    return { log, sim };
  };
  for (const breed of [false, true]) {
  const pad = breed ? ' (deelposities, uitgesloten C, kernCoins, breedteVervaltOnder20)' : '';
  const a = draai(basisRijen, breed);
  const haken = new Set(a.log.map(x => x.haak));
  const extraOk = !breed || (a.sim.posities.some(p => p.delen === 2) && !a.sim.posities.some(p => coinVan(p.coin) === 'C') && a.sim.posities.some(p => p.herkomst === 'kern'));
  uit.push({ naam: `verstoringstoets${pad}: run 1 roept alle vier de haken aan (${[...haken].join(', ')}), ${a.log.length} aanroepen, ${a.sim.trades} trades`, ok: haken.size === 4 && a.sim.trades > 0 && extraOk });
  for (const k of [70, 160, 215]) {
    const b = draai(verstoor(k), breed);
    const tot = (l: typeof a.log, m: number) => l.filter(x => x.dag <= m).map(x => `${x.dag}|${x.haak}|${x.h}`).join('\n');
    // T/m beslisdag k elke aanroep; op beslisdag k + 1 (signaaldag k) de poort-, dag- en kernhaak. Hoe
    // vaak de bedraghaak op k + 1 wordt aangeroepen, mag afhangen van de open van k + 1 (een positie die
    // op die open uitgaat maakt een plek vrij), maar wat hij terugkrijgt niet.
    // Van de bedraghaak op k + 1 wordt het gemeenschappelijke begin vergeleken: elke aanroep die in beide
    // runs voorkomt (op dezelfde plek in de rij) kreeg hetzelfde terug.
    const opK1 = (l: typeof a.log) => l.filter(x => x.dag === k + 1 && x.haak !== 'bedrag').map(x => `${x.haak}|${x.h}`).join('\n');
    const bedragK1 = (l: typeof a.log) => l.filter(x => x.dag === k + 1 && x.haak === 'bedrag').map(x => x.h);
    const ba = bedragK1(a.log), bb = bedragK1(b.log), gemeen = Math.min(ba.length, bb.length);
    const bedragGelijk = ba.slice(0, gemeen).every((x, j) => x === bb[j]);
    const gelijkBlik = tot(a.log, k) === tot(b.log, k) && opK1(a.log) === opK1(b.log) && bedragGelijk && a.log.some(x => x.dag === k + 1 && x.haak === 'kern');
    let gelijkV = 0;
    for (let j = 0; j <= k; j++) if (Object.is(a.sim.vermogen[j], b.sim.vermogen[j])) gelijkV++;
    const anders = (l: typeof a.log) => l.filter(x => x.dag === k + 2).map(x => x.h).join();
    const ziet = anders(a.log) !== anders(b.log);
    uit.push({ naam: `verstoringstoets${pad} k = ${k}: alles wat de haken t/m beslisdag k terugkregen gelijk (${a.log.filter(x => x.dag <= k).length} aanroepen), op k + 1 de poort-, dag- en kernhaak ook en de eerste ${gemeen} aanroepen van de bedraghaak, vermogen t/m dag k ${gelijkV} van ${k + 1} gelijk, op beslisdag k + 2 wel verschil`,
      ok: gelijkBlik && gelijkV === k + 1 && ziet, extra: gelijkBlik && gelijkV === k + 1 && ziet ? undefined : JSON.stringify({ gelijkBlik, bedragGelijk, gelijkV, ziet }) });
  }
  }
  return uit;
}

// De toetsen van de bootstrap, eis a tot en met i, de uitkomst, de variantcontrole en de
// contractcontrole, op zelfgemaakte reeksen en posities met een met de hand uitgerekende uitkomst.
function beoordeelToetsen(): Controle[] {
  const uit: Controle[] = [];
  const t = (naam: string, f: () => [boolean, unknown?]) => {
    try { const [ok, extra] = f(); uit.push({ naam, ok, extra: ok ? undefined : JSON.stringify(extra) }); }
    catch (e) { uit.push({ naam, ok: false, extra: `onverwachte fout: ${e instanceof Error ? e.message : String(e)}` }); }
  };
  const gooit = (f: () => unknown, deel: string) => { try { f(); return false; } catch (e) { return e instanceof Error && e.message.includes(deel); } };
  const LN2 = Math.log(2);

  // --- de generator en de bootstrap ---
  // De generator naast de tekst van maandVerschil() in meting-algoritme.ts: de uitdrukking wordt uit dat
  // bestand gelezen en met dezelfde seed uitgevoerd. Plus het eerste getal met BigInt uitgerekend:
  // (20261130 x 1664525 + 1013904223) mod 2^32, gedeeld door 2^32.
  t('generator: gelijk aan maandVerschil() in meting-algoritme.ts (eerste 1000 getallen, seed 20261130 en 12345) en het eerste getal met de hand', () => {
    const bron = readFileSync(join(HIER, '..', 'meting-algoritme.ts'), 'utf8');
    const mv = bron.slice(bron.indexOf('function maandVerschil('));
    const m = /const rnd = \(\) => (.+);\n/.exec(mv);
    if (!m) return [false, 'rnd niet gevonden in maandVerschil'];
    const harnasRij = (seed: number) => new Function('seed', `let s = seed >>> 0; const rnd = () => ${m[1]}; return Array.from({ length: 1000 }, rnd);`)(seed) as number[];
    const eigen = (seed: number) => { const r = generator(seed); return Array.from({ length: 1000 }, r); };
    const hand = Number((20261130n * 1664525n + 1013904223n) % 4294967296n) / 4294967296;
    const a = harnasRij(20261130), b = eigen(20261130), c = harnasRij(12345), d = eigen(12345);
    return [a.every((x, k) => Object.is(x, b[k])) && c.every((x, k) => Object.is(x, d[k])) && Object.is(b[0], hand), { expr: m[1], b0: b[0], hand }];
  });
  // n = 3: één blok, afgekapt op 3 dagen, dus elke trekking is de hele reeks: som 0,5 -> 0; som -0,5 -> 20000.
  t('bootstrap: n = 3 (één blok, de hele reeks): som > 0 geeft 0, som < 0 geeft 20000, alles 0 geeft 20000', () => {
    const a = bootstrapAantal([1, -1, 0.5]), b = bootstrapAantal([1, -1, -0.5]), c = bootstrapAantal([0, 0, 0]);
    return [a === 0 && b === 20000 && c === 20000, { a, b, c }];
  });
  // n = 92: twee blokken (91 dagen vanaf s1, 1 dag op s2). d[0] = -5, de rest 0,01 (totaal -4,09). Het
  // eerste blok mist alleen dag (s1 - 1) mod 92, dus mist dag 0 alleen bij s1 = 1: dan is de som 0,91 +
  // d[s2], positief tenzij s2 = 0. Verwacht: 20000 min het aantal trekkingen met s1 = 1 en s2 != 0.
  t('bootstrap: n = 92, twee blokken op een kring, met de hand geteld', () => {
    const d = Array.from({ length: 92 }, (_, k) => (k === 0 ? -5 : 0.01));
    const r = generator(BOOTSTRAP.seed);
    let positief = 0;
    for (let k = 0; k < 20000; k++) { const s1 = Math.floor(r() * 92), s2 = Math.floor(r() * 92); if (s1 === 1 && s2 !== 0) positief++; }
    const a = bootstrapAantal(d);
    return [a === 20000 - positief && positief > 0, { a, positief }];
  });
  // Tegen een aparte, letterlijke uitwerking: per trekking de dagindexen opbouwen tot n.
  t('bootstrap: gelijk aan een letterlijke uitwerking op 500 dagen (6 blokken, het laatste afgekapt)', () => {
    const d = Array.from({ length: 500 }, (_, k) => Math.sin(k * 0.37) * 0.01 + 0.0004);
    const r = generator(BOOTSTRAP.seed);
    let ref = 0;
    for (let k = 0; k < 20000; k++) {
      const idx: number[] = [];
      while (idx.length < 500) { const s = Math.floor(r() * 500); for (let j = 0; j < 91 && idx.length < 500; j++) idx.push((s + j) % 500); }
      if (idx.reduce((x, i) => x + d[i], 0) / 500 <= 0) ref++;
    }
    const a = bootstrapAantal(d);
    return [a === ref && a > 0 && a < 20000, { a, ref }];
  });
  t('eis a: grenzen met gehele getallen (48 x 41 = 1968 ja, 49 x 41 = 2009 nee; 999 ja, 1000 nee), p 0 als tekst, K moet geheel en >= 41', () => [
    B.aK(48, 41) && !B.aK(49, 41) && B.aK(44, 45) && !B.aK(45, 45) && B.aK(33, 60) && !B.aK(34, 60) && B.a005(999) && !B.a005(1000) &&
    B.pTekst(0) === 'kleiner dan 1/20000' && B.pTekst(10) === '0.0005' &&
    gooit(() => B.controleerK(40), 'minstens 41') && gooit(() => B.controleerK(41.5), 'geheel') && !gooit(() => B.controleerK(41), 'K')]);

  // --- de eisen op gemaakte reeksen ---
  const vanG = (g: number[]) => { const v = [1]; for (const x of g) v.push(v[v.length - 1] * Math.exp(x)); return v; };
  const een = (n: number) => Array.from({ length: n }, () => 1);
  const dag = (k: number) => dD(k);
  // Een invoer waarin alles behalve wat de toets zet "ja" geeft: uitdager een tikje boven de kampioen.
  const invoer = (o: Partial<B.BeoordeelInvoer> & { datums: string[] }): B.BeoordeelInvoer => {
    const n = o.datums.length;
    const kamp = o.kampioen ?? een(n), u = o.uitdager ?? kamp.map((v, k) => v * Math.exp(0.001 * k));
    return { bull: Array.from({ length: n - 1 }, () => true), uitdager: u, kampioen: kamp, btcHouden: kamp, trades: 100,
      d2: { coins: [], uitdager: u, kampioen: kamp }, instellingen: [], buren: [], holdout: { uitdager: u, kampioen: kamp }, delisting: { uitdager: u, kampioen: kamp }, K: 41, ...o };
  };
  const ds = (n: number) => Array.from({ length: n }, (_, k) => dag(k));

  // b: bull = dag 1, 2; bear = dag 3, 4. Kampioen g 0,01 0,01 -0,02 -0,02 (bull 0,02, bear -0,04).
  // Uitdager 0,0095 0,0095 -0,02 -0,01: bull 0,019 >= 0,018, bear -0,03 >= -0,04: ja. Bull 0,008 0,008
  // (0,016 < 0,018): nee. Bear -0,03 -0,02 (-0,05 < -0,04): nee.
  t('eis b: bear-som >= kampioen en bull-som >= 0,9 x kampioen', () => {
    const bull = [true, true, false, false], kamp = vanG([0.01, 0.01, -0.02, -0.02]);
    const r = (g: number[]) => B.beoordeel(invoer({ datums: ds(5), bull, kampioen: kamp, uitdager: vanG(g) })).eisen.b.ja;
    const a = r([0.0095, 0.0095, -0.02, -0.01]), b = r([0.008, 0.008, -0.02, -0.01]), c = r([0.0095, 0.0095, -0.03, -0.02]);
    return [a && !b && !c, { a, b, c }];
  });
  // b met een bull-som van de kampioen <= 0: kampioen bull -0,01 -0,01 (-0,02). Uitdager -0,015 -0,004
  // (-0,019): met de 0,9-regel zou de grens -0,018 zijn (nee); de regel "uitdager >= kampioen" geeft ja.
  // Uitdager -0,015 -0,006 (-0,021 < -0,02): nee.
  t('eis b: bull-som van de kampioen <= 0, dan uitdager >= kampioen', () => {
    const bull = [true, true, false, false], kamp = vanG([-0.01, -0.01, 0, 0]);
    const r = (g: number[]) => B.beoordeel(invoer({ datums: ds(5), bull, kampioen: kamp, uitdager: vanG(g) })).eisen.b.ja;
    const a = r([-0.015, -0.004, 0, 0]), b = r([-0.015, -0.006, 0, 0]);
    return [a && !b, { a, b }];
  });
  // c: datums 30 dec 2022 t/m 2 jan 2023; g-dagen 31 dec, 1 jan, 2 jan. Kampioen 0 0 0,02. Uitdager
  // 0 0,02 0,0005: met 1 jan erbij 0,0205 > 0,02 (ja); de grote 31 dec telt niet: 0,5 0 0,0005 -> nee.
  t('eis c: som van g van 1 jan 2023 t/m de einddatum, 1 jan zelf telt mee', () => {
    const d = ['2022-12-30', '2022-12-31', '2023-01-01', '2023-01-02'], kamp = vanG([0, 0, 0.02]);
    const r = (g: number[]) => B.beoordeel(invoer({ datums: d, kampioen: kamp, uitdager: vanG(g) })).eisen.c.ja;
    const a = r([0, 0.02, 0.0005]), b = r([0.5, 0, 0.0005]);
    return [a && !b, { a, b }];
  });
  // d(1): datums 31 dec 2019, 1 en 2 jan 2020, 1 en 2 jan 2021; kampioen vlak. Uitdager 1, 2, 2, 8, 4:
  // d = ln2, 0, ln4, ln0,5; jaarsom 2020 ln2, 2021 ln2 (gelijk): het vroegste (2020) valt weg, over
  // de rest (ln4 + ln0,5) / 2 = ln2 / 2 > 0. Uitdager 1, 2, 2, 2, 1: 2020 ln2, 2021 -ln2: 2020 valt
  // weg, rest (0 - ln2) / 2 < 0: nee.
  t('eis d(1): het jaar met de grootste som valt weg, bij gelijkspel het vroegste', () => {
    const d = ['2019-12-31', '2020-01-01', '2020-01-02', '2021-01-01', '2021-01-02'];
    const a = B.beoordeel(invoer({ datums: d, uitdager: [1, 2, 2, 8, 4] })).eisen.d;
    const b = B.beoordeel(invoer({ datums: d, uitdager: [1, 2, 2, 2, 1] })).eisen.d;
    return [a.besteJaar === '2020' && bijna(a.d1 as number, LN2 / 2) && a.ja && b.besteJaar === '2020' && bijna(b.d1 as number, -LN2 / 2) && !b.ja, { a, b }];
  });
  // Het deeljaar 2019 telt als jaar: uitdager 1, 4, 4, 2, 2 op 30 dec 2019 t/m 3 jan 2020: 2019 heeft
  // ln4, 2020 ln0,5: 2019 valt weg, rest (0 - ln2 + 0) / 3 < 0.
  t('eis d(1): het deeljaar 2019 is een kalenderjaar', () => {
    const d = ['2019-12-30', '2019-12-31', '2020-01-01', '2020-01-02', '2020-01-03'];
    const a = B.beoordeel(invoer({ datums: d, uitdager: [1, 4, 4, 2, 2] })).eisen.d;
    return [a.besteJaar === '2019' && bijna(a.d1 as number, -LN2 / 3) && !a.ja, a];
  });
  t('eis d(2): het hoofdgetal van de herrun zonder de 3 coins moet > 0 zijn', () => {
    // Twee kalenderjaren, zodat d(1) (uitdager 0,001 per dag boven de kampioen) ja is.
    const d = ['2019-12-31', '2020-01-01', '2021-01-01'];
    const a = B.beoordeel(invoer({ datums: d, d2: { coins: ['X'], uitdager: [1, 2, 2], kampioen: [1, 1, 1] } })).eisen.d;
    const b = B.beoordeel(invoer({ datums: d, d2: { coins: ['X'], uitdager: [1, 1, 1], kampioen: [1, 1, 1] } })).eisen.d;
    return [a.ja && (a.d1 as number) > 0 && bijna(a.d2 as number, LN2 / 2) && !b.ja && b.d2 === 0 && (b.d1 as number) > 0, { a, b }];
  });

  // d(2): de keuze van de 3 coins. Kosten 0,015. Elke positie: stuks x prijs x 0,985 - bedrag.
  const pos = (coin: string, stuks: number, uitPrijs: number, bedrag: number, o: Partial<PositieUit> = {}): PositieUit => ({ id: 1, coin, herkomst: 'mandje', deel: 1, delen: 1, bedrag, stuks,
    signaalDatum: dag(0), inDatum: dag(1), instap: 1, uitDatum: dag(2), uitPrijs, uitReden: 'uitstap', af: true, delisting: false, open: false, laatste: uitPrijs, ...o });
  // A: 1 x 100 x 0,985 - 90 = 8,5. Z en a en B: 1 x 10 x 0,985 - 6,85 = 3 (gelijk). Tekencode: 'B' < 'Z'
  // < 'a', dus A, B, Z. X#1 en X#2 samen: 2 x (1 x 10 x 0,985 - 7,85) = 4: X komt vóór B.
  t('eis d(2): rangschikking op bijdrage in geld, gelijkspel op tekencode, SYM#k samen', () => {
    const ps = [pos('A', 1, 100, 90), pos('Z', 1, 10, 6.85), pos('a', 1, 10, 6.85), pos('B', 1, 10, 6.85)];
    const k1 = B.kiesDrie(ps, KOSTEN, false).coins;
    const k2 = B.kiesDrie([...ps, pos('X#1', 1, 10, 7.85), pos('X#2', 1, 10, 7.85)], KOSTEN, false).coins;
    const bij = B.bijdragePerCoin(ps, KOSTEN);
    return [k1.join() === 'A,B,Z' && k2.join() === 'A,X,B' && bijna(bij.get('A')!, 8.5) && bijna(bij.get('Z')!, 3), { k1, k2, bij: [...bij] }];
  });
  // Een positie die op de laatste dag nog liep (af false) telt tegen haar uitprijs, het slot van die dag:
  // Q op 2 -> 1 x 2 x 0,985 - 1 = 0,97. Deelposities: R in twee delen van elk bedrag 0,5 en 0,5 stuks
  // op 3: 2 x (0,5 x 3 x 0,985 - 0,5) = 1,955. T: 1 x 0,5 x 0,985 - 1 = -0,5075 (negatief telt ook).
  t('eis d(2): een lopende positie telt tegen het slot van de laatste dag, deelposities tellen op, ook negatieve coins tellen', () => {
    const ps = [pos('Q', 1, 2, 1, { af: false, laatste: 2 }), pos('R', 0.5, 3, 0.5, { deel: 1, delen: 2 }), pos('R', 0.5, 3, 0.5, { deel: 2, delen: 2 }),
      pos('T', 1, 0.5, 1)];
    const k = B.kiesDrie(ps, KOSTEN, false), bij = B.bijdragePerCoin(ps, KOSTEN);
    return [k.coins.join() === 'R,Q,T' && bijna(bij.get('Q')!, 0.97) && bijna(bij.get('R')!, 1.955) && bijna(bij.get('T')!, -0.5075), { k, bij: [...bij] }];
  });
  t('eis d(2): minder dan 3 coins betekent al die coins', () => {
    const k = B.kiesDrie([pos('A', 1, 2, 1), pos('B', 1, 3, 1)], KOSTEN, false).coins;
    const l = B.kiesDrie([], KOSTEN, false).coins;
    return [k.join() === 'B,A' && l.length === 0, { k, l }];
  });
  // Met een vaste kern: BTC (de grootste) valt buiten de keuze, ook BTC van het mandje; zonder kern niet.
  t('eis d(2): met een vaste BTC-kern blijft BTC buiten de keuze (kern en mandje), zonder kern niet', () => {
    const ps = [pos('BTC', 1, 100, 1, { herkomst: 'kern' }), pos('BTC', 1, 50, 1), pos('C', 1, 3, 1), pos('D', 1, 2, 1)];
    const met = B.kiesDrie(ps, KOSTEN, true).coins, zonder = B.kiesDrie(ps, KOSTEN, false).coins;
    return [met.join() === 'C,D' && zonder.join() === 'BTC,C,D', { met, zonder }];
  });
  // De herrun van d(2) in de simulator. BTC en Q vlak op 100, kern op BTC (0,5), 2 plekken. Met kern zijn
  // de 3 coins gekozen zonder BTC (hier Q): kern en mandje kopen BTC, Q niet. Zonder kern zit BTC bij de
  // 3: geen BTC-positie meer, wel... niets anders dan Q, dat ook uit is: geen enkele positie.
  t('eis d(2) herrun: met een kern blijft BTC staan (kern en mandje kopen BTC), zonder kern wordt BTC uitgesloten; kern plus BTC uitgesloten weigert', () => {
    const basis: Strategie = { naam: 'toets', instap: { naam: 'poort', kiest: b => b.poort }, uitstap: { naam: 'vast', soort: 'doel', doelR: 1000, maxDagen: 365 }, plekken: 2, rang: 'rustig', kosten: 0, reparatie: true };
    const cs = [synth('BTC', vlak(4), { atr: 1 }), synth('Q', vlak(4), { atr: 2 })];
    const ps = [pos('BTC', 1, 100, 1, { herkomst: 'kern' }), pos('Q', 1, 3, 1)];
    const met = new Set(B.kiesDrie(ps, KOSTEN, true).coins), zonder = new Set(B.kiesDrie(ps, KOSTEN, false).coins);
    const kern = { kern: { sym: 'BTC', deel: 0.5, aan: () => true } };
    // Zonder kern heeft de regel geen kern; met een kern en BTC uitgesloten weigert de simulator.
    const a = simuleer(cs, basis, ds(4), { markt: OPEN, haken: kern, uitgesloten: met }), b = simuleer(cs, basis, ds(4), { markt: OPEN, uitgesloten: zonder });
    const ok = !met.has('BTC') && met.has('Q') && zonder.has('BTC') && a.posities.some(p => p.coin === 'BTC' && p.herkomst === 'kern') && a.posities.some(p => p.coin === 'BTC' && p.herkomst === 'mandje') &&
      !a.posities.some(p => p.coin === 'Q') && b.posities.length === 0 && gooit(() => simuleer(cs, basis, ds(4), { markt: OPEN, haken: kern, uitgesloten: zonder }), 'nooit uitgesloten');
    return [ok, { met: [...met], zonder: [...zonder], a: a.posities, b: b.posities }];
  });
  // e: kampioen 1, 0,5, 1 (-50%), BTC 1, 0,4, 0,4 (-60%): grens max(-55%, -60%) = -55%. Uitdager -54%
  // ja, -56% nee. Kampioen -70%, BTC -60%: grens -60%; uitdager -65% nee (ook al is hij binnen 5
  // procentpunt van de kampioen).
  t('eis e: terugval >= max(kampioen - 5 procentpunt, BTC houden)', () => {
    const r = (u: number[], k: number[], b: number[]) => B.beoordeel(invoer({ datums: ds(3), uitdager: u, kampioen: k, btcHouden: b })).eisen.e;
    const a = r([1, 0.46, 1.2], [1, 0.5, 1], [1, 0.4, 0.4]), b = r([1, 0.44, 1.2], [1, 0.5, 1], [1, 0.4, 0.4]), c = r([1, 0.35, 1.2], [1, 0.3, 1], [1, 0.4, 0.4]);
    return [a.ja && !b.ja && !c.ja && bijna(a.grens as number, -0.55) && bijna(c.grens as number, -0.6) && bijna(B.terugval([2, 1, 3, 1.5]), -0.5), { a, b, c }];
  });
  // f: één instelling x (10, buren 7 en 14). Kampioen vlak, dus hoofdgetal = gemiddelde g = ln r bij
  // een vermogen 1, r, r^2. Midden r 1,02 (0,0198); buren 1,015 en 1,011 (laagste 0,01094 >= 0,0099):
  // ja. Een buur 1,009 (0,00896 < 0,0099): nee. Een buur 0,999 (< 0): nee. Geen instellingen: ja.
  t('eis f: elke buur > 0 en de laagste minstens de helft van het midden; zonder instellingen waar', () => {
    const geo = (r: number) => [1, r, r * r];
    const ins: Instelling[] = [{ naam: 'x', soort: 'aantal', midden: 10, buren: [7, 14] }];
    const r = (b0: number, b1: number) => B.beoordeel(invoer({ datums: ds(3), uitdager: geo(1.02), instellingen: ins,
      buren: [{ naam: 'x', welke: 0, waarde: 7, vermogen: geo(b0) }, { naam: 'x', welke: 1, waarde: 14, vermogen: geo(b1) }] })).eisen.f;
    const a = r(1.015, 1.011), b = r(1.015, 1.009), c = r(0.999, 1.03), d = B.beoordeel(invoer({ datums: ds(3) })).eisen.f;
    return [a.ja && !b.ja && !c.ja && d.ja && d.geenInstellingen === true && bijna(a.getal, Math.log(1.011)), { a, b, c, d }];
  });
  t('eis g: minstens 100 trades', () => {
    const r = (n: number) => B.beoordeel(invoer({ datums: ds(3), trades: n })).eisen.g.ja;
    return [!r(99) && r(100)];
  });
  t('eis h en i: alleen het teken (0 is nee)', () => {
    const k = [1, 1, 1], u = [1, 1.01, 1.02];
    const a = B.beoordeel(invoer({ datums: ds(3), holdout: { uitdager: k, kampioen: k }, delisting: { uitdager: u, kampioen: k } }));
    const b = B.beoordeel(invoer({ datums: ds(3), holdout: { uitdager: u, kampioen: k }, delisting: { uitdager: [1, 0.99, 0.99], kampioen: k } }));
    return [!a.eisen.h.ja && a.eisen.i.ja && b.eisen.h.ja && !b.eisen.i.ja, { a: a.eisen, b: b.eisen }];
  });
  // Het hoofdgetal over 1 jan 2020 t/m de einddatum: uitdager 1, 2, 2 op 30 en 31 dec 2019 en 1 jan
  // 2020: d = ln2, 0. Hoofdgetal ln2 / 2, vanaf 2020 alleen de 0.
  t('hoofdgetal over 1 jan 2020 t/m de einddatum', () => {
    const a = B.beoordeel(invoer({ datums: ['2019-12-30', '2019-12-31', '2020-01-01'], uitdager: [1, 2, 2] }));
    return [bijna(a.hoofdgetal, LN2 / 2) && a.hoofdgetal2020 === 0, a];
  });
  t('uitkomst: verworpen, kandidaat, bewezen en gemeten zoals de tabel in paragraaf 5', () => {
    const ja = { ja: true, getal: 0 }, nee = { ja: false, getal: 0 };
    const alle = (x: Partial<Record<Eis, B.EisUitslag>> = {}) => ({ a: ja, b: ja, c: ja, d: ja, e: ja, f: ja, g: ja, h: ja, i: ja, ...x }) as Record<Eis, B.EisUitslag>;
    const u = [B.uitkomstVan(alle(), 1e-4, 48, 41).uitkomst, B.uitkomstVan(alle(), 1e-4, 49, 41).uitkomst, B.uitkomstVan(alle(), 1e-4, 1000, 41).uitkomst,
      B.uitkomstVan(alle(), 0, 0, 41).uitkomst, B.uitkomstVan(alle({ h: nee }), 1e-4, 0, 41).uitkomst];
    const c1 = B.uitkomstVan(alle(), 0, 0, 41, { vraag: 'q' }), c2 = B.uitkomstVan(alle(), -1e-4, 20000, 41, { vraag: 'q' }), c3 = B.uitkomstVan(alle(), 1e-4, 0, 41, { vraag: 'q' });
    return [u.join() === 'bewezen,kandidaat,verworpen,verworpen,verworpen' && c1.uitkomst === 'gemeten' && c1.controleAntwoord === 'ja, rustig is gewoon groot' &&
      c2.controleAntwoord === 'nee' && c3.uitkomst === 'gemeten', { u, c1, c2, c3 }];
  });
  // --- gelijkheid op de grens ---
  // b: één bear-dag en één bull-dag. Bear: uitdager en kampioen allebei groei 0 (1 naar 1), gelijke sommen:
  // ja (>=). Bull: kampioen-groei L = ln(rk); de uitdager krijgt een slot r met Math.log(r) precies
  // 0,9 x L (gezocht: een kampioenslot rk = 1,001, 1,002, ... en een r rond exp(0,9 L) waarvoor dat in
  // drijvende komma precies klopt), dus bull-som precies 0,9 x die van de kampioen: ja. Eén stap
  // lager (r iets kleiner, zodat ln(r) < 0,9 L): nee.
  t('eis b: gelijk op de grens is ja (bear-som gelijk, bull-som precies 0,9 x), net eronder nee', () => {
    let rk = NaN, r = NaN, T = NaN;
    for (let i = 1; i <= 2000 && Number.isNaN(r); i++) {
      const k = 1 + i / 1000, t0 = 0.9 * Math.log(k);
      for (let j = -8; j <= 8; j++) { const x = Math.exp(t0) * (1 + j * 2 ** -52); if (Math.log(x) === t0) { rk = k; r = x; T = t0; break; } }
    }
    if (Number.isNaN(r)) return [false, 'geen paar gevonden met ln(r) precies 0,9 x ln(rk)'];
    let lager = r; while (Math.log(lager) >= T) lager -= lager * 2 ** -52;
    const kamp = [1, 1, rk];
    const r1 = (x: number) => B.beoordeel(invoer({ datums: ds(3), bull: [false, true], kampioen: kamp, uitdager: [1, 1, x] })).eisen.b;
    const a = r1(r), b = r1(lager);
    return [a.ja && a.bearUitdager === a.bearKampioen && a.bullUitdager === 0.9 * (a.bullKampioen as number) && !b.ja, { a, b }];
  });
  // c is strikt: dezelfde groei vanaf 1 jan 2023 als de kampioen geeft nee.
  t('eis c: gelijke som vanaf 2023 is nee (strikt groter)', () => {
    const d = ['2022-12-31', '2023-01-01', '2023-01-02'], kamp = [1, 1.01, 1.03];
    const c = B.beoordeel(invoer({ datums: d, kampioen: kamp, uitdager: [...kamp] })).eisen.c;
    return [!c.ja && c.uitdager === c.kampioen, c];
  });
  // e: kampioen -70% (grens -75%), BTC houden -60%: de grens is -60%, en de uitdager zakt precies even diep
  // als BTC (zelfde getallen): ja. En de grens kampioen - 5 procentpunt: kampioen -50% (1 naar 0,5), BTC
  // -80%; grens g = -0,5 - 0,05 in drijvende
  // komma; de uitdager zakt naar x met x / 1 - 1 precies g (gezocht rond 1 + g): ja; iets dieper: nee.
  t('eis e: gelijk aan de grens is ja (BTC-grens en kampioen-grens), iets dieper nee', () => {
    const btc = [1, 0.4, 0.5];
    const a = B.beoordeel(invoer({ datums: ds(3), uitdager: [...btc], kampioen: [1, 0.3, 1], btcHouden: btc })).eisen.e;
    const g = -0.5 - 0.05;
    let x = NaN;
    for (let j = -8; j <= 8 && Number.isNaN(x); j++) { const y = (1 + g) * (1 + j * 2 ** -52); if (y / 1 - 1 === g) x = y; }
    if (Number.isNaN(x)) return [false, 'geen x gevonden'];
    const r = (y: number) => B.beoordeel(invoer({ datums: ds(3), uitdager: [1, y, 1.2], kampioen: [1, 0.5, 1], btcHouden: [1, 0.2, 1] })).eisen.e;
    const b = r(x), c = r(x * (1 - 1e-12));
    return [a.ja && a.getal === a.grens && b.ja && b.getal === g && !c.ja, { a, b, c }];
  });
  // f: midden [1, 4] tegen een vlakke kampioen (hoofdgetal ln 4), beide buren [1, 2] (hoofdgetal ln 2 =
  // precies de helft, want Math.log(4) === 2 x Math.log(2)): ja.
  t('eis f: laagste buur precies de helft van het midden is ja', () => {
    const ins: Instelling[] = [{ naam: 'x', soort: 'aantal', midden: 10, buren: [7, 14] }];
    const f = B.beoordeel(invoer({ datums: ds(2), uitdager: [1, 4], instellingen: ins,
      buren: [{ naam: 'x', welke: 0, waarde: 7, vermogen: [1, 2] }, { naam: 'x', welke: 1, waarde: 14, vermogen: [1, 2] }] })).eisen.f;
    return [Math.log(4) === 2 * Math.log(2) && f.ja && f.getal === 0.5 * (f.midden as number), f];
  });
  // f: een buur met een dagreeks die bit voor bit gelijk is aan het midden telt als nee, ook als zijn
  // hoofdgetal positief is (de instelling doet dan niets). Midden [1, 1,02, 1,0404]; buur 0 dezelfde
  // getallen in een nieuwe lijst, buur 1 [1, 1,015, 1,03]: nee. Met buur 0 [1, 1,016, 1,032]: ja.
  t('eis f: een buur bit voor bit gelijk aan het midden is nee', () => {
    const ins: Instelling[] = [{ naam: 'x', soort: 'aantal', midden: 10, buren: [7, 14] }];
    const r = (b0: number[]) => B.beoordeel(invoer({ datums: ds(3), uitdager: [1, 1.02, 1.0404], instellingen: ins,
      buren: [{ naam: 'x', welke: 0, waarde: 7, vermogen: b0 }, { naam: 'x', welke: 1, waarde: 14, vermogen: [1, 1.015, 1.03] }] })).eisen.f;
    const a = r([1, 1.02, 1.0404]), b = r([1, 1.016, 1.032]);
    return [!a.ja && (a.gelijkAanMidden as string[]).join() === 'x=7' && b.ja, { a, b }];
  });
  // d(2): een positie met open = true telt tegen `laatste`, niet tegen uitPrijs: 2 stuks, uitPrijs 10,
  // laatste 4, bedrag 5: 2 x 4 x 0,985 - 5 = 2,88 (met uitPrijs zou het 14,7 zijn).
  t('eis d(2): een positie die na de laatste dag open staat telt tegen laatste, met verkoopkosten', () => {
    const p: PositieUit = { id: 1, coin: 'Q', herkomst: 'mandje', deel: 1, delen: 1, bedrag: 5, stuks: 2, signaalDatum: dag(0), inDatum: dag(1), instap: 2.5,
      uitDatum: dag(9), uitPrijs: 10, uitReden: 'uitstap', af: false, delisting: false, open: true, laatste: 4 };
    const bij = B.bijdragePerCoin([p], KOSTEN).get('Q')!;
    return [bijna(bij, 2.88), bij];
  });

  // --- de afronding van eis f en de buren ---
  const par7: Instelling[] = [
    { naam: 'H1 BTC-deel', soort: 'procent', midden: 0.6, buren: [0.42, 0.84] },
    { naam: 'H2 marge', soort: 'procent', midden: 0.03, buren: [0.02, 0.04] },
    { naam: 'H2 gemiddelden', soort: 'aantal', midden: [50, 100, 200], buren: [[35, 70, 140], [70, 140, 280]] },
    { naam: 'H2 ten minste', soort: 'aantal', midden: 2, buren: [1, 3] },
    { naam: 'H3 dagen', soort: 'aantal', midden: [20, 50, 100], buren: [[14, 35, 70], [28, 70, 140]] },
    { naam: 'H4 band', soort: 'procent', midden: 0.4, buren: [0.28, 0.56] },
    { naam: 'H5 coins', soort: 'aantal', midden: 40, buren: [28, 56] },
    { naam: 'H5 dagen', soort: 'aantal', midden: 90, buren: [63, 126] },
    { naam: 'H6 coins', soort: 'aantal', midden: 5, buren: [4, 7] },
    { naam: 'H7 bovengrens', soort: 'procent', midden: 0.35, buren: [0.25, 0.49] },
    { naam: 'H8 rem', soort: 'procent', midden: 0.25, buren: [0.18, 0.35] },
    { naam: 'factor 3,0', soort: 'factor', midden: 3, buren: [2.1, 4.2] },
    { naam: 'factor 1,0', soort: 'factor', midden: 1, buren: [0.7, 1.4] },
  ];
  const hMet = (ins: Instelling[], id = 'H2', variant?: VariantDef): Hypothese => ({ id, baan: 'poort', zin: 'toets', instellingen: ins, regel: () => ({}), K: 42, variant });
  // 0,7 x 3 = 2,0999... wordt 2,1; 0,7 x 35% = 24,4999...% wordt 25%; 0,7 x 25% = 17,5% wordt 18%; 0,7 x 5 = 3,5 wordt 4.
  t('afronding van eis f per soort (aantal, procent, factor), halven omhoog; alle buren van paragraaf 7 en twee factoren kloppen', () => {
    const fouten = B.burenFouten(hMet(par7));
    const r = [B.rondAf(2.5, 'aantal') === 3, B.rondAf(3.5, 'aantal') === 4, B.rondAf(2.4999, 'aantal') === 2, B.rondAf(0.7 * 0.35, 'procent') === 0.25,
      B.rondAf(0.7 * 0.25, 'procent') === 0.18, B.rondAf(0.7 * 3, 'factor') === 2.1, B.rondAf(1.4 * 3, 'factor') === 4.2, B.rondAf(0.7 * 5, 'aantal') === 4, B.rondAf(0.25, 'factor') === 0.3];
    return [fouten.length === 0 && r.every(Boolean), { fouten, r }];
  });
  const burenWeiger: [string, Instelling, string][] = [
    ['3% met buren 2% en 5%', { naam: 'm', soort: 'procent', midden: 0.03, buren: [0.02, 0.05] }, 'eis f rekent'],
    ['factor 3,0 met buren 2 en 4', { naam: 'f', soort: 'factor', midden: 3, buren: [2, 4] }, 'eis f rekent'],
    ['90 dagen met buren 60 en 120', { naam: 'd', soort: 'aantal', midden: 90, buren: [60, 120] }, 'eis f rekent'],
    ['rijtje met één verkeerde buur (36 70 140)', { naam: 'g', soort: 'aantal', midden: [50, 100, 200], buren: [[36, 70, 140], [70, 140, 280]] }, 'eis f rekent'],
    ['40% als aantal (0,28 en 0,56 zijn geen hele getallen)', { naam: 'b', soort: 'aantal', midden: 0.4, buren: [0.28, 0.56] }, 'eis f rekent'],
    ['een buur die na afronding samenvalt met het midden (1 coin: 0,7 en 1,4 worden allebei 1)', { naam: 'n', soort: 'aantal', midden: 1, buren: [1, 1] }, 'samen met het midden'],
  ];
  for (const [naam, i, deel] of burenWeiger) t(`buren weigeren vóór het rekenen: ${naam}`, () => { const f = B.burenFouten(hMet([i])); return [f.some(x => x.includes(deel)), f]; });
  t('buren: een buur die samenvalt met het midden noemt bij een variant voorwaarde 1', () => {
    const v: VariantDef = { variantVan: 'H2', wijziging: { soort: 'vast getal', onderdeel: 'n', was: 2, wordt: 1 }, faaleis: 'b', faalzin: 'x', aftekening: { voorwaarde1: true, voorwaarde2: true, voorwaarde3: true } };
    const f = B.burenFouten(hMet([{ naam: 'n', soort: 'aantal', midden: 1, buren: [1, 1] }], 'H2v', v));
    return [f.some(x => x.includes('voorwaarde 1')), f];
  });

  // --- controle precies bij H6 ---
  t('controle staat precies bij H6: H6 zonder controle en H5 met controle weigeren, H6 met en H5 zonder gaan door', () => {
    const basis: Hypothese = { id: 'H6', baan: 'selectie', zin: 'toets', instellingen: [], regel: () => ({}), K: 46, controle: { vraag: 'q' } };
    const a = !gooit(() => controleerHypothese(basis), ''), b = gooit(() => controleerHypothese({ ...basis, controle: undefined }), 'H6 is de controle');
    const c = gooit(() => controleerHypothese({ ...basis, id: 'H5' }), 'alleen H6'), d = !gooit(() => controleerHypothese({ ...basis, id: 'H5', controle: undefined }), '');
    const e = gooit(() => controleerHypothese({ ...basis, id: 'H9', controle: undefined }), 'H1 tot en met H8');
    return [a && b && c && d && e, { a, b, c, d, e }];
  });

  // --- de variantcontrole ---
  const insOuder: Instelling[] = [{ naam: 'marge', soort: 'procent', midden: 0.03, buren: [0.02, 0.04] }, { naam: 'gemiddelden', soort: 'aantal', midden: [50, 100, 200], buren: [[35, 70, 140], [70, 140, 280]] },
    { naam: 'tenminste', soort: 'aantal', midden: 2, buren: [1, 3] }];
  const REGEL = '*Regel*: het poortslot is "aan" als BTC bij ten minste 2 van de 3 gemiddelden (EMA50, EMA100, EMA200) meer dan 3% erboven staat (slot > gemiddelde x 1,03), en "uit" bij 0,97.';
  const ouder: Hypothese = { id: 'H2', baan: 'poort', zin: 'ouder', instellingen: insOuder, regel: () => ({}), K: 42 };
  const eisJa = { ja: true, getal: 0 };
  const ouderUitslag = (o: Partial<B.Beoordeling> = {}, a: B.EisUitslag = eisJa): B.UitslagBestand => ({ id: 'H2', baan: 'poort', zin: 'ouder', K: 42, instellingen: insOuder,
    beoordeling: { hoofdgetal: -1e-4, hoofdgetal2020: -1e-4, K: 42, uitkomst: 'verworpen', eisen: { a, b: { ja: false, getal: -1 }, c: eisJa, d: eisJa, e: eisJa, f: eisJa, g: eisJa, h: eisJa, i: eisJa }, ...o } });
  const vervang = (naam: string, i: Instelling) => insOuder.map(x => (x.naam === naam ? i : x));
  // Een rijtje met factor 1,2: 60 120 240, buren 0,7x (42 84 168) en 1,4x (84 168 336).
  const goed: Hypothese = { id: 'H2v', baan: 'poort', zin: 'variant', regel: () => ({}), K: 49,
    instellingen: vervang('gemiddelden', { naam: 'gemiddelden', soort: 'aantal', midden: [60, 120, 240], buren: [[42, 84, 168], [84, 168, 336]] }),
    variant: { variantVan: 'H2', wijziging: { soort: 'instelling', onderdeel: 'gemiddelden', was: [50, 100, 200], wordt: [60, 120, 240] }, faaleis: 'b', faalzin: 'de bear-som moet omhoog',
      aftekening: { voorwaarde1: true, voorwaarde2: true, voorwaarde3: true } } };
  const metVariant = (h: Hypothese, v: Partial<VariantDef>): Hypothese => ({ ...h, variant: { ...h.variant!, ...v } });
  const metWijziging = (h: Hypothese, w: VariantDef['wijziging'], ins = insOuder): Hypothese => ({ ...h, instellingen: ins, variant: { ...h.variant!, wijziging: w } });
  // null = "bestaat niet" (undefined zou de standaardwaarde nemen).
  const vc = (h: Hypothese, o: Hypothese | null = ouder, ou: B.UitslagBestand | null = ouderUitslag(), regel: string | null = REGEL) => () => B.controleerVariant(h, o ?? undefined, ou ?? undefined, regel ?? undefined);
  t('variantcontrole: een geldige variant (rijtje met één factor, 1,2) gaat door', () => [!gooit(vc(goed), ''), (() => { try { vc(goed)(); return 'geen fout'; } catch (e) { return String(e); } })()]);
  const vast = (wordt: number, buren: [number, number]) => metWijziging(goed, { soort: 'vast getal', onderdeel: 'ema200', was: 200, wordt }, [...insOuder, { naam: 'ema200', soort: 'aantal', midden: wordt, buren }]);
  const weiger: [string, () => unknown, string][] = [
    ['de ouder staat in geen baanbestand', vc(goed, null), 'in geen baanbestand'],
    ['de ouder heeft geen uitslagbestand', vc(goed, ouder, null), 'geen uitslagbestand'],
    ['de ouder is niet verworpen (kandidaat)', vc(goed, ouder, ouderUitslag({ uitkomst: 'kandidaat' })), 'niet verworpen'],
    ['de ouder is niet verworpen (bewezen)', vc(goed, ouder, ouderUitslag({ uitkomst: 'bewezen' })), 'niet verworpen'],
    ['de ouder is H6 (een controle krijgt geen variant)', vc({ ...goed, id: 'H6v', baan: 'selectie', variant: { ...goed.variant!, variantVan: 'H6' } }), 'H6 is een controle'],
    ['de genoemde faaleis staat bij de ouder als ja', vc(metVariant(goed, { faaleis: 'c' })), 'als ja'],
    ['eis a als faaleis terwijl a-0,05 klopte en het hoofdgetal positief was (lezing 16)', vc(metVariant(goed, { faaleis: 'a' }), ouder, ouderUitslag({ hoofdgetal: 1e-4 }, { ja: false, getal: 1e-4, aK: false, a005: true })), 'lezing 16'],
    ['geen zin over het gemeten getal', vc(metVariant(goed, { faalzin: ' ' })), 'zin over'],
    ['een nieuwe instelling', vc({ ...goed, instellingen: [...goed.instellingen, { naam: 'extra', soort: 'aantal', midden: 5, buren: [4, 7] }] }), 'nieuwe instelling'],
    ['een instelling van de ouder ontbreekt', vc({ ...goed, instellingen: goed.instellingen.filter(i => i.naam !== 'tenminste') }), 'ontbreekt'],
    ['twee instellingen gewijzigd', vc({ ...goed, instellingen: goed.instellingen.map(i => (i.naam === 'tenminste' ? { ...i, midden: 1.5, buren: [1, 2] as [Waarde, Waarde] } : i)) }), 'wijkt af'],
    ['nieuw midden na afronding gelijk aan een gemeten buur (3,6% wordt 4%)', vc(metWijziging(goed, { soort: 'instelling', onderdeel: 'marge', was: 0.03, wordt: 0.036 }, vervang('marge', { naam: 'marge', soort: 'procent', midden: 0.036, buren: [0.03, 0.05] }))), 'al gemeten'],
    ['nieuw midden na afronding gelijk aan het gemeten midden (2,5% wordt 3%)', vc(metWijziging(goed, { soort: 'instelling', onderdeel: 'marge', was: 0.03, wordt: 0.025 }, vervang('marge', { naam: 'marge', soort: 'procent', midden: 0.025, buren: [0.02, 0.04] }))), 'al gemeten'],
    ['rijtje gelijk aan een gemeten buur (35 70 140, factor 0,7)', vc(metWijziging(goed, { soort: 'instelling', onderdeel: 'gemiddelden', was: [50, 100, 200], wordt: [35, 70, 140] }, vervang('gemiddelden', { naam: 'gemiddelden', soort: 'aantal', midden: [35, 70, 140], buren: [[25, 49, 98], [49, 98, 196]] }))), 'al gemeten'],
    ['rijtje dat niet met één factor verschuift (36 70 140)', vc(metWijziging(goed, { soort: 'instelling', onderdeel: 'gemiddelden', was: [50, 100, 200], wordt: [36, 70, 140] }, vervang('gemiddelden', { naam: 'gemiddelden', soort: 'aantal', midden: [36, 70, 140], buren: [[25, 49, 98], [50, 98, 196]] }))), 'één factor'],
    ['rijtje met een ander aantal elementen (60 120)', vc(metWijziging(goed, { soort: 'instelling', onderdeel: 'gemiddelden', was: [50, 100, 200], wordt: [60, 120] }, vervang('gemiddelden', { naam: 'gemiddelden', soort: 'aantal', midden: [60, 120], buren: [[42, 84], [84, 168]] }))), 'elementen'],
    ['rijtje dat niet afgerond is (60,5 121 242)', vc(metWijziging(goed, { soort: 'instelling', onderdeel: 'gemiddelden', was: [50, 100, 200], wordt: [60.5, 121, 242] }, vervang('gemiddelden', { naam: 'gemiddelden', soort: 'aantal', midden: [60.5, 121, 242], buren: [[42, 85, 169], [85, 169, 339]] }))), 'niet afgerond'],
    ['"was" is niet het midden van de ouder', vc(metVariant(goed, { wijziging: { soort: 'instelling', onderdeel: 'gemiddelden', was: [50, 100, 201], wordt: [60, 120, 240] } })), '"was"'],
    ['niet alle drie de voorwaarden afgetekend', vc(metVariant(goed, { aftekening: { voorwaarde1: true, voorwaarde2: false, voorwaarde3: true } })), 'afgetekend'],
    ['een variant van een variant', vc({ ...goed, id: 'H2vv', variant: { ...goed.variant!, variantVan: 'H2v' } }, { ...goed }, ouderUitslag()), 'zelf een variant'],
    ['het id is niet het id van de ouder met een v', vc({ ...goed, id: 'H3v' }), "met een 'v'"],
    ['de ouder hoort bij een andere baan', vc({ ...goed, baan: 'uitstap' }), 'baan'],
    ['een regelonderdeel met een gewijzigde instelling', vc({ ...goed, variant: { ...goed.variant!, wijziging: { soort: 'regelonderdeel', onderdeel: 'BTC-voorwaarde', was: 'EMA50', wordt: 'slot boven EMA50 en EMA100' } } }), 'wijkt af'],
    ['een regelonderdeel dat alleen een getal verandert (EMA200 wordt EMA150)', vc(metWijziging(goed, { soort: 'regelonderdeel', onderdeel: 'gemiddelde', was: 'EMA200', wordt: 'EMA150' })), 'alleen in een getal'],
    ['een gewijzigde voorwaarde met een getal dat niet in de regel stond (EMA30)', vc(metWijziging(goed, { soort: 'regelonderdeel', onderdeel: 'BTC-voorwaarde', was: 'slot boven de gemiddelden', wordt: 'slot boven EMA30 en de gemiddelden' })), 'niet in de regel'],
    ['een vast getal zonder buren', vc(metWijziging(goed, { soort: 'vast getal', onderdeel: 'ema200', was: 200, wordt: 150 })), 'enige nieuwe instelling'],
    ['een vast getal met verkeerde buren', vc(vast(150, [100, 200])), 'eis f rekent'],
    ['een vast getal waarvan "was" niet in de regel staat (250)', vc(metWijziging(goed, { soort: 'vast getal', onderdeel: 'ema250', was: 250, wordt: 150 }, [...insOuder, { naam: 'ema250', soort: 'aantal', midden: 150, buren: [105, 210] }])), 'staat niet als getal'],
  ];
  for (const [naam, f, deel] of weiger) t(`variantcontrole weigert: ${naam}`, () => [gooit(f, deel), (() => { try { f(); return 'geen fout'; } catch (e) { return e instanceof Error ? e.message : e; } })()]);
  // Eis a als faaleis mag als a-0,05 niet klopte (lezing 16), en ook als het hoofdgetal niet positief was.
  t('variantcontrole laat door: rijtje 45 90 180 (factor 0,9), regelonderdeel met getallen uit de regel, vast getal met buren, eis a als faaleis bij a-0,05 nee of hoofdgetal <= 0', () => {
    const a = gooit(vc(metWijziging(goed, { soort: 'instelling', onderdeel: 'gemiddelden', was: [50, 100, 200], wordt: [45, 90, 180] }, vervang('gemiddelden', { naam: 'gemiddelden', soort: 'aantal', midden: [45, 90, 180], buren: [[32, 63, 126], [63, 126, 252]] }))), '');
    const b = gooit(vc(metWijziging(goed, { soort: 'regelonderdeel', onderdeel: 'BTC-voorwaarde', was: 'ten minste 2 van de 3', wordt: 'slot boven EMA100 en EMA200' })), '');
    const c = gooit(vc(vast(150, [105, 210])), '');
    const d = gooit(vc(metVariant(goed, { faaleis: 'a' }), ouder, ouderUitslag({ hoofdgetal: 1e-4 }, { ja: false, getal: 1e-4, aK: false, a005: false })), '');
    const e = gooit(vc(metVariant(goed, { faaleis: 'a' }), ouder, ouderUitslag({ hoofdgetal: -1e-4 }, { ja: false, getal: -1e-4, aK: false, a005: false })), '');
    return [!a && !b && !c && !d && !e, { a, b, c, d, e }];
  });
  t('variantcontrole: getallen in een tekst en "alleen getallen anders"', () => {
    const g = B.getallenIn('slot > gemiddelde x 1,03, EMA200, 3%, 40%/5 = 8 %');
    return [g.join() === '1.03,200,0.03,0.4,5,0.08' && B.alleenGetallenAnders('EMA200', 'EMA150') && !B.alleenGetallenAnders('EMA200', 'SMA200') && B.eenFactor([50, 100, 200], [60, 120, 240], 'aantal').ok && !B.eenFactor([50, 100, 200], [36, 70, 140], 'aantal').ok, g];
  });
  // De regel-alinea uit een gemaakte contracttekst.
  t('regelAlinea: de alinea "*Regel*:" onder "### Hn." tot de lege regel; een onbekend id geeft niets', () => {
    const tekst = '## 7. Hypotheses\n\n### H1. Iets\n\n*Mechanisme*: m.\n\n*Regel*: regel een met 60%\nen een tweede regel.\n\n*Verwachting*: v.\n\n### H2. Ander\n\n*Regel*: regel twee.\n';
    const a = regelAlinea(tekst, 'H1'), b = regelAlinea(tekst, 'H2'), c = regelAlinea(tekst, 'H3');
    return [a === '*Regel*: regel een met 60%\nen een tweede regel.' && b === '*Regel*: regel twee.' && c === undefined, { a, b, c }];
  });

  // De koppeling in beoordeelUitdager: de bull-dagen komen uit bullDagen(markt, datums) en eis i uit de
  // HOLDOUT met delisting op -90%. Vijf dagen, kampioen vlak. De Markt zegt btcBoven200 waar op dag 0 en
  // 1, dus bull = [waar, waar, onwaar, onwaar]. De uitdager op de hoofdset: 1, 2, 4, 4, 2: bull-som
  // ln 2 + ln 2 = ln 4, bear-som 0 + ln 0,5 = -ln 2. Holdout zonder delisting: 1, 1, 1, 1, 2 (eis h:
  // ln 2 / 4); holdout met delisting: 1, 0,5, 0,5, 0,5, 0,5 (eis i: -ln 2 / 4); de hoofdset met
  // delisting (de oude lezing) zou 1, 2, 2, 2, 2 geven (ln 2 / 4, ander teken).
  t('beoordeelUitdager: bull-dagen uit bullDagen(markt, datums), eis h op de holdout en eis i op de holdout met delisting', () => {
    const datums = ds(5);
    const markt: Markt = { ...vasteMarkt(), btcBoven200: d => d <= datums[1] };
    const cs = [synth('A', vlak(5), { atr: 1 })];
    const nep: Sets = { set57: cs, set148: cs, holdout: cs, btc: cs[0], datums, markt, kernCoins: cs };
    const r = (vermogen: number[]): SimUitkomst => ({ datums, vermogen, belegd: vermogen.map(() => 0), posities: [], trades: 100 });
    const u: Uitdager = { naam: 'toets', instellingen: [], metKern: false,
      draai: o => r(o.set === 'hoofd' ? (o.delisting ? [1, 2, 2, 2, 2] : [1, 2, 4, 4, 2]) : (o.delisting ? [1, 0.5, 0.5, 0.5, 0.5] : [1, 1, 1, 1, 2])) };
    const k = een(5);
    const { beoordeling: b } = beoordeelUitdager(u, { hoofd: k, holdout: k, delisting: k, btcHouden: k }, nep, 41, undefined, () => undefined);
    const ok = bullDagen(markt, datums).join() === 'true,true,false,false' && bijna(b.eisen.b.bullUitdager as number, Math.log(4)) && bijna(b.eisen.b.bearUitdager as number, -LN2) &&
      bijna(b.eisen.h.getal, LN2 / 4) && bijna(b.eisen.i.getal, -LN2 / 4) && !b.eisen.i.ja;
    return [ok, b.eisen];
  });

  // --- het logboek ---
  const H40 = 'a'.repeat(40), S64 = 'b'.repeat(64), C40 = 'c'.repeat(40);
  const vr = (id: string, K: number, baan = 'selectie', soort = 'VOOR-RUN') => `${soort} id=${id} K=${K} baan=${baan} baanhash=${H40}`;
  const acht = [1, 2, 3, 4, 5, 6, 7, 8].map(n => vr(`H${n}`, 40 + n, n === 2 || n === 8 ? 'poort' : n === 3 ? 'uitstap' : 'selectie'));
  const boek = (...r: string[]) => ['# Logboek', '', '```', `BEVROREN sha256=${S64} commit=${C40} tak=looptak`, '```', '', '```', ...r, '```'].join('\n');
  const lbFouten = (tekst: string, echt = true) => controleerLogboek(leesLogboek(tekst), echt);
  t('logboek: een goed logboek (H1 tot en met H8, ZONDER-UITSLAG, GEEN-VARIANT, varianten H2v en H5v met K 49 en 50, VARIANTRONDE-DICHT, een codefix) geeft geen fouten en de juiste K, baanhash en tak', () => {
    const tekst = boek(...acht, `CODEFIX id=H3 K=43 baan=uitstap baanhash=${'d'.repeat(40)}`, 'ZONDER-UITSLAG id=H4', 'GEEN-VARIANT id=H1', vr('H2v', 49, 'poort'), vr('H5v', 50), 'VARIANTRONDE-DICHT');
    const lb = leesLogboek(tekst), f = controleerLogboek(lb, true), r = logboekVoorRun(lb, 'H3', 'uitstap'), v = logboekVoorRun(lb, 'H5v', 'selectie');
    return [f.length === 0 && typeof r !== 'string' && r.K === 43 && r.baanhash === 'd'.repeat(40) && r.soort === 'CODEFIX' && typeof v !== 'string' && v.K === 50 && lb.bevroren[0].sha256 === S64 && lb.bevroren[0].tak === 'looptak'
      && lb.zonder.length === 1 && lb.geenVariant.length === 1 && lb.dicht.length === 1, { f, r, v }];
  });
  const lbWeiger: [string, string, string][] = [
    ['twee ids met dezelfde K', boek(...acht, vr('H2v', 49, 'poort'), vr('H3v', 49, 'uitstap')), 'al aan H2v gegeven'],
    ['een gat in de K\'s van de varianten (49, 51)', boek(...acht, vr('H2v', 49, 'poort'), vr('H5v', 51)), 'zonder gat'],
    ['een verkeerde volgorde van de varianten (H5v vóór H2v)', boek(...acht, vr('H5v', 49), vr('H2v', 50, 'poort')), 'H1v tot en met H8v'],
    ['een verkeerde volgorde van H1 tot en met H8', boek(acht[0], acht[2], acht[1], ...acht.slice(3)), 'de volgorde is H1 tot en met H8'],
    ['H3 met K = 44', boek(...acht.slice(0, 2), vr('H3', 44, 'uitstap')), 'verwacht 43'],
    ['een variant met K 48', boek(...acht.slice(0, 7), vr('H2v', 48, 'poort')), 'verwacht 49'],
    ['een variant vóór alle acht', boek(...acht.slice(0, 7), vr('H2v', 49, 'poort')), 'eerst alle acht'],
    ['een id twee keer VOOR-RUN', boek(acht[0], acht[0]), 'al een regel VOOR-RUN'],
    ['een CODEFIX zonder VOOR-RUN', boek(`CODEFIX id=H1 K=41 baan=selectie baanhash=${H40}`), 'zonder eerdere regel'],
    ['een CODEFIX met een andere K', boek(acht[0], `CODEFIX id=H1 K=42 baan=selectie baanhash=${H40}`), 'CODEFIX voor H1 met K = 42'],
    ['een regel in een verkeerde vorm', boek('VOOR-RUN id=H1 K=41 baan=selectie'), 'niet in de vorm'],
    ['geen regel BEVROREN', [acht[0]].join('\n'), 'regels BEVROREN'],
    ['een regel BEVROREN zonder tak', ['BEVROREN sha256=' + S64 + ' commit=' + C40, acht[0]].join('\n'), 'tak=<naam>'],
    ['een id buiten H1 tot en met H8', boek(vr('H9', 49)), 'geen H1 tot en met H8'],
    ['ZONDER-UITSLAG zonder VOOR-RUN', boek(acht[0], 'ZONDER-UITSLAG id=H2'), 'ZONDER-UITSLAG voor H2 zonder'],
    ['ZONDER-UITSLAG twee keer', boek(...acht, 'ZONDER-UITSLAG id=H2', 'ZONDER-UITSLAG id=H2'), 'al een regel ZONDER-UITSLAG'],
    ['GEEN-VARIANT voor H6', boek(...acht, 'GEEN-VARIANT id=H6'), 'niet voor H6'],
    ['GEEN-VARIANT én een variant voor H2', boek(...acht, vr('H2v', 49, 'poort'), 'GEEN-VARIANT id=H2'), 'zowel een variant'],
    ['GEEN-VARIANT vóór alle acht', boek(...acht.slice(0, 7), 'GEEN-VARIANT id=H1'), 'GEEN-VARIANT staat vóór'],
    ['een variant na VARIANTRONDE-DICHT', boek(...acht, 'VARIANTRONDE-DICHT', vr('H2v', 49, 'poort')), 'na VARIANTRONDE-DICHT'],
    ['GEEN-VARIANT na VARIANTRONDE-DICHT', boek(...acht, 'VARIANTRONDE-DICHT', 'GEEN-VARIANT id=H1'), 'na VARIANTRONDE-DICHT'],
    ['VARIANTRONDE-DICHT twee keer', boek(...acht, 'VARIANTRONDE-DICHT', 'VARIANTRONDE-DICHT'), 'hoogstens 1'],
    ['VARIANTRONDE-DICHT met tekst erachter', boek(...acht, 'VARIANTRONDE-DICHT nu'), 'niet in de vorm "VARIANTRONDE-DICHT"'],
  ];
  for (const [naam, tekst, deel] of lbWeiger) t(`logboek weigert: ${naam}`, () => { const f = lbFouten(tekst); return [f.some(x => x.includes(deel)), f]; });
  t('logboek voor een run: geen regel of een andere baan weigert; een proef kijkt alleen naar Pn met K = 40 + n', () => {
    const lb = leesLogboek(boek(...acht.slice(0, 3)));
    const a = logboekVoorRun(lb, 'H5', 'selectie'), b = logboekVoorRun(lb, 'H2', 'selectie'), c = logboekVoorRun(lb, 'H2', 'poort');
    const p = boek(acht[0], vr('P2', 42), vr('P3', 44));
    const pf = lbFouten(p, false), hf = lbFouten(boek(...acht, vr('P2', 41)), true);
    return [typeof a === 'string' && a.includes('geen regel VOOR-RUN') && typeof b === 'string' && b.includes('baan poort') && typeof c !== 'string' &&
      pf.length === 1 && pf[0].includes('P3 heeft K = 44') && hf.length === 0, { a, b, c, pf, hf }];
  });
  // De rondes van paragraaf 9 op gemaakte logboeken en gemaakte uitkomsten (zonder git).
  const stand = (u: Record<string, string>, opEigen: (id: string) => boolean = () => true): RondeStand => ({ uitkomst: id => u[id], opEigen });
  const verw = (...kand: string[]) => Object.fromEntries(acht.map((_, k) => `H${k + 1}`).map(h => [h, h === 'H6' ? 'gemeten' : kand.includes(h) ? 'kandidaat' : 'verworpen']));
  const rondeGoed = boek(...acht, 'GEEN-VARIANT id=H1', vr('H2v', 49, 'poort'), 'GEEN-VARIANT id=H3', 'GEEN-VARIANT id=H4', 'GEEN-VARIANT id=H5', 'GEEN-VARIANT id=H7', 'VARIANTRONDE-DICHT');
  t('rondes: H1 tot en met H8 draaien pas als alle acht regels VOOR-RUN aan de top staan; een variant met een volledige variantronde gaat door', () => {
    const a = rondeFouten(leesLogboek(boek(...acht.slice(0, 5))), 'H2', stand({})), b = rondeFouten(leesLogboek(boek(...acht)), 'H2', stand({}));
    const c = rondeFouten(leesLogboek(rondeGoed), 'H2v', stand(verw('H8')));
    const d = rondeFouten(leesLogboek(rondeGoed.replace('GEEN-VARIANT id=H5', 'ZONDER-UITSLAG id=H5\nGEEN-VARIANT id=H5')), 'H2v', stand({ ...verw('H8'), H5: undefined as unknown as string }));
    return [a.length === 1 && a[0].includes('H6, H7, H8') && b.length === 0 && c.length === 0 && d.length === 0, { a, b, c, d }];
  });
  const rondeWeiger: [string, string, string, RondeStand, string][] = [
    ['een id met ZONDER-UITSLAG draait niet meer', boek(...acht, 'ZONDER-UITSLAG id=H2'), 'H2', stand({}), 'telt al'],
    ['een variant terwijl H4 nog geen uitslag heeft', rondeGoed, 'H2v', stand({ ...verw('H8'), H4: undefined as unknown as string }), 'nog geen definitieve uitslag'],
    ['een variant bij twee mogelijke finalisten (H7 en H8)', rondeGoed, 'H2v', stand(verw('H7', 'H8')), 'mogelijke finalisten (H7, H8)'],
    ['een verworpen hypothese zonder variant en zonder GEEN-VARIANT (H3)', rondeGoed.replace('GEEN-VARIANT id=H3\n', ''), 'H2v', stand(verw('H8')), 'H3 is verworpen en heeft geen regel'],
    ['GEEN-VARIANT voor een kandidaat (H8)', rondeGoed.replace('VARIANTRONDE-DICHT', 'GEEN-VARIANT id=H8\nVARIANTRONDE-DICHT'), 'H2v', stand(verw('H8')), 'H8 heeft uitkomst kandidaat'],
    ['een variant zonder VARIANTRONDE-DICHT', rondeGoed.replace('VARIANTRONDE-DICHT', ''), 'H2v', stand(verw('H8')), 'VARIANTRONDE-DICHT'],
    ['een variant die vastgelegd werd voordat alle acht een uitslag hadden', rondeGoed, 'H2v', stand(verw('H8'), id => id !== 'H7'), 'had H7 nog geen'],
    ['een variant voor een id met ZONDER-UITSLAG (H3v na ZONDER-UITSLAG id=H3)', rondeGoed.replace('GEEN-VARIANT id=H1', 'ZONDER-UITSLAG id=H3\nGEEN-VARIANT id=H1').replace('GEEN-VARIANT id=H3', vr('H3v', 50, 'uitstap')), 'H2v', stand({ ...verw('H8'), H3: undefined as unknown as string }, id => id !== 'H3'), 'H3 heeft een regel ZONDER-UITSLAG en geen uitslagbestand'],
    ['een verworpen hypothese met uitslagbestand zonder variant en zonder GEEN-VARIANT (H7)', rondeGoed.replace('GEEN-VARIANT id=H7\n', ''), 'H2v', stand(verw('H8')), 'H7 is verworpen en heeft geen regel'],
  ];
  for (const [naam, tekst, id, s, deel] of rondeWeiger) t(`rondes weigeren: ${naam}`, () => { const f = rondeFouten(leesLogboek(tekst), id, s); return [f.some(x => x.includes(deel)), f]; });
  // Een id met ZONDER-UITSLAG en zonder uitslagbestand krijgt geen variant; GEEN-VARIANT is dan niet nodig
  // (en voor H6 niet toegestaan), zodat de variantronde van de andere hypotheses niet vastloopt.
  const zonderVoor = (id: string, tekst = rondeGoed) => tekst.replace('GEEN-VARIANT id=H1', `ZONDER-UITSLAG id=${id}\nGEEN-VARIANT id=H1`);
  const zonderToets: [string, string, string][] = [
    ['ZONDER-UITSLAG id=H6, de andere zeven met een uitslagbestand: de variantrun van H2v gaat door', zonderVoor('H6'), 'H6'],
    ['ZONDER-UITSLAG id=H3 zonder GEEN-VARIANT id=H3: geen fout voor de variant H2v', zonderVoor('H3', rondeGoed.replace('GEEN-VARIANT id=H3\n', '')), 'H3'],
    ['ZONDER-UITSLAG id=H3 met GEEN-VARIANT id=H3: geen fout', zonderVoor('H3'), 'H3'],
  ];
  for (const [naam, tekst, z] of zonderToets) t(`rondes: ${naam}`, () => {
    const lb = leesLogboek(tekst), l = controleerLogboek(lb, true);
    const f = rondeFouten(lb, 'H2v', stand({ ...verw('H8'), [z]: undefined as unknown as string }, id => id !== z));
    return [lb.zonder.length === 1 && l.length === 0 && f.length === 0, { l, f }];
  });
  t('rondes: H5 en H6 tellen niet als mogelijke finalist (H5 kandidaat en H8 kandidaat geeft één finalist)', () => {
    const tekst = rondeGoed.replace('GEEN-VARIANT id=H5\n', '');
    const f = rondeFouten(leesLogboek(tekst), 'H2v', stand(verw('H5', 'H8')));
    return [f.length === 0, f];
  });
  t('pogingen: per id hoogstens drie uitvoerbestanden; de vierde poging weigert met paragraaf 9', () => {
    const a = volgendePoging([], 'H2'), b = volgendePoging(['H2.poging-1.uitvoer.txt', 'H3.poging-1.uitvoer.txt'], 'H2'),
      c = volgendePoging(['H2.poging-1.uitvoer.txt', 'H2.poging-2.uitvoer.txt', 'H2.poging-3.uitvoer.txt'], 'H2'), d = volgendePoging(['H2.poging-2.uitvoer.txt'], 'H2');
    return [a === 1 && b === 2 && typeof c === 'string' && c.includes('paragraaf 9') && typeof d === 'string', { a, b, c, d }];
  });

  // --- de afscherming van baanbestanden ---
  t('baanbestanden: de drie echte baanbestanden gaan door de afscherming', () => {
    const fouten = BANEN.flatMap(b => controleerBaanBron(readFileSync(join(HIER, `baan-${b}.ts`), 'utf8')).map(f => `${b}: ${f}`));
    return [fouten.length === 0, fouten];
  });
  const geldig1 = `import type { Hypothese, Haken, Blik } from './loop';
import { coinVan } from './loop';
export type { Hypothese } from './loop';
const MARGE = 1.03;
function poortVan(m: number): Haken['poort'] {
  return () => { let aan = false; return (bl: Blik) => { const c = bl.btcCandles(1); aan = c[0].close > m; return aan && bl.breedteStijgt(); }; };
}
export const HYPOTHESES: readonly Hypothese[] = [
  { id: 'H2', baan: 'poort', zin: 'toets', K: 42, instellingen: [{ naam: 'marge', soort: 'procent', midden: 0.03, buren: [0.02, 0.04] }],
    regel: w => ({ poort: poortVan(MARGE + (w.marge as number)), dag: () => bl => ({ kandidaten: bl.standaard().filter(b => coinVan(b.sym) !== 'X') }) }) },
];`;
  const geldig2 = `import type { Hypothese, BarBlik } from './loop';
const rangVan = (b: BarBlik) => b.natr;
export const HYPOTHESES: readonly Hypothese[] = [
  { id: 'H7', baan: 'selectie', zin: 'toets', K: 47, instellingen: [], regel: () => ({ bedrag: (bl, k, lijst) => { const s = lijst.slice(0, 5).reduce((x, b) => x + 1 / rangVan(b), 0); return bl.vermogen()[bl.dag - 1] * Math.min(0.35, (1 / k.natr) / s); } }) },
];`;
  const geldig3 = `import type { Hypothese } from './loop';
import { OMZET_MIN_CANDLES } from './loop';
interface Teller { n: number }
export const HYPOTHESES: readonly Hypothese[] = [
  { id: 'H5', baan: 'selectie', zin: 'toets', K: 45, instellingen: [], regel: () => {
    const t: Teller = { n: 0 };
    return { dag: () => bl => { t.n++; const l = bl.standaard().filter(b => (bl.omzetMediaan(b.sym, 90) ?? -1) > 0 && bl.aantalCandles(b.sym) >= OMZET_MIN_CANDLES); return { kandidaten: l.slice(0, 40) }; } };
  } },
];`;
  const bronnen: [string, string, boolean][] = [
    ['geldig: een poort met een eigen toestand per run en coinVan', geldig1, true],
    ['geldig: een bedraghaak met een pure hulpfunctie', geldig2, true],
    ['geldig: een daghaak met omzetMediaan en OMZET_MIN_CANDLES, toestand binnen de regel', geldig3, true],
    ['een import die niet aan het begin van een regel staat', "export const A = 1; import { readFileSync } from 'node:fs';", false],
    ['een tekst met // ervoor verbergt een import', "const u = '//'; import { laadHarnas } from './loop';", false],
    ['globalThis', 'export const g = () => globalThis;', false],
    ['(0, eval)', "export const f = () => (0, eval)('1');", false],
    ['[].constructor.constructor', "export const f = () => [].constructor.constructor('return 1')();", false],
    ['een dynamische import', "export const f = async () => await import('node:fs');", false],
    ['process via een alias (namespace-import van node:process)', "import * as p from 'node:process';\nexport const f = () => p.env;", false],
    ['process via een alias (const p = process)', 'export const f = () => { const p = process; return p; };', false],
    ['toestand op moduleniveau: let', 'let teller = 0;\nexport const f = () => teller++;', false],
    ['toestand op moduleniveau: een const-rijtje dat een regel vult', 'const gezien: number[] = [];\nexport const f = (x: number) => { gezien.push(x); return gezien.length; };', false],
    ['toestand op moduleniveau: een functie met een eigen veld', 'function f() { return 1; }\nexport const g = () => { (f as unknown as { n: number }).n = 1; };', false],
    ['toestand via een globaal object (Math.x = 1)', 'export const f = () => { (Math as unknown as { x: number }).x = 1; };', false],
    ['toestand via een IIFE-closure op het hoogste niveau', 'const f = (() => { let n = 0; return () => n++; })();\nexport const HYPOTHESES = [{ regel: f }];', false],
    ['Date.now', 'export const f = () => Date.now();', false],
    ['Math.random', 'export const f = () => Math.random();', false],
    ["Math['random']", "export const f = () => Math['random']();", false],
    ["een berekende naam uit tekst (x['con' + 'structor'])", "export const f = (x: Record<string, unknown>) => x['con' + 'structor'];", false],
    ['require', "export const f = () => require('fs');", false],
    ['console.log', "export const f = () => console.log('x');", false],
    ['Reflect', 'export const f = (o: object) => Reflect.ownKeys(o);', false],
    ['Proxy', 'export const f = (o: object) => new Proxy(o, {});', false],
    ['setTimeout', 'export const f = () => setTimeout(() => 1, 0);', false],
    ['fetch', "export const f = () => fetch('http://x');", false],
    ['import.meta', 'export const f = () => import.meta.url;', false],
    ['Error.prepareStackTrace', 'export const f = () => { const e = Error; return e.prepareStackTrace; };', false],
    ['laadHarnas uit ./loop', "import { laadHarnas } from './loop';", false],
    ['een ander baanbestand', "import type { Hypothese } from './baan-poort';", false],
    ['import zonder namen', "import './loop';", false],
    ['export * uit ./loop', "export * from './loop';", false],
    ['een expressie op het hoogste niveau', 'Object.freeze({});', false],
    ['een class op het hoogste niveau', 'export class K { static n = 0; }', false],
  ];
  for (const [naam, bron, mag] of bronnen) t(`baanbestanden: ${naam} ${mag ? 'mag' : 'wordt geweigerd'}`, () => { const f = controleerBaanBron(bron); return [mag ? f.length === 0 : f.length > 0, f]; });

  // --- de stille stand ---
  // Een proefregel op gemaakte candles die probeert te lekken: via console.log (een getal uit de
  // tussenstand), via console.error met cijfers als letters (0 -> a, 1 -> b, ...) en via process.stdout,
  // en daarna via de tekst van een fout. Naar buiten mag alleen: de stapnamen, één vaste regel, en na
  // afloop de stap en de klasse van de fout.
  t('stille stand: console.log, cijfers als letters, process.stdout en de tekst van een fout lekken niet; alleen stapnamen, één vaste regel, stap en klasse', () => {
    const cs = [synth('A', vlak(6), { atr: 1 }), synth('B', vlak(6, 50), { atr: 2 })];
    const nep: Sets = { set57: cs, set148: cs, holdout: cs, btc: cs[0], datums: ds(6), markt: OPEN, kernCoins: cs };
    const geheim = (bl: Blik) => String(bl.vermogen()[bl.dag - 1] * 1234.5678);
    const letters = (s: string) => s.replace(/[0-9]/g, c => 'abcdefghij'[Number(c)]);
    const lek = (gooi: boolean): Hypothese => ({ id: 'H4', baan: 'selectie', zin: 'lek', instellingen: [], K: 44, regel: () => ({
      dag: () => bl => {
        const g = geheim(bl);
        console.log(`tussenstand ${g}`); console.error(`als letters ${letters(g)}`); process.stdout.write(`direct ${g}\n`);
        if (gooi && bl.dag === 3) throw new RangeError(`lek via de foutmelding ${g} ${letters(g)}`);
        return {};
      } }) });
    const voor = process.stdout.write;
    const buiten: string[] = [];
    const ok1 = rekenStil(stap => { stap('stap een'); return uitdagerVan(lek(false), nep).draai({ set: 'hoofd' }).trades; }, s => buiten.push(s));
    const buiten2: string[] = [];
    const ok2 = rekenStil(stap => { stap('stap twee'); return uitdagerVan(lek(true), nep).draai({ set: 'hoofd' }).trades; }, s => buiten2.push(s));
    const alles = [...buiten, ...buiten2].join('');
    const geenLek = !/tussenstand|letters|direct|lek via|[0-9]/.test(alles);
    const ok = ok1.ok && ok1.vreemd > 3 && buiten.join('') === `  stap een\n${ONDERDRUKT}\n` && !ok2.ok && ok2.stap === 'stap twee' && ok2.klasse === 'RangeError' && ok2.eigen === false &&
      buiten2.join('') === `  stap twee\n${ONDERDRUKT}\n` && geenLek && process.stdout.write === voor;
    return [ok, { buiten, buiten2, ok1: { ...ok1, waarde: undefined }, ok2 }];
  });
  t('stille stand: klasse van een fout (ingebouwd bij naam, anders "een andere klasse", geen Error-object) en de plek van de throw (baanbestand of harnas)', () => {
    class EigenFout extends Error {}
    const e = new TypeError('x');
    Object.defineProperty(e, 'stack', { value: 'TypeError: x\n    at regel (/r/app/scripts/loop/baan-poort.ts:10:5)\n    at simuleer (/r/app/scripts/loop/loop.ts:700:3)' });
    const f = new Error('y');
    Object.defineProperty(f, 'stack', { value: 'Error: y\n    at simuleer (/r/app/scripts/loop/loop.ts:700:3)\n    at regel (/r/app/scripts/loop/baan-poort.ts:10:5)' });
    const r = [klasseVan(new RangeError('z')) === 'RangeError', klasseVan(new EigenFout('z')) === 'een andere klasse', klasseVan('tekst') === 'geen Error-object', klasseVan(new DataFout('z')) === 'DataFout',
      eigenFout(e), !eigenFout(f), eigenFout(42), eigenFout({ message: 'nep' })];
    return [r.every(Boolean), r];
  });

  // --- de contractcontrole van bevries (op gemaakte teksten, niet op het contract in de worktree) ---
  t('contractOpen: een tekst met een open plek weigert, een ingevulde tekst gaat door, "open posities" en "open" gaan niet vals af', () => {
    const maak = (p10a: string, p14: string) => `# Plan\n\n## 10. Kluis\n\ntekst\n\n### 10a. Details\n\n${p10a}\n\n## 11. Eindoordeel\n\nOPEN mag hier\n\n## 13. Lezingen\n\n## 14. Besluiten van Thom\n\n${p14}\n\n---\n\nslot (OPEN hier telt niet)\n`;
    const a = contractOpen(maak('Kluis: OPEN, nog te beslissen.', '1. **De kluis. (OPEN: kies)**'));
    const b = contractOpen(maak('Nog niet ingevuld.', '1. **BESLOTEN**'));
    const c = contractOpen(maak('Ingevuld; open posities sluiten op de einddatum; de poort is open.', '1. **De kluis. BESLOTEN door Thom.** Een open positie telt.'));
    const d = contractOpen('# Plan zonder paragrafen\n');
    return [a.length === 2 && b.length === 1 && c.length === 0 && d.length === 2, { a, b, c, d }];
  });
  return uit;
}

// De toetsen van fix 3, zonder marktdata: paragraaf 7, de variantcontrole met nieuwe getallen en
// percentages, de afscherming, de diep bevroren hypothese, het git-scenario van ronde 1 en de
// variantronde in een tijdelijke repo, het bevriezen van ingebouwde objecten en de codegeneratie in
// een kindproces, en de weigeringen van bevriesTelling op gemaakte data.
function harnasToetsen(): Controle[] {
  const uit: Controle[] = [];
  const t = (naam: string, f: () => [boolean, unknown?]) => {
    try { const [ok, extra] = f(); uit.push({ naam, ok, extra: ok ? undefined : JSON.stringify(extra) }); }
    catch (e) { uit.push({ naam, ok: false, extra: `onverwachte fout: ${e instanceof Error ? e.message : String(e)}` }); }
  };
  const gooit = (f: () => unknown, deel: string) => { try { f(); return false; } catch (e) { return e instanceof Error && e.message.includes(deel); } };
  const melding = (f: () => unknown) => { try { f(); return 'geen fout'; } catch (e) { return e instanceof Error ? e.message : String(e); } };

  // --- paragraaf 7: de instellingen van H1 tot en met H8 ---
  const hyp = (id: string, ins: readonly Instelling[], baan: Baan = 'selectie'): Hypothese => ({ id, baan, zin: 'toets', instellingen: ins, regel: () => ({}), K: 40 + Number(id[1]) });
  t('paragraaf 7: H1 tot en met H8 met precies de instellingen van de tabel gaan door (ook buren en procent in (0, 1])', () => {
    const f = ACHT.flatMap(id => [...B.paragraaf7Fouten(hyp(id, B.PARAGRAAF7[id])), ...B.burenFouten(hyp(id, B.PARAGRAAF7[id]))]);
    return [f.length === 0 && Object.keys(B.PARAGRAAF7).join() === ACHT.join(), f];
  });
  const p7Weiger: [string, Hypothese, string][] = [
    ['H8 met de rem als factor 0,25 (buren 0,2 en 0,4)', hyp('H8', [{ naam: 'rem', soort: 'factor', midden: 0.25, buren: [0.2, 0.4] }], 'poort'), 'paragraaf 7 zegt procent'],
    ['H7 met bovengrens 30%', hyp('H7', [{ naam: 'bovengrens', soort: 'procent', midden: 0.3, buren: [0.21, 0.42] }]), 'paragraaf 7 zegt'],
    ['H5 zonder de instelling dagen', hyp('H5', [B.PARAGRAAF7.H5[0]]), 'ontbreekt'],
    ['H1 met een extra instelling', hyp('H1', [...B.PARAGRAAF7.H1, { naam: 'ema', soort: 'aantal', midden: 200, buren: [140, 280] }]), 'staat niet in paragraaf 7'],
    ['H4 met een andere naam (bandbreedte)', hyp('H4', [{ ...B.PARAGRAAF7.H4[0], naam: 'bandbreedte' }]), 'ontbreekt'],
  ];
  for (const [naam, h, deel] of p7Weiger) t(`paragraaf 7 weigert: ${naam}`, () => { const f = B.paragraaf7Fouten(h); return [f.some(x => x.includes(deel)), f]; });
  t('percentages: alleen een fractie in (0, 1]; 25 als procent en een buur boven 1 weigeren', () => {
    const a = B.burenFouten(hyp('H8', [{ naam: 'rem', soort: 'procent', midden: 25, buren: [18, 35] }], 'poort'));
    const b = B.burenFouten(hyp('H1v', [{ naam: 'BTC-deel', soort: 'procent', midden: 0.8, buren: [0.56, 1.12] }]));
    const c = B.burenFouten(hyp('H8', [{ naam: 'rem', soort: 'procent', midden: 0, buren: [0, 0] }], 'poort'));
    return [a.some(x => x.includes('(0, 1]')) && b.some(x => x.includes('1.12')) && c.some(x => x.includes('(0, 1]')), { a, b, c }];
  });

  // --- de variantcontrole: een nieuw getal in een gewijzigde voorwaarde, en een vast percentage ---
  const insOuder: Instelling[] = [{ naam: 'marge', soort: 'procent', midden: 0.03, buren: [0.02, 0.04] }, { naam: 'gemiddelden', soort: 'aantal', midden: [50, 100, 200], buren: [[35, 70, 140], [70, 140, 280]] },
    { naam: 'tenMinste', soort: 'aantal', midden: 2, buren: [1, 3] }];
  const REGEL = '*Regel*: het poortslot is "aan" als BTC bij ten minste 2 van de 3 gemiddelden (EMA50, EMA100, EMA200) meer dan 3% erboven staat (slot > gemiddelde x 1,03), en "uit" bij 0,97.';
  const ouder: Hypothese = { id: 'H2', baan: 'poort', zin: 'ouder', instellingen: insOuder, regel: () => ({}), K: 42 };
  const eisJa = { ja: true, getal: 0 };
  const ouderUitslag: B.UitslagBestand = { id: 'H2', baan: 'poort', zin: 'ouder', K: 42, instellingen: insOuder,
    beoordeling: { hoofdgetal: -1e-4, hoofdgetal2020: -1e-4, K: 42, uitkomst: 'verworpen', eisen: { a: eisJa, b: { ja: false, getal: -1 }, c: eisJa, d: eisJa, e: eisJa, f: eisJa, g: eisJa, h: eisJa, i: eisJa } } };
  const variant = (wordt: string, extra: Instelling[]): Hypothese => ({ id: 'H2v', baan: 'poort', zin: 'variant', regel: () => ({}), K: 49, instellingen: [...insOuder, ...extra],
    variant: { variantVan: 'H2', wijziging: { soort: 'regelonderdeel', onderdeel: 'BTC-voorwaarde', was: 'slot boven de gemiddelden', wordt }, faaleis: 'b', faalzin: 'de bear-som moet omhoog', aftekening: { voorwaarde1: true, voorwaarde2: true, voorwaarde3: true } } });
  const vc = (h: Hypothese, o = ouder, ou = ouderUitslag, regel = REGEL) => () => B.controleerVariant(h, o, ou, regel);
  t('variantcontrole: een gewijzigde voorwaarde met een nieuw getal en een instelling met dat midden (EMA30, buren 21 en 42) gaat door; ook een nieuw percentage (5%) als fractie', () => {
    const a = melding(vc(variant('slot boven EMA30 en de gemiddelden', [{ naam: 'ema30', soort: 'aantal', midden: 30, buren: [21, 42] }])));
    const b = melding(vc(variant('slot meer dan 5% boven de gemiddelden', [{ naam: 'marge5', soort: 'procent', midden: 0.05, buren: [0.04, 0.07] }])));
    return [a === 'geen fout' && b === 'geen fout', { a, b }];
  });
  const nieuwWeiger: [string, Hypothese, string][] = [
    ['een nieuw getal zonder instelling', variant('slot boven EMA30 en de gemiddelden', []), 'zonder nieuwe instelling'],
    ['een nieuw getal met verkeerde buren (20 en 40)', variant('slot boven EMA30 en de gemiddelden', [{ naam: 'ema30', soort: 'aantal', midden: 30, buren: [20, 40] }]), 'eis f rekent'],
    ['een nieuwe instelling zonder nieuw getal', variant('slot boven EMA100 en EMA200', [{ naam: 'extra', soort: 'aantal', midden: 30, buren: [21, 42] }]), 'zonder nieuw getal'],
    ['een nieuw percentage als 5 in plaats van 0,05', variant('slot meer dan 5% boven de gemiddelden', [{ naam: 'marge5', soort: 'procent', midden: 5, buren: [4, 7] }]), 'zonder nieuwe instelling'],
  ];
  for (const [naam, h, deel] of nieuwWeiger) t(`variantcontrole weigert: ${naam}`, () => [gooit(vc(h), deel), melding(vc(h))]);
  t('variantcontrole: een vast percentage in de regel (8% in "40%/5 = 8%") wordt als 0,08 gelezen en niet vals afgewezen', () => {
    const r1 = '*Regel*: het mandje draait op de resterende 40%: elke plek is 40%/5 = 8% van het vermogen bij instap.';
    const ins1: Instelling[] = [{ naam: 'BTC-deel', soort: 'procent', midden: 0.6, buren: [0.42, 0.84] }];
    const o1: Hypothese = { id: 'H1', baan: 'selectie', zin: 'ouder', instellingen: ins1, regel: () => ({}), K: 41 };
    const u1: B.UitslagBestand = { ...ouderUitslag, id: 'H1', baan: 'selectie', instellingen: ins1 };
    const h1: Hypothese = { id: 'H1v', baan: 'selectie', zin: 'variant', regel: () => ({}), K: 49, instellingen: [...ins1, { naam: 'plek', soort: 'procent', midden: 0.1, buren: [0.07, 0.14] }],
      variant: { variantVan: 'H1', wijziging: { soort: 'vast getal', onderdeel: 'plek', was: 0.08, wordt: 0.1 }, faaleis: 'b', faalzin: 'x', aftekening: { voorwaarde1: true, voorwaarde2: true, voorwaarde3: true } } };
    const a = melding(vc(h1, o1, u1, r1));
    const b = melding(vc({ ...h1, variant: { ...h1.variant!, wijziging: { ...h1.variant!.wijziging, was: 8 } } }, o1, u1, r1));
    return [a === 'geen fout' && b.includes('staat niet als getal'), { a, b }];
  });

  // --- de afscherming: de omwegen van de review ---
  const kop = "import type { Hypothese } from './loop';\n";
  const afscherming: [string, string, boolean][] = [
    ['toestand in een closure via een aanroep op het hoogste niveau (HYPOTHESES = maak())', `${kop}function maak(): readonly Hypothese[] { let n = 0; return [{ id: 'H4', baan: 'selectie', zin: 'x', K: 44, instellingen: [], regel: () => { n++; return {}; } }]; }\nexport const HYPOTHESES = maak();`, false],
    ['een aanroep in een const op het hoogste niveau (const R = [1].map(...))', `${kop}const R = [1, 2].map(x => x * 2);\nexport const HYPOTHESES: readonly Hypothese[] = [];`, false],
    ['new op het hoogste niveau', `${kop}const M = new Map<string, number>();\nexport const HYPOTHESES: readonly Hypothese[] = [];`, false],
    ['HYPOTHESES geen letterlijke lijst', `${kop}const LIJST: readonly Hypothese[] = [];\nexport const HYPOTHESES = LIJST;`, false],
    ['this', `${kop}export const HYPOTHESES: readonly Hypothese[] = [{ id: 'H4', baan: 'selectie', zin: 'x', K: 44, instellingen: [], regel: function () { return (this as unknown as object) && {}; } }];`, false],
    ['with', `${kop}export const f = (o: object) => { with (o) { return 1; } };`, false],
    ['een aanroep binnen een functielichaam op het hoogste niveau mag', `${kop}const twee = (x: number) => Math.max(x, 2);\nexport const HYPOTHESES: readonly Hypothese[] = [{ id: 'H4', baan: 'selectie', zin: 'x', K: 44, instellingen: [], regel: () => ({ bedrag: bl => twee(bl.dag) }) }];`, true],
    // Deze twee laat de syntaxboom door; het bevriezen en de Node-optie vangen ze (kindproces hieronder).
    ['een ingebouwd object via een alias wijzigen (const m = Math; m.log = ...) gaat door de syntaxboom', `${kop}export const HYPOTHESES: readonly Hypothese[] = [{ id: 'H4', baan: 'selectie', zin: 'x', K: 44, instellingen: [], regel: () => { const m = Math; m.log = () => 0; return {}; } }];`, true],
    ["een berekende sleutel naar constructor (['con','structor'].join('')) gaat door de syntaxboom", `${kop}export const HYPOTHESES: readonly Hypothese[] = [{ id: 'H4', baan: 'selectie', zin: 'x', K: 44, instellingen: [], regel: () => { const k = ['con', 'structor'].join(''); const f = (() => 0)[k as 'length'] as unknown as (s: string) => () => unknown; return f('return process')() as object; } }];`, true],
  ];
  for (const [naam, bron, mag] of afscherming) t(`afscherming: ${naam} ${mag ? '(syntaxboom ja)' : 'wordt geweigerd'}`, () => { const f = controleerBaanBron(bron); return [mag ? f.length === 0 : f.length > 0, f]; });

  // --- de diep bevroren hypothese en een nieuw bevroren object per aanroep van de regel ---
  t('bevroren hypothese: een getter wordt één keer gelezen, alles is diep bevroren, de regel krijgt per aanroep een nieuw bevroren object en een wijziging lekt niet', () => {
    let gelezen = 0;
    const gezien: Readonly<Record<string, Waarde>>[] = [];
    const ruw = {
      id: 'H4', baan: 'selectie' as Baan, zin: 'toets', K: 44,
      get instellingen(): Instelling[] { gelezen++; return [{ naam: 'band', soort: 'procent', midden: 0.4, buren: [0.28, 0.56] }]; },
      regel: (w: Readonly<Record<string, Waarde>>) => { gezien.push(w); try { (w as Record<string, Waarde>).band = 0.9; } catch { /* bevroren */ } return {}; },
    };
    const h = bevrorenHypothese(ruw as Hypothese);
    const ins1 = h.instellingen, ins2 = h.instellingen;
    const diep = Object.isFrozen(h) && Object.isFrozen(h.instellingen) && Object.isFrozen(h.instellingen[0]) && Object.isFrozen(h.instellingen[0].buren);
    const cs = [synth('A', vlak(6), { atr: 1 })];
    const nep: Sets = { set57: cs, set148: cs, holdout: cs, btc: cs[0], datums: Array.from({ length: 6 }, (_, k) => dD(k)), markt: OPEN, kernCoins: cs };
    const u = uitdagerVan(ruw as Hypothese, nep);
    u.draai({ set: 'hoofd' }); u.draai({ set: 'hoofd', waarden: { band: 0.28 } }); u.draai({ set: 'hoofd' });
    const ok = gelezen === 2 && ins1 === ins2 && diep && gezien.length === 4 && gezien.every(w => Object.isFrozen(w)) && new Set(gezien).size === 4
      && gezien.map(w => w.band).join() === '0.4,0.4,0.28,0.4' && u.instellingen.length === 1 && u.instellingen[0].naam === 'band';
    return [ok, { gelezen, diep, waarden: gezien.map(w => w.band) }];
  });
  t('bevroren hypothese: een ander soort object (een Map) wordt geweigerd', () => [gooit(() => bevrorenHypothese({ ...hyp('H4', []), extra: new Map() } as unknown as Hypothese), 'alleen gewone objecten'), null]);
  t('codegeneratie: in het proces van de zelftoets werkt new Function, dus een run of reproductie zou weigeren', () => [!codegeneratieUit() && codegeneratieFout().length === 1 && codegeneratieFout()[0].includes(NODE_OPTIE), codegeneratieFout()]);

  // --- het git-scenario van ronde 1, de pogingen over refs en de variantronde, in een tijdelijke repo ---
  const map = mkdtempSync(join(tmpdir(), 'kader-loop-git-'));
  const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'toets', GIT_AUTHOR_EMAIL: 'toets@localhost', GIT_COMMITTER_NAME: 'toets',
    GIT_COMMITTER_EMAIL: 'toets@localhost', GIT_AUTHOR_DATE: '2026-12-01T12:00:00Z', GIT_COMMITTER_DATE: '2026-12-01T12:00:00Z' };
  const g = (...a: string[]) => execFileSync('git', a, { cwd: map, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const schrijf = (rel: string, tekst: string) => { mkdirSync(dirname(join(map, rel)), { recursive: true }); writeFileSync(join(map, rel), tekst); };
  const voegToe = (rel: string, tekst: string) => appendFileSync(join(map, rel), tekst);
  const commit = (b: string) => { g('add', '-A'); g('commit', '-q', '-m', b); return g('rev-parse', 'HEAD'); };
  const naar = (c: string) => g('checkout', '-q', '--detach', c);
  const baanVan = (n: number): Baan => (n === 2 || n === 8 ? 'poort' : n === 3 ? 'uitstap' : 'selectie');
  const S = 'e'.repeat(64);
  try {
    g('init', '-q', '-b', 'looptak');
    for (const b of BANEN) schrijf(baanRel(b), `// baan ${b}\n`);
    schrijf('README', 'toets\n');
    const basis = commit('basis');
    const inv = (id: string, baan: Baan): GitInvoer => ({ cwd: map, id, baan, echt: true, tak: 'looptak', bevSha: S, bevCommit: basis, uitslagMap: join(map, UITSLAG_REL), uitslagRel: UITSLAG_REL });
    const cg = (id: string, baan: Baan) => controleerGit(inv(id, baan));
    schrijf(LOGBOEK_REL, `# Logboek\n\n\`\`\`\nBEVROREN sha256=${S} commit=${basis} tak=looptak\n\`\`\`\n`);
    commit('bevriezing');
    const eigen: Record<string, string> = {};
    const regel = (soort: string, id: string, K: number, b: Baan) => { voegToe(LOGBOEK_REL, `\n\`\`\`\n${soort} id=${id} K=${K} baan=${b} baanhash=${g('hash-object', baanRel(b))}\n\`\`\`\n`); };
    let voorAlleAcht: GitUitkomst | undefined;
    for (let n = 1; n <= 8; n++) {
      voegToe(baanRel(baanVan(n)), `// H${n}\n`);
      regel('VOOR-RUN', `H${n}`, 40 + n, baanVan(n));
      eigen[`H${n}`] = commit(`H${n}, commit vóór de run`);
      if (n === 3) voorAlleAcht = cg('H3', 'uitstap');
    }
    t('git, ronde 1: een run weigert zolang aan de top nog niet alle acht regels VOOR-RUN staan (H3 op zijn eigen commit, top bij H3)', () =>
      [voorAlleAcht!.fouten.length === 1 && voorAlleAcht!.fouten[0].includes('nog geen regel VOOR-RUN voor H4, H5, H6, H7, H8'), voorAlleAcht!.fouten]);
    t('git, ronde 1: elk van de acht ids komt op zijn eigen commit door de controles, ook waar latere commits het gedeelde baanbestand veranderen', () => {
      const r = ACHT.map((id, k) => { naar(eigen[id]); const u = cg(id, baanVan(k + 1)); return { id, fouten: u.fouten, eigenOk: u.eigen === eigen[id], poging: u.poging }; });
      return [r.every(x => x.fouten.length === 0 && x.eigenOk && x.poging === 1), r];
    });
    t('git, ronde 1: een id op de commit van een ander id weigert (H1 op de commit van H2: nakomeling met andere wijzigingen; H5 op de commit van H4: geen nakomeling en een andere baanhash)', () => {
      naar(eigen.H2); const a = cg('H1', 'selectie');
      naar(eigen.H4); const b = cg('H5', 'selectie');
      return [a.fouten.some(f => f.includes('met andere wijzigingen')) && b.fouten.some(f => f.includes('ook geen nakomeling')) && b.fouten.some(f => f.includes('op schijf is')), { a: a.fouten, b: b.fouten }];
    });
    naar(eigen.H2);
    schrijf(`${UITSLAG_REL}/H2.poging-1.uitvoer.txt`, 'poging 1 technisch mislukt\n');
    const herhaling = commit('H2 poging 1 mislukt');
    t('git, herhaling: op een nakomeling van de eigen commit met alleen een uitvoerbestand van H2 gaat de run door, als poging 2', () => {
      const u = cg('H2', 'poort');
      return [u.fouten.length === 0 && u.eigen === eigen.H2 && u.head === herhaling && u.poging === 2, u];
    });
    voegToe('README', 'iets anders\n');
    commit('een andere wijziging');
    t('git, herhaling: een nakomeling met een andere wijziging (README) weigert', () => { const u = cg('H2', 'poort'); return [u.fouten.some(f => f.includes('README')), u.fouten]; });
    g('branch', 'zij', herhaling);
    naar(eigen.H2);
    t('git, pogingen: een pogingbestand dat alleen in een andere ref staat (zij) telt mee; deze poging is 2', () => { const u = cg('H2', 'poort'); return [u.fouten.length === 0 && u.poging === 2, u]; });
    g('checkout', '-q', 'zij');
    schrijf(`${UITSLAG_REL}/H2.json`, '{}\n');
    commit('H2 uitslag op een zijtak');
    naar(eigen.H2);
    t('git, pogingen: een uitslag/H2.json in een andere ref weigert (bestaat al)', () => { const u = cg('H2', 'poort'); return [u.fouten.some(f => f.includes('H2.json bestaat al')), u.fouten]; });
    naar(eigen.H3);
    schrijf('los.txt', 'niet gecommit\n');
    t('git: een werkmap die niet schoon is weigert', () => { const u = cg('H3', 'uitstap'); return [u.fouten.some(f => f.includes('niet schoon')), u.fouten]; });
    rmSync(join(map, 'los.txt'));
    g('branch', '-D', 'zij');   // de zijtak weg: zijn commits zijn daarna in geen ref meer
    // Een codefix op de top: alleen het baanbestand, met een regel CODEFIX; die commit is daarna de eigen commit van H2.
    g('checkout', '-q', 'looptak');
    voegToe(baanRel('poort'), '// H2 codefix\n');
    regel('CODEFIX', 'H2', 42, 'poort');
    const codefix = commit('H2 codefix');
    t('git, codefix: de codefix-commit wordt de eigen commit van H2; de oude commit vóór de run weigert; H8 op zijn eigen commit gaat nog door', () => {
      naar(codefix); const a = cg('H2', 'poort');
      naar(eigen.H2); const b = cg('H2', 'poort');
      naar(eigen.H8); const c = cg('H8', 'poort');
      return [a.fouten.length === 0 && a.eigen === codefix && b.fouten.some(f => f.includes('niet de eigen commit')) && c.fouten.length === 0, { a: a.fouten, b: b.fouten, c: c.fouten }];
    });
    // De variantronde: uitslagen aan de top (H8 kandidaat, H6 gemeten, de rest verworpen), H2v, GEEN-VARIANT voor de rest.
    g('checkout', '-q', 'looptak');
    for (const id of ACHT) schrijf(`${UITSLAG_REL}/${id}.json`, JSON.stringify({ id, beoordeling: { uitkomst: id === 'H8' ? 'kandidaat' : id === 'H6' ? 'gemeten' : 'verworpen' } }) + '\n');
    commit('de uitslagen van ronde 1');
    voegToe(LOGBOEK_REL, '\n```\nGEEN-VARIANT id=H1\n```\n');
    voegToe(baanRel('poort'), '// H2v\n');
    regel('VOOR-RUN', 'H2v', 49, 'poort');
    const eigenH2v = commit('H2v, commit vóór de run');
    voegToe(LOGBOEK_REL, '\n```\nGEEN-VARIANT id=H3\nGEEN-VARIANT id=H4\nGEEN-VARIANT id=H5\nGEEN-VARIANT id=H7\n```\n');
    commit('de rest van de variantronde');
    naar(eigenH2v);
    const zonderDicht = cg('H2v', 'poort');
    g('checkout', '-q', 'looptak');
    voegToe(LOGBOEK_REL, '\n```\nVARIANTRONDE-DICHT\n```\n');
    commit('variantronde dicht');
    naar(eigenH2v);
    const metDicht = cg('H2v', 'poort');
    t('git, variantronde: H2v weigert zonder VARIANTRONDE-DICHT aan de top en gaat door als de ronde dicht is', () =>
      [zonderDicht.fouten.length === 1 && zonderDicht.fouten[0].includes('VARIANTRONDE-DICHT') && metDicht.fouten.length === 0 && metDicht.eigen === eigenH2v, { zonderDicht: zonderDicht.fouten, metDicht: metDicht.fouten }]);
    // Als laatste: een commit die een bestaande regel van het logboek wijzigt houdt elke run tegen.
    g('checkout', '-q', 'looptak');
    voegToe(LOGBOEK_REL, '\nvrije tekst\n');
    commit('vrije tekst');
    writeFileSync(join(map, LOGBOEK_REL), readFileSync(join(map, LOGBOEK_REL), 'utf8').replace('\nvrije tekst\n', '\nandere tekst\n'));
    commit('een regel gewijzigd');
    naar(eigen.H8);
    t('git: een commit die een bestaande regel van het logboek wijzigt houdt een run tegen (het logboek groeit alleen)', () => { const u = cg('H8', 'poort'); return [u.fouten.some(f => f.includes('geen prefix')), u.fouten]; });
  } catch (e) {
    uit.push({ naam: 'git-scenario in een tijdelijke repo', ok: false, extra: e instanceof Error ? e.message : String(e) });
  } finally {
    rmSync(map, { recursive: true, force: true });
  }

  // --- kindprocessen: het bevriezen van ingebouwde objecten en de codegeneratie ---
  // Een kindproces start met tsx (zoals een run), importeert loop.ts als module (geen commando) en
  // laadt een gemaakt baanbestand uit een tijdelijke map, met een symlink loop.ts naar het echte
  // bestand zodat './loop' daar ook een waarde (coinVan) kan leveren.
  const kmap = mkdtempSync(join(tmpdir(), 'kader-loop-kind-'));
  try {
    symlinkSync(join(HIER, 'loop.ts'), join(kmap, 'loop.ts'));
    const baan = (naam: string, regelTekst: string, metCoinVan = false) => {
      writeFileSync(join(kmap, naam), `import type { Hypothese } from './loop';\n${metCoinVan ? "import { coinVan } from './loop';\n" : ''}export const HYPOTHESES: readonly Hypothese[] = [\n  { id: 'H4', baan: 'selectie', zin: 'proef', K: 44, instellingen: [], regel: ${regelTekst} },\n];\n`);
      return join(kmap, naam);
    };
    const alias = baan('alias.ts', '() => { const m = Math; m.log = () => 0; return {}; }');
    const sleutel = baan('sleutel.ts', "() => { const k = ['con', 'structor'].join(''); const f = (() => 0)[k as 'length'] as unknown as (s: string) => () => unknown; return { kern: f('return typeof process')() as never }; }");
    const waarde = baan('waarde.ts', "() => ({ bedrag: () => coinVan('BTC#1').length })", true);
    const kind = (code: string, opties: string[] = []) => {
      const r = execFileSync(process.execPath, [...opties, '--import', 'tsx', '--input-type=module', '-e', `const L = await import(${JSON.stringify(pathToFileURL(join(HIER, 'loop.ts')).href)});\nconst R = {};\ntry {\n${code}\n} catch (e) { R.fout = String(e && e.name); }\nprocess.stdout.write('\\nKIND ' + JSON.stringify(R) + '\\n');`],
        { cwd: join(HIER, '..', '..'), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
      const regel = r.split('\n').filter(x => x.startsWith('KIND ')).pop();
      return regel ? JSON.parse(regel.slice(5)) as Record<string, unknown> : { uitvoer: r };
    };
    const zonder = kind(`const voor = L.ingebouwdAfdruk(); const m = await import(${JSON.stringify(pathToFileURL(alias).href)}); m.HYPOTHESES[0].regel({}); R.log = Math.log(Math.E); R.verschil = L.ingebouwdVerschil(voor, L.ingebouwdAfdruk());`);
    const met = kind(`const b = await L.laadBaanBestand(${JSON.stringify(alias)}, 'alias.ts'); R.melding = b.melding; try { b.hypotheses[0].regel(Object.freeze({})); R.gooide = false; } catch (e) { R.gooide = e.name; } R.log = Math.log(Math.E); R.verschil = L.ingebouwdVerschil(b.afdruk, L.ingebouwdAfdruk()); R.bevroren = Object.isFrozen(Math) && Object.isFrozen(Array.prototype) && Object.isFrozen(Object.prototype);`);
    t('bevriezen (kindproces): zonder bevriezen wijzigt "const m = Math; m.log = ..." Math.log en ziet de afdruk het; na laadBaanBestand is Math bevroren, faalt de wijziging en blijft Math.log gelijk', () => {
      const ok = zonder.log === 0 && Array.isArray(zonder.verschil) && (zonder.verschil as string[]).includes('Math.log') && met.log === 1 && (met.verschil as string[])?.length === 0 && met.bevroren === true
        && typeof met.melding === 'string' && !(met.melding as string).includes('behalve') && (met.gooide === 'TypeError' || met.gooide === false);
      return [ok, { zonder, met }];
    });
    const codeAan = kind(`R.uit = L.codegeneratieUit(); const b = await L.laadBaanBestand(${JSON.stringify(sleutel)}, 'sleutel.ts'); R.uitkomst = b.hypotheses[0].regel(Object.freeze({})).kern;`);
    const codeUit = kind(`R.uit = L.codegeneratieUit(); const b = await L.laadBaanBestand(${JSON.stringify(sleutel)}, 'sleutel.ts'); try { R.uitkomst = b.hypotheses[0].regel(Object.freeze({})).kern; } catch (e) { R.gooide = e.name; }`, [NODE_OPTIE]);
    t(`codegeneratie (kindproces): zonder ${NODE_OPTIE} bereikt een berekende sleutel naar constructor process; met de optie geeft codegeneratieUit() ja en gooit dezelfde regel een EvalError`, () =>
      [codeAan.uit === false && codeAan.uitkomst === 'object' && codeUit.uit === true && codeUit.gooide === 'EvalError' && codeUit.uitkomst === undefined, { codeAan, codeUit }]);
    const metWaarde = kind(`const b = await L.laadBaanBestand(${JSON.stringify(waarde)}, 'waarde.ts'); R.lengte = b.hypotheses[0].regel(Object.freeze({})).bedrag(); R.gestart = globalThis[Symbol.for('kader-loop: commando gestart')] === true;`, [NODE_OPTIE]);
    t('een baanbestand dat de waarde coinVan uit ./loop importeert laadt (kindproces, met de Node-optie), en het importeren start geen commando', () =>
      [metWaarde.lengte === 3 && metWaarde.gestart === false && metWaarde.fout === undefined, metWaarde]);
  } catch (e) {
    uit.push({ naam: 'kindprocessen', ok: false, extra: e instanceof Error ? e.message : String(e) });
  } finally {
    rmSync(kmap, { recursive: true, force: true });
  }

  // --- de weigeringen van bevriesTelling op gemaakte data (alleen datums) ---
  const tmap = mkdtempSync(join(tmpdir(), 'kader-loop-telling-'));
  try {
    const candles = (tot: string, n = 5) => JSON.stringify(Array.from({ length: n }, (_, k) => ({ tijd: Date.parse(tot) - (n - 1 - k) * DAG_MS, open: 1, high: 1, low: 1, close: 1, volume: 1 })));
    const zet = (rel: string, tekst: string) => { mkdirSync(dirname(join(tmap, rel)), { recursive: true }); writeFileSync(join(tmap, rel), tekst); };
    const weg = (rel: string) => rmSync(join(tmap, rel), { force: true });
    const verslag = (s: Record<string, string>) => zet('holdout/_verslag.json', JSON.stringify({ bewaard: Object.entries(s).map(([coin, status]) => ({ coin, status })) }));
    zet('historie/BTC.json', candles(EINDDATUM)); zet('historie/ETH.json', candles(EINDDATUM));
    zet('holdout/A.json', candles(EINDDATUM)); zet('holdout/B.json', candles('2026-11-01'));
    zet('historie/_fng.json', candles('2026-01-01')); zet('holdout/_extra.json', candles('2026-01-01'));
    verslag({ A: 'TRADING', B: 'BREAK' });
    const tel = () => bevriesTelling(tmap).fouten;
    const basisF = tel();
    zet('historie/ETH.json', candles('2026-11-20')); const f1 = tel(); zet('historie/ETH.json', candles(EINDDATUM));
    zet('holdout/C.json', candles('2026-11-27')); verslag({ A: 'TRADING', B: 'BREAK', C: 'TRADING' }); const f2 = tel(); weg('holdout/C.json'); verslag({ A: 'TRADING', B: 'BREAK' });
    verslag({ A: 'TRADING', B: 'TRADING' }); const f3 = tel();
    verslag({ A: 'BREAK', B: 'BREAK' }); const f4 = tel();
    t('bevriesTelling (gemaakte data): de basis klopt (bestanden met _ tellen nergens mee); weigert een hoofdsetbestand dat te vroeg ophoudt, een holdoutbestand 2 dagen te vroeg, een te vroeg ophoudende coin die TRADING is en een niet-TRADING coin die doorloopt', () => {
      const ok = basisF.length === 0 && f1.some(x => x.includes('hoofdset: 1 bestand')) && f2.some(x => x.includes('1 tot 3 dagen')) && f3.some(x => x.includes('alleen bij de bestanden: B')) && f4.some(x => x.includes('alleen in het verslag: A'));
      return [ok, { basisF, f1, f2, f3, f4 }];
    });
  } catch (e) {
    uit.push({ naam: 'bevriesTelling op gemaakte data', ok: false, extra: e instanceof Error ? e.message : String(e) });
  } finally {
    rmSync(tmap, { recursive: true, force: true });
  }
  return uit;
}

// De controles op echte data: alleen de kampioen, Nu en de ijklijnen (die zijn al bekeken).
function echteToetsen(print: (s: string) => void): Controle[] {
  const { ma, mk } = H();
  const uit: Controle[] = [];
  const sets = laadSets(print);
  const markt = sets.markt;
  uit.push({ naam: `periode ${sets.datums[0]} t/m ${sets.datums[sets.datums.length - 1]} (${sets.datums.length} dagen), eerste dag ${EERSTE_DAG}`, ok: sets.datums[0] === EERSTE_DAG });
  {
    const fout = sets.btc.datum.filter(d => (markt.btc50(d) && markt.breedteStijgt(d)) !== mk.poortOpen(d)).length;
    uit.push({ naam: `marktgegevens: btc50 en breedteStijgt samen gelijk aan poortOpen() op ${sets.btc.datum.length - fout} van ${sets.btc.datum.length} BTC-dagen`, ok: fout === 0 });
  }
  // De Markt van de hoofdset geeft precies wat de loop eerder rechtstreeks uit meting-kansen.ts las.
  {
    const dagen = sets.btc.datum;
    const fPoort = dagen.filter(d => markt.poortOpen(d) !== mk.poortOpen(d)).length, f200 = dagen.filter(d => markt.btcBoven200(d) !== mk.btcBoven200(d)).length;
    const fVervalt = dagen.filter(d => markt.breedteVervalt(d)).length;
    uit.push({ naam: `Markt van de hoofdset: poortOpen ${dagen.length - fPoort} en btcBoven200 ${dagen.length - f200} van ${dagen.length} BTC-dagen gelijk aan meting-kansen.ts, breedte-eis vervalt op ${fVervalt} dagen`, ok: fPoort === 0 && f200 === 0 && fVervalt === 0 });
    let bars = 0, fout = 0;
    for (const c of [...sets.set148, ...sets.holdout]) for (const b of c.bars) { bars++; if (b.poort !== markt.poortOpen(b.datum)) fout++; }
    uit.push({ naam: `Markt van de hoofdset: de poort van ${bars - fout} van ${bars} bars (148 en holdout) gelijk aan markt.poortOpen op hun datum`, ok: fout === 0 });
    const c = markt.btc.c, s = sets.btc.c;
    const zelfde = c.length === s.length && c.every((x, j) => Object.is(x.open, s[j].open) && Object.is(x.high, s[j].high) && Object.is(x.low, s[j].low) && Object.is(x.close, s[j].close) && Object.is(x.volume, s[j].volume) && x.tijd === s[j].tijd);
    uit.push({ naam: `Markt van de hoofdset: de BTC-candles (${c.length}) gelijk aan het BTC-stuk van de 57`, ok: zelfde });
    const oud = sets.datums.slice(0, -1).map(d => mk.btcBoven200(d)), nieuw = bullDagen(markt, sets.datums);
    uit.push({ naam: `bullDagen(markt) gelijk aan btcBoven200() van meting-kansen.ts op ${nieuw.filter((x, j) => x === oud[j]).length} van ${oud.length} dagen`, ok: nieuw.length === oud.length && nieuw.every((x, j) => x === oud[j]) });
    const ij = ijklijnen(sets), hOud = ma.eenMunt(sets.btc, () => true, sets.datums, KOSTEN), bOud = ma.eenMunt(sets.btc, mk.btcBoven200, sets.datums, KOSTEN);
    const rh = reeksGelijk(ij.btcHouden.vermogen, hOud.vermogen), rb = reeksGelijk(ij.btcBoven200.vermogen, bOud.vermogen);
    uit.push({ naam: `ijklijnen uit de Markt bit voor bit gelijk aan de oude berekening: BTC houden ${rh.gelijk} en BTC boven EMA200 ${rb.gelijk} van ${rh.dagen} dagen`, ok: rh.gelijk === rh.dagen && rb.gelijk === rb.dagen && rh.dagen === sets.datums.length });
    // De EMA50 uit btcEma() geeft op elke BTC-dag dezelfde uitkomst voor "BTC boven EMA50" als btc50.
    const e50 = markt.btcEma(50);
    const fEma = c.filter((x, j) => (e50[j] !== null && x.close > (e50[j] as number)) !== markt.btc50(markt.btc.datum[j])).length;
    uit.push({ naam: `btcEma(50): "slot boven EMA50" gelijk aan btc50 op ${c.length - fEma} van ${c.length} BTC-dagen (de eerste 50 null)`, ok: fEma === 0 && e50.slice(0, 50).every(x => x === null) && e50[50] !== null });
    // setUitRuw() op het ruwe BTC-bestand geeft hetzelfde stuk als laadSet().
    const viaRuw = setUitRuw([['BTC', JSON.parse(readFileSync(join(ma.MAP_57, 'BTC.json'), 'utf8')) as Candle[]]], EINDDATUM);
    const r0 = viaRuw[0];
    const zelfdeBars = viaRuw.length === 1 && r0.sym === 'BTC' && r0.tot === EINDDATUM && r0.c.length === sets.btc.c.length && r0.bars.length === sets.btc.bars.length &&
      r0.bars.every((b, j) => { const o = sets.btc.bars[j]; return b.datum === o.datum && Object.is(b.instap, o.instap) && Object.is(b.natr, o.natr) && Object.is(b.atr, o.atr) && b.poort === o.poort; });
    uit.push({ naam: `setUitRuw() op het ruwe BTC-bestand gelijk aan laadSet() (${r0.bars.length} bars)`, ok: zelfdeBars });
  }
  // (e) De simulator met de hypothese uitgeschakeld tegen portefeuille(), bit voor bit.
  const regels: string[] = [];
  const kampPf = new Map<string, { vermogen: number[]; trades: number }>();
  for (const [sNaam, s0] of [['kampioen', kampioen()], ['Nu', nu()]] as [string, Strategie][]) {
    for (const [setNaam, set] of [['hoofdset', sets.set148], ['holdout', sets.holdout]] as [string, Coin[]][]) {
      for (const dv of [undefined, 0.9]) {
        const s = dv === undefined ? s0 : { ...s0, delistingVerlies: dv };
        const pf = ma.portefeuille(set, s, sets.datums), sim = simuleer(set, s, sets.datums, { markt: sets.markt });
        if (sNaam === 'kampioen') kampPf.set(`${setNaam}|${dv ?? ''}`, { vermogen: pf.vermogen, trades: pf.trades.length });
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
  // Zelfcontrole met NEUTRALE haken op echte data: een poorthaak die de standaardpoort uit de Blik
  // teruggeeft (btc50 en breedteStijgt), een daghaak zonder besluit of met de standaardkandidaten
  // (de route langs de mapping en het poortfilter van kandidaten), een bedraghaak die het vermogen van
  // gisteren door 5 deelt (wat de kampioen doet) en deelposities van één deel op 20 dagen. Dat is de
  // kampioen zelf; elke dag moet bit voor bit gelijk zijn aan portefeuille().
  for (const [hNaam, metKand] of [['daghaak zonder besluit', false], ['daghaak met de standaardkandidaten', true]] as [string, boolean][]) {
    const haken: Haken = {
      poort: () => bl => bl.btc50() && bl.breedteStijgt(),
      dag: () => (metKand ? bl => ({ kandidaten: bl.standaard() }) : () => ({})),
      bedrag: bl => bl.vermogen()[bl.dag - 1] / 5,
      delen: [20],
    };
    for (const [setNaam, set] of [['hoofdset', sets.set148], ['holdout', sets.holdout]] as [string, Coin[]][]) {
      for (const dv of [undefined, 0.9]) {
        const ref = kampPf.get(`${setNaam}|${dv ?? ''}`)!;
        const sim = simuleer(set, dv === undefined ? kampioen() : { ...kampioen(), delistingVerlies: dv }, sets.datums, { markt, haken });
        const r = reeksGelijk(ref.vermogen, sim.vermogen);
        uit.push({ naam: `neutrale haken (poort, ${hNaam}, bedrag / 5, delen [20]), kampioen, ${setNaam}${dv === undefined ? '' : ', delisting -90%'}: ${r.gelijk} van ${r.dagen} dagen bit voor bit gelijk, ${sim.trades} van ${ref.trades} trades`,
          ok: r.gelijk === r.dagen && r.dagen === sets.datums.length && sim.trades === ref.trades });
      }
    }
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

  // De zelfcontroles van de beoordelaar (a tot en met d). Alleen de kampioen, Nu en kunstmatige reeksen.
  const reeksen = berekenReeksen(sets);
  const kamp: KampReeksen = { hoofd: reeksen.kampioenHoofd, holdout: reeksen.kampioenHoldout, delisting: reeksen.kampioenHoldoutDelisting, btcHouden: reeksen.btcHouden };
  {
    const pf = ma.portefeuille(sets.set148, kampioen(), sets.datums), u = ma.uitslag(pf);
    const kp = simuleer(sets.set148, kampioen(), sets.datums, { markt: sets.markt }).posities, np = simuleer(sets.set148, nu(), sets.datums, { markt: sets.markt }).posities;
    const lopend = [...kp, ...np].filter(p => !p.af && p.uitDatum === EINDDATUM);
    uit.push({ naam: `terugval in beoordeel.ts gelijk aan uitslag() (Object.is), en geen positie staat na de laatste dag nog open (${kp.length + np.length} posities van kampioen en Nu, ${lopend.length} lopend tegen het slot van de einddatum)`,
      ok: Object.is(B.terugval(kamp.hoofd), u.dd) && [...kp, ...np].every(p => !p.open) && lopend.every(p => Object.is(p.uitPrijs, p.laatste)) });
  }
  // (a) De kampioen tegen zichzelf.
  {
    const d = B.verschil(kamp.hoofd, kamp.hoofd), hg = B.hoofdgetal(kamp.hoofd, kamp.hoofd), aantal = bootstrapAantal(d);
    print(`\n(a) kampioen tegen zichzelf: hoofdgetal ${hg}, aantal ${aantal} van 20000, a-K (K = 41) ${hg > 0 && B.aK(aantal, 41) ? 'ja' : 'nee'}, a-0,05 ${hg > 0 && B.a005(aantal) ? 'ja' : 'nee'}`);
    uit.push({ naam: `(a) de kampioen tegen zichzelf: hoofdgetal precies 0 (${hg}) en eis a valt af (aantal ${aantal})`, ok: hg === 0 && Object.is(hg, 0) && !(hg > 0 && B.aK(aantal, 41)) && aantal === 20000 });
  }
  // (b) Nu als uitdager, volledige beoordeling a tot en met i.
  {
    const t0 = Date.now();
    const { beoordeling: b, drie } = beoordeelUitdager(proefUitdager('nu', sets), kamp, sets, 41, undefined, () => undefined);
    const sec = (Date.now() - t0) / 1000;
    console.error(`(b) volledige beoordeling in ${sec.toFixed(1)} s`);   // de rekentijd naar stderr, zodat stdout herhaalbaar is
    print('\n(b) Nu als uitdager tegen de kampioen, K = 41 (Nu heeft geen getalsinstellingen, dus geen buren):');
    for (const r of B.beschrijf(b)) print(`  ${r}`);
    print(`  d(2): de 3 coins met de grootste bijdrage van Nu: ${drie.map(([c, v]) => `${c} ${v.toFixed(3)}`).join(', ')}`);
    uit.push({ naam: `(b) Nu als uitdager, volledige beoordeling a tot en met i: uitkomst ${b.uitkomst}`, ok: b.uitkomst === 'verworpen' });
  }
  // De reproductie van een uitdager uit zijn dagreeks (paragraaf 10 punt 2), op de proefuitdager Nu: de
  // reeks zoals een uitslagbestand hem bewaart reproduceert; met één gewijzigd getal (dag 1000 x
  // 1,000001, de SHA-256 opnieuw gezet) niet, en met de oude SHA-256 ook niet.
  {
    const nuU = proefUitdager('nu', sets), v = nuU.draai({ set: 'hoofd' }).vermogen;
    const reeks: UitdagerReeks = JSON.parse(JSON.stringify({ datums: sets.datums, vermogen: v, sha256: reeksSha(v) }));
    const a = reproduceerReeks(nuU, reeks, sets.datums);
    const anders = [...reeks.vermogen]; anders[1000] *= 1.000001;
    const b = reproduceerReeks(nuU, { ...reeks, vermogen: anders, sha256: reeksSha(anders) }, sets.datums);
    const c = reproduceerReeks(nuU, { ...reeks, vermogen: anders }, sets.datums);
    uit.push({ naam: `reproduceerReeks op Nu (via JSON, zoals in het uitslagbestand): ja; één getal anders: nee (${b.regels.filter(r => r.startsWith('nee')).length} nee), met de oude SHA-256 ook nee`, ok: a.ok && !b.ok && !c.ok,
      extra: a.ok ? undefined : a.regels.join('; ') });
  }
  // De telling van contract paragraaf 4 bij het bevriezen (alleen datums).
  {
    const tl = bevriesTelling();
    for (const r of tl.regels) print(r);
    uit.push({ naam: `telling bij het bevriezen (paragraaf 4): ${tl.fouten.length ? tl.fouten.join('; ') : 'klopt'}`, ok: tl.fouten.length === 0 });
  }
  // (c) De kampioen plus een vaste dagelijkse opslag haalt eis a, ook a-K bij K = 41.
  {
    const op = kamp.hoofd.map((v, t) => v * Math.exp(OPSLAG * t));
    const hg = B.hoofdgetal(op, kamp.hoofd), aantal = bootstrapAantal(B.verschil(op, kamp.hoofd));
    print(`\n(c) kampioen plus ${OPSLAG} per dag: hoofdgetal ${hg}, aantal ${aantal}, p ${B.pTekst(aantal)}`);
    uit.push({ naam: `(c) kampioen plus ${OPSLAG} per dag haalt eis a: hoofdgetal > 0, a-K bij K = 41 en a-0,05 (aantal ${aantal})`, ok: hg > 0 && B.aK(aantal, 41) && B.a005(aantal) });
  }
  // (d) De blokbootstrap twee keer op dezelfde reeks.
  {
    const d = B.verschil(reeksen.nuHoofd, kamp.hoofd);
    const a1 = bootstrapAantal(d), a2 = bootstrapAantal(d);
    print(`\n(d) blokbootstrap twee keer op het verschil Nu min kampioen: ${a1} en ${a2}`);
    uit.push({ naam: `(d) de blokbootstrap geeft twee keer exact hetzelfde aantal (${a1} en ${a2})`, ok: a1 === a2 });
  }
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
  alle.push(...beoordeelToetsen());
  alle.push(...harnasToetsen());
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
    const env = process.env[DATA_VAR];
    const van = optie(args, '--van') ?? (env ? resolve(env) : undefined);
    if (!van) throw new DataFout(`kopieer-data vraagt de bronmap: --van <map> of de omgevingsvariabele ${DATA_VAR}`);
    kopieerData(van, optie(args, '--naar') ?? DATA_ROOT, optie(args, '--manifest') ?? MANIFEST);
    return 0;
  },
  async zelftoets() {
    return (await zelftoets()) ? 0 : 1;
  },
  // telling [--data <map>]: de telling van contract paragraaf 4 (alleen datums), zoals bevries hem doet.
  async telling(args) {
    const tl = bevriesTelling(optie(args, '--data') ?? DATA_ROOT);
    for (const r of tl.regels) console.log(r);
    for (const f of tl.fouten) console.log(`FOUT: ${f}`);
    return tl.fouten.length ? 1 : 0;
  },
  // contract [--pad <bestand>]: de open plekken die een echte bevriezing tegenhouden (alleen lezen).
  async contract(args) {
    const pad = optie(args, '--pad') ?? CONTRACT;
    const f = contractOpen(readFileSync(pad, 'utf8'));
    console.log(`${pad}: ${f.length} melding(en)${f.length ? `:\n  ${f.join('\n  ')}` : ''}`);
    return f.length ? 1 : 0;
  },
  // bevries [--proef --uit <map>]: een proefbevriezing slaat de weigering bij een niet-schone werkmap en
  // een open contract over en moet naar een eigen map buiten de repo.
  async bevries(args) {
    const proef = args.includes('--proef'), map = optie(args, '--uit');
    if (proef && !map) throw new DataFout('Een proefbevriezing vraagt --uit <map> (buiten de repo)');
    if (!proef && map) throw new DataFout(`Een echte bevriezing gaat altijd naar ${BEVROREN_REL}; --uit hoort bij --proef`);
    await bevries(map ? join(map, 'bevroren.json') : BEVROREN, proef);
    return 0;
  },
  // run <baan> <id> [--bevroren <bestand>] [--proef-uitdager nu|opslag] [--uit <map>]
  // Start met codegeneratie uit tekst uitgeschakeld: node --disallow-code-generation-from-strings --import tsx ...
  async run(args) {
    const [baan, id, o] = runArgs(args, 'run');
    await run(baan, id, o);
    return 0;
  },
  // controleer-run <baan> <id> [zelfde opties]: de controles vooraf van een run, zonder marktdata te
  // laden en zonder iets te schrijven (voor de integrator, vóór hij K uitgeeft en vóór de run).
  async 'controleer-run'(args) {
    const [baan, id, o] = runArgs(args, 'controleer-run');
    const v = await controleerRunVooraf(baan, id, o);
    printVooraf(v, s => console.log(s));
    console.log(`Controles vooraf van ${id}: ja. Er is niets geschreven en geen marktdata geladen.`);
    return 0;
  },
  // reproduceer <uitslagbestand> [--bevroren <proefbevriezing>]: de dagreeks van de uitdager op de
  // hoofdset bit voor bit opnieuw. Ook met codegeneratie uit tekst uitgeschakeld.
  async reproduceer(args) {
    const pad = args[0];
    if (!pad || pad.startsWith('--')) throw new DataFout('Gebruik: reproduceer <uitslagbestand> [--bevroren <proefbevriezing>]');
    return (await reproduceer(resolve(pad), { bevroren: optie(args, '--bevroren') })) ? 0 : 1;
  },
};
function runArgs(args: string[], cmd: string): [string, string, RunOpties] {
  const [baan, id] = args;
  if (!baan || !id || baan.startsWith('--') || id.startsWith('--')) throw new DataFout(`Gebruik: ${cmd} <baan> <id> [--bevroren <bestand>] [--proef-uitdager nu|opslag] [--uit <map>]`);
  const k = args.indexOf('--proef-uitdager');
  const proef = k >= 0 ? args[k + 1] : undefined;
  if (k >= 0 && proef !== 'nu' && proef !== 'opslag') throw new DataFout('--proef-uitdager is nu of opslag');
  if (!proef && (args.includes('--uit') || args.includes('--bevroren'))) throw new DataFout(`Een echte run gebruikt ${BEVROREN_REL} en uitslag/; --bevroren en --uit horen bij een proefrun`);
  return [baan, id, { bevroren: optie(args, '--bevroren'), proef: proef as ProefSoort | undefined, uitMap: optie(args, '--uit') }];
}

// Laadt een baanbestand een waarde uit './loop', dan kan dit bestand een tweede keer als module
// geladen worden (een tweede module-instantie). De vlag op globalThis zorgt dat alleen de eerste
// instantie een commando uitvoert.
const alsScript = process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
const GESTART = Symbol.for('kader-loop: commando gestart');
if (alsScript && !(globalThis as unknown as Record<symbol, boolean>)[GESTART]) {
  (globalThis as unknown as Record<symbol, boolean>)[GESTART] = true;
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
