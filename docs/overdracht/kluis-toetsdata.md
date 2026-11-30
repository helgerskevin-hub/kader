# Overdracht: de kluis met schone toetsdata

Stand: gestopt op 30 nov 2026 omdat de pc uitgaat. **De ophaalrun is niet afgemaakt**, er is geen `_manifest.json` en `data/kluis/` is niet bruikbaar. Het script (`scripts/haal-kluis.mjs`) staat in deze branch, de data moet op de nieuwe machine opnieuw opgehaald worden.

## De harde regel

**Niemand berekent een rendement, uitkomst, score of koop-en-houd-vergelijking op kluisdata.** Ook geen "even kijken of het werkt". Dit is de enige schone data die er is; één blik op een uitkomst maakt hem waardeloos als eindtoets. Alleen tellen, gaten en sprongen zoeken, en omzet filteren. Dit staat ook bovenaan het script.

## De oorspronkelijke brief (letterlijk)

> Task: Bouw `scripts/haal-kluis.mjs` dat dagcandles ophaalt die nog nooit in een Kader-meting zaten, controleer de kwaliteit, en beschrijf de inhoud, zonder ook maar één strategie-uitkomst op die data te berekenen.
>
> Scope:
> - Begin met `git fetch origin` en zet je branch op `origin/main`. Controleer `git status --short --branch`.
> - Nieuw: `scripts/haal-kluis.mjs` (repo-root, zelfde stijl als `scripts/haal-holdout.mjs`), uitvoer naar `data/kluis/` met een `_manifest.json`. Nieuw document `docs/kluis-data.md`.
> - Niets in `app/src/**`, niets in `app/scripts/meting-*.ts`, niets in `docs/metingen.md`.
>
> Twee delen:
> 1. Tijdkluis: dagelijkse OHLCV van vóór 15 nov 2019, zo ver terug als de bron gaat (streef naar 2014), voor minstens 25 coins die toen bestonden, in USD of USDT. Alleen gratis publieke API's zonder sleutel en zonder account (kandidaten om na te gaan in hun officiële documentatie: Poloniex, Bitfinex, Kraken, Bitstamp, Coinbase, CryptoCompare). Een BTC-genoteerd paar omrekenen via BTC/USD van dezelfde bron mag, als het in het document staat. Let op: van de 57 en 148 coins is de Binance-historie vanaf hun listing (vroegst aug 2017) al bekeken in meting C t/m L. Schoon is dus alleen: elke coin vóór zijn eerste Binance-candle, en coins die niet in de 148 en niet in de holdout zitten. Leg per coin het schone datumbereik vast in het manifest.
> 2. Coinkluis: coins die nooit een Binance-USDT-paar hadden (dus niet in de 148 en niet in de holdout), van twee of drie andere beurzen met een publieke candle-API (bijvoorbeeld OKX, Bybit, KuCoin, Gate, Coinbase), van 2019 tot nu. Zelfde filters als `docs/algoritme-plan.md` paragraaf 2: geen stablecoins, fiat, goud, wrapped of leveraged tokens, geen oude of nieuwe ticker van een bekende coin, minstens 400 dagcandles, mediane dagomzet minstens 1 miljoen USD.
>
> Kwaliteitscontrole (dit mag, en moet):
> - Gaten van meer dan 3 dagen en sprongen waar de open buiten 0,2 tot 5 keer het vorige slot ligt (de knipregel uit `docs/algoritme-plan.md` 6a): tel en benoem ze, repareer niets stilzwijgend.
> - Dubbelingen met de 148, met de holdout en tussen de bronnen onderling.
> - Per kalenderjaar: hoeveel coins hebben data, zodat duidelijk is vanaf welke datum een marktbreedte over minstens 20 coins te bepalen is.
> - Vaste einddatum als argument, en een hash per bestand in `_manifest.json`, zodat later te controleren is dat de kluis niet veranderd is.
>
> Done when:
> - `node scripts/haal-kluis.mjs` draait opnieuw uit te voeren en vult `data/kluis/`.
> - `docs/kluis-data.md` beschrijft: bronnen en hun beperkingen, aantal coins per jaar per deel, bekende gebreken, het schone bereik per coin, en in gewone taal wat elk deel wel en niet kan bewijzen (tijdkluis: de klimaatpoort en bull- en bearfases 2014 t/m 2019 buiten de afsteljaren; coinkluis: de keuze van de coin).
> - Haalt de tijdkluis de 25 coins of 2014 niet, dan staat er eerlijk wat er wel is en vanaf wanneer.
> - Gecommit op je branch. Niet pushen, geen PR.
>
> Constraints (hard):
> - GEEN rendementen van een strategie, regel, poort, score of indicator-selectie op kluisdata. Geen "even kijken of het werkt". Ook geen koop-en-houd-vergelijkingen tussen coins. Alleen tellen, gaten en sprongen zoeken, en omzet filteren. Dit is de enige schone data die er is; één blik op een uitkomst maakt hem waardeloos. Zet dezelfde waarschuwing bovenaan het script en bovenaan het document.
> - Geen API-sleutels, geen accounts, geen betaalde bronnen, geen persoonsgegevens in verzoeken (neutrale User-Agent). Respecteer rate limits met pauzes.
> - Lees de officiële API-documentatie van een bron voordat je hem gebruikt; gok geen endpoints.
> - Nederlands, geen em-dashes.
>
> Process: implement (delegate to executor subagents with explicit model where useful), then run a SEPARATE oh-my-claudecode:code-reviewer and a verifier subagent (draait het script, controleert het manifest en dat er nergens een rendement berekend wordt), fix findings, re-review.
>
> Report back: what changed, verification evidence (aantallen coins per jaar per deel, aantal gaten en sprongen), open issues.

