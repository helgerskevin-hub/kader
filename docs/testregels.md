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
| P13 | Een R/R bestaat alleen als de stop echt verlies geeft en het doel echt winst; op de entry zelf is er geen R/R. |
| P14 | De stapgrootte springt pas naar de volgende stap als het doel er echt boven ligt. |
| P15 | Op het raster afronden laat een onbruikbare stap met rust en rondt anders af op de stap. |
| P16 | Een veldtekst blijft binnen het bereik, op de rand zelf blijft hij staan, en een onbruikbare invoer geeft geen verzonnen tekst. |
| P17 | Een niveau als tekst heeft nooit een exponent en nooit weggevallen cijfers voor de komma. |
| P18 | De greep heeft zonder bruikbare entry of stap niets te slepen. |
| P19 | Zonder koers en zonder grens heeft de stop alleen een onderkant (een stap boven nul); met een koers ligt hij minstens een stap eronder. |
| P20 | Een eToro-grens zonder minimum houdt de stop een stap onder de basis, zonder maximum blijft de onderkant bij een stap boven nul. |
| P21 | De live koers en het plafond houden de stop een stap eronder. |
| P22 | Max bedrag blijft precies op het saldo staan als dat zonder kostenmarge uitkomt, en geeft bij een saldo onder een cent niets. |

## Sleutelkeuze (`engine/sleutelKeuze.regels.test.ts`)

| Code | Regel |
|------|-------|
| S1 | Een halve of lege sleutel telt nooit als koppeling. |
| S2 | Een complete sleutel wordt altijd gevonden en is er een die de gebruiker echt had. |
| S3 | Staan er twee complete paren, dan wint het echte vakje. |
| S4 | Alleen een sleutel die uitsluitend in het echte vakje stond start in echt; al het andere start in demo. |
| S5 | Een nieuwe publieke sleutel laat nooit de oude User Key staan; een zelf ingetypte User Key blijft altijd staan. |
| S6 | Een spatie om de publieke sleutel telt niet als een andere sleutel, en een leeg voorgevuld veld wordt niet als gewist gemeld. |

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

## Analyse: gedrag (`engine/analyzer.gedrag.test.ts`, `analyzer.markt.test.ts`, `analyzer.labels.*.test.ts`, `analyzer.sortering.test.ts`, `analyzer.randen.test.ts`)

