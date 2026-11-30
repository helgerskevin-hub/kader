# De kluis: schone toetsdata voor de eindtoets

> **CONCEPT, niet af.** Er is nog geen volledige run geweest, dus er staan hier geen tellingen en geen manifest-hash. Het gaat verder in `docs/overdracht/kluis-toetsdata.md`. Alles wat hieronder over aantallen staat is een verwachting of een proef, en zo gemarkeerd.

> **WAARSCHUWING: REKEN HIER NOOIT EEN UITKOMST OP UIT.**
> Dit is de enige schone data die er is. Geen rendement van een strategie, regel, poort, score of indicator-selectie, geen "even kijken of het werkt", geen koop-en-houd-vergelijking tussen coins. Eén blik op een uitkomst maakt de kluis waardeloos als eindtoets. `scripts/haal-kluis.mjs` telt alleen: aantallen, gaten, sprongen, dubbelingen, omzetfilters en hashes. Dezelfde waarschuwing staat bovenaan het script.

## Waarom een kluis

De 57 coins van `KLIMAAT_UNIVERSUM`, de 148 van `STANDAARD_UNIVERSUM` en de holdout van 359 Binance-reeksen zijn al bekeken (`docs/algoritme-plan.md`). De portefeuillemetingen lopen van 15 nov 2019 tot nu. Een algoritme dat na veel verbeterrondes "sterk" lijkt, kan alleen eerlijk getoetst worden op data die niemand gezien heeft. Dat is de kluis, in twee delen.

## Hoe je hem ophaalt en controleert

```powershell
node scripts/haal-kluis.mjs --einddatum=2026-11-29
node scripts/haal-kluis.mjs --controleer
node scripts/haal-kluis.mjs --tel
```

- De einddatum staat vast en moet een afgesloten dag zijn. Een nieuwe run met dezelfde einddatum hoort dezelfde reeksen te geven, maar bronnen kunnen achteraf waarden corrigeren; daarom legt `_manifest.json` een sha256 per bestand vast en `--controleer` toetst dat later.
- `--tel` telt alleen: de lengte van elk deel in dagen, het aantal dagen met minstens 10 en 20 coins (ook per jaar) en het aantal dagen waarop BTC zelf data heeft, per deel. Geen prijzen.
- De sha256 van `_manifest.json` zelf hoort hier te staan zodra de definitieve run klaar is: **nog niet bekend**.

## Deel 1: de tijdkluis (vóór 15 nov 2019)

Dagelijkse OHLCV van de periode vóór de portefeuillemetingen, zo ver terug als de bronnen gaan.

**Wat er schoon is.** Binance-historie vanaf listing is bekeken. Per coin telt daarom alleen het deel vóór zijn eerste Binance-USDT-candle (onder alle namen die Binance voor die coin gebruikte, bijvoorbeeld BCH ook als BCC en BCHABC). Een coin die nooit een Binance-USDT-paar had, is tot 14 nov 2019 volledig schoon. Het schone bereik per coin staat in het manifest (`tijd.coins[].schoonBereik`), de bestanden bevatten alleen dat schone deel. Elke Binance-controle die geen eenduidig antwoord gaf (netwerkfout, lege candles) sluit de coin uit in plaats van hem schoon te noemen.

**Bronnen** (allemaal gratis, zonder sleutel of account, neutrale User-Agent, pauze per host):
- Poloniex: BTC-genoteerde paren vanaf 2014 en USDT-paren vanaf 2015. BTC-paren zijn omgerekend naar USD met **Bitstamp BTC/USD** van dezelfde dag (open en slot met het BTC/USD-open en -slot; high en low met het gemiddelde van BTC/USD-open en -slot; omzet met dat gemiddelde). Dat is niet "dezelfde bron": Poloniex had pas vanaf feb 2015 een USD-achtige markt. High en low van die reeksen zijn dus een benadering. Zulke reeksen hebben `afgeleidViaBtcUsd: true`.
- Bitfinex: USD-paren, vanaf 2013 (BTC, LTC) en 2016 of 2017 voor de rest. Limiet 30 verzoeken per minuut.
- Bitstamp: USD-markten, BTC/USD vanaf 2011.
- Coinbase Exchange: USD-producten, ETH-USD vanaf 2016.

**Geschrapt**: Kraken (alleen de laatste 720 candles), CryptoCompare (sleutel verplicht), CoinGecko (maximaal 365 dagen terug zonder betaling), CoinPaprika (geen historie in het gratis plan).

**Beperkingen die al vaststaan:**
- Alle paarlijsten zijn de huidige lijsten van de beurzen. Coins die van een beurs verdwenen zijn (vooral de altcoins van 2014 en 2015) staan er niet in. Dat is overlevingsbias: de coins die er wel in zitten hebben het gehaald.
- Dezelfde coin komt vaak van meer dan één bron. Per coin is de primaire reeks die met de vroegste start; de andere staan als controle in het manifest, met het aantal dagen waarop de slotkoersen meer dan 10 procent uiteenlopen.
- Ticker-hergebruik en hernoemingen kunnen een reeks aan de verkeerde coin hangen (op Poloniex staat bijvoorbeeld een `A_USDT`). De sprongcontrole vangt alleen prijssprongen. **Controleer alle coins op hergebruikte of hernoemde tickers voordat de data gebruikt wordt.**
- De lijst `BINANCE_NAMEN` met oude namen is met de hand gemaakt en kan een naam missen; dan lijkt een coin ten onrechte schoon.

