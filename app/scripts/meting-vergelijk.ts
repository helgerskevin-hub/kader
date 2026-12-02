// Meting R: de drie generaties van het Markt-algoritme naast elkaar, als portefeuille, na kosten.
// Beschrijvend: alle jaren en coins zijn in eerdere metingen al bekeken. Er wordt hier niets
// afgesteld; de keuzes hieronder lagen vast voordat het script draaide (zie docs/metingen.md,
// meting R, en docs/vergelijking-algoritmes.md).
//
//   Origineel (tot 11 nov 2026): KOOP = score 55+ en R/R 2 op Markts eigen niveaus uit
//     scoorCandles() (stop onder de swing low, geclamped op 0,5 tot 3x ATR; doel entry + 3x ATR),
//     hoogstens 30 dagen. De app zette KOOP op WATCH als de klimaatpoort dicht stond, dus de
//     variant MET poort is wat de app toonde. Zonder poort staat ernaast.
//   Nu (11 en 12 nov 2026): score 55+, poort open, stop 3x ATR, doel 3R, hoogstens 30 dagen.
//   Mandje (regel C, sinds 12 nov 2026): poort open, de 5 rustigste coins, stop loopt mee met
//     het laagste punt van 20 dagen.
//
// Waar Origineel afwijkt van generatie 1 zoals hij in de app liep: de app scoorde de lopende
// (onafgesloten) dag, hier telt de afgesloten dag met instap op de open erna; de app had geen
// houdtijd, hier geldt de 30 dagen uit meting N; de app sorteerde op BEVESTIGD, R/R-eis, score en
// R/R, hier op score en daarna symbool. Origineel en Nu draaiden in de app op de 57 coins; hun rijen
// op de 148 en de holdout zijn een "wat als".
//
// De kern (portefeuille, kosten, poort, knippen bij redenominaties) komt uit meting-algoritme.ts.
//
// Gebruik (vanuit app/): npx tsx scripts/meting-vergelijk.ts
// Data: node scripts/haal-historie.mjs 9 en node scripts/haal-holdout.mjs (vanuit de repo-root).

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Candle } from '../src/engine/types';
import { KLIMAAT_UNIVERSUM, STANDAARD_UNIVERSUM, MIN_RISK_REWARD } from '../src/engine/analyzer';
import { DREMPEL_KOOP } from '../src/engine/drempels';
import { poortBekend, btcBoven200, gem, f, KOSTEN_ETORO } from './meting-kansen';
import {
  laadSet, losseTrades, portefeuille, eenMunt, uitslag, INSTAPPEN, UITSTAPPEN, MAP_57, MAP_HOLDOUT, DAG_MS,
  Coin, Curve, Strategie, Trade, Uitstap, Instap,
} from './meting-algoritme';

const KOSTEN = 0.015;                 // hoofduitkomst, per kant
const KNIP_CONTROLE = '2026-11-11';   // de laatste dag in de data van meting N, O en Q

// --- de drie generaties ----------------------------------------------------------------------

// Markts eigen niveaus, zoals marktNiveaus() in meting-kansen.ts: de stopafstand van de
// signaaldag (slot min swing-low-stop) onder de instap, het doel 3x ATR boven de instap.
const ORIG_UIT: Uitstap = {
  naam: 'eigen niveaus, 30d', soort: 'doel', maxDagen: 30,
  niveaus: (b, instap) => ({ stop: instap - (b.close - b.stopMarkt), doel: instap + 3 * b.atr }),
};
const koopOrig = (b: { score: number; rrMarkt: number }) => b.score >= DREMPEL_KOOP && b.rrMarkt >= MIN_RISK_REWARD - 1e-9;
const ORIG_MET: Instap = { naam: 'KOOP + R/R 2, poort open', kiest: b => b.poort && koopOrig(b) };
const ORIG_ZONDER: Instap = { naam: 'KOOP + R/R 2, zonder poort', kiest: b => koopOrig(b) };