| Code | Regel |
|------|-------|
| A7 | Te weinig candles geven niets, precies het minimum wel. |
| A8 | Zonder bruikbare ATR rekent Kader met 3% van de koers, met stop op minstens een halve ATR en het doel op 3 ATR (omkeer: 2 ATR). |
| A9 | Een swing low ver weg trekt de stop niet voorbij 3 ATR (omkeer: 1 ATR). |
| A10 | HaaltRRDrempel laat precies de drempel (met afrondingsmarge) toe, niets eronder en nooit NaN of oneindig. |
| A11 | Een vlakke reeks scoort alleen op een gezonde RSI; EMA, prijs en MACD tellen pas bij een echte voorsprong. |
| A12 | Een stijgende reeks scoort op trend, prijs boven EMA20 en MACD, en een koers in oververhitte RSI krijgt geen RSI-punten. |
| A13 | Een dalende reeks krijgt in het momentumprofiel alleen de oversold-bonus. |
| A14 | Volume telt vanaf 1,2x het gemiddelde van de 20 dagen ervoor (8 punten) en vanaf 1,5x (15 punten); de oudere dagen en de dag zelf tellen niet mee. |
| A15 | Het omkeerprofiel beloont diepe oversold, capitulatievolume en een uitgerekte koers, en kent geen trendpunten. |
| A16 | De eerste hogere bodem telt alleen als de low van de laatste dag boven de laagste low van de 10 dagen ervoor ligt. |
| A17 | KOOP vraagt een score van minstens 55 en een R/R boven de drempel; met alleen het een of het ander blijft het WATCH. |
| A18 | Sterk koop (highConviction) bestaat alleen met een hoge score in het momentumprofiel, en ontbreekt zonder volume of zonder R/R. |
| A19 | Het plan van Markt zet de stop 3 ATR en het doel 9 ATR rond de koers van nu, met een instapbereik van 0,2 ATR. |
| A20 | Zonder bruikbare koers van nu blijft de koers van de analyse staan, en zonder bruikbaar plan blijft de trade zoals hij was. |
| A21 | De lopende dag is de laatste candle zolang er minder dan 24 uur voorbij is; een candle zonder tijd telt als afgesloten. |
| A22 | De uitkomst rangschikt op score en daarna op R/R, laat coins zonder data weg en telt alleen coins met data als bekeken. |
| A23 | TopN kapt de lijst af zonder de volledige lijst te verkleinen, en het standaardaantal is 20. |
| A24 | De voortgang telt elke coin precies een keer, ook bij een fout, en de voorlopige top komt na elk blok van 6. |
| A25 | Een fout in de voorlopige weergave laat de scan niet mislukken. |
| A26 | Een Binance-coin krijgt het plan van Markt op de koers van de laatste afgesloten dag, een CoinGecko-coin houdt de eigen niveaus. |
| A27 | Het ruwe signaal vraagt Binance, een score van minstens 55 en een open poort. |
| A28 | Een kooplabel en sterk koop verschijnen als ze bewezen zijn en het ruwe signaal KOOP is. |
| A29 | Sterk koop vraagt score 75 of meer, volume van minstens 1,3x, en het momentumprofiel. |
| A30 | Sterk koop vraagt ook dat de R/R de drempel haalt. |
| A31 | Het klimaat telt alleen de coins van het klimaatuniversum en BTC, en een gunstig klimaat opent de poort voor een ruw koopsignaal. |
| A32 | Zonder BTC of met te weinig coins is er geen klimaat en dus geen ruw koopsignaal; de voorlopige top houdt de poort dicht tot het klimaat bekend is. |
| A33 | Zonder opties scant analyseerMarkt het standaarduniversum, een coin zonder data valt weg en elke blok van 6 telt precies een keer. |
| A34 | Een coin met een krappe stop (R/R 1 volgens de oude niveaus) blijft in de lijst en telt als voldoend, want de R/R-drempel van scoorCandles geldt niet voor Markt. |
| A35 | In het omkeerprofiel geeft een koers 1 tot 2 ATR onder de EMA20 5 punten en meer dan 2 ATR 10 punten. |
| A36 | Een versnellend MACD-histogram in het momentumprofiel geeft 5 punten extra bovenop MACD bullish. |
| A37 | Het histogram moet negatief en oplopend zijn voor de bonus van het omkeerprofiel; een positief histogram telt niet. |
| A38 | Bij een score van 75 of meer is sterk koop uit als de EMA20 niet boven de EMA50 ligt, of als de MACD niet bullish is. |
| A39 | Trend, MACD en volume alleen zijn niet genoeg voor sterk koop: de score moet ook 75 halen. |
| A40 | Een RSI tussen 25 en 30 is diep oversold maar nog niet extreem: 25 punten in plaats van 35. |
| A41 | Sterk koop staat voor al het andere, ook voor een coin met een hogere score; daarna gaat de volgorde op score. |
| A42 | Een enkele coin geeft zijn analyse met de bron die de data leverde, en zonder data niets. |
| A43 | De RSI-banden en de uitgerektheid hebben vaste randen: RSI 45 tot en met 68 is gezond, onder 35 oversold, bij omkeer onder 30 en onder 25 diep oversold, en 2,0 en 1,0 ATR onder de EMA20 geven 10 en 5 punten. |
| A44 | Het MACD-histogram geeft alleen punten als het echt stijgt: een gelijk histogram telt niet, en bij omkeer moet het onder nul liggen en oplopen. |
| A45 | Het omkeerprofiel geeft nooit high conviction, ook niet als alle eisen van momentum toevallig gelden. |
| A46 | Een gelijke EMA20 en EMA50, of een gelijke MACD en signaallijn, is voor sterk koop geen opwaartse trend of bullish MACD. |

## Radar (`engine/momentum.regels.test.ts`, `radarNiveaus`)

