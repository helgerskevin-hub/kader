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
//   node scripts/haal-kluis.mjs --tel                 telt alleen dagen en coins per deel (geen prijzen)
//   node scripts/haal-kluis.mjs --holdout=pad/_verslag.json   holdout-verslag (standaard data/holdout/_verslag.json)
//   node scripts/haal-kluis.mjs --ander-holdout       sta bewust een ander holdout-verslag toe dan dat van deze kluis
//   node scripts/haal-kluis.mjs --ander-manifest      sta --controleer en --tel toe op een andere kluis dan die van run 2
//   node scripts/haal-kluis.mjs --zelftoets           toetst de controles zonder netwerk en zonder iets te schrijven

import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, statSync, renameSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative, resolve } from 'node:path';

const HIER = dirname(fileURLToPath(import.meta.url));
// De sha256 van dit script, gelezen bij de start (vóór elk netwerkverzoek), zodat het manifest vastlegt welk script draaide.
const SCRIPT_SHA256 = createHash('sha256').update(readFileSync(fileURLToPath(import.meta.url))).digest('hex');
const TOEGESTAAN = { uit: true, einddatum: true, holdout: true, 'ander-holdout': false, 'ander-manifest': false, overschrijf: false, controleer: false, tel: false, zelftoets: false };   // naam -> heeft een waarde nodig
const args = {};
for (const a of process.argv.slice(2)) {
  const m = a.match(/^--([^=]+)(?:=(.*))?$/);
  if (!m || !(m[1] in TOEGESTAAN)) throw new Error(`Onbekend argument: ${a}. Toegestaan: ${Object.keys(TOEGESTAAN).map(k => '--' + k + (TOEGESTAAN[k] ? '=...' : '')).join(' ')}`);
  if (TOEGESTAAN[m[1]] && !m[2]) throw new Error(`--${m[1]} heeft een waarde nodig, schrijf --${m[1]}=waarde`);
  if (!TOEGESTAAN[m[1]] && m[2] !== undefined) throw new Error(`--${m[1]} is een vlag en neemt geen waarde, schrijf alleen --${m[1]}`);
  args[m[1]] = m[2] ?? true;
}
// Relatieve paden gelden vanaf de werkmap (waar je het commando typt), niet vanaf scripts/.
const UIT = resolve(args.uit ? args.uit : join(HIER, '..', 'data', 'kluis'));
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

const UA = { 'User-Agent': 'Mozilla/5.0 (compatible)' };   // neutraal, zonder projectnaam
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

// Toetst elke sha256 uit het manifest en zoekt ontbrekende, veranderde en extra bestanden. Geeft de afwijkingen terug.
function controleerHashes(man) {
  const afwijkingen = [];
  for (const [pad, info] of Object.entries(man.bestanden)) {
    const vol = join(UIT, pad);
    if (!existsSync(vol)) { afwijkingen.push(`ONTBREEKT  ${pad}`); continue; }
    if (sha(readFileSync(vol)) !== info.sha256) afwijkingen.push(`VERANDERD  ${pad}`);
  }
  const bekend = new Set(Object.keys(man.bestanden));
  for (const vol of alleBestanden(UIT)) {
    const rel = relative(UIT, vol).replaceAll('\\', '/');
    if (rel !== '_manifest.json' && !bekend.has(rel)) afwijkingen.push(`EXTRA      ${rel}`);
  }
  return afwijkingen;
}
// De definitieve kluis (run 2, 30 nov 2026). Een ander manifest geeft een fout, tenzij --ander-manifest.
const KLUIS_MANIFEST_SHA256 = 'e45cf8d2af93ea606df5cd729caca6ae71f6ea936c6744fff30b5115799bdc01';
const leesManifest = () => {
  if (!existsSync(MANIFEST)) { console.error(`Geen manifest in ${UIT}`); process.exit(2); }
  const manSha = sha(readFileSync(MANIFEST));
  if (manSha !== KLUIS_MANIFEST_SHA256 && !args['ander-manifest']) { console.error(`Dit manifest (${manSha}) is niet dat van de definitieve kluis (${KLUIS_MANIFEST_SHA256}). Bewust toestaan: --ander-manifest`); process.exit(1); }
  return JSON.parse(readFileSync(MANIFEST, 'utf8'));
};

if (args.controleer) {
  const man = leesManifest();
  const afwijkingen = controleerHashes(man);
  for (const a of afwijkingen) console.log(a);
  console.log(`sha256 van het manifest zelf: ${sha(readFileSync(MANIFEST))} (leg dit buiten data/ vast, zie docs/kluis-data.md)`);
  console.log(afwijkingen.length === 0 ? `Kluis ongewijzigd: ${Object.keys(man.bestanden).length} bestanden kloppen met het manifest (einddatum ${man.einddatum}).` : `\n${afwijkingen.length} afwijkingen. De kluis is niet meer wat het manifest zegt.`);
  process.exit(afwijkingen.length === 0 ? 0 : 1);
}

// --tel: alleen tellen per deel, op de primaire reeks van elke coin. Gebruikt alleen de tijdstempels van de candles,
// geen enkele prijs. Controleert eerst de hashes, zodat een veranderde kluis nooit stil geteld wordt.
// Elk getal in de tellingen van docs/kluis-data.md komt hieruit.
if (args.tel) {
  const man = leesManifest();
  const afwijkingen = controleerHashes(man);
  if (afwijkingen.length) { for (const a of afwijkingen) console.error(a); console.error(`${afwijkingen.length} afwijkingen: niet geteld.`); process.exit(1); }
  const uit = {};
  for (const deelNaam of ['tijd', 'coin']) {
    const teller = new Map();
    const perJaar = {};
    let btcTijden = new Set();
    for (const c of man[deelNaam].coins) {
      // Ontdubbeld: een tijd telt per coin hoogstens één keer, ook als een bestand dubbele tijden zou hebben.
      const tijden = [...new Set(JSON.parse(readFileSync(join(UIT, c.primair.bestand), 'utf8')).map(x => x.tijd))];
      for (const t of tijden) teller.set(t, (teller.get(t) ?? 0) + 1);
      if (c.coin === 'BTC') btcTijden = new Set(tijden);
      const dagenPerJaar = {};
      for (const t of tijden) dagenPerJaar[jaar(t)] = (dagenPerJaar[jaar(t)] ?? 0) + 1;
      for (const [j, n] of Object.entries(dagenPerJaar)) {
        perJaar[j] ??= { coins: 0, coinsMetMinstens300Dagen: 0, dagenMetMinstens1Coin: 0, dagenMetMinstens5Coins: 0, dagenMetMinstens10Coins: 0, dagenMetMinstens20Coins: 0, dagenMetBtc: 0, dagenMetMinstens10CoinsEnBtc: 0 };
        perJaar[j].coins++;
        if (n >= 300) perJaar[j].coinsMetMinstens300Dagen++;
      }
    }
    const dagenLijst = [...teller.entries()].sort((a, b) => a[0] - b[0]);
    if (dagenLijst.length === 0) { uit[deelNaam] = { coins: 0, dagenMetMinstensEenCoin: 0 }; continue; }
    const perJaar20 = {};
    for (const [t, n] of dagenLijst) {
      const p = perJaar[jaar(t)];
      p.dagenMetMinstens1Coin++;
      if (n >= 5) p.dagenMetMinstens5Coins++;
      if (n >= 10) p.dagenMetMinstens10Coins++;
      if (n >= 20) { p.dagenMetMinstens20Coins++; perJaar20[jaar(t)] = (perJaar20[jaar(t)] ?? 0) + 1; }
      if (btcTijden.has(t)) { p.dagenMetBtc++; if (n >= 10) p.dagenMetMinstens10CoinsEnBtc++; }
    }
    const eerste = drempel => { const d = dagenLijst.find(([, n]) => n >= drempel); return d ? dag(d[0]) : null; };
    uit[deelNaam] = {
      eersteDag: dag(dagenLijst[0][0]), laatsteDag: dag(dagenLijst.at(-1)[0]),
      totaleLengteInDagen: Math.round((dagenLijst.at(-1)[0] - dagenLijst[0][0]) / DAG_MS) + 1,
      dagenMetMinstensEenCoin: dagenLijst.length,
      dagenMetMinstens10Coins: dagenLijst.filter(([, n]) => n >= 10).length,
      dagenMetMinstens20Coins: dagenLijst.filter(([, n]) => n >= 20).length,
      dagenMetMinstens20CoinsPerJaar: perJaar20,
      dagenWaarBtcDataHeeftInDitDeel: btcTijden.size,
      // Uitbreiding (scriptversie 5); de velden hierboven zijn ongewijzigd.
      coins: man[deelNaam].coins.length,
      dagenMetMinstens5Coins: dagenLijst.filter(([, n]) => n >= 5).length,
      dagenMetMinstens10CoinsEnBtc: dagenLijst.filter(([t, n]) => n >= 10 && btcTijden.has(t)).length,
      eersteDagMetMinstens5Coins: eerste(5), eersteDagMetMinstens10Coins: eerste(10), eersteDagMetMinstens20Coins: eerste(20),
      meesteCoinsOpEenDag: dagenLijst.reduce((m, [, n]) => Math.max(m, n), 0),
      laatsteDagMetBtc: btcTijden.size ? dag(Math.max(...btcTijden)) : null,
      perJaar,
    };
  }
  console.log(JSON.stringify(uit, null, 1));
  process.exit(0);
}