interface Regel { kort: string; s: Strategie }
function regels(kosten: number): Regel[] {
  const r = (kort: string, naam: string, instap: Instap, uitstap: Uitstap, plekken: number, rang: 'score' | 'rustig'): Regel =>
    ({ kort, s: { naam, instap, uitstap, plekken, rang, kosten } });
  return [
    r('orig10', 'Origineel, poort (app), 10 plekken', ORIG_MET, ORIG_UIT, 10, 'score'),
    r('orig5', 'Origineel, poort (app), 5 plekken', ORIG_MET, ORIG_UIT, 5, 'score'),
    r('origZ10', 'Origineel, zonder poort, 10 plekken', ORIG_ZONDER, ORIG_UIT, 10, 'score'),
    r('origZ5', 'Origineel, zonder poort, 5 plekken', ORIG_ZONDER, ORIG_UIT, 5, 'score'),
    r('nu10', 'Nu, 10 plekken', INSTAPPEN.I0, UITSTAPPEN.U0, 10, 'score'),
    r('nu5', 'Nu, 5 plekken', INSTAPPEN.I0, UITSTAPPEN.U0, 5, 'score'),
    r('mandje', 'Mandje (regel C), 5 plekken', INSTAPPEN.I1, UITSTAPPEN.U4, 5, 'rustig'),
  ];
}

// --- statistiek op dagstappen ------------------------------------------------------------------
//
// Stap k loopt van het slot van datums[k-1] naar het slot van datums[k]. Een stap is een bull-stap
// als het BTC-slot van datums[k-1] (de dag ERVOOR) boven de EMA200 van BTC lag. Dat is op de open
// van dag k bekend; het is een indeling, geen beslissing.

interface Stap { d: string; r: number; dagen: number; bull: boolean; belegd: number }
function stappen(cv: Curve): Stap[] {
  const uit: Stap[] = [];
  for (let k = 1; k < cv.datums.length; k++) {
    uit.push({
      d: cv.datums[k], r: cv.vermogen[k] / cv.vermogen[k - 1] - 1,
      dagen: (Date.parse(cv.datums[k]) - Date.parse(cv.datums[k - 1])) / DAG_MS,
      bull: btcBoven200(cv.datums[k - 1]), belegd: cv.belegd[k],
    });
  }
  return uit;
}
function groei(st: Stap[]): { totaal: number; perJaar: number; dagen: number } {
  let g = 1, dagen = 0;
  for (const s of st) { g *= 1 + s.r; dagen += s.dagen; }
  return { totaal: g - 1, perJaar: dagen > 0 ? Math.pow(g, 365 / dagen) - 1 : NaN, dagen };
}
function terugval(st: Stap[]): number {
  let v = 1, piek = 1, dd = 0;
  for (const s of st) { v *= 1 + s.r; piek = Math.max(piek, v); dd = Math.min(dd, v / piek - 1); }
  return dd;
}
// Diepste terugval binnen één aaneengesloten reeks bear-stappen, elke reeks begint op zijn eigen piek.
function diepsteBear(st: Stap[]): { dd: number; van: string; tot: string } {
  let beste = { dd: 0, van: '', tot: '' };
  let k = 0;
  while (k < st.length) {
    if (st[k].bull) { k++; continue; }
    let e = k;
    while (e < st.length && !st[e].bull) e++;
    const dd = terugval(st.slice(k, e));
    if (dd < beste.dd) beste = { dd, van: st[k].d, tot: st[e - 1].d };
    k = e;
  }
  return beste;
}

// Hoofdcijfers op een deel van de stappen (alles, of zonder 2021). Trades tellen op hun signaaldag.
// trades/jaar telt alle genomen trades (ook een die aan het einde nog loopt), n en R alleen de afgeronde.
interface Hoofd { cagr: number; dd: number; inMarkt: number; bezetting: number; trPerJaar: number; n: number; r: number; medR: number }
const mediaanVan = (a: number[]) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
function hoofd(cv: Curve, plekken: number, houd: (d: string) => boolean, losse: Trade[] | null): Hoofd {
  const st = stappen(cv).filter(s => houd(s.d));
  const g = groei(st);
  const genomen = losse ? cv.trades.filter(t => houd(t.datum)) : [];
  const af = (losse ?? []).filter(t => houd(t.datum));
  return {
    cagr: g.perJaar, dd: terugval(st),
    inMarkt: st.filter(s => s.belegd > 0).length / st.length,
    bezetting: gem(st.map(s => s.belegd)) / plekken,
    trPerJaar: losse ? genomen.length / (g.dagen / 365) : NaN,
    n: af.length, r: gem(af.map(t => t.r)), medR: mediaanVan(af.map(t => t.r)),
  };
}

