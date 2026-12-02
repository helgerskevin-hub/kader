# De kluis: schone toetsdata voor de eindtoets

> **WAARSCHUWING: REKEN HIER NOOIT EEN UITKOMST OP UIT.**
> Dit is de enige schone data die er is. Geen rendement van een strategie, regel, poort, score of indicator-selectie, geen "even kijken of het werkt", geen koop-en-houd-vergelijking tussen coins. Eén blik op een uitkomst maakt de kluis waardeloos als eindtoets. `scripts/haal-kluis.mjs` telt alleen: aantallen, gaten, sprongen, dubbelingen, omzetfilters en hashes. Dezelfde waarschuwing staat bovenaan het script. Alles in dit document is geteld uit het manifest en uit de tijdstempels van de bestanden; er staat geen uitkomst uit prijzen in. Een paar controles kijken wel naar prijzen, maar alleen als kwaliteitstoets: de sprongcontrole (open tegen het vorige slot), de geldigheid van open, high, low en slot (bijvoorbeeld high niet onder low), de dagen zonder volume, de vergelijking tussen bronnen van dezelfde coin (dagen met meer dan 10 procent verschil) en het omzetfilter.

## Waarom een kluis

De 57 coins van `KLIMAAT_UNIVERSUM`, de 148 van `STANDAARD_UNIVERSUM` en de holdout van Binance-reeksen zijn al bekeken (`docs/algoritme-plan.md`). De portefeuillemetingen lopen van 15 nov 2019 tot nu. Een algoritme dat na veel verbeterrondes sterk lijkt, kan alleen eerlijk getoetst worden op data die niemand gezien heeft. Dat is de kluis, in twee delen: de tijdkluis (vóór 15 nov 2019) en de coinkluis (coins die nooit op Binance stonden, 2019 tot de einddatum).

## De vaste kluis

| | |
|---|---|
| Einddatum | 2026-11-29 (vast, schuift niet) |
| Script van de run | versie 4, sha256 `42e0c5e9562ea4c2997166bf30ddfb782e13ac3b006878f3454d90533a9257fb`, gelijk aan `scripts/haal-kluis.mjs` in commit `17c45ee` |
| Script nu | versie 6 (zie hieronder) |
| Run | run 2 op ai-workstation, 30 nov 2026, 26,7 minuten, exit 0 |
| SHA-256 van `_manifest.json` | `e45cf8d2af93ea606df5cd729caca6ae71f6ea936c6744fff30b5115799bdc01` |
| Bestanden | 75 reeksbestanden plus `_manifest.json`; elke sha256 staat in het manifest en in de bijlage onderaan |
| Vaste kopie | `/home/thom/dev/Kader-kluis-data/` op ai-workstation (buiten de repo en buiten elke worktree), byte voor byte gelijk aan de run, getoetst met `--controleer --uit=/home/thom/dev/Kader-kluis-data`: "Kluis ongewijzigd: 75 bestanden kloppen met het manifest" |
| Holdout-lijst gebruikt voor de controle | `/home/thom/dev/Kader-harnas/data/holdout/_verslag.json`, sha256 `4a580c21dab6483048737b529b03c9023639bbf9922f9c1653659b1c85a1b347` (352 bewaard, 646 bekeken) |

**Is het script tijdens run 2 veranderd?** Voor zover bekend is het script niet gewijzigd: laatste wijziging 19:19:28 UTC, vóór de start om 19:21:29 UTC; de hash na afloop is gelijk aan die van commit `17c45ee` (`42e0c5e9...`). Het manifest van versie 4 legt de scripthash niet vast, dus dit is afgeleid en niet bewezen.

**Wat versie 5 en 6 veranderden.** Controles, robuustheid bij een nieuwe run, manifest-metadata en tellingen. De ophaalregels waarmee run 2 zijn bestanden maakte, zijn niet gewijzigd, en `--controleer` en `--tel` lezen het manifest van run 2 ongewijzigd (dezelfde 75 hashes, dezelfde tellingen). Bij een **nieuwe** run zou wel iets anders gaan: TON blijft bij Bitfinex TON (de naamkaart zei GRAM), gepauzeerde Poloniex-markten die nooit gehandeld zijn worden overgeslagen, lege antwoorden worden opnieuw geprobeerd, `BINANCE_NAMEN` kent meer namen en is symmetrisch, een mislukt eerste venster laat de run falen, en het manifest krijgt de scripthash en meer velden. `--controleer` en `--tel` weigeren sinds versie 6 een ander manifest dan dat van deze kluis, tenzij `--ander-manifest`.

Alleen de tellingen van run 2 gelden. Run 1 (scriptversie 3, manifest `da4ff125...`) staat opzij in `data/kluis.oud-2026-11-30T19-21-29-253Z` in de worktree en is niet de kluis: daarna kwamen nog de reviewbevindingen (zie `docs/overdracht/kluis-toetsdata.md`).

## Hoe je hem ophaalt en controleert

```bash
node scripts/haal-kluis.mjs --einddatum=2026-11-29 --holdout=/pad/naar/data/holdout/_verslag.json
node scripts/haal-kluis.mjs --controleer
node scripts/haal-kluis.mjs --tel
node scripts/haal-kluis.mjs --zelftoets --holdout=/pad/naar/data/holdout/_verslag.json
```

- **Run 2 is definitief en wordt niet opnieuw gedraaid.** De commando's hierboven zijn er om de kluis te controleren en om te laten zien hoe hij gemaakt is.
- De einddatum moet een afgesloten dag zijn. De map `data/kluis/` moet leeg zijn. `--overschrijf` zou de bestaande kluis vlak vóór het schrijven hernoemen naar `data/kluis.oud-<tijdstip>` (er wordt niets gewist), en alleen als die map een `_manifest.json` heeft.
- Een nieuwe run hoort dezelfde reeksen te geven, maar bronnen kunnen achteraf waarden corrigeren. Er is niet getest dat een tweede run byte voor byte gelijk is. De vaste kopie en de manifest-hash hierboven zijn daarom de kluis, niet het commando.
- `--controleer` toetst elke sha256 en meldt ontbrekende, veranderde en extra bestanden. `--tel` toetst eerst dezelfde hashes en stopt bij een afwijking, en telt daarna alleen tijdstempels per deel: elk getal in de tabellen hieronder komt uit `--tel` (scriptversie 6, uitvoer in `/home/thom/dev/Kader-kluis-log/tel-v6.txt`; die map staat buiten de repo, op ai-workstation).
- `--zelftoets` toetst de controles van versie 5 zonder netwerk en zonder iets te schrijven, ook tegen de metadata van run 2 (uitvoer in `zelftoets-v6.txt` in dezelfde map). Zonder `--holdout=` zoekt het script het verslag in `data/holdout/` en in `/home/thom/dev/Kader-loop-data/holdout/`.
- Het script stopt als het holdout-verslag een ander is dan dat van deze kluis (sha256 hierboven, 352 bewaard, 646 bekeken), tenzij `--ander-holdout`.
- Het manifest bevat geen tijdstip en de lijsten erin zijn gesorteerd: dezelfde inhoud geeft dezelfde hash.

