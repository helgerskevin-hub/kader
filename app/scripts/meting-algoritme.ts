// Meting O: het Markt-algoritme aan de testbank. De beslisregels staan in docs/algoritme-plan.md
// en lagen vast voordat dit script voor het eerst draaide.
//
// Wat dit script toevoegt aan meting-kansen.ts (waar het de poort en de statistiek van leent):
//   - uitstappen zonder vast doel: een stop die meeloopt, of verkopen op een regel;
//   - een portefeuille-simulatie: vermogen, jaarrendement, terugval, naast BTC houden;
//   - een tweede set coins (data/holdout/) die nooit in een meting heeft gezeten.
//
// Gebruik (vanuit app/):
//   npx tsx scripts/meting-algoritme.ts ijk|uitstap|instap|selectie|combinatie   (alleen de 57 coins)
//   npx tsx scripts/meting-algoritme.ts toets                                     (één keer, holdout)
//   npx tsx scripts/meting-algoritme.ts lat                                       (meting Q, de lat van het mandje, 148 coins)
//   npx tsx scripts/meting-algoritme.ts reparatie                                 (stap 0 van docs/algoritme-loop-plan.md: uitstap bij gat, sprong, delisting)

import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scoorCandles, KLIMAAT_UNIVERSUM, STANDAARD_UNIVERSUM, MIN_CANDLES } from '../src/engine/analyzer';
import { ema, atr as atrReeks } from '../src/engine/indicators';
import { radarNiveaus } from '../src/engine/momentum';
import { DREMPEL_KOOP } from '../src/engine/drempels';
import { Candle } from '../src/engine/types';
import { poortOpen, poortBekend, btcBoven200, interval, gem, f, KOSTEN_ETORO, MIN_STOP_BTC } from './meting-kansen';

const HIER = dirname(fileURLToPath(import.meta.url));
export const MAP_57 = join(HIER, '..', '..', 'data', 'historie');
export const MAP_HOLDOUT = join(HIER, '..', '..', 'data', 'holdout');
const VENSTER = 200;
export const DAG_MS = 86_400_000;

export const datumVan = (t: number | undefined) => new Date(t as number).toISOString().slice(0, 10);

// --- kenmerken per bar ---------------------------------------------------------------------

// Alles wat een regel op het slot van candle i mag weten. Causaal: alleen candles[0..i].
export interface Bar {
  sym: string; i: number; datum: string; close: number; instap: number;
  atr: number;        // ATR van scoorCandles op het venster van de app: de basis van de beginstop
  score: number;
  ema50: number; ema200: number;
  hh50: number | null; hh100: number | null;   // hoogste high van de 50/100 dagen ervoor
  ret90: number | null; ret30: number | null;
  natr: number;       // atr / slot
  poort: boolean;
  // Markts eigen niveaus uit scoorCandles (generatie 1, meting R): stop onder de swing low, R/R.
  stopMarkt: number; rrMarkt: number;
}

// Per coin: de candles en de reeksen die een lopende trade dagelijks nodig heeft.
export interface Coin {
  sym: string; c: Candle[]; datum: string[];
  atr: number[]; ema50: number[]; low20: number[];
  bars: Bar[];
  barOp: Map<number, Bar>;
  laatsteDatum: string;
  // Alleen voor de reparatie (docs/algoritme-loop-plan.md, paragraaf 3): het ruwe bestand na het
  // `tot`-filter, de plek van de eerste candle van dit stuk daarin en of het het laatste bewaarde
  // stuk van het bestand is. coinsUitRuw() vult ze; een losse laadCoin() niet.
  ruw?: Candle[]; ruwStart?: number; laatsteStuk?: boolean;
  // De `tot` waarmee het bestand geladen is (leeg: zonder `tot`). handel() weigert de reparatie als
  // `tot` vóór de einddatum ligt: dan zou elke lopende trade stil een delisting worden.
  tot?: string;
}

export function laadCoin(sym: string, c: Candle[]): Coin {
  const closes = c.map(x => x.close);
  const e50 = ema(closes, 50), e200 = ema(closes, 200);
  const datum = c.map(x => datumVan(x.tijd));
  const low20 = c.map((_, i) => { let m = Infinity; for (let j = Math.max(0, i - 19); j <= i; j++) m = Math.min(m, c[j].low); return m; });
  const bars: Bar[] = [];
  // Zelfde startpunt als meting-kansen.ts, zodat Nu op de 57 coins exact meting N reproduceert.
  for (let i = Math.max(MIN_CANDLES - 1, 90); i < c.length - 1; i++) {
    // Alleen als de volgende candle de dag erna is: anders koop je na een gat op een oud signaal.
    if ((c[i + 1].tijd as number) - (c[i].tijd as number) !== DAG_MS) continue;
    const venster = c.slice(Math.max(0, i - VENSTER + 1), i + 1);
    const t = scoorCandles(sym, venster, 'Binance', { minRR: 0 });
    if (!t || !(t.atr > 0)) continue;
    const hh = (n: number) => { if (i < n) return null; let m = -Infinity; for (let j = i - n; j < i; j++) m = Math.max(m, c[j].high); return m; };
    bars.push({
      sym, i, datum: datum[i], close: c[i].close, instap: c[i + 1].open,
      atr: t.atr, score: t.score, ema50: e50[i], ema200: e200[i],
      hh50: hh(50), hh100: hh(100),
      ret90: i >= 90 ? c[i].close / c[i - 90].close - 1 : null,
      ret30: i >= 30 ? c[i].close / c[i - 30].close - 1 : null,
      natr: t.atr / c[i].close, poort: poortOpen(datum[i]),
      stopMarkt: t.stopLoss, rrMarkt: t.rr,
    });
  }
  return { sym, c, datum, atr: atrReeks(c, 14), ema50: e50, low20, bars, barOp: new Map(bars.map(b => [b.i, b])), laatsteDatum: datum[datum.length - 1] };
}

// `tot` (meting R): alleen candles t/m die datum, alsof de data toen ophield.
export function laadSet(map: string, alleen?: string[], tot?: string): Coin[] {
  const bestanden = readdirSync(map).filter(x => x.endsWith('.json') && !x.startsWith('_')).map(x => x.replace('.json', ''));
  const syms = alleen ? alleen.filter(s => bestanden.includes(s)) : bestanden.sort();
  console.error(`Kenmerken berekenen voor ${syms.length} coins uit ${map.split('/').slice(-1)[0]}...`);
  return syms.flatMap(s => {
    const ruw = (JSON.parse(readFileSync(join(map, `${s}.json`), 'utf8')) as Candle[]).filter(x => !tot || datumVan(x.tijd) <= tot);
    return coinsUitRuw(s, ruw, tot);
  });
}

// Van het ruwe bestand van één coin naar zijn stukken, elk een eigen Coin (SYM, of SYM#1, SYM#2 ...).
export function coinsUitRuw(s: string, ruw: Candle[], tot?: string): Coin[] {
  // stukken() geeft slices, dus de eerste candle van een stuk is hetzelfde object als in `ruw`.
  return stukken(ruw).map((c, k, alle) => Object.assign(laadCoin(alle.length > 1 ? `${s}#${k + 1}` : s, c),
    { ruw, ruwStart: ruw.indexOf(c[0]), laatsteStuk: k === alle.length - 1 }, tot === undefined ? {} : { tot }));
}

// Plan 6a: knippen bij een gat van meer dan 3 dagen of een open buiten 0,2 tot 5 keer het slot
// ervoor (een redenominatie of een hergebruikte ticker). Elk stuk is een eigen coin; stukken
// korter dan 400 candles vallen af.
const MIN_STUK = 400;
export function stukken(c: Candle[]): Candle[][] {
  const uit: Candle[][] = [];
  let begin = 0;
  for (let i = 1; i <= c.length; i++) {
    const breuk = i === c.length || (c[i].tijd as number) - (c[i - 1].tijd as number) > 3 * DAG_MS ||
      !(c[i].open / c[i - 1].close >= 0.2 && c[i].open / c[i - 1].close <= 5);
    if (breuk) { if (i - begin >= MIN_STUK) uit.push(c.slice(begin, i)); begin = i; }
  }
  return uit;
}

// --- uitstap -------------------------------------------------------------------------------

export type UitstapSoort = 'doel' | 'atrMee' | 'ema50' | 'low20' | 'doelDanMee' | 'poort';
export interface Uitstap {
  naam: string; soort: UitstapSoort; maxDagen: number; doelR?: number;
  // Eigen stop en doel in plaats van radarNiveaus (meting R, generatie 1). Zonder deze haak blijft alles als hiervoor.
  niveaus?: (b: Bar, instap: number) => { stop: number; doel: number } | null;
}

export const UITSTAPPEN: Record<string, Uitstap> = {
  U0: { naam: 'U0 doel 3R, 30d (Nu)', soort: 'doel', doelR: 3, maxDagen: 30 },
  U1: { naam: 'U1 doel 3R, 90d', soort: 'doel', doelR: 3, maxDagen: 90 },
  U2: { naam: 'U2 stop mee, slot-hoog min 3x ATR', soort: 'atrMee', maxDagen: 365 },
  U3: { naam: 'U3 verkopen na slot onder EMA50', soort: 'ema50', maxDagen: 365 },
  U4: { naam: 'U4 stop mee, laagste 20 dagen', soort: 'low20', maxDagen: 365 },
  U5: { naam: 'U5 vast tot +3R, daarna stop mee', soort: 'doelDanMee', doelR: 3, maxDagen: 365 },
  U6: { naam: 'U6 verkopen als de poort dicht is', soort: 'poort', maxDagen: 365 },
};

export interface Trade {
  sym: string; datum: string;            // signaaldag
  inIdx: number; uitIdx: number;         // candle-index van instap en uitstap
  instap: number; uitPrijs: number; uitOpOpen: boolean;
  risico: number; r: number; bruto: number;
  af: boolean;                           // false = liep nog toen de data van ALLE coins ophield
  // true = uit op het laatste slot van een stuk (knip of delisting) terwijl de andere coins doorliepen (meting R).
  opKnip?: boolean;
  // De dag van de uitstap. Gelijk aan de datum van uitIdx, behalve bij een gat-uitstap (de eerste
  // dag na het gat, uitIdx wijst dan één voorbij het stuk) en bij "doorlopend" (de einddatum).
  uitDatum: string;
  delisting: boolean;                    // reparatie: uit omdat het bestand ophield (delisting)
  // Welke regel van de reparatie de uitstap bepaalde; leeg als de reparatie uit stond of niet nodig was.
  reparatie?: ReparatieSoort;
}
// gat: open na het gat; gatSlot: gat, maar die open lag buiten 0,2 tot 5x het slot; sprong: open
// buiten 0,2 tot 5x zonder gat; delisting: bestand hield meer dan 3 dagen voor de einddatum op;
// doorlopend: bestand hield 1 tot 3 dagen voor de einddatum op. Een candle na de einddatum telt
// als afwezig, dus een gat dat tot na de einddatum loopt valt onder delisting of doorlopend.
export type ReparatieSoort = 'gat' | 'gatSlot' | 'sprong' | 'delisting' | 'doorlopend';
export interface HandelOpties { reparatie?: boolean; delistingVerlies?: number }

