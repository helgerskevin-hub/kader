// De kluis: dagcandles die nog nooit in een Kader-meting zaten, voor een eindtoets die eerlijk is.
//
// !!! WAARSCHUWING: REKEN HIER NOOIT EEN UITKOMST OP UIT !!!
// Dit is de enige schone data die er is. Geen rendement van een strategie, regel, poort, score of
// indicator-selectie, geen "even kijken of het werkt", geen koop-en-houd-vergelijking tussen coins.
// Eén blik op een uitkomst maakt de kluis waardeloos als eindtoets. Dit script telt alleen: aantallen,
// gaten, sprongen, dubbelingen, omzetfilters en hashes. Elke andere berekening hoort hier niet.
// (De omrekening van BTC-genoteerde paren naar USD is een prijsomrekening, geen uitkomst.)
//
// Twee delen (zie docs/kluis-data.md voor de uitleg, bronnen en beperkingen):
//   1. TIJDKLUIS: dagcandles van vóór 15 nov 2019, zo ver terug als de bronnen gaan. Per coin alleen het
//      deel dat schoon is: vóór de eerste Binance-USDT-candle van die coin (want Binance-historie vanaf
//      listing is in meting C t/m L bekeken). Bronnen: Poloniex, Bitfinex, Bitstamp, Coinbase Exchange.
//   2. COINKLUIS: coins die nooit een Binance-USDT-paar hadden, van OKX, KuCoin en Gate, van 2019 tot de
//      einddatum. Filters zoals docs/algoritme-plan.md paragraaf 2: geen stablecoins, fiat, goud, wrapped
//      of leveraged tokens, geen oude of nieuwe ticker van een bekende coin, minstens 400 dagcandles,
//      mediane dagomzet minstens 1 miljoen USD(T).
//
// Alleen gratis publieke API's, zonder sleutel of account. Neutrale User-Agent. Pauzes per host.
// Er wordt niets stilzwijgend gerepareerd: gaten, sprongen en dubbele tijden worden geteld en benoemd.
//
// Gebruik (vanuit de repo-root):
//   node scripts/haal-kluis.mjs                       alles ophalen, einddatum standaard 2026-11-29
//   node scripts/haal-kluis.mjs --einddatum=2026-11-29
//   node scripts/haal-kluis.mjs --uit=andere/map      schrijft ergens anders heen
//   node scripts/haal-kluis.mjs --overschrijf         zet een bestaande map eerst opzij (map.oud-<tijdstip>), nooit wissen
//   node scripts/haal-kluis.mjs --controleer          controleert alleen de hashes tegen _manifest.json

import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, statSync, renameSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';

const HIER = dirname(fileURLToPath(import.meta.url));
const TOEGESTAAN = { uit: true, einddatum: true, overschrijf: false, controleer: false, tel: false };   // naam -> heeft een waarde nodig
const args = {};
for (const a of process.argv.slice(2)) {
  const m = a.match(/^--([^=]+)(?:=(.*))?$/);
  if (!m || !(m[1] in TOEGESTAAN)) throw new Error(`Onbekend argument: ${a}. Toegestaan: ${Object.keys(TOEGESTAAN).map(k => '--' + k + (TOEGESTAAN[k] ? '=...' : '')).join(' ')}`);
  if (TOEGESTAAN[m[1]] && !m[2]) throw new Error(`--${m[1]} heeft een waarde nodig, schrijf --${m[1]}=waarde`);
  args[m[1]] = m[2] ?? true;
}
const UIT = args.uit ? args.uit : join(HIER, '..', 'data', 'kluis');
const EINDDATUM = args.einddatum ?? '2026-11-29';
const eindDatumGeldig = /^\d{4}-\d{2}-\d{2}$/.test(EINDDATUM) && new Date(`${EINDDATUM}T00:00:00Z`).toISOString().slice(0, 10) === EINDDATUM;
if (!eindDatumGeldig) throw new Error(`Ongeldige einddatum: ${EINDDATUM}`);
const vandaag = new Date();
if (Date.parse(`${EINDDATUM}T00:00:00Z`) >= Date.UTC(vandaag.getUTCFullYear(), vandaag.getUTCMonth(), vandaag.getUTCDate())) throw new Error('De einddatum moet een afgesloten dag zijn (vóór vandaag, UTC).');
const MANIFEST = join(UIT, '_manifest.json');

const DAG_MS = 24 * 60 * 60 * 1000;
const DAG_S = 86400;
const EIND_MS = Date.parse(`${EINDDATUM}T00:00:00Z`);          // begin van de laatste candle die nog meetelt
const TIJD_CAP_MS = Date.UTC(2019, 10, 14);                     // 14 nov 2019 is de laatste dag van de tijdkluis
const COIN_START_MS = Date.UTC(2019, 0, 1);                     // de coinkluis loopt vanaf 1 jan 2019
const BINANCE_SCAN_START = Date.UTC(2017, 0, 1);
const MIN_CANDLES = 400;
const MIN_MEDIANE_OMZET = 1_000_000;
const MIN_TIJD_CANDLES = 60;                                    // schoon stuk korter dan dit wordt niet bewaard

const UA = { 'User-Agent': 'kader-kluis/1.0' };
const dag = ms => new Date(ms).toISOString().slice(0, 10);
const jaar = ms => new Date(ms).getUTCFullYear();
const slaap = ms => new Promise(r => setTimeout(r, ms));
const sha = buf => createHash('sha256').update(buf).digest('hex');
const mediaan = lijst => { if (!lijst.length) return 0; const s = [...lijst].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };

// ---------- controleren (alleen hashes) ----------

function alleBestanden(map) {
  const uit = [];
  for (const naam of readdirSync(map)) {
    const pad = join(map, naam);
    if (statSync(pad).isDirectory()) uit.push(...alleBestanden(pad)); else uit.push(pad);
  }
  return uit;
}

if (args.controleer) {
  if (!existsSync(MANIFEST)) { console.error(`Geen manifest in ${UIT}`); process.exit(2); }
  const man = JSON.parse(readFileSync(MANIFEST, 'utf8'));
  let fout = 0;
  for (const [pad, info] of Object.entries(man.bestanden)) {
    const vol = join(UIT, pad);
    if (!existsSync(vol)) { console.log(`ONTBREEKT  ${pad}`); fout++; continue; }
    if (sha(readFileSync(vol)) !== info.sha256) { console.log(`VERANDERD  ${pad}`); fout++; }
  }
  console.log(`sha256 van het manifest zelf: ${sha(readFileSync(MANIFEST))} (leg dit buiten data/ vast, zie docs/kluis-data.md)`);
  const bekend = new Set(Object.keys(man.bestanden));
  for (const vol of alleBestanden(UIT)) {
    const rel = relative(UIT, vol).replaceAll('\\', '/');
    if (rel !== '_manifest.json' && !bekend.has(rel)) { console.log(`EXTRA      ${rel}`); fout++; }
  }
  console.log(fout === 0 ? `Kluis ongewijzigd: ${bekend.size} bestanden kloppen met het manifest (einddatum ${man.einddatum}).` : `\n${fout} afwijkingen. De kluis is niet meer wat het manifest zegt.`);
  process.exit(fout === 0 ? 0 : 1);
}