## Tellingen per deel

Alle dagtellingen gaan over de primaire reeks van elke coin (één per coin, zie verderop hoe die gekozen is).

| | Tijdkluis | Coinkluis |
|---|---|---|
| Coins | 24 | 23 |
| Reeksen (bestanden) | 48 | 27 |
| Eerste en laatste dag | 2011-08-18 t/m 2019-11-14 | 2019-01-01 t/m 2026-11-29 |
| Totale lengte in dagen | 3011 | 2890 |
| Dagen met minstens 1 coin | 3011 | 2890 |
| Dagen met minstens 5 coins | 1942 (eerste: 2014-05-19) | 2028 (eerste: 2021-05-12) |
| Dagen met minstens 10 coins | 595 (eerste: 2016-10-28) | 990 (eerste: 2024-03-15) |
| **Dagen met minstens 20 coins** | **0** | **722** (eerste: 2024-12-08) |
| Meeste coins op één dag | 13 | 23 |
| **Dagen waarop BTC data heeft** | **2191** (2011-08-18 t/m 2017-08-16) | **0** (BTC zit er niet in) |
| Dagen met minstens 10 coins én BTC | 293 | 0 |
| Gaten van meer dan 3 dagen (alle reeksen) | 23 | 3 |
| Gaten van 2 tot 3 dagen (alle reeksen) | 41 | 7 |
| Ontbrekende dagen binnen reeksen (alle reeksen) | 209 | 20 |
| Sprongen buiten 0,2 tot 5 keer het vorige slot | 41 | 0 |

**De tijdkluis haalt op geen enkele dag 20 coins.** Het maximum is 13 coins op één dag. Een marktbreedte over minstens 20 coins is in de tijdkluis dus nergens te bepalen; volgens paragraaf 10 punt 4 van het contract vervalt daar de breedte-eis. De BTC-voorwaarde is alleen te bepalen waar BTC data heeft: 2191 dagen, en 820 dagen niet (2017-08-17 t/m 2019-11-14). De coinkluis haalt 20 coins vanaf 2024-12-08 en daarna elke dag (722 dagen).

**BTC in de tijdkluis stopt op 2017-08-16**, de dag vóór de eerste Binance-USDT-candle van BTC. Van 2017-08-17 tot en met 2019-11-14 (820 dagen) heeft de tijdkluis wel altcoins maar geen BTC. Dagen met minstens 10 coins én BTC: 293 (alle in 2016 en 2017). Zie besluit (e) en "Besluiten".

### Coins per kalenderjaar

Een coin telt mee in een jaar als zijn primaire reeks in dat jaar minstens één dag heeft.

| Jaar | Tijdkluis: coins | waarvan 300+ dagen | dagen met 5+ coins | dagen met 10+ coins | dagen met BTC | Coinkluis: coins | waarvan 300+ dagen | dagen met 10+ coins | dagen met 20+ coins |
|---|---|---|---|---|---|---|---|---|---|
| 2011 | 1 | 0 | 0 | 0 | 136 | | | | |
| 2012 | 1 | 1 | 0 | 0 | 366 | | | | |
| 2013 | 2 | 1 | 0 | 0 | 365 | | | | |
| 2014 | 7 | 4 | 227 | 0 | 365 | | | | |
| 2015 | 8 | 7 | 365 | 0 | 365 | | | | |
| 2016 | 10 | 8 | 366 | 65 | 366 | | | | |
| 2017 | 12 | 8 | 365 | 314 | 228 | | | | |
| 2018 | 18 | 4 | 301 | 123 | 0 | | | | |
| 2019 | 15 | 3 | 318 | 93 | 0 | 3 | 2 | 0 | 0 |
| 2020 | | | | | | 4 | 4 | 0 | 0 |
| 2021 | | | | | | 5 | 4 | 0 | 0 |
| 2022 | | | | | | 5 | 5 | 0 | 0 |
| 2023 | | | | | | 8 | 6 | 0 | 0 |
| 2024 | | | | | | 21 | 8 | 292 | 24 |
| 2025 | | | | | | 23 | 22 | 365 | 365 |
| 2026 | | | | | | 23 | 23 | 333 | 333 |

De tijdkluis loopt in 2019 tot 14 nov (318 dagen), de coinkluis in 2026 tot 29 nov (333 dagen).

**De vraag was minstens 25 coins en 2014. Dat haalt de tijdkluis niet.** In 2014 zijn het 7 coins (BTC, LTC, DOGE, DASH, XMR, XLM, XRP), vanaf 2016-10-28 zijn het op sommige dagen 10, en het hoogste aantal op één dag is 13. Over de hele tijdkluis zijn het 24 coins, maar nooit tegelijk. De oorzaak: alle bronnen geven alleen markten die vandaag nog bestaan (de altcoins van 2014 en 2015 die verdwenen zijn, zoals NXT of MAID, ontbreken), en elke coin wordt afgekapt op de dag vóór zijn eerste Binance-USDT-candle, wat bij de grote coins in 2017 en 2018 valt.

## Deel 1: de tijdkluis (vóór 15 nov 2019)

**Wat er schoon is.** Binance-historie vanaf listing is in meting C t/m L bekeken. Per coin telt alleen het deel vóór zijn eerste Binance-USDT-candle, onder alle namen die Binance voor die coin gebruikte (`BINANCE_NAMEN` in het script, bijvoorbeeld BCH ook als BCC en BCHABC, A ook als EOS). Een coin die nooit een Binance-USDT-paar had, is tot 14 nov 2019 schoon. De bestanden bevatten alleen dat schone deel. Een Binance-controle zonder eenduidig antwoord sluit de coin uit.

**De harde toets tegen de gemeten lijsten.** In versie 4 (run 2) liet een coin de run falen als hij als "nooit op Binance" uitkwam en letterlijk in de 148, de 57 of de holdout stond (het voorvoegsel `1000`, `1000000` of `1M` viel alleen aan de kant van de lijst weg). Hij ving dus geen coin die onder een andere naam in een lijst stond, en geen coin die te laat op Binance werd gevonden. In versie 5 vergelijkt de toets alle namen van een coin (zijn ticker, `BINANCE_NAMEN`, `TIJD_ALIAS` en `BINANCE_ALIAS` van de app) en haalt het voorvoegsel aan beide kanten weg. Precies: "nooit op Binance" wordt gevangen voor de 148, de 57 en de holdout; "te laat gevonden" alleen voor de 352 bewaarde holdoutcoins, want alleen daarvan kent het verslag de eerste candle. Een coin die alleen in de 148 of de 57 staat en door een ontbrekende naam te laat lijkt te beginnen, wordt niet gevangen. `--zelftoets` heeft beide regels op de metadata van run 2 toegepast: geen enkele coin had gefaald, en `in148`, `in57` en `inHoldout` blijven voor alle 24 coins gelijk.