// Eén trade vanaf de open van candle i+1. Gap- en kostenregels als simuleer() in meting-kansen.ts:
// een gap rekent met de open, raakt een candle stop en doel allebei dan telt de stop. Een
// meelopende stop en een verkoopregel worden op het slot bepaald en gelden vanaf de volgende dag.
export function handel(coin: Coin, b: Bar, u: Uitstap, kosten: number, minStop: number, eindDatum: string, crash = false, opties: HandelOpties = {}): Trade | null {
  if (opties.delistingVerlies !== undefined && !opties.reparatie) throw new Error('handel(): delistingVerlies werkt alleen met reparatie aan');
  if (opties.delistingVerlies !== undefined && !(opties.delistingVerlies >= 0 && opties.delistingVerlies <= 1))
    throw new Error(`handel(): delistingVerlies ${opties.delistingVerlies} ligt buiten 0 tot 1`);
  if (opties.reparatie && (!coin.ruw || coin.ruwStart === undefined || coin.ruwStart < 0))
    throw new Error(`handel(): reparatie aan, maar ${coin.sym} heeft geen ruw bestand of geen geldige ruwStart (laad via laadSet of coinsUitRuw)`);
  if (opties.reparatie && coin.tot !== undefined && coin.tot < eindDatum)
    throw new Error(`handel(): reparatie aan, maar ${coin.sym} is geladen t/m ${coin.tot}, vóór de einddatum ${eindDatum}`);
  // Na de einddatum geladen zou een trade over candles na de einddatum laten lopen: `tot` moet de einddatum zijn.
  if (opties.reparatie && coin.tot !== undefined && coin.tot > eindDatum)
    throw new Error(`handel(): reparatie aan, maar ${coin.sym} is geladen t/m ${coin.tot}, na de einddatum ${eindDatum}`);
  const { c } = coin;
  const i = b.i;
  const eigen = u.niveaus ? u.niveaus(b, b.instap) : null;
  const nv = u.niveaus ? null : radarNiveaus(b.instap, b.atr);
  if (u.niveaus ? !eigen : !nv) return null;
  const instap = b.instap;
  let stop = Math.min(eigen ? eigen.stop : nv!.stopLoss, instap * (1 - minStop));
  const risico = instap - stop;
  if (!(risico > 0)) return null;
  const doel = eigen ? eigen.doel : u.doelR !== undefined && u.soort === 'doel' ? instap + u.doelR * risico : Infinity;
  const meeVanaf = u.soort === 'doelDanMee' ? instap + (u.doelR as number) * risico : -Infinity;
  let hoogsteSlot = -Infinity, meeActief = u.soort === 'atrMee', verkoop = false;
  const laatste = Math.min(i + u.maxDagen, c.length - 1);
  const uit = (prijs: number, j: number, opOpen: boolean, af = true): Trade => ({
    sym: coin.sym, datum: b.datum, inIdx: i + 1, uitIdx: j, instap, uitPrijs: prijs, uitOpOpen: opOpen, risico,
    bruto: (prijs - instap) / risico, r: (prijs - instap - kosten * (instap + prijs)) / risico, af,
    uitDatum: coin.datum[j], delisting: false,
  });
  for (let j = i + 1; j <= laatste; j++) {
    const k = c[j];
    if (j > i + 1) {
      if (verkoop || k.open <= stop || k.open >= doel) return uit(k.open, j, true);
    }
    // Gevoeligheid (plan 6a): op een crashcandle ver onder de stop vult de stop slechter.
    if (k.low <= stop) return uit(crash && k.low < 0.8 * stop ? (stop + k.low) / 2 : stop, j, false);
    if (k.high >= doel) return uit(doel, j, false);
    // Het slot van dag j: wat geldt er vanaf morgen?
    hoogsteSlot = Math.max(hoogsteSlot, k.close);
    if (u.soort === 'doelDanMee' && k.close >= meeVanaf) meeActief = true;
    if (meeActief) stop = Math.max(stop, hoogsteSlot - 3 * coin.atr[j]);
    if (u.soort === 'low20') stop = Math.max(stop, coin.low20[j]);
    if (u.soort === 'ema50' && k.close < coin.ema50[j]) verkoop = true;
    if (u.soort === 'poort' && !poortOpen(coin.datum[j])) verkoop = true;
  }
  // Reparatie (docs/algoritme-loop-plan.md, paragraaf 3): het stuk hield op voordat de houdtijd om
  // was. Wat er in het ruwe bestand na het stuk komt bepaalt de uitprijs. Voorrang: gat, sprong,
  // delisting. Een stuk dat precies op i + maxDagen eindigt valt hier niet onder: dan is de
  // houdtijd om en geldt het slot, zoals altijd.
  if (opties.reparatie && laatste < i + u.maxDagen) {
    const ruw = coin.ruw!, n = coin.ruwStart! + laatste;   // de laatste candle van het stuk, in het ruwe bestand
    const slot = c[laatste].close;
    // Een candle na de einddatum telt als afwezig: zo geeft dezelfde coin dezelfde uitkomst, of het
    // bestand nu met `tot` geladen is of niet. Het geval valt dan onder delisting of doorlopend.
    const volgende = ruw[n + 1] && datumVan(ruw[n + 1].tijd) <= eindDatum ? ruw[n + 1] : undefined;
    if (volgende) {
      // Gat en factor precies zoals stukken() knipt: meer dan 3 dagen, en 0,2 en 5 tellen als binnen.
      const gat = (volgende.tijd as number) - (ruw[n].tijd as number) > 3 * DAG_MS;
      const factor = volgende.open / slot;
      const binnen = factor >= 0.2 && factor <= 5;
      // uitIdx één voorbij het stuk: de candle na het gat hoort niet bij dit stuk.
      if (gat && binnen) return { ...uit(volgende.open, laatste + 1, true), uitDatum: datumVan(volgende.tijd), reparatie: 'gat' };
      if (!binnen) {
        // Een hergebruikte ticker (gat) of een redenominatie (sprong): het laatste slot, zoals vroeger.
        return { ...uit(slot, laatste, false), opKnip: true, reparatie: gat ? 'gatSlot' : 'sprong' };
      }
      throw new Error(`handel(): ${coin.sym} heeft na ${coin.datum[laatste]} een volgende candle zonder gat en zonder sprong; daar had stukken() niet geknipt`);
    }
    // Geen candle meer in het bestand t/m de einddatum. Meer dan 3 dagen voor de einddatum:
    // delisting. 1 tot 3 dagen: doorlopend, de trade loopt nog en staat tot de einddatum op het laatste slot.
    const dagen = (Date.parse(eindDatum) - Date.parse(coin.datum[laatste])) / DAG_MS;
    if (dagen > 3) {
      const prijs = opties.delistingVerlies !== undefined ? instap * (1 - opties.delistingVerlies) : slot;
      return { ...uit(prijs, laatste, false), opKnip: true, delisting: true, reparatie: 'delisting' };
    }
    if (dagen > 0) return { ...uit(slot, laatste, false, false), uitDatum: eindDatum, reparatie: 'doorlopend' };
    // 0 dagen (het bestand loopt t/m de einddatum) of minder dan 0 (het stuk loopt door na de
    // einddatum, alleen mogelijk zonder `tot`): hieronder, zoals altijd (de trade liep nog).
  }
  // Houdtijd om: verkopen op het slot. Hield de data van deze coin op (gedelist), dan is dat slot
  // het laatste dat er te verkopen viel. Hield ALLE data op, dan liep de trade nog.
  const nogBezig = laatste < i + u.maxDagen && coin.laatsteDatum >= eindDatum;
  return { ...uit(c[laatste].close, laatste, false, !nogBezig), opKnip: laatste < i + u.maxDagen && !nogBezig };
}

// --- instap, rangorde, grootte ---------------------------------------------------------------

export interface Instap { naam: string; kiest: (b: Bar) => boolean }
export const INSTAPPEN: Record<string, Instap> = {
  I0: { naam: 'I0 score 55+ (Nu)', kiest: b => b.poort && b.score >= DREMPEL_KOOP },
  I1: { naam: 'I1 elke coin (ijk)', kiest: b => b.poort },
  I2: { naam: 'I2 uitbraak 50 dagen', kiest: b => b.poort && b.hh50 !== null && b.close > b.hh50 },
  I3: { naam: 'I3 uitbraak 100 dagen', kiest: b => b.poort && b.hh100 !== null && b.close > b.hh100 },
  I4: { naam: 'I4 EMA50 > EMA200, slot > EMA50', kiest: b => b.poort && b.ema50 > b.ema200 && b.close > b.ema50 },
  I5: { naam: 'I5 90d-rendement > 0, slot > EMA50', kiest: b => b.poort && b.ret90 !== null && b.ret90 > 0 && b.close > b.ema50 },
};

// Vaste willekeur per coin en dag, zodat twee runs hetzelfde geven.
const hash = (s: string) => { let h = 2166136261; for (let k = 0; k < s.length; k++) h = Math.imul(h ^ s.charCodeAt(k), 16777619); return (h >>> 0) / 4294967296; };
export const RANGORDES: Record<string, (b: Bar) => number> = {
  score: b => b.score,
  ret90: b => b.ret90 ?? -Infinity,
  achterblijver: b => -(b.ret30 ?? Infinity),
  rustig: b => -b.natr,
  willekeur: b => hash(b.sym + b.datum),
};

export interface Strategie {
  naam: string; instap: Instap; uitstap: Uitstap;
  rang?: keyof typeof RANGORDES; plekken?: number; grootte?: 'gelijk' | 'risico';
  kosten?: number; minStop?: number; crash?: boolean;
  // Gevoeligheid (meting R): een trade die op een knip of delisting eindigt verkoopt op
  // (1 - knipVerlies) x de instap in plaats van op het laatste slot. Zonder dit veld verandert niets.
  knipVerlies?: number;
  // De reparatie uit docs/algoritme-loop-plan.md, paragraaf 3 (zie handel()). Standaard uit.
  reparatie?: boolean;
  // Gevoeligheid van die reparatie: een delisting-trade verkoopt op (1 - delistingVerlies) x de
  // instap, 0.9 is -90%. Werkt alleen met de reparatie aan en alleen op delisting-trades.
  delistingVerlies?: number;
}

// Geen stille no-ops: een instelling die niets zou doen of twee keer dezelfde uitstap zou overschrijven, weigert.
function controleerStrategie(s: Strategie) {
  if (s.delistingVerlies !== undefined && !s.reparatie) throw new Error(`Strategie "${s.naam}": delistingVerlies werkt alleen met reparatie aan`);
  if (s.delistingVerlies !== undefined && !(s.delistingVerlies >= 0 && s.delistingVerlies <= 1)) throw new Error(`Strategie "${s.naam}": delistingVerlies ${s.delistingVerlies} ligt buiten 0 tot 1`);
  if (s.knipVerlies !== undefined && s.reparatie) throw new Error(`Strategie "${s.naam}": knipVerlies en reparatie samen kan niet, kies er een`);
}

// --- per coin, als losse trades (zoals meting M en N) ------------------------------------------