| Code | Regel |
|------|-------|
| M1 | De stop ligt altijd onder de entry en het doel erboven, allebei boven nul. |
| M2 | De R/R van het radarplan is altijd het vaste doel (3), ook teruggerekend uit de niveaus. |
| M3 | NaN, nul of negatief als koers of ATR geeft geen niveaus. |
| M4 | Een ATR waarvan de stop de hele koers zou beslaan geeft geen niveaus. |
| M5 | Het rendement bestaat alleen met genoeg dagen en met een koers boven nul aan allebei de kanten. |
| M6 | De volumetrend vergelijkt de laatste 7 met de laatste 30 dagen, bestaat vanaf 30 dagen en niet zonder volume. |
| M7 | De relatieve sterkte is het eigen 30-dagenrendement min dat van BTC, en bestaat niet zonder een van beide. |
| M8 | De afstand tot de 90-dagen-high telt de laatste 90 high's, is nooit positief en bestaat alleen met een high boven nul. |
| M9 | De trendconsistentie telt de dagen boven de EMA20 over de laatste 30 dagen, pas vanaf 50 dagen, en een vlakke reeks staat nergens boven. |
| M10 | Het radarplan eist een koers en ATR boven nul en een stop die onder de koers blijft; op de grens zelf is er geen plan. |
| M11 | De redenen op de kaart zeggen waar de koers staat, hoeveel hij in 30 dagen deed en hoe dat zich tot bitcoin verhoudt. |

## eToro-limieten (`engine/etoroLimieten.regels.test.ts`)

| Code | Regel |
|------|-------|
| E1 | Alleen een eindig getal boven nul telt als grens; NaN, nul, negatief of tekst is "geen grens". |
| E2 | De limiet komt alleen uit de koop-config met hefboom 1, nooit uit een verkoop-config of hogere hefboom. |
| E3 | Zonder limiet verzint Kader geen advies. Een entry of stop die NaN, oneindig, nul of negatief is geeft nooit `ok` maar een waarschuwing, met of zonder limiet: bij `ok` ging een kooporder zonder stop naar eToro (de body laat een onbruikbare stop stil weg). Kaders eigen niveaus in `etoroNiveaus` blijven dan staan. |
| E4 | Een stop op of boven de entry (of de koers) wordt nooit stil verschoven, maar krijgt een waarschuwing. |
| E5 | Een aangepaste stop ligt onder de basis, boven nul, en precies op de grens die eToro eist. |
| E6 | Een stop binnen de grenzen van eToro blijft ongemoeid. |
| E7 | `etoroNiveaus` houdt de stop onder de entry met een eindige R/R; zonder limiet blijft Kaders eigen stop staan. |
| E8 | Een koop-config zonder hefboomlijst of zonder symbool levert geen limiet op; een verbod op stop aanpassen komt altijd terug als niet bewerkbaar. |
| E9 | De uitleg bij een stop aan de verkeerde kant zegt aan welke prijs hij hangt (koers of aankoopprijs). |
| E10 | De uitleg bij een aangepaste stop noemt de grens, de afstand en de prijs waarvan hij gemeten wordt. |
| E11 | EtoroNiveaus meldt alleen een aangepaste stop als eToro hem echt verschoof, en een vaste stop alleen als eToro hem niet laat zetten. |
| E12 | Een entryveld dat geen getal boven nul geeft (leeg, "0", half getypt) geeft in het getrade-formulier geen waarschuwing; een bruikbare entry gaat gewoon door de toets van E3 t/m E5. |

## Spread (`engine/spread.regels.test.ts`)

| Code | Regel |
|------|-------|
| SP1 | Een koers waarbij de ask onder de bid ligt, nul is, negatief is of NaN is wordt geweigerd. |
| SP2 | Een geldige koers komt terug met bid onder of gelijk aan ask, alleen voor het gevraagde instrument. |
| SP3 | Terugrekenen naar Kaders koers houdt bid onder ask; een onbruikbare factor verandert niets. |
| SP4 | De spread in R is nooit negatief en bestaat alleen met een stop onder de entry. |
| SP5 | De R/R na spread is nooit hoger dan zonder spread. |
| SP6 | Een koers uit een omhulsel of een lijst met rommel wordt gelezen of netjes geweigerd, nooit een fout. |
| SP7 | Een oneindige ask of bid geeft geen koers; een ask gelijk aan de bid mag wel. |
| SP8 | De R/R na spread bestaat alleen met een stop onder de entry en een risico boven nul. |
| SP9 | De spread in R bestaat niet bij een stop op de entry of een negatief risico. |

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
| ST9 | Met een eToro-omgeving telt alleen wat in die omgeving bij eToro staat, en een ontbrekende omgeving is echt. |
| ST10 | Een positie met aantal en live koers telt met ingelegd en ongerealiseerd resultaat, een zonder op kostprijs, en zonder allebei telt hij niet mee. |
| ST11 | Zonder positie met live koers is er geen ongerealiseerd percentage, en het verlies drukt de waarde nooit onder nul. |
| ST12 | Het resultaat van een trade zonder resultaat van eToro en zonder aantal coins is onbekend, en een onbekend resultaat telt niet als nul in het totaal. |

