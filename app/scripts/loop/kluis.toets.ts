// Toetsen van scripts/loop/kluis.ts, UITSLUITEND op zelfgemaakte kluizen met verzonnen prijzen (een
// willekeurige wandeling uit generator() van loop.ts, niet afgeleid van marktdata). De echte kluis wordt
// hier nooit gelezen. De hoofddata (data/historie en data/holdout in deze worktree) wordt wel geladen:
// het harnas leest haar bij het importeren, de coinkluis-toets haalt de poort uit de hoofdset, en de
// CLI-toets met reproductie rekent de bevroren reeksen opnieuw (kampioen, Nu, ijklijnen: toegestaan).
//
// Gebruik (vanuit app/):
//   node --disallow-code-generation-from-strings --import tsx scripts/loop/kluis.toets.ts snel       (in het proces)
//   node --disallow-code-generation-from-strings --import tsx scripts/loop/kluis.toets.ts cli        (alle kindprocessen van kluis.ts run)
//   node --disallow-code-generation-from-strings --import tsx scripts/loop/kluis.toets.ts cli-nieuw  (alleen de kindprocessen van slot, logboek, herhaling, .tmp, R2 tot en met R5 en --vast)
//   ... kluis.toets.ts alles
// Exitcode 0 als elke controle ja is.

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Candle } from '../../src/engine/types';
import * as B from './beoordeel';
import { DataFout, bouwMarkt, controleerLogboek, generator, ijklijnen, kampioen, laadHarnas, leesLogboek, rekenStil, setUitRuw, simuleer } from './loop';
import {
  COIN, ECHT_VAST, KLUIS_BESTAND_HASHES, TECHNISCH_MISLUKT, pogingMislukt, pogingUitGit, KLUIS_MANIFEST_SHA256, LEZINGEN, PRIMAIR_VERWACHT, REGELS_VOORAF, SLOT_NAAM, TIJD, UITSLAG_GESCHREVEN,
  controleerEindig, controleerGeenFinalisten, controleerKluisHashes, controleerKluisRegels, controleerOpening, controleerVast, echteKluisBestanden,
  eindoordeel, gitGedeeldeMap, kluisPogingen, laadDeel, leesOpties, leesReeks, marktTijd, periodeDatums, rekenCoin, rekenTijd, rekenToets, slotInhoud,
  verliestVanBtcHouden, zonderGaten,
} from './kluis';
import type { KluisManifest, Periode, Reeks, ToetsUitslag, Vast } from './kluis';

const HIER = dirname(fileURLToPath(import.meta.url));
const APP = join(HIER, '..', '..');
const DAG = 86_400_000;
const T = (s: string) => Date.parse(`${s}T00:00:00Z`);
const D = (t: number) => new Date(t).toISOString().slice(0, 10);
const sha = (b: Buffer | string) => createHash('sha256').update(b).digest('hex');
const bijna = (a: number, b: number) => Math.abs(a - b) <= 1e-12 * Math.max(1, Math.abs(b));
const kloon = <X>(x: X): X => JSON.parse(JSON.stringify(x)) as X;

type Controle = { naam: string; ok: boolean; extra?: string };
const uit: Controle[] = [];
function t(naam: string, f: () => [boolean, unknown?]) {
  try { const [ok, extra] = f(); uit.push({ naam, ok, extra: ok ? undefined : JSON.stringify(extra)?.slice(0, 2000) }); }
  catch (e) { uit.push({ naam, ok: false, extra: `onverwachte fout: ${e instanceof Error ? e.message : String(e)}` }); }
}
const gooit = (f: () => unknown, deel: string) => { try { f(); return false; } catch (e) { return e instanceof DataFout && e.message.includes(deel); } };
const melding = (f: () => unknown) => { try { f(); return ''; } catch (e) { return (e as Error).message; } };

// --- de kwaliteit() van het ophaalscript ----------------------------------------------------------
//
// Letterlijk uit scripts/haal-kluis.mjs versie 4 (commit 17c45ee), hier als de kant van het ophaalscript:
// de nagemaakte kluis zet zijn tellingen in het manifest zoals het ophaalscript dat deed. Los van de
// kopie in kluis.ts geschreven, zodat een fout in die kopie hier niet vanzelf meekomt.
function kwaliteitOphaal(candles: Record<string, unknown>[], extra: Record<string, unknown> = {}) {
  const dag = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const gaten = [], korteGaten = [], sprongen = [], stukken: { van: string; tot: string; n: number }[] = [];
  let nulVolume = 0, ongeldig = 0, nietUtc = 0, ontbrekend = 0;
  let stukStart = 0;
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i] as Record<string, number>;
    if (!(c.volume > 0)) nulVolume++;
    if (!(c.open > 0 && c.high > 0 && c.low > 0 && c.close > 0) || c.high < c.low || c.high < Math.max(c.open, c.close) - 1e-12 || c.low > Math.min(c.open, c.close) + 1e-12) ongeldig++;
    if (c.tijd % DAG !== 0) nietUtc++;
    if (i === 0) continue;
    const vorige = candles[i - 1] as Record<string, number>;
    const verschil = c.tijd - vorige.tijd;
    let knip = false;
    if (verschil > DAG) ontbrekend += Math.round(verschil / DAG) - 1;
    if (verschil > 3 * DAG) { gaten.push({ na: dag(vorige.tijd), tot: dag(c.tijd), dagen: Math.round(verschil / DAG) }); knip = true; }
    else if (verschil > DAG) korteGaten.push({ na: dag(vorige.tijd), tot: dag(c.tijd), dagen: Math.round(verschil / DAG) });
    const verhouding = c.open / vorige.close;
    if (!(verhouding >= 0.2 && verhouding <= 5)) { sprongen.push({ datum: dag(c.tijd) }); knip = true; }
    if (knip) { stukken.push({ van: dag(candles[stukStart].tijd as number), tot: dag(vorige.tijd), n: i - stukStart }); stukStart = i; }
  }
  if (candles.length) stukken.push({ van: dag(candles[stukStart].tijd as number), tot: dag(candles.at(-1)!.tijd as number), n: candles.length - stukStart });
  return {
    n: candles.length,
    van: candles.length ? dag(candles[0].tijd as number) : null,
    tot: candles.length ? dag(candles.at(-1)!.tijd as number) : null,
    ...extra, nulVolume, ongeldig, nietUtcMiddernacht: nietUtc,
    ontbrekendeDagenTotaal: ontbrekend, gatenVan2Tot3Dagen: korteGaten,
    gaten, sprongen, stukken,
    stukkenVanMinstens400: stukken.filter(s => s.n >= 400).length,
  };
}

// --- de nagemaakte kluis --------------------------------------------------------------------------
//
// Zelfde formaat als scripts/haal-kluis.mjs (versie 4, commit 17c45ee, die de echte kluis schreef): per
// reeks een bestand <deel>/<bron>/<COIN>__<paar>.json met JSON.stringify van een lijst candles { tijd (ms,
// UTC-middernacht), open, high, low, close, volume, quoteVolume }; een afgeleide reeks in de veldvolgorde
// van naarUsd() (tijd, open, close, high, low, volume, quoteVolume); en _manifest.json =
// JSON.stringify(manifest, null, 1) met tijd.coins[] (coin, schoonBereik, primair { bron, paar, bestand },
// reeksen[] met bewaard, bestand, sha256 en kwaliteit; een niet bewaarde reeks zonder bestand),
// tijd.uitgesloten[], coin.coins[] (reeksen zonder veld bewaard) en bestanden { pad: { sha256, bytes, n } }.
//
// Deel tijd (6 coins, 8 bestanden):
//   BTC   bitstamp btcusd, 2013-01-01 t/m 2017-08-16, PRIMAIR; coinbase BTC-USD, 2015-07-20 t/m 2017-08-16,
//         prijzen x 10 (een coin met twee reeksen; de niet-primaire is anders en begint later)
//   DOGE  poloniex DOGE_BTC (afgeleid via BTC/USD), 2014-01-21 t/m 2019-07-04, PRIMAIR (loopt na de
//         einddatum door); poloniex DOGE_USDT 2018-08-01 t/m 2019-07-04 (helemaal na de einddatum)
//   LTC   bitfinex LTCUSD, 2013-05-19 t/m 2017-12-12 met een gat: geen candles 2015-06-02 t/m 2015-06-09
//         (2015-06-01 -> 2015-06-10, 9 dagen > 3): twee stukken van 744 en 799 candles t/m 2017-08-16
//   BCH   poloniex BCH_USDT, 2017-08-14 t/m 2017-11-10 (89 candles, 3 t/m de einddatum: valt af)
//   ETH   poloniex ETH_USDT, 2015-08-08 t/m 2017-08-16; en bitfinex ETHUSD niet bewaard (zonder bestand)
//   TRX   bitfinex TRXUSD, 2018-01-24 t/m 2018-06-10 (138 candles, alle na 2017-08-16: 0 naar het harnas)
//   en een uitgesloten coin RRT in tijd.uitgesloten (zonder bestand).
// Deel coin (5 coins, 6 bestanden):
//   OKB   okx OKB-USDT 2019-01-01 t/m 2026-11-30 (één candle na de einddatum)
//   KAS   gate KAS_USDT 2023-03-21 t/m 2026-11-29 PRIMAIR; kucoin KAS-USDT 2023-04-01 t/m 2026-11-29, x 100
//   SPX   gate SPX_USDT 2024-12-08 t/m 2026-11-29 (722 candles)
//   H     gate H_USDT 2025-06-25 t/m 2026-11-29 (523 candles)
//   TST   gate TST_USDT 300 candles t/m 2026-11-29 (valt af in stukken())
// Variant "kort": deel coin alleen TST (na stukken() geen coin: een geforceerde fout halverwege, na de
// tijdkluis-toets, binnen de stille stand).

interface Spec { deel: 'tijd' | 'coin'; coin: string; bron: string; paar: string; van: string; tot: string; gat?: [string, string]; afgeleid?: boolean; schaal?: number; primair?: boolean; p0: number; drift: number; vol: number }
const SPECS_TIJD: Spec[] = [
  { deel: 'tijd', coin: 'BTC', bron: 'bitstamp', paar: 'btcusd', van: '2013-01-01', tot: '2017-08-16', primair: true, p0: 100, drift: 0.0025, vol: 0.06 },
  { deel: 'tijd', coin: 'BTC', bron: 'coinbase', paar: 'BTC-USD', van: '2015-07-20', tot: '2017-08-16', schaal: 10, p0: 300, drift: 0.001, vol: 0.05 },
  { deel: 'tijd', coin: 'DOGE', bron: 'poloniex', paar: 'DOGE_BTC', van: '2014-01-21', tot: '2019-07-04', afgeleid: true, primair: true, p0: 0.5, drift: 0.001, vol: 0.08 },
  { deel: 'tijd', coin: 'DOGE', bron: 'poloniex', paar: 'DOGE_USDT', van: '2018-08-01', tot: '2019-07-04', p0: 0.3, drift: 0, vol: 0.05 },
  { deel: 'tijd', coin: 'LTC', bron: 'bitfinex', paar: 'LTCUSD', van: '2013-05-19', tot: '2017-12-12', gat: ['2015-06-02', '2015-06-09'], primair: true, p0: 3, drift: 0.0015, vol: 0.05 },
  { deel: 'tijd', coin: 'BCH', bron: 'poloniex', paar: 'BCH_USDT', van: '2017-08-14', tot: '2017-11-10', primair: true, p0: 400, drift: 0, vol: 0.07 },
  { deel: 'tijd', coin: 'ETH', bron: 'poloniex', paar: 'ETH_USDT', van: '2015-08-08', tot: '2017-08-16', primair: true, p0: 2, drift: 0.003, vol: 0.07 },
  { deel: 'tijd', coin: 'TRX', bron: 'bitfinex', paar: 'TRXUSD', van: '2018-01-24', tot: '2018-06-10', primair: true, p0: 0.05, drift: 0, vol: 0.08 },
];
const SPECS_COIN: Spec[] = [
  { deel: 'coin', coin: 'OKB', bron: 'okx', paar: 'OKB-USDT', van: '2019-01-01', tot: '2026-11-30', primair: true, p0: 1, drift: 0.001, vol: 0.05 },
  { deel: 'coin', coin: 'KAS', bron: 'gate', paar: 'KAS_USDT', van: '2023-03-21', tot: '2026-11-29', primair: true, p0: 0.01, drift: 0.001, vol: 0.06 },
  { deel: 'coin', coin: 'KAS', bron: 'kucoin', paar: 'KAS-USDT', van: '2023-04-01', tot: '2026-11-29', schaal: 100, p0: 0.01, drift: 0.001, vol: 0.06 },
  { deel: 'coin', coin: 'SPX', bron: 'gate', paar: 'SPX_USDT', van: '2024-12-08', tot: '2026-11-29', primair: true, p0: 0.2, drift: 0.002, vol: 0.08 },
  { deel: 'coin', coin: 'H', bron: 'gate', paar: 'H_USDT', van: '2025-06-25', tot: '2026-11-29', primair: true, p0: 0.05, drift: 0.0005, vol: 0.07 },
  { deel: 'coin', coin: 'TST', bron: 'gate', paar: 'TST_USDT', van: D(T('2026-11-29') - 299 * DAG), tot: '2026-11-29', primair: true, p0: 1, drift: 0, vol: 0.05 },
];
const pad = (s: Spec) => `${s.deel}/${s.bron}/${s.coin}__${s.paar.replace(/[^A-Za-z0-9_-]/g, '_')}.json`;
const P = { btc: 'tijd/bitstamp/BTC__btcusd.json', eth: 'tijd/poloniex/ETH__ETH_USDT.json', doge: 'tijd/poloniex/DOGE__DOGE_BTC.json', ltc: 'tijd/bitfinex/LTC__LTCUSD.json', spx: 'coin/gate/SPX__SPX_USDT.json', h: 'coin/gate/H__H_USDT.json' };

