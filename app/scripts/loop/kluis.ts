// De kluisrun van de verbeterloop (docs/algoritme-loop-plan.md, paragraaf 10, 10a en 11).
//
// De kluis gaat precies één keer open. Er zijn nul finalisten (paragraaf 9), dus volgens paragraaf 10
// draaien op de kluis alleen: de kampioen (het mandje, regel C), Nu, BTC houden en BTC boven EMA200.
// Dit script kent daarom geen finalisten: het heeft er geen optie voor en laadt geen baanbestand. Het
// leidt af dat er geen finalisten zijn (geen uitslagbestand met uitkomst kandidaat of bewezen aan de
// top) en weigert anders; dan hoort er een nieuw script met een eigen commit te komen.
//
// Gebruik (vanuit app/), altijd met codegeneratie uit tekst uitgeschakeld:
//   node --disallow-code-generation-from-strings --import tsx scripts/loop/kluis.ts vooraf --kluis <map>
//       alles vóór het slot (zie hieronder, stap 1 tot en met 4), zonder slot en zonder pogingbestand.
//       Er wordt niets geschreven. Uit de kluis worden alleen bestanden gehasht (contract paragraaf 10
//       punt 2: hashcontrole is geen opening); er wordt geen reeksbestand als candles ingelezen.
//   node --disallow-code-generation-from-strings --import tsx scripts/loop/kluis.ts run --kluis <map>
//       DE kluisrun (echt): manifest-hash vast, uitslag naar scripts/loop/kluis-uitslag/kluis.json.
//   node ... scripts/loop/kluis.ts run --kluis <map> --test --manifest-sha <64 hex> --uit <map> --slotmap <map>
//       --logboek <bestand> [--vast <bestand>] [--worktrees <bestand>] [--haak <haak>] [--zonder-reproductie]
//       een TOETS op een zelfgemaakte kluis: de uitslag heet kluis-TEST.json, staat buiten de repo en
//       heeft soort "TEST". Alleen voor nagemaakte mappen met verzonnen prijzen; een map met een bestand
//       van de echte kluis wordt geweigerd. De echte stand weigert elke testoptie.
//
// Volgorde van een run (paragraaf 10 punt 2 en 10a; wijziging V1):
//   Vóór het slot en het pogingbestand (een fout kost geen poging en vraagt geen codefix):
//   1. de controles van controleerVooraf: codegeneratie uit, de bevriezing tegen de schijf, git, het
//      logboek aan de top (met de regels KLUIS-SCRIPT en KLUIS-CODEFIX), de loop gestopt, geen
//      finalisten, één opening (slot, pogingen, geen uitslag, ook niet in een andere worktree), vrije ruimte;
//   2. de hoofddata tegen haar manifest (controleerData via laadHarnas), de tellingen tegen de bevriezing;
//   3. de zeven bevroren reeksen bit voor bit (kampioen, Nu, BTC houden en BTC boven EMA200 op de hoofdset,
//      plus de holdoutreeksen van de kampioen);
//   4. de SHA-256 van _manifest.json en van elk reeksbestand tegen het manifest (geen ontbrekend en geen
//      extra bestand), de vaste aantallen, de primaire paden en de 75 bestandshashes; alleen hashen.
//   Daarna:
//   5. het slot van deze poging (bestand met `wx`, in de gedeelde git-map) en direct daarna het
//      uitvoerbestand van deze poging; vanaf hier gaat alle uitvoer ook daarheen;
//   6. de hashes van stap 4 opnieuw, geprint vóór enige andere regel over de inhoud; een afwijking:
//      ongeldig, stop;
//   7. de kluisbestanden lezen volgens REGELS_VOORAF, de kwaliteitstellingen van het manifest
//      naspelen; naar buiten gaan alleen aantallen;
//   8. rekenen in de stille stand (rekenStil van loop.ts): alleen de vaste namen van de stappen gaan
//      naar buiten, elke andere schrijfactie wordt onderschept, een fout geeft alleen stap en klasse;
//      na elke toets de controle op eindige getallen;
//   9. één schrijfactie: het uitslagbestand (eerst .tmp met fsync, dan onder zijn naam); pas daarna de
//      samenvatting met getallen. Een mislukte poging eindigt haar pogingbestand op een regel
//      "Technisch mislukt ...".
//
// Niets in de uitslag hangt af van de klok: geen Date.now(), geen tijdstip, geen rekentijd.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  appendFileSync, closeSync, existsSync, fsyncSync, linkSync, mkdirSync, openSync, readdirSync, readFileSync, statfsSync, statSync,
  unlinkSync, writeFileSync, writeSync,
} from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Candle } from '../../src/engine/types';
import type { Coin, Curve } from '../meting-algoritme';
import * as B from './beoordeel';
import {
  BEVROREN, BEVROREN_REL, BOOTSTRAP, CONTRACT_REL, DataFout, ENGINE_REL, LOGBOEK_REL, MANIFEST, NODE_OPTIE, TAK_PATROON, UITSLAG_REL,
  bevriesTelling, bootstrapAantal, bouwMarkt, bullDagen, codegeneratieUit, coinVan, contractOpen, controleerLogboek,
  controleerReproductie, eindTellingen, ijklijnen, kampioen, laadHarnas, laadSets, leesLogboek, nu, reeksSha, rekenStil,
  schijfHashes, setUitRuw, simuleer, verborgenBestanden, werkmapStatus,
} from './loop';
import type { Bevroren, Markt } from './loop';

const HIER = dirname(fileURLToPath(import.meta.url));
const REPO = join(HIER, '..', '..', '..');
const DAG_MS = 86_400_000;
const datumVan = (t: number) => new Date(t).toISOString().slice(0, 10);
const sha256 = (buf: Buffer | string) => createHash('sha256').update(buf).digest('hex');

// --- de besluiten die vóór het openen vastliggen (orchestrator, 1 dec 2026) ------------------------

export const REGELS_VOORAF: readonly string[] = Object.freeze([
  'R1. Candles worden gebruikt zoals ze in de bestanden staan (contract 10a). Het script verandert geen enkele prijs en vult niets in.',
  'R2. Een candle waarvan open, high, low of close geen eindig getal is of niet groter dan 0, telt als een ontbrekende dag: hij wordt niet aan het harnas gegeven. Het harnas behandelt dat mechanisch als een gat (stukken() met de ondergrens van 400 candles en de reparatie). Dit geldt voor candles t/m tot van de toets; candles na tot worden niet gebruikt en niet beoordeeld.',
  'R3. Een candle met eindige prijzen groter dan 0 die volgens de formule van het ophaalscript "ongeldig" is (bijvoorbeeld high onder het slot), blijft staan zoals hij is, net als het bevroren harnas met de hoofddata doet.',
  'R4. Een volume dat null of geen eindig getal is, wordt gelezen als 0 (zo telt het ophaalscript "dagen zonder volume", en zo rekent het harnas er rekenkundig mee). Een negatief volume: de run stopt.',
  'R5. Het script print en bewaart per primaire reeks, alleen als AANTAL: de candles die door R2 zijn weggelaten, de candles van R3, en de candles met volume 0 of R4, uitgesplitst naar "t/m tot" en "binnen de periode". Geen datum en geen prijs vóór het uitslagbestand; in het uitslagbestand mogen de datums van de door R2 weggelaten candles staan.',
  'R6. Elke andere afwijking van het verwachte formaat laat de run stoppen vóór het rekenen (technisch mislukt), zonder prijs of uitslaggetal in de melding.',
]);

// --- vaste gegevens uit het contract en docs/kluis-data.md (commit d38dfa9) -------------------------

// Contract 10a, "De data": de SHA-256 van _manifest.json en het aantal reeksbestanden en coins.
export const KLUIS_MANIFEST_SHA256 = 'e45cf8d2af93ea606df5cd729caca6ae71f6ea936c6744fff30b5115799bdc01';
export const KLUIS_REEKSBESTANDEN = 75;
export const KLUIS_COINS = Object.freeze({ tijd: 24, coin: 23 });

// docs/kluis-data.md, "Bijlage: alle bestanden met hun SHA-256" (75 regels, letterlijk overgenomen).
export const KLUIS_BESTAND_HASHES: Readonly<Record<string, string>> = Object.freeze({
  "coin/gate/BRETT__BRETT_USDT.json": "ea2cee9041cb095adc0e337f67b1bfb86d1b276887ba13028b2f6320f8433c3c",
  "coin/gate/DEEP__DEEP_USDT.json": "d1c15ccebe29a55ae594ca34d468c860e8c52e0d2dd2dfc7500ca1127e777aef",
  "coin/gate/DOG__DOG_USDT.json": "ae5f1ab54ab5ad0950160f600e5a9aa1946a35c0e0640494084cb73bb85574dd",
  "coin/gate/FARTCOIN__FARTCOIN_USDT.json": "286be38755ab59661d30d6a6a3717d9d0cb5c61660b823d0e030372ef6b10b9d",
  "coin/gate/GRASS__GRASS_USDT.json": "bb881a929a9c60bfc23af798f918291cf2ef2fc33278f2b24fa97160a3665ed6",
  "coin/gate/GT__GT_USDT.json": "2dadfa8eafaf72be9883b5c13609da844b83d8ff6dc283e0b69d62553298d80f",
  "coin/gate/H__H_USDT.json": "7999022c39d767175f24ebf8a7a1c03dbddc3473ac6d670d70d07a2708e5b906",
  "coin/gate/KAS__KAS_USDT.json": "13078975ed40d1dce67f3e786d6be5f359eaca37f35ffabf16c5c204ab8b2620",
  "coin/gate/MOG__MOG_USDT.json": "004162e31b16a85cd541a502707dfb3fcfea90190ef4f56c2e14a30d5e8b3e69",
  "coin/gate/MOODENG__MOODENG_USDT.json": "b0d2d74c9d020efcea81d651d753cedb38d6daccad0eef7842510036b0731ddd",
  "coin/gate/PI__PI_USDT.json": "2616df31650cd1e4e5d3f35f7bbd03dea2428aed20abfdd76ea549c7b41c2e6a",
  "coin/gate/POPCAT__POPCAT_USDT.json": "5e655f35aefdf75d499d427c67d6cecf20cda24b85b837661ed8f39658749be2",
  "coin/gate/RATS__RATS_USDT.json": "b05757d0126d8b35500f804fb701b545fc8a4027b757e1cc0a8093f4dbc51fd4",
  "coin/gate/SAFE__SAFE_USDT.json": "5b96691641d03975e411070ce9790f6641412e94b1095f3314307422c4db797d",
  "coin/gate/SPX__SPX_USDT.json": "f38ff3c11f4708cfbe34205a8e76b168ce3738740f8fa9543d251893a7e47978",
  "coin/kucoin/FARTCOIN__FARTCOIN-USDT.json": "ac7761e67d47094667eae530b5adcab5381cff4d82e3d92310a2ee4c5a212d98",
  "coin/kucoin/KAS__KAS-USDT.json": "f7566f36f53b63b8bf607c1e4e1cfbd29ef273c0720add6c38b26cf66fe54760",
  "coin/kucoin/KCS__KCS-USDT.json": "91cb3248486755aed84ca18b99269fa1a1af0ecd7ddeb043e65cfe77c5827633",
  "coin/okx/ATH__ATH-USDT.json": "c3c330a6111a5b24eb21a19769b8a6d6ca959dd61f1e463b0b9e12b6ede6865b",
  "coin/okx/CORE__CORE-USDT.json": "ba369604170d7eac3318ddc983d5e1b645f0b078932cf56ac0ea0febde375ff9",
  "coin/okx/CRO__CRO-USDT.json": "bd5b31707e14cc29024ab0b3f3267583ad331317a137662ce52636e737eb1a12",
  "coin/okx/CSPR__CSPR-USDT.json": "b9168624dbc985abcb8a7bc171104c85939881224d50ea3e1d3e010feed1928b",
  "coin/okx/MERL__MERL-USDT.json": "ed6f302c93626d116791659c39f929c33fa9f81c9956b6b10bc26d28abdcbd5a",
  "coin/okx/MEW__MEW-USDT.json": "39c68f9fefbcac3e5ae0623e08b86247a63de7f1877daaf8653a72c85826c32a",
  "coin/okx/MOODENG__MOODENG-USDT.json": "d23714fc09f1cf8c48dba84926f6cfc5703f2432628ad05a98e87eeb51ba8d50",
  "coin/okx/OKB__OKB-USDT.json": "48adcae48c4eab15e3106cc40e9634614d17523b66673a9e964cdd9d02802aa4",
  "coin/okx/PI__PI-USDT.json": "7aea4b6d52a67bc2514510295e5d5cf0d4903bc6db2513b416f9d0caf4e2b755",
  "tijd/bitfinex/BTC__BTCUSD.json": "a557b61fa12d5d3c9ec7c20b29ea3eef4b0166876a09313aef440626f3efe0db",
  "tijd/bitfinex/DASH__DSHUSD.json": "89956c069a90f861a8aa3c8d3c79160cdcea1f0cda1ad43ec1ce9fc42c761fe2",
  "tijd/bitfinex/ETC__ETCUSD.json": "27a3806fcf5734029b9a831ba14aa85a042c88036121d6d1e97b5cc3728d61fd",
  "tijd/bitfinex/ETH__ETHUSD.json": "d0dc0705d9479921d57eac786ce416080cc8f2d7fb8e670b9ee7a5c13ef5c12f",
  "tijd/bitfinex/IOTA__IOTUSD.json": "a87ae25dc2c8892840cf974be06c18444e2d57113a469c8f9ee072e96f3ad428",
  "tijd/bitfinex/LEO__LEOUSD.json": "b5a1b99a2177df0d65c271043ecfc1fad835d2bf02c88ff39428af8354627481",
  "tijd/bitfinex/LTC__LTCUSD.json": "2a5ed509ef3ba42d77cfe7743f02dc3693245f719b50a79b7c0444fcf303cc0f",
  "tijd/bitfinex/PNK__PNKUSD.json": "dbc69cf08bd2f069e563c3c3b11b050542fcf6211dd27d3c819984a181b44990",
  "tijd/bitfinex/TRX__TRXUSD.json": "25eb24be615217d06c917d19b1719052d792be555b18c03d889706a36b234b46",
  "tijd/bitfinex/XMR__XMRUSD.json": "71134e486c3999ba990534f075f51762625544a0731382700211adee125efe85",
  "tijd/bitfinex/XRP__XRPUSD.json": "68be91ae75fa034dee915d06259cf04eda366a84f3878a52ae947543c98a442a",
  "tijd/bitfinex/ZEC__ZECUSD.json": "22e130dd04eb82458b60c40e55e21c53588744cbd0f8f38e81f1c3f66b102364",
  "tijd/bitstamp/BTC__btcusd.json": "1b3b5cf27e42f5e1695d24b0e380dc11669ed66dbe06ccacfcca0382600f7464",
  "tijd/bitstamp/LTC__ltcusd.json": "ad207c463337d956e0cf240e486dbd8e146e2135f5230df9dcc1287855cdf200",
  "tijd/bitstamp/XRP__xrpusd.json": "9cc6389caed5f32ba2dd0db965e2da81be5e9c7494444feff9ccec8c907acd90",
  "tijd/coinbase/BTC__BTC-USD.json": "748b3688e6df56717a3584525308e659297c55e51c08d086a067253315de2a8f",
  "tijd/coinbase/ETH__ETH-USD.json": "112f92d2739de0f586719223e9c1e537949fe9941b4fedaa0dff37039a816956",
  "tijd/coinbase/LTC__LTC-USD.json": "9bc10bba13f4794629beb76dd7a24471d3eb24058a892fa87b219cf3e0de6a45",
  "tijd/coinbase/REP__REP-USD.json": "990d7c7f482127968476225f5502b7662b6d8a1d06c3e65c51cb764bd450b8a1",
  "tijd/coinbase/ZRX__ZRX-USD.json": "de31a7a85557542af14088bdace7883efaf762a4309386349081241518433bed",
  "tijd/poloniex/BAT__BAT_USDT.json": "da045e794e5d222d35fd023eaf8789218ff2055b61bc8022dc4c573af16860c2",
  "tijd/poloniex/BCH__BCH_USDT.json": "3ef7eaca3d8d35a2706a45b27cfcd86d114307d8911d83b203f4f756ea2d4466",
  "tijd/poloniex/BNT__BNT_USDT.json": "650cbceb9003a6f6ace3e068fc3d89817dee51bd7029ebc4a263a5fefd8cfc6e",
  "tijd/poloniex/BTC__BTC_USDT.json": "f6aee8be7c1ed6f3e64ed6291fea0c5e9252c2ec26b1916f8be3bfd5e1766604",
  "tijd/poloniex/DASH__DASH_BTC.json": "1287c0c5d990dcfb806cd7401e5fccf97207215c82eb463c6e1f3ec663444d49",
  "tijd/poloniex/DASH__DASH_USDT.json": "87f577843d5a037ca76f3471abf2634527c3b6a8c6fe63fd2a4198f40292f095",
  "tijd/poloniex/DOGE__DOGE_BTC.json": "420fca310ebed9607fde62caf80e54ccbf7857d1fe63f287c69331ec29f488f8",
  "tijd/poloniex/DOGE__DOGE_USDT.json": "6c993dd0b931e585347f6805ce7ba23f59d5b329a6b592fe59024ce0031ecddc",
  "tijd/poloniex/ETC__ETC_BTC.json": "2f13f40184e23b076bc016433a0e2d9604a73ca724c9b60302a1bd2cb00a6a27",
  "tijd/poloniex/ETC__ETC_USDT.json": "ce8f177b81e754fdaa15403c54e2d940f5efb2a2d4115f819dcb67bb96d61d38",
  "tijd/poloniex/ETH__ETH_BTC.json": "b830662c03fdcb42a9928f1928a447529c7ae590ef0321956c9894154f3a87b4",
  "tijd/poloniex/ETH__ETH_USDT.json": "1d39d578b462130b240c1b3f1e9707d51005d9f003173f9e745c5ebd7c2be34b",
  "tijd/poloniex/KNC__KNC_USDT.json": "932994071738d947ce073b76a61bd439521fa564b6655286ae5b8c1434237a54",
  "tijd/poloniex/LSK__LSK_USDT.json": "c1e273eb23d5721acdec2f6b23d4c274cf8f8f62d37e02db01300ea08bd90f43",
  "tijd/poloniex/LTC__LTC_BTC.json": "1ea145bb4c99899c57e284906bf5922d2d305c9245b4cb3e5287afb6df4ee154",
  "tijd/poloniex/LTC__LTC_USDT.json": "89ba7e2e4d4709714f85533826e8f3a0d6a1e93d72d687f5fbe8a0090051ec25",
  "tijd/poloniex/MANA__MANA_USDT.json": "e64b887dde44811c13bf20715485d8458c4cf78b339f98cfd60db23508810bbc",
  "tijd/poloniex/SC__SC_USDT.json": "448152d92fa54bbdaf8ab49adf7fda2695e457976b640b735555fe8fa387bbad",
  "tijd/poloniex/SNT__SNT_USDT.json": "e036e411553192e63d7a17b4cfb49adb682c68f328d8a94b7705c275b9603def",
  "tijd/poloniex/XLM__XLM_BTC.json": "a8f821599eb514f3ba117ee3db9c3ddd06f541a27b4f668c08e735a65c7e15ae",
  "tijd/poloniex/XLM__XLM_USDT.json": "b276e0e16270a1c10370b4acefbe02e7a53f5c3c6e83a5e7b0f522925ca76158",
  "tijd/poloniex/XMR__XMR_BTC.json": "72c93a62c110da6ac0d5d6721f06c3c915b09f4fb5c3fbbc9043a6af35490a0e",
  "tijd/poloniex/XMR__XMR_USDT.json": "224c930cf1abcdfd856cffb246acecd9b49c6dfe90c86163dbc547ec3c5efef5",
  "tijd/poloniex/XRP__XRP_BTC.json": "ba3d9aa787cb9bc9fe61f611a427f28f68c566df817e62561595ad741b04a2d0",
  "tijd/poloniex/XRP__XRP_USDT.json": "14dfc757ab3a6bb4c58ec0d771982ed4dc9e5923ef5c7f23a5983e6db4348029",
  "tijd/poloniex/ZEC__ZEC_BTC.json": "71ce6024e3e24538eb41e38f2cc1614b98a71b6dd0a5d92b26b6bca821670a5b",
  "tijd/poloniex/ZEC__ZEC_USDT.json": "63d6224e1437ce7f95196f334f00c0c776ba2ba92f264bfcd136a2875fd5b65d",
  "tijd/poloniex/ZRX__ZRX_USDT.json": "36577f22d2f9b658e22b29d44c7c1e91712714da6248b3a597740bb801ce9ff0",
});