## Open risico (`state/openRisico.regels.test.ts`)

| Code | Regel |
|------|-------|
| OR1 | Het open risico is het verlies bij de stop, (instap min stop) maal het aantal, opgeteld over alle open posities. |
| OR2 | Zonder aantal coins rekent het risico met het bedrag gedeeld door de instap, en een positie zonder bruikbaar aantal telt nergens mee. |
| OR3 | Een positie zonder stop staat apart, en een stop op of boven de instap kost geen inleg meer. |
| OR4 | Gesloten trades tellen niet mee, en in Demo tellen alleen eToro-trades. |
| OR5 | Het open risico als percentage van het kapitaal bestaat alleen met een kapitaal boven nul. |
| OR6 | Een percentage wordt op een decimaal getoond met een procentteken. |

## Rem na verliezen (`state/verliesRem.regels.test.ts`)

| Code | Regel |
|------|-------|
| VR1 | Drie verliestrades op rij zetten de rem 24 uur aan, gerekend vanaf de laatste sluiting. |
| VR2 | Met minder dan drie beoordeelbare trades is er geen rem. |
| VR3 | De grens ligt op -0,25 R: precies daarop is een verlies, net erboven niet. |
| VR4 | Alleen de drie laatste sluitingen tellen, ongeacht de volgorde van de lijst; een winst als laatste breekt de reeks. |
| VR5 | Open trades, trades zonder sluittijd en trades zonder R tellen niet mee. |
| VR6 | De rem loopt precies 24 uur en stopt als de gebruiker hem voor deze reeks ophief. |
| VR7 | In Demo tellen handmatige trades niet mee voor de rem. |
| VR8 | De remtekst noemt vandaag of morgen en de tijd met voorloopnullen. |

## Kapitaalverdeling (`state/kapitaalVerdeling.regels.test.ts`)

| Code | Regel |
|------|-------|
| KV1 | Een copy-herkomst telt alleen voor de gekozen omgeving en alleen met een positionID. |
| KV2 | Een Kader-copy wordt gewaardeerd op aantal maal live koers, zonder aantal of koers op het bedrag, en anders op nul, ook bij een negatief bedrag. |
| KV3 | Alleen open eToro-posities van de gekozen omgeving met een herkende copy tellen mee. |
| KV4 | Een ontbrekende omgeving op een trade is echt. |
| KV5 | Het geld in CopyTrader-relaties telt bij het totaal op en is nooit negatief. |

## Orderuitkomsten (`state/orderUitkomsten.regels.test.ts`)

| Code | Regel |
|------|-------|
| OU1 | Een order wordt opgevraagd zolang hij een orderId heeft, nog niet definitief is en binnen 24 uur is geplaatst. |
| OU2 | Per sync gaan er hooguit vijf orders langs, de langst niet opgevraagde eerst en nooit opgevraagde voorop. |
| OU3 | Een uitkomst is meldenswaard als hij definitief is en niet gevuld. |
| OU4 | Een gevulde order blijft een dag staan en alles blijft een week, gerekend vanaf het plaatsen. |
| OU5 | Een wachtende order geldt alleen als afgerond met een eigen order met hetzelfde id, dezelfde omgeving en een definitieve status. |
| OU6 | Na een verse eigen order in dezelfde omgeving wordt tien minuten extra vaak gesynct, tot de uitkomst definitief is. |
| OU7 | De uitleg noemt koop of verkoop, het bedrag in dollars, de status in gewone taal en de reden van eToro. |
| OU8 | Zonder status zegt de uitleg dat eToro de order nog niet bevestigde, met datum en tijd van het plaatsen. |
| OU9 | Het advies hangt af van koop of verkoop en van gedeeltelijk uitgevoerd (9 en 10) of niet. |
| OU10 | De melding na annuleren hangt aan de opgevraagde status, en alleen een echte annulering geeft succes. |