// --- opmaak (Markdown, Nederlandse komma) -----------------------------------------------------

const komma = (s: string) => s.replace('.', ',');
const p = (x: number, d = 0) => (x === undefined || isNaN(x) ? '.' : komma((x >= 0 ? '+' : '') + (x * 100).toFixed(d) + '%'));
const pp = (x: number) => (isNaN(x) ? '.' : komma((x * 100).toFixed(0) + '%'));
const rr = (x: number, d = 2) => (isNaN(x) ? '.' : komma(f(x, d)));
const tabel = (kop: string[], rijen: string[][]) => {
  console.log('| ' + kop.join(' | ') + ' |');
  console.log('|' + kop.map(() => '---').join('|') + '|');
  for (const r of rijen) console.log('| ' + r.join(' | ') + ' |');
  console.log('');
};

// --- data ------------------------------------------------------------------------------------

if (!existsSync(MAP_HOLDOUT)) { console.error('Geen holdout. Draai eerst node scripts/haal-holdout.mjs vanuit de repo-root.'); process.exit(1); }
const ANDERE_91 = STANDAARD_UNIVERSUM.filter(s => !KLIMAAT_UNIVERSUM.includes(s));

function sets(tot?: string) {
  const s57 = laadSet(MAP_57, KLIMAAT_UNIVERSUM, tot);
  const s148 = [...s57, ...laadSet(MAP_57, ANDERE_91, tot)];
  const btc = s57.find(c => c.sym === 'BTC')!;
  // De periode: vanaf de eerste dag dat de poort te bepalen is, t/m de laatste BTC-dag (als meting O).
  const datums = btc.datum.filter(poortBekend);
  return { s57, s148, btc, datums };
}

// --- 1. controle: knip op 11 nov 2026 en reproduceer meting N4 en Q1 ---------------------------

{
  const { s57, s148, datums } = sets(KNIP_CONTROLE);
  const eind = datums[datums.length - 1];
  console.log(`# Meting R, controle: data geknipt op ${KNIP_CONTROLE}. Periode ${datums[0]} t/m ${eind}.\n`);
  const r1 = regels(KOSTEN_ETORO);
  const vind = (rs: Regel[], k: string) => rs.find(x => x.kort === k)!.s;
  const los = (s: Strategie) => losseTrades(s57, s, eind).filter(t => t.datum >= '2023-01-01');
  const nu = los(vind(r1, 'nu10')), orig = los(vind(r1, 'orig10'));
  console.log(`- N4, Nu als losse trades, 57 coins, 1%, 2023+: n=${nu.length}, netto ${rr(gem(nu.map(t => t.r)), 3)} R (verwacht n=1780, +0,133)`);
  console.log(`- N4, Markt eigen niveaus met poort, 57 coins, 1%, 2023+: n=${orig.length}, netto ${rr(gem(orig.map(t => t.r)), 3)} R (verwacht n=1269, -0,140)`);
  const q = (set: Coin[], kosten: number) => uitslag(portefeuille(set, vind(regels(kosten), 'mandje'), datums));
  const jaren = ['2020', '2021', '2022', '2023', '2024', '2025', '2026'];
  const qr = (naam: string, u: ReturnType<typeof uitslag>, verwacht: string) =>
    console.log(`- Q1, ${naam}: CAGR ${p(u.cagr)}, terugval ${p(u.dd)}, jaren ${jaren.map(j => p(u.perJaar[j])).join(' ')} (verwacht ${verwacht})`);
  console.log(`- Q1 gebruikte 142 coins met historie; nu in de 148-set: ${s148.length} reeksen.`);
  qr('C, 148 coins, 1,5%', q(s148, 0.015), '+79%, -70%, +206% +1880% -43% +17% +36% -2% +8%');
  qr('C, 148 coins, 1%', q(s148, KOSTEN_ETORO), '+89%, -64%, +221% +1950% -39% +26% +47% +3% +14%');
  qr('C, 57 coins, 1,5%', q(s57, 0.015), '+92%, -65%, +206% +2074% -44% +26% +97% +15% -9%');
  // Meting O3 (holdout, 1%). De holdout is opnieuw opgehaald; coins die sindsdien van Binance
  // verdwenen of erbij kwamen kunnen een klein verschil geven.
  const ho = laadSet(MAP_HOLDOUT, undefined, KNIP_CONTROLE);
  for (const [k, verwacht] of [['nu10', '-5%, -96%, 660 trades'], ['mandje', '+51%, -68%, 259 trades']] as [string, string][]) {
    const cv = portefeuille(ho, vind(r1, k), datums), u = uitslag(cv);
    console.log(`- O3, holdout (${ho.length} reeksen), ${k === 'nu10' ? 'Nu' : 'C'}, 1%: CAGR ${p(u.cagr)}, terugval ${p(u.dd)}, ${cv.trades.filter(t => t.af).length} trades (verwacht ${verwacht})`);
  }
  console.log('');
}