// De primaire reeks per coin, afgeleid uit docs/kluis-data.md: deel tijd uit de kolom "Primaire reeks"
// van de tabel "Schoon bereik per coin" (bron en paar), deel coin uit de kolom "Primair" van "De coinlijst,
// naam voor naam" (de bron; die coin heeft in de bijlage precies één bestand bij die bron). Het pad volgt
// de regel van het ophaalscript: <deel>/<bron>/<COIN>__<paar met elk teken buiten [A-Za-z0-9_-] als _>.json.
export const PRIMAIR_VERWACHT = Object.freeze({
  tijd: Object.freeze([
    'tijd/poloniex/BAT__BAT_USDT.json', 'tijd/poloniex/BCH__BCH_USDT.json', 'tijd/poloniex/BNT__BNT_USDT.json', 'tijd/bitstamp/BTC__btcusd.json',
    'tijd/poloniex/DASH__DASH_BTC.json', 'tijd/poloniex/DOGE__DOGE_BTC.json', 'tijd/poloniex/ETC__ETC_BTC.json', 'tijd/poloniex/ETH__ETH_USDT.json',
    'tijd/bitfinex/IOTA__IOTUSD.json', 'tijd/poloniex/KNC__KNC_USDT.json', 'tijd/bitfinex/LEO__LEOUSD.json', 'tijd/poloniex/LSK__LSK_USDT.json',
    'tijd/bitfinex/LTC__LTCUSD.json', 'tijd/poloniex/MANA__MANA_USDT.json', 'tijd/bitfinex/PNK__PNKUSD.json', 'tijd/coinbase/REP__REP-USD.json',
    'tijd/poloniex/SC__SC_USDT.json', 'tijd/poloniex/SNT__SNT_USDT.json', 'tijd/bitfinex/TRX__TRXUSD.json', 'tijd/poloniex/XLM__XLM_BTC.json',
    'tijd/poloniex/XMR__XMR_BTC.json', 'tijd/poloniex/XRP__XRP_BTC.json', 'tijd/poloniex/ZEC__ZEC_USDT.json', 'tijd/poloniex/ZRX__ZRX_USDT.json',
  ]),
  coin: Object.freeze([
    'coin/okx/ATH__ATH-USDT.json', 'coin/gate/BRETT__BRETT_USDT.json', 'coin/okx/CORE__CORE-USDT.json', 'coin/okx/CRO__CRO-USDT.json',
    'coin/okx/CSPR__CSPR-USDT.json', 'coin/gate/DEEP__DEEP_USDT.json', 'coin/gate/DOG__DOG_USDT.json', 'coin/gate/FARTCOIN__FARTCOIN_USDT.json',
    'coin/gate/GRASS__GRASS_USDT.json', 'coin/gate/GT__GT_USDT.json', 'coin/gate/H__H_USDT.json', 'coin/gate/KAS__KAS_USDT.json',
    'coin/kucoin/KCS__KCS-USDT.json', 'coin/okx/MERL__MERL-USDT.json', 'coin/okx/MEW__MEW-USDT.json', 'coin/gate/MOG__MOG_USDT.json',
    'coin/gate/MOODENG__MOODENG_USDT.json', 'coin/okx/OKB__OKB-USDT.json', 'coin/okx/PI__PI-USDT.json', 'coin/gate/POPCAT__POPCAT_USDT.json',
    'coin/gate/RATS__RATS_USDT.json', 'coin/gate/SAFE__SAFE_USDT.json', 'coin/gate/SPX__SPX_USDT.json',
  ]),
});

// Wat de echte stand altijd eist. Een toets kan met --vast eigen waarden opgeven (dan draait dezelfde
// code); de echte stand kent die optie niet.
export interface Vast {
  reeksbestanden: number; coins: { tijd: number; coin: number };
  primair: { tijd: readonly string[]; coin: readonly string[] }; bestandHashes: Readonly<Record<string, string>>;
}
export const ECHT_VAST: Vast = Object.freeze({ reeksbestanden: KLUIS_REEKSBESTANDEN, coins: KLUIS_COINS, primair: PRIMAIR_VERWACHT, bestandHashes: KLUIS_BESTAND_HASHES });

// Contract 10a, tijdkluis-toets en coinkluis-toets: periode (eerste en laatste dag, aantal dagen).
export interface Periode { readonly naam: string; readonly deel: 'tijd' | 'coin'; readonly van: string; readonly tot: string; readonly dagen: number }
export const TIJD: Periode = Object.freeze({ naam: 'tijdkluis-toets', deel: 'tijd', van: '2014-05-19', tot: '2017-08-16', dagen: 1186 });
export const COIN: Periode = Object.freeze({ naam: 'coinkluis-toets', deel: 'coin', van: '2024-12-08', tot: '2026-11-29', dagen: 722 });

// Contract paragraaf 11, "Verliest van BTC houden": 5 procentpunt (paragraaf 13, "Vergelijkbare terugval").
export const TERUGVAL_MARGE = 0.05;

export const KLUIS_UITSLAG = join(HIER, 'kluis-uitslag');
export const KLUIS_UITSLAG_REL = 'app/scripts/loop/kluis-uitslag';
const SCRIPT_REL = 'app/scripts/loop/kluis.ts';
const TOETS_REL = 'app/scripts/loop/kluis.toets.ts';
export const SLOT_NAAM = 'kader-kluis-opening';
export const MIN_VRIJ = 200 * 1024 * 1024;

// De lezingen die dit script neemt waar het contract een definitie openlaat (zie het rapport).
export const LEZINGEN: readonly string[] = Object.freeze([
  'CAGR: zoals uitslag() in meting-algoritme.ts (het harnas): (V(laatste dag) / V(eerste dag))^(365 / kalenderdagen tussen de eerste en de laatste dag) - 1, met V(eerste dag) = 1 (alleen kas). Tijdkluis: 1185 kalenderdagen, coinkluis: 721.',
  'Maximale terugval: zoals terugval() in beoordeel.ts en uitslag(): op het slotvermogen, met de lopende piek vanaf de eerste dag van de periode.',
  'Verliest van BTC houden (paragraaf 11): CAGR mandje < CAGR BTC houden EN terugval mandje <= terugval BTC houden + 0,05 (terugvallen negatief; "niet meer dan 5 procentpunt minder diep"; precies op de grens van 5 procentpunt telt als verliest), in drijvende komma zoals eis e. Een niet-eindige invoer is een fout, geen oordeel.',
  'Beter dan Nu (paragraaf 11 rij 3): het gemiddelde van g_mandje(t) - g_Nu(t) over de dagen met een g van de tijdkluis-toets is groter dan 0 (hoofdgetal() van beoordeel.ts).',
  'Bull-dag t: btcBoven200(datum[t-1]) van de Markt van de toets (bullDagen() van loop.ts); tijdkluis op BTC van de kluis, coinkluis op BTC van de hoofdset.',
  'Breedte tijdkluis: bouwMarkt(BTC van de kluis, { breedte: de primaire reeksen van alle coins van het deel tijd t/m 2017-08-16 (BTC inbegrepen, zoals de 57 BTC bevatten), breedteVervaltOnder20: true }). De breedte-eis moet op alle 1186 dagen vervallen (coinkluis: op 0 dagen), anders stopt het rekenen.',
  'Datums: tijdkluis de dagen met een candle in de primaire BTC-reeks van de kluis van 2014-05-19 t/m 2017-08-16; coinkluis de datums van de hoofdset (de BTC-dagen waarop de poort bekend is) van 2024-12-08 t/m 2026-11-29. Elk moet precies het aantal dagen van 10a hebben (1186 en 722), anders stopt het script.',
  'Coins per dag: het aantal coins (symbool vóór #) dat op die dag van de periode een candle heeft, na stukken() en in de primaire reeksen t/m de einddatum; alleen gepubliceerd, beslist niets.',
  'Trades van de ijklijnen: het aantal dat eenMunt() teruggeeft (de helft van het aantal wissels, naar boven afgerond).',
  'De blokbootstrap op de kluis (mandje min Nu en mandje min BTC houden, beide toetsen) en de hele coinkluis-toets zijn ter informatie en beslissen niets: er zijn geen finalisten, dus paragraaf 10 punt 3 wordt nergens toegepast; het eindoordeel (paragraaf 11) komt alleen uit de tijdkluis-toets.',
  'Vóór het slot (vooraf en het begin van run): de controles van git, bevriezing, logboek, finalisten en opening, de hoofddata en haar tellingen, de reproductie van de bevroren reeksen, en de SHA-256 van het manifest en van elk reeksbestand (tegen het manifest en de 75 vaste hashes). Volgens paragraaf 10 punt 2 is hashcontrole geen opening; er wordt in deze fase geen reeksbestand als candles ingelezen. Een fout hier is een weigering zonder slot, zonder pogingbestand en zonder poging. Na het slot worden de hashes opnieuw gecontroleerd en geprint; de reproductie niet opnieuw (hetzelfde proces).',
  'Een vermogen van precies 0 (of kleiner, of niet eindig) is een fout die het rekenen stopt (technisch mislukt), geen uitkomst.',
  'Een slot zonder gecommit pogingbestand (een opening die loopt of is afgebroken) blokkeert elke volgende poging. Het script beslist dan niets; de eigenaar wel.',
  'De kluisrun gebeurt alleen in de repo /home/thom/dev/Kader en zijn worktrees: het slot ligt in de gedeelde git-map en een uitslag wordt in de uitvoermap van elke worktree gezocht. Een losse kloon ziet het slot niet en is niet toegestaan.',
  'Een herhaling (poging N >= 2) vraagt aan de top de regel KLUIS-CODEFIX poging=<N> blob=<40 hex> toets=<40 hex> met de git-blobs van kluis.ts en kluis.toets.ts in HEAD (een regel zonder toets= is ongeldig) en een blob die verschilt van die van poging N-1; en voor elke eerdere poging een gecommit pogingbestand dat sinds de commit die het toevoegde nergens veranderd is, eindigt op een regel "Technisch mislukt ..." en geen geschreven uitslag meldt.',
]);