// ---------- de lijsten die al gemeten zijn (vóór elk netwerkverzoek, zodat een ontbrekend bestand meteen stopt) ----------

// Zoals extractArray in scripts/haal-holdout.mjs: de tickers tussen de haken van een geëxporteerde lijst.
function leesLijst(src, naam) {
  // Zoekt de declaratie zelf, niet het eerste voorkomen van de naam (die kan ook in een commentaar staan).
  const m = src.match(new RegExp(`export const ${naam}\\b[^=\\n]*=\\s*\\[([^\\]]*)\\]`));
  if (!m) throw new Error(`Kon ${naam} niet vinden`);
  return [...m[1].matchAll(/'([A-Z0-9]+)'/g)].map(x => x[1]);
}
const ANALYZER_PAD = join(HIER, '..', 'app', 'src', 'engine', 'analyzer.ts');
const MARKETDATA_PAD = join(HIER, '..', 'app', 'src', 'engine', 'marketData.ts');
// Zonder --holdout= zoekt het script het verslag op de bekende plekken (in de repo, dan de vaste map op ai-workstation).
const HOLDOUT_KANDIDATEN = [join(HIER, '..', 'data', 'holdout', '_verslag.json'), '/home/thom/dev/Kader-loop-data/holdout/_verslag.json'];
const HOLDOUT_PAD = resolve(args.holdout ?? HOLDOUT_KANDIDATEN.find(x => existsSync(x)) ?? HOLDOUT_KANDIDATEN[0]);
if (!existsSync(HOLDOUT_PAD)) { console.error(`Holdout-verslag niet gevonden (gezocht: ${args.holdout ? HOLDOUT_PAD : HOLDOUT_KANDIDATEN.join(', ')}). Geef het pad mee met --holdout=/pad/naar/_verslag.json`); process.exit(2); }
const analyzerTekst = readFileSync(ANALYZER_PAD, 'utf8');
const marketDataTekst = readFileSync(MARKETDATA_PAD, 'utf8');
const holdoutTekst = readFileSync(HOLDOUT_PAD);
const STANDAARD = new Set(leesLijst(analyzerTekst, 'STANDAARD_UNIVERSUM'));
const KLIMAAT = new Set(leesLijst(analyzerTekst, 'KLIMAAT_UNIVERSUM'));
const aliasBlok = marketDataTekst.match(/BINANCE_ALIAS[^=]*=\s*\{([\s\S]*?)\}/);
if (!aliasBlok) throw new Error('Kon BINANCE_ALIAS niet vinden in marketData.ts');
const BINANCE_ALIAS_APP = [...aliasBlok[1].matchAll(/([A-Z0-9]+)\s*:\s*'([A-Z0-9]+)'/g)].map(x => [x[1], x[2]]);
// Doelen én oude namen van BINANCE_ALIAS horen bij de 148: de app haalt MATIC als POL op.
const IN148 = new Set([...STANDAARD, ...BINANCE_ALIAS_APP.flat()]);
// Het holdout-verslag van deze kluis (run 2, 30 nov 2026). Een ander verslag geeft een fout, tenzij --ander-holdout.
const VERWACHT_HOLDOUT = { sha256: '4a580c21dab6483048737b529b03c9023639bbf9922f9c1653659b1c85a1b347', bewaard: 352, bekeken: 646 };
// Leest en toetst het verslag: "bewaard" is een lijst van { coin: tekst, van: datum }, de andere lijsten zijn teksten.
// Geeft { bewaard, alles, van } terug; van is coin -> eerste candle-datum in de holdout.
function leesHoldout(json, shaTekst, anderToegestaan) {
  const isTicker = x => typeof x === 'string' && /^[A-Z0-9]+$/.test(x);   // bewaarde coins: alleen hoofdletters en cijfers
  // De andere lijsten bevatten ook tickers die Binance in Chinese tekens noteert (twee in teKort), dus daar alleen:
  // een niet-lege naam zonder witruimte.
  const isTekst = x => typeof x === 'string' && /^\S+$/.test(x);
  const isDatum = x => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x);
  if (!json || !Array.isArray(json.bewaard)) throw new Error('Holdout-verslag zonder lijst "bewaard"');
  if (!json.bewaard.every(x => x && isTicker(x.coin) && isDatum(x.van))) throw new Error('Holdout-verslag: "bewaard" bevat een regel zonder geldige coin (A-Z, 0-9) of van (JJJJ-MM-DD)');
  for (const k of ['teKort', 'teDun', 'leeg']) if (json[k] !== undefined && !(Array.isArray(json[k]) && json[k].every(isTekst))) throw new Error(`Holdout-verslag: "${k}" is geen lijst van namen`);
  const bewaard = new Set(json.bewaard.map(x => x.coin));
  // Alles wat de holdout ooit bekeek (ook te kort, te dun of leeg): allemaal Binance-USDT-paren.
  const alles = new Set([...bewaard, ...['teKort', 'teDun', 'leeg'].flatMap(k => json[k] ?? [])]);
  if (bewaard.size === 0 || alles.size === 0) throw new Error('Holdout-verslag is leeg: zonder holdout-lijst is de harde toets waardeloos');
  const anders = shaTekst !== VERWACHT_HOLDOUT.sha256 || bewaard.size !== VERWACHT_HOLDOUT.bewaard || alles.size !== VERWACHT_HOLDOUT.bekeken;
  if (anders && !anderToegestaan) throw new Error(`Ander holdout-verslag dan dat van deze kluis (verwacht sha256 ${VERWACHT_HOLDOUT.sha256}, ${VERWACHT_HOLDOUT.bewaard} bewaard, ${VERWACHT_HOLDOUT.bekeken} bekeken; gevonden ${shaTekst}, ${bewaard.size}, ${alles.size}). Bewust toestaan: --ander-holdout`);
  if (anders) console.log('LET OP: ander holdout-verslag dan dat van deze kluis, toegestaan met --ander-holdout');
  return { bewaard, alles, van: new Map(json.bewaard.map(x => [x.coin, x.van])) };
}
const holdout = leesHoldout(JSON.parse(holdoutTekst), sha(holdoutTekst), args['ander-holdout'] === true);
const HOLDOUT = holdout.bewaard;
const HOLDOUT_ALLES = holdout.alles;
const gemetenLijsten = {
  standaardUniversum: { bron: 'app/src/engine/analyzer.ts', sha256: sha(Buffer.from(analyzerTekst)), aantal: STANDAARD.size },
  klimaatUniversum: { bron: 'app/src/engine/analyzer.ts', aantal: KLIMAAT.size },
  binanceAliasApp: { bron: 'app/src/engine/marketData.ts', sha256: sha(Buffer.from(marketDataTekst)), paren: BINANCE_ALIAS_APP.map(([a, b]) => `${a}->${b}`) },
  // Relatief aan de repo-root, zodat het manifest niet afhangt van de machine (vanaf scriptversie 5).
  holdout: { pad: relative(join(HIER, '..'), HOLDOUT_PAD).replaceAll('\\', '/'), sha256: sha(holdoutTekst), bewaard: HOLDOUT.size, allesBekeken: HOLDOUT_ALLES.size },
};
console.log(`Gemeten lijsten: 148 (${STANDAARD.size}), 57 (${KLIMAAT.size}), BINANCE_ALIAS (${BINANCE_ALIAS_APP.length}), holdout ${HOLDOUT.size} bewaard en ${HOLDOUT_ALLES.size} bekeken uit ${HOLDOUT_PAD}`);
if (STANDAARD.size !== 148 || KLIMAAT.size !== 57) throw new Error(`Verwacht 148 en 57 coins, gevonden ${STANDAARD.size} en ${KLIMAAT.size}`);

// Een bestaande kluis wordt pas vlak vóór het schrijven opzij gezet (zie het hoofdprogramma), zodat een mislukte
// run de oude kluis op zijn plek laat.
const uitBezet = () => existsSync(UIT) && readdirSync(UIT).length > 0;
if (!args.zelftoets && uitBezet() && !args.overschrijf) {
  console.error(`${UIT} bevat al bestanden. Gebruik --controleer om een kluis te toetsen, of --overschrijf om de map eerst opzij te zetten.`);
  process.exit(2);
}
if (!args.zelftoets && uitBezet() && !existsSync(MANIFEST)) {
  console.error(`${UIT} bevat bestanden maar geen _manifest.json: geen kluis, dus ook met --overschrijf wordt die map niet verplaatst.`);
  process.exit(2);
}

// ---------- netwerk ----------