// --tel: alleen tellen per deel, op de primaire reeks van elke coin: lengte in dagen, dagen met data, dagen met
// minstens 10 en 20 coins (ook per jaar), en dagen waarop BTC zelf data heeft. Geen enkele prijs wordt gebruikt.
if (args.tel) {
  if (!existsSync(MANIFEST)) { console.error(`Geen manifest in ${UIT}`); process.exit(2); }
  const man = JSON.parse(readFileSync(MANIFEST, 'utf8'));
  const uit = {};
  for (const deelNaam of ['tijd', 'coin']) {
    const teller = new Map();
    let btcDagen = 0;
    for (const c of man[deelNaam].coins) {
      const tijden = JSON.parse(readFileSync(join(UIT, c.primair.bestand), 'utf8')).map(x => x.tijd);
      for (const t of tijden) teller.set(t, (teller.get(t) ?? 0) + 1);
      if (c.coin === 'BTC') btcDagen = tijden.length;
    }
    const dagenLijst = [...teller.entries()].sort((a, b) => a[0] - b[0]);
    const perJaar20 = {};
    for (const [t, n] of dagenLijst) if (n >= 20) perJaar20[jaar(t)] = (perJaar20[jaar(t)] ?? 0) + 1;
    uit[deelNaam] = {
      eersteDag: dag(dagenLijst[0][0]), laatsteDag: dag(dagenLijst.at(-1)[0]),
      totaleLengteInDagen: Math.round((dagenLijst.at(-1)[0] - dagenLijst[0][0]) / DAG_MS) + 1,
      dagenMetMinstensEenCoin: dagenLijst.length,
      dagenMetMinstens10Coins: dagenLijst.filter(([, n]) => n >= 10).length,
      dagenMetMinstens20Coins: dagenLijst.filter(([, n]) => n >= 20).length,
      dagenMetMinstens20CoinsPerJaar: perJaar20,
      dagenWaarBtcDataHeeftInDitDeel: btcDagen,
    };
  }
  console.log(JSON.stringify(uit, null, 1));
  process.exit(0);
}

if (existsSync(UIT) && readdirSync(UIT).length > 0) {
  if (!args.overschrijf) {
    console.error(`${UIT} bevat al bestanden. Gebruik --controleer om een kluis te toetsen, of --overschrijf om de map eerst opzij te zetten.`);
    process.exit(2);
  }
  const opzij = `${UIT}.oud-${new Date().toISOString().replace(/[:.]/g, '-')}`;
  renameSync(UIT, opzij);
  console.log(`Bestaande map opzij gezet als ${opzij}`);
}

// ---------- netwerk ----------

const volgende = {};      // host -> vroegste tijdstip van de volgende aanroep
const mislukt = [];       // alles wat niet lukte (status + volledige url), zodat het in het manifest staat
async function haalJson(url, host, pauze, pogingen = 5, ruw = false) {
  for (let i = 0; i < pogingen; i++) {
    const nu = Date.now();
    const vrij = volgende[host] ?? 0;
    volgende[host] = Math.max(nu, vrij) + pauze;
    if (vrij > nu) await slaap(vrij - nu);
    try {
      const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(30000) });
      if (res.status === 429 || res.status >= 500) { await slaap(3000 * (i + 1)); continue; }
      if (!res.ok) {
        if (ruw) return { status: res.status, body: await res.json().catch(() => null) };
        mislukt.push(`HTTP ${res.status} ${url}`);
        return null;
      }
      const body = await res.json();
      return ruw ? { status: res.status, body } : body;
    } catch {
      await slaap(1500 * (i + 1));
    }
  }
  if (!ruw) mislukt.push(`geen antwoord na ${pogingen} pogingen ${url}`);
  return ruw ? { status: 0, body: null } : null;
}
// Antwoorden die met HTTP 200 komen maar een foutcode in de body hebben (OKX, KuCoin).
const metCode = (res, goed) => {
  if (res && String(res.code) !== goed) { mislukt.push(`foutcode ${res.code} ${res.msg ?? ''}`); return null; }
  return res;
};
const HOST = {
  binance: { basis: 'https://data-api.binance.vision', pauze: 150 },
  poloniex: { basis: 'https://api.poloniex.com', pauze: 250 },
  bitfinex: { basis: 'https://api-pub.bitfinex.com', pauze: 2300 },   // 30 verzoeken per minuut volgens de docs
  bitstamp: { basis: 'https://www.bitstamp.net', pauze: 200 },
  coinbase: { basis: 'https://api.exchange.coinbase.com', pauze: 250 },
  okx: { basis: 'https://www.okx.com', pauze: 150 },                   // 20 verzoeken per 2 seconden
  kucoin: { basis: 'https://api.kucoin.com', pauze: 200 },
  gate: { basis: 'https://api.gateio.ws', pauze: 150 },
};
const api = (bron, pad) => haalJson(HOST[bron].basis + pad, bron, HOST[bron].pauze);
const num = x => Number(x);

// ---------- filters (docs/algoritme-plan.md paragraaf 2) ----------

const STABIEL_OF_FIAT = new Set([
  'USDC', 'BUSD', 'TUSD', 'PAX', 'USDP', 'USDS', 'USDSB', 'DAI', 'FDUSD', 'UST', 'USTC', 'USDE', 'USD1',
  'PYUSD', 'XUSD', 'AEUR', 'EUR', 'EURI', 'GBP', 'AUD', 'TRY', 'BRL', 'RUB', 'BIDR', 'IDRT', 'NGN',
  'UAH', 'ZAR', 'BKRW', 'BVND', 'SUSD', 'USDSOLD', 'RLUSD', 'BFUSD', 'USDT', 'USD', 'CAD', 'JPY', 'CHF',
  'EURT', 'EUT', 'CNHT', 'JPYT', 'MXNT', 'USDD', 'GUSD', 'HUSD', 'LUSD', 'FRAX', 'CRVUSD', 'GHO', 'USDX',
  'USDJ', 'USDK', 'EURS', 'EURC', 'EURR', 'USDG', 'USDQ', 'USDX', 'USDM', 'USDL', 'USDR', 'UXD', 'MIM',
  'PAXG', 'XAUT', 'XAUT0', 'KAU', 'KAG', 'DGX', 'XAU', 'XAG', 'GOLD', 'CUSD', 'ALUSD', 'OUSD', 'DOLA',
  'USDN', 'USDV', 'USDY', 'USYC', 'BUIDL', 'USDB', 'USDA', 'USDC.E', 'WUSDC',
]);
// Wrapped, gestakete en overgebrugde afgeleiden. Expliciet, want een ticker-regel vangt te veel of te weinig.
const WRAPPED = new Set([
  'WBTC', 'WETH', 'WBETH', 'BETH', 'STETH', 'WSTETH', 'CBETH', 'RETH', 'WEETH', 'EZETH', 'RSETH', 'METH',
  'CBBTC', 'TBTC', 'LBTC', 'SOLVBTC', 'HBTC', 'RENBTC', 'BTCB', 'BTCST', 'JITOSOL', 'MSOL', 'BNSOL', 'BSOL',
  'WBNB', 'WAVAX', 'WSOL', 'WMATIC', 'WTRX', 'WXRP', 'WFTM', 'WMNT', 'WAXL', 'WNXM', 'STSOL', 'STMATIC',
  'ANKRETH', 'SWETH', 'OSETH', 'LSETH', 'SFRXETH', 'FRXETH', 'WRBTC', 'XBTC', 'IBTC', 'PBTC', 'OBTC', 'SBTC',
  'WETH.E', 'WBTC.E', 'BTC.B', 'AVAX.B', 'STX.B',
]);
const HEFBOOM = /^(.+?)(UP|DOWN|BULL|BEAR|\d+[LS])$/;
// Oude en nieuwe tickers van coins die al bekend zijn (de 148 of Binance). Uitgebreider dan holdout.
const ZELFDE_COIN = new Set([
  'POL', 'S', 'SKY', 'RENDER', 'BCC', 'BCHABC', 'BCHA', 'VEN', 'LEND', 'BTCB', 'BNSOL', 'RNDR', 'XBT', 'MIOTA',
  'ASI', 'AGIX', 'OCEAN', 'LUNC', 'LUNA2', 'LUNA', 'BTTC', 'BTT', 'CGLD', 'MATICX', 'FTMX', 'STR', 'DSH',
  'IOT', 'QTM', 'NANO', 'XNO', 'REPV2', 'REPV1', 'EOSC', 'ETHW', 'ETHF', 'NEO3', 'HNT2', 'MOB2', 'GRT2',
]);