// --- kleine hulpfuncties ---------------------------------------------------------------------------

const gitIn = (cwd: string, args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 28 });
const git = (args: string[]) => gitIn(REPO, args).trim();
const gitMag = (args: string[]): string | null => { try { return gitIn(REPO, args); } catch { return null; } };
const binnen = (map: string, pad: string) => { const r = relative(resolve(map), resolve(pad)); return r === '' || (!r.startsWith('..') && !isAbsolute(r)); };
// JSON met gesorteerde sleutels: twee objecten zijn gelijk als hun inhoud gelijk is, los van de volgorde.
const canon = (x: unknown) => JSON.stringify(x, (_k, v: unknown) => (v && typeof v === 'object' && !Array.isArray(v)
  ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : v));
export const bestandsnaamVanPaar = (paar: string) => paar.replace(/[^A-Za-z0-9_-]/g, '_');

// --- de manifest- en hashcontrole (contract 10a, "De kluisrun controleert de SHA-256 ...") ----------

export interface KluisReeks { bron?: unknown; paar?: unknown; bewaard?: unknown; bestand?: unknown; kwaliteit?: Record<string, unknown> }
export interface KluisCoin { coin: string; primair: { bron: string; paar: string; bestand: string }; reeksen: KluisReeks[]; schoonBereik?: { van: unknown; tot: unknown } }
export interface KluisManifest {
  bestanden: Record<string, { sha256: string; bytes: number; n: number }>;
  tijd: { coins: KluisCoin[]; uitgesloten?: { coin: string }[] };
  coin: { coins: KluisCoin[]; uitgesloten?: { coin: string }[] };
}
export interface HashUitkomst { regels: string[]; fouten: string[]; manifestSha: string; manifest?: KluisManifest; bestanden: Record<string, string> }

function alleBestanden(map: string): string[] {
  const uit: string[] = [];
  for (const naam of readdirSync(map)) {
    const pad = join(map, naam);
    if (statSync(pad).isDirectory()) uit.push(...alleBestanden(pad)); else uit.push(pad);
  }
  return uit;
}
const geldigPad = (p: string) => typeof p === 'string' && p.length > 0 && !p.startsWith('/') && !p.includes('\\') && !p.split('/').some(x => x === '..' || x === '' || x === '.');

// Controleert eerst de SHA-256 van _manifest.json tegen `verwacht`, dan elk reeksbestand uit het
// manifest (bestaat, grootte en SHA-256 gelijk), en zoekt bestanden die niet in het manifest staan.
// Leest de reeksbestanden alleen als bytes voor de hash. Geen enkele melding bevat inhoud.
export function controleerKluisHashes(map: string, verwacht: string): HashUitkomst {
  const regels: string[] = [], fouten: string[] = [], bestanden: Record<string, string> = {};
  const mPad = join(map, '_manifest.json');
  if (!existsSync(map) || !statSync(map).isDirectory()) return { regels, fouten: [`de kluismap ${map} bestaat niet of is geen map`], manifestSha: '', bestanden };
  if (!existsSync(mPad)) return { regels, fouten: ['de kluismap heeft geen _manifest.json'], manifestSha: '', bestanden };
  const mBuf = readFileSync(mPad), manifestSha = sha256(mBuf);
  const mOk = manifestSha === verwacht;
  regels.push(`${mOk ? 'ja ' : 'nee'}  ${manifestSha}  _manifest.json (verwacht ${verwacht})`);
  if (!mOk) return { regels, fouten: ['de SHA-256 van _manifest.json wijkt af van de verwachte'], manifestSha, bestanden };
  let man: KluisManifest;
  try { man = JSON.parse(mBuf.toString('utf8')) as KluisManifest; } catch { return { regels, fouten: ['_manifest.json is geen geldige JSON'], manifestSha, bestanden }; }
  if (!man || typeof man !== 'object' || !man.bestanden || typeof man.bestanden !== 'object' || Array.isArray(man.bestanden))
    return { regels, fouten: ['_manifest.json heeft geen object bestanden'], manifestSha, bestanden };
  const paden = Object.keys(man.bestanden).sort();
  for (const p of paden) {
    const info = man.bestanden[p];
    if (!geldigPad(p) || p === '_manifest.json') { fouten.push(`het manifest noemt een ongeldig pad: ${JSON.stringify(p)}`); continue; }
    if (!info || typeof info.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(info.sha256) || !Number.isInteger(info.bytes)) { fouten.push(`het manifest heeft geen geldige sha256 of bytes voor ${p}`); continue; }
    const vol = join(map, p);
    if (!existsSync(vol) || !statSync(vol).isFile()) { fouten.push(`ONTBREEKT  ${p}`); regels.push(`nee  ontbreekt  ${p}`); continue; }
    const buf = readFileSync(vol), h = sha256(buf);
    bestanden[p] = h;
    const ok = h === info.sha256 && buf.length === info.bytes;
    regels.push(`${ok ? 'ja ' : 'nee'}  ${h}  ${p}`);
    if (!ok) fouten.push(`VERANDERD  ${p}`);
  }
  const bekend = new Set(paden);
  for (const vol of alleBestanden(map).sort()) {
    const rel = relative(map, vol).split('\\').join('/');
    if (rel !== '_manifest.json' && !bekend.has(rel)) { fouten.push(`EXTRA  ${rel}`); regels.push(`nee  extra bestand, niet in het manifest  ${rel}`); }
  }
  return { regels, fouten, manifestSha, manifest: man, bestanden };
}

// De vaste aantallen, de primaire paden en de bestandshashes (echt: ECHT_VAST). Alleen namen en
// tellingen in de meldingen.
export function controleerVast(man: KluisManifest, vast: Vast): string[] {
  const f: string[] = [];
  const n = Object.keys(man.bestanden ?? {}).length;
  if (n !== vast.reeksbestanden) f.push(`het manifest noemt ${n} reeksbestanden, verwacht ${vast.reeksbestanden}`);
  for (const deel of ['tijd', 'coin'] as const) {
    const lijst = Array.isArray(man[deel]?.coins) ? man[deel].coins : [];
    if (lijst.length !== vast.coins[deel]) f.push(`deel ${deel} heeft ${lijst.length} coins, verwacht ${vast.coins[deel]}`);
    const paden = lijst.map(c => String(c?.primair?.bestand)).sort(), verwacht = [...vast.primair[deel]].sort();
    if (canon(paden) !== canon(verwacht)) f.push(`de primaire paden van deel ${deel} wijken af van de vaste lijst (${paden.filter(p => !verwacht.includes(p)).length} onbekend, ${verwacht.filter(p => !paden.includes(p)).length} ontbreken)`);
  }
  const h = Object.fromEntries(Object.entries(man.bestanden ?? {}).map(([p, i]) => [p, i?.sha256]));
  const af = [...new Set([...Object.keys(h), ...Object.keys(vast.bestandHashes)])].filter(p => h[p] !== vast.bestandHashes[p]).sort();
  if (af.length) f.push(`de bestandshashes in het manifest wijken af van de vaste lijst: ${af.join(', ')}`);
  return f;
}

// Een toets mag nooit een bestand van de echte kluis lezen: weiger als een bestand in de map de
// SHA-256 van een bestand van de echte kluis of van het echte manifest heeft.
export function echteKluisBestanden(map: string, hashes: ReadonlySet<string>): string[] {
  if (!existsSync(map) || !statSync(map).isDirectory()) return [];
  return alleBestanden(map).filter(p => hashes.has(sha256(readFileSync(p)))).map(p => relative(map, p)).sort();
}

// --- de kwaliteitstellingen van het ophaalscript (scripts/haal-kluis.mjs versie 4, kwaliteit()) ------
//
// Letterlijk dezelfde formules, op de candles zoals ze in het bestand staan (vóór R2, vóór `tot`).
// Alleen de velden die uit het bestand zelf eenduidig na te rekenen zijn; de velden die normaliseer()
// vóór het schrijven telde (dubbele tijden, verworpen rijen, onbevestigde candles, onvolledige historie,
// dagen zonder BTC/USD, afgekapt aantal) staan niet meer in het bestand en worden niet nagespeeld.
export const KWALITEIT_VELDEN = ['n', 'van', 'tot', 'nulVolume', 'ongeldig', 'nietUtcMiddernacht', 'ontbrekendeDagenTotaal', 'gatenVan2Tot3Dagen', 'gaten', 'sprongen', 'stukken', 'stukkenVanMinstens400'] as const;
export function kwaliteitNa(candles: readonly Record<string, unknown>[]): Record<(typeof KWALITEIT_VELDEN)[number], unknown> {
  const dag = (ms: number) => datumVan(ms);
  const gaten: unknown[] = [], korteGaten: unknown[] = [], sprongen: unknown[] = [], stukken: { van: string; tot: string; n: number }[] = [];
  let nulVolume = 0, ongeldig = 0, nietUtc = 0, ontbrekend = 0;
  let stukStart = 0;
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i] as unknown as Record<string, number>;   // null blijft null: dezelfde rekenregels als in JavaScript
    if (!(c.volume > 0)) nulVolume++;
    if (!(c.open > 0 && c.high > 0 && c.low > 0 && c.close > 0) || c.high < c.low || c.high < Math.max(c.open, c.close) - 1e-12 || c.low > Math.min(c.open, c.close) + 1e-12) ongeldig++;
    if (c.tijd % DAG_MS !== 0) nietUtc++;
    if (i === 0) continue;
    const vorige = candles[i - 1] as unknown as Record<string, number>;
    const verschil = c.tijd - vorige.tijd;
    let knip = false;
    if (verschil > DAG_MS) ontbrekend += Math.round(verschil / DAG_MS) - 1;
    if (verschil > 3 * DAG_MS) { gaten.push({ na: dag(vorige.tijd), tot: dag(c.tijd), dagen: Math.round(verschil / DAG_MS) }); knip = true; }
    else if (verschil > DAG_MS) korteGaten.push({ na: dag(vorige.tijd), tot: dag(c.tijd), dagen: Math.round(verschil / DAG_MS) });
    const verhouding = c.open / vorige.close;
    if (!(verhouding >= 0.2 && verhouding <= 5)) { sprongen.push({ datum: dag(c.tijd) }); knip = true; }
    if (knip) { stukken.push({ van: dag(candles[stukStart].tijd as number), tot: dag(vorige.tijd), n: i - stukStart }); stukStart = i; }
  }
  if (candles.length) stukken.push({ van: dag(candles[stukStart].tijd as number), tot: dag(candles[candles.length - 1].tijd as number), n: candles.length - stukStart });
  return {
    n: candles.length,
    van: candles.length ? dag(candles[0].tijd as number) : null,
    tot: candles.length ? dag(candles[candles.length - 1].tijd as number) : null,
    nulVolume, ongeldig, nietUtcMiddernacht: nietUtc, ontbrekendeDagenTotaal: ontbrekend, gatenVan2Tot3Dagen: korteGaten,
    gaten, sprongen, stukken, stukkenVanMinstens400: stukken.filter(s => s.n >= 400).length,
  };
}

// --- de kluisbestanden lezen (contract 10a en REGELS_VOORAF) ----------------------------------------

export interface Telling { totTot: number; periode: number }
export interface Reeks {
  coin: string; bestand: string;
  candles: Candle[];      // t/m `tot`, oplopend, zonder de candles van R2, in het formaat van het harnas
  totaal: number;         // aantal candles in het bestand
  naTot: number;          // aantal candles na `tot` (niet gebruikt)
  r2: Telling; r3: Telling; volume0: Telling;   // R5
  weggelatenR2: string[]; // de datums van de candles die R2 weglaat (alleen in het uitslagbestand)
  kwaliteit: Record<string, unknown>;           // nagespeeld op het hele bestand
}
const SLEUTELS = ['close', 'high', 'low', 'open', 'quoteVolume', 'tijd', 'volume'].join();
const TIJD_MIN = Date.UTC(2009, 0, 3), TIJD_MAX = Date.UTC(2100, 0, 1);
const getalOfNull = (x: unknown) => x === null || typeof x === 'number';
const prijsGoed = (x: unknown) => typeof x === 'number' && Number.isFinite(x) && x > 0;

