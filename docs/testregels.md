# Testregels

De geldregels van Kader in gewone taal, met het testbestand dat ze afdwingt. Elke regel heeft een
korte code die ook in de testnaam staat, zodat een rode test direct zegt welke regel stuk is. Tests
controleren gedrag (wat er waar moet zijn), ze rekenen de implementatie niet na.

Draaien vanuit `app/`: `npm test` (alles) en `npm run typecheck`. Vanuit de root van de repo:
`npm --prefix app test`. De property-tests gebruiken fast-check: elke regel wordt op honderden
willekeurige invoeren gecontroleerd (fast-check doet standaard 100 runs per regel, 300 bij A1 en A3), niet op een paar vaste getallen.

De oude `console.assert`-controles onderaan de bronbestanden zijn omgezet naar gewone tests
(`<bestand>.test.ts`, naast het bronbestand). Die hebben geen eigen regelcode; ze staan onder
"zelfcontrole" in het testbestand van de module.

## Marktdata (`engine/candleInvoer.test.ts`)

| Code | Regel |
|------|-------|
| C1 | NaN, oneindig, nul of een negatieve koers in een candle geeft nooit een koopsignaal en nooit een stop, doel of R/R met NaN. Een R/R die NaN of oneindig is haalt de drempel nooit (`haaltRRDrempel`, defence in depth). |
| C2 | De parsers van Binance en van de twee CoinGecko-routes (`ohlc` en `market_chart`) laten een candle met NaN, nul, negatieve koers of negatief volume niet door. Ook niet door: een high onder de open, close of low, een low boven de open of close, en een tijd die NaN of oneindig is. Volume 0 is wel geldig (CoinGecko levert geen volume). |

Afgekeurde candles vallen weg, maar niet stil: per ophaalactie volgt een `console.warn` met de route en het aantal. Bekende gevolgen van het weglaten zijn een gat in de reeks en soms een eerdere terugval op CoinGecko (als Binance na het filteren te weinig candles overhoudt). Hele reeksen weigeren is bewust niet gedaan, dat zou gedrag veranderen.

Komt uit `docs/security-review-2026-07-13.md` (kapotte candles werden de entry; `NaN < drempel` is
onwaar, dus de R/R-filter liet de coin door).

## Plan in geld (`engine/planInGeld.regels.test.ts`)

| Code | Regel |
|------|-------|
| P1 | NaN, oneindig, nul of negatief als bedrag of entry geeft geen plan. |
| P2 | Bij de stop verlies je nooit meer dan je inleg, en het is echt een verlies. |
| P3 | Een hoger doel geeft nooit minder winst; winst schaalt met de inleg. |
| P4 | De R/R bestaat alleen met een stop onder en een doel boven de entry, en is dan eindig en positief. |
| P5 | De inleg bij een risicopercentage laat het verlies bij de stop nooit boven dat percentage van het kapitaal uitkomen. |
| P6 | Zonder bruikbaar kapitaal, percentage of entry, of met een stop op of boven de entry, komt er geen inleg uit. NaN wordt geweigerd. |
| P7 | De inleg is nooit groter dan het saldo, ook niet na de kostenmarge. |
| P8 | Een onbruikbaar saldo geeft inleg nul, nooit NaN. |
| P9 | Een geschatte sluiting kan alleen met bruikbare getallen; terug = inleg + resultaat. |
| P10 | De stapgrootte is positief en ongeveer een kwart procent van de prijs. |
| P11 | `klem` houdt een waarde altijd binnen het bereik. |
| P12 | Een greep kiest alleen een stop onder de koers en een doel erboven, en `bepaalStop` keurt elk punt in het bereik goed. |

## Sleutelkeuze (`engine/sleutelKeuze.regels.test.ts`)

| Code | Regel |
|------|-------|
| S1 | Een halve of lege sleutel telt nooit als koppeling. |
| S2 | Een complete sleutel wordt altijd gevonden en is er een die de gebruiker echt had. |
| S3 | Staan er twee complete paren, dan wint het echte vakje. |
| S4 | Alleen een sleutel die uitsluitend in het echte vakje stond start in echt; al het andere start in demo. |
| S5 | Een nieuwe publieke sleutel laat nooit de oude User Key staan; een zelf ingetypte User Key blijft altijd staan. |

## Analyse: stop en doel (`engine/analyzer.regels.test.ts`)

| Code | Regel |
|------|-------|
| A1 | De stop ligt altijd onder de entry en boven nul, het doel altijd boven de entry (beide profielen). |
| A2 | De stopafstand ligt altijd tussen een half ATR en de cap in ATR. |
| A3 | Een koopsignaal bestaat alleen als de R/R de drempel haalt; sterk koop ook. Sterk koop komt in willekeurige reeksen vrijwel nooit voor, dus daar is een vast voorbeeld (hoge score, R/R onder de drempel) en een generator met gestage stijgers en een volumepiek, waarin het in ongeveer 8% van de gevallen optreedt. |
| A4 | De R/R op de trade klopt met zijn eigen niveaus. |
| A5 | Het instapbereik ligt rond de entry en de score blijft tussen 0 en 100. |
| A6 | Te weinig candles geven geen analyse. |