**Bronnen** (gratis, zonder sleutel of account, neutrale User-Agent zonder projectnaam, pauze per host):
- Poloniex (`/markets/{symbol}/candles`, `DAY_1`, max 500 per verzoek, achteruit gepagineerd): BTC-genoteerde paren vanaf 2014 en USDT-paren vanaf 2015. BTC-paren zijn omgerekend naar USD met **Bitstamp BTC/USD** van dezelfde dag: open en slot met het BTC/USD-open en -slot, high en low met het gemiddelde van BTC/USD-open en -slot (begrensd zodat high niet onder open of slot ligt en low er niet boven), omzet met dat gemiddelde. Dat is niet dezelfde bron: Poloniex had pas vanaf feb 2015 een USDT-markt. Zulke reeksen hebben `afgeleidViaBtcUsd: true`.
- Bitfinex (`/v2/candles/trade:1D:t{PAIR}/hist`, max 10000, 30 verzoeken per minuut): USD-paren, BTC en LTC vanaf 2013, de rest vanaf 2016 of later.
- Bitstamp (`/api/v2/ohlc/{market}/`, `step=86400`): USD-markten, BTC/USD vanaf 2011-08-18. Perpetuals vallen af.
- Coinbase Exchange (`/products/{id}/candles`, `granularity=86400`, max 300): USD-producten vanaf 2015.

**Geschrapt**: Kraken (alleen de laatste 720 candles), CryptoCompare (sleutel verplicht), CoinGecko (maximaal 365 dagen terug zonder betaling), CoinPaprika (geen historie in het gratis plan), Yahoo Finance (geen officiële documentatie), Gemini (alleen recente candles).

**Schoon bereik per coin.** "Lijsten" zegt in welke gemeten lijst de coin staat (148, 57, holdout). Dat de coin daar staat is geen lek: alleen zijn Binance-periode is gemeten, en die zit niet in de kluis.

| Coin | Schoon bereik (primaire reeks) | Eerste Binance-USDT-candle | Primaire reeks | Reeksen | Lijsten |
|---|---|---|---|---|---|
| BAT | 2018-08-22 t/m 2019-03-03 | 2019-03-04 | poloniex BAT_USDT | 1 | 148, 57 |
| BCH | 2017-08-14 t/m 2017-11-10 | 2017-11-11 | poloniex BCH_USDT | 1 | 148, 57 |
| BNT | 2018-10-19 t/m 2019-08-16 | 2020-02-06 | poloniex BNT_USDT | 1 | 148 |
| BTC | 2011-08-18 t/m 2017-08-16 | 2017-08-17 | bitstamp btcusd | 4 | 148, 57 |
| DASH | 2014-02-07 t/m 2019-03-27 | 2019-03-28 | poloniex DASH_BTC (afgeleid) | 3 | holdout |
| DOGE | 2014-01-21 t/m 2019-07-04 | 2019-07-05 | poloniex DOGE_BTC (afgeleid) | 2 | 148, 57 |
| ETC | 2016-07-24 t/m 2018-06-11 | 2018-06-12 | poloniex ETC_BTC (afgeleid) | 3 | 148, 57 |
| ETH | 2015-08-08 t/m 2017-08-16 | 2017-08-17 | poloniex ETH_USDT | 4 | 148, 57 |
| IOTA | 2017-06-12 t/m 2018-05-30 | 2018-05-31 | bitfinex IOTUSD | 1 | holdout |
| KNC | 2018-08-15 t/m 2019-08-15 | 2020-06-12 | poloniex KNC_USDT | 1 | 148, holdout |
| LEO | 2019-05-20 t/m 2019-11-14 | nooit | bitfinex LEOUSD | 1 | geen |
| LSK | 2018-08-31 t/m 2019-11-14 | 2020-02-06 | poloniex LSK_USDT | 1 | geen |
| LTC | 2013-05-19 t/m 2017-12-12 | 2017-12-13 | bitfinex LTCUSD | 5 | 148, 57 |
| MANA | 2018-10-12 t/m 2019-11-14 | 2020-08-06 | poloniex MANA_USDT | 1 | 148, 57 |
| PNK | 2018-11-01 t/m 2019-11-14 | nooit | bitfinex PNKUSD | 1 | geen |
| REP | 2019-04-09 t/m 2019-11-14 | 2020-06-12 | coinbase REP-USD | 1 | geen |
| SC | 2018-08-31 t/m 2019-11-14 | 2020-07-06 | poloniex SC_USDT | 1 | geen |
| SNT | 2018-08-15 t/m 2019-08-16 | 2023-05-19 | poloniex SNT_USDT | 1 | geen |
| TRX | 2018-01-24 t/m 2018-06-10 | 2018-06-11 | bitfinex TRXUSD | 1 | 148, 57 |
| XLM | 2014-08-11 t/m 2018-05-30 | 2018-05-31 | poloniex XLM_BTC (afgeleid) | 2 | 148, 57 |
| XMR | 2014-05-19 t/m 2019-03-14 | 2019-03-15 | poloniex XMR_BTC (afgeleid) | 3 | holdout |
| XRP | 2014-08-14 t/m 2018-05-03 | 2018-05-04 | poloniex XRP_BTC (afgeleid) | 4 | 148, 57 |
| ZEC | 2016-10-28 t/m 2019-03-20 | 2019-03-21 | poloniex ZEC_USDT | 3 | holdout |
| ZRX | 2018-08-31 t/m 2019-02-27 | 2019-02-28 | poloniex ZRX_USDT | 2 | 148, 57 |

KNC staat in de holdout (bewaard); BNT, LSK, REP, SC en SNT bekeek de holdout als te kort of te dun. Hun Binance-periode begint pas in 2020 of later, hun kluisdeel ligt ervoor.

**Uitgesloten in de tijdkluis** (met reden in `tijd.uitgesloten` in het manifest):
- A (EOS, sinds 2025 Vaulta), ALGO, ATOM, BSV, LINK, QTUM, XTZ: minder dan 60 schone candles vóór hun eerste Binance-USDT-candle. Die drempel (`MIN_TIJD_CANDLES`) stond al in versie 2 van het script, vóór elke run.
- RRT: de Recovery Right Token van Bitfinex, een vordering uit de hack van augustus 2016 die Bitfinex terugkocht. Uitgesloten na run 1 en vóór run 2, om het soort token (geen marktmunt), niet om een prijs of een telling: in run 1 is alleen de naam en het bereik van de reeks bekeken.

**Gemarkeerd, niet uitgesloten**:
- PNK (Kleros, Bitfinex): de reeks is dun. 204 candles met 175 ontbrekende dagen, 19 gaten van meer dan 3 dagen en 1 sprong (2019-07-04, een kwaliteitstelling). Na de knipregel blijft er weinig aaneengesloten over.
- LEO (de token van Bitfinex zelf, vanaf 2019-05-20): een beurstoken, geen gewone altcoin.
- De Poloniex-USDT-markten van 2015 (DASH, XLM, XMR, XRP, LTC) zijn dun: veel dagen zonder volume (XLM 180, XRP 162, DASH 139) en 40 van de 41 sprongen. Geen van die reeksen is primair.