// Eén reeksbestand: een lijst van { tijd (ms, UTC-middernacht), open, high, low, close, volume,
// quoteVolume } (scripts/haal-kluis.mjs: candle() en naarUsd(); een NaN schreef JSON.stringify als null).
// R6 (het formaat, over het hele bestand): precies die zeven velden, tijd een geheel getal op
// UTC-middernacht en strikt oplopend, de andere velden een getal of null. Daarna voor de candles t/m
// `tot`: R2 (weglaten), R3 (laten staan, tellen), R4 (volume als 0; negatief: stoppen). Geen melding
// bevat een prijs of een datum.
export function leesReeks(map: string, bestand: string, coin: string, p: Pick<Periode, 'van' | 'tot'>): Reeks {
  let ruw: unknown;
  try { ruw = JSON.parse(readFileSync(join(map, bestand), 'utf8')); } catch { throw new DataFout(`${bestand} is geen geldige JSON`); }
  if (!Array.isArray(ruw)) throw new DataFout(`${bestand} is geen lijst candles`);
  if (ruw.length === 0) throw new DataFout(`${bestand} is leeg`);
  let vorige = -Infinity;
  ruw.forEach((x: unknown, k: number) => {
    if (!x || typeof x !== 'object' || Array.isArray(x)) throw new DataFout(`${bestand}: candle ${k} is geen object`);
    const c = x as Record<string, unknown>;
    if (Object.keys(c).sort().join() !== SLEUTELS) throw new DataFout(`${bestand}: candle ${k} heeft niet precies de velden tijd, open, high, low, close, volume en quoteVolume`);
    const t = c.tijd;
    if (typeof t !== 'number' || !Number.isSafeInteger(t)) throw new DataFout(`${bestand}: candle ${k} heeft geen geheel getal in het veld tijd`);
    if (t < TIJD_MIN || t >= TIJD_MAX) throw new DataFout(`${bestand}: candle ${k} heeft een tijd buiten 2009 tot en met 2099 (geen milliseconden?)`);
    if (t % DAG_MS !== 0) throw new DataFout(`${bestand}: candle ${k} ligt niet op UTC-middernacht`);
    if (!(t > vorige)) throw new DataFout(`${bestand}: candle ${k} is niet strikt later dan de vorige`);
    vorige = t;
    for (const veld of ['open', 'high', 'low', 'close', 'volume', 'quoteVolume'] as const)
      if (!getalOfNull(c[veld])) throw new DataFout(`${bestand}: candle ${k} heeft in het veld ${veld} geen getal en geen null`);
  });
  const rijen = ruw as Record<string, unknown>[];
  const kwaliteit = kwaliteitNa(rijen);
  const candles: Candle[] = [], weggelatenR2: string[] = [];
  const r2 = { totTot: 0, periode: 0 }, r3 = { totTot: 0, periode: 0 }, volume0 = { totTot: 0, periode: 0 };
  let naTot = 0;
  rijen.forEach((c, k) => {
    const t = c.tijd as number, d = datumVan(t);
    if (d > p.tot) { naTot++; return; }
    const inPeriode = d >= p.van ? 1 : 0;
    // R2: een prijs die geen eindig getal groter dan 0 is: de candle gaat niet naar het harnas.
    if (!(prijsGoed(c.open) && prijsGoed(c.high) && prijsGoed(c.low) && prijsGoed(c.close))) { r2.totTot++; r2.periode += inPeriode; weggelatenR2.push(d); return; }
    const o = c.open as number, h = c.high as number, l = c.low as number, s = c.close as number;
    // R3: eindig en groter dan 0, maar "ongeldig" volgens de formule van het ophaalscript: blijft staan.
    if (h < l || h < Math.max(o, s) - 1e-12 || l > Math.min(o, s) + 1e-12) { r3.totTot++; r3.periode += inPeriode; }
    // R4: null of niet eindig wordt 0; negatief: stoppen.
    const v0 = c.volume;
    let volume: number;
    if (typeof v0 === 'number' && Number.isFinite(v0)) {
      if (v0 < 0) throw new DataFout(`${bestand}: candle ${k} heeft een negatief volume`);
      volume = v0;
    } else volume = 0;
    if (volume === 0) { volume0.totTot++; volume0.periode += inPeriode; }
    candles.push({ tijd: t, open: o, high: h, low: l, close: s, volume });
  });
  return { coin, bestand, candles, totaal: rijen.length, naTot, r2, r3, volume0, weggelatenR2, kwaliteit };
}

// De primaire reeks van elke coin van een deel, zoals het manifest hem aanwijst (`primair.bestand`),
// geladen t/m `tot`. Het pad is vastgepind op bron, paar en coin; de reeks staat in `reeksen` van die coin
// (niet `bewaard: false`) en in `bestanden`; de kwaliteitstellingen van die reeks (en het schone bereik
// en het aantal candles van `bestanden`) zijn gelijk aan wat dit script uit het bestand naspeelt.
// Gesorteerd op coinnaam (tekencode), zodat de volgorde niet van het manifest afhangt.
export function laadDeel(map: string, man: KluisManifest, deel: 'tijd' | 'coin', periode: Pick<Periode, 'van' | 'tot'>): Reeks[] {
  const d = man[deel];
  const lijst = d?.coins;
  if (!Array.isArray(lijst) || lijst.length === 0) throw new DataFout(`het manifest heeft geen (gevulde) lijst ${deel}.coins`);
  const gezien = new Set<string>();
  const uitgesloten = d.uitgesloten;
  if (uitgesloten !== undefined && !Array.isArray(uitgesloten)) throw new DataFout(`${deel}.uitgesloten is geen lijst`);
  const uit: Reeks[] = [];
  for (const c of lijst) {
    if (typeof c?.coin !== 'string' || !/^[A-Za-z0-9]+$/.test(c.coin)) throw new DataFout(`${deel}: een coin zonder geldige naam`);
    if (gezien.has(c.coin)) throw new DataFout(`${deel}: coin ${c.coin} staat twee keer in het manifest`);
    gezien.add(c.coin);
    const pr = c.primair;
    if (!pr || typeof pr.bron !== 'string' || typeof pr.paar !== 'string' || typeof pr.bestand !== 'string') throw new DataFout(`${deel}: ${c.coin} heeft geen primair met bron, paar en bestand`);
    if (!/^[a-z]+$/.test(pr.bron) || pr.bestand !== `${deel}/${pr.bron}/${c.coin}__${bestandsnaamVanPaar(pr.paar)}.json` || !geldigPad(pr.bestand))
      throw new DataFout(`${deel}: het primaire bestand van ${c.coin} heeft niet de vorm <deel>/<bron>/<coin>__<paar>.json van zijn eigen bron, paar en coin`);
    if (!(pr.bestand in man.bestanden)) throw new DataFout(`${deel}: het primaire bestand van ${c.coin} staat niet in bestanden van het manifest`);
    if (!Array.isArray(c.reeksen)) throw new DataFout(`${deel}: ${c.coin} heeft geen lijst reeksen`);
    for (const r of c.reeksen) {
      if (!r || typeof r !== 'object') throw new DataFout(`${deel}: ${c.coin} heeft een reeks die geen object is`);
      if (r.bewaard !== undefined && typeof r.bewaard !== 'boolean') throw new DataFout(`${deel}: ${c.coin} heeft een reeks met een ongeldig veld bewaard`);
      if (r.bewaard !== false && (typeof r.bestand !== 'string' || !(r.bestand in man.bestanden))) throw new DataFout(`${deel}: ${c.coin} heeft een bewaarde reeks zonder bestand uit bestanden`);
    }
    const eigen = c.reeksen.filter(r => r.bestand === pr.bestand);
    if (eigen.length !== 1) throw new DataFout(`${deel}: het primaire bestand van ${c.coin} staat ${eigen.length} keer in zijn reeksen, verwacht 1`);
    const rk = eigen[0];
    if (rk.bewaard === false || rk.bron !== pr.bron || rk.paar !== pr.paar) throw new DataFout(`${deel}: de primaire reeks van ${c.coin} is niet bewaard of heeft een andere bron of een ander paar`);
    if (!rk.kwaliteit || typeof rk.kwaliteit !== 'object') throw new DataFout(`${deel}: de primaire reeks van ${c.coin} heeft geen kwaliteit`);
    const r = leesReeks(map, pr.bestand, c.coin, periode);
    for (const veld of KWALITEIT_VELDEN)
      if (!(veld in rk.kwaliteit) || canon(rk.kwaliteit[veld]) !== canon(r.kwaliteit[veld])) throw new DataFout(`${pr.bestand}: de kwaliteitstelling ${veld} van het manifest wijkt af van het bestand`);
    if (man.bestanden[pr.bestand].n !== r.totaal) throw new DataFout(`${pr.bestand}: het aantal candles in bestanden van het manifest wijkt af van het bestand`);
    if (!c.schoonBereik || c.schoonBereik.van !== r.kwaliteit.van || c.schoonBereik.tot !== r.kwaliteit.tot) throw new DataFout(`${deel}: het schone bereik van ${c.coin} wijkt af van zijn primaire bestand`);
    uit.push(r);
  }
  for (const u of uitgesloten ?? []) {
    if (!u || typeof u.coin !== 'string') throw new DataFout(`${deel}.uitgesloten heeft een regel zonder coin`);
    if (gezien.has(u.coin)) throw new DataFout(`${deel}: coin ${u.coin} staat zowel in coins als in uitgesloten`);
  }
  return uit.sort((a, b) => (a.coin < b.coin ? -1 : a.coin > b.coin ? 1 : 0));
}

// De dagen van een toets: de datums van de bron binnen [van, tot]. Precies `dagen` dagen, eerste en
// laatste gelijk aan de periode; anders stopt het script (contract 10a, Periode).
export function periodeDatums(bron: readonly string[], p: Periode): string[] {
  const d = bron.filter(x => x >= p.van && x <= p.tot);
  if (d.length !== p.dagen || d[0] !== p.van || d[d.length - 1] !== p.tot)
    // Wijziging V5: alleen het aantal dagen, geen datum uit de kluis (de vaste datums uit het contract mogen).
    throw new DataFout(`${p.naam}: de periode heeft ${d.length} dagen${d.length === p.dagen ? ' maar de eerste of de laatste dag wijkt af' : ''}, verwacht ${p.dagen} dagen van ${p.van} t/m ${p.tot}`);
  for (let k = 1; k < d.length; k++) if (!(d[k] > d[k - 1])) throw new DataFout(`${p.naam}: de datums zijn niet strikt oplopend`);
  return d;
}

// De Markt van de tijdkluis-toets (contract 10 punt 4 en 10a, Poort en BTC): BTC uit de kluis, de
// breedte-eis vervalt via de optie van loop.ts op elke dag waarop hij niet te bepalen is.
export function btcVan(ruw: readonly Reeks[]): Reeks {
  const btc = ruw.filter(r => r.coin === 'BTC');
  if (btc.length !== 1) throw new DataFout(`het deel tijd heeft ${btc.length} coins BTC, verwacht 1`);
  return btc[0];
}
export function marktTijd(ruw: readonly Reeks[]): Markt {
  return bouwMarkt(btcVan(ruw).candles, { breedte: ruw.map(r => r.candles), breedteVervaltOnder20: true });
}

// --- het rekenen van één toets ---------------------------------------------------------------------

export interface Strat {
  vermogen: number[]; sha256: string;
  cagr: number;            // paragraaf 11: jaarlijkse groei (lezing: uitslag() van meting-algoritme.ts)
  terugval: number;        // paragraaf 11 en 10 punt 3: maximale terugval (terugval() van beoordeel.ts)
  trades: number;          // paragraaf 10 punt 6: het aantal trades wordt gepubliceerd
  eindvermogen: number;
  somGBull: number; somGBear: number;   // paragraaf 10 punt 3 en eis b: som van g op bull- en bear-dagen
}
export interface Bootstrap { aantal: number; p: number; pTekst: string }
export interface PrimairInfo {
  coin: string; bestand: string; candlesInBestand: number; candlesTotEinde: number; candlesNaEinde: number;
  r2: Telling; r3: Telling; volume0: Telling; weggelatenR2: string[];
}
export interface ToetsUitslag {
  naam: string;
  periode: { van: string; tot: string; dagen: number; dagenMetG: number };
  datums: string[];
  markt: string;
  coins: {
    primair: PrimairInfo[];
    stukken: string[];                  // de stukken die stukken() met 400 laat staan (SYM, SYM#1, ...)
    coinsNaStukken: string[];           // de coins (symbool vóór #) daarvan
    perDagNaStukken: { min: number; max: number };
    perDagPrimair: { min: number; max: number };
  };
  dagenBreedteVervalt: number;          // dagen van de periode waarop de breedte-eis vervalt (contract 10 punt 4)
  bullDagen: number; bearDagen: number;
  mandje: Strat; nu: Strat; btcHouden: Strat; btcBoven200: Strat;
  // Paragraaf 11 en de opdracht: gemiddelden over de dagen met een g.
  gemiddeldMandjeMinBtcHouden: number;
  gemiddeldMandjeMinNu: number;
  gemiddeldMandjeMinBtcBoven200: number;
  bootstrap: { noot: string; blok: number; trekkingen: number; seed: number; n: number; blokken: number; mandjeMinNu: Bootstrap; mandjeMinBtcHouden: Bootstrap };
}
export interface CagrBron { uitslag(cv: Curve): { cagr: number } }

function stat(v: number[], trades: number, datums: string[], bull: readonly boolean[], ma: CagrBron, belegd?: number[]): Strat {
  const g = B.groei(v);
  let somGBull = 0, somGBear = 0;
  for (let t = 0; t < g.length; t++) { if (bull[t]) somGBull += g[t]; else somGBear += g[t]; }
  const cv: Curve = { datums, vermogen: v, belegd: belegd ?? v.map(() => 0), trades: new Array(trades) };
  return { vermogen: v, sha256: reeksSha(v), cagr: ma.uitslag(cv).cagr, terugval: B.terugval(v), trades, eindvermogen: v[v.length - 1], somGBull, somGBear };
}
const bs = (d: number[]): Bootstrap => { const aantal = bootstrapAantal(d); return { aantal, p: aantal / BOOTSTRAP.trekkingen, pTekst: B.pTekst(aantal) }; };
const minMax = (a: number[]) => ({ min: Math.min(...a), max: Math.max(...a) });

// Wijziging A: na het rekenen van een toets en vóór iets naar het uitslagobject gaat. Elke waarde van
// elke vermogensreeks is een eindig getal groter dan 0, en elk gepubliceerd getal is eindig; anders een
// fout zonder getal (de run mislukt technisch).
export function controleerEindig(u: ToetsUitslag): void {
  const strat = [u.mandje, u.nu, u.btcHouden, u.btcBoven200];
  const ok = strat.every(s => Array.isArray(s.vermogen) && s.vermogen.length === u.datums.length && s.vermogen.every(x => Number.isFinite(x) && x > 0) &&
      [s.cagr, s.terugval, s.eindvermogen, s.somGBull, s.somGBear, s.trades].every(x => Number.isFinite(x))) &&
    [u.gemiddeldMandjeMinBtcHouden, u.gemiddeldMandjeMinNu, u.gemiddeldMandjeMinBtcBoven200,
      u.bootstrap.mandjeMinNu.aantal, u.bootstrap.mandjeMinNu.p, u.bootstrap.mandjeMinBtcHouden.aantal, u.bootstrap.mandjeMinBtcHouden.p].every(x => Number.isFinite(x));
  if (!ok) throw new DataFout(`${u.naam}: een vermogen is niet eindig of niet groter dan 0, of een gepubliceerd getal is niet eindig`);
}
// Het hele uitslagobject: nergens null, undefined of een niet-eindig getal (JSON.stringify zou NaN en
// Infinity als null schrijven).
export function zonderGaten(x: unknown): boolean {
  if (x === null || x === undefined) return false;
  if (typeof x === 'number') return Number.isFinite(x);
  if (typeof x === 'string' || typeof x === 'boolean') return true;
  if (Array.isArray(x)) { for (let k = 0; k < x.length; k++) if (!(k in x) || !zonderGaten(x[k])) return false; return true; }
  if (typeof x === 'object') return Object.values(x as Record<string, unknown>).every(zonderGaten);
  return false;
}