// --- 2. de vergelijking op alle data -----------------------------------------------------------

const { s57, s148, btc, datums } = sets();
const eind = datums[datums.length - 1];
const holdout = laadSet(MAP_HOLDOUT);
const jaren = [...new Set(datums.map(d => d.slice(0, 4)))];
const SETS: [string, Coin[]][] = [['57 coins', s57], ['148 coins', s148], ['holdout', holdout]];

console.log(`# Meting R: Origineel, Nu en Mandje als portefeuille\n`);
console.log(`Periode ${datums[0]} t/m ${eind} (laatste afgesloten dag in de data). Instap op de open na het signaal.`);
console.log(`Sets: 57 coins (${s57.length} reeksen), 148 coins (${s148.length} reeksen met historie), holdout (${holdout.length} reeksen).`);
console.log('Poort altijd uit BTC en de breedte van de 57. Jaar 2019 is alleen de staart vanaf de start.\n');
// Een trade die loopt als de data van zijn coin ophoudt, telt als afgerond (delisting) zodra die coin
// eerder ophoudt dan BTC. Is een map eerder opgehaald dan BTC, dan wordt elke lopende trade daar ten
// onrechte "afgerond". Daarom: hoeveel reeksen houden op in de laatste 7 dagen vóór het einde?
for (const [naam, set] of [['57/148', s148], ['holdout', holdout]] as [string, Coin[]][]) {
  const grens = new Date(Date.parse(eind) - 7 * DAG_MS).toISOString().slice(0, 10);
  const kort = set.filter(c => c.laatsteDatum < eind && c.laatsteDatum >= grens).map(c => `${c.sym} ${c.laatsteDatum}`);
  console.log(`Controle einddatum, ${naam}: ${set.filter(c => c.laatsteDatum >= eind).length} reeksen lopen t/m ${eind}, ${kort.length} houden op in de week ervoor${kort.length ? ` (${kort.join(', ')})` : ''}.`);
}
console.log('');

interface Run { set: string; kosten: number; regel: Regel | null; naam: string; plekken: number; cv: Curve; losse: Trade[] | null }
const runs: Run[] = [];
for (const kosten of [KOSTEN, KOSTEN_ETORO]) {
  // De ijklijnen hangen niet van de set af.
  runs.push({ set: 'ijk', kosten, regel: null, naam: 'BTC houden', plekken: 1, cv: eenMunt(btc, () => true, datums, kosten), losse: null });
  runs.push({ set: 'ijk', kosten, regel: null, naam: 'BTC boven EMA200', plekken: 1, cv: eenMunt(btc, btcBoven200, datums, kosten), losse: null });
  for (const [setNaam, set] of SETS) {
    console.error(`Portefeuilles: ${setNaam}, ${kosten * 100}% per kant...`);
    for (const r of regels(kosten)) {
      const cv = portefeuille(set, r.s, datums);
      runs.push({ set: setNaam, kosten, regel: r, naam: r.s.naam, plekken: r.s.plekken!, cv, losse: cv.trades.filter(t => t.af) });
    }
  }
}
const vanSet = (set: string, kosten: number) => runs.filter(x => x.kosten === kosten && (x.set === set || x.set === 'ijk'));
const altijd = () => true;