## Resultaat per periode (`state/periodeResultaat.regels.test.ts`)

| Code | Regel |
|------|-------|
| PR1 | De periode begint op een vaste afstand terug, de dag op middernacht van vandaag en alles heeft geen begin. |
| PR2 | De referentiekoers is de laatste geldige slotkoers op of voor het tijdstip, ongeacht de volgorde van de reeks. |
| PR3 | Punten met een onbruikbare slotkoers (nul, negatief, oneindig, geen getal) worden overgeslagen. |
| PR4 | Het gerealiseerde resultaat telt alleen trades die in de periode sloten, en zonder slotTijd alleen bij alles. |
| PR5 | Het resultaat van eToro gaat voor, anders het koersverschil op de exit, anders op doel of stop, en zonder aantal telt het niet als nul in het bedrag. |
| PR6 | Een open positie telt mee met aantal en live koers, en zonder een van beide helemaal niet. |
| PR7 | Binnen een periode is de referentie de koers op de grens voor een positie die er al was, en de entry voor een nieuwere. |
| PR8 | Een positie op precies de grens telt als nieuw (entry), en zonder openingstijd of zonder historie telt hij niet mee en wordt dat gemeld. |
| PR9 | De status is leeg zonder iets te melden, deels als een positie geen referentie had, alleen-gerealiseerd als geen enkele meetelde, en het percentage heeft een basis nodig. |
| PR10 | Een gesloten trade telt nooit als ongerealiseerd, ook niet met een aantal en een live koers. |
| PR11 | Een aantal telt alleen mee als het groter is dan nul: een negatief aantal geeft geen resultaat en geen basis. |
| PR12 | Een gesloten eToro-trade zonder aantal telt in het bedrag maar niet in de basis van het percentage, en een entry van nul is geen referentie. |

## Waardereeks (`state/portfolioWaarde.regels.test.ts`)

| Code | Regel |
|------|-------|
| PW1 | De dagsleutel is de lokale kalenderdag als JJJJ-MM-DD met voorloopnullen. |
| PW2 | Per kalenderdag blijft een momentopname over, de laatste wint, de lijst blijft op tijd gesorteerd en begrensd. |
| PW3 | Het resultaat op een moment is het gerealiseerde van wat toen al sloot plus de koersbeweging van wat toen open stond. |
| PW4 | Een positie zonder openingstijd, van na het moment, zonder aantal of dichtgegaan zonder slottijd blijft buiten het resultaat. |
| PW5 | Een open positie zonder koers maakt het resultaat onbekend in plaats van een gat te laten vallen. |
| PW6 | De reeks eindigt met de waarde van nu, een echte opname gaat voor terugrekenen, en teruggerekende dagen verschuiven met wat er sindsdien verdiend is. |
| PW7 | Zonder waarde van nu eindigt de reeks bij de opname van vandaag, en zonder bekende punten blijft hij leeg. |
| PW8 | Een positie zonder positief aantal telt niet mee in het resultaat, ook niet als de koers onbekend is. |
| PW9 | Een trade zonder openingstijd verkort de reeks van de andere posities niet. |
| PW10 | Zonder koers van nu voor een open positie wordt er niet teruggerekend en bevat de reeks geen onbekende waarden. |
| PW11 | Een dag waarvan het resultaat onbekend is geeft geen teruggerekend punt, en een opname van zo een dag is geen uitgangspunt. |
| PW12 | Opnames van vóór de oudste trade verlengen de reeks tot de oudste opname. |
| PW13 | De reeks kijkt hooguit WAARDE_DAGEN dagen terug, ook bij oudere trades of opnames. |
| PW14 | Een teruggerekende dag wordt gemeten aan het einde van die kalenderdag. |
| PW15 | Elke dag in de waardereeks wordt gemeten aan het einde van die kalenderdag, ook rond zomer- en wintertijd, en elke kalenderdag komt precies een keer voor (getest in Europe/Amsterdam over de wisselingen van 29 maart en 25 oktober 2026). |

## Marktklimaat (`engine/marktklimaat.test.ts`)