export function losseTrades(set: Coin[], s: Strategie, eind: string): Trade[] {
  controleerStrategie(s);
  const kosten = s.kosten ?? KOSTEN_ETORO, minStop = s.minStop ?? 0;
  const uit: Trade[] = [];
  for (const coin of set) {
    let bezetTot = -1;
    for (const b of coin.bars) {
      if (b.i <= bezetTot || !s.instap.kiest(b)) continue;
      const t = handel(coin, b, s.uitstap, kosten, minStop, eind, s.crash, { reparatie: s.reparatie, delistingVerlies: s.delistingVerlies });
      if (!t || !t.af) continue;
      uit.push(t);
      bezetTot = t.uitIdx;
    }
  }
  return uit;
}

// --- portefeuille --------------------------------------------------------------------------

export interface Curve { datums: string[]; vermogen: number[]; belegd: number[]; trades: Trade[] }

// Dag voor dag. Op de open: eerst wat op de open verkocht wordt, dan nieuwe posities uit de
// signalen van het slot ervoor. Op het slot: wat die dag op stop, doel of houdtijd uitging, en de
// rest tegen het slot gewaardeerd. Elke trade is vooraf uitgerekend; de portefeuille kiest alleen
// welke ze neemt.
export function portefeuille(set: Coin[], s: Strategie, datums: string[]): Curve {
  controleerStrategie(s);
  const kosten = s.kosten ?? KOSTEN_ETORO, minStop = s.minStop ?? 0;
  const N = s.plekken ?? 10;
  const rang = RANGORDES[s.rang ?? 'score'];
  const eind = datums[datums.length - 1];
  const index = new Map(datums.map((d, k) => [d, k]));
  // Signalen per dag (het slot waarop ze vallen).
  const signalen = new Map<string, { coin: Coin; b: Bar }[]>();
  for (const coin of set) for (const b of coin.bars) {
    if (!index.has(b.datum) || !s.instap.kiest(b)) continue;
    (signalen.get(b.datum) ?? signalen.set(b.datum, []).get(b.datum)!).push({ coin, b });
  }
  for (const lijst of signalen.values()) lijst.sort((x, y) => rang(y.b) - rang(x.b) || (x.b.sym < y.b.sym ? -1 : 1));

  interface Positie { coin: Coin; t: Trade; stuks: number; laatste: number }
  const open = new Map<string, Positie>();
  // Zoals bij losse trades: een nieuw signaal telt pas als het na de uitstapdag valt.
  const vrijNa = new Map<string, number>();
  let kas = 1;
  const vermogen: number[] = [], belegd: number[] = [], genomen: Trade[] = [];
  const waarde = () => [...open.values()].reduce((x, p) => x + p.stuks * p.laatste, 0);
  const sluit = (p: Positie) => { kas += p.stuks * p.t.uitPrijs * (1 - kosten); open.delete(p.coin.sym); vrijNa.set(p.coin.sym, p.t.uitIdx); };

  for (let k = 0; k < datums.length; k++) {
    const d = datums[k];
    const vorigVermogen = k === 0 ? 1 : vermogen[k - 1];
    // Open: verkopen op de open.
    for (const p of [...open.values()]) if (p.t.uitDatum === d && p.t.uitOpOpen) sluit(p);
    // Open: kopen op de signalen van gisteren.
    if (k > 0) for (const { coin, b } of signalen.get(datums[k - 1]) ?? []) {
      if (open.size >= N) break;
      if (open.has(coin.sym) || b.i <= (vrijNa.get(coin.sym) ?? -1) || coin.datum[b.i + 1] !== d) continue;
      let t = handel(coin, b, s.uitstap, kosten, minStop, eind, s.crash, { reparatie: s.reparatie, delistingVerlies: s.delistingVerlies });
      if (!t) continue;
      if (s.knipVerlies !== undefined && t.opKnip) {
        const prijs = t.instap * (1 - s.knipVerlies);
        t = { ...t, uitPrijs: prijs, bruto: (prijs - t.instap) / t.risico, r: (prijs - t.instap - kosten * (t.instap + prijs)) / t.risico };
      }
      let bedrag = vorigVermogen / N;
      if (s.grootte === 'risico') bedrag = Math.min(bedrag, (0.02 * vorigVermogen) / (t.risico / t.instap));
      bedrag = Math.min(bedrag, kas);
      if (bedrag < 1e-9) break;
      kas -= bedrag;
      const p: Positie = { coin, t, stuks: bedrag / (t.instap * (1 + kosten)), laatste: t.instap };
      open.set(coin.sym, p);
      genomen.push(t);
      // Kan op de instapdag zelf al uitgaan (stop of doel geraakt).
    }
    // Slot: uitgegaan op stop, doel of houdtijd; de rest waarderen. Sluiten gaat op uitDatum, want
    // een gat-uitstap (reparatie) valt na het einde van het stuk; tot dan staat hij op het laatste slot.
    for (const p of [...open.values()]) {
      const j = p.coin.datum.indexOf(d, p.t.inIdx);
      if (j >= 0) p.laatste = p.coin.c[j].close;
      if (p.t.uitDatum === d && !p.t.uitOpOpen) sluit(p);
      else if (p.t.uitDatum < d) sluit(p);   // vangnet: coin had die dag geen candle
    }
    vermogen.push(kas + waarde());
    belegd.push(open.size);
  }
  return { datums, vermogen, belegd, trades: genomen };
}

// Eén munt aan of uit op een regel van het slot ervoor, handel op de open. Voor de ijklijnen.
export function eenMunt(coin: Coin, aan: (d: string) => boolean, datums: string[], kosten = KOSTEN_ETORO): Curve {
  const per = new Map(coin.datum.map((d, j) => [d, coin.c[j]]));
  let kas = 1, stuks = 0, laatsteSlot = 0;
  const vermogen: number[] = [], belegd: number[] = [];
  let wissels = 0;
  for (let k = 0; k < datums.length; k++) {
    const c = per.get(datums[k]);
    if (!c) { vermogen.push(kas + stuks * laatsteSlot); belegd.push(stuks > 0 ? 1 : 0); continue; }
    laatsteSlot = c.close;
    const wil = k > 0 && aan(datums[k - 1]);
    if (wil && stuks === 0) { stuks = kas / (c.open * (1 + kosten)); kas = 0; wissels++; }
    else if (!wil && stuks > 0) { kas = stuks * c.open * (1 - kosten); stuks = 0; wissels++; }
    vermogen.push(kas + stuks * c.close);
    belegd.push(stuks > 0 ? 1 : 0);
  }
  return { datums, vermogen, belegd, trades: new Array(Math.ceil(wissels / 2)) };
}

// --- statistiek op een curve ----------------------------------------------------------------

export interface Uitslag { cagr: number; dd: number; sharpe: number; inMarkt: number; perJaar: Record<string, number>; perMaand: Record<string, number>; tradesPerJaar: number; eind: number }

export function uitslag(cv: Curve): Uitslag {
  const v = cv.vermogen, d = cv.datums;
  const dagen = (Date.parse(d[d.length - 1]) - Date.parse(d[0])) / DAG_MS;
  let piek = -Infinity, dd = 0;
  const rend: number[] = [];
  for (let k = 0; k < v.length; k++) {
    piek = Math.max(piek, v[k]); dd = Math.min(dd, v[k] / piek - 1);
    if (k > 0) rend.push(v[k] / v[k - 1] - 1);
  }
  const sd = Math.sqrt(gem(rend.map(x => (x - gem(rend)) ** 2)));
  const perJaar: Record<string, number> = {}, perMaand: Record<string, number> = {};
  const slotVan = (len: number) => { const m: Record<string, number> = {}; d.forEach((x, k) => { m[x.slice(0, len)] = v[k]; }); return m; };
  for (const [uit, len] of [[perJaar, 4], [perMaand, 7]] as [Record<string, number>, number][]) {
    const slot = slotVan(len); let vorig = v[0];
    for (const p of Object.keys(slot).sort()) { uit[p] = slot[p] / vorig - 1; vorig = slot[p]; }
  }
  return {
    cagr: Math.pow(v[v.length - 1] / v[0], 365 / dagen) - 1, dd, sharpe: sd > 0 ? (gem(rend) / sd) * Math.sqrt(365) : 0,
    inMarkt: cv.belegd.filter(x => x > 0).length / cv.belegd.length, perJaar, perMaand,
    tradesPerJaar: cv.trades.length / (dagen / 365), eind: v[v.length - 1],
  };
}

// 90%-interval van het gemiddelde maandverschil (a min b), bootstrap over kalendermaanden.
function maandVerschil(a: Uitslag, b: Uitslag): [number, number, number] {
  const maanden = Object.keys(a.perMaand).filter(m => m in b.perMaand);
  const verschil = maanden.map(m => a.perMaand[m] - b.perMaand[m]);
  let s = 12345 >>> 0;
  const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  const g: number[] = [];
  for (let k = 0; k < 2000; k++) { let t = 0; for (let x = 0; x < verschil.length; x++) t += verschil[Math.floor(rnd() * verschil.length)]; g.push(t / verschil.length); }
  g.sort((x, y) => x - y);
  return [gem(verschil), g[100], g[1900]];
}

// --- uitvoer -------------------------------------------------------------------------------

export const pct = (x: number, d = 0) => (isNaN(x) ? '.' : (x >= 0 ? '+' : '') + (x * 100).toFixed(d) + '%');

function kop(jaren: string[]) {
  console.log('  ' + 'strategie'.padEnd(40) + 'CAGR'.padStart(7) + 'maxDD'.padStart(7) + 'Sharpe'.padStart(7) + 'inMkt'.padStart(6) + 'tr/jr'.padStart(6) +
    '    n' + '  netto R' + '  90%-int R'.padEnd(17) + ' | ' + jaren.map(j => j.slice(2).padStart(6)).join(''));
}
function rij(naam: string, u: Uitslag, jaren: string[], losse?: Trade[]) {
  let r = '';
  if (losse) { const [lo, hi] = interval(losse); r = String(losse.length).padStart(5) + f(gem(losse.map(t => t.r))).padStart(9) + `  [${f(lo, 2)}, ${f(hi, 2)}]`.padEnd(17); }
  else r = ''.padEnd(5 + 9 + 17);
  console.log('  ' + naam.padEnd(40) + pct(u.cagr, 1).padStart(7) + pct(u.dd).padStart(7) + u.sharpe.toFixed(2).padStart(7) +
    pct(u.inMarkt).padStart(6) + u.tradesPerJaar.toFixed(0).padStart(6) + r + ' | ' + jaren.map(j => pct(u.perJaar[j] ?? NaN).padStart(6)).join(''));
}

// --- draaien -------------------------------------------------------------------------------

const onderdeel = (process.argv[1] ?? '').endsWith('meting-algoritme.ts') ? (process.argv[2] ?? 'ijk') : '';