// R1: hoofdtabel per set en per kostenniveau.
for (const kosten of [KOSTEN, KOSTEN_ETORO]) {
  for (const [setNaam] of SETS) {
    console.log(`## R1: ${setNaam}, ${komma(String(kosten * 100))}% per kant\n`);
    // Netto % per trade: wat er na kosten aan beide kanten van de inleg overbleef. Anders dan R is
    // dat tussen de regels vergelijkbaar; R rekent op het eigen risico van elke regel.
    const netto = (t: Trade) => (t.uitPrijs * (1 - kosten)) / (t.instap * (1 + kosten)) - 1;
    tabel(['regel', 'CAGR', 'max terugval', ...jaren.map(j => j.slice(2)), 'trades/jaar', 'dagen in markt', 'bezetting', 'n', 'netto % gem', 'netto % mediaan', 'netto R', 'mediane R'],
      vanSet(setNaam, kosten).map(x => {
        const u = uitslag(x.cv), h = hoofd(x.cv, x.plekken, altijd, x.losse);
        const pc = (x.losse ?? []).map(netto);
        return [x.naam, p(u.cagr), p(u.dd), ...jaren.map(j => p(u.perJaar[j])), x.losse ? h.trPerJaar.toFixed(0) : '.',
          pp(h.inMarkt), pp(h.bezetting), x.losse ? String(h.n) : '.', p(gem(pc), 1), p(mediaanVan(pc), 1), rr(h.r), rr(h.medR)];
      }));
  }
}

// R2: bull en bear, 1,5%.
{
  const st = stappen(runs[0].cv);
  const bull = st.filter(s => s.bull).length;
  console.log(`## R2: bull- en bear-dagen, 1,5% per kant\n`);
  console.log(`Bull-dag: het BTC-slot van de dag ervoor lag boven de EMA200 van BTC. ${bull} van ${st.length} dagen bull (${pp(bull / st.length)}), ${st.length - bull} bear (${pp(1 - bull / st.length)}).\n`);
  const naarBear = st.filter((s, k) => k > 0 && !s.bull && st[k - 1].bull).length;
  console.log(`Let op: de stap van de eerste bear-dag na een omslag bevat de open van die dag. Wat op die open verkocht wordt (kosten en de sprong sinds het slot) telt dus als bear. Dat gebeurde ${naarBear} keer. Voor BTC boven EMA200 is zijn hele bear-uitkomst daardoor uitstapkosten; de andere regels handelen niet op de fase, daar is het effect klein.\n`);
  for (const [setNaam] of SETS) {
    console.log(`### ${setNaam}\n`);
    tabel(['regel', 'bull samengesteld', 'bull per jaar', 'bear samengesteld', 'bear per jaar', 'diepste terugval in een bear-periode', 'die bear-periode (begin t/m eind)'],
      vanSet(setNaam, KOSTEN).map(x => {
        const s = stappen(x.cv);
        const gb = groei(s.filter(y => y.bull)), gr = groei(s.filter(y => !y.bull)), db = diepsteBear(s);
        return [x.naam, p(gb.totaal), p(gb.perJaar), p(gr.totaal), p(gr.perJaar), p(db.dd), db.van ? `${db.van} t/m ${db.tot}` : '.'];
      }));
  }
}

// R3: de vier benoemde blokken, 1,5%.
const BLOKKEN: [string, string, string][] = [['2020-21', '2020-01-01', '2021-12-31'], ['2022', '2022-01-01', '2022-12-31'], ['2023-24', '2023-01-01', '2024-12-31'], ['2025-eind', '2025-01-01', '9999-12-31']];
console.log(`## R3: vier blokken, 1,5% per kant (totaal / per jaar / terugval binnen het blok)\n`);
for (const [setNaam] of SETS) {
  console.log(`### ${setNaam}\n`);
  tabel(['regel', ...BLOKKEN.map(b => b[0])], vanSet(setNaam, KOSTEN).map(x => {
    const s = stappen(x.cv);
    return [x.naam, ...BLOKKEN.map(([, van, tot]) => {
      const deel = s.filter(y => y.d >= van && y.d <= tot);
      const g = groei(deel);
      return `${p(g.totaal)} / ${p(g.perJaar)} / ${p(terugval(deel))}`;
    })];
  }));
}