type Rij = Record<string, unknown>;
function maakCandles(s: Spec, seed: number): Rij[] {
  const rnd = generator(seed);
  const uit: Rij[] = [];
  let vorig = s.p0 * (s.schaal ?? 1);
  for (let x = T(s.van); x <= T(s.tot); x += DAG) {
    const d = D(x);
    const r = s.drift + (rnd() - 0.5) * s.vol;
    const open = vorig, close = vorig * Math.exp(r);
    const high = Math.max(open, close) * (1 + rnd() * 0.02), low = Math.min(open, close) * (1 - rnd() * 0.02), volume = 1000 * (1 + rnd());
    vorig = close;
    if (s.gat && d >= s.gat[0] && d <= s.gat[1]) continue;
    uit.push(s.afgeleid ? { tijd: x, open, close, high, low, volume, quoteVolume: volume * close } : { tijd: x, open, high, low, close, volume, quoteVolume: s.deel === 'coin' ? volume * close : null });
  }
  return uit;
}

// Schrijft een kluis in `map` en geeft de SHA-256 van _manifest.json. `seed` verandert alleen de prijzen,
// niet de datums: twee seeds geven dezelfde structuur. `wijzig` past de candles van een bestand aan vóór
// het schrijven (de tellingen in het manifest volgen de gewijzigde candles, zoals bij het ophaalscript);
// `manifest` past het manifest aan vóór het schrijven.
interface MaakOpties { variant?: 'gewoon' | 'kort'; wijzig?: (p: string, c: Rij[]) => Rij[]; manifest?: (m: Record<string, any>) => void }
function maakKluis(map: string, seed: number, o: MaakOpties = {}): string {
  mkdirSync(map, { recursive: true });
  const bestanden: Record<string, { sha256: string; bytes: number; n: number }> = {};
  const deel = (specs: Spec[]) => {
    const perCoin = new Map<string, Spec[]>();
    for (const s of specs) perCoin.set(s.coin, [...(perCoin.get(s.coin) ?? []), s]);
    return [...perCoin.keys()].sort().map(coin => {
      const lijst = perCoin.get(coin)!;
      const reeksen = lijst.map((s, k) => {
        const p = pad(s);
        const c = o.wijzig ? o.wijzig(p, maakCandles(s, seed * 1000 + specs.indexOf(s) * 7 + k)) : maakCandles(s, seed * 1000 + specs.indexOf(s) * 7 + k);
        const buf = Buffer.from(JSON.stringify(c));
        mkdirSync(dirname(join(map, p)), { recursive: true });
        writeFileSync(join(map, p), buf);
        bestanden[p] = { sha256: sha(buf), bytes: buf.length, n: c.length };
        const kw = kwaliteitOphaal(c, { dubbeleTijden: 0, dubbeleTijdenMetAndereWaarden: 0, verworpenNietNumeriek: 0, onbevestigdeCandlesWeggelaten: 0, onvolledigeHistorie: false, dagenWeggevallenZonderBtcUsd: 0 });
        const basis = { bron: s.bron, paar: s.paar, bestand: p, sha256: bestanden[p].sha256, kwaliteit: kw };
        return { r: s.deel === 'tijd' ? { bron: s.bron, paar: s.paar, noteringsmunt: 'USD', afgeleidViaBtcUsd: !!s.afgeleid, bewaard: true, bestand: p, sha256: basis.sha256, kwaliteit: kw } : basis, primair: !!s.primair, kw };
      });
      const prim = reeksen.find(r => r.primair)!;
      const extra = coin === 'ETH' ? [{ bron: 'bitfinex', paar: 'ETHUSD', bewaard: false, reden: 'schoon deel korter dan 60 candles (10)', ruwBereik: { n: 10, van: '2017-08-07', tot: '2017-08-16' } }] : [];
      return { coin, schoonBereik: { van: prim.kw.van, tot: prim.kw.tot }, primair: { bron: prim.r.bron, paar: prim.r.paar, bestand: prim.r.bestand },
        reeksen: [...reeksen.map(r => r.r), ...extra], vergelijkingMetPrimair: [] };
    });
  };
  const tijdCoins = deel(SPECS_TIJD);
  const coinCoins = deel(o.variant === 'kort' ? SPECS_COIN.filter(s => s.coin === 'TST') : SPECS_COIN);
  const manifest: Record<string, any> = {
    omschrijving: 'NAGEMAAKTE kluis met verzonnen prijzen, alleen voor kluis.toets.ts.',
    einddatum: '2026-11-29', tijdkluisGrens: '2019-11-14', scriptVersie: 4, afgeleidMethode: 'nagemaakt', methodeBeperkingen: [], filters: {}, gemetenLijsten: {},
    mislukteVerzoekenPerBron: {}, mislukteVerzoeken: [], eersteVensterMisluktPerBron: {}, eersteVensterMislukt: [],
    tijd: { gedaan: true, uitgesloten: [{ coin: 'RRT', reden: 'nagemaakt' }], coins: tijdCoins },
    coin: { gedaan: true, coins: coinCoins },
    bestanden: Object.fromEntries(Object.entries(bestanden).sort((a, b) => a[0].localeCompare(b[0]))),
  };
  o.manifest?.(manifest);
  const tekst = JSON.stringify(manifest, null, 1);
  writeFileSync(join(map, '_manifest.json'), tekst);
  return sha(tekst);
}
const leesMan = (map: string) => JSON.parse(readFileSync(join(map, '_manifest.json'), 'utf8')) as KluisManifest;
const coinIn = (man: KluisManifest, deel: 'tijd' | 'coin', coin: string) => man[deel].coins.find(c => c.coin === coin)!;
const primReeks = (man: KluisManifest, deel: 'tijd' | 'coin', coin: string) => { const c = coinIn(man, deel, coin); return c.reeksen.find(r => r.bestand === c.primair.bestand)!; };
// Wijzig één candle (op datum) van één bestand.
const opDag = (p0: string, d: string, f: (c: Rij) => void) => (p: string, c: Rij[]) => { if (p === p0) for (const x of c) if (D(x.tijd as number) === d) f(x); return c; };
const vastVan = (man: KluisManifest): Vast => ({
  reeksbestanden: Object.keys(man.bestanden).length, coins: { tijd: man.tijd.coins.length, coin: man.coin.coins.length },
  primair: { tijd: man.tijd.coins.map(c => c.primair.bestand), coin: man.coin.coins.map(c => c.primair.bestand) },
  bestandHashes: Object.fromEntries(Object.entries(man.bestanden).map(([p, i]) => [p, i.sha256])),
});

// --- toetsen in het proces ------------------------------------------------------------------------