const volgende = {};      // host -> vroegste tijdstip van de volgende aanroep
const mislukt = [];       // alles wat niet lukte: { bron, reden, url }, niet ontdubbeld, zodat het in het manifest staat
const meldMislukt = (bron, reden, url) => mislukt.push({ bron, reden, url });
async function haalJson(url, host, pauze, pogingen = 5, ruw = false) {
  let laatsteFout = '';
  let leeg = 0;
  for (let i = 0; i < pogingen; i++) {
    const nu = Date.now();
    const vrij = volgende[host] ?? 0;
    volgende[host] = Math.max(nu, vrij) + pauze;
    if (vrij > nu) await slaap(vrij - nu);
    try {
      const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(30000) });
      if (res.status === 429 || res.status >= 500) { laatsteFout = `HTTP ${res.status}`; await slaap(3000 * (i + 1)); continue; }
      const tekst = await res.text();
      if (!res.ok) {
        if (ruw) { let body = null; try { body = JSON.parse(tekst); } catch { /* geen json */ } return { status: res.status, body }; }
        meldMislukt(host, `HTTP ${res.status}`, url);
        return null;
      }
      // Een leeg antwoord met HTTP 200: Poloniex doet dit voor gepauzeerde markten die nooit gehandeld zijn (die worden
      // vooraf overgeslagen). Twee keer opnieuw proberen, dan melden.
      if (tekst.trim() === '') {
        if (leeg < 2) { leeg++; laatsteFout = 'leeg antwoord'; await slaap(2000 * leeg); continue; }   // twee keer opnieuw
        if (ruw) return { status: res.status, body: null };
        meldMislukt(host, 'leeg antwoord (HTTP 200, 0 bytes)', url);
        return null;
      }
      const body = JSON.parse(tekst);
      return ruw ? { status: res.status, body } : body;
    } catch (e) {
      laatsteFout = `${e?.name ?? 'fout'}: ${e?.message ?? e}`;
      await slaap(1500 * (i + 1));
    }
  }
  if (!ruw) meldMislukt(host, `geen bruikbaar antwoord na ${pogingen} pogingen (laatste fout: ${laatsteFout})`, url);
  return ruw ? { status: 0, body: null } : null;
}
// Antwoorden die met HTTP 200 komen maar een foutcode in de body hebben (OKX, KuCoin).
const metCode = (res, goed, bron, url) => {
  if (res && String(res.code) !== goed) { meldMislukt(bron, `foutcode ${res.code} ${res.msg ?? ''}`.trim(), url); return null; }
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
// goedeCode: voor bronnen die een foutcode in de body sturen (OKX '0', KuCoin '200000').
const api = async (bron, pad, goedeCode) => {
  const url = HOST[bron].basis + pad;
  const res = await haalJson(url, bron, HOST[bron].pauze);
  return goedeCode === undefined ? res : metCode(res, goedeCode, bron, url);
};
// Mislukt het allereerste venster van een reeks, dan lijkt de reeks leeg. Dat wordt apart geteld per bron.
const eersteVensterMislukt = [];
const markeerMislukt = (alle, k, bron, id) => { if (k > 0) alle.onvolledig = true; else eersteVensterMislukt.push({ bron, paar: id }); };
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
  'USD0', 'AUSD', 'USDTB', 'SUSDE', 'DEUSD', 'USDO', 'FRXUSD', 'USR', 'VAI', 'XSGD', 'TRYB', 'CEUR', 'GYEN',
  'ZUSD', 'MUSD', 'LISUSD', 'USDF', 'USDH', 'USDZ', 'USDT0', 'USDAI', 'SRUSD', 'EURQ', 'EURCV', 'BRZ', 'XCHF',
]);
// Wrapped, gestakete en overgebrugde afgeleiden. Expliciet, want een ticker-regel vangt te veel of te weinig.
const WRAPPED = new Set([
  'WBTC', 'WETH', 'WBETH', 'BETH', 'STETH', 'WSTETH', 'CBETH', 'RETH', 'WEETH', 'EZETH', 'RSETH', 'METH',
  'CBBTC', 'TBTC', 'LBTC', 'SOLVBTC', 'HBTC', 'RENBTC', 'BTCB', 'BTCST', 'JITOSOL', 'MSOL', 'BNSOL', 'BSOL',
  'WBNB', 'WAVAX', 'WSOL', 'WMATIC', 'WTRX', 'WXRP', 'WFTM', 'WMNT', 'WAXL', 'WNXM', 'STSOL', 'STMATIC',
  'ANKRETH', 'SWETH', 'OSETH', 'LSETH', 'SFRXETH', 'FRXETH', 'WRBTC', 'XBTC', 'IBTC', 'PBTC', 'OBTC', 'SBTC',
  'WETH.E', 'WBTC.E', 'BTC.B', 'AVAX.B', 'STX.B',
  'FBTC', 'UNIBTC', 'PUMPBTC', 'ENZOBTC', 'SAVAX', 'KBTC', 'SOLVBTCBBN', 'XSOLVBTC', 'MBTC', 'STBTC', 'CLBTC',
  'BBTC', 'OBTC', 'WEMIX.E', 'JUPSOL', 'INF', 'HSOL', 'DSOL', 'STKSOL', 'BBSOL', 'SSOL', 'WHYPE', 'STHYPE', 'KHYPE',
]);
const HEFBOOM = /^(.+?)(UP|DOWN|BULL|BEAR|\d+[LS])$/;
// Oude en nieuwe tickers van coins die al bekend zijn (de 148 of Binance). Uitgebreider dan holdout.
const ZELFDE_COIN = new Set([
  'POL', 'S', 'SKY', 'RENDER', 'BCC', 'BCHABC', 'BCHA', 'VEN', 'LEND', 'BTCB', 'BNSOL', 'RNDR', 'XBT', 'MIOTA',
  'ASI', 'AGIX', 'OCEAN', 'LUNC', 'LUNA2', 'LUNA', 'BTTC', 'BTT', 'CGLD', 'MATICX', 'FTMX', 'STR', 'DSH',
  'IOT', 'QTM', 'NANO', 'XNO', 'REPV2', 'REPV1', 'EOSC', 'ETHW', 'ETHF', 'NEO3', 'HNT2', 'MOB2', 'GRT2',
  'BCHN', 'BAB', 'EOS', 'BCHSV', 'BEAM', 'RONIN', 'NPXS', 'ERD', 'STORM', 'GXS', 'TOMO', 'KLAY', 'GAL', 'MFT',
  'EPS', 'POLY', 'GNT', 'STRAT', 'BQX', 'DAR', 'WAX', 'MC', 'KEEP', 'NU', 'XZC', 'YOYO', 'LOOMOLD',
  'RON', 'COMBO', 'OOKI', 'BZRX', 'NEOGAS', 'ABC',
]);

// Oude namen die in de tijdkluis naar de huidige ticker worden vertaald, zodat de Binance-controle de juiste coin vindt.
// EOS heet sinds mei 2025 A (Vaulta); op Binance staat A in de 148 en EOSUSDT liep vanaf mei 2018.
// Coins die in de tijdkluis niet als marktmunt horen, met reden. Wordt in het manifest onder tijd.uitgesloten gezet.
const TIJD_UITSLUITEN = {
  RRT: 'Recovery Right Token van Bitfinex: een vordering uit de hack van augustus 2016, terug te kopen door Bitfinex, geen marktmunt',
};
const TIJD_ALIAS = { STR: 'XLM', BCC: 'BCH', BCHABC: 'BCH', BCHN: 'BCH', BAB: 'BCH', BCHSV: 'BSV', XBT: 'BTC', MIOTA: 'IOTA', IOT: 'IOTA', DSH: 'DASH', QTM: 'QTUM', EOS: 'A' };
// Namen waaronder Binance dezelfde coin ooit noteerde. De klines-endpoint levert ook gedelistte paren, dus de
// controle kijkt naar alle namen en neemt de vroegste candle. Een naam die hier ontbreekt is een gat in de controle:
// controleer de tabel bij elke nieuwe run tegen de rename-historie van Binance.
const BINANCE_NAMEN = {
  BCH: ['BCC', 'BCHABC'], BSV: ['BCHSV'], VET: ['VEN'], IOTA: ['MIOTA'], FIRO: ['XZC'], XNO: ['NANO'], NANO: ['XNO'],
  AAVE: ['LEND'], POL: ['MATIC'], MATIC: ['POL'], S: ['FTM'], FTM: ['S'], RENDER: ['RNDR'], RNDR: ['RENDER'],
  SKY: ['MKR'], MKR: ['SKY'], LUNC: ['LUNA'], LUNA: ['LUNC'], BTT: ['BTTC'], BTTC: ['BTT'], XEC: ['BCHA', 'ABC'], BCHA: ['XEC'],
  ASI: ['FET', 'AGIX', 'OCEAN'], GAS: ['NEOGAS'], REP: ['REPV2'], ETC: [], XLM: [], DASH: [],
  // Aangevuld op 30 nov 2026, gecontroleerd met de klines-endpoint van data-api.binance.vision (die ook gedelistte
  // paren levert): elke naam hieronder gaf een eerste USDT-candle, behalve GNT, BQX en WAX (HTTP 400, -1121); die
  // staan er als bekende oude of andere naam toch in, een extra naam maakt het schone bereik alleen korter.
  PUNDIX: ['NPXS'], NPXS: ['PUNDIX'], EGLD: ['ERD'], ERD: ['EGLD'], STMX: ['STORM'], STORM: ['STMX'], GXC: ['GXS'],
  VIC: ['TOMO'], TOMO: ['VIC'], T: ['KEEP', 'NU'], KEEP: ['T'], NU: ['T'], A: ['EOS'], EOS: ['A'],
  KAIA: ['KLAY'], KLAY: ['KAIA'], G: ['GAL'], GAL: ['G'], HIFI: ['MFT'], MFT: ['HIFI'], EPX: ['EPS'], EPS: ['EPX'],
  POLYX: ['POLY'], POLY: ['POLYX'], GLM: ['GNT'], GNT: ['GLM'], STRAX: ['STRAT'], STRAT: ['STRAX'], VGX: ['BQX'], BQX: ['VGX'],
  D: ['DAR'], DAR: ['D'], WAX: ['WAXP'], WAXP: ['WAX'], BEAMX: ['MC'], MC: ['BEAMX'], CGLD: ['CELO'], CELO: ['CGLD'],
  // Scriptversie 5, op dezelfde manier getoetst (30 nov 2026): RONIN 2024-02-05 (RON zelf: -1121), COCOS 2019-08-21 en
  // COMBO 2023-06-02, BZRX 2020-08-31 en OOKI 2021-12-24. Daarnaast de andere richting van paren die er maar in één
  // richting stonden (GXS 2020-05-13, XZC 2020-04-07, VEN 2018-06-22, LEND 2020-05-15, FET 2019-02-28, AGIX 2023-02-17,
  // OCEAN 2020-08-19). LUNA/LUNC blijft zoals het was: beide richtingen, de vroegste candle telt.
  NEOGAS: ['GAS'], ABC: ['XEC'],
  RON: ['RONIN'], RONIN: ['RON'], COCOS: ['COMBO'], COMBO: ['COCOS'], BZRX: ['OOKI'], OOKI: ['BZRX'],
  GXS: ['GXC'], XZC: ['FIRO'], VEN: ['VET'], LEND: ['AAVE'], MIOTA: ['IOTA'],
  FET: ['ASI', 'AGIX', 'OCEAN'], AGIX: ['ASI', 'FET', 'OCEAN'], OCEAN: ['ASI', 'FET', 'AGIX'],
};
// Tweede pass: elke naam wijst ook terug, zodat de controle niet afhangt van de richting waarin een paar is ingevoerd.
for (const [coin, namen] of Object.entries(BINANCE_NAMEN)) {
  for (const n of namen) { BINANCE_NAMEN[n] ??= []; if (!BINANCE_NAMEN[n].includes(coin)) BINANCE_NAMEN[n].push(coin); }
}