// Oude namen die in de tijdkluis naar de huidige ticker worden vertaald, zodat de Binance-controle de juiste coin vindt.
const TIJD_ALIAS = { STR: 'XLM', BCC: 'BCH', BCHABC: 'BCH', BCHN: 'BCH', BAB: 'BCH', XBT: 'BTC', MIOTA: 'IOTA', IOT: 'IOTA', DSH: 'DASH', QTM: 'QTUM' };

// metZelfde: in de coinkluis vallen oude en nieuwe tickers van bekende coins af. In de tijdkluis niet: daar
// bepaalt de Binance-controle per coin wat schoon is.
function basisKomtInAanmerking(b, wissel, metZelfde = true) {
  if (!/^[A-Z0-9]+$/.test(b)) return false;
  if (STABIEL_OF_FIAT.has(b) || WRAPPED.has(b) || (metZelfde && ZELFDE_COIN.has(b))) return false;
  if (/^TEST/.test(b)) return false;
  const m = b.match(HEFBOOM);
  if (m && wissel.has(m[1])) return false;
  return true;
}

// ---------- kwaliteit (alleen tellen en benoemen) ----------

// Candles bewust niet aanpassen. Dubbele tijden: eerste blijft staan en het aantal wordt gemeld.
// De fetchers geven een array met twee extra velden: onvolledig (een venster midden in de reeks mislukte, dus
// de reeks kan te laat beginnen) en onbevestigd (candles die de bron zelf nog als lopend markeert en die we weggooien).
function normaliseer(rijen) {
  const gezien = new Set();
  const uit = [];
  let dubbel = 0, verworpen = 0;
  for (const c of rijen) {
    if (!Number.isFinite(c.tijd) || !Number.isFinite(c.open) || !Number.isFinite(c.close)) { verworpen++; continue; }
    if (gezien.has(c.tijd)) { dubbel++; continue; }
    gezien.add(c.tijd);
    uit.push(c);
  }
  uit.sort((a, b) => a.tijd - b.tijd);
  return { candles: uit, extra: { dubbeleTijden: dubbel, verworpenNietNumeriek: verworpen, onbevestigdeCandlesWeggelaten: rijen.onbevestigd ?? 0, onvolledigeHistorie: rijen.onvolledig === true } };
}
const nieuweLijst = () => Object.assign([], { onvolledig: false, onbevestigd: 0 });

// De knipregel uit docs/algoritme-plan.md paragraaf 6a: knippen bij een gat van meer dan 3 dagen of een
// open buiten 0,2 tot 5 keer het vorige slot.
function kwaliteit(candles, extra = {}) {
  const gaten = [], sprongen = [], stukken = [];
  let nulVolume = 0, ongeldig = 0, nietUtc = 0;
  let stukStart = 0;
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    if (!(c.volume > 0)) nulVolume++;
    if (!(c.open > 0 && c.high > 0 && c.low > 0 && c.close > 0) || c.high < c.low || c.high < Math.max(c.open, c.close) - 1e-12 || c.low > Math.min(c.open, c.close) + 1e-12) ongeldig++;
    if (c.tijd % DAG_MS !== 0) nietUtc++;
    if (i === 0) continue;
    const vorige = candles[i - 1];
    const verschil = c.tijd - vorige.tijd;
    let knip = false;
    if (verschil > 3 * DAG_MS) { gaten.push({ na: dag(vorige.tijd), tot: dag(c.tijd), dagen: Math.round(verschil / DAG_MS) }); knip = true; }
    const verhouding = c.open / vorige.close;
    if (!(verhouding >= 0.2 && verhouding <= 5)) { sprongen.push({ datum: dag(c.tijd), openGedeeldDoorVorigSlot: Number.isFinite(verhouding) ? Number(verhouding.toPrecision(4)) : 'oneindig of ongeldig' }); knip = true; }
    if (knip) { stukken.push({ van: dag(candles[stukStart].tijd), tot: dag(vorige.tijd), n: i - stukStart }); stukStart = i; }
  }
  if (candles.length) stukken.push({ van: dag(candles[stukStart].tijd), tot: dag(candles.at(-1).tijd), n: candles.length - stukStart });
  return {
    n: candles.length,
    van: candles.length ? dag(candles[0].tijd) : null,
    tot: candles.length ? dag(candles.at(-1).tijd) : null,
    ...extra, nulVolume, ongeldig, nietUtcMiddernacht: nietUtc,
    gaten, sprongen, stukken,
    stukkenVanMinstens400: stukken.filter(s => s.n >= 400).length,
  };
}

// Vergelijkt twee reeksen van dezelfde coin op dezelfde dag. Telt alleen hoe vaak de slotkoersen meer dan
// 10 procent uiteenlopen; dat is een controle op de bron, geen uitkomst.
function vergelijkBronnen(a, b) {
  const kaart = new Map(b.map(c => [c.tijd, c.close]));
  let overlap = 0, afwijkend = 0;
  for (const c of a) {
    const x = kaart.get(c.tijd);
    if (x === undefined) continue;
    overlap++;
    const r = c.close / x;
    if (!(r >= 0.9 && r <= 1.1)) afwijkend++;
  }
  return { overlapDagen: overlap, dagenMetMeerDan10ProcentVerschil: afwijkend };
}

// ---------- fetchers per bron (elk geeft candles { tijd, open, high, low, close, volume, quoteVolume }) ----------

const candle = (tijd, open, high, low, close, volume, quoteVolume) =>
  ({ tijd, open: num(open), high: num(high), low: num(low), close: num(close), volume: num(volume), quoteVolume: quoteVolume == null ? null : num(quoteVolume) });