// Eén toets: de kampioen (het mandje), Nu, BTC houden en BTC boven EMA200 op `set` over `datums`, met
// de poort en BTC uit `markt`. De simulatie begint op datums[0] met alleen kas (simuleer() koopt pas
// op k = 1, op de signalen van datums[0]); indicatoren zijn opgewarmd op de candles ervoor.
export function rekenToets(o: { periode: Periode; ruw: readonly Reeks[]; set: Coin[]; datums: string[]; markt: Markt; marktNaam: string; ma: CagrBron; stap: (s: string) => void }): ToetsUitslag {
  const { periode: p, set, datums, markt, ma, stap } = o;
  stap(`${p.naam}: de kampioen (het mandje)`);
  const kamp = simuleer(set, kampioen(), datums, { markt });
  stap(`${p.naam}: Nu`);
  const nuS = simuleer(set, nu(), datums, { markt });
  stap(`${p.naam}: BTC houden en BTC boven EMA200`);
  const ij = ijklijnen({ markt, datums });
  stap(`${p.naam}: de vergelijking en de bootstrap`);
  const bull = bullDagen(markt, datums);
  const mandje = stat(kamp.vermogen, kamp.trades, datums, bull, ma, kamp.belegd);
  const nuStat = stat(nuS.vermogen, nuS.trades, datums, bull, ma, nuS.belegd);
  const btcH = stat(ij.btcHouden.vermogen, ij.btcHouden.trades.length, datums, bull, ma, ij.btcHouden.belegd);
  const btc200 = stat(ij.btcBoven200.vermogen, ij.btcBoven200.trades.length, datums, bull, ma, ij.btcBoven200.belegd);
  // Controle op het startpunt: de eerste dag van de periode alleen kas (vermogen 1, niets belegd).
  if (!(mandje.vermogen[0] === 1 && nuStat.vermogen[0] === 1 && btcH.vermogen[0] === 1 && btc200.vermogen[0] === 1 && kamp.belegd[0] === 0 && nuS.belegd[0] === 0))
    throw new DataFout(`${p.naam}: de eerste dag van de periode is niet alleen kas`);
  const dPerDag = new Map<string, Set<string>>(datums.map(d => [d, new Set<string>()]));
  for (const c of set) for (const d of c.datum) dPerDag.get(d)?.add(coinVan(c.sym));
  const pPerDag = new Map<string, number>(datums.map(d => [d, 0]));
  for (const r of o.ruw) for (const c of r.candles) { const d = datumVan(c.tijd as number); if (pPerDag.has(d)) pPerDag.set(d, pPerDag.get(d)! + 1); }
  const n = datums.length - 1;
  const u: ToetsUitslag = {
    naam: p.naam,
    periode: { van: p.van, tot: p.tot, dagen: datums.length, dagenMetG: n },
    datums,
    markt: o.marktNaam,
    coins: {
      primair: o.ruw.map(r => ({ coin: r.coin, bestand: r.bestand, candlesInBestand: r.totaal, candlesTotEinde: r.candles.length, candlesNaEinde: r.naTot, r2: r.r2, r3: r.r3, volume0: r.volume0, weggelatenR2: r.weggelatenR2 })),
      stukken: set.map(c => c.sym),
      coinsNaStukken: [...new Set(set.map(c => coinVan(c.sym)))],
      perDagNaStukken: minMax([...dPerDag.values()].map(s => s.size)),
      perDagPrimair: minMax([...pPerDag.values()]),
    },
    dagenBreedteVervalt: datums.filter(d => markt.breedteVervalt(d)).length,
    bullDagen: bull.filter(Boolean).length, bearDagen: bull.filter(x => !x).length,
    mandje, nu: nuStat, btcHouden: btcH, btcBoven200: btc200,
    gemiddeldMandjeMinBtcHouden: B.hoofdgetal(mandje.vermogen, btcH.vermogen),
    gemiddeldMandjeMinNu: B.hoofdgetal(mandje.vermogen, nuStat.vermogen),
    gemiddeldMandjeMinBtcBoven200: B.hoofdgetal(mandje.vermogen, btc200.vermogen),
    bootstrap: {
      noot: 'ter informatie, beslist niets (er zijn geen finalisten; paragraaf 10 punt 3 wordt nergens toegepast)',
      blok: BOOTSTRAP.blok, trekkingen: BOOTSTRAP.trekkingen, seed: BOOTSTRAP.seed, n, blokken: Math.ceil(n / BOOTSTRAP.blok),
      mandjeMinNu: bs(B.verschil(mandje.vermogen, nuStat.vermogen)),
      mandjeMinBtcHouden: bs(B.verschil(mandje.vermogen, btcH.vermogen)),
    },
  };
  stap(`${p.naam}: controle op eindige getallen`);
  controleerEindig(u);
  return u;
}

// Tijdkluis-toets (contract 10a): coins en BTC uit het deel tijd t/m 2017-08-16, poort alleen de
// BTC-voorwaarde op BTC van de kluis, bull/bear en ijklijnen op diezelfde reeks.
export function rekenTijd(ruw: readonly Reeks[], ma: CagrBron, stap: (s: string) => void, periode: Periode = TIJD): ToetsUitslag {
  const datums = periodeDatums(btcVan(ruw).candles.map(c => datumVan(c.tijd as number)), periode);
  stap(`${periode.naam}: de Markt op BTC van de kluis`);
  const markt = marktTijd(ruw);
  stap(`${periode.naam}: de coins (setUitRuw, stukken() met 400 candles)`);
  const set = setUitRuw(ruw.map(r => [r.coin, r.candles] as const), periode.tot);
  if (!set.length) throw new DataFout(`${periode.naam}: na stukken() blijft geen enkele coin over`);
  const u = rekenToets({ periode, ruw, set, datums, markt, marktNaam: 'BTC van de kluis (primaire reeks), breedte-eis vervalt onder 20 coins (breedteVervaltOnder20)', ma, stap });
  // Contract 10 punt 4 en 10a: in de tijdkluis-toets vervalt de breedte-eis op elke dag.
  if (u.dagenBreedteVervalt !== datums.length) throw new DataFout(`${periode.naam}: de breedte-eis vervalt niet op elke dag van de periode`);
  return u;
}

// Coinkluis-toets (contract 10a): coins uit het deel coin t/m 2026-11-29, poort, BTC, bull/bear en
// ijklijnen uit de hoofdset (de Markt en de datums van laadSets(), zoals bij eis h).
export function rekenCoin(ruw: readonly Reeks[], hoofdMarkt: Markt, hoofdDatums: readonly string[], ma: CagrBron, stap: (s: string) => void, periode: Periode = COIN): ToetsUitslag {
  const datums = periodeDatums(hoofdDatums, periode);
  stap(`${periode.naam}: de coins (setUitRuw, stukken() met 400 candles)`);
  const set = setUitRuw(ruw.map(r => [r.coin, r.candles] as const), periode.tot);
  if (!set.length) throw new DataFout(`${periode.naam}: na stukken() blijft geen enkele coin over`);
  const u = rekenToets({ periode, ruw, set, datums, markt: hoofdMarkt, marktNaam: 'BTC en de breedte van de 57 uit de hoofdset (laadSets().markt)', ma, stap });
  // Contract 10 punt 4 en 10a: in de coinkluis-toets vervalt de breedte-eis op geen enkele dag.
  if (u.dagenBreedteVervalt !== 0) throw new DataFout(`${periode.naam}: de breedte-eis vervalt op een dag van de periode`);
  return u;
}

// --- het eindoordeel (contract paragraaf 11) -------------------------------------------------------

const eindig = (...x: number[]) => { if (!x.every(v => typeof v === 'number' && Number.isFinite(v))) throw new DataFout('het eindoordeel kreeg een getal dat niet eindig is'); };
// "Verliest van BTC houden": CAGR lager dan die van BTC houden EN de maximale terugval niet meer dan
// 5 procentpunt minder diep (terugvallen zijn negatief: mandje <= BTC + 0,05).
export function verliestVanBtcHouden(m: { cagr: number; terugval: number }, b: { cagr: number; terugval: number }): boolean {
  eindig(m.cagr, m.terugval, b.cagr, b.terugval);
  return m.cagr < b.cagr && m.terugval <= b.terugval + TERUGVAL_MARGE;
}
export interface Eindoordeel {
  op: string; finalisten: number; geldigeFinalist: boolean;
  verliestVanBtcHouden: boolean;
  cagrMandje: number; cagrBtcHouden: number; terugvalMandje: number; terugvalBtcHouden: number; terugvalGrens: number;
  rij: 2 | 3; oordeel: string;
  beterDanNu?: boolean; gemiddeldMandjeMinNu: number;
}
// Nul finalisten: rij 1 kan niet (paragraaf 11, "zonder finalist kan alleen rij 2 of 3 gelden").
export function eindoordeel(tijd: Pick<ToetsUitslag, 'mandje' | 'btcHouden' | 'gemiddeldMandjeMinNu'>): Eindoordeel {
  eindig(tijd.mandje.cagr, tijd.mandje.terugval, tijd.btcHouden.cagr, tijd.btcHouden.terugval, tijd.gemiddeldMandjeMinNu);
  const v = verliestVanBtcHouden(tijd.mandje, tijd.btcHouden);
  const basis = {
    op: 'tijdkluis-toets', finalisten: 0, geldigeFinalist: false, verliestVanBtcHouden: v,
    cagrMandje: tijd.mandje.cagr, cagrBtcHouden: tijd.btcHouden.cagr, terugvalMandje: tijd.mandje.terugval, terugvalBtcHouden: tijd.btcHouden.terugval,
    terugvalGrens: tijd.btcHouden.terugval + TERUGVAL_MARGE, gemiddeldMandjeMinNu: tijd.gemiddeldMandjeMinNu,
  };
  if (v) return { ...basis, rij: 2, oordeel: 'Rij 2: er is geen geldige finalist en het mandje verliest van BTC houden. Het eerlijke advies is BTC houden of BTC boven EMA200; beide worden gepubliceerd. Het mandje wordt alleen nog in de naloop gevolgd.' };
  const beter = tijd.gemiddeldMandjeMinNu > 0;
  return { ...basis, rij: 3, beterDanNu: beter,
    oordeel: `Rij 3: er is geen geldige finalist en het mandje verliest niet van BTC houden. Het mandje blijft, met het label "niet aantoonbaar beter dan BTC houden"${beter ? ', aangevuld met "beter dan Nu"' : '; het label "beter dan Nu" komt er niet bij'}.` };
}

// --- één opening (wijziging D, V2 en V6) ----------------------------------------------------------
//
// Een poging N van de kluisrun heeft drie sporen: het slot <SLOT_NAAM>.poging-N.lock in de map die alle
// worktrees delen (git rev-parse --git-common-dir; bij een toets --slotmap), gemaakt met `wx` direct vóór
// het pogingbestand; het pogingbestand kluis.poging-N.uitvoer.txt; en (na een technisch mislukte poging)
// de commit van dat pogingbestand. De regel: poging N mag alleen als er precies N-1 pogingbestanden
// gecommit zijn (in git log --all, nummers 1 tot en met N-1), elk van die pogingbestanden eindigt op een
// regel "Technisch mislukt ..." en meldt geen geschreven uitslag, precies de sloten 1 tot en met N-1
// bestaan en elk slot het nummer en de script-blob van zijn eigen (gecommitte) pogingbestand noemt, en er
// nergens een uitslagbestand (kluis.json of kluis.json.tmp) is: niet op schijf, niet in een ref en niet in
// de uitvoermap van een andere worktree. Een slot zonder gecommit pogingbestand (een lopende of
// afgebroken opening, ook vanuit een andere worktree) blokkeert dus elke volgende poging.

export const UITSLAG_GESCHREVEN = 'Uitslagbestand geschreven:';
export const TECHNISCH_MISLUKT = 'Technisch mislukt';

export function kluisPogingen(namen: readonly string[], basis: string): { bestaat: boolean; volgende: number | string; nrs: number[] } {
  const kort = [...new Set(namen.map(n => n.split('/').pop()!))];
  const bestaat = kort.includes(`${basis}.json`) || kort.includes(`${basis}.json.tmp`);
  const nrs = kort.map(n => new RegExp(`^${basis}\\.poging-(\\d+)\\.uitvoer\\.txt$`).exec(n)).filter(Boolean).map(m => Number(m![1])).sort((a, b) => a - b);
  if (nrs.some((x, k) => x !== k + 1)) return { bestaat, volgende: `de pogingbestanden hebben nummers ${nrs.join(', ')}, verwacht 1 tot en met ${nrs.length}`, nrs };
  return { bestaat, volgende: nrs.length + 1, nrs };
}
export const slotInhoud = (poging: number, blob: string) => `poging=${poging} blob=${blob}\n`;
export const blobUitPoging = (tekst: string): string | null => /^Script app\/scripts\/loop\/kluis\.ts: blob ([0-9a-f]{40});/m.exec(tekst)?.[1] ?? null;
// Wijziging V2: een eerdere poging telt alleen als technisch mislukt als haar pogingbestand eindigt op
// een regel "Technisch mislukt ..." en nergens een geschreven uitslag meldt.
export const pogingMislukt = (tekst: string): boolean => {
  const regels = tekst.split('\n').map(r => r.replace(/\r$/, '')).filter(r => r.trim() !== '');
  return regels.length > 0 && regels[regels.length - 1].startsWith(TECHNISCH_MISLUKT) && !tekst.includes(UITSLAG_GESCHREVEN);
};
export interface OpeningInvoer {
  basis: string; test: boolean;
  namenSchijf: readonly string[];               // in de uitvoermap
  namenGit: readonly string[];                  // uit git log --all (echt); leeg bij een toets
  namenElders: readonly string[];               // in de uitvoermap van elke andere worktree (alleen voor de uitslag)
  sloten: readonly { naam: string; inhoud: string }[];
  pogingTekst: (nr: number) => string | null;   // de tekst van het (gecommitte) pogingbestand nr
}
export function controleerOpening(o: OpeningInvoer): { fouten: string[]; poging: number; blobs: Map<number, string> } {
  const fouten: string[] = [], blobs = new Map<number, string>();
  const schijf = kluisPogingen(o.namenSchijf, o.basis), gitP = kluisPogingen(o.namenGit, o.basis), elders = kluisPogingen(o.namenElders, o.basis);
  if (schijf.bestaat || gitP.bestaat || elders.bestaat) fouten.push(`${o.basis}.json of ${o.basis}.json.tmp bestaat al (op schijf, in een ref of in een andere worktree): de kluis is al open geweest en gaat niet nog eens open`);
  const gecommit = o.test ? schijf : gitP;
  if (typeof gecommit.volgende === 'string') fouten.push(gecommit.volgende);
  if (!o.test && schijf.nrs.some(n => !gitP.nrs.includes(n))) fouten.push('er staat een pogingbestand op schijf dat niet gecommit is; commit eerst de mislukte poging');
  const k = gecommit.nrs.length;
  for (let nr = 1; nr <= k; nr++) {
    const t = o.pogingTekst(nr);
    if (t === null) fouten.push(`het pogingbestand van poging ${nr} is niet eenduidig te lezen (toegevoegd in één vorm en daarna nergens veranderd)`);
    else if (!pogingMislukt(t)) fouten.push(`het pogingbestand van poging ${nr} eindigt niet op een regel "${TECHNISCH_MISLUKT} ..." of meldt een geschreven uitslag: geen herhaling`);
  }
  const slotNrs: number[] = [];
  for (const s of o.sloten) {
    const m = new RegExp(`^${SLOT_NAAM}\\.poging-([1-9]\\d*)\\.lock$`).exec(s.naam);
    if (!m) { fouten.push(`onbekend slotbestand ${s.naam}`); continue; }
    const nr = Number(m[1]);
    slotNrs.push(nr);
    if (nr > k) { fouten.push(`het slot van poging ${nr} bestaat, maar er zijn ${k} gecommitte pogingbestanden: een opening loopt of is afgebroken zonder gecommit pogingbestand`); continue; }
    const t = o.pogingTekst(nr), blob = t === null ? null : blobUitPoging(t);
    if (!blob) { fouten.push(`het pogingbestand van poging ${nr} noemt geen script-blob`); continue; }
    if (s.inhoud !== slotInhoud(nr, blob)) fouten.push(`het slot van poging ${nr} past niet bij zijn pogingbestand`);
    else blobs.set(nr, blob);
  }
  slotNrs.sort((a, b) => a - b);
  if (slotNrs.join() !== Array.from({ length: k }, (_, i) => i + 1).join()) fouten.push(`er zijn sloten voor poging ${slotNrs.join(', ') || 'geen'}, verwacht 1 tot en met ${k} (één per gecommit pogingbestand)`);
  return { fouten, poging: k + 1, blobs };
}