// Bitfinex noemt sommige munten anders en levert een naamkaart. Elke hernoeming uit die kaart staat hier expliciet,
// zodat de kaart een ticker nooit stil op een andere coin zet. TON blijft TON: de kaart zegt GRAM, de oude naam van
// het project van Telegram. Een nieuwe hernoeming in de kaart die een gemeten coin raakt, laat de run falen.
const BITFINEX_KAART = { ALG: 'ALGO', DSH: 'DASH', IOT: 'IOTA', OPX: 'OP', ETH2X: 'ETH2', LIFIII: 'LIF3', UDC: 'USDC', UST: 'USDT', WBT: 'WBTC', WHBT: 'WBT', TON: 'TON' };

// ---------- de harde toets tegen de gemeten lijsten ----------

// Het voorvoegsel van Binance (1000SATS, 1MBABYDOGE) valt aan beide kanten weg bij het vergelijken.
const kaal = c => String(c).replace(/^(1000000|1000|1M)(?=[A-Z])/, '');
// Alle namen van een coin: zijn eigen ticker, zijn Binance-namen, zijn aliassen in de tijdkluis en in de app.
function namenVan(coin) {
  const n = new Set([coin, ...(BINANCE_NAMEN[coin] ?? [])]);
  if (TIJD_ALIAS[coin]) n.add(TIJD_ALIAS[coin]);
  for (const [oud, nieuw] of Object.entries(TIJD_ALIAS)) if (nieuw === coin) n.add(oud);
  for (const [a, b] of BINANCE_ALIAS_APP) { if (a === coin) n.add(b); if (b === coin) n.add(a); }
  return new Set([...n].map(kaal));
}
const zitIn = (lijst, coin) => { const n = namenVan(coin); return [...lijst].some(x => n.has(kaal(x))); };
const isGemeten = coin => zitIn(IN148, coin) || zitIn(KLIMAAT, coin) || zitIn(HOLDOUT_ALLES, coin);
// De vroegste eerste-candle-datum die het holdout-verslag kent voor deze coin (onder al zijn namen), of null.
function holdoutVan(coin) {
  const n = namenVan(coin);
  const data = [...holdout.van.entries()].filter(([h]) => n.has(kaal(h))).map(([, v]) => v).sort();
  return data[0] ?? null;
}
// Tijdkluis: een coin uit een gemeten lijst moet een Binance-USDT-candle hebben, en niet later dan de holdout zegt.
// Geeft een reden terug als het niet klopt, anders null. eersteDag is 'JJJJ-MM-DD' of null (nooit).
function tijdTegenspraak(coin, eersteDag) {
  const gemeten = isGemeten(coin);
  if (gemeten && eersteDag === null) return `${coin}: staat in een gemeten lijst maar heeft volgens de Binance-controle nooit een USDT-paar gehad`;
  const hv = holdoutVan(coin);
  if (hv && (eersteDag === null || hv < eersteDag)) return `${coin}: de holdout heeft data vanaf ${hv}, de Binance-controle pas vanaf ${eersteDag ?? 'nooit'}`;
  return null;
}
// Bitfinex: welke naam telt voor een ruwe ticker, gegeven wat de naamkaart van Bitfinex zegt.
function bitfinexNaam(ruw, uitKaart) {
  if (ruw in BITFINEX_KAART) return { naam: BITFINEX_KAART[ruw] };
  const g = uitKaart ?? ruw;
  if (g === ruw) return { naam: ruw };
  if (isGemeten(g) || isGemeten(ruw)) return { naam: g, fout: `${ruw}->${g}` };
  return { naam: g, nietExpliciet: `${ruw}->${g}` };
}
// Poloniex: gepauzeerd met een handelsstart in de toekomst betekent nooit gehandeld.
const nooitGehandeld = m => m.state === 'PAUSE' && Number(m.tradableStartTime) > Date.now();
// Coinkluis: geen coin mag gemeten zijn of een bekende oude of nieuwe ticker hebben.
const coinTegenspraak = coin => (isGemeten(coin) || [...namenVan(coin)].some(x => ZELFDE_COIN.has(x))) ? coin : null;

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
  let dubbel = 0, dubbelAnders = 0, verworpen = 0;
  const gezienMap = new Map();
  for (const c of rijen) {
    if (!Number.isFinite(c.tijd) || !Number.isFinite(c.open) || !Number.isFinite(c.close)) { verworpen++; continue; }
    if (gezien.has(c.tijd)) {
      dubbel++;
      const eerste = gezienMap.get(c.tijd);
      if (['open', 'high', 'low', 'close', 'volume'].some(k => !Object.is(eerste[k], c[k]))) dubbelAnders++;
      continue;
    }
    gezien.add(c.tijd);
    gezienMap.set(c.tijd, c);
    uit.push(c);
  }
  uit.sort((a, b) => a.tijd - b.tijd);
  return { candles: uit, extra: { dubbeleTijden: dubbel, dubbeleTijdenMetAndereWaarden: dubbelAnders, verworpenNietNumeriek: verworpen, onbevestigdeCandlesWeggelaten: rijen.onbevestigd ?? 0, onvolledigeHistorie: rijen.onvolledig === true, dagenWeggevallenZonderBtcUsd: rijen.zonderBtcUsd ?? 0 } };
}
const nieuweLijst = () => Object.assign([], { onvolledig: false, onbevestigd: 0 });

// De knipregel uit docs/algoritme-plan.md paragraaf 6a: knippen bij een gat van meer dan 3 dagen of een
// open buiten 0,2 tot 5 keer het vorige slot.
function kwaliteit(candles, extra = {}) {
  const gaten = [], korteGaten = [], sprongen = [], stukken = [];
  let nulVolume = 0, ongeldig = 0, nietUtc = 0, ontbrekend = 0;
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
    if (verschil > DAG_MS) ontbrekend += Math.round(verschil / DAG_MS) - 1;
    if (verschil > 3 * DAG_MS) { gaten.push({ na: dag(vorige.tijd), tot: dag(c.tijd), dagen: Math.round(verschil / DAG_MS) }); knip = true; }
    else if (verschil > DAG_MS) korteGaten.push({ na: dag(vorige.tijd), tot: dag(c.tijd), dagen: Math.round(verschil / DAG_MS) });   // telt, knipt niet
    // Alleen de datum van een sprong wordt vastgelegd, niet de verhouding: die is een prijsbeweging.
    const verhouding = c.open / vorige.close;
    if (!(verhouding >= 0.2 && verhouding <= 5)) { sprongen.push({ datum: dag(c.tijd) }); knip = true; }
    if (knip) { stukken.push({ van: dag(candles[stukStart].tijd), tot: dag(vorige.tijd), n: i - stukStart }); stukStart = i; }
  }
  if (candles.length) stukken.push({ van: dag(candles[stukStart].tijd), tot: dag(candles.at(-1).tijd), n: candles.length - stukStart });
  return {
    n: candles.length,
    van: candles.length ? dag(candles[0].tijd) : null,
    tot: candles.length ? dag(candles.at(-1).tijd) : null,
    ...extra, nulVolume, ongeldig, nietUtcMiddernacht: nietUtc,
    ontbrekendeDagenTotaal: ontbrekend, gatenVan2Tot3Dagen: korteGaten,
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
  let k = 0;
  for (; k < 40; k++) {
    const rijen = await api('poloniex', `/markets/${symbool}/candles?interval=DAY_1&limit=500&endTime=${eind}`);
    if (!Array.isArray(rijen)) { markeerMislukt(alle, k, 'poloniex', symbool); break; }
    if (rijen.length === 0) break;
    // volgorde: low, high, open, close, amount (quote), quantity (base), ..., startTime op index 12
    for (const r of rijen) alle.push(candle(num(r[12]), r[2], r[1], r[0], r[3], r[5], r[4]));
    const oudste = Math.min(...rijen.map(r => num(r[12])));
    if (oudste - 1 >= eind) break;
    eind = oudste - 1;   // door tot een leeg venster, ook als dit venster minder dan 500 rijen had
  }
  if (k === 40) alle.onvolledig = true;   // paginalus op zijn maximum: de reeks kan te laat beginnen
  return alle;
}