async function snel(tmp: string) {
  const { ma } = await laadHarnas(() => undefined);
  const stil = () => undefined;
  const map = join(tmp, 'kluis-a');
  const mSha = maakKluis(map, 1);
  const man = leesMan(map);

  // 0. de vaste tekst
  t('regels vooraf: R1 tot en met R6 letterlijk in REGELS_VOORAF; geen em-dash of en-dash in REGELS_VOORAF en LEZINGEN', () => {
    const ok = REGELS_VOORAF.length === 6 && REGELS_VOORAF.every((r, k) => r.startsWith(`R${k + 1}. `)) && Object.isFrozen(REGELS_VOORAF) &&
      REGELS_VOORAF[1].includes('telt als een ontbrekende dag') && REGELS_VOORAF[3].includes('Een negatief volume: de run stopt.') &&
      ![...REGELS_VOORAF, ...LEZINGEN].some(r => /[\u2013\u2014]/.test(r)) && LEZINGEN.some(l => l.includes('1185') && l.includes('721')) && LEZINGEN.some(l => l.includes('precies op de grens'));
    return [ok];
  });

  // 1. hashcontrole
  t('hashes: een goede nagemaakte kluis klopt (14 reeksbestanden, geen fout)', () => {
    const h = controleerKluisHashes(map, mSha);
    return [h.fouten.length === 0 && Object.keys(h.bestanden).length === 14 && !!h.manifest, h.fouten];
  });
  const kopie = (naam: string, f: (m: string) => void) => { const m = join(tmp, naam); cpSync(map, m, { recursive: true }); f(m); return m; };
  t('hashes: een gewijzigd reeksbestand (één byte) wordt geweigerd', () => {
    const m = kopie('k-veranderd', m => { const p = join(m, P.eth); const b = readFileSync(p); b[10] = b[10] === 0x31 ? 0x32 : 0x31; writeFileSync(p, b); });
    const h = controleerKluisHashes(m, mSha);
    return [h.fouten.some(f => f.startsWith('VERANDERD') && f.includes('ETH__ETH_USDT')), h.fouten];
  });
  t('hashes: een gewijzigd manifest wordt geweigerd (vóór het lezen van de reeksen)', () => {
    const m = kopie('k-manifest', m => writeFileSync(join(m, '_manifest.json'), readFileSync(join(m, '_manifest.json'), 'utf8') + ' '));
    const h = controleerKluisHashes(m, mSha);
    return [h.fouten.length === 1 && h.fouten[0].includes('_manifest.json') && !h.manifest && Object.keys(h.bestanden).length === 0, h.fouten];
  });
  t('hashes: een ontbrekend bestand wordt geweigerd', () => {
    const m = kopie('k-weg', m => unlinkSync(join(m, P.spx)));
    const h = controleerKluisHashes(m, mSha);
    return [h.fouten.some(f => f.startsWith('ONTBREEKT') && f.includes('SPX')), h.fouten];
  });
  t('hashes: een bestand te veel (ook in een submap) wordt geweigerd', () => {
    const m = kopie('k-extra', m => { mkdirSync(join(m, 'tijd/extra'), { recursive: true }); writeFileSync(join(m, 'tijd/extra/X__Y.json'), '[]'); });
    const h = controleerKluisHashes(m, mSha);
    return [h.fouten.some(f => f.startsWith('EXTRA') && f.includes('tijd/extra/X__Y.json')), h.fouten];
  });
  t('hashes: een andere verwachte manifest-hash wordt geweigerd', () => {
    const h = controleerKluisHashes(map, KLUIS_MANIFEST_SHA256);
    return [h.fouten.length === 1 && !h.manifest, h.fouten];
  });

  // 1b. de vaste gegevens (wijziging C en I) en de toets tegen de echte kluis
  t('vast: ECHT_VAST heeft 75 bestandshashes, 24 en 23 primaire paden, elk primair pad staat in de bijlage, in het juiste deel', () => {
    const h = ECHT_VAST.bestandHashes, k = Object.keys(h);
    const ok = ECHT_VAST.reeksbestanden === 75 && k.length === 75 && Object.values(h).every(x => /^[0-9a-f]{64}$/.test(x)) && new Set(Object.values(h)).size === 75 &&
      ECHT_VAST.coins.tijd === 24 && ECHT_VAST.coins.coin === 23 && PRIMAIR_VERWACHT.tijd.length === 24 && PRIMAIR_VERWACHT.coin.length === 23 &&
      new Set([...PRIMAIR_VERWACHT.tijd, ...PRIMAIR_VERWACHT.coin]).size === 47 && PRIMAIR_VERWACHT.tijd.every(p => p.startsWith('tijd/') && p in h) &&
      PRIMAIR_VERWACHT.coin.every(p => p.startsWith('coin/') && p in h) && k.filter(p => p.startsWith('tijd/')).length === 48 && k.filter(p => p.startsWith('coin/')).length === 27 &&
      h['tijd/bitstamp/BTC__btcusd.json'] === '1b3b5cf27e42f5e1695d24b0e380dc11669ed66dbe06ccacfcca0382600f7464' && Object.isFrozen(ECHT_VAST.bestandHashes);
    return [ok, { n: k.length }];
  });
  t('vast: controleerVast is leeg bij de eigen waarden en weigert 12 in plaats van 14 bestanden, 4 coins, een ontbrekend primair pad en een andere hash', () => {
    const v = vastVan(man);
    const goed = controleerVast(man, v);
    const a = controleerVast(man, { ...v, reeksbestanden: 12 }), b = controleerVast(man, { ...v, coins: { tijd: 4, coin: 5 } });
    const c = controleerVast(man, { ...v, primair: { tijd: v.primair.tijd.slice(1), coin: v.primair.coin } });
    const d = controleerVast(man, { ...v, bestandHashes: { ...v.bestandHashes, [P.eth]: 'f'.repeat(64) } });
    const e = controleerVast(man, ECHT_VAST);
    return [goed.length === 0 && a.length === 1 && a[0].includes('14 reeksbestanden, verwacht 12') && b.length === 1 && b[0].includes('deel tijd heeft 6 coins, verwacht 4') &&
      c.length === 1 && c[0].includes('primaire paden van deel tijd') && d.length === 1 && d[0].includes('ETH__ETH_USDT') && e.length >= 4, { goed, a, b, c, d, e }];
  });
  t('toets tegen de echte kluis: een map met een bestand met een hash uit de lijst wordt herkend; de nagemaakte kluis heeft er geen', () => {
    const lijst = new Set([...Object.values(KLUIS_BESTAND_HASHES), KLUIS_MANIFEST_SHA256]);
    const eigen = new Set([man.bestanden[P.eth].sha256]);
    return [echteKluisBestanden(map, lijst).length === 0 && echteKluisBestanden(map, eigen).join() === P.eth, null];
  });

  // 2. de laadcode
  const ruwTijd = laadDeel(map, man, 'tijd', TIJD), ruwCoin = laadDeel(map, man, 'coin', COIN);
  const r = (l: Reeks[], c: string) => l.find(x => x.coin === c)!;
  t('laden: de primaire reeks volgens het manifest (BTC bitstamp, DOGE de afgeleide DOGE_BTC, KAS gate), niet de andere reeks', () => {
    const btc = r(ruwTijd, 'BTC'), doge = r(ruwTijd, 'DOGE'), kas = r(ruwCoin, 'KAS');
    const btcEcht = JSON.parse(readFileSync(join(map, P.btc), 'utf8')) as Candle[];
    const ok = btc.bestand === P.btc && doge.bestand === P.doge && kas.bestand === 'coin/gate/KAS__KAS_USDT.json' &&
      D(btc.candles[0].tijd!) === '2013-01-01' && btc.candles.length === btcEcht.length && btc.candles.every((c, k) => c.close === btcEcht[k].close && c.high === btcEcht[k].high) &&
      D(doge.candles[0].tijd!) === '2014-01-21' && D(kas.candles[0].tijd!) === '2023-03-21' &&
      ruwTijd.map(x => x.coin).join() === 'BCH,BTC,DOGE,ETH,LTC,TRX' && ruwCoin.map(x => x.coin).join() === 'H,KAS,OKB,SPX,TST';
    return [ok, { btc: btc.bestand, doge: doge.bestand, kas: kas.bestand }];
  });
  t('laden: tot knipt af (DOGE t/m 2017-08-16 met de rest weggelaten; OKB één candle na 2026-11-29 weg; BCH 3 candles)', () => {
    const doge = r(ruwTijd, 'DOGE'), okb = r(ruwCoin, 'OKB'), bch = r(ruwTijd, 'BCH');
    const ok = D(doge.candles[doge.candles.length - 1].tijd!) === '2017-08-16' && doge.naTot === doge.totaal - doge.candles.length && doge.naTot > 600 &&
      okb.naTot === 1 && D(okb.candles[okb.candles.length - 1].tijd!) === '2026-11-29' && bch.candles.length === 3 && bch.totaal === 89 &&
      Object.keys(doge.candles[0]).sort().join() === 'close,high,low,open,tijd,volume';
    return [ok, { dogeNa: doge.naTot, okbNa: okb.naTot, bch: bch.candles.length }];
  });
  t('V8: een primaire reeks die pas na 2017-08-16 begint (TRX): 0 candles naar het harnas, 138 na tot, de tellingen over het hele bestand nagespeeld, en geen stuk in de set', () => {
    const trx = r(ruwTijd, 'TRX');
    const q = trx.kwaliteit as Record<string, any>;
    const set = setUitRuw(ruwTijd.map(x => [x.coin, x.candles] as const), TIJD.tot);
    return [trx.candles.length === 0 && trx.naTot === 138 && trx.totaal === 138 && q.n === 138 && q.van === '2018-01-24' && q.tot === '2018-06-10' && q.stukken.length === 1 &&
      trx.r2.totTot === 0 && trx.volume0.totTot === 0 && !set.some(c => c.sym.startsWith('TRX')), { n: trx.candles.length, naTot: trx.naTot, q: q.stukken }];
  });
  t('laden: de manifestvorm van versie 4 wordt geaccepteerd (een niet bewaarde reeks zonder bestand, coin-reeksen zonder veld bewaard, een uitgesloten coin)', () => {
    const eth = coinIn(man, 'tijd', 'ETH'), kas = coinIn(man, 'coin', 'KAS');
    const ok = eth.reeksen.some(x => x.bewaard === false && x.bestand === undefined) && kas.reeksen.every(x => !('bewaard' in x)) &&
      (man.tijd.uitgesloten ?? []).length === 1 && ruwTijd.length === 6 && ruwCoin.length === 5 && ruwTijd.every(x => x.r2.totTot === 0 && x.r3.totTot === 0 && x.volume0.totTot === 0);
    return [ok];
  });
  const setTijd = setUitRuw(ruwTijd.map(x => [x.coin, x.candles] as const), TIJD.tot);
  const setCoin = setUitRuw(ruwCoin.map(x => [x.coin, x.candles] as const), COIN.tot);
  t('laden: stukken() met 400 laat de juiste coins over (tijd BTC, DOGE, ETH, LTC#1, LTC#2; coin H, KAS, OKB, SPX; BCH en TST vallen af)', () => {
    const a = setTijd.map(c => c.sym).sort().join(), b = setCoin.map(c => c.sym).sort().join();
    const ltc1 = setTijd.find(c => c.sym === 'LTC#1')!, ltc2 = setTijd.find(c => c.sym === 'LTC#2')!;
    const ok = a === 'BTC,DOGE,ETH,LTC#1,LTC#2' && b === 'H,KAS,OKB,SPX' && ltc1.c.length === 744 && ltc2.c.length === 799 &&
      ltc1.laatsteDatum === '2015-06-01' && ltc2.datum[0] === '2015-06-10' && setTijd.every(c => c.tot === TIJD.tot) && setCoin.every(c => c.tot === COIN.tot);
    return [ok, { a, b }];
  });
  t('laden: een gat wordt behandeld zoals het harnas (een trade op de laatste bar van LTC#1 gaat uit op de open na het gat, reparatie gat)', () => {
    const c = setTijd.find(x => x.sym === 'LTC#1')!;
    const b = c.bars[c.bars.length - 1];
    const tr = ma.handel(c, b, ma.UITSTAPPEN.U4, 0.015, 0, TIJD.tot, false, { reparatie: true })!;
    const na = (c.ruw as Candle[]).find(x => D(x.tijd!) === '2015-06-10')!;
    return [tr.reparatie === 'gat' && tr.uitDatum === '2015-06-10' && tr.uitPrijs === na.open && tr.uitOpOpen, tr];
  });

  // 2b. R2 tot en met R5 (de besluiten vooraf), elk op een eigen nagemaakte kluis
  const variant = (naam: string, o: MaakOpties) => { const m = join(tmp, naam); maakKluis(m, 1, o); return { m, man: leesMan(m) }; };
  t('R2: een candle met null in high wordt weggelaten (telt t/m tot en in de periode, datum alleen in weggelatenR2); het harnas ziet een gat, ETH blijft één stuk', () => {
    const v = variant('k-r2', { wijzig: opDag(P.eth, '2016-03-10', c => { c.high = null; }) });
    const eth = r(laadDeel(v.m, v.man, 'tijd', TIJD), 'ETH');
    const set = setUitRuw([['ETH', eth.candles]], TIJD.tot);
    const ok = eth.r2.totTot === 1 && eth.r2.periode === 1 && eth.weggelatenR2.join() === '2016-03-10' && eth.candles.length === eth.totaal - 1 &&
      !eth.candles.some(c => D(c.tijd!) === '2016-03-10') && set.length === 1 && set[0].sym === 'ETH' && !set[0].datum.includes('2016-03-10') && set[0].datum.includes('2016-03-11') &&
      primReeks(v.man, 'tijd', 'ETH').kwaliteit!.ongeldig === 1;
    return [ok, { r2: eth.r2, w: eth.weggelatenR2, set: set.map(c => c.sym) }];
  });
  t('R2: vier candles met null in high (2016-10-01 t/m 04) maken een gat van 5 dagen; het tweede stuk (316 candles) valt onder 400 en weg, het eerste (420) blijft', () => {
    const v = variant('k-r2-stuk', { wijzig: (p, c) => { if (p === P.eth) for (const x of c) if (['2016-10-01', '2016-10-02', '2016-10-03', '2016-10-04'].includes(D(x.tijd as number))) x.high = null; return c; } });
    const eth = r(laadDeel(v.m, v.man, 'tijd', TIJD), 'ETH');
    const set = setUitRuw([['ETH', eth.candles]], TIJD.tot);
    return [eth.r2.totTot === 4 && set.length === 1 && set[0].sym === 'ETH' && set[0].c.length === 420 && set[0].laatsteDatum === '2016-09-30', { r2: eth.r2, set: set.map(c => [c.sym, c.c.length, c.laatsteDatum]) }];
  });
  t('R2: een prijs van 0 (open) wordt weggelaten; vóór de periode telt hij t/m tot maar niet in de periode', () => {
    const w = variant('k-r2-nul', { wijzig: opDag(P.btc, '2013-06-01', c => { c.open = 0; }) });
    const btc = r(laadDeel(w.m, w.man, 'tijd', TIJD), 'BTC');
    return [btc.r2.totTot === 1 && btc.r2.periode === 0 && btc.weggelatenR2.join() === '2013-06-01' && !btc.candles.some(c => D(c.tijd!) === '2013-06-01'), btc.r2];
  });
  t('R3: een eindige "ongeldige" candle (high onder het slot) blijft precies staan en telt; het manifest telt hem als ongeldig', () => {
    let orig: Rij | undefined;
    const v = variant('k-r3', { wijzig: opDag(P.doge, '2015-02-02', c => { c.high = (c.close as number) * 0.5; orig = { ...c }; }) });
    const doge = r(laadDeel(v.m, v.man, 'tijd', TIJD), 'DOGE');
    const c = doge.candles.find(x => D(x.tijd!) === '2015-02-02')!;
    return [doge.r3.totTot === 1 && doge.r3.periode === 1 && doge.r2.totTot === 0 && c.high === orig!.high && c.open === orig!.open && c.low === orig!.low && c.close === orig!.close &&
      primReeks(v.man, 'tijd', 'DOGE').kwaliteit!.ongeldig === 1, doge.r3];
  });
  t('R4: volume null wordt 0 en telt; volume 0 telt; beide blijven staan', () => {
    const v = variant('k-r4', { wijzig: (p, c) => { opDag(P.ltc, '2016-05-05', x => { x.volume = null; })(p, c); return opDag(P.spx, '2025-01-10', x => { x.volume = 0; })(p, c); } });
    const ltc = r(laadDeel(v.m, v.man, 'tijd', TIJD), 'LTC'), spx = r(laadDeel(v.m, v.man, 'coin', COIN), 'SPX');
    const lc = ltc.candles.find(x => D(x.tijd!) === '2016-05-05')!, sc = spx.candles.find(x => D(x.tijd!) === '2025-01-10')!;
    return [lc.volume === 0 && sc.volume === 0 && ltc.volume0.totTot === 1 && ltc.volume0.periode === 1 && spx.volume0.totTot === 1 && spx.volume0.periode === 1 &&
      ltc.r2.totTot === 0 && primReeks(v.man, 'tijd', 'LTC').kwaliteit!.nulVolume === 1, { ltc: ltc.volume0, spx: spx.volume0 }];
  });
  t('R4: een negatief volume laat het laden stoppen, zonder getal in de melding', () => {
    const v = variant('k-r4-neg', { wijzig: opDag(P.ltc, '2016-05-05', x => { x.volume = -3; }) });
    const m = melding(() => laadDeel(v.m, v.man, 'tijd', TIJD));
    return [m.endsWith('heeft een negatief volume') && !m.includes('-3'), m];
  });
  // R6: het formaat, direct op leesReeks.
  const fout = (naam: string, f: (c: Rij[]) => unknown) => {
    const m = join(tmp, `f-${naam}`); mkdirSync(m, { recursive: true });
    const c = maakCandles(SPECS_TIJD[6], 5);
    const ruw = f(c) ?? c;
    writeFileSync(join(m, 'x.json'), typeof ruw === 'string' ? ruw : JSON.stringify(ruw));
    return melding(() => leesReeks(m, 'x.json', 'ETH', TIJD));
  };
  t('R6: tijd in seconden, niet op middernacht, dubbel, dalend, getallen als tekst, een extra of ontbrekend veld, geen lijst, een leeg bestand: elk stopt, zonder prijs in de melding', () => {
    const m = {
      seconden: fout('sec', c => c.map(x => ({ ...x, tijd: (x.tijd as number) / 1000 }))),
      middernacht: fout('mid', c => { c[7].tijd = (c[7].tijd as number) + 3_600_000; }),
      dubbel: fout('dub', c => { c.splice(8, 0, { ...c[8] }); }),
      dalend: fout('dal', c => { const a = c[9]; c[9] = c[10]; c[10] = a; }),
      tekst: fout('tek', c => { c[11].open = String(c[11].open); }),
      extra: fout('ext', c => { c[12].x = 1; }),
      ontbreekt: fout('ont', c => { delete c[13].quoteVolume; }),
      geenLijst: fout('obj', () => '{"a":1}'),
      leeg: fout('leeg', () => '[]'),
      nulBytes: fout('nul', () => ''),
    };
    const ok = m.seconden.includes('candle 0 heeft een tijd buiten 2009') && m.middernacht.includes('candle 7 ligt niet op UTC-middernacht') &&
      m.dubbel.includes('candle 9 is niet strikt later') && m.dalend.includes('candle 10 is niet strikt later') && m.tekst.includes('candle 11 heeft in het veld open geen getal en geen null') &&
      m.extra.includes('candle 12 heeft niet precies de velden') && m.ontbreekt.includes('candle 13 heeft niet precies de velden') && m.geenLijst.includes('is geen lijst candles') &&
      m.leeg.endsWith('x.json is leeg') && m.nulBytes.includes('is geen geldige JSON') && !Object.values(m).some(x => /\d+\.\d/.test(x));
    return [ok, m];
  });

  // 2c. het manifest: primair vastpinnen (C) en de kwaliteitstellingen (B)
  const metMan = (f: (m: KluisManifest) => void) => { const m = kloon(man); f(m); return melding(() => laadDeel(map, m, 'tijd', TIJD)); };
  t('C: het primaire pad niet in bestanden, een verkeerde padvorm, een andere bron, een primaire reeks met bewaard false, een primair bestand dat niet in de reeksen staat: elk stopt', () => {
    const m = {
      nietInBestanden: metMan(x => { delete x.bestanden[P.eth]; }),
      vorm: metMan(x => { const c = coinIn(x, 'tijd', 'ETH'); c.primair.paar = 'ETH-USDT'; }),
      bron: metMan(x => { const c = coinIn(x, 'tijd', 'ETH'); c.primair.bron = 'bitfinex'; }),
      nietBewaard: metMan(x => { primReeks(x, 'tijd', 'ETH').bewaard = false; }),
      nietInReeksen: metMan(x => { const c = coinIn(x, 'tijd', 'ETH'); c.reeksen = c.reeksen.filter(y => y.bestand !== P.eth); }),
      reeksZonderBestand: metMan(x => { coinIn(x, 'tijd', 'BTC').reeksen.push({ bron: 'kraken', paar: 'XBTUSD', bewaard: true }); }),
    };
    const ok = m.nietInBestanden.includes('staat niet in bestanden') && m.vorm.includes('heeft niet de vorm') && m.bron.includes('heeft niet de vorm') &&
      m.nietBewaard.includes('is niet bewaard') && m.nietInReeksen.includes('staat 0 keer in zijn reeksen') && m.reeksZonderBestand.includes('bewaarde reeks zonder bestand');
    return [ok, m];
  });
  t('C: een dubbele coin, een coin die ook in uitgesloten staat, BTC die ontbreekt: elk stopt', () => {
    const dubbel = metMan(x => { x.tijd.coins.push(kloon(coinIn(x, 'tijd', 'ETH'))); });
    const uitgesl = metMan(x => { x.tijd.uitgesloten!.push({ coin: 'ETH' }); });
    const m2 = kloon(man); m2.tijd.coins = m2.tijd.coins.filter(c => c.coin !== 'BTC');
    const zonderBtc = melding(() => { const rw = laadDeel(map, m2, 'tijd', TIJD); return rekenTijd(rw, ma, stil); });
    return [dubbel.includes('staat twee keer') && uitgesl.includes('zowel in coins als in uitgesloten') && zonderBtc.includes('0 coins BTC, verwacht 1'), { dubbel, uitgesl, zonderBtc }];
  });
  t('B: een kwaliteitstelling in het manifest die niet klopt met het bestand stopt (nulVolume, stukken, gaten, n, een ontbrekend veld, het schone bereik, n in bestanden)', () => {
    const k = (f: (q: Record<string, any>) => void) => metMan(x => f(primReeks(x, 'tijd', 'LTC').kwaliteit!));
    const m = {
      nulVolume: k(q => { q.nulVolume += 1; }),
      stukken: k(q => { q.stukken[0].n -= 1; }),
      gaten: k(q => { q.gaten = []; }),
      n: k(q => { q.n += 1; }),
      ontbreekt: k(q => { delete q.sprongen; }),
      bereik: metMan(x => { coinIn(x, 'tijd', 'LTC').schoonBereik!.van = '2013-05-20'; }),
      bestandenN: metMan(x => { x.bestanden[P.ltc].n += 1; }),
    };
    const ok = m.nulVolume.includes('kwaliteitstelling nulVolume') && m.stukken.includes('kwaliteitstelling stukken') && m.gaten.includes('kwaliteitstelling gaten') &&
      m.n.includes('kwaliteitstelling n ') && m.ontbreekt.includes('kwaliteitstelling sprongen') && m.bereik.includes('schone bereik van LTC') && m.bestandenN.includes('aantal candles in bestanden');
    return [ok, m];
  });
  t('B: de tellingen van de nagemaakte kluis (LTC met een gat van 9 dagen) worden nagespeeld: 1 gat, 8 ontbrekende dagen, 2 stukken', () => {
    const ltc = r(ruwTijd, 'LTC'), q = ltc.kwaliteit as Record<string, any>;
    return [q.gaten.length === 1 && q.gaten[0].dagen === 9 && q.ontbrekendeDagenTotaal === 8 && q.stukken.length === 2 && q.stukkenVanMinstens400 === 2 && q.sprongen.length === 0, q.gaten];
  });

  // 3. periode en opwarmen
  const btcDatums = r(ruwTijd, 'BTC').candles.map(c => D(c.tijd!));
  t('periode: tijdkluis 1186 dagen 2014-05-19 t/m 2017-08-16; een dag te veel of te weinig weigert', () => {
    const d = periodeDatums(btcDatums, TIJD);
    const zonder = btcDatums.filter(x => x !== '2016-02-29');
    return [d.length === 1186 && d[0] === '2014-05-19' && d[1185] === '2017-08-16' && gooit(() => periodeDatums(zonder, TIJD), 'heeft 1185 dagen') &&
      gooit(() => periodeDatums(btcDatums, { ...TIJD, van: '2014-05-18' }), 'heeft 1187 dagen'), d.length];
  });
  t('V5: de melding van periodeDatums noemt alleen het aantal dagen en de vaste datums van het contract, geen datum uit de kluis', () => {
    const a = melding(() => periodeDatums(btcDatums.filter(x => x !== '2016-02-29'), TIJD));
    const b2 = melding(() => periodeDatums(btcDatums.filter(x => x !== '2014-05-19').concat(['2017-08-17']).sort(), { ...TIJD, tot: '2017-08-17' }));
    const datums = (m: string) => (m.match(/\d{4}-\d\d-\d\d/g) ?? []).filter(d => ![TIJD.van, TIJD.tot, '2017-08-17'].includes(d));
    return [a.includes('heeft 1185 dagen') && datums(a).length === 0 && b2.includes('eerste of de laatste dag wijkt af') && datums(b2).length === 0, { a, b2 }];
  });
  t('periode: een BTC-candle in de periode die R2 weglaat, maakt de periode 1185 dagen: stoppen', () => {
    const v = variant('k-btc-gat', { wijzig: opDag(P.btc, '2016-01-05', c => { c.low = null; }) });
    const rw = laadDeel(v.m, v.man, 'tijd', TIJD);
    return [gooit(() => periodeDatums(r(rw, 'BTC').candles.map(c => D(c.tijd!)), TIJD), 'heeft 1185 dagen'), r(rw, 'BTC').r2];
  });

  // Gevallen met de hand (zoals de kluisachtige toets van loop.ts). Dag t is 2014-01-01 plus t, 430 candles;
  // de periode is t420 t/m t429 (10 dagen, 9 met een g), daarvoor 420 candles opwarmen.
  //   C1: open = slot van gisteren (t0: 100), slot 100 + t, high = max(open, slot) + 2, low = min(open, slot) - 2.
  //       De lows stijgen 1 per dag: de meelopende stop wordt nooit geraakt.
  //   BTC (niet in de set): slot 100 + t (geval 1) of 100 + t t/m t424 en 50 vanaf t425 (geval 2); high 1,25 x
  //       max, low 0,75 x min. Poort = BTC boven EMA50 (breedte vervalt, 2 breedtereeksen): geval 1 elke dag open;
  //       geval 2 open t/m signaaldag t424, dicht vanaf t425; btcBoven200 idem.
  // Geval 1, de kampioen met één coin: t420 alleen kas (V = 1). t421: C1 op de open 520 met 1/5 = 0,2:
  //   S = 0,2 / (520 x 1,015) stuks, kas 0,8. V(t421..t428) = 0,8 + S x slot (521..528); t429 (laatste dag)
  //   gesloten op het slot 529 met 1,5%: V = 0,8 + S x 529 x 0,985. Eén trade.
  //   BTC houden: H = 1 / (520 x 1,015); V(t) = H x slot(t) voor t421..t429; nooit verkocht.
  //   Alle 9 dagen bull: som g bull = ln V(t429), bear 0. Gemiddeld mandje min BTC houden = (ln Vm - ln Vb) / 9.
  //   CAGR = V(t429)^(365/9) - 1; terugval = min over de dagen van V / lopende piek - 1.
  // Geval 2, BTC houden over een verzonnen BTC-reeks met een val: V = 1, H x 521, ..., H x 524, H x 50 (t425) ...
  //   H x 50 (t429). Bull-dagen t = 1..5 (datum t-1 = t420..t424), bear 6..9: som g bull = ln(50 H), bear 0.
  //   De piek blijft V = 1 (H x 524 < 1 door de kosten), dus terugval = 50 H - 1; CAGR = (50 H)^(365/9) - 1.
  const TT = (k: number) => Date.UTC(2014, 0, 1 + k), DD = (k: number) => D(TT(k));
  const reeks = (slot: (k: number) => number, hl: (o: number, c: number) => [number, number], n = 430): Candle[] =>
    Array.from({ length: n }, (_, k) => { const o = k === 0 ? 100 : slot(k - 1), c = slot(k), [h, l] = hl(o, c); return { open: o, high: h, low: l, close: c, volume: 1, tijd: TT(k) }; });
  const c1 = reeks(k => 100 + k, (o, c) => [Math.max(o, c) + 2, Math.min(o, c) - 2]);
  const periode: Periode = { naam: 'handtoets', deel: 'tijd', van: DD(420), tot: DD(429), dagen: 10 };
  const ds = Array.from({ length: 10 }, (_, k) => DD(420 + k));
  const leegTelling = { totTot: 0, periode: 0 };
  const alsReeks = (coin: string, candles: Candle[]): Reeks => ({ coin, bestand: 'x', candles, totaal: candles.length, naTot: 0, r2: leegTelling, r3: leegTelling, volume0: leegTelling, weggelatenR2: [], kwaliteit: {} });
  const hand = (val: boolean): ToetsUitslag => {
    const btc = reeks(k => (val && k >= 425 ? 50 : 100 + k), (o, c) => [1.25 * Math.max(o, c), 0.75 * Math.min(o, c)]);
    const markt = bouwMarkt(btc, { breedte: [btc, c1], breedteVervaltOnder20: true });
    return rekenToets({ periode, ruw: [alsReeks('C1', c1)], set: setUitRuw([['C1', c1]], DD(429)), datums: ds, markt, marktNaam: 'hand', ma, stap: stil });
  };
  const ddVan = (v: number[]) => { let p = -Infinity, m = 0; for (const x of v) { p = Math.max(p, x); m = Math.min(m, x / p - 1); } return m; };
  const h1 = hand(false);
  t('met de hand, geval 1: de kampioen koopt precies één coin; start met alleen kas; g, d, terugval, CAGR, bull en bear alleen over de periode', () => {
    const u = h1;
    const S = 0.2 / (520 * 1.015), H = 1 / (520 * 1.015);
    const vm = [1, ...[521, 522, 523, 524, 525, 526, 527, 528].map(x => 0.8 + S * x), 0.8 + S * 529 * 0.985];
    const vb = [1, ...[521, 522, 523, 524, 525, 526, 527, 528, 529].map(x => H * x)];
    const ok = u.mandje.vermogen.length === 10 && u.mandje.vermogen.every((x, k) => bijna(x, vm[k])) && u.mandje.trades === 1 &&
      u.btcHouden.vermogen.every((x, k) => bijna(x, vb[k])) && u.btcHouden.trades === 1 &&
      bijna(u.mandje.cagr, Math.pow(vm[9], 365 / 9) - 1) && bijna(u.mandje.terugval, ddVan(vm)) && bijna(u.btcHouden.cagr, Math.pow(vb[9], 365 / 9) - 1) &&
      u.bullDagen === 9 && u.bearDagen === 0 && bijna(u.mandje.somGBull, Math.log(vm[9])) && u.mandje.somGBear === 0 &&
      bijna(u.gemiddeldMandjeMinBtcHouden, (Math.log(vm[9]) - Math.log(vb[9])) / 9) && u.periode.dagenMetG === 9 && u.dagenBreedteVervalt === 10 &&
      u.coins.stukken.join() === 'C1' && u.bootstrap.n === 9 && u.bootstrap.blokken === 1;
    return [ok, { m: u.mandje.vermogen, b: u.btcHouden.vermogen, t: u.mandje.trades }];
  });
  t('met de hand, geval 2: BTC houden over een verzonnen BTC-reeks met een val; bull t1..t5, bear t6..t9', () => {
    const u = hand(true);
    const H = 1 / (520 * 1.015);
    const vb = [1, H * 521, H * 522, H * 523, H * 524, H * 50, H * 50, H * 50, H * 50, H * 50];
    const ok = u.btcHouden.vermogen.every((x, k) => bijna(x, vb[k])) && u.bullDagen === 5 && u.bearDagen === 4 &&
      bijna(u.btcHouden.somGBull, Math.log(50 * H)) && u.btcHouden.somGBear === 0 && bijna(u.btcHouden.terugval, 50 * H - 1) &&
      bijna(u.btcHouden.cagr, Math.pow(50 * H, 365 / 9) - 1);
    return [ok, { s: [u.btcHouden.somGBull, Math.log(50 * H), u.btcHouden.somGBear, u.btcHouden.terugval, 50 / 524 - 1, u.btcHouden.cagr, Math.pow(50 * H, 365 / 9) - 1], bull: u.bullDagen }];
  });

  // 3b. wijziging A: eindige getallen
  t('A: controleerEindig laat een goede toets door en weigert NaN of Infinity in een vermogen, een vermogen van 0, en NaN in CAGR, een gemiddelde of een bootstrapaantal', () => {
    const met = (f: (u: ToetsUitslag) => void) => { const u = { ...h1, mandje: { ...h1.mandje, vermogen: [...h1.mandje.vermogen] }, btcHouden: { ...h1.btcHouden, vermogen: [...h1.btcHouden.vermogen] }, bootstrap: kloon(h1.bootstrap) }; f(u); return gooit(() => controleerEindig(u), 'niet eindig'); };
    const goed = !gooit(() => controleerEindig(h1), 'niet eindig');
    const ok = goed && met(u => { u.mandje.vermogen[3] = NaN; }) && met(u => { u.btcHouden.vermogen[9] = Infinity; }) && met(u => { u.mandje.vermogen[5] = 0; }) &&
      met(u => { u.mandje.cagr = NaN; }) && met(u => { u.gemiddeldMandjeMinNu = Infinity; }) && met(u => { u.bootstrap.mandjeMinNu.aantal = NaN; }) && met(u => { u.btcHouden.somGBear = -Infinity; });
    return [ok, { goed }];
  });
  t('A: het uitslagobject zonder gaten: null, undefined, NaN, Infinity of een lege plek in een rij wordt gevonden', () => {
    const ok = zonderGaten({ a: [1, 'x', true, { b: 2 }] }) && !zonderGaten({ a: [1, null] }) && !zonderGaten({ a: NaN }) && !zonderGaten({ a: { b: Infinity } }) &&
      !zonderGaten({ a: undefined }) && !zonderGaten({ a: new Array(2) }) && zonderGaten(JSON.parse(JSON.stringify({ x: h1 })));
    return [ok];
  });
  t('A: eindoordeel() en verliestVanBtcHouden() gooien bij een niet-eindige invoer (NaN, Infinity), zonder getal in de melding', () => {
    const b = { cagr: 0.3, terugval: -0.8 };
    const ok = gooit(() => verliestVanBtcHouden({ cagr: NaN, terugval: -0.5 }, b), 'niet eindig') && gooit(() => verliestVanBtcHouden({ cagr: 0.1, terugval: -0.5 }, { cagr: 0.1, terugval: -Infinity }), 'niet eindig') &&
      gooit(() => eindoordeel({ mandje: { cagr: 0.1, terugval: -0.5 } as never, btcHouden: b as never, gemiddeldMandjeMinNu: NaN }), 'niet eindig') &&
      gooit(() => eindoordeel({ mandje: { cagr: Infinity, terugval: -0.5 } as never, btcHouden: b as never, gemiddeldMandjeMinNu: 0 }), 'niet eindig') &&
      melding(() => verliestVanBtcHouden({ cagr: NaN, terugval: -0.5 }, b)) === 'het eindoordeel kreeg een getal dat niet eindig is';
    return [ok];
  });

  t('A: een gemaakte BTC-reeks (alle prijzen x 1e-312, eindig en groter dan 0) maakt BTC houden oneindig: in de stille stand mislukt het rekenen in de controle op eindige getallen, zonder eindoordeel (geen rij)', () => {
    const klein = reeks(k => (100 + k) * 1e-312, (o, c) => [Math.max(o, c) * 1.01, Math.min(o, c) * 0.99]);
    const markt = bouwMarkt(klein, { breedte: [klein, c1], breedteVervaltOnder20: true });
    const geschreven: string[] = [];
    let rij: unknown;
    const st = rekenStil(stap => {
      const u = rekenToets({ periode, ruw: [alsReeks('C1', c1)], set: setUitRuw([['C1', c1]], DD(429)), datums: ds, markt, marktNaam: 'hand', ma, stap });
      stap('het eindoordeel (paragraaf 11)');
      rij = eindoordeel(u).rij;
      return rij;
    }, x => { geschreven.push(x); });
    return [!st.ok && st.stap === 'handtoets: controle op eindige getallen' && st.klasse === 'DataFout' && rij === undefined && st.vreemd === 0 && !geschreven.some(x => /Rij|\d+\.\d/.test(x)), { st, geschreven }];
  });

  // 4. de poort
  t('tijdkluis: de breedte-eis vervalt elke dag en de poort is alleen de BTC-voorwaarde; er is een dag waarop de breedte-eis zonder de optie dicht is en de poort toch open', () => {
    const m = marktTijd(ruwTijd), zonder = bouwMarkt(r(ruwTijd, 'BTC').candles, { breedte: ruwTijd.map(x => x.candles) });
    const d = periodeDatums(btcDatums, TIJD);
    const voorbeeld = d.find(x => m.btc50(x) && m.poortOpen(x) && !zonder.poortOpen(x) && !zonder.breedteStijgt(x));
    const ok = d.every(x => m.breedteVervalt(x) && m.poortOpen(x) === m.btc50(x)) && !!voorbeeld && d.some(x => !m.btc50(x));
    return [ok, { voorbeeld }];
  });
  // De coinkluis met een meegegeven hoofd-BTC en breedte (21 verzonnen reeksen, dus een echte breedte-eis).
  const hoofdBtc = maakCandles({ deel: 'coin', coin: 'B', bron: 'x', paar: 'x', van: '2022-01-01', tot: '2026-11-29', p0: 100, drift: 0.001, vol: 0.05 }, 77) as unknown as Candle[];
  const breedte = Array.from({ length: 21 }, (_, k) => maakCandles({ deel: 'coin', coin: 'B', bron: 'x', paar: 'x', van: '2022-01-01', tot: '2026-11-29', p0: 10, drift: 0, vol: 0.06 }, 200 + k) as unknown as Candle[]);
  const hoofdMarkt = bouwMarkt(hoofdBtc, { breedte });
  const hoofdDatums = hoofdBtc.map(c => D(c.tijd!));
  t('coinkluis: poort, BTC houden en bull-dagen komen uit de meegegeven hoofd-BTC en breedte (breedte-eis vervalt nergens)', () => {
    const u = rekenCoin(ruwCoin, hoofdMarkt, hoofdDatums, ma, stil);
    const d = periodeDatums(hoofdDatums, COIN);
    const ij = ijklijnen({ markt: hoofdMarkt, datums: d });
    const kamp = simuleer(setCoin, kampioen(), d, { markt: hoofdMarkt });
    const dicht = d.some(x => hoofdMarkt.btc50(x) && !hoofdMarkt.poortOpen(x));
    const ok = u.periode.dagen === 722 && B.bitGelijk(u.btcHouden.vermogen, ij.btcHouden.vermogen) && B.bitGelijk(u.btcBoven200.vermogen, ij.btcBoven200.vermogen) &&
      B.bitGelijk(u.mandje.vermogen, kamp.vermogen) && u.dagenBreedteVervalt === 0 && dicht && u.coins.coinsNaStukken.join() === 'H,KAS,OKB,SPX';
    return [ok, { dagen: u.periode.dagen, vervalt: u.dagenBreedteVervalt, dicht }];
  });
  t('H: de coinkluis-toets stopt als de breedte-eis op een dag vervalt (een Markt zonder breedte met de optie van de kluis)', () => {
    const zonderBreedte = bouwMarkt(hoofdBtc, { breedte: [], breedteVervaltOnder20: true });
    return [gooit(() => rekenCoin(ruwCoin, zonderBreedte, hoofdDatums, ma, stil), 'breedte-eis vervalt op een dag')];
  });
  t('tijdkluis: rekenTijd draait over 1186 dagen op de nagemaakte kluis, start met alleen kas, en de reeksen zijn eindig', () => {
    const u = rekenTijd(ruwTijd, ma, stil);
    const ok = u.periode.dagen === 1186 && u.datums[0] === '2014-05-19' && u.mandje.vermogen[0] === 1 && u.nu.vermogen[0] === 1 &&
      [u.mandje, u.nu, u.btcHouden, u.btcBoven200].every(s => s.vermogen.length === 1186 && s.vermogen.every(Number.isFinite)) &&
      u.mandje.trades > 0 && u.coins.coinsNaStukken.join() === 'BTC,DOGE,ETH,LTC' && u.dagenBreedteVervalt === 1186 && u.bootstrap.blokken === 14;
    return [ok, { trades: u.mandje.trades, coins: u.coins.coinsNaStukken }];
  });
  t('H: een lege tijdkluis-set stopt (BTC met 300 candles, korter dan 400, over een eigen korte periode)', () => {
    const btc300 = reeks(k => 100 + k, (o, c) => [Math.max(o, c) + 1, Math.min(o, c) - 1], 300);
    const p: Periode = { naam: 'kort', deel: 'tijd', van: DD(290), tot: DD(299), dagen: 10 };
    return [gooit(() => rekenTijd([alsReeks('BTC', btc300)], ma, stil, p), 'kort: na stukken() blijft geen enkele coin over')];
  });

  // 5. verliest van BTC houden, rij 2 en rij 3
  const b = { cagr: 0.30, terugval: -0.80 };
  t('oordeel: CAGR lager en terugval vergelijkbaar (2 pp minder diep): verliest, rij 2', () => {
    const m = { cagr: 0.20, terugval: -0.78 };
    const o = eindoordeel({ mandje: m as never, btcHouden: b as never, gemiddeldMandjeMinNu: 0.001 });
    return [verliestVanBtcHouden(m, b) && o.rij === 2 && o.beterDanNu === undefined, o];
  });
  t('oordeel: CAGR lager maar terugval meer dan 5 pp minder diep (10 pp): verliest niet, rij 3', () => {
    const m = { cagr: 0.20, terugval: -0.70 };
    const o = eindoordeel({ mandje: m as never, btcHouden: b as never, gemiddeldMandjeMinNu: 0.001 });
    return [!verliestVanBtcHouden(m, b) && o.rij === 3 && o.beterDanNu === true, o];
  });
  t('oordeel: CAGR hoger (terugval dieper): verliest niet, rij 3; beter dan Nu nee bij gemiddelde 0', () => {
    const m = { cagr: 0.40, terugval: -0.95 };
    const o = eindoordeel({ mandje: m as never, btcHouden: b as never, gemiddeldMandjeMinNu: 0 });
    return [!verliestVanBtcHouden(m, b) && o.rij === 3 && o.beterDanNu === false && o.oordeel.includes('komt er niet bij'), o];
  });
  t('oordeel: precies op de grens (terugval = BTC + 0,05 in drijvende komma): verliest; een stap erover niet; gelijke CAGR verliest niet', () => {
    const grens = b.terugval + 0.05;
    const op = verliestVanBtcHouden({ cagr: 0.2, terugval: grens }, b);
    const erover = verliestVanBtcHouden({ cagr: 0.2, terugval: grens + 1e-12 }, b);
    const gelijk = verliestVanBtcHouden({ cagr: 0.3, terugval: -0.9 }, b);
    return [op && !erover && !gelijk, { op, erover, gelijk }];
  });

  // 6. één opening (D), de logboekregels (E), geen finalisten (F) en de opties
  t('één opening: kluis.json of kluis.json.tmp in de namen (op schijf of uit een ref) is "bestaat"; pogingen tellen op; een gat in de nummers weigert', () => {
    const a = kluisPogingen(['app/scripts/loop/kluis-uitslag/kluis.poging-1.uitvoer.txt', 'kluis.poging-1.uitvoer.txt'], 'kluis');
    const b2 = kluisPogingen(['app/scripts/loop/kluis-uitslag/kluis.json', 'kluis.poging-1.uitvoer.txt'], 'kluis');
    const c = kluisPogingen(['kluis.poging-2.uitvoer.txt'], 'kluis');
    const tst = kluisPogingen(['kluis.json'], 'kluis-TEST');
    const tmpB = kluisPogingen(['kluis-TEST.json.tmp'], 'kluis-TEST');
    return [!a.bestaat && a.volgende === 2 && b2.bestaat && typeof c.volgende === 'string' && !tst.bestaat && tst.volgende === 1 && tmpB.bestaat, { a, b2, c }];
  });
  const X = 'a'.repeat(40), Y = 'b'.repeat(40), Z = 'c'.repeat(40);
  const slot = (nr: number, blob: string) => ({ naam: `${SLOT_NAAM}.poging-${nr}.lock`, inhoud: slotInhoud(nr, blob) });
  t('D: de regel van de opening (leeg: poging 1; slot zonder pogingbestand; slot met een andere blob; niet gecommit; gecommit met passend slot: poging 2; .tmp; onbekend slot; gat)', () => {
    const mislukt = (b: string) => `=== kluisrun ECHT, poging 1 ===\nScript app/scripts/loop/kluis.ts: blob ${b}; HEAD x; top y = z\n${TECHNISCH_MISLUKT} in stap s (DataFout). Er is geen uitslagbestand.\n`;
    const op = (o: Partial<Parameters<typeof controleerOpening>[0]>) => controleerOpening({ basis: 'kluis', test: false, namenSchijf: [], namenGit: [], namenElders: [], sloten: [], pogingTekst: () => mislukt(X), ...o });
    const leeg = op({}), slotZonder = op({ sloten: [slot(1, X)] }), andereBlob = op({ namenGit: ['kluis.poging-1.uitvoer.txt'], sloten: [slot(1, Y)] });
    const nietGecommit = op({ namenSchijf: ['kluis.poging-1.uitvoer.txt'], sloten: [slot(1, X)] });
    const goed = op({ namenSchijf: ['kluis.poging-1.uitvoer.txt'], namenGit: ['app/scripts/loop/kluis-uitslag/kluis.poging-1.uitvoer.txt'], sloten: [slot(1, X)] });
    const zonderSlot = op({ namenGit: ['kluis.poging-1.uitvoer.txt'] });
    const tmpU = op({ namenSchijf: ['kluis.json.tmp'] }), onbekend = op({ sloten: [{ naam: `${SLOT_NAAM}.lock`, inhoud: '' }] }), gat = op({ namenGit: ['kluis.poging-2.uitvoer.txt'] });
    const toets = controleerOpening({ basis: 'kluis-TEST', test: true, namenSchijf: ['kluis-TEST.poging-1.uitvoer.txt'], namenGit: [], namenElders: [], sloten: [slot(1, X)], pogingTekst: () => mislukt(X) });
    // V2: een eerdere poging die niet op "Technisch mislukt" eindigt, een geschreven uitslag meldt of niet eenduidig te lezen is; een uitslag in een andere worktree.
    const gc = { namenGit: ['kluis.poging-1.uitvoer.txt'], sloten: [slot(1, X)] };
    const nietMislukt = op({ ...gc, pogingTekst: () => `Script app/scripts/loop/kluis.ts: blob ${X}; x\nlaatste regel\n` });
    const metUitslag = op({ ...gc, pogingTekst: () => `Script app/scripts/loop/kluis.ts: blob ${X}; x\n${UITSLAG_GESCHREVEN} /p\n${TECHNISCH_MISLUKT} in fase f.\n` });
    const onleesbaar = op({ ...gc, pogingTekst: () => null });
    const elders = op({ namenElders: ['kluis.json'] }), eldersTmp = op({ namenElders: ['kluis.json.tmp'] });
    const v2 = nietMislukt.fouten.some(f => f.includes('eindigt niet op een regel')) && metUitslag.fouten.some(f => f.includes('eindigt niet op een regel')) &&
      onleesbaar.fouten.some(f => f.includes('niet eenduidig te lezen')) && elders.fouten.some(f => f.includes('andere worktree')) && eldersTmp.fouten.some(f => f.includes('bestaat al')) &&
      pogingMislukt(mislukt(X)) && !pogingMislukt(`${TECHNISCH_MISLUKT} x\nnog iets\n`);
    const ok = leeg.fouten.length === 0 && leeg.poging === 1 && slotZonder.fouten.some(f => f.includes('een opening loopt of is afgebroken')) &&
      andereBlob.fouten.some(f => f.includes('past niet bij zijn pogingbestand')) && nietGecommit.fouten.some(f => f.includes('niet gecommit')) &&
      goed.fouten.length === 0 && goed.poging === 2 && goed.blobs.get(1) === X && zonderSlot.fouten.some(f => f.includes('verwacht 1 tot en met 1')) &&
      tmpU.fouten.some(f => f.includes('bestaat al')) && onbekend.fouten.some(f => f.includes('onbekend slotbestand')) && gat.fouten.some(f => f.includes('verwacht 1 tot en met 1')) &&
      toets.fouten.length === 0 && toets.poging === 2 && v2;
    return [ok, { leeg, slotZonder: slotZonder.fouten, andereBlob: andereBlob.fouten, goed: goed.fouten, tmpU: tmpU.fouten }];
  });
  t('V6: de tekst van een eerdere poging komt uit de commit die het bestand toevoegde, en alleen als het daarna in geen ref veranderd is (een eigen git-repo in de tijdelijke map)', () => {
    const g = join(tmp, 'git-v6'); mkdirSync(join(g, 'd'), { recursive: true });
    const gg = (...a: string[]) => spawnSync('git', ['-c', 'user.name=toets', '-c', 'user.email=toets@voorbeeld.invalid', '-c', 'commit.gpgsign=false', ...a], { cwd: g, encoding: 'utf8' });
    gg('init', '-q', '-b', 'hoofd');
    writeFileSync(join(g, 'd/p.txt'), 'eerste\n'); gg('add', '.'); gg('commit', '-q', '-m', 'toevoegen');
    const goed = pogingUitGit(g, 'd/p.txt');
    gg('checkout', '-q', '-b', 'ander'); writeFileSync(join(g, 'd/p.txt'), 'veranderd\n'); gg('commit', '-q', '-am', 'veranderen'); gg('checkout', '-q', 'hoofd');
    const veranderd = pogingUitGit(g, 'd/p.txt');
    const nooit = pogingUitGit(g, 'd/niet.txt');
    return [goed === 'eerste\n' && veranderd === null && nooit === null, { goed, veranderd, nooit }];
  });
  t('E: KLUIS-SCRIPT (ontbreekt, twee keer, verkeerde blob, verkeerde toets, goed) en KLUIS-CODEFIX (herhaling zonder codefix, met dezelfde blob, goed, een ongeldige regel, vóór KLUIS-SCRIPT)', () => {
    const h = { blob: Y, toets: Z };
    const k = (tekst: string, n = 1, blobs = new Map<number, string>()) => controleerKluisRegels(tekst, h, n, blobs);
    const s1 = `KLUIS-SCRIPT blob=${Y} toets=${Z}`;
    const m = {
      ontbreekt: k('BEVROREN x\n'), twee: k(`${s1}\n${s1}\n`), blob: k(`KLUIS-SCRIPT blob=${X} toets=${Z}`), toets: k(`KLUIS-SCRIPT blob=${Y} toets=${X}`), goed: k(`a\n${s1}\nb`),
      zonderFix: k(`KLUIS-SCRIPT blob=${X} toets=${Z}`, 2, new Map([[1, X]])),
      zelfdeBlob: k(`KLUIS-SCRIPT blob=${X} toets=${Z}\nKLUIS-CODEFIX poging=2 blob=${X} toets=${Z}`, 2, new Map([[1, X]])),
      fixGoed: k(`KLUIS-SCRIPT blob=${X} toets=${Z}\nKLUIS-CODEFIX poging=2 blob=${Y} toets=${Z}`, 2, new Map([[1, X]])),
      fixAnder: k(`KLUIS-SCRIPT blob=${X} toets=${Z}\nKLUIS-CODEFIX poging=2 blob=${Z} toets=${Z}`, 2, new Map([[1, X]])),
      fixToets: k(`KLUIS-SCRIPT blob=${X} toets=${Z}\nKLUIS-CODEFIX poging=2 blob=${Y} toets=${X}`, 2, new Map([[1, X]])),
      fixOud: k(`KLUIS-SCRIPT blob=${X} toets=${Z}\nKLUIS-CODEFIX poging=2 blob=${Y}`, 2, new Map([[1, X]])),
      fixTeVroeg: k(`KLUIS-CODEFIX poging=2 blob=${Y} toets=${Z}\nKLUIS-SCRIPT blob=${X} toets=${Z}`, 2, new Map([[1, X]])),
      fixBijPoging1: k(`${s1}\nKLUIS-CODEFIX poging=2 blob=${Y} toets=${Z}`),
      ongeldig: k(`${s1}\nKLUIS-SCRIPT blob=${Y}`),
    };
    const ok = m.ontbreekt.some(f => f.includes('0 regels KLUIS-SCRIPT')) && m.twee.some(f => f.includes('2 regels KLUIS-SCRIPT')) && m.blob.some(f => f.includes('blob is niet de git-blob van kluis.ts')) &&
      m.toets.some(f => f.includes('toets is niet de git-blob')) && m.goed.length === 0 && m.zonderFix.some(f => f.includes('verwacht 2 tot en met 2')) &&
      m.zelfdeBlob.some(f => f.includes('een herhaling vraagt een codefix')) && m.fixGoed.length === 0 && m.fixAnder.some(f => f.includes('KLUIS-CODEFIX poging=2: blob is niet de git-blob')) &&
      m.fixToets.some(f => f.includes('KLUIS-CODEFIX poging=2: toets is niet de git-blob')) && m.fixOud.some(f => f.includes('niet in de vorm')) &&
      m.fixTeVroeg.some(f => f.includes('vóór de regel KLUIS-SCRIPT')) && m.fixBijPoging1.some(f => f.includes('verwacht geen')) && m.ongeldig.some(f => f.includes('niet in de vorm'));
    return [ok, m];
  });
  t('E: het harnas leest regels met KLUIS- niet (leesLogboek en controleerLogboek geven op het logboek aan de top hetzelfde met en zonder de twee regels)', () => {
    const bev = JSON.parse(readFileSync(join(HIER, 'bevroren.json'), 'utf8')) as { tak: string };
    const r0 = spawnSync('git', ['show', `refs/heads/${bev.tak}:docs/algoritme-loop-logboek.md`], { cwd: APP, encoding: 'utf8' });
    const basis = r0.stdout;
    const met = `${basis.replace(/\n?$/, '\n')}KLUIS-SCRIPT blob=${X} toets=${Z}\nKLUIS-CODEFIX poging=2 blob=${Y} toets=${Z}\nKLUIS-onzin\n`;
    const a = leesLogboek(basis), b2 = leesLogboek(met);
    const ok = r0.status === 0 && basis.length > 100 && JSON.stringify(a) === JSON.stringify(b2) && JSON.stringify(controleerLogboek(a, true)) === JSON.stringify(controleerLogboek(b2, true)) &&
      b2.regels.length > 0 && !b2.regels.some(x => x.tekst.startsWith('KLUIS-'));
    return [ok, { fouten: b2.fouten }];
  });
  t('F en V4: geen finalisten: verworpen en gemeten gaan door; kandidaat, bewezen, een onleesbare uitkomst, een id met VOOR-RUN zonder uitslagbestand of ZONDER-UITSLAG, en een lege map weigeren', () => {
    const u = (x: string) => JSON.stringify({ id: 'H1', beoordeling: { uitkomst: x } });
    const goed = controleerGeenFinalisten([{ naam: 'H1.json', tekst: u('verworpen') }, { naam: 'H6.json', tekst: u('gemeten') }], ['H1', 'H6', 'H9'], ['H9']);
    const kand = controleerGeenFinalisten([{ naam: 'H8.json', tekst: u('kandidaat') }], ['H8'], []), bew = controleerGeenFinalisten([{ naam: 'H2.json', tekst: u('bewezen') }], [], []);
    const kapot = controleerGeenFinalisten([{ naam: 'H3.json', tekst: '{' }], [], []);
    // V4: een id met VOOR-RUN zonder uitslagbestand en zonder ZONDER-UITSLAG; een onleesbaar bestand voor zo'n id; een lege map.
    const zonder = controleerGeenFinalisten([{ naam: 'H1.json', tekst: u('verworpen') }], ['H1', 'H7v'], []);
    const kapotId = controleerGeenFinalisten([{ naam: 'H1.json', tekst: '{"beoordeling":{}}' }], ['H1'], []);
    const leeg = controleerGeenFinalisten([], [], []);
    return [goed.length === 0 && kand.length === 1 && kand[0].includes('kandidaat') && bew.length === 1 && kapot[0].includes('geen leesbare uitkomst') &&
      zonder.length === 1 && zonder[0].includes('H7v heeft een regel VOOR-RUN maar geen leesbaar uitslagbestand') && kapotId.length === 2 && leeg.length === 1 && leeg[0].includes('geen enkel uitslagbestand'),
      { goed, kand, bew, kapot, zonder, kapotId, leeg }];
  });
  t('opties: de echte run kan geen testvlag, manifest-hash, uitvoermap, slotmap, logboek of --vast meekrijgen, en gebruikt de gedeelde git-map; een toets niet de echte hash, een map in de repo of de gedeelde git-map; --worktrees en --haak alleen bij --test', () => {
    const tv = (extra: string[]) => leesOpties(['--kluis', '/x', '--test', '--manifest-sha', 'a'.repeat(64), '--uit', '/tmp/y', '--slotmap', '/tmp/s', '--logboek', '/tmp/l', ...extra]);
    const ok = ['--manifest-sha', '--uit', '--slotmap', '--logboek', '--vast', '--worktrees', '--haak'].every(o => gooit(() => leesOpties(['--kluis', '/x', o, '/tmp/q']), 'horen alleen bij --test')) &&
      gooit(() => leesOpties(['--kluis', '/x', '--zonder-reproductie']), 'horen alleen bij --test') &&
      gooit(() => leesOpties(['--kluis', '/x', '--test', '--manifest-sha', KLUIS_MANIFEST_SHA256, '--uit', '/tmp/y', '--slotmap', '/tmp/s', '--logboek', '/tmp/l']), 'echte kluis') &&
      gooit(() => leesOpties(['--kluis', '/x', '--test', '--manifest-sha', 'a'.repeat(64), '--uit', join(APP, 'scripts'), '--slotmap', '/tmp/s', '--logboek', '/tmp/l']), 'buiten de repo') &&
      gooit(() => leesOpties(['--kluis', '/x', '--test', '--manifest-sha', 'a'.repeat(64), '--uit', '/tmp/y', '--slotmap', gitGedeeldeMap(), '--logboek', '/tmp/l']), 'gedeelde git-map') &&
      gooit(() => leesOpties(['--kluis', '/x', '--test', '--manifest-sha', 'a'.repeat(64), '--uit', '/tmp/y']), 'vraagt --uit') &&
      gooit(() => leesOpties(['--kluis', '/x', '--kluis', '/y']), 'twee keer') &&
      gooit(() => tv(['--haak', 'iets']), '--haak is') && tv(['--haak', 'fout-na-uitslag']).haak?.soort === 'fout-na-uitslag' && tv(['--haak', 'wijzig-na-vooraf:tijd/a.json']).haak?.soort === 'wijzig-na-vooraf' &&
      leesOpties(['--kluis', '/x']).manifestSha === KLUIS_MANIFEST_SHA256 && !leesOpties(['--kluis', '/x']).test && leesOpties(['--kluis', '/x']).vast === ECHT_VAST &&
      leesOpties(['--kluis', '/x']).slotmap === gitGedeeldeMap() && gitGedeeldeMap().endsWith('.git') && existsSync(gitGedeeldeMap()) && tv([]).vast === undefined;
    return [ok, { gedeeld: gitGedeeldeMap() }];
  });
}