Voorwaarde bij A1: de koers staat niet volkomen stil. Bij een perfect vlakke reeks is de ATR een
afrondingsstofje en valt de stop door zwevende komma samen met de entry; de R/R is dan 0 en het
signaal WATCH, dus er gebeurt niets, maar de regel "stop onder entry" geldt daar niet strikt.

## Radar (`engine/momentum.regels.test.ts`, `radarNiveaus`)

| Code | Regel |
|------|-------|
| M1 | De stop ligt altijd onder de entry en het doel erboven, allebei boven nul. |
| M2 | De R/R van het radarplan is altijd het vaste doel (3), ook teruggerekend uit de niveaus. |
| M3 | NaN, nul of negatief als koers of ATR geeft geen niveaus. |
| M4 | Een ATR waarvan de stop de hele koers zou beslaan geeft geen niveaus. |

## eToro-limieten (`engine/etoroLimieten.regels.test.ts`)

| Code | Regel |
|------|-------|
| E1 | Alleen een eindig getal boven nul telt als grens; NaN, nul, negatief of tekst is "geen grens". |
| E2 | De limiet komt alleen uit de koop-config met hefboom 1, nooit uit een verkoop-config of hogere hefboom. |
| E3 | Zonder limiet, of met NaN, nul of negatieve prijzen, verzint Kader geen advies. |
| E4 | Een stop op of boven de entry (of de koers) wordt nooit stil verschoven, maar krijgt een waarschuwing. |
| E5 | Een aangepaste stop ligt onder de basis, boven nul, en precies op de grens die eToro eist. |
| E6 | Een stop binnen de grenzen van eToro blijft ongemoeid. |
| E7 | `etoroNiveaus` houdt de stop onder de entry met een eindige R/R; zonder limiet blijft Kaders eigen stop staan. |

## Spread (`engine/spread.regels.test.ts`)

| Code | Regel |
|------|-------|
| SP1 | Een koers waarbij de ask onder de bid ligt, nul is, negatief is of NaN is wordt geweigerd. |
| SP2 | Een geldige koers komt terug met bid onder of gelijk aan ask, alleen voor het gevraagde instrument. |
| SP3 | Terugrekenen naar Kaders koers houdt bid onder ask; een onbruikbare factor verandert niets. |
| SP4 | De spread in R is nooit negatief en bestaat alleen met een stop onder de entry. |
| SP5 | De R/R na spread is nooit hoger dan zonder spread. |

## Statistieken en portfoliowaarde (`state/statistieken.regels.test.ts`)

| Code | Regel |
|------|-------|
| ST1 | Zonder gesloten trades is er geen trefferpercentage, geen R en geen resultaat (geen verzonnen nul). |
| ST2 | Het trefferpercentage ligt tussen 0 en 100; `afgesloten` telt alleen gesloten trades. |
| ST3 | Een trade die op het doel sluit is een winst in R, een trade die op de stop sluit is precies -1R. |
| ST4 | Zonder stop, of met een stop op of boven de entry, bestaat er geen R. |
| ST5 | De R rekent met de oorspronkelijke stop, niet met een naar break-even geschoven stop. |
| ST6 | Het werkelijke resultaat van eToro (inclusief kosten) gaat altijd voor op het bruto koersverschil. |
| ST7 | Het totaalresultaat is de som van de afzonderlijke resultaten. |
| ST8 | De portfoliowaarde zakt nooit onder nul; demo-geld wordt nooit bij echt geld opgeteld. |

## Advies per trade (`state/advies.test.ts`)

| Code | Regel |
|------|-------|
| AD1 | Zonder live koers staat er alleen "laden", nooit een oordeel. |
| AD2 | Zonder stop zegt de app dat altijd hardop. |
| AD3 | Een koers op of onder de stop is altijd "stop geraakt", nooit winst. |
| AD4 | Een koers op of boven het doel is altijd "doel bereikt". |
| AD5 | Tussen stop en doel is het advies nooit winst of verlies; onder de entry is het "in verlies". |
| AD6 | De grens voor "bijna op doel" ligt tussen de entry en het doel. |

## Indicatoren (`engine/indicators.test.ts`)

RSI ligt tussen 0 en 100 (vlak is 50, alleen stijgen 100, alleen dalen 0); EMA blijft binnen het
laagste en hoogste punt van de reeks; het MACD-histogram is macd min signaal; ATR is nooit negatief
en nul bij een vlakke reeks; een lege reeks geeft een lege uitkomst.

## Open punten

- E3 legt nu vast dat een NaN, nul of negatieve stop (of entry) bij `bepaalStop` `soort: 'ok'` geeft, dus zonder waarschuwing. Of dat de goede uitkomst is, is een beslissing voor K3 (beslislogica uit `tradeChecks.ts`); de test beschrijft het huidige gedrag.

## Wat deze tests niet doen

- Ze meten niet of het algoritme geld oplevert; daarvoor zijn `backtest.ts` en de metingen in `docs/metingen.md`.
- Beslislogica in `notifications/tradeChecks.ts` is nog niet apart toetsbaar; dat volgt in een eigen stap (verplaatsen naar een pure module).
- Mutatietesten (kloppen de tests ook echt als de code stukgaat?) volgen in een eigen stap; `qa.json` krijgt dan een `mutation`-opdracht.