// Bitfinex v2 (docs.bitfinex.com/reference/rest-public-candles): [MTS, OPEN, CLOSE, HIGH, LOW, VOLUME].
// Max 10000 per verzoek en 30 verzoeken per minuut. Met sort=1 komen de oudste 10000 candles terug.
async function bitfinexCandles(paar, totMs) {
  const alle = nieuweLijst();
  const rijen = await api('bitfinex', `/v2/candles/trade:1D:t${paar}/hist?sort=1&start=0&end=${totMs + DAG_MS - 1}&limit=10000`);
  if (!Array.isArray(rijen)) { markeerMislukt(alle, 0, 'bitfinex', paar); return alle; }
  for (const r of rijen) alle.push(candle(num(r[0]), r[1], r[3], r[4], r[2], r[5], null));
  if (rijen.length >= 10000) alle.onvolledig = true;   // sort=1 geeft de oudste 10000: dan kan het einde ontbreken (meer dan 27 jaar, komt niet voor)
  return alle;
}

// Bitstamp (www.bitstamp.net/api/): /api/v2/ohlc/{market_symbol}/, step=86400, limit tot 1000, start in seconden.
async function bitstampCandles(markt, totMs) {
  // Gemeten: met `end` komen de laatste `limit` candles tot dat moment terug (start doet dan niets), dus achteruit pagineren.
  const alle = nieuweLijst();
  let eindS = Math.floor(totMs / 1000) + DAG_S - 1;
  let k = 0;
  for (; k < 30; k++) {
    const res = await api('bitstamp', `/api/v2/ohlc/${markt}/?step=${DAG_S}&limit=1000&end=${eindS}`);
    const rijen = res?.data?.ohlc;
    if (!Array.isArray(rijen)) { markeerMislukt(alle, k, 'bitstamp', markt); break; }
    if (rijen.length === 0) break;
    for (const r of rijen) alle.push(candle(num(r.timestamp) * 1000, r.open, r.high, r.low, r.close, r.volume, null));
    const oudste = Math.min(...rijen.map(r => num(r.timestamp)));
    if (rijen.length < 1000 || oudste - 1 >= eindS) break;
    eindS = oudste - 1;
  }
  if (k === 30) alle.onvolledig = true;   // paginalus op zijn maximum: de reeks kan te laat beginnen
  return alle;
}

// Coinbase Exchange (docs.cdp.coinbase.com/exchange/reference/exchangerestapi_getproductcandles): granularity 86400,
// max 300 per verzoek, start en end samen (geen vast gat per 300 dagen gemeten in run 1, dus geen off-by-one), rijen [time, low, high, open, close, volume], nieuwste eerst.
async function coinbaseCandles(product, totMs) {
  const alle = nieuweLijst();
  let eind = totMs + DAG_MS;
  let k = 0;
  for (; k < 40; k++) {
    const start = eind - 299 * DAG_MS;
    const rijen = await api('coinbase', `/products/${product}/candles?granularity=${DAG_S}&start=${new Date(start).toISOString()}&end=${new Date(eind).toISOString()}`);
    if (!Array.isArray(rijen)) { markeerMislukt(alle, k, 'coinbase', product); break; }
    if (rijen.length === 0) break;
    for (const r of rijen) alle.push(candle(num(r[0]) * 1000, r[3], r[2], r[1], r[4], r[5], null));
    eind = start - DAG_MS;
  }
  if (k === 40) alle.onvolledig = true;   // paginalus op zijn maximum: de reeks kan te laat beginnen
  return Object.assign(alle.filter(c => c.tijd <= totMs), { onvolledig: alle.onvolledig, onbevestigd: 0 });
}

// OKX (okx.com/docs-v5/en, market/history-candles): bar=1Dutc geeft UTC-dagen (1D is UTC+8), limit max 300 (docs, 30 nov 2026 nagelezen: "The maximum is 300"),
// after = records ouder dan die tijd, kolommen [ts,o,h,l,c,vol (base),volCcy,volCcyQuote,confirm].
async function okxCandles(instId, vanMs, totMs) {
  const alle = nieuweLijst();
  let na = totMs + DAG_MS;
  let k = 0;
  for (; k < 60; k++) {
    const res = await api('okx', `/api/v5/market/history-candles?instId=${instId}&bar=1Dutc&limit=300&after=${na}`, '0');
    const rijen = res?.data;
    if (!Array.isArray(rijen)) { markeerMislukt(alle, k, 'okx', instId); break; }
    if (rijen.length === 0) break;
    for (const r of rijen) { if (r[8] === '1') alle.push(candle(num(r[0]), r[1], r[2], r[3], r[4], r[5], r[7])); else alle.onbevestigd++; }
    const oudste = num(rijen.at(-1)[0]);
    if (oudste <= vanMs) break;
    na = oudste;
  }
  if (k === 60) alle.onvolledig = true;   // paginalus op zijn maximum: de reeks kan te laat beginnen
  return Object.assign(alle.filter(c => c.tijd >= vanMs && c.tijd <= totMs), { onvolledig: alle.onvolledig, onbevestigd: alle.onbevestigd });
}

// KuCoin (kucoin.com/docs-new, market/get-klines): type=1day, max 1500, startAt en endAt in seconden,
// rijen [time, open, close, high, low, volume (base), turnover (quote)], nieuwste eerst.
async function kucoinCandles(symbool, vanMs, totMs) {
  const alle = nieuweLijst();
  let eindS = Math.floor(totMs / 1000) + DAG_S;
  const vanS = Math.floor(vanMs / 1000);
  let k = 0;
  for (; k < 10; k++) {
    const startS = Math.max(vanS, eindS - 1499 * DAG_S);
    const res = await api('kucoin', `/api/v1/market/candles?symbol=${symbool}&type=1day&startAt=${startS}&endAt=${eindS}`, '200000');
    const rijen = res?.data;
    if (!Array.isArray(rijen)) { markeerMislukt(alle, k, 'kucoin', symbool); break; }
    for (const r of rijen) alle.push(candle(num(r[0]) * 1000, r[1], r[3], r[4], r[2], r[5], r[6]));
    if (startS <= vanS) break;
    eindS = startS - 1;
  }
  if (k === 10) alle.onvolledig = true;   // paginalus op zijn maximum: de reeks kan te laat beginnen
  return Object.assign(alle.filter(c => c.tijd >= vanMs && c.tijd <= totMs), { onvolledig: alle.onvolledig, onbevestigd: 0 });
}

// Gate (gate.com/docs/developers/apiv4, GET /spot/candlesticks): interval=1d, max 1000 punten per verzoek,
// from en to in seconden (niet samen met limit), rijen [t, quote-volume, close, high, low, open, base-volume, closed].
async function gateCandles(paar, vanMs, totMs) {
  const alle = nieuweLijst();
  let totS = Math.floor(totMs / 1000) + DAG_S;
  const vanS = Math.floor(vanMs / 1000);
  let k = 0;
  for (; k < 10; k++) {
    const startS = Math.max(vanS, totS - 999 * DAG_S);
    const rijen = await api('gate', `/api/v4/spot/candlesticks?currency_pair=${paar}&interval=1d&from=${startS}&to=${totS}`);
    if (!Array.isArray(rijen)) { markeerMislukt(alle, k, 'gate', paar); break; }
    for (const r of rijen) { if (r[7] === 'true' || r[7] === true) alle.push(candle(num(r[0]) * 1000, r[5], r[3], r[4], r[2], r[6], r[1])); else alle.onbevestigd++; }
    if (startS <= vanS) break;
    totS = startS - 1;
  }
  if (k === 10) alle.onvolledig = true;   // paginalus op zijn maximum: de reeks kan te laat beginnen
  return Object.assign(alle.filter(c => c.tijd >= vanMs && c.tijd <= totMs), { onvolledig: alle.onvolledig, onbevestigd: alle.onbevestigd });
}