// Poloniex: de docs (api-docs.poloniex.com/spot/api/public/market-data) geven max 500 per verzoek. Met alleen
// endTime komen de laatste 500 candles tot en met dat moment terug, dus we pagineren achteruit.
async function poloniexCandles(symbool, totMs) {
  const alle = nieuweLijst();
  let eind = totMs + DAG_MS - 1;
  for (let k = 0; k < 40; k++) {
    const rijen = await api('poloniex', `/markets/${symbool}/candles?interval=DAY_1&limit=500&endTime=${eind}`);
    if (!Array.isArray(rijen)) { if (k > 0) alle.onvolledig = true; break; }
    if (rijen.length === 0) break;
    // volgorde: low, high, open, close, amount (quote), quantity (base), ..., startTime op index 12
    for (const r of rijen) alle.push(candle(num(r[12]), r[2], r[1], r[0], r[3], r[5], r[4]));
    const oudste = Math.min(...rijen.map(r => num(r[12])));
    if (oudste - 1 >= eind) break;
    eind = oudste - 1;   // door tot een leeg venster, ook als dit venster minder dan 500 rijen had
  }
  return alle;
}

// Bitfinex v2 (docs.bitfinex.com/reference/rest-public-candles): [MTS, OPEN, CLOSE, HIGH, LOW, VOLUME].
// Max 10000 per verzoek en 30 verzoeken per minuut.
async function bitfinexCandles(paar, totMs) {
  const alle = nieuweLijst();
  const rijen = await api('bitfinex', `/v2/candles/trade:1D:t${paar}/hist?sort=1&start=0&end=${totMs + DAG_MS - 1}&limit=10000`);
  if (!Array.isArray(rijen)) return alle;
  for (const r of rijen) alle.push(candle(num(r[0]), r[1], r[3], r[4], r[2], r[5], null));
  if (rijen.length >= 10000) alle.onvolledig = true;   // meer dan 10000 dagen kan niet, maar dan zou de reeks te laat beginnen
  return alle;
}

// Bitstamp (www.bitstamp.net/api/): /api/v2/ohlc/{market_symbol}/, step=86400, limit tot 1000, start in seconden.
async function bitstampCandles(markt, totMs) {
  // Gemeten: met `end` komen de laatste `limit` candles tot dat moment terug (start doet dan niets), dus achteruit pagineren.
  const alle = nieuweLijst();
  let eindS = Math.floor(totMs / 1000) + DAG_S - 1;
  for (let k = 0; k < 30; k++) {
    const res = await api('bitstamp', `/api/v2/ohlc/${markt}/?step=${DAG_S}&limit=1000&end=${eindS}`);
    const rijen = res?.data?.ohlc;
    if (!Array.isArray(rijen)) { if (k > 0) alle.onvolledig = true; break; }
    if (rijen.length === 0) break;
    for (const r of rijen) alle.push(candle(num(r.timestamp) * 1000, r.open, r.high, r.low, r.close, r.volume, null));
    const oudste = Math.min(...rijen.map(r => num(r.timestamp)));
    if (rijen.length < 1000 || oudste - 1 >= eindS) break;
    eindS = oudste - 1;
  }
  return alle;
}

// Coinbase Exchange (docs.cdp.coinbase.com/exchange/reference/exchangerestapi_getproductcandles): granularity 86400,
// max 300 per verzoek, start en end samen, rijen [time, low, high, open, close, volume], nieuwste eerst.
async function coinbaseCandles(product, totMs) {
  const alle = nieuweLijst();
  let eind = totMs + DAG_MS;
  for (let k = 0; k < 40; k++) {
    const start = eind - 299 * DAG_MS;
    const rijen = await api('coinbase', `/products/${product}/candles?granularity=${DAG_S}&start=${new Date(start).toISOString()}&end=${new Date(eind).toISOString()}`);
    if (!Array.isArray(rijen)) { if (k > 0) alle.onvolledig = true; break; }
    if (rijen.length === 0) break;
    for (const r of rijen) alle.push(candle(num(r[0]) * 1000, r[3], r[2], r[1], r[4], r[5], null));
    eind = start - DAG_MS;
  }
  return Object.assign(alle.filter(c => c.tijd <= totMs), { onvolledig: alle.onvolledig, onbevestigd: 0 });
}

// OKX (okx.com/docs-v5/en, market/history-candles): bar=1Dutc geeft UTC-dagen (1D is UTC+8), limit max 300,
// after = records ouder dan die tijd, kolommen [ts,o,h,l,c,vol (base),volCcy,volCcyQuote,confirm].
async function okxCandles(instId, vanMs, totMs) {
  const alle = nieuweLijst();
  let na = totMs + DAG_MS;
  for (let k = 0; k < 60; k++) {
    const res = metCode(await api('okx', `/api/v5/market/history-candles?instId=${instId}&bar=1Dutc&limit=300&after=${na}`), '0');
    const rijen = res?.data;
    if (!Array.isArray(rijen)) { if (k > 0) alle.onvolledig = true; break; }
    if (rijen.length === 0) break;
    for (const r of rijen) { if (r[8] === '1') alle.push(candle(num(r[0]), r[1], r[2], r[3], r[4], r[5], r[7])); else alle.onbevestigd++; }
    const oudste = num(rijen.at(-1)[0]);
    if (oudste <= vanMs) break;
    na = oudste;
  }
  return Object.assign(alle.filter(c => c.tijd >= vanMs && c.tijd <= totMs), { onvolledig: alle.onvolledig, onbevestigd: alle.onbevestigd });
}

// KuCoin (kucoin.com/docs-new, market/get-klines): type=1day, max 1500, startAt en endAt in seconden,
// rijen [time, open, close, high, low, volume (base), turnover (quote)], nieuwste eerst.
async function kucoinCandles(symbool, vanMs, totMs) {
  const alle = nieuweLijst();
  let eindS = Math.floor(totMs / 1000) + DAG_S;
  const vanS = Math.floor(vanMs / 1000);
  for (let k = 0; k < 10; k++) {
    const startS = Math.max(vanS, eindS - 1499 * DAG_S);
    const res = metCode(await api('kucoin', `/api/v1/market/candles?symbol=${symbool}&type=1day&startAt=${startS}&endAt=${eindS}`), '200000');
    const rijen = res?.data;
    if (!Array.isArray(rijen)) { if (k > 0) alle.onvolledig = true; break; }
    for (const r of rijen) alle.push(candle(num(r[0]) * 1000, r[1], r[3], r[4], r[2], r[5], r[6]));
    if (startS <= vanS) break;
    eindS = startS - 1;
  }
  return Object.assign(alle.filter(c => c.tijd >= vanMs && c.tijd <= totMs), { onvolledig: alle.onvolledig, onbevestigd: 0 });
}

// Gate (gate.com/docs/developers/apiv4, GET /spot/candlesticks): interval=1d, max 1000 punten per verzoek,
// from en to in seconden (niet samen met limit), rijen [t, quote-volume, close, high, low, open, base-volume, closed].
async function gateCandles(paar, vanMs, totMs) {
  const alle = nieuweLijst();
  let totS = Math.floor(totMs / 1000) + DAG_S;
  const vanS = Math.floor(vanMs / 1000);
  for (let k = 0; k < 10; k++) {
    const startS = Math.max(vanS, totS - 999 * DAG_S);
    const rijen = await api('gate', `/api/v4/spot/candlesticks?currency_pair=${paar}&interval=1d&from=${startS}&to=${totS}`);
    if (!Array.isArray(rijen)) { if (k > 0) alle.onvolledig = true; break; }
    for (const r of rijen) { if (r[7] === 'true' || r[7] === true) alle.push(candle(num(r[0]) * 1000, r[5], r[3], r[4], r[2], r[6], r[1])); else alle.onbevestigd++; }
    if (startS <= vanS) break;
    totS = startS - 1;
  }
  return Object.assign(alle.filter(c => c.tijd >= vanMs && c.tijd <= totMs), { onvolledig: alle.onvolledig, onbevestigd: alle.onbevestigd });
}