Achtergrond uit dezelfde brief: Kader is een persoonlijke Android-app die crypto-signalen geeft, long-only, op dagcandles. De 57 coins van `KLIMAAT_UNIVERSUM` en de 148 van `STANDAARD_UNIVERSUM` zijn gebruikt om af te stellen, de holdout van 359 andere Binance-reeksen is op 12 nov 2026 één keer gebruikt. De portefeuillemetingen lopen van 15 nov 2019 tot nu. De eigenaar wil een verbeterloop met een eindtoets op data die niemand ooit gezien heeft. Een andere sessie bouwt `app/scripts/meting-vergelijk.ts` en schrijft in `docs/metingen.md`; daar blijf je vanaf.

## Aanvullingen van de orchestrator (letterlijk)

Twee dingen die de loop van de kluis nodig heeft, te noemen in `docs/kluis-data.md`:

> (1) de totale lengte van elk deel in dagen en het aantal dagen met minstens 20 coins, en (2) per deel het aantal dagen waarop BTC zelf data heeft. Alleen tellen, geen rendementen.

De orchestrator vroeg ook om te melden of een bron weigert of te traag is, en om bij een hangende run de oorzaak te zoeken of de bron over te slaan en dat in `docs/kluis-data.md` te noteren.

Voor de overdracht (de orchestrator citeert Thom): "Doe een volledige handover naar een Fable 5.2 sessie op ai-workstation zodat deze pc gewoon uit kan. Was eigenlijk de bedoeling dat het daar op draaide. Dus stop hier. En ga verder op ai-workstation op dezelfde manier". Daarom is "niet pushen" uit de brief vervangen door "wip-commit en push van de branch". Een PR blijft verboden. Dat het ophalen op ai-workstation opnieuw moet gebeuren is een gevolg: `data/` zit in `.gitignore`.

Om (1) en (2) te kunnen leveren staat in het script al een telmodus (alleen tellen, geen prijzen): `node scripts/haal-kluis.mjs --tel` na een volledige run. Die staat nog niet in `docs/kluis-data.md` omdat er nog geen volledige run is.

## Wat er in deze branch staat

- `scripts/haal-kluis.mjs` (versie 2, na de eerste review). Draait beide delen tegelijk, schrijft `data/kluis/tijd/<bron>/<COIN>__<paar>.json`, `data/kluis/coin/<bron>/<COIN>__<paar>.json` en `_manifest.json` met een sha256 per bestand. Opties: `--einddatum=JJJJ-MM-DD`, `--uit=<map>`, `--overschrijf` (zet een bestaande map opzij, wist niets), `--controleer` (alleen hashes toetsen), `--tel` (alleen tellen).
- `docs/kluis-data.md`: **concept**, zonder tellingen, zie het document zelf.
- Dit document.