// --- toetsen via de CLI (kindprocessen) -----------------------------------------------------------

interface Uitkomst { status: number | null; stdout: string; stderr: string }
const draai = (args: string[]): Uitkomst => {
  const r = spawnSync('node', ['--disallow-code-generation-from-strings', '--import', 'tsx', 'scripts/loop/kluis.ts', ...args], { cwd: APP, encoding: 'utf8', maxBuffer: 1 << 28 });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
};
const blobVan = (rel: string) => spawnSync('git', ['hash-object', rel], { cwd: APP, encoding: 'utf8' }).stdout.trim();
interface Run { kluis: string; sha: string; uit: string; slot: string; logboek: string; zonder?: boolean; vast?: string; worktrees?: string; haak?: string }
const testArgs = (r: Run) => ['run', '--kluis', r.kluis, '--test', '--manifest-sha', r.sha, '--uit', r.uit, '--slotmap', r.slot, '--logboek', r.logboek,
  ...(r.vast ? ['--vast', r.vast] : []), ...(r.worktrees ? ['--worktrees', r.worktrees] : []), ...(r.haak ? ['--haak', r.haak] : []), ...(r.zonder === false ? [] : ['--zonder-reproductie'])];

// De uitvoer vóór het uitslagbestand, met paden, hashes en datums weggehaald: wat overblijft mag geen
// enkel getal met decimalen bevatten, en moet bij twee kluizen met dezelfde datums maar andere prijzen
// gelijk zijn (dan hangt het niet van een prijs af).
function voorUitslag(tekst: string): string {
  const k = tekst.indexOf(UITSLAG_GESCHREVEN);
  return k < 0 ? tekst : tekst.slice(0, k);
}
function normaal(tekst: string, paden: string[]): string {
  let s = tekst;
  for (const p of paden) s = s.split(p).join('<PAD>');
  return s.replace(/\b[0-9a-f]{40,64}\b/g, '<HASH>').replace(/v\d+\.\d+\.\d+/g, '<NODE>');
}
function stilOk(tekst: string, uitslag: unknown, paden: string[]) {
  const n = normaal(voorUitslag(tekst), paden);
  const decimalen = n.match(/\d+\.\d+/g) ?? [];
  // Elk niet-geheel getal uit het uitslagbestand, in een paar gangbare vormen.
  const getallen: number[] = [];
  const loop = (x: unknown) => { if (typeof x === 'number') { if (!Number.isInteger(x)) getallen.push(x); } else if (x && typeof x === 'object') for (const y of Object.values(x)) loop(y); };
  loop(uitslag);
  const gevonden = getallen.slice(0, 200000).filter(g => [String(g), g.toFixed(2), g.toFixed(4), (g * 100).toFixed(1), (g * 100).toFixed(2)].some(v => v.length >= 4 && n.includes(v)));
  return { decimalen, gevonden: [...new Set(gevonden)].slice(0, 5), procent: n.includes('%') };
}