// ---------- --zelftoets: de controles toetsen zonder netwerk en zonder te schrijven ----------

if (args.zelftoets) {
  let fouten = 0;
  const toets = (naam, goed) => { console.log(`${goed ? 'goed ' : 'FOUT '} ${naam}`); if (!goed) fouten++; };
  const gooit = f => { try { f(); return false; } catch { return true; } };
  // F1: het holdout-verslag
  const geldig = { bewaard: [{ coin: 'XYZ', van: '2020-01-01' }], teKort: ['ABC'] };
  toets('F1 lege bewaard-lijst geeft een fout', gooit(() => leesHoldout({ bewaard: [] }, 'x', true)));
  toets('F1 bewaard zonder van geeft een fout', gooit(() => leesHoldout({ bewaard: [{ coin: 'XYZ' }] }, 'x', true)));
  toets('F1 teKort met een getal geeft een fout', gooit(() => leesHoldout({ bewaard: geldig.bewaard, teKort: [5] }, 'x', true)));
  toets('F1 geen lijst bewaard geeft een fout', gooit(() => leesHoldout({}, 'x', true)));
  toets('F1 ander verslag zonder --ander-holdout geeft een fout', gooit(() => leesHoldout(geldig, 'x', false)));
  toets('F1 ander verslag met --ander-holdout mag', !gooit(() => leesHoldout(geldig, 'x', true)));
  toets('F1 het verslag van deze kluis is geladen (352 en 646)', HOLDOUT.size === 352 && HOLDOUT_ALLES.size === 646);
  toets('L2 van zonder JJJJ-MM-DD geeft een fout', gooit(() => leesHoldout({ bewaard: [{ coin: 'XYZ', van: '1-1-2020' }] }, 'x', true)));
  toets('L2 een bewaarde coin met kleine letters geeft een fout', gooit(() => leesHoldout({ bewaard: [{ coin: 'xyz', van: '2020-01-01' }] }, 'x', true)));
  toets('L2 een naam met witruimte in teKort geeft een fout', gooit(() => leesHoldout({ bewaard: [{ coin: 'XYZ', van: '2020-01-01' }], teKort: ['A B'] }, 'x', true)));
  toets('L3 BINANCE_NAMEN is symmetrisch', Object.entries(BINANCE_NAMEN).every(([c, ns]) => ns.every(n => (BINANCE_NAMEN[n] ?? []).includes(c))));
  toets('L3 GAS heeft ook NEOGAS, XEC ook ABC', BINANCE_NAMEN.GAS.includes('NEOGAS') && BINANCE_NAMEN.XEC.includes('ABC'));
  // F4: namen, aliassen en voorvoegsels
  toets('F4 S heeft ook de naam FTM', namenVan('S').has('FTM'));
  toets('F4 S, POL, RENDER en SKY staan in de 57 via FTM, MATIC, RNDR en MKR', ['S', 'POL', 'RENDER', 'SKY'].every(c => zitIn(KLIMAAT, c) && !KLIMAAT.has(c)));
  toets('F4 POL staat in de 148', zitIn(IN148, 'POL'));
  toets('F4 voorvoegsel valt weg: SATS tegen 1000SATS', zitIn(new Set(['1000SATS']), 'SATS'));
  toets('F4 voorvoegsel valt weg: 1000SATS tegen SATS', zitIn(new Set(['SATS']), '1000SATS'));
  toets('F4 A is EOS (holdout) en in de 148', zitIn(HOLDOUT, 'A') && zitIn(IN148, 'A'));
  toets('F4 coinkluis weigert RON (ZELFDE_COIN) en BTC', coinTegenspraak('RON') === 'RON' && coinTegenspraak('BTC') === 'BTC');
  toets('F4 coinkluis laat OKB door', coinTegenspraak('OKB') === null);
  // F2: te laat of nooit
  // Een holdoutcoin zonder andere namen, zodat de toets niet afhangt van aliassen.
  const [hCoin, hVan] = [...holdout.van.entries()].find(([c]) => namenVan(c).size === 1 && [...holdout.van.keys()].filter(x => kaal(x) === kaal(c)).length === 1);
  toets(`F2 ${hCoin} met een Binance-start na de holdout geeft een fout`, tijdTegenspraak(hCoin, '2099-01-01') !== null);
  toets(`F2 ${hCoin} met dezelfde start als de holdout is goed`, tijdTegenspraak(hCoin, hVan) === null);
  toets('F2 BTC als nooit op Binance geeft een fout', tijdTegenspraak('BTC', null) !== null);
  toets('F2 PNK als nooit op Binance is goed', tijdTegenspraak('PNK', null) === null);
  // F14: de naamkaart van Bitfinex
  toets('F14 TON blijft TON, ook als de kaart GRAM zegt', bitfinexNaam('TON', 'GRAM').naam === 'TON');
  toets('F14 DSH wordt DASH via de expliciete lijst', bitfinexNaam('DSH', 'DASH').naam === 'DASH');
  toets('F14 een onbekende hernoeming naar een gemeten coin is een fout', !!bitfinexNaam('QQQX', 'ETH').fout);
  toets('F14 een onbekende hernoeming buiten de gemeten lijsten wordt gemeld', !!bitfinexNaam('QQQX', 'QQQY').nietExpliciet);
  // F5: gepauzeerde markt die nooit gehandeld is
  toets('F5 COOL_USDT-vorm wordt overgeslagen', nooitGehandeld({ state: 'PAUSE', tradableStartTime: 4081161600000 }));
  toets('F5 een gewone markt niet', !nooitGehandeld({ state: 'NORMAL', tradableStartTime: 1400000000000 }));
  // F5 en F6 met een nagebootste fetch (geen netwerk)
  const echteFetch = globalThis.fetch;
  let aanroepen = 0;
  globalThis.fetch = async () => { aanroepen++; return new Response('', { status: 200 }); };
  const leeg = await haalJson('https://voorbeeld.invalid/leeg', 'proef', 0);
  toets(`F5 leeg antwoord: drie pogingen en een melding (${aanroepen} pogingen)`, leeg === null && aanroepen === 3 && mislukt.at(-1)?.reden.startsWith('leeg antwoord'));
  globalThis.fetch = async () => new Response(JSON.stringify([['1600000000', '1', '1', '1', '1', '1', '1', 'true']]), { status: 200 });
  HOST.gate.pauze = 0;
  const vol = await gateCandles('PROEF_USDT', 0, Date.UTC(2026, 0, 1));
  toets('F6 paginalus op zijn maximum zet onvolledig', vol.onvolledig === true);
  globalThis.fetch = echteFetch;
  mislukt.length = 0;
  // Run 2: de nieuwe controles hadden niet gefaald op de kluis (alleen metadata uit het manifest)
  if (existsSync(MANIFEST)) {
    const man = JSON.parse(readFileSync(MANIFEST, 'utf8'));
    const tijdStrijd = man.tijd.coins.map(c => tijdTegenspraak(c.coin, c.binanceEersteUsdtCandle)).filter(Boolean);
    toets(`kluis: geen tijdkluis-coin faalt op F2 of F4 (${tijdStrijd.join('; ') || 'geen'})`, tijdStrijd.length === 0);
    const coinStrijd = man.coin.coins.map(c => coinTegenspraak(c.coin)).filter(Boolean);
    toets(`kluis: geen coinkluis-coin faalt op F4 (${coinStrijd.join(', ') || 'geen'})`, coinStrijd.length === 0);
    const anders57 = man.tijd.coins.filter(c => c.in57 !== zitIn(KLIMAAT, c.coin) || c.in148 !== zitIn(IN148, c.coin) || c.inHoldout !== zitIn(HOLDOUT, c.coin)).map(c => c.coin);
    toets(`kluis: in148, in57 en inHoldout gelijk aan het manifest (${anders57.join(', ') || 'geen verschil'})`, anders57.length === 0);
  } else {
    console.log(`LET OP  geen manifest in ${UIT}: de toetsen op de kluis van run 2 zijn OVERGESLAGEN.`);
  }
  console.log(fouten === 0 ? 'Zelftoets geslaagd.' : `${fouten} toetsen mislukt.`);
  process.exit(fouten === 0 ? 0 : 1);
}

// ---------- Binance: wat is al bekeken? ----------