| Code | Regel |
|------|-------|
| MK1 | BTC heeft minstens 55 candles nodig voor een klimaat, en zonder genoeg historie is er geen klimaat. |
| MK2 | De breedte telt alleen coins met genoeg historie (55 candles nu, 75 voor het verleden) en vraagt er minstens 20 van, op beide momenten. |
| MK3 | De breedte is het aandeel coins met een slotkoers boven de eigen EMA50, en BTC staat er alleen boven bij een koers strikt erboven. |
| MK4 | De breedte stijgt alleen als hij hoger is dan 20 candles terug, en gelijk is niet stijgend. |
| MK5 | Het klimaat is gunstig bij BTC boven de EMA50 en een stijgende breedte, ongunstig bij geen van beide, anders gemengd. |
| MK6 | De uitkomst bewaart de laatste BTC-koers, en de poort is open zonder klimaat en bij een gunstig klimaat, anders dicht. |

## Trade-types (`state/portfolioTypes.test.ts`)

| Code | Regel |
|------|-------|
| PT1 | Een nieuw id is een niet-lege tekst van cijfers en kleine letters en verschilt van elk eerder id. |
| PT2 | Een trade is alleen eToro als dat er expliciet staat, en zonder bron of met iets anders handmatig. |
| PT3 | Het risico staat op de oorspronkelijke stop, anders op de huidige, en alleen zolang die onder de instap ligt. |

## Advies per trade (`state/advies.test.ts`)

| Code | Regel |
|------|-------|
| AD1 | Zonder live koers staat er alleen "laden", nooit een oordeel. |
| AD2 | Zonder stop zegt de app dat altijd hardop. |
| AD3 | Een koers op of onder de stop is altijd "stop geraakt", nooit winst. |
| AD4 | Een koers op of boven het doel is altijd "doel bereikt". |
| AD5 | Tussen stop en doel is het advies nooit winst of verlies; onder de entry is het "in verlies". |
| AD6 | De grens voor "bijna op doel" ligt tussen de entry en het doel. |

## Trade-meldingen (`state/tradeBeslissing.regels.test.ts`)

De beslislogica achter de trade-meldingen staat puur in `state/tradeBeslissing.ts`;
`notifications/tradeChecks.ts` haalt de data op en doet de bijwerkingen (opslaan, versturen, loggen).
Het gedrag van die schil ligt vast in `notifications/tradeChecks.test.ts` (karakterisering, zonder regelcodes).

| Code | Regel |
|------|-------|
| TB1 | Een opgeslagen tijdstip dat geen eindig getal is telt als lang geleden (0). |
| TB2 | Binnen een uur na de vorige melding loopt de rem, vanaf precies een uur niet meer; de marktscan mag hooguit eens per uur, vanaf precies een uur weer. |
| TB3 | Dezelfde melding hooguit eens per zes uur; precies zes uur is nog te vroeg, een melding zonder eerdere regel mag altijd. |
| TB4 | Een oude suppressieregel ({tijd, niveau}) telt als zijn tijdstip; al het andere dat geen getal is telt als niets bekend. |
| TB5 | Snoei houdt een regel zolang zijn trade open is of hij binnen zes uur valt; elke open trade heeft drie levende sleutels (stop aantrekken, afbouwen, mandje-stop). |
| TB6 | Afbouwen heeft geen tijdvenster: oude afbouwregels en verstuurde afbouwmeldingen gaan naar de gemeld-lijst, elke andere verstuurde melding krijgt het tijdstip van nu. De invoer verandert niet. |
| TB7 | Alleen open trades worden beoordeeld, en geen eToro-positie waarvan de sluiting al gemeld is; een handmatige trade met hetzelfde positie-id wel. |
| TB8 | Alleen een trade met entry, stop en doel als eindige getallen boven nul, en stop < entry < doel, wordt beoordeeld (en kost een verzoek). Een mandje-trade heeft alleen een stop boven nul nodig. |
| TB9 | Een trade die de vormcontrole niet haalt, of een koers die geen eindig getal boven nul is, geeft nooit een stopmelding. |
| TB10 | Een stopmelding alleen in winst, en dan bij minstens 1R of een afvlakkend momentum (een gelijk histogram telt als afvlakken), en alleen met een voorstel. De R rekent met de oorspronkelijke stop; zonder bruikbare oorspronkelijke stop telt alleen het momentum. |
| TB11 | De stopmelding noemt koers, huidige stop en voorstel; een voorstel op de instapprijs heet break-even. Een eToro-trade krijgt het voorstel in het doel (bevestigbaar), een handmatige niet. |
| TB12 | De mandje-stop werkt alleen op Binance-dagcandles; het voorstel is het laagste punt van de laatste 20 afgesloten dagen (afgesloten volgens de meegegeven tijd), alleen hoger dan de huidige stop en onder de koers. |
| TB13 | Een koopsignaal wordt gemeld met high conviction en KOOP, niet in een coin met een open positie, hooguit drie in de volgorde van de scan, en nooit met een entry, stop of doel dat geen eindig getal boven nul is of niet in de volgorde stop < entry < doel staat. |
| TB14 | Alleen het afbouwniveau 'afbouwen' geeft een melding, niet als hij al gemeld is. Herstel telt alleen voor een trade met marktdata en een eindige koers zonder afbouwadvies. Een trade met een entry, stop of doel dat geen eindig getal boven nul is krijgt nooit een afbouwmelding, en een stop op of boven de entry of een doel op of onder de entry ook niet. |
| TB15 | Een enkele melding houdt titel, tekst en doel; meer worden een bundel met het aantal, de titels en zonder doel; niets geeft niets. |
| TB16 | Een geraakte prijsalert meldt richting, niveau en koers; alleen geraakte alerts gaan af, met tijd en koers. |
| TB17 | Het meldingenlog zet de nieuwste voorop en houdt er hooguit 50; een onleesbaar doel valt weg, de regel blijft. |
| TB18 | Een verstuurde melding wordt als verstuurd onthouden, ook als het loggen daarna mislukt: de suppressie en de afbouw-gemeldlijst worden bewaard vóór het loggen, en een logfout breekt de ronde niet af. |