async function cli(tmp: string, groepen: { basis: boolean; nieuw: boolean }) {
  const paden = [tmp, APP, join(APP, '..')];
  const blob = blobVan('scripts/loop/kluis.ts'), toetsBlob = blobVan('scripts/loop/kluis.toets.ts');
  const lb = (naam: string, regels: string[]) => { const p = join(tmp, `logboek-${naam}.md`); writeFileSync(p, `# toetslogboek\n${regels.join('\n')}\n`); return p; };
  const goedLb = lb('goed', [`KLUIS-SCRIPT blob=${blob} toets=${toetsBlob}`]);
  const u = (n: string) => join(tmp, `uit-${n}`), s = (n: string) => join(tmp, `slot-${n}`);
  const leesUit = (m: string) => JSON.parse(readFileSync(join(m, 'kluis-TEST.json'), 'utf8'));
  const poging = (m: string, nr = 1) => { const p = join(m, `kluis-TEST.poging-${nr}.uitvoer.txt`); return existsSync(p) ? readFileSync(p, 'utf8') : ''; };
  const kA = join(tmp, 'cli-kluis-a'), sA = maakKluis(kA, 1);
  const kC = join(tmp, 'cli-kluis-kort'), sC = maakKluis(kC, 1, { variant: 'kort' });
  const run = (n: string, kluis: string, sha: string, extra: Partial<Run> = {}) => draai(testArgs({ kluis, sha, uit: u(n), slot: s(n), logboek: goedLb, ...extra }));

  if (groepen.basis) {
    const kB = join(tmp, 'cli-kluis-b'), sB = maakKluis(kB, 2);
    const kD = join(tmp, 'cli-kluis-veranderd');
    cpSync(kA, kD, { recursive: true });
    const pD = join(kD, 'coin/gate/H__H_USDT.json'); const bD = readFileSync(pD); bD[20] = bD[20] === 0x35 ? 0x36 : 0x35; writeFileSync(pD, bD);
    const vastA = join(tmp, 'vast-a.json'); writeFileSync(vastA, JSON.stringify(vastVan(leesMan(kA))));

    // R1: met reproductie op de echte hoofddata, met de vaste gegevens van de nagemaakte kluis (--vast).
    const r1 = run('1', kA, sA, { zonder: false, vast: vastA });
    const x1 = existsSync(join(u('1'), 'kluis-TEST.json')) ? leesUit(u('1')) : undefined;
    t('CLI R1 (met reproductie en --vast): exitcode 0, soort TEST, reproductie ja, beide toetsen, de regels vooraf, het slot van poging 1 in de slotmap', () => {
      const ok = r1.status === 0 && !!x1 && x1.soort === 'TEST' && x1.reproductie.gedaan === true && x1.reproductie.regels.length === 7 &&
        x1.reproductie.regels.every((r: string) => r.startsWith('ja')) && x1.tijdkluis.periode.dagen === 1186 && x1.coinkluis.periode.dagen === 722 && x1.vreemdeSchrijfacties === 0 &&
        JSON.stringify(x1.regelsVooraf) === JSON.stringify(REGELS_VOORAF) && poging(u('1')).includes('R6. Elke andere afwijking') && poging(u('1')).includes('gelijk aan de vaste lijst (TEST: uit --vast)') &&
        readFileSync(join(s('1'), `${SLOT_NAAM}.poging-1.lock`), 'utf8') === slotInhoud(1, blob) && x1.script.blob === blob && x1.toets.blob === toetsBlob &&
        !existsSync(join(u('1'), 'kluis-TEST.json.tmp'));
      return [ok, { status: r1.status, err: r1.stderr.slice(-1500) }];
    });
    t('CLI R1: periode en opwarmen (eerste dag 2014-05-19 en 2024-12-08 met alleen kas), coins na stukken, BTC houden met de hand op de BTC-reeks van de nagemaakte kluis', () => {
      if (!x1) return [false];
      const btc = JSON.parse(readFileSync(join(kA, P.btc), 'utf8')) as Candle[];
      const per = new Map(btc.map(c => [D(c.tijd!), c]));
      const d: string[] = x1.tijdkluis.datums;
      const H = 1 / (per.get(d[1])!.open * 1.015);
      const vb = d.map((x, k) => (k === 0 ? 1 : H * per.get(x)!.close));
      const ok = d[0] === '2014-05-19' && d[1185] === '2017-08-16' && x1.coinkluis.datums[0] === '2024-12-08' && x1.coinkluis.datums[721] === '2026-11-29' &&
        x1.tijdkluis.mandje.vermogen[0] === 1 && x1.coinkluis.mandje.vermogen[0] === 1 && x1.tijdkluis.btcHouden.vermogen.every((v: number, k: number) => bijna(v, vb[k])) &&
        x1.tijdkluis.coins.coinsNaStukken.join() === 'BTC,DOGE,ETH,LTC' && x1.coinkluis.coins.coinsNaStukken.join() === 'H,KAS,OKB,SPX' &&
        x1.tijdkluis.dagenBreedteVervalt === 1186 && x1.coinkluis.dagenBreedteVervalt === 0 && [2, 3].includes(x1.eindoordeel.rij) &&
        Object.keys(x1.kluis.reeksbestanden).length === 14 && x1.tijdkluis.coins.primair.some((y: any) => y.coin === 'TRX' && y.candlesTotEinde === 0 && y.candlesNaEinde === 138) && x1.finalisten.length === 0;
      return [ok, { d0: d[0], rij: x1.eindoordeel.rij }];
    });
    t('CLI R1: stille stand: vóór het uitslagbestand geen getal met decimalen, geen procent, geen getal uit de uitslag', () => {
      if (!x1) return [false];
      const st = stilOk(poging(u('1')) + r1.stderr, x1, paden);
      return [st.decimalen.length === 0 && st.gevonden.length === 0 && !st.procent && poging(u('1')).includes(UITSLAG_GESCHREVEN), st];
    });

    // R2 en R3: determinisme. R4: dezelfde datums, andere prijzen.
    const r2 = run('2', kA, sA), r3 = run('3', kA, sA), r4 = run('4', kB, sB);
    t('CLI determinisme: twee runs op dezelfde nagemaakte kluis geven byte voor byte hetzelfde uitslagbestand, op de paden van uitvoer en slot na', () => {
      const a = readFileSync(join(u('2'), 'kluis-TEST.json'), 'utf8'), b2 = readFileSync(join(u('3'), 'kluis-TEST.json'), 'utf8');
      return [r2.status === 0 && r3.status === 0 && a === b2, { s2: r2.status, s3: r3.status, e: r2.stderr.slice(-800) }];
    });
    t('CLI stille stand: de uitvoer vóór het uitslagbestand is bij andere prijzen (zelfde datums) gelijk, op paden en hashes na; de uitslag verschilt wel', () => {
      const a = normaal(voorUitslag(poging(u('2'))), paden).split('cli-kluis-a').join('K'), b2 = normaal(voorUitslag(poging(u('4'))), paden).split('cli-kluis-b').join('K');
      const verschilt = leesUit(u('2')).tijdkluis.mandje.sha256 !== leesUit(u('4')).tijdkluis.mandje.sha256;
      const regels = (x: string) => x.split('\n').map(y => y.replace(/(uit|slot)-\d/g, '$1-N'));
      const ra = regels(a), rb = regels(b2);
      const eerste = ra.findIndex((x, k) => x !== rb[k]);
      return [r4.status === 0 && eerste < 0 && ra.length === rb.length && verschilt, { eerste, a: ra[eerste], b: rb[eerste] }];
    });

    // R5: tweede run op dezelfde uitvoermap en slotmap.
    const r5 = run('2', kA, sA);
    t('CLI één opening: een tweede run op dezelfde uitvoermap wordt geweigerd vóór een uitvoerbestand en vóór een nieuw slot', () =>
      [r5.status === 1 && r5.stderr.includes('kluis-TEST.json of kluis-TEST.json.tmp bestaat al') && !existsSync(join(u('2'), 'kluis-TEST.poging-2.uitvoer.txt')) &&
        !existsSync(join(s('2'), `${SLOT_NAAM}.poging-2.lock`)), r5.stderr.slice(-800)]);

    // R6: geforceerde fout halverwege (na de tijdkluis-toets, in de coinkluis-toets).
    const r6 = run('6', kC, sC);
    t('CLI fout halverwege: exitcode 1, geen uitslagbestand, alleen stap en klasse, geen getal met decimalen in alle uitvoer', () => {
      const tekst = poging(u('6'));
      const alles = normaal(tekst + r6.stdout + r6.stderr, paden);
      const ok = r6.status === 1 && !existsSync(join(u('6'), 'kluis-TEST.json')) && tekst.includes('Technisch mislukt in stap coinkluis-toets: de coins') &&
        tekst.includes('(DataFout)') && tekst.includes('tijdkluis-toets: controle op eindige getallen') && !(alles.match(/\d+\.\d+/g)) && !alles.includes('%') && !alles.includes('geen enkele coin') &&
        pogingMislukt(tekst) && !tekst.includes('GEWEIGERD');
      return [ok, { status: r6.status, staart: tekst.slice(-600) }];
    });

    // R7: een gewijzigd reeksbestand. Sinds V1 een weigering vóór het slot en het pogingbestand (geen
    // poging), met de afwijkende hash in de melding; vroeger was dit een ongeldige poging.
    const r7 = run('7', kD, sA);
    t('CLI hashes (V1): een gewijzigd reeksbestand wordt geweigerd vóór het slot en het pogingbestand, met de hash in de melding', () =>
      [r7.status === 1 && r7.stderr.includes('Kluisrun draait niet (vóór het uitvoerbestand, kost geen poging)') && r7.stderr.includes('VERANDERD  coin/gate/H__H_USDT.json') &&
        /nee  [0-9a-f]{64}  coin\/gate\/H__H_USDT\.json/.test(r7.stderr) && !existsSync(join(u('7'), 'kluis-TEST.poging-1.uitvoer.txt')) && !existsSync(s('7')), r7.stderr.slice(-600)]);
    // R8: de echte modus weigert testopties.
    const r8 = draai(['run', '--kluis', kA, '--manifest-sha', sA]);
    t('CLI: de echte modus weigert een eigen manifest-hash (geen uitvoerbestand)', () => [r8.status === 1 && r8.stderr.includes('horen alleen bij --test'), r8.stderr]);
  }

  if (groepen.nieuw) {
    const geenPoging = (n: string) => !existsSync(join(u(n), 'kluis-TEST.poging-1.uitvoer.txt')) && !existsSync(join(u(n), 'kluis-TEST.json'));
    // N1: het slot. Eerst een gewone run (slot poging 1 in slot-n1), dan een run met een andere uitvoermap
    // maar dezelfde slotmap (zoals een andere worktree): geweigerd vóór een uitvoerbestand.
    const n1 = run('n1', kA, sA);
    const n1b = draai(testArgs({ kluis: kA, sha: sA, uit: u('n1b'), slot: s('n1'), logboek: goedLb }));
    t('CLI D: een tweede opening vanuit een andere uitvoermap met dezelfde slotmap wordt geweigerd vóór het uitvoerbestand', () =>
      [n1.status === 0 && n1b.status === 1 && n1b.stderr.includes('het slot van poging 1 bestaat, maar er zijn 0 gecommitte pogingbestanden') && geenPoging('n1b') &&
        readdirSync(s('n1')).join() === `${SLOT_NAAM}.poging-1.lock`, { n1: n1.stderr.slice(-400), n1b: n1b.stderr.slice(-600) }]);
    // N2 en N3: de regel KLUIS-SCRIPT.
    const n2 = run('n2', kA, sA, { logboek: lb('leeg', ['VARIANTRONDE-DICHT']) });
    const n3 = run('n3', kA, sA, { logboek: lb('verkeerd', [`KLUIS-SCRIPT blob=${'0'.repeat(40)} toets=${toetsBlob}`]) });
    t('CLI E: zonder regel KLUIS-SCRIPT of met een verkeerde blob geweigerd vóór het uitvoerbestand, zonder slot', () =>
      [n2.status === 1 && n2.stderr.includes('0 regels KLUIS-SCRIPT') && n3.status === 1 && n3.stderr.includes('KLUIS-SCRIPT: blob is niet de git-blob van kluis.ts') &&
        geenPoging('n2') && geenPoging('n3') && !existsSync(s('n2')) && !existsSync(s('n3')), { n2: n2.stderr.slice(-500), n3: n3.stderr.slice(-500) }]);
    // N4 en N5: een herhaling na een technisch mislukte poging (de korte kluis), zonder codefix en met
    // een codefix-regel waarvan de blob gelijk is aan die van poging 1.
    const n4a = run('n4', kC, sC);
    const n4 = run('n4', kC, sC);
    const n5 = run('n4', kC, sC, { logboek: lb('zelfde', [`KLUIS-SCRIPT blob=${blob} toets=${toetsBlob}`, `KLUIS-CODEFIX poging=2 blob=${blob} toets=${toetsBlob}`]) });
    t('CLI E: een herhaling zonder regel KLUIS-CODEFIX, en met een codefix zonder nieuwe blob, wordt geweigerd; er komt geen poging 2', () =>
      [n4a.status === 1 && poging(u('n4')).includes('Technisch mislukt in stap') && n4.status === 1 && n4.stderr.includes('KLUIS-CODEFIX noemen poging geen, verwacht 2 tot en met 2') &&
        n5.status === 1 && n5.stderr.includes('een herhaling vraagt een codefix') && !existsSync(join(u('n4'), 'kluis-TEST.poging-2.uitvoer.txt')) &&
        !existsSync(join(s('n4'), `${SLOT_NAAM}.poging-2.lock`)), { n4: n4.stderr.slice(-500), n5: n5.stderr.slice(-500) }]);
    // N6: een herhaling die het slot passeert: poging 1 had een andere blob (nagemaakt: pogingbestand en
    // slot met blob f...f), het logboek noemt KLUIS-SCRIPT met die blob en KLUIS-CODEFIX poging=2 met de
    // huidige; de run wordt poging 2 en schrijft het slot van poging 2.
    const oud = 'f'.repeat(40);
    mkdirSync(u('n6'), { recursive: true }); mkdirSync(s('n6'), { recursive: true });
    writeFileSync(join(u('n6'), 'kluis-TEST.poging-1.uitvoer.txt'), `=== kluisrun TEST, poging 1 ===\nScript app/scripts/loop/kluis.ts: blob ${oud}; HEAD x; top y = z\nTechnisch mislukt in stap x (DataFout).\n`);
    writeFileSync(join(s('n6'), `${SLOT_NAAM}.poging-1.lock`), slotInhoud(1, oud));
    const n6 = run('n6', kA, sA, { logboek: lb('fix', [`KLUIS-SCRIPT blob=${oud} toets=${toetsBlob}`, 'tekst ertussen', `KLUIS-CODEFIX poging=2 blob=${blob} toets=${toetsBlob}`]) });
    t('CLI D en E: een herhaling na een codefix met een nieuwe blob passeert het slot: poging 2, slot 2, uitslag met poging 2', () => {
      const x = existsSync(join(u('n6'), 'kluis-TEST.json')) ? leesUit(u('n6')) : undefined;
      return [n6.status === 0 && !!x && x.poging === 2 && poging(u('n6'), 2).includes('poging 2') && readFileSync(join(s('n6'), `${SLOT_NAAM}.poging-2.lock`), 'utf8') === slotInhoud(2, blob), n6.stderr.slice(-600)];
    });
    // N7: een achtergebleven .tmp.
    mkdirSync(u('n7'), { recursive: true }); writeFileSync(join(u('n7'), 'kluis-TEST.json.tmp'), '{');
    const n7 = run('n7', kA, sA);
    t('CLI G: een achtergebleven kluis-TEST.json.tmp telt als uitslag: geweigerd vóór het uitvoerbestand', () =>
      [n7.status === 1 && n7.stderr.includes('kluis-TEST.json of kluis-TEST.json.tmp bestaat al') && !existsSync(join(u('n7'), 'kluis-TEST.poging-1.uitvoer.txt')), n7.stderr.slice(-500)]);
    // N9: R2 tot en met R5 door de hele run.
    const kR = join(tmp, 'cli-kluis-rommel');
    const sR = maakKluis(kR, 1, { wijzig: (p, c) => {
      opDag(P.eth, '2016-03-10', x => { x.high = null; })(p, c);
      opDag(P.btc, '2013-06-01', x => { x.close = 0; })(p, c);
      opDag(P.doge, '2015-02-02', x => { x.high = (x.close as number) * 0.5; })(p, c);
      opDag(P.ltc, '2016-05-05', x => { x.volume = null; })(p, c);
      opDag(P.ltc, '2014-01-05', x => { x.volume = 0; })(p, c);
      return opDag(P.spx, '2025-01-10', x => { x.volume = 0; })(p, c);
    } });
    const n9 = run('n9', kR, sR);
    t('CLI R2 tot en met R5: de aantallen per reeks staan in de uitvoer (zonder datum) en in de uitslag, de datums van R2 alleen in de uitslag; stille stand', () => {
      const tekst = poging(u('n9'));
      const x = existsSync(join(u('n9'), 'kluis-TEST.json')) ? leesUit(u('n9')) : undefined;
      if (!x) return [false, n9.stderr.slice(-800)];
      const pr = (t2: any, c: string) => t2.coins.primair.find((y: any) => y.coin === c);
      const eth = pr(x.tijdkluis, 'ETH'), doge = pr(x.tijdkluis, 'DOGE'), ltc = pr(x.tijdkluis, 'LTC'), spx = pr(x.coinkluis, 'SPX');
      const voor = voorUitslag(tekst);
      const st = stilOk(tekst, x, paden);
      const ok = n9.status === 0 && voor.includes('  ETH: R2 weggelaten 1 / 1; R3 0 / 0; volume 0 of R4 0 / 0') && voor.includes('  BTC: R2 weggelaten 1 / 0;') && voor.includes('  DOGE: R2 weggelaten 0 / 0; R3 1 / 1;') &&
        voor.includes('  LTC: R2 weggelaten 0 / 0; R3 0 / 0; volume 0 of R4 2 / 1') && voor.includes('  SPX: R2 weggelaten 0 / 0; R3 0 / 0; volume 0 of R4 1 / 1') &&
        !voor.includes('2016-03-10') && !voor.includes('2013-06-01') && eth.weggelatenR2.join() === '2016-03-10' && pr(x.tijdkluis, 'BTC').weggelatenR2.join() === '2013-06-01' && eth.r2.totTot === 1 && eth.r2.periode === 1 &&
        doge.r3.totTot === 1 && ltc.volume0.totTot === 2 && ltc.volume0.periode === 1 && spx.volume0.periode === 1 && st.decimalen.length === 0 && st.gevonden.length === 0 && !st.procent;
      return [ok, { st, eth, voor: voor.slice(-1500) }];
    });
    // N10: --vast met een verkeerd aantal: sinds V1 een weigering vóór het slot en het pogingbestand.
    const vastFout = join(tmp, 'vast-fout.json'); writeFileSync(vastFout, JSON.stringify({ ...vastVan(leesMan(kA)), reeksbestanden: 75, coins: { tijd: 24, coin: 23 } }));
    const n10 = run('n10', kA, sA, { vast: vastFout });
    t('CLI vast (V1): met de aantallen 75, 24 en 23 op een kluis van 14 bestanden geweigerd vóór het slot en het pogingbestand', () =>
      [n10.status === 1 && n10.stderr.includes('het manifest noemt 14 reeksbestanden, verwacht 75') && n10.stderr.includes('deel tijd heeft 6 coins, verwacht 24') &&
        n10.stderr.includes('kost geen poging') && geenPoging('n10') && !existsSync(s('n10')), n10.stderr.slice(-600)]);

    // V1: een reeks weigeringen vóór het slot op één uitvoermap en slotmap (v1), daarna een goede run die
    // nog steeds poging 1 is.
    const kE = join(tmp, 'cli-kluis-extra'); cpSync(kA, kE, { recursive: true }); writeFileSync(join(kE, 'tijd/extra.json'), '[]');
    const v1a = run('v1', kA, 'e'.repeat(64));
    const v1b = run('v1', kE, sA);
    // De hoofddata van deze worktree: een bestand te veel, een bestand weg, een bestand gewijzigd; elk
    // daarna teruggezet en met de SHA-256 gecontroleerd.
    const hist = join(APP, '..', 'data', 'historie'), eerste = readdirSync(hist).filter(n => n.endsWith('.json')).sort()[0];
    const hPad = join(hist, eerste), hOrig = readFileSync(hPad), hSha = sha(hOrig);
    const hoofd: Uitkomst[] = [];
    try {
      writeFileSync(join(hist, 'ZZZ_toets_extra.json'), '[]');
      hoofd.push(run('v1', kA, sA));
    } finally { rmSync(join(hist, 'ZZZ_toets_extra.json'), { force: true }); }
    try {
      unlinkSync(hPad);
      hoofd.push(run('v1', kA, sA));
    } finally { writeFileSync(hPad, hOrig); }
    try {
      const b2 = Buffer.from(hOrig); b2[b2.length - 2] = b2[b2.length - 2] === 0x5d ? 0x7d : 0x5d; writeFileSync(hPad, b2);
      hoofd.push(run('v1', kA, sA));
    } finally { writeFileSync(hPad, hOrig); }
    const hTerug = sha(readFileSync(hPad)) === hSha && !existsSync(join(hist, 'ZZZ_toets_extra.json'));
    const v1goed = run('v1', kA, sA);
    t('CLI V1: een verkeerde manifest-hash, een bestand te veel in de kluis, en een extra, ontbrekend of gewijzigd bestand in de hoofddata: elk GEWEIGERD vóór het slot en het pogingbestand; daarna is een goede run poging 1', () => {
      const x = existsSync(join(u('v1'), 'kluis-TEST.json')) ? leesUit(u('v1')) : undefined;
      const geweigerd = [v1a, v1b, ...hoofd].every(r => r.status === 1 && r.stderr.includes('Kluisrun draait niet (vóór het uitvoerbestand, kost geen poging)'));
      const ok = geweigerd && v1a.stderr.includes('de SHA-256 van _manifest.json wijkt af') && v1b.stderr.includes('EXTRA  tijd/extra.json') &&
        hoofd.length === 3 && hoofd.every(r => r.stderr.includes('de hoofddata')) && hoofd[0].stderr.includes('ZZZ_toets_extra.json staat niet in het manifest') &&
        hoofd[1].stderr.includes(`${eerste} ontbreekt`) && hoofd[2].stderr.includes(`${eerste} wijkt af van het manifest`) && hTerug &&
        v1goed.status === 0 && !!x && x.poging === 1 && readdirSync(s('v1')).join() === `${SLOT_NAAM}.poging-1.lock` && readdirSync(u('v1')).sort().join() === 'kluis-TEST.json,kluis-TEST.poging-1.uitvoer.txt';
      return [ok, { v1a: v1a.stderr.slice(-300), v1b: v1b.stderr.slice(-300), hoofd: hoofd.map(r => r.stderr.slice(-300)), hTerug, goed: v1goed.stderr.slice(-300) }];
    });
    // V1: na het slot opnieuw de hashes (testhaak: een kluisbestand verandert tussen de twee controles).
    const kW = join(tmp, 'cli-kluis-wijzig'); cpSync(kA, kW, { recursive: true });
    const v1w = run('v1w', kW, sA, { haak: 'wijzig-na-vooraf:coin/gate/H__H_USDT.json' });
    t('CLI V1: een bestand dat tussen de controle vooraf en die na het slot verandert, maakt de poging ongeldig (technisch mislukt, zonder uitslag); het pogingbestand eindigt op "Technisch mislukt"', () => {
      const tekst = poging(u('v1w'));
      return [v1w.status === 1 && tekst.includes('VERANDERD  coin/gate/H__H_USDT.json') && tekst.includes('na het slot niet meer') && pogingMislukt(tekst) &&
        !existsSync(join(u('v1w'), 'kluis-TEST.json')) && existsSync(join(s('v1w'), `${SLOT_NAAM}.poging-1.lock`)) && !tekst.includes('Deel tijd'), tekst.slice(-600)];
    });
    // V7: een fout direct nadat het uitslagbestand onder zijn naam staat (testhaak).
    const v7 = run('v7', kA, sA, { haak: 'fout-na-uitslag' });
    const v7b = run('v7', kA, sA);
    t('CLI V7: een fout na het schrijven van de uitslag is geen technisch mislukte poging: de uitslag staat er, de melding noemt de stap, een herhaling wordt geweigerd', () => {
      const tekst = poging(u('v7'));
      const laatste = tekst.trim().split('\n').pop() ?? '';
      let leesbaar = false; try { leesbaar = leesUit(u('v7')).poging === 1; } catch { leesbaar = false; }
      return [v7.status === 1 && leesbaar && laatste.startsWith(UITSLAG_GESCHREVEN) && laatste.includes('Daarna faalde de stap na het uitslagbestand') && !pogingMislukt(tekst) &&
        v7.stderr.includes('Dit is geen technisch mislukte kluisrun') && v7b.status === 1 && v7b.stderr.includes('bestaat al'), { laatste, err: v7.stderr.slice(-400) }];
    });
    // V2: een uitslag in de uitvoermap van een andere worktree (testoptie --worktrees), en een herhaling
    // na een pogingbestand dat niet op "Technisch mislukt" eindigt.
    const wtRoot = join(tmp, 'andere-worktree'); mkdirSync(join(wtRoot, 'app/scripts/loop/kluis-uitslag'), { recursive: true });
    writeFileSync(join(wtRoot, 'app/scripts/loop/kluis-uitslag/kluis-TEST.json'), '{}');
    const wtLijst = join(tmp, 'worktrees.txt'); writeFileSync(wtLijst, `${join(tmp, 'leeg-wt')}\n${wtRoot}\n`);
    const v2a = run('v2a', kA, sA, { worktrees: wtLijst });
    mkdirSync(u('v2b'), { recursive: true }); mkdirSync(s('v2b'), { recursive: true });
    writeFileSync(join(u('v2b'), 'kluis-TEST.poging-1.uitvoer.txt'), `=== kluisrun TEST, poging 1 ===\nScript app/scripts/loop/kluis.ts: blob ${oud}; HEAD x; top y = z\nTechnisch mislukt in stap x (DataFout).\nnog een regel\n`);
    writeFileSync(join(s('v2b'), `${SLOT_NAAM}.poging-1.lock`), slotInhoud(1, oud));
    const v2b = run('v2b', kA, sA, { logboek: lb('fix-v2', [`KLUIS-SCRIPT blob=${oud} toets=${toetsBlob}`, `KLUIS-CODEFIX poging=2 blob=${blob} toets=${toetsBlob}`]) });
    t('CLI V2: een kluis-TEST.json in de uitvoermap van een andere worktree weigert; een herhaling na een pogingbestand dat niet op "Technisch mislukt" eindigt weigert; beide vóór het uitvoerbestand', () =>
      [v2a.status === 1 && v2a.stderr.includes('in een andere worktree') && geenPoging('v2a') && !existsSync(s('v2a')) &&
        v2b.status === 1 && v2b.stderr.includes('eindigt niet op een regel') && !existsSync(join(u('v2b'), 'kluis-TEST.poging-2.uitvoer.txt')), { a: v2a.stderr.slice(-400), b: v2b.stderr.slice(-400) }]);
  }
}

async function main() {
  const modus = process.argv[2] ?? 'alles';
  if (!['snel', 'cli', 'cli-nieuw', 'alles'].includes(modus)) { console.error('Gebruik: kluis.toets.ts snel|cli|cli-nieuw|alles'); process.exitCode = 1; return; }
  const tmp = mkdtempSync(join(tmpdir(), 'kluis-toets-'));
  try {
    if (modus === 'snel' || modus === 'alles') await snel(tmp);
    if (modus === 'cli' || modus === 'alles') await cli(tmp, { basis: true, nieuw: true });
    if (modus === 'cli-nieuw') await cli(tmp, { basis: false, nieuw: true });
  } finally {
    rmSync(resolve(tmp), { recursive: true, force: true });
  }
  for (const c of uit) console.log(`${c.ok ? 'ja ' : 'nee'}  ${c.naam}${c.extra ? `\n      ${c.extra}` : ''}`);
  const nee = uit.filter(c => !c.ok).length;
  console.log(`${uit.length - nee} van ${uit.length} controles ja`);
  process.exitCode = nee ? 1 : 0;
}
main().catch(e => { console.error(e); process.exitCode = 1; });