**Hergebruikte en hernoemde tickers nagelopen.** Alle 24 coins zijn naam voor naam bekeken. Geen ticker in de tijdkluis hoort vóór 2019 bij een andere munt dan erna: XLM is de oude STR (Poloniex hernoemde), DASH is de oude Darkcoin (zelfde munt, nieuwe naam), KNC en REP zijn de oude versies van tokens die later migreerden (zelfde project). `A_USDT` bij Poloniex (Vaulta, sinds 2025) heeft geen data vóór 2019; EOS wordt via `TIJD_ALIAS` onder A geteld en valt af op zijn Binance-start van 2018-05-28. Via een alias of de naamkaart van de bron kwamen binnen: `bitfinex:ALG->ALGO`, `bitfinex:BCHN->BCH`, `bitfinex:DSH->DASH`, `bitfinex:IOT->IOTA`, `coinbase:EOS->A`, `poloniex:BCHSV->BSV`, en vier namen zonder schone data (`bitfinex:ETH2X->ETH2`, `LIFIII->LIF3`, `OPX->OP`, `WHBT->WBT`). `bitfinex:TON->GRAM` is een oude naam uit de naamkaart van Bitfinex; TON heeft geen data vóór 2019, dus het had geen gevolg. Sinds versie 5 staan alle hernoemingen van die naamkaart expliciet in `BITFINEX_KAART` (TON blijft daar TON), en een nieuwe hernoeming die een gemeten coin raakt laat de run falen.

**Primaire reeks.** Per coin is primair de reeks met de vroegste start, bij gelijke start de niet-afgeleide, dan de langste. Bij DASH, DOGE, ETC, XLM, XMR en XRP is de primaire reeks daardoor afgeleid via BTC/USD terwijl er ook een echte USD-reeks is die later begint. Zie besluit (d).

## Deel 2: de coinkluis (2019 tot de einddatum)

Coins die nooit een Binance-USDT-paar hadden, van OKX, KuCoin en Gate, van 1 jan 2019 tot 29 nov 2026.

**Filters** (`docs/algoritme-plan.md` paragraaf 2): geen stablecoins, fiat, goud, wrapped of leveraged tokens, geen oude of nieuwe ticker van een bekende coin, minstens 400 dagcandles, mediane dagomzet minstens 1 miljoen USDT. "Nooit een Binance-USDT-paar" wordt per coin getoetst met de huidige exchangeInfo, met de klines-endpoint onder alle namen (die levert ook gedelistte paren) en met de voorvoegsels `1000`, `1000000` en `1M`. Daarna nog een harde toets. In versie 4 (run 2): een kandidaat die letterlijk in de 148, de 57 of de holdout-lijst (alle 646 bekeken namen) stond, liet de run falen; het voorvoegsel viel alleen aan de kant van de lijst weg. In versie 5 gaat dezelfde toets over alle namen van de coin, met het voorvoegsel aan beide kanten weg, en weigert hij ook elke naam uit `ZELFDE_COIN`. Toegepast op de 23 coins van run 2: geen enkele had gefaald.

**Bronnen**:
- OKX (`/api/v5/market/history-candles`, `bar=1Dutc` want `1D` opent op UTC+8, `limit` 300; de officiële docs zeggen "The maximum is 300", nagelezen op 30 nov 2026; omzet uit `volCcyQuote`). OKX leverde 9 reeksen.
- KuCoin (`/api/v1/market/candles`, `type=1day`, max 1500). KuCoin leverde 3 reeksen.
- Gate (`/api/v4/spot/candlesticks`, `interval=1d`, alleen afgesloten candles). Gate leverde 15 reeksen.
- Bybit is niet gebruikt; niet gemeten of het extra coins zou geven.

**Hoe de 3302 USDT-paren afvielen**: 1038 staan nu op Binance (exchangeInfo), 2 stonden er ooit (klines), 0 onbekend, 318 vielen af op stablecoin, wrapped, hefboom of bekende ticker, 495 waren te jong volgens hun listtijd, en van de 1449 opgehaalde paren voldeden er 1422 niet aan 400 candles of 1 miljoen mediane omzet. Over: 27 reeksen van 23 coins.

**De coinlijst, naam voor naam**:

| Coin | Bronnen | Primair | Schoon bereik (primaire reeks) |
|---|---|---|---|
| ATH | okx | okx | 2024-06-12 t/m 2026-11-29 |
| BRETT | gate | gate | 2024-03-25 t/m 2026-11-29 |
| CORE | okx | okx | 2023-02-08 t/m 2026-11-29 |
| CRO | okx | okx | 2020-01-01 t/m 2026-11-29 |
| CSPR | okx | okx | 2021-05-12 t/m 2026-11-29 |
| DEEP | gate | gate | 2024-10-14 t/m 2026-11-29 |
| DOG | gate | gate | 2024-04-25 t/m 2026-11-29 |
| FARTCOIN | gate, kucoin | gate | 2024-12-19 t/m 2026-11-29 |
| GRASS | gate | gate | 2024-10-28 t/m 2026-11-29 |
| GT | gate | gate | 2019-04-21 t/m 2026-11-29 |
| H | gate | gate | 2025-06-25 t/m 2026-11-29 |
| KAS | gate, kucoin | gate | 2023-03-21 t/m 2026-11-29 |
| KCS | kucoin | kucoin | 2019-01-05 t/m 2026-11-29 |
| MERL | okx | okx | 2024-04-19 t/m 2026-11-29 |
| MEW | okx | okx | 2024-04-15 t/m 2026-11-29 |
| MOG | gate | gate | 2024-03-12 t/m 2026-11-29 |
| MOODENG | gate, okx | gate | 2024-09-27 t/m 2026-11-29 |
| OKB | okx | okx | 2019-01-01 t/m 2026-11-29 |
| PI | okx, gate | okx | 2025-02-20 t/m 2026-11-29 |
| POPCAT | gate | gate | 2024-03-15 t/m 2026-11-29 |
| RATS | gate | gate | 2023-11-15 t/m 2026-11-29 |
| SAFE | gate | gate | 2024-04-23 t/m 2026-11-29 |
| SPX | gate | gate | 2024-12-08 t/m 2026-11-29 |

Zelf nagelopen op stablecoins, wrapped tokens en andere tickers van bekende coins: er zit geen stablecoin, wrapped of gestakete token in, en geen coin is een oude of nieuwe naam van iets uit de 148, de 57 of de holdout (BEAM/BEAMX, RON/RONIN en dergelijke komen niet voor). Wel valt op: OKB, GT en KCS zijn de tokens van de drie bronbeurzen zelf, CRO is de token van Crypto.com, en de meeste andere coins zijn memecoins of jonge tokens uit 2024 en 2025 (BRETT, DOG, FARTCOIN, MEW, MOG, MOODENG, POPCAT, RATS, SPX). CORE is Core DAO (OKX vanaf 2023), niet de oudere cVault-token met dezelfde ticker.

## Kwaliteitscontrole