console.log(`Kluis, einddatum ${EINDDATUM}. Uitvoer: ${UIT}`);
console.log('Binance-exchangeInfo ophalen...');
const info = await api('binance', '/api/v3/exchangeInfo?permissions=SPOT');
if (!info) throw new Error('exchangeInfo ophalen mislukt');
const binanceUsdt = new Set(info.symbols.filter(s => s.quoteAsset === 'USDT').map(s => s.baseAsset));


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
const teSchrijven = new Map();   // relatief pad -> buffer; pas geschreven als alles zonder botsing is verzameld
const kleinGeschreven = new Set();
// Bestandsnaam uit een paarnaam: Bitfinex gebruikt dubbele punten ("AAVE:USD"), die op Windows niet mogen.
const bestandsnaam = paar => String(paar).replace(/[^A-Za-z0-9_-]/g, '_');
function schrijf(relPad, candles) {
  const pad = relPad.replaceAll('\\', '/');
  // Ook een botsing die alleen in hoofdletters verschilt telt: op Windows en macOS is dat hetzelfde bestand.
  if (teSchrijven.has(pad) || kleinGeschreven.has(pad.toLowerCase())) throw new Error(`Bestandsnaam botst, dit zou stilzwijgend een reeks overschrijven: ${pad}`);
  const buf = Buffer.from(JSON.stringify(candles));
  teSchrijven.set(pad, buf);
  kleinGeschreven.add(pad.toLowerCase());
  bestanden[pad] = { sha256: sha(buf), bytes: buf.length, n: candles.length };
}
function schrijfAlles() {
  for (const [pad, buf] of teSchrijven) {
    const vol = join(UIT, pad);
    mkdirSync(dirname(vol), { recursive: true });
    writeFileSync(vol, buf);
  }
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
  // De ruwe lijst blijft bewaard (met zijn vlag onvolledig), want hij is ook de Bitstamp-reeks van BTC zelf.
  const btcUsdRuw = await bitstampCandles('btcusd', TIJD_CAP_MS);
  const btcUsdRaw = normaliseer(btcUsdRuw).candles;
  const btcUsd = new Map(btcUsdRaw.map(c => [c.tijd, c]));
  console.log(`[tijd] Bitstamp BTC/USD: ${btcUsdRaw.length} candles${btcUsdRuw.onvolledig ? ' (ONVOLLEDIG opgehaald)' : ''}`);
  log.btcUsdReferentie = { bron: 'bitstamp', paar: 'btcusd', candles: btcUsdRaw.length, onvolledigeHistorie: btcUsdRuw.onvolledig === true };
  // Welke ruwe namen via een alias of een naamkaart van de bron onder een andere coin terechtkwamen.
  const alias = (bron, ruw, base) => { if (ruw !== base) log.aliassen.add(`${bron}:${ruw}->${base}`); };
  log.aliassen = new Set();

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
    log.nooitGehandeld = [];
    for (const m of markten ?? []) {
      const [ruweBase, quote] = m.symbol.split('_');
      if (quote !== 'USDT' && quote !== 'BTC') continue;
      // Gepauzeerd met een handelsstart in de toekomst: nooit gehandeld, dus ook geen candles. Overslaan en loggen.
      if (nooitGehandeld(m)) { log.nooitGehandeld.push(m.symbol); continue; }
      const base = TIJD_ALIAS[ruweBase] ?? ruweBase;
      if (!basisKomtInAanmerking(base, polBases, false)) { log.afgewezenBases.push(`poloniex:${base}`); continue; }
      alias('poloniex', ruweBase, base);
      probeer++;
      let rijen = await poloniexCandles(m.symbol, TIJD_CAP_MS);
      if (rijen.length === 0) continue;
      let afgeleid = false;
      if (quote === 'BTC') {
        const omgerekend = [];
        let weg = 0;
        for (const c of rijen) { const u = btcUsd.get(c.tijd); if (u) omgerekend.push(naarUsd(c, u)); else weg++; }
        zonderBtcUsd += weg;
        rijen = Object.assign(omgerekend, { onvolledig: rijen.onvolledig, onbevestigd: 0, zonderBtcUsd: weg }); afgeleid = true;
      }
      metData++;
      reeksen.push({ coin: base, bron: 'poloniex', paar: m.symbol, noteringsmunt: quote, afgeleid, ruw: rijen });
      if (metData % 5 === 0) console.log(`[tijd] poloniex ${probeer} markten geprobeerd, ${metData} met data`);
    }
    log.bronnen.poloniex = { marktenGeprobeerd: probeer, metDataVoor2019_11_15: metData, dagenZonderBtcUsdReferentie: zonderBtcUsd, nooitGehandeldOvergeslagen: log.nooitGehandeld.sort() };
  }

  // Bitfinex
  {
    const sym = await api('bitfinex', '/v2/conf/pub:map:currency:sym');
    const kaart = new Map((sym?.[0] ?? []).map(([a, b]) => [a, String(b).toUpperCase()]));
    const lijst = (await api('bitfinex', '/v2/conf/pub:list:pair:exchange'))?.[0] ?? [];
    const usdPairs = lijst.filter(p => /(^[A-Z0-9]{3,}USD$)|(:USD$)/.test(p));
    const bases = new Set(usdPairs.map(p => p.replace(/:?USD$/, '')));
    let metData = 0;
    const kaartFouten = [];
    log.kaartNietExpliciet = [];
    for (const p of usdPairs) {
      const ruweBase = p.replace(/:?USD$/, '');
      const keuze = bitfinexNaam(ruweBase, kaart.get(ruweBase));
      if (keuze.fout) kaartFouten.push(keuze.fout);
      if (keuze.nietExpliciet) log.kaartNietExpliciet.push(keuze.nietExpliciet);
      const gemapt = keuze.naam;
      const base = TIJD_ALIAS[gemapt] ?? gemapt;
      if (!basisKomtInAanmerking(base, bases, false)) { log.afgewezenBases.push(`bitfinex:${base}`); continue; }
      alias('bitfinex', ruweBase, base);
      const rijen = await bitfinexCandles(p, TIJD_CAP_MS);
      if (rijen.length === 0) continue;
      metData++;
      reeksen.push({ coin: base, bron: 'bitfinex', paar: p, noteringsmunt: 'USD', afgeleid: false, ruw: rijen });
      if (metData % 10 === 0) console.log(`[tijd] bitfinex ${metData} paren met data`);
    }
    if (kaartFouten.length) throw new Error(`Bitfinex-naamkaart zet een gemeten coin op een andere naam: ${kaartFouten.join(', ')}. Beslis per naam in BITFINEX_KAART.`);
    log.bronnen.bitfinex = { usdParenInLijst: usdPairs.length, metDataVoor2019_11_15: metData, naamkaartNietExplicietToegepast: log.kaartNietExpliciet.sort() };
  }

  // Bitstamp
  {
    const markten = await api('bitstamp', '/api/v2/markets/');
    // Bitstamp noemt ook perpetuals (btcusd-perp) in dezelfde lijst; die zijn geen spot en vallen af.
    const usd = (markten ?? []).filter(m => m.counter_currency === 'USD' && !/perp/i.test(m.market_symbol));
    const bases = new Set(usd.map(m => m.base_currency));
    let metData = 0;
    for (const m of usd) {
      const ruweBase = String(m.base_currency).toUpperCase();
      const base = TIJD_ALIAS[ruweBase] ?? ruweBase;
      if (!basisKomtInAanmerking(base, bases, false)) { log.afgewezenBases.push(`bitstamp:${base}`); continue; }
      alias('bitstamp', ruweBase, base);
      const rijen = base === 'BTC' ? btcUsdRuw : await bitstampCandles(m.market_symbol, TIJD_CAP_MS);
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
      const ruweBase = String(p.base_currency).toUpperCase();
      const base = TIJD_ALIAS[ruweBase] ?? ruweBase;
      if (!basisKomtInAanmerking(base, bases, false)) { log.afgewezenBases.push(`coinbase:${base}`); continue; }
      alias('coinbase', ruweBase, base);
      const rijen = await coinbaseCandles(p.id, TIJD_CAP_MS);
      if (rijen.length === 0) continue;
      metData++;
      reeksen.push({ coin: base, bron: 'coinbase', paar: p.id, noteringsmunt: 'USD', afgeleid: false, ruw: rijen });
    }
    log.bronnen.coinbase = { usdProducten: usd.length, metDataVoor2019_11_15: metData };
  }

  console.log(`[tijd] ${reeksen.length} ruwe reeksen van ${new Set(reeksen.map(r => r.coin)).size} coins. Binance-controle...`);
  console.log(`[tijd] via een alias samengevoegd: ${[...log.aliassen].sort().join(', ') || 'geen'}`);

  // Per coin: wat is er schoon?
  const perCoin = new Map();
  for (const r of reeksen) { if (!perCoin.has(r.coin)) perCoin.set(r.coin, []); perCoin.get(r.coin).push(r); }
  const coins = [];
  const uitgesloten = [];
  const primaireReeksen = [];
  const tegenspraak = [];

  for (const [coin, lijst] of [...perCoin.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    if (TIJD_UITSLUITEN[coin]) { uitgesloten.push({ coin, reden: TIJD_UITSLUITEN[coin], reeksen: lijst.map(r => ({ bron: r.bron, paar: r.paar })) }); continue; }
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
    const lid = { in148: zitIn(IN148, coin), in57: zitIn(KLIMAAT, coin), inHoldout: zitIn(HOLDOUT, coin), inHoldoutBekeken: zitIn(HOLDOUT_ALLES, coin) };
    // Een coin uit een gemeten lijst heeft per definitie een Binance-USDT-paar. Zegt de controle "nooit", dan
    // ontbreekt er een naam in BINANCE_NAMEN en zou de coin onterecht tot 2019 schoon heten.
    const strijd = tijdTegenspraak(coin, eerste === null ? null : dag(eerste));
    if (strijd) tegenspraak.push(strijd);
    coins.push({
      coin,
      ...lid,
      binanceEersteUsdtCandle: eerste === null ? null : dag(eerste),
      schoonBereik: { van: dag(primair._candles[0].tijd), tot: dag(primair._candles.at(-1).tijd) },
      reden: eerste === null ? 'nooit een Binance-USDT-paar: tot de tijdkluis-grens schoon' : 'afgekapt op de dag voor de eerste Binance-USDT-candle (of de tijdkluis-grens als die eerder ligt)',
      primair: { bron: primair.bron, paar: primair.paar, bestand: primair.bestand },
      reeksen: reeksInfo.map(({ _candles, ...x }) => x).sort((a, b) => `${a.bron} ${a.paar}`.localeCompare(`${b.bron} ${b.paar}`)),
      vergelijkingMetPrimair: vergelijking,
    });
  }

  if (tegenspraak.length) throw new Error(`Tijdkluis: de Binance-controle mist iets, vul BINANCE_NAMEN aan. ${tegenspraak.join('; ')}`);
  const tabel = perJaarTabel(primaireReeksen);
  const som = {
    reeksenBewaard: coins.reduce((s, c) => s + c.reeksen.filter(x => x.bewaard).length, 0),
    coinsBewaard: coins.length,
    gatenTotaal: coins.reduce((s, c) => s + c.reeksen.filter(x => x.bewaard).reduce((t, x) => t + x.kwaliteit.gaten.length, 0), 0),
    sprongenTotaal: coins.reduce((s, c) => s + c.reeksen.filter(x => x.bewaard).reduce((t, x) => t + x.kwaliteit.sprongen.length, 0), 0),
  };
  return { gedaan: true, ...som, btcUsdReferentie: log.btcUsdReferentie, bronnenLog: log.bronnen, aliassen: [...log.aliassen].sort(), afgewezenBasesOpFilter: [...new Set(log.afgewezenBases)].sort(), uitgesloten, ...tabel, coins };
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
  // Harde controle tegen de lijsten die echt gemeten zijn: zo'n coin hoort hier nooit te komen. Gebeurt het toch,
  // dan mist de Binance-controle iets en is de coinkluis niet schoon.
  const fout = teHalen.filter(k => coinTegenspraak(k.coin)).map(k => `${k.bron}:${k.coin}`);
  if (fout.length) throw new Error(`Coinkluis: deze kandidaten staan (onder een van hun namen) in de 148, de 57, de holdout of ZELFDE_COIN: ${fout.join(', ')}`);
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
      reeksen: reeksen.map(({ _candles, ...x }) => x).sort((a, b) => `${a.bron} ${a.paar}`.localeCompare(`${b.bron} ${b.paar}`)),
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
      opDataDetails: [...afgewezenOpData].sort((a, b) => `${a.bron} ${a.coin}`.localeCompare(`${b.bron} ${b.coin}`)),
    },
    ...tabel, coins,
  };
}