**Wat de tijdkluis wel en niet kan bewijzen.** Wel: of de klimaatpoort (BTC plus marktbreedte) en de regels ook werken in bull- en bearfases van 2014 tot en met 2019 die buiten de afsteljaren liggen (de portefeuillemetingen lopen pas vanaf 15 nov 2019). Niet: de keuze van de coin, want de coins zijn de overlevers van de huidige beurslijsten; en pas vanaf het moment waarop genoeg coins data hebben is een marktbreedte over minstens 20 coins te bepalen (zie "Tellingen", nog te vullen).

**Verwachting, niet gemeten** (uit proeven en de afgebroken run): de tijdkluis haalt de 25 coins in 2014 vrijwel zeker niet. In 2014 zijn er alleen BTC en een handvol oude markten (LTC, XRP, XMR, DASH, DOGE, XLM), en de meeste Bitfinex-coins beginnen in 2016 of 2017. Een volledige run moet laten zien vanaf welke datum er 10 en 20 coins zijn. De afgebroken run vond 33 coins met ruwe data vóór de Binance-snede; hoeveel na de snede overblijven is niet bekend.

## Deel 2: de coinkluis (2019 tot de einddatum)

Coins die nooit een Binance-USDT-paar hadden (dus niet in de 148 en niet in de holdout), van OKX, KuCoin en Gate, van 1 jan 2019 tot de einddatum.

**Filters** (`docs/algoritme-plan.md` paragraaf 2): geen stablecoins, fiat, goud, wrapped of leveraged tokens, geen oude of nieuwe ticker van een bekende coin, minstens 400 dagcandles, mediane dagomzet minstens 1 miljoen USDT. "Nooit een Binance-USDT-paar" wordt per coin gecontroleerd met de huidige exchangeInfo (inclusief gedelistte paren), met de klines-endpoint (die ook gedelistte paren levert) en met de Binance-voorvoegsels `1000`, `1000000` en `1M`. Een coin waarvan de Binance-controle niet eenduidig is, valt af.

**Bronnen:**
- OKX: `bar=1Dutc` (de gewone `1D` opent op UTC+8), omzet uit de quote-kolom.
- KuCoin: `type=1day`.
- Gate: `interval=1d`, alleen afgesloten candles.

**Beperkingen:**
- Een coin die op twee beurzen staat, staat er twee keer in (bestand per beurs). Primair is de reeks met de meeste candles.
- Overlevingsbias: alleen paren die op de dag van ophalen nog in de lijsten staan.
- Het omzetfilter gebruikt de mediaan over de hele periode, dus ook de toekomst van elke reeks, zoals bij de holdout.
- Een coin met een USDT-paar op een beurs maar zonder Binance-USDT-paar is vaak een kleinere coin; het filter van 1 miljoen mediane dagomzet is streng. In de afgebroken run voldeden 25 van de eerste 1250 gecontroleerde paren (van 1451). Het aantal unieke coins zal kleiner zijn.

**Wat de coinkluis wel en niet kan bewijzen.** Wel: of de regels ook werken op coins die niet door de keuze voor Binance zijn gekozen (een eerlijke toets van "welke coin kies je"). Niet: de klimaatpoort, want BTC loopt in alle sets hetzelfde pad. Voor de poort blijft de tijdkluis (vóór 2019) en het signaalboek van na 11 nov 2026 het enige schone bewijs.

## Kwaliteitscontrole

Alles wordt geteld en benoemd, niets wordt gerepareerd. Per reeks staat in het manifest:
- gaten van meer dan 3 dagen en sprongen waar de open buiten 0,2 tot 5 keer het vorige slot ligt (de knipregel uit `docs/algoritme-plan.md` 6a), en de stukken die na knippen overblijven;
- dubbele tijden (de eerste blijft staan), niet-numerieke rijen, candles zonder volume, ongeldige candles (high onder low en dergelijke), niet-UTC-middernacht;
- onbevestigde candles die de bron zelf als lopend markeert (OKX, Gate);
- `onvolledigeHistorie`: een venster midden in de reeks mislukte, dus de reeks kan te laat beginnen;
- alle mislukte verzoeken, met status en URL, bovenaan het manifest.

Dubbelingen met de 148 en de holdout: de tijdkluis snijdt elke coin met een Binance-USDT-paar af vóór zijn eerste Binance-candle; de coinkluis laat zulke coins niet toe. De lijst van afgewezen coins staat in het manifest (`coin.afgewezen`).

## Tellingen

**Nog te vullen na een volledige run** (`--tel` en het manifest): aantal coins per jaar per deel, totale lengte van elk deel in dagen, dagen met minstens 20 coins (en de eerste datum waarop er 10 en 20 coins zijn), dagen waarop BTC zelf data heeft per deel (in de coinkluis zit BTC niet, want BTC heeft een Binance-paar), aantal gaten en sprongen, dubbelingen tussen bronnen, manifest-hash.

Tot dan staat hier niets dat als meting gelezen mag worden.