// ---------- Binance: wat is al bekeken? ----------

console.log(`Kluis, einddatum ${EINDDATUM}. Uitvoer: ${UIT}`);
console.log('Binance-exchangeInfo ophalen...');
const info = await api('binance', '/api/v3/exchangeInfo?permissions=SPOT');
if (!info) throw new Error('exchangeInfo ophalen mislukt');
const binanceUsdt = new Set(info.symbols.filter(s => s.quoteAsset === 'USDT').map(s => s.baseAsset));

// Namen waaronder Binance dezelfde coin ooit noteerde. De klines-endpoint levert ook gedelistte paren, dus de
// controle kijkt naar alle namen en neemt de vroegste candle. Een naam die hier ontbreekt is een gat in de controle:
// controleer de tabel bij elke nieuwe run tegen de rename-historie van Binance.
const BINANCE_NAMEN = {
  BCH: ['BCC', 'BCHABC'], BSV: ['BCHSV'], VET: ['VEN'], IOTA: ['MIOTA'], FIRO: ['XZC'], XNO: ['NANO'], NANO: ['XNO'],
  AAVE: ['LEND'], POL: ['MATIC'], MATIC: ['POL'], S: ['FTM'], FTM: ['S'], RENDER: ['RNDR'], RNDR: ['RENDER'],
  SKY: ['MKR'], MKR: ['SKY'], LUNC: ['LUNA'], LUNA: ['LUNC'], BTT: ['BTTC'], BTTC: ['BTT'], XEC: ['BCHA', 'ABC'], BCHA: ['XEC'],
  ASI: ['FET', 'AGIX', 'OCEAN'], GAS: ['NEOGAS'], REP: ['REPV2'], ETC: [], XLM: [], DASH: [],
};

// Eerste Binance-USDT-candle (ms) van één symboolnaam. null alleen als Binance zelf zegt dat het symbool niet bestaat
// (HTTP 400, code -1121). Elke andere uitkomst (netwerkfout, 418, 451, lege lijst) is 'onbekend', nooit 'nooit gehad'.
async function binanceEersteVanSymbool(naam) {
  const r = await haalJson(`${HOST.binance.basis}/api/v3/klines?symbol=${naam}USDT&interval=1d&startTime=${BINANCE_SCAN_START}&limit=1`, 'binance', HOST.binance.pauze, 5, true);
  if (r.status === 200 && Array.isArray(r.body)) return r.body.length > 0 ? num(r.body[0][0]) : 'onbekend';
  if (r.status === 400 && r.body?.code === -1121) return null;
  return 'onbekend';
}

const binanceCache = new Map();
// Vroegste Binance-USDT-candle van een coin onder al zijn namen (ms), null als nooit een USDT-paar, of 'onbekend'.
async function binanceEersteCandle(coin) {
  if (binanceCache.has(coin)) return binanceCache.get(coin);
  const uitkomsten = [];
  for (const naam of [coin, ...(BINANCE_NAMEN[coin] ?? [])]) uitkomsten.push(await binanceEersteVanSymbool(naam));
  let uit;
  if (uitkomsten.includes('onbekend')) uit = 'onbekend';
  else {
    const tijden = uitkomsten.filter(x => x !== null);
    uit = tijden.length ? Math.min(...tijden) : null;
    if (uit === null && binanceUsdt.has(coin)) uit = 'onbekend';   // exchangeInfo en klines spreken elkaar tegen
  }
  binanceCache.set(coin, uit);
  return uit;
}

// Binance noteert sommige coins met een 1000-, 1000000- of 1M-voorvoegsel (1000SATS); bronnen noemen ze zonder.
const metVoorvoegsel = b => [`1000${b}`, `1000000${b}`, `1M${b}`].some(x => binanceUsdt.has(x));

// ---------- uitvoer ----------

const bestanden = {};   // relatief pad -> { sha256, bytes, n }
// Bestandsnaam uit een paarnaam: Bitfinex gebruikt dubbele punten ("AAVE:USD"), die op Windows niet mogen.
const bestandsnaam = paar => String(paar).replace(/[^A-Za-z0-9_-]/g, '_');
function schrijf(relPad, candles) {
  if (relPad in bestanden) throw new Error(`Bestandsnaam botst, dit zou stilzwijgend een reeks overschrijven: ${relPad}`);
  const buf = Buffer.from(JSON.stringify(candles));
  const vol = join(UIT, relPad);
  mkdirSync(dirname(vol), { recursive: true });
  writeFileSync(vol, buf);
  bestanden[relPad.replaceAll('\\', '/')] = { sha256: sha(buf), bytes: buf.length, n: candles.length };
}

function perJaarTabel(primaireReeksen) {
  const jaren = {};
  const dagTeller = new Map();
  for (const { coin, candles } of primaireReeksen) {
    const perJ = {};
    for (const c of candles) {
      const j = jaar(c.tijd);
      perJ[j] = (perJ[j] ?? 0) + 1;
      dagTeller.set(c.tijd, (dagTeller.get(c.tijd) ?? 0) + 1);
    }
    for (const [j, n] of Object.entries(perJ)) {
      jaren[j] ??= { coinsMetData: 0, coinsMetMinstens300Dagen: 0, coins: [] };
      jaren[j].coinsMetData++;
      if (n >= 300) jaren[j].coinsMetMinstens300Dagen++;
      jaren[j].coins.push(coin);
    }
  }
  for (const j of Object.values(jaren)) j.coins.sort();
  // Eerste dag met minstens 10 en 20 coins, en per jaar het aantal dagen met minstens 20 coins.
  const dagen = [...dagTeller.entries()].sort((a, b) => a[0] - b[0]);
  const eerste = drempel => { const d = dagen.find(([, n]) => n >= drempel); return d ? dag(d[0]) : null; };
  const dagenMet20PerJaar = {};
  for (const [t, n] of dagen) if (n >= 20) dagenMet20PerJaar[jaar(t)] = (dagenMet20PerJaar[jaar(t)] ?? 0) + 1;
  return {
    perJaar: jaren,
    eersteDagMetMinstens10Coins: eerste(10),
    eersteDagMetMinstens20Coins: eerste(20),
    dagenMetMinstens20CoinsPerJaar: dagenMet20PerJaar,
    maxCoinsOpEenDag: dagen.reduce((m, [, n]) => Math.max(m, n), 0),
  };
}

// ---------- DEEL 1: tijdkluis ----------