## Het commando en de duur

```powershell
node scripts/haal-kluis.mjs --einddatum=2026-11-29
```

Die einddatum moet mee blijven gaan, anders is de kluis niet dezelfde. De einddatum moet een afgesloten dag zijn (vóór vandaag, UTC). De map `data/kluis/` mag niet bestaan of moet leeg zijn (of gebruik `--overschrijf`).

Duur: de afgebroken run haalde het coin-deel tot 1250 van 1451 paren in ruim een half uur (de logregel van 1250 stond om 16:37, de run begon rond 16:07). Hoe lang het tijd-deel nodig heeft is niet tot het einde gemeten: Bitfinex mag maar 30 verzoeken per minuut (2,3 s pauze per paar), de rest is sneller. Reken op 45 tot 60 minuten voor alles. Draai het in de achtergrond en lees het logbestand.

Daarna: `node scripts/haal-kluis.mjs --controleer` en `node scripts/haal-kluis.mjs --tel`, en leg de sha256 van `_manifest.json` (die het script aan het eind print) vast in `docs/kluis-data.md`.

## Tellingen die er al zijn

Alles hieronder komt van een **afgebroken run** (versie 2 van het script, einddatum 2026-11-29), niet van een volledige. Gebruik het alleen als richting.

- Coinkluis, instrumentenlijsten: 3302 USDT-paren op OKX, KuCoin en Gate samen. Daarvan 1038 al op Binance volgens exchangeInfo, 2 extra gevonden met de klines-controle (gedelist maar nog wel candles), 0 met onbekende Binance-status, 316 weggefilterd (stablecoin, wrapped, hefboom, bekende ticker), 495 te jong volgens listtijd. Over bleven 1451 paren om te halen.
- Coinkluis, opgehaald: 1250 van 1451 paren bekeken, **25 voldeden** aan minstens 400 dagcandles en 1 miljoen USDT mediane dagomzet. Het filter is dus streng; reken op een coinkluis van enkele tientallen reeksen (en minder unieke coins, dezelfde coin kan op twee beurzen staan).
- Tijdkluis: 69 ruwe reeksen van 33 coins verzameld voor de Binance-snede (Poloniex 30 markten met data voor 15 nov 2019, Bitfinex, Bitstamp, Coinbase). Er zijn 51 reeksbestanden geschreven voordat de run stopte. Aantallen per jaar, gaten en sprongen: **niet bekend**, het manifest ontbreekt.
- Gemeten bij de eerste proef (korte tests, niet de run): Poloniex LTC/BTC begint op 2014-01-18; Poloniex BTC/USDT op 2015-02-19; Bitfinex LTC/USD op 2013-05-19; Bitstamp BTC/USD op 2011-08-18; Coinbase ETH-USD op 2016-05-18. Binance eerste USDT-candle: BCH 2017-11-11 (via de oude naam BCC), BSV 2018-11-16 (BCHSV), LTC 2017-12-13, XMR 2019-03-15, DASH 2019-03-28, IOTA 2018-05-31, XEM 2020-11-24, SC 2020-07-06.

Wat dit al zegt: de tijdkluis haalt de 25 coins in 2014 vrijwel zeker niet. Poloniex geeft via de huidige API alleen markten die nu nog bestaan (de oude altcoins van 2014 zoals NXT of MAID ontbreken), en Bitfinex begint in 2013 alleen met BTC en LTC; de andere coins volgen in 2016 of 2017. Hoeveel het er in 2014 echt zijn, moet de volledige run laten zien. Zeg dat eerlijk in `docs/kluis-data.md`.

## Bronnen: gekozen en geschrapt