Alles wordt geteld en benoemd, niets wordt gerepareerd of geknipt in de bestanden. Per reeks staat in het manifest (`kwaliteit`): gaten van meer dan 3 dagen, gaten van 2 tot 3 dagen, ontbrekende dagen in totaal, sprongen (alleen de datum), de stukken die na de knipregel overblijven, dubbele tijden (en hoeveel daarvan andere waarden hadden), niet-numerieke rijen, dagen zonder volume, ongeldige candles, niet-UTC-middernacht, onbevestigde candles die de bron als lopend markeerde, `onvolledigeHistorie`, en bij afgeleide reeksen `dagenWeggevallenZonderBtcUsd`.

**Gaten van meer dan 3 dagen** (26):
- Tijdkluis (23): Bitfinex 2016-08-02 tot 2016-08-10 (8 dagen) in BTC, ETC, ETH en LTC, de handelsstop na de hack van Bitfinex; daarvan is alleen LTC primair. PNK: 19 gaten tussen 2019-02-21 en 2019-11-14.
- Coinkluis (3): KCS bij KuCoin, 2019-01-21 tot 2019-01-26, 2019-01-26 tot 2019-01-30 en 2019-02-02 tot 2019-02-06, in de eerste weken van de reeks.

**Gaten van 2 tot 3 dagen**: tijdkluis 41 (PNK 37, LTC bij Bitfinex 3 in 2013, ETH bij Coinbase 1 aan het begin), coinkluis 7 (alle KCS, begin 2019). Geen bron toont een vast patroon op de paginanaad (bij Coinbase bijvoorbeeld geen ontbrekende candle per 300 dagen), dus de paginatie heeft geen off-by-one.

**Sprongen** (41, alle in de tijdkluis): Poloniex DASH_USDT 11 (apr tot jun 2015), XLM_USDT 23 (mrt tot sep 2015), XRP_USDT 3 (feb en mrt 2015), LTC_USDT 2 (mrt en jun 2015), XMR_USDT 1 (2015-02-18), allemaal in de dunne eerste maanden van de Poloniex-USDT-markten; en PNK 1 (2019-07-04). Alleen PNK is primair. Sprongen zijn een kwaliteitstelling (open buiten 0,2 tot 5 keer het vorige slot), geen uitkomst.

**Andere tellingen**: 1 dubbele tijd (GT bij Gate, zelfde waarden), 15 onbevestigde candles weggelaten (coinkluis), 2 ongeldige candles (Poloniex ETH_USDT en XLM_USDT), 0 niet-UTC-middernacht, 0 reeksen met onvolledige historie. De Bitstamp BTC/USD-referentie is volledig opgehaald (3011 candles). `dagenWeggevallenZonderBtcUsd` is 0 in alle afgeleide reeksen: Bitstamp heeft een candle op elke dag, ook in de storing van 5 tot 9 januari 2015. Of de candles van die dagen handel bevatten is niet apart gecontroleerd. Er is geen terugvalbron ingebouwd.

**Mislukte verzoeken: 4**, alle bij Poloniex: `COOL_USDT`, `GASSOL_USDT`, `TRUMPWIF_USDT`, `TUCKER_USDT`. Geen storing: Poloniex geeft voor deze markten HTTP 200 met een leeg antwoord. Ze staan op `PAUSE` met een listingdatum in 2099 en zijn nooit gehandeld. Ze tellen ook als "eerste venster mislukt" (4, alle Poloniex). Ze hebben geen data vóór 2019 en hun ontbreken verandert de tijdkluis niet. Sinds versie 5 slaat het script zulke markten vooraf over (gelogd als "nooit gehandeld"), probeert het een leeg antwoord nog twee keer, en laat een overgebleven mislukt eerste venster de run falen, tenzij die markt met een reden in `EERSTE_VENSTER_TOEGESTAAN` staat. Een paginalus die op zijn maximum eindigt, zet nu `onvolledigeHistorie`.

## Dubbelingen

- **Met de 148 en de 57**: de coinkluis bevat geen enkele coin uit de 148 of de 57 (getoetst in het script en nog eens los op het manifest). De tijdkluis bevat 14 coins uit de 148 (BAT, BCH, BNT, BTC, DOGE, ETC, ETH, KNC, LTC, MANA, TRX, XLM, XRP, ZRX), waarvan 12 ook in de 57, maar alleen hun periode vóór de eerste Binance-USDT-candle.
- **Met de holdout**: de coinkluis bevat geen enkele holdout-coin. De tijdkluis bevat DASH, IOTA, KNC, XMR en ZEC uit de holdout (bewaard), plus BNT, LSK, REP, SC en SNT die de holdout als te kort of te dun bekeek, weer alleen vóór hun Binance-start.
- **Tussen bronnen**: in de tijdkluis hebben 11 coins meer dan één reeks (BTC, DASH, DOGE, ETC, ETH, LTC, XLM, XMR, XRP, ZEC, ZRX), in de coinkluis 4 (FARTCOIN, KAS, MOODENG, PI). Alleen de primaire reeks telt in de tellingen; de andere staan in het manifest met het aantal overlappende dagen en het aantal dagen waarop de slotkoersen meer dan 10 procent uiteenlopen (een controle op de bron, geen uitkomst). Tussen de coinkluis-bronnen is dat aantal overal 0. In de tijdkluis vallen de grote aantallen allemaal op de dunne Poloniex-USDT-markten van 2015 (DASH 181, XLM 204, XMR 154, XRP 149 dagen).
- **Tussen de delen**: geen coin staat in beide delen.

## Beperkingen

- **Overlevingsbias in beide delen**: alle paarlijsten zijn de huidige lijsten van de beurzen. Coins die verdwenen zijn, staan er niet in.
- **Het omzetfilter van de coinkluis** gebruikt de mediaan over de hele periode, dus ook de toekomst van elke reeks, zoals bij de holdout.
- **`BINANCE_NAMEN` is met de hand gemaakt.** Op 30 nov 2026 aangevuld met hernoemingen die elk getoetst zijn tegen de klines-endpoint van Binance (`data-api.binance.vision`, die ook gedelistte paren levert): NPXS/PUNDIX, ERD/EGLD, STORM/STMX, GXS/GXC, TOMO/VIC, KEEP en NU/T, EOS/A, KLAY/KAIA, GAL/G, MFT/HIFI, EPS/EPX, POLY/POLYX, GNT/GLM, STRAT/STRAX, BQX/VGX, DAR/D, WAX/WAXP, MC/BEAMX, CGLD/CELO. In versie 5 (na run 2) nog RON/RONIN (Binance noteert RONIN vanaf 2024-02-05, RON bestaat daar niet), COCOS/COMBO, BZRX/OOKI, en de andere richting van GXS/GXC, XZC/FIRO, VEN/VET, LEND/AAVE, MIOTA/IOTA en FET/AGIX/OCEAN/ASI; geen van die namen hoort bij een coin in de kluis, dus de bestanden van run 2 waren hetzelfde gebleven. Een naam die nog ontbreekt, kan een coin onterecht schoon laten lijken. De harde toets vangt dat alleen voor coins die (onder een van hun bekende namen) in de 148, de 57 of de holdout staan.
- **High en low van de afgeleide reeksen** zijn een benadering, zie besluit (c).
- **Bronkwaliteit**: de Bitstamp-volume-eenheid staat niet in de docs (in een proef was het basisvolume); de limieten van Coinbase en Poloniex staan niet in de docs, de pauzes zijn voorzichtig gekozen en er is geen 429 gezien.