// ---------- hoofdprogramma ----------

const start = Date.now();
const [tijd, coin] = await Promise.all([tijdkluis(), coinkluis()]);
// Pas schrijven als beide delen klaar zijn en er geen padbotsing was.
// Een mislukt eerste venster laat een reeks leeg lijken. Dat mag alleen met een reden in deze lijst ('bron:paar' -> reden).
const EERSTE_VENSTER_TOEGESTAAN = {};
const onverklaard = eersteVensterMislukt.filter(x => !(`${x.bron}:${x.paar}` in EERSTE_VENSTER_TOEGESTAAN));
if (onverklaard.length) throw new Error(`Eerste venster mislukt zonder verklaring: ${onverklaard.map(x => `${x.bron}:${x.paar}`).join(', ')}. Zie mislukteVerzoeken; zet een bekende uitzondering met reden in EERSTE_VENSTER_TOEGESTAAN.`);
if (uitBezet()) {
  // Alleen met --overschrijf, en alleen een map die zelf een kluis is (met _manifest.json): --uit=. mag nooit
  // een willekeurige map verplaatsen.
  if (!args.overschrijf) throw new Error(`${UIT} is tijdens de run gevuld; zonder --overschrijf wordt er niets opzij gezet of geschreven.`);
  if (!existsSync(MANIFEST)) throw new Error(`${UIT} bevat bestanden maar geen _manifest.json: dat is geen kluis, dus die map wordt niet verplaatst.`);
  const opzij = `${UIT}.oud-${new Date().toISOString().replace(/[:.]/g, '-')}`;
  renameSync(UIT, opzij);
  console.log(`Bestaande map opzij gezet als ${opzij}`);
}
mkdirSync(UIT, { recursive: true });
schrijfAlles();

const perBron = lijst => lijst.reduce((o, x) => { o[x.bron] = (o[x.bron] ?? 0) + 1; return o; }, {});
const opVolgorde = (a, b) => `${a.bron} ${a.url ?? a.paar} ${a.reden ?? ''}`.localeCompare(`${b.bron} ${b.url ?? b.paar} ${b.reden ?? ''}`);
// Geen tijdstip in het manifest: dan geeft dezelfde inhoud dezelfde hash. Het tijdstip staat in het log.
console.log(`Gemaakt op ${new Date().toISOString()}`);
const manifest = {
  omschrijving: 'Kluis met dagcandles die nog nooit in een Kader-meting zaten. Rekenen op deze data is verboden tot de eindtoets, zie docs/kluis-data.md.',
  einddatum: EINDDATUM,
  tijdkluisGrens: dag(TIJD_CAP_MS),
  scriptVersie: 6,
  scriptSha256: SCRIPT_SHA256,
  afgeleidMethode: 'Series met afgeleidViaBtcUsd=true zijn BTC-genoteerde Poloniex-paren omgerekend met Bitstamp BTC/USD van dezelfde dag: open en slot met het BTC/USD-open en -slot; high en low met het gemiddelde van BTC/USD-open en -slot (begrensd zodat high niet onder open/slot en low niet erboven ligt); omzet in USD met dat gemiddelde. High en low zijn dus een benadering, geen echte dagrange in USD.',
  methodeBeperkingen: [
    'Alle lijsten van paren (Poloniex, Bitfinex, Bitstamp, Coinbase, OKX, KuCoin, Gate) zijn de huidige lijsten. Coins die van een beurs verdwenen zijn staan er niet in: overlevingsbias in beide delen.',
    'Het omzetfilter van de coinkluis (mediaan over de hele periode) kijkt ook naar de toekomst van elke reeks, zoals bij de holdout.',
    'De Binance-controle gebruikt BINANCE_NAMEN in het script; een coin die onder een naam stond die daar ontbreekt kan onterecht schoon lijken. Daarom stopt de run als een coin uit de 148, de 57 of de holdout als nooit-Binance uitkomt.',
    'Poloniex-paren tegen BTC vallen weg op dagen zonder Bitstamp BTC/USD-candle (per reeks: kwaliteit.dagenWeggevallenZonderBtcUsd); er is geen terugvalbron.',
  ],
  filters: { minimaalCandlesCoinkluis: MIN_CANDLES, minimaleMedianeDagomzetUsd: MIN_MEDIANE_OMZET, minimaalSchoonDeelTijdkluis: MIN_TIJD_CANDLES, knipregel: 'gat van meer dan 3 dagen, of open buiten 0,2 tot 5 keer het vorige slot (docs/algoritme-plan.md 6a); er is niets gerepareerd of geknipt in de bestanden, alleen geteld' },
  gemetenLijsten,
  mislukteVerzoekenPerBron: perBron(mislukt),
  mislukteVerzoeken: [...mislukt].sort(opVolgorde),
  eersteVensterMisluktPerBron: perBron(eersteVensterMislukt),
  eersteVensterMislukt: [...eersteVensterMislukt].sort(opVolgorde),
  tijd, coin,
  bestanden: Object.fromEntries(Object.entries(bestanden).sort((a, b) => a[0].localeCompare(b[0]))),
};
const manifestTekst = JSON.stringify(manifest, null, 1);
writeFileSync(MANIFEST, manifestTekst);

const minuten = ((Date.now() - start) / 60000).toFixed(1);
console.log(`\nKlaar in ${minuten} min. ${Object.keys(bestanden).length} bestanden in ${UIT}.`);
console.log(`sha256 van _manifest.json: ${sha(Buffer.from(manifestTekst))} (leg dit buiten data/ vast, zie docs/kluis-data.md)`);
console.log(`Tijdkluis: ${tijd.coinsBewaard} coins, ${tijd.reeksenBewaard} reeksen, ${tijd.gatenTotaal} gaten, ${tijd.sprongenTotaal} sprongen. Eerste dag met 20+ coins: ${tijd.eersteDagMetMinstens20Coins}.`);
console.log(`Coinkluis: ${coin.coinsBewaard} coins, ${coin.reeksenBewaard} reeksen, ${coin.gatenTotaal} gaten, ${coin.sprongenTotaal} sprongen. Eerste dag met 20+ coins: ${coin.eersteDagMetMinstens20Coins}.`);
if (manifest.mislukteVerzoeken.length) console.log(`Let op: ${manifest.mislukteVerzoeken.length} verzoeken mislukten (per bron ${JSON.stringify(manifest.mislukteVerzoekenPerBron)}), eerste venster mislukt per bron ${JSON.stringify(manifest.eersteVensterMisluktPerBron)} (zie manifest).`);