// R4: rollende vensters van 12 maanden, 1,5%. De drie app-varianten: Origineel met poort en Nu met
// 10 plekken, Mandje met 5. Het rendement komt uit de doorlopende curve (geen verse start per venster).
{
  const maanden = [...new Set(datums.map(d => d.slice(0, 7)))];
  const vensters: { start: string; a: number; b: number }[] = [];
  // De eerste maand is niet volledig; de eindmaand moet volledig zijn, dus er moet een maand na komen.
  for (let i = 1; i + 12 < maanden.length; i++) {
    const a = datums.findIndex(d => d.startsWith(maanden[i]));
    const eindMaand = maanden[i + 11];
    let b = a; while (b + 1 < datums.length && datums[b + 1] <= `${eindMaand}-31`) b++;
    vensters.push({ start: maanden[i], a: a - 1, b });
  }
  const rend = (cv: Curve, w: { a: number; b: number }) => cv.vermogen[w.b] / cv.vermogen[w.a] - 1;
  console.log(`## R4: rollende vensters van 12 maanden, 1,5% per kant\n`);
  console.log(`${vensters.length} vensters, startmaand ${vensters[0].start} t/m ${vensters[vensters.length - 1].start}. De vensters overlappen elf maanden met hun buren: het aandeel is een beschrijving, geen kans.\n`);
  const bh = runs.find(x => x.kosten === KOSTEN && x.naam === 'BTC houden')!;
  for (const [setNaam] of SETS) {
    const drie = ['orig10', 'nu10', 'mandje'].map(k => runs.find(x => x.kosten === KOSTEN && x.set === setNaam && x.regel?.kort === k)!);
    console.log(`### ${setNaam}\n`);
    tabel(['regel', 'wint van de andere twee', 'wint van BTC houden', 'mediaan 12 mnd', 'slechtste 12 mnd', 'beste 12 mnd'], drie.map(x => {
      const eigen = vensters.map(w => rend(x.cv, w));
      const andere = drie.filter(y => y !== x);
      const wint = vensters.filter((w, k) => andere.every(y => eigen[k] > rend(y.cv, w))).length;
      const btcWint = vensters.filter((w, k) => eigen[k] > rend(bh.cv, w)).length;
      return [x.naam, pp(wint / vensters.length), pp(btcWint / vensters.length), p(mediaanVan(eigen)), p(Math.min(...eigen)), p(Math.max(...eigen))];
    }));
  }
  const bhR = vensters.map(w => rend(bh.cv, w));
  console.log(`BTC houden: mediaan 12 mnd ${p(mediaanVan(bhR))}, slechtste ${p(Math.min(...bhR))}, beste ${p(Math.max(...bhR))}.\n`);
}

// R5: zonder 2021, 1,5%. Dagrendementen van 2021 eruit, de rest aan elkaar; trades op signaaldag.
console.log(`## R5: zonder 2021, 1,5% per kant\n`);
const zonder2021 = (d: string) => !d.startsWith('2021');
for (const [setNaam] of SETS) {
  console.log(`### ${setNaam}\n`);
  tabel(['regel', 'CAGR', 'max terugval', 'trades/jaar', 'dagen in markt', 'n', 'netto R', 'mediane R', 'CAGR met 2021'],
    vanSet(setNaam, KOSTEN).map(x => {
      const h = hoofd(x.cv, x.plekken, zonder2021, x.losse), m = hoofd(x.cv, x.plekken, altijd, x.losse);
      return [x.naam, p(h.cagr), p(h.dd), x.losse ? h.trPerJaar.toFixed(0) : '.', pp(h.inMarkt), x.losse ? String(h.n) : '.', rr(h.r), rr(h.medR), p(m.cagr)];
    }));
}