// --- de logboekregels van de kluisrun (wijziging E en V3) -----------------------------------------
//
// Contract 10 punt 2: "een commit met de scripts voor de kluisrun en hun hash". Aan de top van de
// looptak staat in kolom 1 precies één regel KLUIS-SCRIPT blob=<40 hex> toets=<40 hex> (de git-blobs van
// kluis.ts en kluis.toets.ts van poging 1), en voor elke herhaling N >= 2 een latere regel KLUIS-CODEFIX
// poging=<N> blob=<40 hex> toets=<40 hex>, in de volgorde 2, 3, ... De regels van het harnas (leesLogboek)
// beginnen met BEVROREN, VOOR-RUN, CODEFIX, ZONDER-UITSLAG, GEEN-VARIANT of VARIANTRONDE-DICHT aan het begin
// van de regel; een regel die met KLUIS- begint valt daar buiten en wordt door het harnas niet gelezen.
export function controleerKluisRegels(tekst: string, huidig: { blob: string; toets: string }, poging: number, blobs: ReadonlyMap<number, string>): string[] {
  const f: string[] = [];
  const script: { blob: string; toets: string; regel: number }[] = [], fix: { poging: number; blob: string; toets: string; regel: number }[] = [];
  tekst.split('\n').forEach((r0, k) => {
    const r = r0.replace(/\r$/, ''), nr = k + 1;
    if (!r.startsWith('KLUIS-')) return;
    let m = /^KLUIS-SCRIPT blob=([0-9a-f]{40}) toets=([0-9a-f]{40})$/.exec(r);
    if (m) { script.push({ blob: m[1], toets: m[2], regel: nr }); return; }
    m = /^KLUIS-CODEFIX poging=([1-9]\d*) blob=([0-9a-f]{40}) toets=([0-9a-f]{40})$/.exec(r);
    if (m) { fix.push({ poging: Number(m[1]), blob: m[2], toets: m[3], regel: nr }); return; }
    f.push(`regel ${nr}: een regel KLUIS- niet in de vorm "KLUIS-SCRIPT blob=<40 hex> toets=<40 hex>" of "KLUIS-CODEFIX poging=<N> blob=<40 hex> toets=<40 hex>"`);
  });
  if (script.length !== 1) { f.push(`het logboek aan de top heeft ${script.length} regels KLUIS-SCRIPT, verwacht precies 1`); return f; }
  const s = script[0];
  if (fix.map(x => x.poging).join() !== Array.from({ length: poging - 1 }, (_, i) => i + 2).join())
    f.push(`de regels KLUIS-CODEFIX noemen poging ${fix.map(x => x.poging).join(', ') || 'geen'}, verwacht ${poging > 1 ? `2 tot en met ${poging}` : 'geen'} voor poging ${poging}`);
  if (fix.some(x => x.regel < s.regel)) f.push('een regel KLUIS-CODEFIX staat vóór de regel KLUIS-SCRIPT');
  if (poging === 1) {
    if (s.blob !== huidig.blob) f.push('KLUIS-SCRIPT: blob is niet de git-blob van kluis.ts');
    if (s.toets !== huidig.toets) f.push('KLUIS-SCRIPT: toets is niet de git-blob van kluis.toets.ts');
    return f;
  }
  if (blobs.get(1) !== s.blob) f.push('KLUIS-SCRIPT: blob is niet de script-blob van poging 1');
  for (const x of fix) {
    if (x.poging < poging && blobs.get(x.poging) !== x.blob) f.push(`KLUIS-CODEFIX poging=${x.poging}: blob is niet de script-blob van die poging`);
    if (x.poging === poging) {
      if (x.blob !== huidig.blob) f.push(`KLUIS-CODEFIX poging=${poging}: blob is niet de git-blob van kluis.ts`);
      if (x.toets !== huidig.toets) f.push(`KLUIS-CODEFIX poging=${poging}: toets is niet de git-blob van kluis.toets.ts`);
      if (x.blob === blobs.get(poging - 1)) f.push(`KLUIS-CODEFIX poging=${poging}: blob is gelijk aan die van poging ${poging - 1}; een herhaling vraagt een codefix`);
    }
  }
  return f;
}

// --- geen finalisten (wijziging F en V4) ----------------------------------------------------------

// Alleen het veld met de uitkomst (beoordeling.uitkomst) van elk uitslagbestand aan de top. Elk id met een
// regel VOOR-RUN heeft een leesbaar uitslagbestand <id>.json of een regel ZONDER-UITSLAG; een lege map
// weigert.
export function controleerGeenFinalisten(bestanden: readonly { naam: string; tekst: string }[], voorRun: readonly string[], zonderUitslag: readonly string[]): string[] {
  const f: string[] = [];
  if (!bestanden.length) f.push('aan de top staat geen enkel uitslagbestand');
  const leesbaar = new Set<string>();
  for (const b of bestanden) {
    let u: unknown;
    try { u = (JSON.parse(b.tekst) as { beoordeling?: { uitkomst?: unknown } })?.beoordeling?.uitkomst; } catch { u = undefined; }
    if (typeof u !== 'string') f.push(`${b.naam}: geen leesbare uitkomst`);
    else { leesbaar.add(b.naam); if (u === 'kandidaat' || u === 'bewezen') f.push(`${b.naam}: uitkomst ${u}; dit script kent geen finalisten`); }
  }
  for (const id of new Set(voorRun)) if (!leesbaar.has(`${id}.json`) && !zonderUitslag.includes(id)) f.push(`${id} heeft een regel VOOR-RUN maar geen leesbaar uitslagbestand en geen regel ZONDER-UITSLAG`);
  return f;
}

// --- de controles vooraf ---------------------------------------------------------------------------

export type Haak = { soort: 'wijzig-na-vooraf'; pad: string } | { soort: 'fout-na-uitslag' };
interface Opties {
  kluis: string; test: boolean; manifestSha: string; uit: string; zonderReproductie: boolean; slotmap: string; logboek?: string; vast?: Vast;
  worktrees?: string; haak?: Haak;
}
interface Vooraf {
  o: Opties; bev: Bevroren; bevSha: string; hashes: Record<string, string>; manifestShaHoofd: string; head: string; top: string;
  scriptBlob: string; toetsBlob: string; poging: number; uitslagPad: string; uitvoerPad: string; slotPad: string; meldingen: string[];
}

// Wijziging V6: de tekst van een gecommit pogingbestand uit de commit die het TOEVOEGDE
// (--diff-filter=A); elke commit die het toevoegde en elke ref waarin het staat, heeft dezelfde blob
// (daarna nergens veranderd). Anders null.
export function pogingUitGit(cwd: string, rel: string): string | null {
  const gm = (args: string[]): string | null => { try { return gitIn(cwd, args); } catch { return null; } };
  const toegevoegd = (gm(['log', '--all', '--diff-filter=A', '--format=%H', '--', rel]) ?? '').split('\n').filter(Boolean);
  const blobs = new Set(toegevoegd.map(c => gm(['rev-parse', `${c}:${rel}`])?.trim() ?? ''));
  if (toegevoegd.length === 0 || blobs.size !== 1 || blobs.has('')) return null;
  const blob = [...blobs][0];
  for (const ref of (gm(['for-each-ref', '--format=%(refname)']) ?? '').split('\n').filter(Boolean)) {
    const b = gm(['rev-parse', '--verify', '--quiet', `${ref}:${rel}`])?.trim();
    if (b && b !== blob) return null;
  }
  return gm(['cat-file', '-p', blob]);
}

export const gitGedeeldeMap = () => resolve(REPO, git(['rev-parse', '--git-common-dir']));
// De worktrees van de repo (echt); bij een toets de mappen uit --worktrees (één per regel).
export function worktreeMappen(o: Pick<Opties, 'test' | 'worktrees'>): string[] {
  if (o.test) return o.worktrees ? readFileSync(o.worktrees, 'utf8').split('\n').map(x => x.trim()).filter(Boolean) : [];
  return git(['worktree', 'list', '--porcelain']).split('\n').filter(r => r.startsWith('worktree ')).map(r => r.slice('worktree '.length));
}

export function leesOpties(args: string[]): Opties {
  const metWaarde = ['--kluis', '--manifest-sha', '--uit', '--slotmap', '--logboek', '--vast', '--worktrees', '--haak'];
  const waarde = (naam: string) => { const k = args.indexOf(naam); if (k < 0) return undefined; const w = args[k + 1]; if (w === undefined || w.startsWith('--')) throw new DataFout(`${naam} vraagt een waarde`); return w; };
  const bekend = new Set([...metWaarde, '--test', '--zonder-reproductie']);
  for (let k = 0; k < args.length; k++) {
    if (!bekend.has(args[k])) throw new DataFout(`onbekend argument ${args[k]}`);
    if (args.indexOf(args[k]) !== k) throw new DataFout(`${args[k]} staat twee keer`);
    if (metWaarde.includes(args[k])) k++;
  }
  const kluis = waarde('--kluis');
  if (!kluis) throw new DataFout('--kluis <map> is verplicht');
  const test = args.includes('--test');
  const ms = waarde('--manifest-sha'), uit = waarde('--uit'), zonder = args.includes('--zonder-reproductie');
  const slot = waarde('--slotmap'), lb = waarde('--logboek'), vastPad = waarde('--vast'), wt = waarde('--worktrees'), haakTekst = waarde('--haak');
  if (!test && (ms !== undefined || uit !== undefined || zonder || slot !== undefined || lb !== undefined || vastPad !== undefined || wt !== undefined || haakTekst !== undefined))
    throw new DataFout('--manifest-sha, --uit, --slotmap, --logboek, --vast, --worktrees, --haak en --zonder-reproductie horen alleen bij --test; de echte kluisrun gebruikt de vaste manifest-hash, de vaste aantallen en lijsten uit het contract, scripts/loop/kluis-uitslag/, de gedeelde git-map, de worktrees van de repo en het logboek aan de top');
  if (!test) return { kluis: resolve(kluis), test, manifestSha: KLUIS_MANIFEST_SHA256, uit: KLUIS_UITSLAG, zonderReproductie: false, slotmap: gitGedeeldeMap(), vast: ECHT_VAST };
  if (!ms || !/^[0-9a-f]{64}$/.test(ms)) throw new DataFout('--test vraagt --manifest-sha <64 hex>');
  if (ms === KLUIS_MANIFEST_SHA256) throw new DataFout('--test met de manifest-hash van de echte kluis is niet toegestaan: een toets draait alleen op een zelfgemaakte kluis');
  if (!uit || !slot || !lb) throw new DataFout('--test vraagt --uit <map>, --slotmap <map> en --logboek <bestand>, alle buiten de repo');
  for (const p of [uit, slot, lb]) if (binnen(REPO, p)) throw new DataFout('de uitvoermap, de slotmap en het logboek van een toets liggen buiten de repo');
  if (resolve(slot) === gitGedeeldeMap()) throw new DataFout('een toets gebruikt nooit de gedeelde git-map als slotmap');
  let vast: Vast | undefined;
  if (vastPad !== undefined) {
    try { vast = JSON.parse(readFileSync(vastPad, 'utf8')) as Vast; } catch { throw new DataFout('--vast is geen leesbaar JSON-bestand'); }
  }
  // Testhaken (alleen met --test): een kluisbestand veranderen tussen de controle vooraf en die na het
  // slot, of een fout opwerpen direct nadat het uitslagbestand onder zijn naam staat.
  let haak: Haak | undefined;
  if (haakTekst !== undefined) {
    const m = /^wijzig-na-vooraf:(.+)$/.exec(haakTekst);
    if (m && geldigPad(m[1])) haak = { soort: 'wijzig-na-vooraf', pad: m[1] };
    else if (haakTekst === 'fout-na-uitslag') haak = { soort: 'fout-na-uitslag' };
    else throw new DataFout('--haak is wijzig-na-vooraf:<pad in de kluis> of fout-na-uitslag');
  }
  return { kluis: resolve(kluis), test, manifestSha: ms, uit: resolve(uit), zonderReproductie: zonder, slotmap: resolve(slot), logboek: resolve(lb), vast, worktrees: wt === undefined ? undefined : resolve(wt), haak };
}

const VOORAF_KOP = 'Kluisrun draait niet (vóór het uitvoerbestand, kost geen poging)';

