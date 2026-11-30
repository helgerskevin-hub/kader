// Het gedeelde loopscript van de verbeterloop van het Markt-algoritme (docs/algoritme-loop-plan.md,
// paragraaf 3 en 8). Wordt in stap 0 bevroren, samen met beoordeel.ts. Hier staan:
//   - datavastheid: de vaste einddatum, het manifest (SHA-256 per databestand) en de controle
//     daartegen, en het kopiëren van de vaste data naar een andere worktree;
//   - de commando's.
//
// Gebruik (vanuit app/):
//   npx tsx scripts/loop/loop.ts manifest [--data <map>] [--uit <bestand>] [--overschrijf]
//   npx tsx scripts/loop/loop.ts controleer [--data <map>] [--manifest <bestand>]
//   npx tsx scripts/loop/loop.ts kopieer-data [--van <map>] [--naar <map>] [--manifest <bestand>]

import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Candle } from '../../src/engine/types';

const HIER = dirname(fileURLToPath(import.meta.url));
const DAG_MS = 86_400_000;
const datumVan = (t: number | undefined) => new Date(t as number).toISOString().slice(0, 10);

// --- datavastheid -----------------------------------------------------------------------------

// De laatste dag waarop BTC in data/historie/ een candle had bij het vastleggen (contract paragraaf 4).
export const EINDDATUM = '2026-11-29';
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