async function tijdkluis() {
  console.log('\n[tijd] kandidaten verzamelen');
  const reeksen = [];                   // { coin, bron, paar, noteringsmunt, afgeleid, ruw: candles }
  const log = { bronnen: {}, afgewezenBases: [] };

  // BTC/USD-referentie voor de BTC-genoteerde Poloniex-paren: Bitstamp BTC/USD.
  const btcUsdRaw = normaliseer(await bitstampCandles('btcusd', TIJD_CAP_MS)).candles;
  const btcUsd = new Map(btcUsdRaw.map(c => [c.tijd, c]));
  console.log(`[tijd] Bitstamp BTC/USD: ${btcUsdRaw.length} candles`);

  const naarUsd = (c, u) => {
    const mid = (u.open + u.close) / 2;
    const open = c.open * u.open, close = c.close * u.close;
    return {
      tijd: c.tijd, open, close,
      high: Math.max(open, close, c.high * mid), low: Math.min(open, close, c.low * mid),
      volume: c.volume, quoteVolume: c.quoteVolume == null ? null : c.quoteVolume * mid,
    };
  };

  // Poloniex
  {
    const markten = await api('poloniex', '/markets');
    let probeer = 0, metData = 0, zonderBtcUsd = 0;
    const polBases = new Set((markten ?? []).map(x => x.symbol.split('_')[0]));
    for (const m of markten ?? []) {
      const [ruweBase, quote] = m.symbol.split('_');
      if (quote !== 'USDT' && quote !== 'BTC') continue;
      const base = TIJD_ALIAS[ruweBase] ?? ruweBase;
      if (!basisKomtInAanmerking(base, polBases, false)) { log.afgewezenBases.push(`poloniex:${base}`); continue; }
      probeer++;
      let rijen = await poloniexCandles(m.symbol, TIJD_CAP_MS);
      if (rijen.length === 0) continue;
      let afgeleid = false;
      if (quote === 'BTC') {
        const omgerekend = [];
        for (const c of rijen) { const u = btcUsd.get(c.tijd); if (u) omgerekend.push(naarUsd(c, u)); else zonderBtcUsd++; }
        rijen = Object.assign(omgerekend, { onvolledig: rijen.onvolledig, onbevestigd: 0 }); afgeleid = true;
      }
      metData++;
      reeksen.push({ coin: base, bron: 'poloniex', paar: m.symbol, noteringsmunt: quote, afgeleid, ruw: rijen });
      if (metData % 5 === 0) console.log(`[tijd] poloniex ${probeer} markten geprobeerd, ${metData} met data`);
    }
    log.bronnen.poloniex = { marktenGeprobeerd: probeer, metDataVoor2019_11_15: metData, dagenZonderBtcUsdReferentie: zonderBtcUsd };
  }

  // Bitfinex
  {
    const sym = await api('bitfinex', '/v2/conf/pub:map:currency:sym');
    const kaart = new Map((sym?.[0] ?? []).map(([a, b]) => [a, String(b).toUpperCase()]));
    const lijst = (await api('bitfinex', '/v2/conf/pub:list:pair:exchange'))?.[0] ?? [];
    const usdPairs = lijst.filter(p => /(^[A-Z0-9]{3,}USD$)|(:USD$)/.test(p));
    const bases = new Set(usdPairs.map(p => p.replace(/:?USD$/, '')));
    let metData = 0;
    for (const p of usdPairs) {
      const ruweBase = p.replace(/:?USD$/, '');
      const gemapt = kaart.get(ruweBase) ?? ruweBase;
      const base = TIJD_ALIAS[gemapt] ?? gemapt;
      if (!basisKomtInAanmerking(base, bases, false)) { log.afgewezenBases.push(`bitfinex:${base}`); continue; }
      const rijen = await bitfinexCandles(p, TIJD_CAP_MS);
      if (rijen.length === 0) continue;
      metData++;
      reeksen.push({ coin: base, bron: 'bitfinex', paar: p, noteringsmunt: 'USD', afgeleid: false, ruw: rijen });
      if (metData % 10 === 0) console.log(`[tijd] bitfinex ${metData} paren met data`);
    }
    log.bronnen.bitfinex = { usdParenInLijst: usdPairs.length, metDataVoor2019_11_15: metData };
  }

  // Bitstamp
  {
    const markten = await api('bitstamp', '/api/v2/markets/');
    // Bitstamp noemt ook perpetuals (btcusd-perp) in dezelfde lijst; die zijn geen spot en vallen af.
    const usd = (markten ?? []).filter(m => m.counter_currency === 'USD' && !/perp/i.test(m.market_symbol));
    const bases = new Set(usd.map(m => m.base_currency));
    let metData = 0;
    for (const m of usd) {
      const base = String(m.base_currency).toUpperCase();
      if (!basisKomtInAanmerking(base, bases, false)) { log.afgewezenBases.push(`bitstamp:${base}`); continue; }
      const rijen = base === 'BTC' ? btcUsdRaw : await bitstampCandles(m.market_symbol, TIJD_CAP_MS);
      if (rijen.length === 0) continue;
      metData++;
      reeksen.push({ coin: base, bron: 'bitstamp', paar: m.market_symbol, noteringsmunt: 'USD', afgeleid: false, ruw: rijen });
    }
    log.bronnen.bitstamp = { usdMarkten: usd.length, metDataVoor2019_11_15: metData };
  }

  // Coinbase Exchange
  {
    const producten = await api('coinbase', '/products');
    const usd = (producten ?? []).filter(p => p.quote_currency === 'USD');
    const bases = new Set(usd.map(p => p.base_currency));
    let metData = 0;
    for (const p of usd) {
      const base = String(p.base_currency).toUpperCase();
      if (!basisKomtInAanmerking(base, bases, false)) { log.afgewezenBases.push(`coinbase:${base}`); continue; }
      const rijen = await coinbaseCandles(p.id, TIJD_CAP_MS);
      if (rijen.length === 0) continue;
      metData++;
      reeksen.push({ coin: base, bron: 'coinbase', paar: p.id, noteringsmunt: 'USD', afgeleid: false, ruw: rijen });
    }
    log.bronnen.coinbase = { usdProducten: usd.length, metDataVoor2019_11_15: metData };
  }

  console.log(`[tijd] ${reeksen.length} ruwe reeksen van ${new Set(reeksen.map(r => r.coin)).size} coins. Binance-controle...`);

  // Per coin: wat is er schoon?
  const perCoin = new Map();
  for (const r of reeksen) { if (!perCoin.has(r.coin)) perCoin.set(r.coin, []); perCoin.get(r.coin).push(r); }
  const coins = [];
  const uitgesloten = [];
  const primaireReeksen = [];

  for (const [coin, lijst] of [...perCoin.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const eerste = await binanceEersteCandle(coin);
    if (eerste === 'onbekend') { uitgesloten.push({ coin, reden: 'Binance-controle gaf geen eenduidig antwoord (netwerkfout, lege candles of tegenspraak met exchangeInfo); schoon bereik niet vast te stellen' }); continue; }
    const schoonTot = eerste === null ? TIJD_CAP_MS : Math.min(TIJD_CAP_MS, eerste - DAG_MS);
    const reeksInfo = [];
    for (const r of lijst) {
      const { candles: alle, extra } = normaliseer(r.ruw);
      const schoon = alle.filter(c => c.tijd <= schoonTot);
      const ruwKwal = { n: alle.length, van: alle.length ? dag(alle[0].tijd) : null, tot: alle.length ? dag(alle.at(-1).tijd) : null };
      if (schoon.length < MIN_TIJD_CANDLES) {
        reeksInfo.push({ bron: r.bron, paar: r.paar, bewaard: false, reden: `schoon deel korter dan ${MIN_TIJD_CANDLES} candles (${schoon.length})`, ruwBereik: ruwKwal });
        continue;
      }
      const pad = `tijd/${r.bron}/${coin}__${bestandsnaam(r.paar)}.json`;
      schrijf(pad, schoon);
      reeksInfo.push({
        bron: r.bron, paar: r.paar, noteringsmunt: r.noteringsmunt, afgeleidViaBtcUsd: r.afgeleid, bewaard: true,
        bestand: pad, sha256: bestanden[pad].sha256,
        ruwBereik: ruwKwal, kwaliteit: kwaliteit(schoon, { ...extra, afgekaptDoorBinanceGrensOfTijdkluisGrens: alle.length - schoon.length }), _candles: schoon,
      });
    }
    const bewaard = reeksInfo.filter(x => x.bewaard);
    if (bewaard.length === 0) { uitgesloten.push({ coin, reden: 'geen enkel schoon deel van minstens 60 dagen', reeksen: reeksInfo.map(({ _candles, ...x }) => x), binanceEersteCandle: eerste === null ? null : dag(eerste) }); continue; }
    // Primair: vroegste start, dan niet-afgeleid, dan de meeste candles.
    bewaard.sort((a, b) => a._candles[0].tijd - b._candles[0].tijd || (a.afgeleidViaBtcUsd - b.afgeleidViaBtcUsd) || (b._candles.length - a._candles.length));
    const primair = bewaard[0];
    const vergelijking = bewaard.slice(1).map(x => ({ bron: x.bron, paar: x.paar, metPrimair: vergelijkBronnen(primair._candles, x._candles) }));
    primaireReeksen.push({ coin, candles: primair._candles });
    coins.push({
      coin,
      binanceEersteUsdtCandle: eerste === null ? null : dag(eerste),
      schoonBereik: { van: dag(primair._candles[0].tijd), tot: dag(primair._candles.at(-1).tijd) },
      reden: eerste === null ? 'nooit een Binance-USDT-paar: tot de tijdkluis-grens schoon' : 'afgekapt op de dag voor de eerste Binance-USDT-candle (of de tijdkluis-grens als die eerder ligt)',
      primair: { bron: primair.bron, paar: primair.paar, bestand: primair.bestand },
      reeksen: reeksInfo.map(({ _candles, ...x }) => x),
      vergelijkingMetPrimair: vergelijking,
    });
  }

  const tabel = perJaarTabel(primaireReeksen);
  const som = {
    reeksenBewaard: coins.reduce((s, c) => s + c.reeksen.filter(x => x.bewaard).length, 0),
    coinsBewaard: coins.length,
    gatenTotaal: coins.reduce((s, c) => s + c.reeksen.filter(x => x.bewaard).reduce((t, x) => t + x.kwaliteit.gaten.length, 0), 0),
    sprongenTotaal: coins.reduce((s, c) => s + c.reeksen.filter(x => x.bewaard).reduce((t, x) => t + x.kwaliteit.sprongen.length, 0), 0),
  };
  return { gedaan: true, ...som, bronnenLog: log.bronnen, afgewezenBasesOpFilter: [...new Set(log.afgewezenBases)].sort(), uitgesloten, ...tabel, coins };
}

// ---------- DEEL 2: coinkluis ----------

async function coinkluis() {
  console.log('\n[coin] instrumentenlijsten ophalen');
  const kandidaten = [];            // { coin, bron, paar, listMs }
  const log = {};
  const te = (bron, base, paar, listMs) => kandidaten.push({ coin: base, bron, paar, listMs });

  const okx = await api('okx', '/api/v5/public/instruments?instType=SPOT');
  const okxLijst = (okx?.data ?? []).filter(s => s.quoteCcy === 'USDT');
  const okxBases = new Set(okxLijst.map(s => s.baseCcy));
  for (const s of okxLijst) te('okx', s.baseCcy, s.instId, num(s.listTime) || null);
  log.okx = { usdtParen: okxLijst.length };

  const kc = await api('kucoin', '/api/v2/symbols');
  const kcLijst = (kc?.data ?? []).filter(s => s.quoteCurrency === 'USDT');
  const kcBases = new Set(kcLijst.map(s => s.baseCurrency));
  for (const s of kcLijst) te('kucoin', s.baseCurrency, s.symbol, null);
  log.kucoin = { usdtParen: kcLijst.length };

  const gate = await api('gate', '/api/v4/spot/currency_pairs');
  const gateLijst = (Array.isArray(gate) ? gate : []).filter(s => s.quote === 'USDT');
  const gateBases = new Set(gateLijst.map(s => s.base));
  for (const s of gateLijst) te('gate', s.base, s.id, s.buy_start ? s.buy_start * 1000 : null);
  log.gate = { usdtParen: gateLijst.length };

  const wissels = { okx: okxBases, kucoin: kcBases, gate: gateBases };
  const afgewezen = { binance: [], binanceProbe: [], binanceOnbekend: [], filter: [], teJong: [] };
  const teHalen = [];
  const wisselHoofd = Object.fromEntries(Object.entries(wissels).map(([bron, set]) => [bron, new Set([...set].map(x => String(x).toUpperCase()))]));
  for (const k of kandidaten) {
    const b = String(k.coin).toUpperCase();
    if (binanceUsdt.has(b) || metVoorvoegsel(b)) { afgewezen.binance.push(`${k.bron}:${b}`); continue; }
    if (!basisKomtInAanmerking(b, wisselHoofd[k.bron])) { afgewezen.filter.push(`${k.bron}:${b}`); continue; }
    if (k.listMs && k.listMs > EIND_MS - 300 * DAG_MS) { afgewezen.teJong.push(`${k.bron}:${b}`); continue; }
    // exchangeInfo kent alleen wat Binance nu nog meldt. Gedelistte paren leveren klines wel, dus elke overgebleven
    // coin krijgt een eigen controle. Alleen "bestaat nooit" (HTTP 400, code -1121) mag door.
    const eerste = await binanceEersteCandle(b);
    if (eerste === 'onbekend') { afgewezen.binanceOnbekend.push(`${k.bron}:${b}`); continue; }
    if (eerste !== null) { afgewezen.binanceProbe.push(`${k.bron}:${b}`); continue; }
    teHalen.push({ ...k, coin: b });
  }
  console.log(`[coin] ${kandidaten.length} USDT-paren, ${teHalen.length} te ophalen (Binance nu: ${afgewezen.binance.length}, Binance ooit: ${afgewezen.binanceProbe.length}, Binance onbekend: ${afgewezen.binanceOnbekend.length}, filter: ${afgewezen.filter.length}, te jong: ${afgewezen.teJong.length})`);

  const gehaald = [];               // { coin, bron, paar, candles, dubbel }
  const afgewezenOpData = [];
  let i = 0;
  for (const k of teHalen) {
    i++;
    let rijen = [];
    if (k.bron === 'okx') rijen = await okxCandles(k.paar, COIN_START_MS, EIND_MS);
    else if (k.bron === 'kucoin') rijen = await kucoinCandles(k.paar, COIN_START_MS, EIND_MS);
    else rijen = await gateCandles(k.paar, COIN_START_MS, EIND_MS);
    const { candles, extra } = normaliseer(rijen);
    if (candles.length < MIN_CANDLES) { afgewezenOpData.push({ coin: k.coin, bron: k.bron, reden: `${candles.length} candles${extra.onvolledigeHistorie ? ' (historie onvolledig opgehaald)' : ''}` }); }
    else {
      const omzet = mediaan(candles.map(c => c.quoteVolume ?? 0));
      if (omzet < MIN_MEDIANE_OMZET) afgewezenOpData.push({ coin: k.coin, bron: k.bron, reden: `mediane omzet ${Math.round(omzet)} USDT` });
      else gehaald.push({ coin: k.coin, bron: k.bron, paar: k.paar, candles, extra, mediaanOmzet: Math.round(omzet) });
    }
    if (i % 50 === 0) console.log(`[coin] ${i}/${teHalen.length} opgehaald, ${gehaald.length} voldoen`);
  }

  const perCoin = new Map();
  for (const r of gehaald) { if (!perCoin.has(r.coin)) perCoin.set(r.coin, []); perCoin.get(r.coin).push(r); }
  const coins = [];
  const primaireReeksen = [];
  for (const [coin, lijst] of [...perCoin.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    lijst.sort((a, b) => b.candles.length - a.candles.length || b.mediaanOmzet - a.mediaanOmzet);
    const primair = lijst[0];
    const reeksen = lijst.map(r => {
      const pad = `coin/${r.bron}/${coin}__${bestandsnaam(r.paar)}.json`;
      schrijf(pad, r.candles);
      return { bron: r.bron, paar: r.paar, bestand: pad, sha256: bestanden[pad].sha256, mediaanDagomzetUsdt: r.mediaanOmzet, kwaliteit: kwaliteit(r.candles, r.extra), _candles: r.candles };
    });
    primaireReeksen.push({ coin, candles: reeksen[0]._candles });
    coins.push({
      coin,
      schoonBereik: { van: reeksen[0].kwaliteit.van, tot: reeksen[0].kwaliteit.tot },
      primair: { bron: primair.bron, paar: primair.paar, bestand: reeksen[0].bestand },
      reeksen: reeksen.map(({ _candles, ...x }) => x),
      vergelijkingMetPrimair: reeksen.slice(1).map(x => ({ bron: x.bron, metPrimair: vergelijkBronnen(reeksen[0]._candles, x._candles) })),
    });
  }

  const tabel = perJaarTabel(primaireReeksen);
  return {
    gedaan: true, einddatumReeksen: EINDDATUM, vanaf: dag(COIN_START_MS),
    coinsBewaard: coins.length,
    reeksenBewaard: coins.reduce((s, c) => s + c.reeksen.length, 0),
    gatenTotaal: coins.reduce((s, c) => s + c.reeksen.reduce((t, x) => t + x.kwaliteit.gaten.length, 0), 0),
    sprongenTotaal: coins.reduce((s, c) => s + c.reeksen.reduce((t, x) => t + x.kwaliteit.sprongen.length, 0), 0),
    instrumentenPerBron: log,
    afgewezen: {
      alBekendBijBinanceVolgensExchangeInfo: afgewezen.binance.length,
      alBekendBijBinanceVolgensKlinesControle: afgewezen.binanceProbe.length,
      binanceControleOnbekend: afgewezen.binanceOnbekend.length,
      alBekendBijBinanceLijst: [...new Set([...afgewezen.binance, ...afgewezen.binanceProbe].map(x => x.split(':')[1]))].sort(),
      opFilterStablecoinWrappedHefboomOfBekendeTicker: afgewezen.filter.length,
      teJongOpListtijd: afgewezen.teJong.length,
      opDataTeKortOfTeDun: afgewezenOpData.length,
      opDataDetails: afgewezenOpData,
    },
    ...tabel, coins,
  };
}

// ---------- hoofdprogramma ----------

mkdirSync(UIT, { recursive: true });
const start = Date.now();
const [tijd, coin] = await Promise.all([tijdkluis(), coinkluis()]);

const manifest = {
  omschrijving: 'Kluis met dagcandles die nog nooit in een Kader-meting zaten. Rekenen op deze data is verboden tot de eindtoets, zie docs/kluis-data.md.',
  gemaaktOp: new Date().toISOString(),
  einddatum: EINDDATUM,
  tijdkluisGrens: dag(TIJD_CAP_MS),
  scriptVersie: 2,
  afgeleidMethode: 'Series met afgeleidViaBtcUsd=true zijn BTC-genoteerde Poloniex-paren omgerekend met Bitstamp BTC/USD van dezelfde dag: open en slot met het BTC/USD-open en -slot; high en low met het gemiddelde van BTC/USD-open en -slot (begrensd zodat high niet onder open/slot en low niet erboven ligt); omzet in USD met dat gemiddelde. High en low zijn dus een benadering, geen echte dagrange in USD.',
  methodeBeperkingen: [
    'Alle lijsten van paren (Poloniex, Bitfinex, Bitstamp, Coinbase, OKX, KuCoin, Gate) zijn de huidige lijsten. Coins die van een beurs verdwenen zijn staan er niet in: overlevingsbias in beide delen.',
    'Het omzetfilter van de coinkluis (mediaan over de hele periode) kijkt ook naar de toekomst van elke reeks, zoals bij de holdout.',
    'De Binance-controle gebruikt BINANCE_NAMEN in het script; een coin die onder een naam stond die daar ontbreekt kan onterecht schoon lijken.',
  ],
  filters: { minimaalCandlesCoinkluis: MIN_CANDLES, minimaleMedianeDagomzetUsd: MIN_MEDIANE_OMZET, minimaalSchoonDeelTijdkluis: MIN_TIJD_CANDLES, knipregel: 'gat van meer dan 3 dagen, of open buiten 0,2 tot 5 keer het vorige slot (docs/algoritme-plan.md 6a); er is niets gerepareerd of geknipt in de bestanden, alleen geteld' },
  mislukteVerzoeken: [...new Set(mislukt)],
  tijd, coin,
  bestanden,
};
const manifestTekst = JSON.stringify(manifest, null, 1);
writeFileSync(MANIFEST, manifestTekst);

const minuten = ((Date.now() - start) / 60000).toFixed(1);
console.log(`\nKlaar in ${minuten} min. ${Object.keys(bestanden).length} bestanden in ${UIT}.`);
console.log(`sha256 van _manifest.json: ${sha(Buffer.from(manifestTekst))} (leg dit buiten data/ vast, zie docs/kluis-data.md)`);
console.log(`Tijdkluis: ${tijd.coinsBewaard} coins, ${tijd.reeksenBewaard} reeksen, ${tijd.gatenTotaal} gaten, ${tijd.sprongenTotaal} sprongen. Eerste dag met 20+ coins: ${tijd.eersteDagMetMinstens20Coins}.`);
console.log(`Coinkluis: ${coin.coinsBewaard} coins, ${coin.reeksenBewaard} reeksen, ${coin.gatenTotaal} gaten, ${coin.sprongenTotaal} sprongen. Eerste dag met 20+ coins: ${coin.eersteDagMetMinstens20Coins}.`);
if (manifest.mislukteVerzoeken.length) console.log(`Let op: ${manifest.mislukteVerzoeken.length} verzoeken mislukten na alle pogingen (zie manifest).`);