## Wat elk deel wel en niet kan bewijzen

**Tijdkluis.** Wel: of de regels en de BTC-voorwaarde van de poort standhouden in jaren die buiten de afsteljaren liggen: BTC van 2011-08-18 t/m 2017-08-16 (2191 dagen) en altcoins vanaf 2014 (7 coins in 2014, 12 in 2017). Niet: de marktbreedte van de poort, want er zijn nooit 20 coins tegelijk; de keuze van de coin, want de coins zijn de overlevers van de huidige beurslijsten; en alles na 2017-08-16 met BTC, want daar ontbreekt BTC (zie (e)). Met 13 coins op zijn hoogst en 24 in totaal is een mandje van tientallen coins hier niet na te bootsen.

**Coinkluis.** Wel: of de regels ook werken op coins die niet door de keuze voor Binance zijn gekozen, vanaf 2024-12-08 met minstens 20 coins per dag (722 dagen, bijna twee jaar). Niet: de klimaatpoort, want BTC zit niet in de coinkluis; BTC staat in alle sets, dus de BTC-voorwaarde van de poort is overal dezelfde; en niets over de jaren vóór 2024, toen er minder dan 10 coins waren. De coins zijn grotendeels memecoins en beurstokens van 2024 en 2025, dus de kluis zegt iets over "coins buiten Binance" in die jaren, niet over altcoins in het algemeen.

Voor paragraaf 14 punt 1 van het contract: de coinkluis is 2890 dagen lang, maar het deel met 20 of meer coins is 722 dagen (ongeveer 8 blokken van 91 dagen). De tijdkluis is 3011 dagen lang, maar BTC heeft er 2191 dagen en de breedte-eis is er nergens te toetsen.

## Besluiten die open stonden: (c), (d) en (e)

(c), (d) en (e) komen uit de opdracht waarmee deze branch werd gemaakt; (a) en (b) bestaan niet. Het contract nummert zijn besluiten 1 tot en met 4 in paragraaf 14 van `docs/algoritme-loop-plan.md`.

**(c) High en low van de BTC-afgeleide reeksen.** Het gaat om 9 bewaarde reeksen (Poloniex tegen BTC: DASH, DOGE, ETC, ETH, LTC, XLM, XMR, XRP, ZEC); 6 daarvan zijn primair (DASH, DOGE, ETC, XLM, XMR, XRP).
- Optie 1, laten staan zoals nu (benadering met het gemiddelde van BTC/USD-open en -slot, begrensd door open en slot). Gevolg: regels die high of low gebruiken (ATR, swing-low-stop) rekenen op die coins op een benadering; regels op het slot merken niets.
- Optie 2, high en low leegmaken in die reeksen. Gevolg: elke regel met ATR of een stop op de low kan op die coins tot hun eerste echte USD-reeks niet draaien, en de tijdkluis vóór 2015 bestaat dan voor zulke regels alleen uit BTC en LTC.
- **Aanbeveling: optie 1.** De regels van de loop (mandje, poort, log-groei) werken op het slot, en de benadering staat per reeks in het manifest (`afgeleidViaBtcUsd`). Wie in de eindtoets een regel met high of low draait, meldt dat bij de uitslag.

**(d) Een afgeleide reeks als primaire boven een echte USD-reeks.** Geldt voor DASH, DOGE, ETC, XLM, XMR en XRP.
- Optie 1, zoals nu: de vroegste start is primair. Gevolg: deze coins beginnen in 2014 (DASH, DOGE, XMR, XLM, XRP) of 2016 (ETC); de prijs is omgerekend met een andere beurs.
- Optie 2, een echte USD-reeks gaat voor als die er is. Gevolg: DASH, XLM, XMR en XRP beginnen een jaar later, op de dunne Poloniex-USDT-markten van 2015 met veel dagen zonder volume en 38 van de 41 sprongen; DOGE begint pas in aug 2018 en ETC vier dagen later. In 2014 blijven dan alleen BTC en LTC over.
- **Aanbeveling: optie 1.** De afgeleide reeksen zijn langer en hebben geen sprong en geen gat, de echte USD-reeksen van 2015 wel.

**(e) BTC na 2017-08-16 in de tijdkluis.** BTC is afgekapt op zijn Binance-start, dus de BTC-voorwaarde van de poort heeft van 2017-08-17 tot 2019-11-14 geen data.
- Optie 1, de tijdkluis voor elke toets met de poort laten eindigen op 2017-08-16. Gevolg: 2191 dagen met BTC; 2017-08-17 t/m 2019-11-14 valt voor die toetsen weg; het altcoin-deel van die periode blijft alleen bruikbaar voor regels zonder poort.
- Optie 2, BTC van een andere bron (Bitstamp) ook na 2017-08-16 meenemen. Gevolg: de BTC-koers van die jaren is op Binance al bekeken in meting C t/m L, en BTC van een andere beurs is dezelfde munt in dezelfde periode, dus dat deel is niet schoon.
- **Aanbeveling: optie 1.** Een schone toets weegt zwaarder dan een langere; dat 2017-08-17 t/m 2019-11-14 ontbreekt, staat dan bij de uitslag.
- Ook bij optie 1 geldt: het altcoin-deel van 2017-08-17 tot 2019-11-14 is schoon per coin (vóór de eigen Binance-start), maar valt in een periode waarvan het marktregime via BTC en de 57 al gemeten is. Het is dus niet blind voor het regime.

(e) is inmiddels beslist, zie "Besluiten" hieronder.

## Besluiten

**Van Thom (eigenaar, 30 nov 2026), doorgegeven door de orchestrator:**

- **De eindtoets** is de tijdkluis als bindende toets (`p` < 0,05), plus alleen het teken (beter of slechter) op de coinkluis.
- Daarmee is **(e)** beslist: voor de toets eindigt de tijdkluis waar BTC stopt.
- De bindende toets loopt van 2014-05-19 (de eerste dag met minstens 5 coins, uit `--tel`) t/m 2017-08-16: 1186 dagen, 14 blokken van 91 dagen (13 hele plus een rest van 3 dagen). De coinkluis-toets loopt van 2024-12-08 t/m 2026-11-29: 722 dagen.

**Door de orchestrator overgenomen op aanbeveling van deze branch (geen besluit van Thom):**

- **(c)**: high en low van de afgeleide reeksen blijven staan.
- **(d)**: de afgeleide reeks blijft primair.
- Beide gelden tenzij de eindreview van het contract anders uitwijst.

De uitwerking staat in paragraaf 10a van `docs/algoritme-loop-plan.md`. Dat document is vanuit deze branch niet gewijzigd.

## Bijlage: alle bestanden met hun SHA-256