Tijdkluis, gekozen:
- **Poloniex** (api-docs.poloniex.com/spot/api/public/market-data): `GET /markets/{symbol}/candles`, `interval=DAY_1`, max 500. Gemeten: met alleen `endTime` komen de laatste 500 candles tot dat moment terug, dus achteruit pagineren. Het eigen BTC-paren-bestand (BTC-genoteerd) is vanaf 2014 de langste bron; BTC-paren worden omgerekend naar USD met **Bitstamp BTC/USD** (Poloniex had pas vanaf feb 2015 een USDT-markt). Dat wijkt af van "dezelfde bron" en moet in het document staan. High en low zijn dan een benadering (zie manifest `afgeleidMethode`).
- **Bitfinex** (docs.bitfinex.com/reference/rest-public-candles): `/v2/candles/trade:1D:t{PAIR}/hist`, max 10000, 30 verzoeken per minuut. Kolomvolgorde `[MTS, OPEN, CLOSE, HIGH, LOW, VOLUME]`.
- **Bitstamp** (www.bitstamp.net/api/): `/api/v2/ohlc/{market_symbol}/`, `step=86400`. Gemeten: met `end` komt het laatste blok `limit` terug en doet `start` niets, dus achteruit pagineren. BTC/USD begint 2011-08-18. De lijst bevat ook perpetuals (`btcusd-perp`); die zijn net uitgesloten in het script.
- **Coinbase Exchange** (docs.cdp.coinbase.com/exchange/reference/exchangerestapi_getproductcandles): `granularity=86400`, max 300, kolommen `[time, low, high, open, close, volume]`.

Tijdkluis en coinkluis, geschrapt:
- **Kraken**: de docs zeggen dat `OHLC` maximaal de laatste 720 candles geeft en dat oudere data niet op te halen is.
- **CryptoCompare**: antwoord 401, sleutel verplicht (gemeten). Niet gebruikt.
- **CoinGecko**: HTTP 401, publieke gebruikers mogen maar 365 dagen terug (gemeten). **CoinPaprika**: HTTP 402, historie vóór het laatste etmaal niet in het gratis plan (gemeten). **Yahoo Finance**: geen officiële documentatie en gaf 400 op 2014. **Gemini**: de gratis candle-endpoint gaf alleen recente data.

Coinkluis, gekozen:
- **OKX** (okx.com/docs-v5/en, `GET /api/v5/market/history-candles`): `bar=1Dutc` (de gewone `1D` opent op UTC+8, gelezen in de docs), `limit` max 300, `after` pagineert terug, 9 kolommen `[ts,o,h,l,c,vol,volCcy,volCcyQuote,confirm]`, quotevolume = index 7. Instrumenten via `/api/v5/public/instruments?instType=SPOT`.
- **KuCoin** (kucoin.com/docs-new, market/get-klines): `type=1day`, max 1500, `startAt`/`endAt` in seconden, kolommen `[time, open, close, high, low, volume, turnover]` (volgorde afgeleid uit het voorbeeld en een live test, niet als tekst in de docs gevonden).
- **Gate** (gate.com/docs/developers/apiv4 en gateapi-go `SpotApi.md`): `GET /spot/candlesticks`, `interval=1d`, max 1000 punten, `from`/`to` in seconden (niet samen met `limit`), kolommen `[t, quote-volume, close, high, low, open, base-volume, closed]` (volgorde gecontroleerd met een live test).
- **Bybit** is niet gekozen: drie beurzen volstonden voor de opdracht. Niet gemeten of Bybit extra coins zou geven.

## Reviewbevindingen (eerste review, `oh-my-claudecode:code-reviewer`)

Verwerkt in versie 2 van het script (niet opnieuw gereviewd):
- Coinkluis keek alleen naar de huidige Binance-lijst; nu krijgt elke kandidaat een klines-controle (die levert ook gedelistte paren) en telt "onbekend" als afwijzing.
- Een mislukte Binance-controle gold als "nooit gehad"; nu alleen HTTP 400 met code -1121 (symbool bestaat niet) telt als nooit.
- Hernoemde coins lekten (BCH was ook BCC en BCHABC, BSV was BCHSV): `BINANCE_NAMEN` in het script, vroegste candle onder alle namen.
- Prefix-tickers als `1000SATS`/`1MBABYDOGE` op Binance tegen `SATS`/`BABYDOGE` bij bronnen: `metVoorvoegsel`.
- Stille afkapping van de paginatie: foutcodes van OKX en KuCoin worden gecontroleerd, elk mislukt verzoek komt met status en volledige URL in `mislukteVerzoeken`, en een mislukt venster midden in een reeks zet `onvolledigeHistorie` op die reeks.
- Bestandsnaam-botsing na aliassen: de paarnaam zit nu in de bestandsnaam en `schrijf` stopt bij een dubbele naam.
- Overschrijfbeveiliging: weigert in elke niet-lege map, `--overschrijf` zet de map opzij in plaats van te wissen, `--deel` is weg.
- Verworpen rijen, onbevestigde candles en door de Binance-snede weggelaten candles worden geteld; de manifest-hash wordt geprint; argumenten worden strikt gecontroleerd; de einddatum moet een afgesloten dag zijn.