function controleerVooraf(o: Opties): Vooraf {
  const fouten: string[] = [], meldingen: string[] = [];
  if (!codegeneratieUit()) fouten.push(`codegeneratie uit tekst staat aan; start met de Node-optie ${NODE_OPTIE}`);
  fouten.push(...verborgenBestanden().map(v => `onder app/scripts of app/src: ${v}`));
  const status = werkmapStatus();
  if (status) { if (o.test) meldingen.push('TEST: de werkmap is niet schoon (bij een echte run een weigering)'); else fouten.push(`de werkmap is niet schoon; commit eerst:\n${status}`); }
  // De bevriezing tegen de schijf (zoals controleerBevriezing in loop.ts voor een echte run).
  if (!existsSync(BEVROREN)) throw new DataFout(`${VOORAF_KOP}: geen ${BEVROREN_REL}`);
  const bevBytes = readFileSync(BEVROREN), bevSha = sha256(bevBytes);
  const bev = JSON.parse(bevBytes.toString('utf8')) as Bevroren;
  if (bev.versie !== 3) fouten.push('het bevriezingsbestand heeft niet versie 3');
  if (bev.soort !== 'echt') fouten.push('het bevriezingsbestand is geen echte bevriezing');
  if (bev.werkmapSchoon !== true) fouten.push('de bevriezing is niet gemaakt met een schone werkmap');
  if (typeof bev.tak !== 'string' || !TAK_PATROON.test(bev.tak)) fouten.push('het bevriezingsbestand noemt geen geldige looptak');
  if (gitMag(['rev-parse', `HEAD:${BEVROREN_REL}`])?.trim() !== git(['hash-object', BEVROREN_REL])) fouten.push(`${BEVROREN_REL} is niet het bestand dat in HEAD gecommit is`);
  const sh = schijfHashes();
  fouten.push(...sh.fouten);
  const af = [...new Set([...Object.keys(bev.hashes ?? {}), ...Object.keys(sh.hashes)])].filter(p => bev.hashes?.[p] !== sh.hashes[p]);
  if (af.length) fouten.push(`hash wijkt af van de bevriezing: ${af.join(', ')}`);
  const engineAf = [...new Set([...Object.keys(bev.engineBestanden ?? {}), ...Object.keys(sh.engine)])].filter(p => bev.engineBestanden?.[p] !== sh.engine[p]);
  if (engineAf.length) fouten.push(`bestanden onder ${ENGINE_REL} wijken af van de bevriezing: ${engineAf.join(', ')}`);
  const manifestShaHoofd = sha256(readFileSync(MANIFEST));
  if (manifestShaHoofd !== bev.manifestSha256) fouten.push('data-manifest.json van de hoofddata wijkt af van de bevriezing');
  if (process.version !== bev.node) fouten.push(`Node ${process.version}, de bevriezing ${bev.node}`);
  fouten.push(...contractOpen(git(['show', `HEAD:${CONTRACT_REL}`])).map(r => `het contract: ${r}`));
  const head = git(['rev-parse', 'HEAD']);
  if (gitMag(['merge-base', '--is-ancestor', bev.commit, 'HEAD']) === null) fouten.push('de bevriezingscommit is geen voorouder van HEAD');
  const scriptBlob = git(['hash-object', SCRIPT_REL]), toetsBlob = git(['hash-object', TOETS_REL]);
  if (!o.test && gitMag(['rev-parse', `HEAD:${SCRIPT_REL}`])?.trim() !== scriptBlob) fouten.push(`${SCRIPT_REL} op schijf is niet het bestand in HEAD`);
  if (!o.test && gitMag(['rev-parse', `HEAD:${TOETS_REL}`])?.trim() !== toetsBlob) fouten.push(`${TOETS_REL} op schijf is niet het bestand in HEAD`);
  // Eén opening (paragraaf 10, wijziging D, V2 en V6): geen kluisuitslag op schijf, in een ref of in een
  // andere worktree; de pogingen en de sloten passen bij elkaar.
  const basis = o.test ? 'kluis-TEST' : 'kluis';
  const namenSchijf: string[] = existsSync(o.uit) ? readdirSync(o.uit) : [];
  const namenGit = o.test ? [] : (gitMag(['log', '--all', '--name-only', '--format=', '--', KLUIS_UITSLAG_REL]) ?? '').split('\n').filter(Boolean);
  const namenElders = worktreeMappen(o).flatMap(w => { const m = join(w, KLUIS_UITSLAG_REL); return existsSync(m) ? readdirSync(m) : []; });
  const sloten = existsSync(o.slotmap) ? readdirSync(o.slotmap).filter(n => n.startsWith(SLOT_NAAM)).sort().map(naam => ({ naam, inhoud: readFileSync(join(o.slotmap, naam), 'utf8') })) : [];
  // V6: de tekst van een eerdere poging komt uit de commit die het pogingbestand TOEVOEGDE; elke commit die
  // het toevoegde en elke ref waarin het staat, heeft dezelfde blob (daarna nergens veranderd).
  const pogingTekst = (nr: number): string | null => {
    const naam = `${basis}.poging-${nr}.uitvoer.txt`;
    if (o.test) return existsSync(join(o.uit, naam)) ? readFileSync(join(o.uit, naam), 'utf8') : null;
    return pogingUitGit(REPO, `${KLUIS_UITSLAG_REL}/${naam}`);
  };
  const op = controleerOpening({ basis, test: o.test, namenSchijf, namenGit, namenElders, sloten, pogingTekst });
  fouten.push(...op.fouten);
  // Het logboek aan de top: geldig, de regel BEVROREN bij deze bevriezing, de loop gestopt (paragraaf 10
  // punt 1: VARIANTRONDE-DICHT staat er), en de regels KLUIS-SCRIPT en KLUIS-CODEFIX (wijziging E en V3).
  const top = gitMag(['rev-parse', `refs/heads/${bev.tak}`])?.trim() ?? '';
  const lbTekst = gitMag(['show', `refs/heads/${bev.tak}:${LOGBOEK_REL}`]);
  if (!top || lbTekst === null) fouten.push(`het logboek staat niet aan de top van ${bev.tak}`);
  else {
    const lb = leesLogboek(lbTekst);
    fouten.push(...controleerLogboek(lb, true).map(f => `logboek aan de top: ${f}`));
    const b = lb.bevroren[0];
    if (!b || b.sha256 !== bevSha || b.commit !== bev.commit || b.tak !== bev.tak) fouten.push('logboek aan de top: de regel BEVROREN past niet bij het bevriezingsbestand');
    if (lb.dicht.length !== 1) fouten.push('logboek aan de top: geen regel VARIANTRONDE-DICHT; de loop is niet gestopt (paragraaf 10 punt 1)');
    if (gitMag(['merge-base', '--is-ancestor', bev.commit, top]) === null) fouten.push('de bevriezingscommit is geen voorouder van de top');
    // Wijziging F en V4: geen finalisten, afgeleid uit de uitslagbestanden aan de top.
    const namen = (gitMag(['ls-tree', '--name-only', `refs/heads/${bev.tak}`, '--', `${UITSLAG_REL}/`]) ?? '').split('\n').filter(n => /^[^/]*\.json$/.test(n.split('/').pop() ?? '') && n.endsWith('.json'));
    fouten.push(...controleerGeenFinalisten(namen.map(n => ({ naam: n.split('/').pop()!, tekst: gitMag(['show', `refs/heads/${bev.tak}:${n}`]) ?? '' })),
      lb.regels.filter(r => r.soort === 'VOOR-RUN').map(r => r.id), lb.zonder.map(z => z.id)).map(f => `uitslag aan de top: ${f}`));
  }
  const kluisLb = o.test ? (o.logboek && existsSync(o.logboek) ? readFileSync(o.logboek, 'utf8') : null) : lbTekst;
  if (kluisLb === null) fouten.push('TEST: het logboek van --logboek bestaat niet');
  else fouten.push(...controleerKluisRegels(kluisLb, { blob: scriptBlob, toets: toetsBlob }, op.poging, op.blobs).map(f => `logboek${o.test ? ' (TEST)' : ' aan de top'}: ${f}`));
  // De kluismap, de uitvoermap en de slotmap.
  if (!existsSync(join(o.kluis, '_manifest.json'))) fouten.push(`in ${o.kluis} staat geen _manifest.json`);
  for (const [a, b2] of [[o.kluis, o.uit], [o.kluis, o.slotmap]] as const)
    if (binnen(a, b2) || binnen(b2, a)) fouten.push('de kluismap mag niet in de uitvoermap of de slotmap liggen, en omgekeerd');
  if (o.test) {
    const echt = echteKluisBestanden(o.kluis, new Set([...Object.values(KLUIS_BESTAND_HASHES), KLUIS_MANIFEST_SHA256]));
    if (echt.length) fouten.push(`TEST: de map bevat ${echt.length} bestanden van de echte kluis; een toets draait alleen op een zelfgemaakte kluis`);
  }
  // Wijziging G: vrije ruimte op de uitvoermap (of de dichtstbijzijnde map erboven die bestaat).
  let m = o.uit;
  while (!existsSync(m) && dirname(m) !== m) m = dirname(m);
  try { const s = statfsSync(m); if (s.bavail * s.bsize < MIN_VRIJ) fouten.push(`minder dan 200 MB vrij op de uitvoermap (${Math.floor((s.bavail * s.bsize) / 1048576)} MB)`); }
  catch { fouten.push('de vrije ruimte op de uitvoermap is niet te bepalen'); }
  if (fouten.length) throw new DataFout(`${VOORAF_KOP}:\n  ${fouten.join('\n  ')}`);
  const poging = op.poging;
  return {
    o, bev, bevSha, hashes: sh.hashes, manifestShaHoofd, head, top, scriptBlob, toetsBlob, poging,
    uitslagPad: join(o.uit, `${basis}.json`), uitvoerPad: join(o.uit, `${basis}.poging-${poging}.uitvoer.txt`),
    slotPad: join(o.slotmap, `${SLOT_NAAM}.poging-${poging}.lock`), meldingen,
  };
}

// De hashcontrole van de kluis (contract 10a), plus de vaste gegevens. Alleen hashen en het manifest
// lezen; geen reeksbestand wordt als candles ingelezen. Geeft de regels en de fouten.
function kluisHashFase(o: Opties): { hu: HashUitkomst; regels: string[]; fouten: string[] } {
  const hu = controleerKluisHashes(o.kluis, o.manifestSha);
  const regels = hu.regels.map(r => `  ${r}`), fouten = [...hu.fouten];
  if (!fouten.length && hu.manifest) {
    regels.push(`ja   ${Object.keys(hu.manifest.bestanden).length} reeksbestanden gelijk aan het manifest, geen ontbrekend en geen extra bestand`);
    if (o.vast) {
      const fv = controleerVast(hu.manifest, o.vast);
      fouten.push(...fv);
      if (!fv.length) regels.push(`ja   ${o.vast.reeksbestanden} reeksbestanden, ${o.vast.coins.tijd} en ${o.vast.coins.coin} coins, de primaire paden en de bestandshashes gelijk aan de vaste lijst${o.test ? ' (TEST: uit --vast)' : ' (docs/kluis-data.md)'}`);
    } else regels.push('TEST: zonder --vast: de vaste aantallen, primaire paden en bestandshashes zijn niet gecontroleerd');
  }
  return { hu, regels, fouten };
}

// Wijziging V1: alles wat geen opening is en geen candles van de kluis inleest, vóór het slot en vóór
// het pogingbestand (contract paragraaf 10 punt 2: hashcontrole en tellen zijn geen opening). Faalt er
// iets: een weigering zonder slot, zonder pogingbestand en zonder poging.
interface Voorbereid { v: Vooraf; ma: CagrBron; sets: ReturnType<typeof laadSets>; regels: string[]; repRegels: string[] }
async function voorbereid(o: Opties): Promise<Voorbereid> {
  const v = controleerVooraf(o);                                   // a
  const regels: string[] = [];
  const weiger = (wat: string, e: unknown): never => {
    if (e instanceof DataFout) throw new DataFout(`${VOORAF_KOP}:\n  ${wat}: ${e.message}`);
    throw e;
  };
  let ma: CagrBron, sets: ReturnType<typeof laadSets>;
  try {                                                             // b
    ({ ma } = await laadHarnas(s => regels.push(s)));
    if (JSON.stringify(eindTellingen()) !== JSON.stringify(v.bev.eindTellingen)) throw new DataFout('de bestanden per einddag van de hoofddata wijken af van de bevriezing');
    if (JSON.stringify(bevriesTelling().telling) !== JSON.stringify(v.bev.telling)) throw new DataFout('de telling van paragraaf 4 wijkt af van de bevriezing');
    sets = laadSets(s => regels.push(s));
  } catch (e) { return weiger('de hoofddata', e); }
  let repRegels: string[] = [];                                     // c
  if (o.zonderReproductie) regels.push('TEST: de reproductie van de bevroren reeksen is overgeslagen (--zonder-reproductie)');
  else {
    const rep = controleerReproductie(v.bev, sets);
    repRegels = rep.regels;
    regels.push('Reproductie van de bevroren reeksen op de hoofdset (paragraaf 10 punt 2), vóór de kluis open mag:', ...rep.regels.map(r => `  ${r}`));
    if (!rep.ok) throw new DataFout(`${VOORAF_KOP}:\n  de bevroren reeksen worden niet bit voor bit gereproduceerd; de kluis blijft dicht:\n  ${rep.regels.join('\n  ')}`);
    regels.push('ja   reproductie geslaagd: de kluis mag open');
  }
  const h = kluisHashFase(o);                                       // d
  if (h.fouten.length) throw new DataFout(`${VOORAF_KOP}:\n  de kluis klopt niet met het manifest of met de vaste gegevens:\n${h.regels.filter(r => !r.trimStart().startsWith('ja')).join('\n')}\n  ${h.fouten.join('\n  ')}`);
  regels.push(`Vooraf: SHA-256 van ${o.kluis}/_manifest.json en van ${Object.keys(h.hu.bestanden).length} reeksbestanden gelijk aan het manifest${o.vast ? ' en aan de vaste gegevens' : ''} (alleen gehasht, geen candles ingelezen)`);
  return { v, ma: ma!, sets: sets!, regels, repRegels };
}

// Het slot van deze poging: een nieuw bestand (`wx`) met fsync, direct vóór het pogingbestand.
function maakSlot(pad: string, poging: number, blob: string): void {
  mkdirSync(dirname(pad), { recursive: true });
  let fd: number;
  try { fd = openSync(pad, 'wx'); } catch { throw new DataFout(`Kluisrun draait niet: het slot ${pad} bestaat al (een andere opening was eerder)`); }
  try { schrijfAlles(fd, Buffer.from(slotInhoud(poging, blob))); fsyncSync(fd); } finally { closeSync(fd); }
}