if (onderdeel) {
  const holdout = onderdeel === 'toets';
  if (holdout && !existsSync(MAP_HOLDOUT)) { console.error('Geen holdout. Draai eerst node scripts/haal-holdout.mjs vanuit de repo-root.'); process.exit(1); }
  const set57 = laadSet(MAP_57, KLIMAAT_UNIVERSUM);
  const btc = set57.find(c => c.sym === 'BTC')!;
  // De periode: vanaf de eerste dag dat de poort te bepalen is, t/m de laatste BTC-dag.
  const datums = btc.datum.filter(poortBekend);
  const eind = datums[datums.length - 1];
  const jaren = [...new Set(datums.map(d => d.slice(0, 4)))];
  const set = holdout ? laadSet(MAP_HOLDOUT) : set57;
  // Het onderdeel reparatie rekent met andere sets en 1,5% per kant en print daarom een eigen kop.
  if (onderdeel === 'reparatie') console.log(`\nMETING O, reparatie. 148 coins en holdout, ${datums[0]} t/m ${eind}. 1,5% per kant, instap op de open na het signaal.\n`);
  else console.log(`\nMETING O, ${onderdeel}. ${holdout ? 'HOLDOUT' : 'De 57 coins'}: ${set.length} coins, ${datums[0]} t/m ${eind}. 1% per kant, instap op de open na het signaal.\n`);

  const ijk = () => {
    const btcHouden = uitslag(eenMunt(btc, () => true, datums));
    rij('BTC houden', btcHouden, jaren);
    rij('BTC met de poort', uitslag(eenMunt(btc, poortOpen, datums)), jaren);
    rij('BTC boven EMA200', uitslag(eenMunt(btc, btcBoven200, datums)), jaren);
    return btcHouden;
  };
  const toon = (s: Strategie) => {
    const u = uitslag(portefeuille(set, s, datums));
    rij(s.naam, u, jaren, losseTrades(set, s, eind));
    return u;
  };
  const NU: Strategie = { naam: 'Nu: I0 + U0, 10 plekken', instap: INSTAPPEN.I0, uitstap: UITSTAPPEN.U0 };

  if (onderdeel === 'ijk') {
    // Eerst de controle: Nu als losse trades moet meting N4 ("met de huidige poort") reproduceren.
    const losse = losseTrades(set, NU, eind).filter(t => t.datum >= '2023-01-01');
    console.log(`  controle meting N4, huidige poort, 2023+: n=${losse.length}, netto ${f(gem(losse.map(t => t.r)))} (verwacht n=1780, +0.133)\n`);
    // Controle portefeuille: BTC houden moet de koersverhouding min 2% kosten teruggeven.
    const bh = eenMunt(btc, () => true, datums);
    const j0 = btc.datum.indexOf(datums[1]), j1 = btc.datum.indexOf(eind);
    const verwacht = (btc.c[j1].close / (btc.c[j0].open * (1 + KOSTEN_ETORO)));
    console.log(`  controle BTC houden: eindvermogen ${bh.vermogen[bh.vermogen.length - 1].toFixed(4)}, verwacht ${verwacht.toFixed(4)}\n`);
    kop(jaren);
    ijk();
    toon(NU);
    toon({ ...NU, naam: 'Nu, zonder kosten', kosten: 0 });
    for (const n of [3, 5, 20]) toon({ ...NU, naam: `Nu, ${n} plekken`, plekken: n });
  }

  if (onderdeel === 'uitstap') {
    kop(jaren); ijk();
    for (const u of Object.values(UITSTAPPEN)) toon({ naam: u.naam, instap: INSTAPPEN.I0, uitstap: u });
  }

  // Ronde 1 koos U4 (hoogste CAGR met een terugval kleiner dan BTC houden), U3 als tweede.
  const BESTE_UIT = UITSTAPPEN.U4;
  if (onderdeel === 'instap') {
    kop(jaren); ijk();
    toon(NU);
    for (const i of Object.values(INSTAPPEN)) toon({ naam: `${i.naam} + U4`, instap: i, uitstap: BESTE_UIT });
  }

  // Ronde 2: I0 en I1 binnen 1 procentpunt, zelfde Sharpe, dus de eenvoudigste: I1.
  const BESTE_IN = INSTAPPEN.I1;
  if (onderdeel === 'selectie') {
    kop(jaren); ijk();
    for (const n of [3, 5, 10]) {
      for (const r of Object.keys(RANGORDES) as (keyof typeof RANGORDES)[]) toon({ naam: `I1 + U4, ${n} plekken, rang ${r}`, instap: BESTE_IN, uitstap: BESTE_UIT, plekken: n, rang: r });
      if (n < 10) toon({ naam: `I1 + U4, ${n} plekken, score, gelijk risico`, instap: BESTE_IN, uitstap: BESTE_UIT, plekken: n, grootte: 'risico' });
      console.log('');
    }
  }

  // Ronde 3: 5 plekken en 3 plekken op rang "rustig" binnen 1 procentpunt; 5 plekken heeft de
  // hogere Sharpe. De combinatie is dus I1 + U4, 5 plekken, laagste volatiliteit eerst.
  // De vier regels voor de holdout (paragraaf 6 van het plan), vooraf vastgelegd:
  const REGELS: Strategie[] = [
    NU,
    { naam: 'A: Nu-instap + U4 (beste uitstap)', instap: INSTAPPEN.I0, uitstap: BESTE_UIT },
    { naam: 'B: I1 + U4 (beste instap)', instap: BESTE_IN, uitstap: BESTE_UIT },
    { naam: 'C: I1 + U4, 5 plekken, rustig eerst', instap: BESTE_IN, uitstap: BESTE_UIT, plekken: 5, rang: 'rustig' },
  ];
  // Alleen ter informatie, geen eis: het jaarrendement zonder 2021, het jaar dat alles optilt.
  const zonder2021 = (u: Uitslag) => {
    const js = Object.keys(u.perJaar).filter(j => j !== '2021');
    const groei = js.reduce((x, j) => x * (1 + u.perJaar[j]), 1);
    const dagen = (Date.parse(eind) - Date.parse(datums[0])) / DAG_MS - 365;
    return Math.pow(groei, 365 / dagen) - 1;
  };

  // Meting P: dezelfde poort als poortOpen() in meting-kansen.ts, maar met de breedte over een
// andere set coins. Op de 57 moet hij exact poortOpen() geven (controle hieronder).
function breedtePoort(set: Coin[], btc: Coin): (d: string) => boolean {
  const tel: Record<string, { boven: number; totaal: number }> = {};
  for (const coin of set) for (let i = 50; i < coin.c.length; i++) {
    const t = (tel[coin.datum[i]] ??= { boven: 0, totaal: 0 });
    t.totaal++;
    if (coin.c[i].close > coin.ema50[i]) t.boven++;
  }
  const breedte: Record<string, number> = {};
  for (const [d, t] of Object.entries(tel)) if (t.totaal >= 20) breedte[d] = t.boven / t.totaal;
  const dagen = Object.keys(breedte).sort();
  const stijgt = new Set<string>();
  for (let i = 20; i < dagen.length; i++) if (breedte[dagen[i]] > breedte[dagen[i - 20]]) stijgt.add(dagen[i]);
  const btc50 = new Set<string>();
  for (let i = 50; i < btc.c.length; i++) if (btc.c[i].close > btc.ema50[i]) btc50.add(btc.datum[i]);
  return d => btc50.has(d) && stijgt.has(d);
}
const metPoort = (set: Coin[], poort: (d: string) => boolean): Coin[] =>
  set.map(c => ({ ...c, bars: c.bars.map(b => ({ ...b, poort: poort(b.datum) })) }));

  if (onderdeel === 'klimaat') {
    // De 148 coins staan na node scripts/haal-historie.mjs 9 ook in data/historie/.
    const set148 = [...set57, ...laadSet(MAP_57, STANDAARD_UNIVERSUM.filter(s => !KLIMAAT_UNIVERSUM.includes(s)))];
    console.log(`  ${set148.length} coins met historie voor de brede set.\n`);
    const p57 = breedtePoort(set57, btc), p148 = breedtePoort(set148, btc);
    const fout = datums.filter(d => p57(d) !== poortOpen(d)).length;
    console.log(`  controle: breedte op de 57 wijkt op ${fout} van ${datums.length} dagen af van poortOpen() (verwacht 0)`);
    const gelijk = datums.filter(d => p57(d) === p148(d)).length;
    console.log(`  zelfde oordeel op ${gelijk} van ${datums.length} dagen (${pct(gelijk / datums.length)}); open: 57 op ${datums.filter(p57).length} dagen, 148 op ${datums.filter(p148).length} dagen`);
    const perJaar = jaren.map(j => { const ds = datums.filter(d => d.startsWith(j)); return `${j} ${pct(ds.filter(d => p57(d) === p148(d)).length / ds.length)}`; });
    console.log(`  zelfde oordeel per jaar: ${perJaar.join(', ')}\n`);
    kop(jaren);
    ijk();
    rij('BTC met poort op 148', uitslag(eenMunt(btc, p148, datums)), jaren);
    const C: Strategie = { naam: 'C', instap: INSTAPPEN.I1, uitstap: UITSTAPPEN.U4, plekken: 5, rang: 'rustig' };
    const uitkomst: Record<string, Uitslag> = {};
    for (const [handelNaam, basis] of [['57', set57], ['148', set148]] as [string, Coin[]][]) {
      for (const [poortNaam, poort] of [['57', p57], ['148', p148]] as [string, (d: string) => boolean][]) {
        const sp = metPoort(basis, poort);
        for (const r of [NU, C]) {
          const cv = portefeuille(sp, r, datums);
          const u = uitslag(cv);
          uitkomst[`${handelNaam}|${r.naam === 'C' ? 'C' : 'Nu'}|${poortNaam}`] = u;
          rij(`handel ${handelNaam}, ${r.naam === 'C' ? 'C' : 'Nu'}, poort ${poortNaam}`, u, jaren, cv.trades.filter(t => t.af));
        }
      }
      console.log('');
    }
    // De lat uit docs/universum-uitbreiding.md.
    let alles = true;
    for (const h of ['57', '148']) for (const r of ['Nu', 'C']) {
      const a = uitkomst[`${h}|${r}|57`], b = uitkomst[`${h}|${r}|148`];
      const js = jaren.filter(j => j !== jaren[0]);
      const beter = js.filter(j => b.perJaar[j] > a.perJaar[j]).length;
      const ok = b.cagr > a.cagr && b.dd >= a.dd && beter > js.length / 2;
      alles &&= ok;
      console.log(`  handel ${h}, ${r}: poort 148 ${ok ? 'BETER' : 'niet beter'} (CAGR ${pct(b.cagr, 1)} tegen ${pct(a.cagr, 1)}, DD ${pct(b.dd)} tegen ${pct(a.dd)}, beter in ${beter} van ${js.length} jaren)`);
    }
    console.log(`\n  Oordeel: ${alles ? 'overstappen op de breedte over 148 coins' : 'de breedte blijft op de 57'}`);
  }

  // Meting Q: de lat voor het Kader-mandje (docs/mandje-lat.md). Regel C op de 148 coins met
  // 1,5% per kant, zoals de app hem gaat volgen. Per startmaand een verse papieren portefeuille van
  // 24 maanden, zoals de live naloop die leeg begint. Vraag: hoe vaak gaat de lat af (-10% na 6 of
  // 12 maanden, noodrem bij een terugval voorbij -30/-40/-50/-60%), en kost of spaart dat geld?
  if (onderdeel === 'lat') {
    const set148 = [...set57, ...laadSet(MAP_57, STANDAARD_UNIVERSUM.filter(s => !KLIMAAT_UNIVERSUM.includes(s)))];
    const KOSTEN = 0.015;
    const C: Strategie = { naam: 'C', instap: INSTAPPEN.I1, uitstap: UITSTAPPEN.U4, plekken: 5, rang: 'rustig', kosten: KOSTEN };
    console.log(`  ${set148.length} coins, 1,5% per kant.\n`);
    kop(jaren);
    ijk();
    rij('C, 148 coins, 1,5%', uitslag(portefeuille(set148, C, datums)), jaren);
    rij('C, 148 coins, 1%', uitslag(portefeuille(set148, { ...C, kosten: KOSTEN_ETORO }, datums)), jaren);
    rij('C, 57 coins, 1,5%', uitslag(portefeuille(set57, C, datums)), jaren);
    console.log('');

    const VENSTER_DAGEN = 730, D6 = 182, D12 = 365;
    const REMMEN = [-0.3, -0.4, -0.5, -0.6];
    // Startdagen: de eerste dag van elke maand met 24 maanden data erna.
    const starts = datums.map((d, k) => [d, k] as const).filter(([d, k], j, a) => (j === 0 || a[j - 1][0].slice(0, 7) !== d.slice(0, 7)) && k + VENSTER_DAGEN < datums.length);
    interface Run { start: string; v: number[]; belegd: number[] }
    const runs: Run[] = starts.map(([d, k]) => {
      const cv = portefeuille(set148, C, datums.slice(k, k + VENSTER_DAGEN + 1));
      return { start: d, v: cv.vermogen, belegd: cv.belegd };
    });
    // Waar gaat de lat af? Eerste dag waarop een regel faalt; -1 als nooit binnen 24 maanden.
    const ijkFaalt = (r: Run) => (r.v[D6] < 0.9 ? D6 : r.v[D12] < 0.9 ? D12 : -1);
    const remFaalt = (r: Run, g: number) => { let piek = 1; for (let k = 0; k < r.v.length; k++) { piek = Math.max(piek, r.v[k]); if (r.v[k] / piek - 1 < g) return k; } return -1; };
    // Na het afgaan: alles verkopen tegen die dag (kosten over het belegde deel) en in cash blijven.
    const metLat = (r: Run, k: number) => (k < 0 ? r.v[r.v.length - 1] : r.v[k] * (1 - KOSTEN * Math.min(1, r.belegd[k] / 5)));
    const eind24 = (r: Run) => r.v[r.v.length - 1];

    console.log(`  ${runs.length} startmaanden (${runs[0].start} t/m ${runs[runs.length - 1].start}), elk 24 maanden.\n`);
    console.log('  Per startmaand: vermogen na 6, 12, 24 maanden en de diepste terugval binnen 24 maanden');
    for (const r of runs) {
      let piek = 1, dd = 0; for (const x of r.v) { piek = Math.max(piek, x); dd = Math.min(dd, x / piek - 1); }
      console.log(`    ${r.start}  6m ${pct(r.v[D6] - 1).padStart(6)}  12m ${pct(r.v[D12] - 1).padStart(6)}  24m ${pct(eind24(r) - 1).padStart(7)}  terugval ${pct(dd).padStart(5)}`);
    }

    const samen = (naam: string, faalt: (r: Run) => number) => {
      const af = runs.filter(r => faalt(r) >= 0);
      // Mediaan, niet gemiddelde: de starts in 2020 met +3000% zouden elk gemiddelde bepalen.
      const med = (xs: number[]) => { const a = [...xs].sort((x, y) => x - y); return a.length ? a[Math.floor(a.length / 2)] : NaN; };
      const zonder = med(runs.map(eind24)), met = med(runs.map(r => metLat(r, faalt(r))));
      const afZonder = med(af.map(eind24)), afMet = med(af.map(r => metLat(r, faalt(r))));
      console.log(`    ${naam.padEnd(34)} gaat af bij ${String(af.length).padStart(2)} van ${runs.length} starts (${pct(af.length / runs.length)})`
        + `  24m mediaan: zonder lat ${pct(zonder - 1)}, met lat ${pct(met - 1)}`
        + (af.length ? `  | alleen die starts: zonder ${pct(afZonder - 1)}, met ${pct(afMet - 1)}` : ''));
    };
    console.log('\n  De lat per onderdeel en samen, over alle starts en apart over de starts vanaf 2022 (na de grote opleving). "Met lat": na het afgaan alles verkopen en cash tot het einde van de 24 maanden.');
    const alleRuns = [...runs];
    for (const [deel, filter] of [['alle starts', () => true], ['starts vanaf 2022', (r: Run) => r.start >= '2022']] as [string, (r: Run) => boolean][]) {
    runs.splice(0, runs.length, ...alleRuns.filter(filter));
    console.log(`\n   ${deel} (${runs.length}):`);
    samen('ijkmoment: -10% na 6 of 12 mnd', ijkFaalt);
    for (const g of REMMEN) samen(`noodrem ${pct(g)}`, r => remFaalt(r, g));
    for (const g of REMMEN) samen(`ijkmoment + noodrem ${pct(g)}`, r => { const a = ijkFaalt(r), b = remFaalt(r, g); return a < 0 ? b : b < 0 ? a : Math.min(a, b); });
    }
    runs.splice(0, runs.length, ...alleRuns);
    // Hoe vroeg gaat de noodrem af, als hij afgaat?
    for (const g of REMMEN) {
      const dagen = runs.map(r => remFaalt(r, g)).filter(k => k >= 0).sort((a, b) => a - b);
      if (dagen.length) console.log(`    noodrem ${pct(g)}: mediaan na ${dagen[Math.floor(dagen.length / 2)]} dagen, vroegst na ${dagen[0]}`);
    }
  }

  if (onderdeel === 'combinatie' || onderdeel === 'toets') {
    kop(jaren);
    const btcHouden = ijk();
    const uit = REGELS.map(s => {
      const cv = portefeuille(set, s, datums);
      const u = uitslag(cv);
      // Plan 6a: de trades die de portefeuille werkelijk nam.
      const losse = cv.trades.filter(t => t.af);
      rij(s.naam, u, jaren, losse);
      return { s, u, losse };
    });
    // Gevoeligheid op de gekozen regel (plan 6 en 6a), geen eisen.
    {
      const c = REGELS[3];
      for (const [naam, v] of [['C, 1,5% per kant', { kosten: 0.015 }], ['C, stop minimaal 10%', { minStop: MIN_STOP_BTC }], ['C, crashcandles vullen slechter', { crash: true }], ['Nu, crashcandles vullen slechter', { crash: true }]] as [string, Partial<Strategie>][]) {
        const basis = naam.startsWith('Nu') ? NU : c;
        const cv = portefeuille(set, { ...basis, ...v }, datums);
        rij(naam, uitslag(cv), jaren, cv.trades.filter(t => t.af));
      }
    }
    console.log('\n  Jaarrendement zonder 2021 (informatie): ' + [['BTC houden', btcHouden], ...uit.map(x => [x.s.naam.split(':')[0], x.u])].map(([n, u]) => `${n} ${pct(zonder2021(u as Uitslag), 1)}`).join(', '));
    console.log('  Mediane netto R per trade: ' + uit.map(x => `${x.s.naam.split(':')[0]} ${f([...x.losse.map(t => t.r)].sort((a, b) => a - b)[Math.floor(x.losse.length / 2)], 2)}`).join(', '));

    // Beschrijvend, geen eis: welke coins dragen C? Winst per coin in procent van de inleg.
    {
      const c = uit[3];
      const per = new Map<string, { n: number; som: number }>();
      for (const t of c.losse) { const x = per.get(t.sym) ?? { n: 0, som: 0 }; x.n++; x.som += t.uitPrijs / t.instap - 1; per.set(t.sym, x); }
      const lijst = [...per.entries()].sort((x, y) => y[1].som - x[1].som);
      console.log(`  C handelde ${per.size} coins. Grootste bijdragen: ` + lijst.slice(0, 8).map(([k, x]) => `${k} ${x.n}x ${pct(x.som)}`).join(', '));
      console.log('  Meest verhandeld: ' + [...per.entries()].sort((x, y) => y[1].n - x[1].n).slice(0, 8).map(([k, x]) => `${k} ${x.n}x`).join(', '));
      const zonderBeste = c.losse.filter(t => t.sym !== lijst[0][0]);
      console.log(`  Netto R per trade zonder ${lijst[0][0]}: ${f(gem(zonderBeste.map(t => t.r)))}, interval [${interval(zonderBeste).map(x => f(x, 2)).join(', ')}]`);
    }

    // De lat uit paragraaf 6, voor elke regel tegen Nu.
    const nu = uit[0];
    for (const x of uit.slice(1)) {
      const [vg, lo, hi] = maandVerschil(x.u, nu.u);
      const js = jaren.filter(j => j in x.u.perJaar && j in nu.u.perJaar && j !== jaren[0]);
      const beter = js.filter(j => x.u.perJaar[j] > nu.u.perJaar[j]).length;
      const [rlo] = interval(x.losse);
      const eisen: [string, boolean][] = [
        [`minstens 150 trades (${x.losse.length})`, x.losse.length >= 150],
        [`CAGR hoger dan Nu (${pct(x.u.cagr, 1)} tegen ${pct(nu.u.cagr, 1)})`, x.u.cagr > nu.u.cagr],
        [`maandverschil met Nu ${pct(vg, 2)}, 90%-interval [${pct(lo, 2)}, ${pct(hi, 2)}] boven nul`, lo > 0],
        [`beter dan Nu in ${beter} van ${js.length} jaren (meerderheid nodig)`, beter > js.length / 2],
        [`max drawdown ${pct(x.u.dd)} niet slechter dan BTC houden (${pct(btcHouden.dd)})`, x.u.dd >= btcHouden.dd],
      ];
      console.log(`\n  ${x.s.naam}: ${eisen.every(e => e[1]) ? 'BETER DAN NU' : 'niet aantoonbaar beter dan Nu'}`);
      for (const [t, ok] of eisen) console.log(`      ${ok ? 'ja ' : 'NEE'}  ${t}`);
      console.log(`      (los: netto R per trade ${f(gem(x.losse.map(t => t.r)))}, ondergrens 90%-interval ${f(rlo, 2)}${rlo > 0 ? ', aantoonbaar boven nul' : ''})`);
    }
  }

  // Stap 0 van docs/algoritme-loop-plan.md (paragraaf 3): de uitstap bij een gat, een sprong of een
  // delisting. De kampioen en Nu op de 148 coins en de holdout, 1,5% per kant, met de reparatie uit,
  // aan, en aan met delistings op -90% van de instap.
  if (onderdeel === 'reparatie') {
    if (!existsSync(MAP_HOLDOUT)) { console.error('Geen holdout. Draai eerst node scripts/haal-holdout.mjs vanuit de repo-root.'); process.exit(1); }
    // Alle sets t/m de einddatum (`tot`), zodat geen candle na de einddatum meedoet.
    const set148 = [...laadSet(MAP_57, KLIMAAT_UNIVERSUM, eind), ...laadSet(MAP_57, STANDAARD_UNIVERSUM.filter(s => !KLIMAAT_UNIVERSUM.includes(s)), eind)];
    const setHoldout = laadSet(MAP_HOLDOUT, undefined, eind);
    const KOSTEN = 0.015;
    const KAMPIOEN: Strategie = { naam: 'Kampioen: regel C (I1 + U4, 5 plekken, rustig eerst)', instap: INSTAPPEN.I1, uitstap: UITSTAPPEN.U4, plekken: 5, rang: 'rustig', kosten: KOSTEN };
    const NU15: Strategie = { ...NU, naam: 'Nu: I0 + U0, 10 plekken', kosten: KOSTEN };
    const VARIANTEN: [string, HandelOpties][] = [['reparatie uit', {}], ['reparatie aan', { reparatie: true }], ['aan, delisting op -90%', { reparatie: true, delistingVerlies: 0.9 }]];
    const SOORTEN: [ReparatieSoort, string][] = [
      ['gat', 'gat-uitstap, op de open na het gat'], ['gatSlot', 'gat, open buiten 0,2 tot 5x: laatste slot'],
      ['sprong', 'sprong zonder gat: laatste slot'], ['delisting', 'delisting'],
      ['doorlopend', '1 tot 3 dagen doorlopend'],
    ];
    const prijs = (x: number) => x.toPrecision(4);
    console.log(`  Reparatie uit docs/algoritme-loop-plan.md, paragraaf 3. 1,5% per kant, einddatum ${eind}.`);
    for (const [setNaam, set] of [['148 coins', set148], ['holdout', setHoldout]] as [string, Coin[]][]) {
      const perSym = new Map(set.map(c => [c.sym, c]));
      console.log(`\n  === ${setNaam}: ${set.length} reeksen ===`);
      // Waar het bestand ophoudt (de laatste candle van het ruwe bestand, niet van het stuk). Dagen als
      // verschil van datumstrings, zoals handel() rekent. Eén regel per bestand: het laatste bewaarde stuk.
      const eindeBestand = set.filter(c => c.laatsteStuk).map(c => ({ sym: c.sym.split('#')[0], dagen: (Date.parse(eind) - Date.parse(datumVan(c.ruw![c.ruw!.length - 1].tijd))) / DAG_MS }));
      const op = eindeBestand.filter(x => x.dagen === 0), kort = eindeBestand.filter(x => x.dagen > 0 && x.dagen <= 3), weg = eindeBestand.filter(x => x.dagen > 3);
      console.log(`  Bestanden per einddag: ${eindeBestand.length} met een bewaard stuk; op de einddatum ${op.length}, 1 tot 3 dagen ervoor ${kort.length}${kort.length ? ` (${kort.map(x => `${x.sym} ${x.dagen}d`).join(', ')})` : ''}, meer dan 3 dagen ervoor (delisting) ${weg.length}.`);
      for (const basis of [KAMPIOEN, NU15]) {
        console.log(`\n  ${basis.naam}`);
        console.log('    ' + 'variant'.padEnd(26) + 'CAGR'.padStart(8) + 'maxDD'.padStart(7) + 'eindvermogen'.padStart(14) + 'genomen'.padStart(9) + 'afgerond'.padStart(10));
        const curves = VARIANTEN.map(([naam, o]) => {
          const cv = portefeuille(set, { ...basis, ...o }, datums);
          const u = uitslag(cv);
          console.log('    ' + naam.padEnd(26) + pct(u.cagr, 1).padStart(8) + pct(u.dd).padStart(7) + u.eind.toFixed(2).padStart(14) + String(cv.trades.length).padStart(9) + String(cv.trades.filter(t => t.af).length).padStart(10));
          return cv;
        });
        // Per genomen trade: hetzelfde signaal met de andere instelling doorgerekend. `nieuw` zegt
        // of de genomen trade de gerepareerde is (dan oud = de ander). minStop en crash komen van de basis.
        const vergelijk = (titel: string, trades: Trade[], ander: HandelOpties, nieuw: boolean) => {
          const per = new Map<ReparatieSoort, { oud: Trade; rep: Trade }[]>();
          for (const t of trades) {
            const coin = perSym.get(t.sym)!;
            const a = handel(coin, coin.barOp.get(t.inIdx - 1)!, basis.uitstap, KOSTEN, basis.minStop ?? 0, eind, basis.crash ?? false, ander)!;
            const [oud, rep] = nieuw ? [a, t] : [t, a];
            if (!rep.reparatie) continue;
            (per.get(rep.reparatie) ?? per.set(rep.reparatie, []).get(rep.reparatie)!).push({ oud, rep });
          }
          const anders = (x: { oud: Trade; rep: Trade }) => x.oud.uitPrijs !== x.rep.uitPrijs || x.oud.uitDatum !== x.rep.uitDatum || x.oud.af !== x.rep.af;
          const totaal = [...per.values()].reduce((s, l) => s + l.filter(anders).length, 0);
          console.log(`    ${titel}: ${totaal} van ${trades.length} genomen trades krijgen een andere uitprijs, uitdatum of af-status`);
          for (const [soort, naam] of SOORTEN) {
            const l = per.get(soort) ?? [];
            const tel = new Map<string, number>();
            for (const x of l) tel.set(x.rep.sym, (tel.get(x.rep.sym) ?? 0) + 1);
            console.log(`      ${naam}: ${l.length} geraakt, ${l.filter(anders).length} anders${l.length ? ` (${[...tel].map(([s, n]) => (n > 1 ? `${s} ${n}x` : s)).join(', ')})` : ''}`);
            for (const { oud, rep } of l.filter(anders)) {
              const liep = (t: Trade) => (t.af ? '' : ' (liep nog)');
              console.log(`        ${rep.sym} signaal ${rep.datum}, instap ${prijs(rep.instap)}: ${prijs(oud.uitPrijs)} op ${oud.uitDatum}${liep(oud)} -> ${prijs(rep.uitPrijs)} op ${rep.uitDatum}${liep(rep)}`);
            }
          }
        };
        vergelijk('Trades van "reparatie uit", gerepareerd doorgerekend', curves[0].trades, VARIANTEN[1][1], false);
        vergelijk('Trades van "reparatie aan", tegen de oude uitstap', curves[1].trades, {}, true);
        vergelijk('Trades van "aan, delisting op -90%", tegen de oude uitstap', curves[2].trades, {}, true);
      }
    }
  }
}