| Bestand | Candles | SHA-256 |
|---|---|---|
| `coin/gate/BRETT__BRETT_USDT.json` | 980 | `ea2cee9041cb095adc0e337f67b1bfb86d1b276887ba13028b2f6320f8433c3c` |
| `coin/gate/DEEP__DEEP_USDT.json` | 777 | `d1c15ccebe29a55ae594ca34d468c860e8c52e0d2dd2dfc7500ca1127e777aef` |
| `coin/gate/DOG__DOG_USDT.json` | 949 | `ae5f1ab54ab5ad0950160f600e5a9aa1946a35c0e0640494084cb73bb85574dd` |
| `coin/gate/FARTCOIN__FARTCOIN_USDT.json` | 711 | `286be38755ab59661d30d6a6a3717d9d0cb5c61660b823d0e030372ef6b10b9d` |
| `coin/gate/GRASS__GRASS_USDT.json` | 763 | `bb881a929a9c60bfc23af798f918291cf2ef2fc33278f2b24fa97160a3665ed6` |
| `coin/gate/GT__GT_USDT.json` | 2780 | `2dadfa8eafaf72be9883b5c13609da844b83d8ff6dc283e0b69d62553298d80f` |
| `coin/gate/H__H_USDT.json` | 523 | `7999022c39d767175f24ebf8a7a1c03dbddc3473ac6d670d70d07a2708e5b906` |
| `coin/gate/KAS__KAS_USDT.json` | 1350 | `13078975ed40d1dce67f3e786d6be5f359eaca37f35ffabf16c5c204ab8b2620` |
| `coin/gate/MOG__MOG_USDT.json` | 993 | `004162e31b16a85cd541a502707dfb3fcfea90190ef4f56c2e14a30d5e8b3e69` |
| `coin/gate/MOODENG__MOODENG_USDT.json` | 794 | `b0d2d74c9d020efcea81d651d753cedb38d6daccad0eef7842510036b0731ddd` |
| `coin/gate/PI__PI_USDT.json` | 648 | `2616df31650cd1e4e5d3f35f7bbd03dea2428aed20abfdd76ea549c7b41c2e6a` |
| `coin/gate/POPCAT__POPCAT_USDT.json` | 990 | `5e655f35aefdf75d499d427c67d6cecf20cda24b85b837661ed8f39658749be2` |
| `coin/gate/RATS__RATS_USDT.json` | 1111 | `b05757d0126d8b35500f804fb701b545fc8a4027b757e1cc0a8093f4dbc51fd4` |
| `coin/gate/SAFE__SAFE_USDT.json` | 951 | `5b96691641d03975e411070ce9790f6641412e94b1095f3314307422c4db797d` |
| `coin/gate/SPX__SPX_USDT.json` | 722 | `f38ff3c11f4708cfbe34205a8e76b168ce3738740f8fa9543d251893a7e47978` |
| `coin/kucoin/FARTCOIN__FARTCOIN-USDT.json` | 711 | `ac7761e67d47094667eae530b5adcab5381cff4d82e3d92310a2ee4c5a212d98` |
| `coin/kucoin/KAS__KAS-USDT.json` | 1304 | `f7566f36f53b63b8bf607c1e4e1cfbd29ef273c0720add6c38b26cf66fe54760` |
| `coin/kucoin/KCS__KCS-USDT.json` | 2866 | `91cb3248486755aed84ca18b99269fa1a1af0ecd7ddeb043e65cfe77c5827633` |
| `coin/okx/ATH__ATH-USDT.json` | 901 | `c3c330a6111a5b24eb21a19769b8a6d6ca959dd61f1e463b0b9e12b6ede6865b` |
| `coin/okx/CORE__CORE-USDT.json` | 1391 | `ba369604170d7eac3318ddc983d5e1b645f0b078932cf56ac0ea0febde375ff9` |
| `coin/okx/CRO__CRO-USDT.json` | 2525 | `bd5b31707e14cc29024ab0b3f3267583ad331317a137662ce52636e737eb1a12` |
| `coin/okx/CSPR__CSPR-USDT.json` | 2028 | `b9168624dbc985abcb8a7bc171104c85939881224d50ea3e1d3e010feed1928b` |
| `coin/okx/MERL__MERL-USDT.json` | 955 | `ed6f302c93626d116791659c39f929c33fa9f81c9956b6b10bc26d28abdcbd5a` |
| `coin/okx/MEW__MEW-USDT.json` | 959 | `39c68f9fefbcac3e5ae0623e08b86247a63de7f1877daaf8653a72c85826c32a` |
| `coin/okx/MOODENG__MOODENG-USDT.json` | 745 | `d23714fc09f1cf8c48dba84926f6cfc5703f2432628ad05a98e87eeb51ba8d50` |
| `coin/okx/OKB__OKB-USDT.json` | 2890 | `48adcae48c4eab15e3106cc40e9634614d17523b66673a9e964cdd9d02802aa4` |
| `coin/okx/PI__PI-USDT.json` | 648 | `7aea4b6d52a67bc2514510295e5d5cf0d4903bc6db2513b416f9d0caf4e2b755` |
| `tijd/bitfinex/BTC__BTCUSD.json` | 1593 | `a557b61fa12d5d3c9ec7c20b29ea3eef4b0166876a09313aef440626f3efe0db` |
| `tijd/bitfinex/DASH__DSHUSD.json` | 755 | `89956c069a90f861a8aa3c8d3c79160cdcea1f0cda1ad43ec1ce9fc42c761fe2` |
| `tijd/bitfinex/ETC__ETCUSD.json` | 679 | `27a3806fcf5734029b9a831ba14aa85a042c88036121d6d1e97b5cc3728d61fd` |
| `tijd/bitfinex/ETH__ETHUSD.json` | 519 | `d0dc0705d9479921d57eac786ce416080cc8f2d7fb8e670b9ee7a5c13ef5c12f` |
| `tijd/bitfinex/IOTA__IOTUSD.json` | 353 | `a87ae25dc2c8892840cf974be06c18444e2d57113a469c8f9ee072e96f3ad428` |
| `tijd/bitfinex/LEO__LEOUSD.json` | 179 | `b5a1b99a2177df0d65c271043ecfc1fad835d2bf02c88ff39428af8354627481` |
| `tijd/bitfinex/LTC__LTCUSD.json` | 1658 | `2a5ed509ef3ba42d77cfe7743f02dc3693245f719b50a79b7c0444fcf303cc0f` |
| `tijd/bitfinex/PNK__PNKUSD.json` | 204 | `dbc69cf08bd2f069e563c3c3b11b050542fcf6211dd27d3c819984a181b44990` |
| `tijd/bitfinex/TRX__TRXUSD.json` | 138 | `25eb24be615217d06c917d19b1719052d792be555b18c03d889706a36b234b46` |
| `tijd/bitfinex/XMR__XMRUSD.json` | 835 | `71134e486c3999ba990534f075f51762625544a0731382700211adee125efe85` |
| `tijd/bitfinex/XRP__XRPUSD.json` | 350 | `68be91ae75fa034dee915d06259cf04eda366a84f3878a52ae947543c98a442a` |
| `tijd/bitfinex/ZEC__ZECUSD.json` | 873 | `22e130dd04eb82458b60c40e55e21c53588744cbd0f8f38e81f1c3f66b102364` |
| `tijd/bitstamp/BTC__btcusd.json` | 2191 | `1b3b5cf27e42f5e1695d24b0e380dc11669ed66dbe06ccacfcca0382600f7464` |
| `tijd/bitstamp/LTC__ltcusd.json` | 180 | `ad207c463337d956e0cf240e486dbd8e146e2135f5230df9dcc1287855cdf200` |
| `tijd/bitstamp/XRP__xrpusd.json` | 504 | `9cc6389caed5f32ba2dd0db965e2da81be5e9c7494444feff9ccec8c907acd90` |
| `tijd/coinbase/BTC__BTC-USD.json` | 759 | `748b3688e6df56717a3584525308e659297c55e51c08d086a067253315de2a8f` |
| `tijd/coinbase/ETH__ETH-USD.json` | 454 | `112f92d2739de0f586719223e9c1e537949fe9941b4fedaa0dff37039a816956` |
| `tijd/coinbase/LTC__LTC-USD.json` | 483 | `9bc10bba13f4794629beb76dd7a24471d3eb24058a892fa87b219cf3e0de6a45` |
| `tijd/coinbase/REP__REP-USD.json` | 220 | `990d7c7f482127968476225f5502b7662b6d8a1d06c3e65c51cb764bd450b8a1` |
| `tijd/coinbase/ZRX__ZRX-USD.json` | 139 | `de31a7a85557542af14088bdace7883efaf762a4309386349081241518433bed` |
| `tijd/poloniex/BAT__BAT_USDT.json` | 194 | `da045e794e5d222d35fd023eaf8789218ff2055b61bc8022dc4c573af16860c2` |
| `tijd/poloniex/BCH__BCH_USDT.json` | 89 | `3ef7eaca3d8d35a2706a45b27cfcd86d114307d8911d83b203f4f756ea2d4466` |
| `tijd/poloniex/BNT__BNT_USDT.json` | 302 | `650cbceb9003a6f6ace3e068fc3d89817dee51bd7029ebc4a263a5fefd8cfc6e` |
| `tijd/poloniex/BTC__BTC_USDT.json` | 910 | `f6aee8be7c1ed6f3e64ed6291fea0c5e9252c2ec26b1916f8be3bfd5e1766604` |
| `tijd/poloniex/DASH__DASH_BTC.json` | 1875 | `1287c0c5d990dcfb806cd7401e5fccf97207215c82eb463c6e1f3ec663444d49` |
| `tijd/poloniex/DASH__DASH_USDT.json` | 1500 | `87f577843d5a037ca76f3471abf2634527c3b6a8c6fe63fd2a4198f40292f095` |
| `tijd/poloniex/DOGE__DOGE_BTC.json` | 1991 | `420fca310ebed9607fde62caf80e54ccbf7857d1fe63f287c69331ec29f488f8` |
| `tijd/poloniex/DOGE__DOGE_USDT.json` | 308 | `6c993dd0b931e585347f6805ce7ba23f59d5b329a6b592fe59024ce0031ecddc` |
| `tijd/poloniex/ETC__ETC_BTC.json` | 688 | `2f13f40184e23b076bc016433a0e2d9604a73ca724c9b60302a1bd2cb00a6a27` |
| `tijd/poloniex/ETC__ETC_USDT.json` | 684 | `ce8f177b81e754fdaa15403c54e2d940f5efb2a2d4115f819dcb67bb96d61d38` |
| `tijd/poloniex/ETH__ETH_BTC.json` | 740 | `b830662c03fdcb42a9928f1928a447529c7ae590ef0321956c9894154f3a87b4` |
| `tijd/poloniex/ETH__ETH_USDT.json` | 740 | `1d39d578b462130b240c1b3f1e9707d51005d9f003173f9e745c5ebd7c2be34b` |
| `tijd/poloniex/KNC__KNC_USDT.json` | 366 | `932994071738d947ce073b76a61bd439521fa564b6655286ae5b8c1434237a54` |
| `tijd/poloniex/LSK__LSK_USDT.json` | 441 | `c1e273eb23d5721acdec2f6b23d4c274cf8f8f62d37e02db01300ea08bd90f43` |
| `tijd/poloniex/LTC__LTC_BTC.json` | 1425 | `1ea145bb4c99899c57e284906bf5922d2d305c9245b4cb3e5287afb6df4ee154` |
| `tijd/poloniex/LTC__LTC_USDT.json` | 1012 | `89ba7e2e4d4709714f85533826e8f3a0d6a1e93d72d687f5fbe8a0090051ec25` |
| `tijd/poloniex/MANA__MANA_USDT.json` | 399 | `e64b887dde44811c13bf20715485d8458c4cf78b339f98cfd60db23508810bbc` |
| `tijd/poloniex/SC__SC_USDT.json` | 441 | `448152d92fa54bbdaf8ab49adf7fda2695e457976b640b735555fe8fa387bbad` |
| `tijd/poloniex/SNT__SNT_USDT.json` | 367 | `e036e411553192e63d7a17b4cfb49adb682c68f328d8a94b7705c275b9603def` |
| `tijd/poloniex/XLM__XLM_BTC.json` | 1389 | `a8f821599eb514f3ba117ee3db9c3ddd06f541a27b4f668c08e735a65c7e15ae` |
| `tijd/poloniex/XLM__XLM_USDT.json` | 1177 | `b276e0e16270a1c10370b4acefbe02e7a53f5c3c6e83a5e7b0f522925ca76158` |
| `tijd/poloniex/XMR__XMR_BTC.json` | 1761 | `72c93a62c110da6ac0d5d6721f06c3c915b09f4fb5c3fbbc9043a6af35490a0e` |
| `tijd/poloniex/XMR__XMR_USDT.json` | 1487 | `224c930cf1abcdfd856cffb246acecd9b49c6dfe90c86163dbc547ec3c5efef5` |
| `tijd/poloniex/XRP__XRP_BTC.json` | 1359 | `ba3d9aa787cb9bc9fe61f611a427f28f68c566df817e62561595ad741b04a2d0` |
| `tijd/poloniex/XRP__XRP_USDT.json` | 1169 | `14dfc757ab3a6bb4c58ec0d771982ed4dc9e5923ef5c7f23a5983e6db4348029` |
| `tijd/poloniex/ZEC__ZEC_BTC.json` | 874 | `71ce6024e3e24538eb41e38f2cc1614b98a71b6dd0a5d92b26b6bca821670a5b` |
| `tijd/poloniex/ZEC__ZEC_USDT.json` | 874 | `63d6224e1437ce7f95196f334f00c0c776ba2ba92f264bfcd136a2875fd5b65d` |
| `tijd/poloniex/ZRX__ZRX_USDT.json` | 181 | `36577f22d2f9b658e22b29d44c7c1e91712714da6248b3a597740bb801ce9ff0` |