// Alle uitvoer gaat ook naar het uitvoerbestand van deze poging (nieuw bestand). `direct` schrijft
// langs de onderschepping van de stille stand heen (voor de namen van de stappen); `stop` zet de
// stromen terug, zodat de laatste regel van het pogingbestand die van het script zelf is.
function startUitvoer(pad: string): { direct: (s: string) => void; stop: () => void } {
  mkdirSync(dirname(pad), { recursive: true });
  writeFileSync(pad, '', { flag: 'wx' });
  const origOut = process.stdout.write.bind(process.stdout) as (s: string) => boolean;
  const terug: [NodeJS.WriteStream, typeof process.stdout.write][] = [];
  for (const stroom of [process.stdout, process.stderr]) {
    const oud = stroom.write;
    terug.push([stroom, oud]);
    const orig = oud.bind(stroom) as (s: string) => boolean;
    stroom.write = ((chunk: string | Uint8Array) => {
      const s = typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8');
      appendFileSync(pad, s);
      return orig(s);
    }) as typeof stroom.write;
  }
  return { direct: s => { appendFileSync(pad, s); origOut(s); }, stop: () => { for (const [s, w] of terug) s.write = w; } };
}

// Wijziging V7: schrijven tot alle bytes weg zijn.
function schrijfAlles(fd: number, buf: Buffer): void {
  let af = 0;
  while (af < buf.length) af += writeSync(fd, buf, af, buf.length - af);
}

// Wijziging G: eerst <pad>.tmp (nieuw, `wx`) met fsync, dan onder zijn naam (link: faalt als het
// bestand al bestaat), dan de .tmp weg. Een achtergebleven .tmp telt als uitslag. `naLink` wordt
// aangeroepen zodra het bestand onder zijn naam staat.
function schrijfUitslag(pad: string, tekst: string, naLink: () => void): void {
  const tmp = `${pad}.tmp`;
  const fd = openSync(tmp, 'wx');
  try { schrijfAlles(fd, Buffer.from(tekst, 'utf8')); fsyncSync(fd); } finally { closeSync(fd); }
  linkSync(tmp, pad);
  naLink();
  unlinkSync(tmp);
  try { const d = openSync(dirname(pad), 'r'); try { fsyncSync(d); } finally { closeSync(d); } } catch { /* niet elk systeem kan een map fsyncen */ }
}

// --- de run ----------------------------------------------------------------------------------------

class AlGemeld extends DataFout {}

async function run(args: string[]): Promise<void> {
  const o = leesOpties(args);
  const { v, ma, sets, regels: voorRegels, repRegels } = await voorbereid(o);
  maakSlot(v.slotPad, v.poging, v.scriptBlob);
  const uitvoer = startUitvoer(v.uitvoerPad);
  const print = (s: string) => console.log(s);
  let fase = 'begin', geschreven = false;
  try {
    if (o.haak?.soort === 'wijzig-na-vooraf') appendFileSync(join(o.kluis, o.haak.pad), ' ');
    print(`=== kluisrun ${o.test ? 'TEST (zelfgemaakte kluis, geen echte opening)' : 'ECHT'}, poging ${v.poging} ===`);
    for (const m of v.meldingen) print(m);
    print(`Script ${SCRIPT_REL}: blob ${v.scriptBlob}; HEAD ${v.head}; top ${v.bev.tak} = ${v.top}`);
    print(`Toets ${TOETS_REL}: blob ${v.toetsBlob}; slot ${v.slotPad}`);
    print(`Node ${process.version} (bevroren: ${v.bev.node}); codegeneratie uit tekst: uit`);
    for (const [p, h] of Object.entries(v.hashes)) print(`ja   ${h}  ${p}`);
    print(`ja   bevriezingsbestand ${BEVROREN_REL} sha256 ${v.bevSha}, gelijk aan de regel BEVROREN aan de top`);
    print(`ja   data-manifest.json van de hoofddata sha256 ${v.manifestShaHoofd}`);
    print('ja   de loop is gestopt (VARIANTRONDE-DICHT aan de top); geen uitslagbestand met uitkomst kandidaat of bewezen: finalisten geen');
    print(`ja   logboek: KLUIS-SCRIPT${v.poging > 1 ? ` en KLUIS-CODEFIX tot en met poging ${v.poging}` : ''} passen bij de blobs`);
    print('Vóór het slot gecontroleerd (wijziging V1; hoofddata, reproductie en hashes):');
    for (const r of voorRegels) print(r);
    print('Regels vooraf (vastgelegd vóór het openen):');
    for (const r of REGELS_VOORAF) print(`  ${r}`);
    print(`Uitvoerbestand: ${v.uitvoerPad}`);

    fase = 'hashes van de kluis';
    print(`Kluis: ${o.kluis}`);
    print('SHA-256 van de kluis (contract 10a), opnieuw na het slot, vóór elke andere regel over de inhoud:');
    const h = kluisHashFase(o);
    for (const r of h.regels) print(r);
    if (h.fouten.length || !h.hu.manifest) throw new DataFout(`Kluisrun ongeldig: de kluis klopt na het slot niet meer met het manifest of de vaste gegevens:\n  ${h.fouten.join('\n  ')}`);
    const hu = h.hu as HashUitkomst & { manifest: KluisManifest };

    fase = 'kluisbestanden lezen';
    const ruwTijd = laadDeel(o.kluis, hu.manifest, 'tijd', TIJD);
    const ruwCoin = laadDeel(o.kluis, hu.manifest, 'coin', COIN);
    for (const [naam, ruw, p] of [['tijd', ruwTijd, TIJD], ['coin', ruwCoin, COIN]] as const) {
      print(`Deel ${naam}: ${ruw.length} coins, primaire reeks volgens het manifest, kwaliteitstellingen gelijk aan het manifest, geladen t/m ${p.tot}:`);
      for (const r of ruw) print(`  ${r.coin}: ${r.bestand}, ${r.totaal} candles, ${r.candles.length} naar het harnas t/m ${p.tot}, ${r.naTot} erna niet gebruikt`);
      print(`  R5, per reeks als aantal (t/m ${p.tot} / binnen de periode vanaf ${p.van}):`);
      for (const r of ruw) print(`  ${r.coin}: R2 weggelaten ${r.r2.totTot} / ${r.r2.periode}; R3 ${r.r3.totTot} / ${r.r3.periode}; volume 0 of R4 ${r.volume0.totTot} / ${r.volume0.periode}`);
    }
    const dTijd = periodeDatums(btcVan(ruwTijd).candles.map(c => datumVan(c.tijd as number)), TIJD);
    const dCoin = periodeDatums(sets.datums, COIN);
    // Wijziging H: de periodes van 10a, hard.
    if (dTijd.length !== 1186 || dCoin.length !== 722) throw new DataFout('Kluisrun ongeldig: de periodes hebben niet 1186 en 722 dagen');
    print(`Periode ${TIJD.naam}: ${dTijd.length} dagen, ${TIJD.van} t/m ${TIJD.tot}; ${COIN.naam}: ${dCoin.length} dagen, ${COIN.van} t/m ${COIN.tot}`);

    fase = 'rekenen';
    print('Rekenen (stille stand: tot het uitslagbestand gaat alleen de naam van elke stap naar buiten):');
    const r = rekenStil(stap => {
      const tijd = rekenTijd(ruwTijd, ma, stap);
      const coin = rekenCoin(ruwCoin, sets.markt, sets.datums, ma, stap);
      stap('het eindoordeel (paragraaf 11)');
      return { tijd, coin, oordeel: eindoordeel(tijd) };
    }, uitvoer.direct);
    if (!r.ok) {
      uitvoer.direct(`${TECHNISCH_MISLUKT} in stap ${r.stap} (${r.klasse}). De tekst van de foutmelding wordt niet getoond (stille stand). Er is geen uitslagbestand en geen uitslaggetal.\n`);
      throw new AlGemeld(`Kluisrun technisch mislukt in stap ${r.stap} (poging ${v.poging}); zie ${v.uitvoerPad}`);
    }
    const w = r.waarde!;
    fase = 'uitslagbestand';
    const bestand = {
      soort: o.test ? 'TEST' : 'ECHT',
      noot: o.test ? 'TOETS op een zelfgemaakte kluis met verzonnen prijzen. Geen kluisrun.' : 'De kluisrun van contract paragraaf 10, met nul finalisten.',
      poging: v.poging, script: { pad: SCRIPT_REL, blob: v.scriptBlob }, toets: { pad: TOETS_REL, blob: v.toetsBlob }, head: v.head, tak: v.bev.tak, top: v.top,
      node: process.version, bevroren: { pad: BEVROREN_REL, sha256: v.bevSha, commit: v.bev.commit }, hashes: v.hashes, manifestHoofddata: v.manifestShaHoofd,
      kluis: { map: o.kluis, manifestSha256: hu.manifestSha, reeksbestanden: hu.bestanden },
      reproductie: { gedaan: !o.zonderReproductie, regels: repRegels },
      finalisten: [] as string[], strategieen: ['mandje (kampioen, regel C)', 'Nu', 'BTC houden', 'BTC boven EMA200'],
      regelsVooraf: REGELS_VOORAF, lezingen: LEZINGEN, vreemdeSchrijfacties: r.vreemd,
      tijdkluis: w.tijd, coinkluis: w.coin, eindoordeel: w.oordeel,
    };
    if (!zonderGaten(bestand)) throw new DataFout('Kluisrun technisch mislukt: het uitslagobject bevat null, een lege plek of een niet-eindig getal; er is geen uitslagbestand');
    schrijfUitslag(v.uitslagPad, JSON.stringify(bestand, null, 1) + '\n', () => {
      geschreven = true;
      fase = 'na het uitslagbestand';
      if (o.haak?.soort === 'fout-na-uitslag') throw new DataFout('testhaak fout-na-uitslag');
    });
    print(`${UITSLAG_GESCHREVEN} ${v.uitslagPad}`);
    fase = 'de samenvatting';
    // Vanaf hier mogen getallen.
    if (r.vreemd > 0) print(`Let op: tijdens het rekenen zijn ${r.vreemd} schrijfacties onderdrukt.`);
    const pct = (x: number) => `${(x * 100).toFixed(2)}%`;
    for (const t of [w.tijd, w.coin]) {
      print(`${t.naam} (${t.periode.dagen} dagen, coins na stukken: ${t.coins.coinsNaStukken.join(', ')}):`);
      for (const [naam, s] of [['mandje', t.mandje], ['Nu', t.nu], ['BTC houden', t.btcHouden], ['BTC boven EMA200', t.btcBoven200]] as const)
        print(`  ${naam.padEnd(17)} CAGR ${pct(s.cagr)}, terugval ${pct(s.terugval)}, trades ${s.trades}, eind ${s.eindvermogen}`);
      print(`  gemiddeld g mandje min BTC houden ${t.gemiddeldMandjeMinBtcHouden}, min Nu ${t.gemiddeldMandjeMinNu}, min BTC boven EMA200 ${t.gemiddeldMandjeMinBtcBoven200}`);
    }
    print(`Eindoordeel: ${w.oordeel.oordeel}`);
    uitvoer.stop();
  } catch (e) {
    // Nooit de tekst van een onverwachte fout (die kan inhoud van een bestand bevatten); een eigen
    // DataFout van dit script en van loop.ts bevat alleen vaste tekst, namen en tellingen.
    const klasse = e instanceof Error ? e.constructor.name : typeof e;
    const k = ['DataFout', 'AlGemeld', 'TypeError', 'RangeError', 'SyntaxError', 'ReferenceError', 'Error'].includes(klasse) ? klasse : 'een andere klasse';
    if (geschreven) {
      // V7: de uitslag staat er; dit is geen technisch mislukte poging.
      uitvoer.direct(`${UITSLAG_GESCHREVEN} ${v.uitslagPad}. Daarna faalde de stap ${fase} (${k}); de tekst wordt niet getoond. De uitslag in het bestand geldt.\n`);
      uitvoer.stop();
      throw new DataFout(`Uitslagbestand geschreven (${v.uitslagPad}); daarna faalde de stap ${fase} (poging ${v.poging}). Dit is geen technisch mislukte kluisrun.`);
    }
    if (!(e instanceof AlGemeld)) {
      if (e instanceof DataFout) uitvoer.direct(`${e.message}\n`);
      uitvoer.direct(`${TECHNISCH_MISLUKT} in fase ${fase} (${k}).${e instanceof DataFout ? '' : ' De tekst wordt niet getoond.'} Er is geen uitslagbestand en geen uitslaggetal.\n`);
    }
    uitvoer.stop();
    throw new DataFout(e instanceof AlGemeld ? e.message : `Kluisrun technisch mislukt in fase ${fase} (poging ${v.poging}); zie ${v.uitvoerPad}`);
  }
}

async function vooraf(args: string[]): Promise<void> {
  const o = leesOpties(args);
  const { v, regels } = await voorbereid(o);
  for (const m of v.meldingen) console.log(m);
  console.log(`Script ${SCRIPT_REL}: blob ${v.scriptBlob}; toets ${TOETS_REL}: blob ${v.toetsBlob}; HEAD ${v.head}; top ${v.bev.tak} = ${v.top}`);
  for (const [p, h] of Object.entries(v.hashes)) console.log(`ja   ${h}  ${p}`);
  for (const r of regels) console.log(r);
  console.log(`ja   bevriezingsbestand sha256 ${v.bevSha}; volgende poging ${v.poging}; slot ${v.slotPad}; uitslag ${v.uitslagPad}`);
  console.log('Controles vooraf van de kluisrun: ja. Er is niets geschreven. Uit de kluis zijn alleen bestanden gehasht (contract paragraaf 10 punt 2: hashcontrole is geen opening); er is geen reeksbestand als candles ingelezen.');
}

const alsScript = process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (alsScript) {
  const [cmd, ...args] = process.argv.slice(2);
  const f = cmd === 'run' ? run : cmd === 'vooraf' ? vooraf : undefined;
  if (!f) { console.error('Gebruik: node --disallow-code-generation-from-strings --import tsx scripts/loop/kluis.ts run|vooraf --kluis <map> [--test --manifest-sha <hex> --uit <map> --slotmap <map> --logboek <bestand> [--vast <bestand>] [--worktrees <bestand>] [--haak <haak>] [--zonder-reproductie]]'); process.exit(1); }
  f(args).then(() => { process.exitCode = 0; }, e => {
    console.error(e instanceof DataFout ? `GEWEIGERD: ${e.message}` : `Onverwachte fout (${e instanceof Error ? e.constructor.name : typeof e}); de tekst wordt niet getoond.`);
    process.exitCode = 1;
  });
}