// R6: gevoeligheid voor trades die op een knip of delisting eindigen, 1,5%. stukken() knipt een
// reeks bij een gat van meer dan 3 dagen of een open buiten 0,2 tot 5x het slot ervoor, en handel()
// verkoopt dan op het laatste slot van het stuk. Bij een redenominatie klopt dat; bij een
// handelsstop, crash-open of delisting is het te gunstig. Hier: hoeveel genomen trades eindigden
// zo (terwijl de andere coins doorliepen), naar reden, en de hoofdcijfers nog een keer met die
// trades op -90% van de instap. Alleen een gevoeligheid; de hoofduitkomst blijft R1.
{
  const ruw = new Map<string, number[]>();
  const tijden = (map: string, sym: string) => {
    const sleutel = `${map}|${sym}`;
    if (!ruw.has(sleutel)) ruw.set(sleutel, (JSON.parse(readFileSync(join(map, `${sym}.json`), 'utf8')) as Candle[]).map(c => c.tijd as number));
    return ruw.get(sleutel)!;
  };
  // Waarom het stuk ophoudt: geen volgende candle (einde reeks), een gat, of een sprong in de open.
  const reden = (coin: Coin, map: string): 'gat' | 'sprong' | 'einde' | 'onbekend' => {
    const t = tijden(map, coin.sym.split('#')[0]);
    const k = t.indexOf(coin.c[coin.c.length - 1].tijd as number);
    if (k < 0) return 'onbekend';
    if (k === t.length - 1) return 'einde';
    return t[k + 1] - t[k] > 3 * DAG_MS ? 'gat' : 'sprong';
  };
  const mapVan: Record<string, string> = { '57 coins': MAP_57, '148 coins': MAP_57, holdout: MAP_HOLDOUT };
  console.log(`## R6: trades die eindigen op een knip of delisting, 1,5% per kant\n`);
  console.log('Telling: genomen trades die op het laatste slot van een stuk verkochten terwijl de data van de andere coins doorliep. Gevoeligheid: diezelfde trades op -90% van de instap.\n');
  for (const [setNaam, set] of SETS) {
    const perSym = new Map(set.map(c => [c.sym, c]));
    console.log(`### ${setNaam}\n`);
    const rijen: string[][] = [];
    const volgorde: Record<string, [string, number][]> = { gewoon: [], knip: [] };
    for (const x of vanSet(setNaam, KOSTEN).filter(y => y.regel)) {
      const tel = { gat: 0, sprong: 0, einde: 0, onbekend: 0 };
      for (const t of x.cv.trades) if (t.opKnip) tel[reden(perSym.get(t.sym)!, mapVan[setNaam])]++;
      const cvK = portefeuille(set, { ...x.regel!.s, knipVerlies: 0.9 }, datums);
      const u = uitslag(x.cv), uK = uitslag(cvK);
      const losK = cvK.trades.filter(t => t.af);
      if (['orig10', 'nu10', 'mandje'].includes(x.regel!.kort)) { volgorde.gewoon.push([x.regel!.kort, u.cagr]); volgorde.knip.push([x.regel!.kort, uK.cagr]); }
      rijen.push([x.naam, String(tel.gat + tel.sprong + tel.einde + tel.onbekend), String(tel.gat), String(tel.sprong), String(tel.einde), String(tel.onbekend),
        p(u.cagr), p(uK.cagr), p(u.dd), p(uK.dd), rr(gem(x.losse!.map(t => t.r))), rr(gem(losK.map(t => t.r)))]);
    }
    tabel(['regel', 'op knip', 'gat', 'sprong', 'einde reeks', 'onbekend', 'CAGR', 'CAGR bij -90%', 'max terugval', 'terugval bij -90%', 'netto R', 'netto R bij -90%'], rijen);
    const rang = (l: [string, number][]) => [...l].sort((a, b) => b[1] - a[1]).map(a => a[0]).join(' > ');
    console.log(`Volgorde op CAGR (Origineel en Nu met 10 plekken): gewoon ${rang(volgorde.gewoon)}, bij -90% ${rang(volgorde.knip)}${rang(volgorde.gewoon) === rang(volgorde.knip) ? ' (gelijk)' : ' (VERANDERD)'}.\n`);
  }
}

// Controle: de dagstappen moeten dezelfde CAGR en terugval geven als uitslag() uit meting O.
{
  let fout = 0;
  for (const x of runs) {
    const u = uitslag(x.cv), h = hoofd(x.cv, x.plekken, altijd, x.losse);
    if (Math.abs(u.cagr - h.cagr) > 1e-9 || Math.abs(u.dd - h.dd) > 1e-9) fout++;
  }
  console.log(`Controle: dagstappen tegen uitslag() van meting O, ${fout} van ${runs.length} curves wijken af (verwacht 0).`);
  // Controle fase-indeling: BTC boven EMA200 is per constructie alleen op bull-dagen belegd.
  const e200 = runs.find(x => x.kosten === KOSTEN && x.naam === 'BTC boven EMA200')!;
  const bearBelegd = stappen(e200.cv).filter(s => !s.bull && s.belegd > 0).length;
  console.log(`Controle: BTC boven EMA200 is op ${bearBelegd} bear-dagen belegd (verwacht 0).`);
}