TB8, TB9, TB13 en TB14 kwamen uit K3: de oude vormcontrole liet NaN door (elke vergelijking met NaN
is onwaar) en `fmtPrijs` loopt vast op NaN, dus een kapot niveau gaf een melding met een fout niveau
of liet een hele ronde wegvallen.

## Indicatoren (`engine/indicators.test.ts`)

RSI ligt tussen 0 en 100 (vlak is 50, alleen stijgen 100, alleen dalen 0); EMA blijft binnen het
laagste en hoogste punt van de reeks; het MACD-histogram is macd min signaal; ATR is nooit negatief
en nul bij een vlakke reeks; een lege reeks geeft een lege uitkomst.

## Wat deze tests niet doen

- Ze meten niet of het algoritme geld oplevert; daarvoor zijn `backtest.ts` en de metingen in `docs/metingen.md`.
- Ze testen de schil `notifications/tradeChecks.ts` (opslag, netwerk, meldingen) alleen als karakterisering met nagebootste modules; de regels zelf staan in `state/tradeBeslissing.ts`.
- Ze bewijzen niet dat elke regel in de code zit; dat doen de mutatietests (zie hieronder). In de geldbestanden staat een overlevende mutant als `Mutation note` bij de code, met wat er geprobeerd is.

## Mutatietests

`npm --prefix app run mutation` (StrykerJS) past de code op honderden plekken aan en kijkt of een test dan rood wordt. Een mutant die overleeft betekent dat een gedrag niet getest is, of dat de wijziging echt geen verschil maakt. Voor de geldbestanden (planInGeld, sleutelKeuze, analyzer, momentum, etoroLimieten, spread, statistieken, openRisico, verliesRem, kapitaalVerdeling, orderUitkomsten, periodeResultaat, portfolioWaarde, tradeBeslissing) is het zo geregeld: elke mutant die overleeft of door geen enkele test geraakt wordt heeft een `Mutation note` direct boven de regel, en alle andere mutanten zijn gedood (een mutant die de test laat vastlopen telt als gedood). `Mutation note (no difference found)` zegt dat de wijziging niets aan het gedrag verandert, met wat er geprobeerd is; `Mutation note (open survivor)` zegt dat er wel een verschil kan zijn waar geen regel over gaat. Voor de andere bestanden in de scope is niet elke overlevende bekeken: daar bewaakt alleen de `break`-score (in `app/stryker.config.json` en `qa.json`) dat het niet slechter wordt. Mutanten in constanten op moduleniveau worden niet gemeten (`ignoreStatic`). Een nieuwe regel hoort bij een overlevende mutant die gedrag raakt; een test die alleen de implementatie naschrijft telt niet.