// Zelftoets van de meelopende stop en de reparatie (docs/algoritme-loop-plan.md, paragraaf 3), op
// gemaakte reeksen met bekende uitkomst. Alle verwachte waarden zijn met de hand uitgerekend. Een
// mislukte toets schrijft een regel op stderr en zet de exitcode op 1; een geslaagde zelftoets print
// niets. Een onverwachte fout binnen de toets breekt de import niet af: hij telt als mislukte toets.
{
  const toets = (goed: boolean, melding: string, ...extra: unknown[]) => {
    if (goed) return;
    console.error(`ZELFTOETS MISLUKT: ${melding}`, ...extra);
    process.exitCode = 1;
  };
  try {
  // De meelopende stop en het vaste doel.
  {
    const mk = (o: number, h: number, l: number, cl: number, k: number): Candle => ({ open: o, high: h, low: l, close: cl, volume: 1, tijd: Date.UTC(2020, 0, 1 + k) });
    const c = [mk(100, 100, 100, 100, 0), mk(100, 101, 99, 100, 1), mk(100, 111, 99, 110, 2), mk(110, 121, 109, 120, 3), mk(120, 121, 112, 113, 4), mk(113, 114, 100, 101, 5)];
    const coin: Coin = { sym: 'T', c, datum: c.map(x => datumVan(x.tijd)), atr: c.map(() => 2), ema50: c.map(() => 0), low20: c.map(() => 0), bars: [], barOp: new Map(), laatsteDatum: '2099-01-01' };
    const b = { sym: 'T', i: 0, datum: coin.datum[0], close: 100, instap: 100, atr: 2 } as Bar;
    // Beginstop 94. Slot dag 3 is 120, dus vanaf dag 4 stop 120 - 6 = 114. Dag 4 low 112: uit op 114.
    const t = handel(coin, b, UITSTAPPEN.U2, 0, 0, '2099-01-01');
    toets(t !== null && t.uitIdx === 4 && Math.abs(t.uitPrijs - 114) < 1e-9 && !t.uitOpOpen, 'meelopende stop klopt niet', t);
    // Met doel 3R (= 118) gaat dezelfde trade op dag 3 uit op het doel.
    const t2 = handel(coin, b, UITSTAPPEN.U0, 0, 0, '2099-01-01');
    toets(t2 !== null && t2.uitIdx === 3 && Math.abs(t2.uitPrijs - 118) < 1e-9, 'vast doel klopt niet', t2);
  }

  // De reparatie. Een stuk van zes vlakke candles op 100 (dag 0 t/m 5); met U1 (stop 94, doel 118,
  // 90 dagen) raakt niets, dus het stuk houdt op terwijl de trade loopt. Wat er daarna in het ruwe
  // bestand staat, bepaalt de uitstap.
  const gooit = (f: () => unknown, deel: string) => { try { f(); return false; } catch (e) { return e instanceof Error && e.message.includes(deel); } };
  const dag = (k: number) => Date.UTC(2020, 0, 1 + k);
  const mk = (o: number, k: number): Candle => ({ open: o, high: o + 1, low: o - 1, close: o, volume: 1, tijd: dag(k) });
  const stuk = [0, 1, 2, 3, 4, 5].map(k => mk(100, k));
  const maak = (na: Candle[]): Coin => ({
    sym: 'R', c: stuk, datum: stuk.map(x => datumVan(x.tijd)), atr: stuk.map(() => 2), ema50: stuk.map(() => 0), low20: stuk.map(() => 0),
    bars: [], barOp: new Map(), laatsteDatum: datumVan(dag(5)), ruw: [...stuk, ...na], ruwStart: 0, laatsteStuk: na.length === 0,
  });
  const b = { sym: 'R', i: 0, datum: datumVan(dag(0)), close: 100, instap: 100, atr: 2, poort: true } as Bar;
  const d = (k: number) => datumVan(dag(k));
  const AAN: HandelOpties = { reparatie: true };
  const U1 = UITSTAPPEN.U1;
  const ok = (t: Trade | null, prijs: number, datum: string, opOpen: boolean, af: boolean, soort: ReparatieSoort | undefined) =>
    t !== null && Math.abs(t.uitPrijs - prijs) < 1e-9 && t.uitDatum === datum && t.uitOpOpen === opOpen && t.af === af && t.reparatie === soort;

  // Gat van 5 dagen, open 90 (0,9x): uit op de open na het gat.
  const g = handel(maak([mk(90, 10)]), b, U1, 0, 0, d(30), false, AAN);
  toets(ok(g, 90, d(10), true, true, 'gat') && g!.uitIdx === 6 && !g!.delisting, 'reparatie: gat-uitstap klopt niet', g);
  // Gat, maar de open is 10 (0,1x, hergebruikte ticker): het laatste slot.
  const g2 = handel(maak([mk(10, 10)]), b, U1, 0, 0, d(30), false, AAN);
  toets(ok(g2, 100, d(5), false, true, 'gatSlot'), 'reparatie: gat buiten 0,2-5x klopt niet', g2);
  // Gat en sprong tegelijk (open 1000 na 5 dagen): gat gaat voor, de open valt buiten 5x, dus het slot.
  const g3 = handel(maak([mk(1000, 10)]), b, U1, 0, 0, d(30), false, AAN);
  toets(ok(g3, 100, d(5), false, true, 'gatSlot'), 'reparatie: voorrang gat boven sprong klopt niet', g3);
  // Sprong zonder gat (open 1000 op dag 6): het laatste slot, zoals vroeger.
  const s = handel(maak([mk(1000, 6)]), b, U1, 0, 0, d(30), false, AAN);
  toets(ok(s, 100, d(5), false, true, 'sprong') && s!.opKnip === true, 'reparatie: sprong klopt niet', s);
  // Bestand houdt 25 dagen voor de einddatum op: delisting op het laatste slot, of op 10% van de instap.
  const x = handel(maak([]), b, U1, 0, 0, d(30), false, AAN);
  toets(ok(x, 100, d(5), false, true, 'delisting') && x!.delisting, 'reparatie: delisting klopt niet', x);
  // -90%: uit op 10. Netto R = (10 - 100 - 0,01 x (100 + 10)) / 6 = -91,1 / 6.
  const x9 = handel(maak([]), b, U1, 0.01, 0, d(30), false, { reparatie: true, delistingVerlies: 0.9 });
  toets(ok(x9, 10, d(5), false, true, 'delisting') && Math.abs(x9!.r - (-91.1 / 6)) < 1e-9, 'reparatie: delisting op -90% klopt niet', x9);
  // 4 dagen voor de einddatum: delisting. 3 en 1 dag: doorlopend, de trade loopt nog tot de einddatum.
  toets(ok(handel(maak([]), b, U1, 0, 0, d(9), false, AAN), 100, d(5), false, true, 'delisting'), 'reparatie: grens 4 dagen klopt niet');
  toets(ok(handel(maak([]), b, U1, 0, 0, d(8), false, AAN), 100, d(8), false, false, 'doorlopend'), 'reparatie: grens 3 dagen klopt niet');
  toets(ok(handel(maak([]), b, U1, 0, 0, d(6), false, AAN), 100, d(6), false, false, 'doorlopend'), 'reparatie: 1 dag klopt niet');
  // Bestand loopt t/m de einddatum: zoals altijd, de trade liep nog.
  toets(ok(handel(maak([]), b, U1, 0, 0, d(5), false, AAN), 100, d(5), false, false, undefined), 'reparatie: tot de einddatum klopt niet');

  // B1: een candle na de einddatum telt als afwezig. Gat tot dag 10, einddatum dag 8: het stuk houdt
  // 3 dagen ervoor op, dus doorlopend. Einddatum dag 9: 4 dagen, dus delisting. Precies op dag 10: gat.
  // In alle drie gevallen gelijk aan hetzelfde bestand afgekapt op de einddatum (`tot`).
  const gelijk = (a: Trade | null, z: Trade | null) => a !== null && z !== null && a.uitPrijs === z.uitPrijs && a.uitDatum === z.uitDatum &&
    a.af === z.af && a.reparatie === z.reparatie && a.delisting === z.delisting && a.uitIdx === z.uitIdx;
  const n8 = handel(maak([mk(90, 10)]), b, U1, 0, 0, d(8), false, AAN), n9 = handel(maak([mk(90, 10)]), b, U1, 0, 0, d(9), false, AAN);
  toets(ok(n8, 100, d(8), false, false, 'doorlopend'), 'reparatie: gat tot na de einddatum, 3 dagen, klopt niet', n8);
  toets(ok(n9, 100, d(5), false, true, 'delisting') && n9!.delisting, 'reparatie: gat tot na de einddatum, 4 dagen, klopt niet', n9);
  toets(gelijk(n8, handel(maak([]), b, U1, 0, 0, d(8), false, AAN)) && gelijk(n9, handel(maak([]), b, U1, 0, 0, d(9), false, AAN)),
    'reparatie: uitkomst hangt af van het afkappen op de einddatum');
  toets(ok(handel(maak([mk(90, 10)]), b, U1, 0, 0, d(10), false, AAN), 90, d(10), true, true, 'gat'), 'reparatie: gat precies tot de einddatum klopt niet');

  // Gat van precies 3 dagen is geen gat, in stukken() en in handel(). stukken(): 400 + 400 candles,
  // 3 dagen ertussen geeft één stuk van 800, 4 dagen geeft twee stukken van 400.
  const lang = (o: number, van: number, n: number) => Array.from({ length: n }, (_, k) => mk(o, van + k));
  toets(stukken([...lang(100, 0, 400), ...lang(100, 402, 400)]).map(x => x.length).join() === '800', 'stukken: gat van 3 dagen knipt');
  toets(stukken([...lang(100, 0, 400), ...lang(100, 403, 400)]).map(x => x.length).join() === '400,400', 'stukken: gat van 4 dagen knipt niet');
  // handel(): 3 dagen met open 1000 is een sprong zonder gat; 3 dagen met open 90 had stukken() niet geknipt: fout.
  toets(ok(handel(maak([mk(1000, 8)]), b, U1, 0, 0, d(30), false, AAN), 100, d(5), false, true, 'sprong'), 'reparatie: 3 dagen plus sprong klopt niet');
  toets(gooit(() => handel(maak([mk(90, 8)]), b, U1, 0, 0, d(30), false, AAN), 'zonder gat en zonder sprong'), 'reparatie: 3 dagen zonder sprong gooit niet');
  toets(gooit(() => handel(maak([mk(90, 6)]), b, U1, 0, 0, d(30), false, AAN), 'zonder gat en zonder sprong'), 'reparatie: volgende dag zonder sprong gooit niet');

  // Grenzen 0,2x en 5x tellen als binnen. stukken(): open 20 na slot 100 (0,2x) en 500 (5x) knipt
  // niet, 19,99 en 500,01 wel.
  const knip = (o: number) => stukken([...lang(100, 0, 400), ...lang(o, 400, 400)]).length;
  toets(knip(20) === 1 && knip(500) === 1 && knip(19.99) === 2 && knip(500.01) === 2, 'stukken: grenzen 0,2x en 5x kloppen niet', knip(20), knip(500), knip(19.99), knip(500.01));
  // handel(), na een gat van 5 dagen: 20 en 500 zijn een gat-uitstap op die open, 19,99 en 500,01 het laatste slot.
  toets(ok(handel(maak([mk(20, 10)]), b, U1, 0, 0, d(30), false, AAN), 20, d(10), true, true, 'gat'), 'reparatie: grens 0,2x klopt niet');
  toets(ok(handel(maak([mk(500, 10)]), b, U1, 0, 0, d(30), false, AAN), 500, d(10), true, true, 'gat'), 'reparatie: grens 5x klopt niet');
  toets(ok(handel(maak([mk(19.99, 10)]), b, U1, 0, 0, d(30), false, AAN), 100, d(5), false, true, 'gatSlot'), 'reparatie: net onder 0,2x klopt niet');
  toets(ok(handel(maak([mk(500.01, 10)]), b, U1, 0, 0, d(30), false, AAN), 100, d(5), false, true, 'gatSlot'), 'reparatie: net boven 5x klopt niet');
  // Zonder gat: 0,2x en 5x had stukken() niet geknipt, dus fout; net erbuiten is een sprong.
  toets(gooit(() => handel(maak([mk(20, 6)]), b, U1, 0, 0, d(30), false, AAN), 'zonder gat en zonder sprong'), 'reparatie: 0,2x zonder gat gooit niet');
  toets(gooit(() => handel(maak([mk(500, 6)]), b, U1, 0, 0, d(30), false, AAN), 'zonder gat en zonder sprong'), 'reparatie: 5x zonder gat gooit niet');
  toets(ok(handel(maak([mk(19.99, 6)]), b, U1, 0, 0, d(30), false, AAN), 100, d(5), false, true, 'sprong'), 'reparatie: net onder 0,2x zonder gat klopt niet');

  // Gat direct na de instapcandle: signaal op dag 4, instap op de open van dag 5 (de laatste van het
  // stuk), daarna het gat. Uit op de open van dag 10 op 90, uitIdx 6.
  const bLaat = { ...b, i: 4, datum: d(4) } as Bar;
  const gi = handel(maak([mk(90, 10)]), bLaat, U1, 0, 0, d(30), false, AAN);
  toets(ok(gi, 90, d(10), true, true, 'gat') && gi!.inIdx === 5 && gi!.uitIdx === 6, 'reparatie: gat direct na de instap klopt niet', gi);

  // Reparatie uit: het gat-geval gaat zoals vroeger op het laatste slot uit.
  const o = handel(maak([mk(90, 10)]), b, U1, 0, 0, d(30));
  toets(ok(o, 100, d(5), false, true, undefined) && o!.opKnip === true, 'reparatie uit: oude uitstap klopt niet', o);
  // Het stuk eindigt precies op i + maxDagen: de houdtijd is om, het slot geldt, geen reparatie.
  const h = handel(maak([mk(90, 10)]), b, { naam: 't', soort: 'doel', doelR: 3, maxDagen: 5 }, 0, 0, d(30), false, AAN);
  toets(ok(h, 100, d(5), false, true, undefined) && !h!.opKnip, 'reparatie: houdtijd op het einde van het stuk klopt niet', h);

  // Geen stille no-ops.
  toets(gooit(() => handel({ ...maak([]), ruw: undefined }, b, U1, 0, 0, d(30), false, AAN), 'geen ruw bestand'), 'reparatie: zonder ruw gooit niet');
  toets(gooit(() => handel({ ...maak([]), ruwStart: undefined }, b, U1, 0, 0, d(30), false, AAN), 'geen ruw bestand'), 'reparatie: zonder ruwStart gooit niet');
  toets(gooit(() => handel({ ...maak([]), ruwStart: -1 }, b, U1, 0, 0, d(30), false, AAN), 'geen ruw bestand'), 'reparatie: ruwStart -1 gooit niet');
  toets(gooit(() => handel(maak([]), b, U1, 0, 0, d(30), false, { delistingVerlies: 0.9 }), 'alleen met reparatie'), 'handel: delistingVerlies zonder reparatie gooit niet');

  // B4: twee stukken uit één ruw bestand, via coinsUitRuw() en dus stukken(). Stuk 1: 450 candles op
  // 100 (dag 0 t/m 449). Gat van 10 dagen. Stuk 2: 420 candles op 90 (dag 459 t/m 878). Einddatum dag 900.
  const ruw2 = [...lang(100, 0, 450), ...lang(90, 459, 420)];
  const twee = coinsUitRuw('S', ruw2);
  toets(twee.length === 2 && twee[0].sym === 'S#1' && twee[1].sym === 'S#2' && twee[0].ruw === ruw2 && twee[1].ruw === ruw2 &&
    twee[0].ruwStart === 0 && twee[1].ruwStart === 450 && twee[0].laatsteStuk === false && twee[1].laatsteStuk === true,
  'coinsUitRuw: stukken, ruwStart of laatsteStuk kloppen niet', twee.map(c => [c.sym, c.c.length, c.ruwStart, c.laatsteStuk]));
  if (twee.length === 2) {
    // Signaal op candle 447 van stuk 1, instap 100 op candle 448. Het stuk houdt op na candle 449;
    // de eerste candle van stuk 2 (ruw[450], dag 459, open 90) is de gat-uitstap.
    const t1 = handel(twee[0], { sym: 'S#1', i: 447, datum: d(447), close: 100, instap: 100, atr: 2, poort: true } as Bar, U1, 0, 0, d(900), false, AAN);
    toets(ok(t1, 90, d(459), true, true, 'gat') && t1!.uitIdx === 450, 'coinsUitRuw: gat-uitstap aan het einde van stuk 1 klopt niet', t1);
    // Signaal op candle 417 van stuk 2 (dag 876), instap 90 (stop 84, doel 108). Na candle 419 (dag 878)
    // staat er niets meer in het bestand, 22 dagen voor de einddatum: delisting op het slot 90.
    const t2 = handel(twee[1], { sym: 'S#2', i: 417, datum: d(876), close: 90, instap: 90, atr: 2, poort: true } as Bar, U1, 0, 0, d(900), false, AAN);
    toets(ok(t2, 90, d(878), false, true, 'delisting') && t2!.delisting && t2!.uitIdx === 419, 'coinsUitRuw: delisting aan het einde van stuk 2 klopt niet', t2);
  }

  // Drie stukken, het middelste korter dan 400 candles. Stuk A: 450 candles op 100 (dag 0 t/m 449).
  // Gat van 10 dagen. Stuk B: 100 candles op 90 (dag 459 t/m 558), valt af. Gat van 10 dagen. Stuk C:
  // 420 candles op 80 (dag 568 t/m 987). Gat van 10 dagen. Stuk D: 50 candles op 70 (dag 997 t/m
  // 1046), valt af. Bewaard: S#1 = A (ruwStart 0) en S#2 = C (ruwStart 450 + 100 = 550).
  const ruw3 = [...lang(100, 0, 450), ...lang(90, 459, 100), ...lang(80, 568, 420), ...lang(70, 997, 50)];
  const drie = coinsUitRuw('S', ruw3, d(1100));
  toets(drie.length === 2 && drie[0].sym === 'S#1' && drie[1].sym === 'S#2' && drie[0].ruwStart === 0 && drie[1].ruwStart === 550 &&
    drie[0].c.length === 450 && drie[1].c.length === 420 && drie[0].laatsteStuk === false && drie[1].laatsteStuk === true && drie[1].tot === d(1100),
  'coinsUitRuw: drie stukken met een weggevallen middenstuk kloppen niet', drie.map(c => [c.sym, c.c.length, c.ruwStart, c.laatsteStuk, c.tot]));
  if (drie.length === 2) {
    // S#1: signaal op candle 447, instap 100 op candle 448, stuk houdt op na candle 449 (dag 449).
    // De volgende candle in het ruwe bestand is ruw[450]: de eerste van het weggevallen stuk B, dag 459,
    // open 90 (0,9x). Gat-uitstap op 90 op dag 459, uitIdx 450.
    const a = handel(drie[0], { sym: 'S#1', i: 447, datum: d(447), close: 100, instap: 100, atr: 2, poort: true } as Bar, U1, 0, 0, d(1100), false, AAN);
    toets(ok(a, 90, d(459), true, true, 'gat') && a!.uitIdx === 450, 'drie stukken: gat-uitstap naar het weggevallen stuk klopt niet', a);
    // S#2 (ruwStart 550): signaal op candle 417 (dag 568 + 417 = 985), instap 80 (stop 74, doel 98).
    // Stuk houdt op na candle 419 (dag 987); ruw[550 + 420] = ruw[970] is de eerste van stuk D,
    // dag 997, open 70 (0,875x). Gat-uitstap op 70 op dag 997, uitIdx 420.
    const c3 = handel(drie[1], { sym: 'S#2', i: 417, datum: d(985), close: 80, instap: 80, atr: 2, poort: true } as Bar, U1, 0, 0, d(1100), false, AAN);
    toets(ok(c3, 70, d(997), true, true, 'gat') && c3!.uitIdx === 420, 'drie stukken: gat-uitstap uit een stuk met ruwStart > 0 klopt niet', c3);
    // Geladen t/m dag 1000 en gerekend met einddatum dag 1100: weigert (anders stil een delisting).
    const kort = coinsUitRuw('S', ruw3.filter(x => datumVan(x.tijd) <= d(1000)), d(1000));
    toets(gooit(() => handel(kort[1], { sym: 'S#2', i: 417, datum: d(985), close: 80, instap: 80, atr: 2, poort: true } as Bar, U1, 0, 0, d(1100), false, AAN), 'vóór de einddatum'),
      'reparatie: tot vóór de einddatum gooit niet');
  }
  // delistingVerlies buiten 0 tot 1 weigert; 0 en 1 zelf mogen.
  toets(gooit(() => handel(maak([]), b, U1, 0, 0, d(30), false, { reparatie: true, delistingVerlies: 1.5 }), 'buiten 0 tot 1'), 'handel: delistingVerlies 1,5 gooit niet');
  toets(gooit(() => handel(maak([]), b, U1, 0, 0, d(30), false, { reparatie: true, delistingVerlies: -0.1 }), 'buiten 0 tot 1'), 'handel: delistingVerlies -0,1 gooit niet');
  toets(ok(handel(maak([]), b, U1, 0, 0, d(30), false, { reparatie: true, delistingVerlies: 1 }), 0, d(5), false, true, 'delisting'), 'handel: delistingVerlies 1 klopt niet');

  // Portefeuille: koopt op dag 1 op 100, staat tijdens het gat op 100, verkoopt op de open van dag 10 op 90.
  const coin = maak([mk(90, 10)]);
  coin.bars = [b];
  const datums = Array.from({ length: 13 }, (_, k) => d(k));
  const s0: Strategie = { naam: 't', instap: { naam: 't', kiest: () => true }, uitstap: U1, plekken: 1, kosten: 0 };
  const pa = portefeuille([coin], { ...s0, reparatie: true }, datums), pu = portefeuille([coin], s0, datums);
  toets(Math.abs(pa.vermogen[9] - 1) < 1e-9 && pa.belegd[9] === 1 && Math.abs(pa.vermogen[10] - 0.9) < 1e-9 && pa.belegd[10] === 0,
    'reparatie: portefeuille sluit niet op de open na het gat', pa.vermogen, pa.belegd);
  toets(Math.abs(pu.vermogen[12] - 1) < 1e-9 && pu.belegd[5] === 0, 'reparatie uit: portefeuille sluit niet op het laatste slot', pu.vermogen, pu.belegd);
  // Vangnet: dag 10 (de gat-uitstap) staat niet in de datums. Op dag 9 (plek 9) nog 1 belegd op 1,0;
  // op dag 11 (plek 10) gesloten op 90: vermogen 0,9.
  const zonder10 = datums.filter(x => x !== d(10));
  const pv = portefeuille([coin], { ...s0, reparatie: true }, zonder10);
  toets(Math.abs(pv.vermogen[9] - 1) < 1e-9 && pv.belegd[9] === 1 && Math.abs(pv.vermogen[10] - 0.9) < 1e-9 && pv.belegd[10] === 0,
    'reparatie: vangnet in portefeuille sluit niet', pv.vermogen, pv.belegd);
  // Met 1% kosten per kant. Kopen op dag 1: bedrag 1, stuks 1 / (100 x 1,01) = 1/101, waarde op het
  // slot 100/101 = 0,990099.
  const sk: Strategie = { ...s0, kosten: 0.01, reparatie: true };
  const kaal = maak([]);
  kaal.bars = [b];
  // Doorlopend: datums dag 0 t/m 7, einddatum dag 7, bestand hield 2 dagen eerder op. Dag 6 nog open
  // op 100/101; dag 7 verkocht op het slot 100 min 1%: 1/101 x 100 x 0,99 = 99/101 = 0,980198.
  const pd = portefeuille([kaal], sk, datums.slice(0, 8));
  toets(Math.abs(pd.vermogen[6] - 100 / 101) < 1e-9 && pd.belegd[6] === 1 && Math.abs(pd.vermogen[7] - 99 / 101) < 1e-9 && pd.belegd[7] === 0 &&
    pd.trades.length === 1 && pd.trades[0].reparatie === 'doorlopend' && !pd.trades[0].af, 'reparatie: portefeuille met doorlopend klopt niet', pd.vermogen, pd.belegd);
  // Delisting: datums dag 0 t/m 12, 7 dagen na het einde van het bestand. Dag 4 open op 100/101; dag 5
  // verkocht op het slot 100 min 1%: 99/101 = 0,980198, en zo tot het einde.
  const px = portefeuille([kaal], sk, datums);
  toets(Math.abs(px.vermogen[4] - 100 / 101) < 1e-9 && Math.abs(px.vermogen[5] - 99 / 101) < 1e-9 && px.belegd[5] === 0 && Math.abs(px.vermogen[12] - 99 / 101) < 1e-9,
    'reparatie: portefeuille met delisting klopt niet', px.vermogen, px.belegd);
  // Delisting op -90%: verkocht op 10 min 1%: 1/101 x 10 x 0,99 = 9,9/101 = 0,0980198.
  const px9 = portefeuille([kaal], { ...sk, delistingVerlies: 0.9 }, datums);
  toets(Math.abs(px9.vermogen[4] - 100 / 101) < 1e-9 && Math.abs(px9.vermogen[5] - 9.9 / 101) < 1e-9 && px9.belegd[5] === 0 && Math.abs(px9.vermogen[12] - 9.9 / 101) < 1e-9,
    'reparatie: portefeuille met delisting op -90% klopt niet', px9.vermogen, px9.belegd);
  // Verboden combinaties, ook als er geen enkele trade zou vallen.
  toets(gooit(() => portefeuille([kaal], { ...s0, delistingVerlies: 0.9 }, datums), 'alleen met reparatie'), 'portefeuille: delistingVerlies zonder reparatie gooit niet');
  toets(gooit(() => losseTrades([kaal], { ...s0, delistingVerlies: 0.9 }, d(12)), 'alleen met reparatie'), 'losseTrades: delistingVerlies zonder reparatie gooit niet');
  toets(gooit(() => portefeuille([kaal], { ...s0, reparatie: true, knipVerlies: 0.5 }, datums), 'knipVerlies en reparatie'), 'portefeuille: knipVerlies met reparatie gooit niet');
  toets(gooit(() => losseTrades([kaal], { ...s0, reparatie: true, knipVerlies: 0.5 }, d(12)), 'knipVerlies en reparatie'), 'losseTrades: knipVerlies met reparatie gooit niet');
  toets(gooit(() => portefeuille([kaal], { ...s0, reparatie: true, delistingVerlies: 2 }, datums), 'buiten 0 tot 1'), 'portefeuille: delistingVerlies 2 gooit niet');
  } catch (e) {
    toets(false, 'zelftoets gooide onverwacht een fout', e instanceof Error ? e.message : e);
  }
}