Nog open (niet gedaan):
- High en low van de BTC-afgeleide reeksen zijn een benadering. De reviewer wilde ze liefst leeg laten; ik heb ze laten staan met een duidelijke vermelding in het manifest (`afgeleidMethode`). Beslis dit voor de eindtoets.
- De primaire reeks per coin is de vroegste start; een afgeleide reeks kan dus primair zijn boven een echte USD-reeks. Staat in het manifest per coin met de andere reeksen als controle.
- Overlevingsbias: alle lijsten zijn de huidige lijsten van de beurzen. Het omzetfilter van de coinkluis kijkt over de hele periode, dus ook naar de toekomst van elke reeks.
- `BINANCE_NAMEN` is met de hand gemaakt en kan onvolledig zijn. Controleer hem tegen de rename-historie van Binance.
- Ticker-hergebruik: bij Poloniex staat een `A_USDT`-reeks (de huidige ticker `A` is een andere coin dan wat die ticker vroeger was, en in de 148 staat `A` ook). De sprongcontrole vangt alleen prijssprongen. Controleer alle coins in de tijdkluis op hergebruikte of hernoemde tickers voordat iemand de data gebruikt.
- Een tweede review na de fixes en de verifier-controle (draait het script, controleert het manifest en dat er nergens een rendement berekend wordt) zijn **niet** gedaan.

## Wat nog moet gebeuren

1. Volledige run op ai-workstation (commando hierboven), logbestand bewaren.
2. `--controleer` en `--tel`; de tellingen invullen in `docs/kluis-data.md` (coins per jaar per deel, lengte per deel in dagen, dagen met 20+ coins, dagen waarop BTC data heeft, gaten, sprongen, dubbelingen) en de manifest-hash vastleggen.
3. In `docs/kluis-data.md` eerlijk opschrijven wat de tijdkluis haalt: de vraag was minstens 25 coins en 2014.
4. Tweede review (`oh-my-claudecode:code-reviewer`) en een verifier (`oh-my-claudecode:verifier`) apart laten draaien; bevindingen laten verwerken en opnieuw laten toetsen.
5. Het concept in `docs/kluis-data.md` afmaken (haal het woord "CONCEPT" weg), committen, geen PR zonder opdracht.

## Wat niet geverifieerd is

- Er is geen enkele volledige run geweest en dus geen manifest, geen verifier-controle en geen tweede review.
- De Bitstamp-volume-eenheid (basis of quote) staat niet in de docs die ik las; in de proef was het basisvolume. De kwaliteitscontrole gebruikt het volume alleen om nulvolume-dagen te tellen.
- De Coinbase-limiet voor publieke verzoeken stond niet in de docs die ik las; de pauze van 250 ms is voorzichtig gekozen. Voor Poloniex en Kraken stond de limiet ook niet in de docs. Er zijn geen 429-fouten gezien.
- De OKX- en Gate-documentatie is niet via de reguliere pagina-lezer gelezen maar uit de gedownloade pagina's (OKX) en het gateapi-go-bestand (Gate); de Coinbase-`/products`-pagina is alleen op titel gecontroleerd, de velden zijn live gezien.
- Dat `data/kluis/` bij dezelfde einddatum byte-voor-byte dezelfde bestanden geeft is niet getest. Bronnen kunnen achteraf waarden corrigeren; de hash in het manifest legt de run vast, niet de bron.
- De klimaatpoort, de bull- en bearfases en de "wat bewijst het"-uitleg staan alleen in concept in `docs/kluis-data.md`.
