# Metingen

Alle backtest-uitkomsten die een keuze in Kader onderbouwen. Reproduceerbaar met
`node scripts/haal-historie.mjs 9` en `npm run backtest` vanuit `app/`. Ruwe data in `data/backtest/`.

Dit bestand is het archief. De openstaande keuzes die eruit volgen staan in [TODO.md](../TODO.md).

---

## Fase 0: de basis (25 aug 2026)

57 coins, 9 jaar Binance-historie tot 12 juli 2026. Getallen zijn gemiddelde R per trade.

- **Meting C, het algoritme per jaar.** De app zoals hij draait (KOOP + R/R-filter) haalt +0,083 over
  3170 trades, tegen +0,032 voor een willekeurige instap. High conviction is het sterkst met +0,154.
  Verliesjaren: 2018 (-0,66), 2022 (-0,47), 2025 (-0,32), 2026 (-0,29), precies de bearmarkten.
- **Meting D, de poorten.** "BTC boven EMA50 en breedte stijgt" blijft de beste poort: +0,200 tegen
  +0,154 zonder poort. Dat is de poort die in `bepaalKlimaat()` zit, dus daar verandert niets aan.
- **Meting E, doel en houdtijd.** Doel 3x ATR met 30 dagen wint over de hele periode (+0,154).
  Kortere doelen geven een hoger trefferpercentage (1,5x ATR haalt 67%) maar minder R.
  `REWARD_MULTIPLIER` blijft 3,0.
- **Meting F, shorts** (shorts zijn op 31 okt 2026 uit de app gehaald; meting F staat niet meer in backtest.ts). Short op score < 40, doel 2x ATR, 20 dagen: +0,064 over 5377 trades. Het
  jaarpatroon was de vraag en dat is overtuigend: 2018 +0,15, 2022 +0,19, 2025 +0,13, 2026 +0,10.
  Alle bearmarkten positief, verliesjaren zijn juist de bulljaren (2020 -0,16, 2024 -0,04). Extra
  filters maken het slechter: "BTC onder EMA200" geeft +0,054, score < 25 geeft +0,026. De simpele
  regel wint.
- **Meting G, mean-reversion-longs.** Afgevoerd, zie fase 3 hieronder.

## Fase 3: het omkeerprofiel, gemeten en afgevoerd (25 aug 2026)

Op de dagen dat de klimaatpoort dicht stond (doel 2x ATR, 20 dagen):

| regel | n | treffer% | gem R |
|---|---|---|---|
| willekeurige instap | 6720 | 30 | -0,075 |
| momentum (KOOP + R/R) | 532 | 34 | -0,085 |
| omkeer (KOOP + R/R) | 1327 | 38 | **+0,156** |

Het gemiddelde ziet er goed uit, maar de winst komt uit scherpe correcties binnen opgaande markten
(2023 +0,94, 2024 +1,47, 2025 +0,93), niet uit de bearmarkten zelf: 2019 -0,48, 2022 -0,08,
2026 -0,34. Vooraf was afgesproken dat het profiel in minstens twee van de drie bearmarkten moest
standhouden. Eén van de vier dalende periodes is positief. Doorslaggevend: in 2026, de markt waar we
nu in zitten, verliest dit profiel 0,34 R per trade.

De profielparameter (`momentum` / `omkeer`) blijft als meetgereedschap in `scoorCandles()` staan,
standaard `momentum`; `analyseerMarkt()` gebruikt hem niet.

## Fase 4: shorts, de stop-cap is afgevallen (26 aug 2026)

Het plan stelde een `STOP_CAP_SHORT` van 1x ATR voor. Drie varianten naast elkaar:

| regel | n | gem R | 2018 | 2022 | 2025 | 2026 |
|---|---|---|---|---|---|---|
| cap 3x ATR, oorspronkelijk | 5377 | +0,064 | +0,15 | +0,19 | +0,13 | +0,10 |
| cap 1x ATR (het plan) | 7054 | +0,076 | +0,34 | +0,22 | **+0,02** | +0,28 |
| **cap 3x ATR + bestaande R/R-drempel** | 2017 | **+0,155** | +0,13 | +0,10 | **+0,30** | **+0,24** |

De stop knijpen houdt alle signalen maar verschuift de stop, en dat kostte juist 2025. De gewone stop
houden en signalen laten afvallen op de R/R-drempel die er al stond geeft ruim het dubbele, met alle
vier de dalende jaren positief en 8 van de 9 jaren positief. Er was dus geen nieuwe constante nodig.
`STOP_CAP_SHORT` is weer verwijderd. Meting C reproduceert exact, dus het long-pad is ongemoeid.

## eToro-beperking bij shorts (26 aug 2026)

Gemeten tegen het demo-account. eToro geeft per crypto twee configs: long op `settlementType: real`
met hefboom x1 en een stop tot 100% van de entry, short op `settlementType: cfd` **ook met hefboom
x1** maar met een stop tot maximaal 50%. Identiek voor BTC, ETH, SOL, XRP en ADA. Het is dus wel een
CFD, maar niet met hefboom: Kader hoeft "altijd x1, nooit hefboom" niet los te laten. Volledige
meting in [etoro-direct-handelen-plan.md](etoro-direct-handelen-plan.md) paragraaf 10.

---

## Meting H: relatieve sterkte versus BTC (2 sep 2026)

De sterkste vondst tot nu toe. Basis reproduceert de bekende cijfers: 3251 trades, +0,088 gemiddelde
R, high conviction +0,158 (iets hoger dan meting C omdat er zeven weken data bij zijn gekomen).

Drie filters op de COIN zelf getoetst, waar de poorten uit meting D naar de MARKT kijken.

**Afgevallen: boven de eigen EMA100.** +0,195 tegen +0,192 basis. De helft die het filter weggooit
doet +0,143, dus het sorteert niet. Het maakt 2025 bovendien slechter (-0,14 naar -0,61).

**Afgevallen: niet te ver uitgerekt boven EMA20.** Bij 2 ATR gebeurt er niets (geen enkel KOOP-signaal
staat daarboven), bij 1 ATR +0,197 tegen +0,192. Op high conviction geeft 2 ATR +0,210 tegen +0,193,
maar dat kost een derde van de trades en maakt 2026 slechter.

**De vondst: coins die zijn ACHTERGEBLEVEN op BTC doen het fors beter.** Binnen de koopsignalen van
Kader, over 30 dagen relatieve sterkte:

| relatieve sterkte 30d | n | treffer% | gem R |
|---|---|---|---|
| < -20% | 337 | 53 | **+0,775** |
| -20% tot -10% | 458 | 42 | +0,406 |
| -10% tot 0% | 732 | 33 | +0,132 |
| 0% tot +10% | 521 | 25 | -0,146 |
| +10% tot +25% | 342 | 24 | -0,146 |
| +25% tot +50% | 188 | 24 | -0,122 |
| > +50% | 146 | 32 | +0,168 |

Monotone helling over vrijwel het hele bereik, geen staarteffect. Alleen de laatste emmer wijkt af en
die is met n=146 de kleinste. Dezelfde vorm op high conviction (rs < -10%: +0,555, rs 0 tot +25%:
+0,045). Het houdt stand **zonder** de marktpoort, dus het is geen artefact van die doorsnede:

| regel | n | gem R | 18 | 19 | 20 | 21 | 22 | 23 | 24 | 25 | 26 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| basis (KOOP + R/R) | 3251 | +0,088 | -0,34 | 0,07 | 0,59 | 0,41 | -0,33 | 0,30 | -0,01 | -0,24 | -0,05 |
| + zwakker dan BTC | 1879 | **+0,168** | -0,69 | -0,10 | 0,90 | 0,53 | -0,27 | 0,34 | 0,16 | -0,18 | 0,04 |
| + sterker dan BTC | 1862 | -0,032 | -0,11 | 0,07 | 0,24 | 0,34 | -0,45 | 0,21 | -0,19 | -0,36 | -0,23 |

**Hoe het te lezen:** een KOOP-signaal eist al een opwaartse trend en bullish MACD. Een coin die
daarbij ook nog eens 25% harder is gestegen dan BTC in een maand, heeft het makkelijke deel gehad.
Een coin met hetzelfde signaal die juist is achtergebleven, is een terugval binnen een opgaande
trend. Kader koopt dus beter de dip in een sterke coin dan de doorgeschoten winnaar.

### H2e: wat het in de engine zetten kost en oplevert

De laatste kolom is de belangrijkste: gemiddelde R zegt niets over of het scherm nog gevuld is.

| variant | n | gem R | 2022 | 2025 | 2026 | dagen met signaal |
|---|---|---|---|---|---|---|
| **wat de app vandaag doet** | 1919 | +0,192 | -0,46 | -0,14 | +0,09 | 714 |
| zonder voorlopers boven +25% | 1703 | +0,207 | -0,41 | -0,11 | +0,10 | 686 |
| **zonder voorlopers boven +10%** | 1512 | **+0,243** | -0,34 | -0,07 | +0,10 | **670** |
| alleen achterblijvers (-10% of meer) | 666 | **+0,574** | **+0,01** | **+0,73** | +0,20 | 468 |

**De grens van +10% is bijna gratis.** Een kwart hoger gemiddelde voor 6% van de signaaldagen.

**"Alleen achterblijvers" repareert precies de kapotte jaren** (2022 van -0,46 naar +0,01, 2025 van
-0,14 naar +0,73), maar kost een derde van de signaaldagen. In een jaar waarin de poort toch al vaak
dicht staat is dat het verschil tussen weinig en geen signalen.

Zonder de marktpoort (H2f) wijst het dezelfde kant op: "alleen achterblijvers" geeft +0,362 tegen
+0,088, met 2025 op +0,03 en 2026 op +0,14 in plaats van -0,24 en -0,05.

**Kanttekening:** dit is één harness op één dataset, zonder aparte out-of-sample-periode. Geloofwaardig
maken het de monotone helling over zeven emmers, dat het standhoudt zonder de marktpoort, en dat het
in acht van de negen jaren dezelfde kant op wijst. Maar er zijn nu drie hypotheses en een handvol
drempels getoetst op dezelfde negen jaar. Voor de +10%-grens in de engine gaat is het de moeite waard
de meting één keer opnieuw te draaien op verse data.

## Meting K: doel meebewegen (29 sep 2026)

De vraag: levert het iets op als je de melding "nadert je doel, overweeg je doel te verhogen"
(`verhoogTP` in `tradeChecks.ts`) opvolgt? Die vuurt als de koers boven `drempelBijnaOpDoel()` staat,
MACD bullish is met een stijgend histogram, de koers nog onder het doel ligt en het verse doel van
`scoorCandles()` hoger uitkomt. Gemeten op exact dezelfde 3170 instappen als meting B, dus het verschil
komt alleen uit het beheer van de trade. De regel draait op het slot van elke dag met alleen de
candles tot dan; een verhoogd doel geldt pas vanaf de volgende dag.

- **B**: vaste stop, vast doel (wat de app nu aanneemt).
- **K1**: doel verhogen naar het verse doel zodra de regel vuurt, stop blijft staan.
- **K2**: als K1, en de stop gaat mee omhoog via `voorstelTrailingStop()`.

| variant | n | treffer% | gem R | totaal R | 18 | 19 | 20 | 21 | 22 | 23 | 24 | 25 | 26 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| B vast doel | 3170 | 32,1 | +0,083 | 264 | -0,34 | 0,07 | 0,59 | 0,41 | -0,33 | 0,30 | -0,01 | -0,24 | -0,14 |
| K1 doel mee | 3170 | 31,8 | +0,089 | 283 | -0,34 | 0,10 | 0,62 | 0,42 | -0,35 | 0,31 | -0,00 | -0,25 | -0,14 |
| K2 doel + stop mee | 3170 | 32,2 | +0,089 | 281 | -0,34 | 0,07 | 0,62 | 0,40 | -0,33 | 0,31 | -0,00 | -0,24 | -0,14 |

**De melding vuurt bijna nooit.** In 51 van de 3170 trades (1,6%), gemiddeld 1,1 keer per trade
waarin hij vuurt. Op die 51 trades levert opvolgen wel iets op: B +2,34, K1 +2,71, K2 +2,67 R per
trade. K2 verliest daar geen enkele trade (treffer 100%), K1 geeft een kwart ervan terug aan de stop
maar haalt een hogere mediaan. Over alle trades verdunt dat tot +0,006 R.

**Per jaar is het ruis.** K1 wint in 5 van de 9 jaren, K2 in 4, met verschillen van 0,01 tot 0,03 R;
één trade meer of minder in een jaar met een paar honderd trades verschuift het jaargemiddelde al zo
veel. K1 verliest in 2022 en 2025, juist de bearjaren. Per marktklimaat hetzelfde beeld: poort open
+0,226 (B) tegen +0,239 (K1) en +0,232 (K2), poort dicht vrijwel gelijk (-0,040 / -0,041 / -0,036).

**Conclusie: geen "verzet doel bij eToro"-knop bouwen.** De beslisregel was dat K1 of K2 in de meeste
jaren boven B moest uitkomen, niet in één bulljaar. K1 haalt formeel 5 van 9, maar met marges die
binnen de ruis vallen en verliezen in twee van de drie bearjaren; K2 haalt het niet. De melding zelf
kan blijven staan: hij kost niets en de trades waar hij vuurt doen het met opvolgen iets beter.

**Kanttekening:** de backtest toetst de regel één keer per dag op het slot, de app elke 5 tot 15
minuten. Een koers die binnen een dag door de laatste 10% naar het doel schiet, raakt in de backtest
meteen het doel zonder dat de regel kans krijgt. In het echt vuurt de melding dus vaker dan 1,6%. Om
dat te meten is intraday-data nodig; zonder die data is dit de ondergrens van het effect.

## Meting L: uitstapsignaal bij omslaand momentum (5 nov 2026)

De vraag (D5 in het plan): staat je positie op het slot van een dag minstens +1 R in winst en draait
het momentum, levert ingrijpen dan meer op dan wachten op doel of stop? Pas als dat in de meeste
jaren wint, krijgt Kader er een melding voor. Gemeten op exact dezelfde 3170 instappen als meting B
en K. De trigger draait op het slot met alleen de candles tot dan; de actie geldt vanaf de volgende
dag. Eén keer per trade.

Drie triggers, elk met twee acties:

- **T1**: slot onder EMA20.
- **T2**: slot onder EMA20 en MACD-histogram negatief.
- **T3**: MACD-histogram kruist van positief naar negatief.
- **stop**: stop naar de instap. **sluit**: verkopen op de open van de volgende dag.

| variant | n | treffer% | gem R | totaal R | 18 | 19 | 20 | 21 | 22 | 23 | 24 | 25 | 26 | wint jaren |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| B wachten | 3170 | 32,1 | +0,083 | 264 | -0,34 | 0,07 | 0,59 | 0,41 | -0,33 | 0,30 | -0,01 | -0,24 | -0,14 | |
| T1 stop | 3170 | 32,0 | +0,084 | 267 | -0,32 | 0,08 | 0,59 | 0,41 | -0,33 | 0,30 | -0,01 | -0,24 | -0,14 | 4 van 9 |
| T1 sluit | 3170 | 32,3 | +0,082 | 260 | -0,29 | 0,08 | 0,56 | 0,39 | -0,33 | 0,31 | -0,00 | -0,24 | -0,15 | 5 van 9 |
| T2 stop | 3170 | 32,0 | +0,084 | 265 | -0,34 | 0,08 | 0,59 | 0,41 | -0,33 | 0,30 | -0,01 | -0,24 | -0,14 | 2 van 9 |
| T2 sluit | 3170 | 32,2 | +0,081 | 256 | -0,34 | 0,08 | 0,56 | 0,39 | -0,33 | 0,31 | -0,01 | -0,24 | -0,15 | 4 van 9 |
| T3 stop | 3170 | 31,8 | +0,084 | 266 | -0,32 | 0,05 | 0,57 | 0,40 | -0,32 | 0,31 | -0,01 | -0,24 | -0,14 | 6 van 9 |
| T3 sluit | 3170 | 32,8 | +0,085 | 269 | -0,31 | 0,08 | 0,55 | 0,39 | -0,30 | 0,32 | -0,00 | -0,24 | -0,13 | 6 van 9 |

**De trigger vuurt bijna nooit.** T1 in 18 trades (0,6%), T2 in 16 (0,5%), T3 in 59 (1,9%). Een
swingtrade die +1 R staat loopt meestal door naar het doel of zakt terug, zonder dat het dagslot
eerst onder de EMA20 komt.

**Op de trades waar hij vuurt:** T3 sluit haalt +1,31 R tegen +1,23 R voor wachten (59 trades, samen
+5 R in negen jaar). T1 en T2 sluit doen het juist slechter dan wachten (+1,31 tegen +1,50 en +1,33
tegen +1,81): die trades liepen daarna vaak alsnog naar het doel. Stop naar instap scheelt overal
weinig, want de mediaan valt terug naar 0 R terwijl het gemiddelde nauwelijks stijgt.

**Conclusie: geen uitstapmelding bouwen.** Alleen T3 wint formeel in 6 van de 9 jaren, maar met een
verschil van +0,002 R per trade en jaarverschillen van 0,01 tot 0,03 R. Dat valt in dezelfde ruis
als meting K. T3 wint ook juist in de bearjaren (2018, 2022, 2026) en verliest in 2020 en 2021, dus
het is eerder "minder lang blijven zitten in een slechte markt" dan een bruikbaar uitstapmoment. Een
melding die over alle coins samen een keer of zes per jaar komt en per keer ongeveer +0,08 R oplevert, rechtvaardigt
geen extra melding. Daarmee vervalt ook de actie "winst nemen bij omslaand momentum" in de
"Eén ding vandaag"-kaart (D9). "Winst nemen vlak bij het doel" kan daar wel blijven.

**Kanttekening:** net als bij meting K toetst de backtest één keer per dag op het slot, terwijl de
app elke 5 tot 15 minuten kijkt. EMA20 en MACD zijn hier over de hele reeks per coin berekend in
plaats van over het venster van 200 candles van de app; beide zijn causaal, dus dat geeft geen
look-ahead, alleen een verwaarloosbaar ander startpunt.

## Meting M: Kansen met kosten, en een aparte toets (11 nov 2026)

De eerste meting met eToro's kosten erin. Eigen script, `app/scripts/meting-kansen.ts`, zodat
`backtest.ts` en dus alles wat Markt onderbouwt ongemoeid blijft. Draaien vanuit `app/`:
`npx tsx scripts/meting-kansen.ts basis|niveaus|soorten|top|toets`. 57 coins, data t/m 10 nov 2026.

Vier dingen zijn anders dan in de metingen hierboven:

- **Kosten.** eToro rekent 1% bij kopen en 1% bij verkopen van crypto. In R is dat 2% gedeeld door
  de stopafstand, dus een krappe stop betaalt veel meer dan een ruime.
- **Instap op de open na het signaal.** Het oordeel valt op een afgesloten dag; kopen kan pas
  daarna. `backtest.ts` stapt in op het slot van de signaaldag zelf.
- **Afstellen en toetsen gescheiden.** Kiezen op t/m november 2022, toetsen op 2023 t/m 2026, één
  keer. Signalen uit december 2022 tellen bij geen van beide: hun trade loopt de toetsjaren in.
- **Excess R.** De uitkomst min het gemiddelde van alle coins op dezelfde dag met dezelfde niveaus.
  Dat scheidt "deze regel kiest goed" van "het was een goede dag".

De beslisregels lagen vast voordat het script draaide, zie `docs/kansen-analyse-plan.md`,
paragraaf 5.

### M1: wat de kosten doen met wat er was

Gemiddelde R per trade, alle jaren, en tussen haakjes alleen 2023 en later.

| regel | zonder kosten | 1% per kant | 1% per kant, stop minimaal 10% |
|---|---|---|---|
| elke bar, niveaus van Markt | +0,020 | -0,251 (-0,300) | -0,122 (-0,153) |
| Markt KOOP + R/R | +0,106 | -0,152 (-0,254) | -0,093 (-0,170) |
| Markt KOOP + R/R, poort open | +0,220 | -0,052 (-0,140) | -0,010 (-0,074) |
| Kansen oud (radar + score 55 + R/R 2) | +0,224 | -0,174 (-0,258) | -0,073 (-0,188) |

Zonder kosten reproduceert dit de bekende cijfers (meting C: +0,106; meting J: +0,236). Met kosten
is elke regel negatief, ook Markts KOOP met de poort open. De stop van het oude Kansen-plan lag op
mediaan 7% van de koers; 2% kosten is dan ruim een kwart R.

**Dit raakt Markt ook.** Markt is in deze ronde bewust niet aangepast. Het vervolgvoorstel staat
onderaan.

### M2: welke opzet draagt de kosten

Op een neutrale selectie (EMA20 boven EMA50, slot boven EMA20, poort open), alleen t/m 2022, 30
dagen houdtijd, 1% per kant:

| stop | doel | mediane stop | bruto | netto |
|---|---|---|---|---|
| 1,5x ATR | 2R | 13% | +0,213 | +0,046 |
| 1,5x ATR | 3R | 13% | +0,317 | +0,149 |
| 2x ATR | 3R | 17% | +0,333 | +0,204 |
| **3x ATR** | **3R** | 25% | +0,395 | **+0,305** |
| onder low20 en EMA50 | 3R | 30% | +0,376 | +0,296 |

Een ruime stop houdt van het bruto resultaat het meeste over. Gekozen: 3x ATR, doel 3R, 30 dagen,
de eenvoudigste die in alle drie de meetbare afsteljaren boven de ijklijn bleef. Met "stop minimaal
10%" (eToro's gemeten grens voor BTC) zijn de cijfers identiek: 3x ATR ligt daar bijna altijd
voorbij. Langer vasthouden (60 of 90 dagen) gaf een hoger gemiddelde, maar geen betere excess R.

### M3: vier soorten kansen, op de afsteljaren

Zelfde opzet voor alle soorten, poort open, 1% per kant, alleen t/m 2022.

| soort | n | netto | excess | 90%-interval excess |
|---|---|---|---|---|
| ijk: elke bar | 942 | +0,284 | -0,004 | -0,03 tot +0,02 |
| bij de top, binnen 9% (de radar) | 338 | +0,552 | **+0,199** | +0,08 tot +0,31 |
| bij de top, binnen 1x ATR | 313 | +0,541 | +0,164 | +0,06 tot +0,27 |
| terugval: trend op, 10pp achter op BTC | 238 | +0,744 | +0,019 | -0,07 tot +0,11 |
| verse uitbraak, volume 1,5x | 194 | +0,572 | +0,087 | -0,10 tot +0,28 |
| rustige opbouw, ATR-krimp 0,8 | 281 | +0,188 | +0,024 | -0,11 tot +0,15 |

- **Bij de top** houdt stand. De afstand in ATR meten in plaats van in procenten voegt niets toe.
- **Terugval** heeft het hoogste gemiddelde en geen excess. Dat is de vondst uit meting H opnieuw
  bekeken: de achterblijvers vielen op dagen dat alles steeg. Het was een markteffect, geen
  betere keuze van de coin.
- **Verse uitbraak** en **rustige opbouw** komen niet aantoonbaar boven de ijklijn.

Binnen "bij de top": drempel 60 gaf +0,125 excess, 70 +0,199, 80 +0,115. De Markt-score van 55
erbij veranderde niets (337 van de 338 trades haalden die al). Boven de 70 lopen de emmers niet op
(70 tot 80 +0,19, 80 tot 90 +0,09, 90 tot 100 +0,17), dus een fijnere sortering is niet te
onderbouwen.

Eén regel ging naar de toets: radar 70 of hoger, poort open, stop 3x ATR, doel 3R, 30 dagen.

### M4: de toets, 2023 t/m 2026

| regel, 1% per kant | n | netto | excess | 90%-interval excess | 23 | 24 | 25 | 26 |
|---|---|---|---|---|---|---|---|---|
| Markt KOOP + R/R, poort open | 1269 | -0,140 | -0,016 | -0,08 tot +0,05 | +0,02 | -0,13 | -0,44 | -0,03 |
| Kansen oud, poort open | 662 | -0,194 | -0,112 | -0,33 tot +0,07 | -0,18 | -0,09 | -0,67 | -0,02 |
| **Kansen nieuw** | 691 | **+0,290** | +0,040 | -0,01 tot +0,09 | +0,39 | +0,65 | -0,30 | -0,04 |
| idem, zonder poort | 796 | +0,215 | +0,036 | -0,01 tot +0,09 | +0,36 | +0,60 | -0,37 | -0,16 |
| idem, 1,5% per kant | 691 | +0,223 | +0,034 | -0,01 tot +0,09 | | | | |
| idem, alleen de 18 coins van voor 2019 | 275 | +0,251 | -0,009 | -0,13 tot +0,11 | | | | |

Tegen de lat:

- ja: minstens 150 trades in de toetsjaren (691)
- **nee**: excess R aantoonbaar boven nul (ondergrens interval -0,01)
- ja: wint van Markt KOOP met poort (+0,290 tegen -0,140)
- **nee**: excess positief in minstens 3 van de 4 toetsjaren (2 van 4)
- ja: excess positief in de meerderheid van alle jaren (5 van 7)

De regel haalt de lat niet. Het netto gemiddelde zelf heeft een interval van -0,10 tot +0,64. Met
"stop minimaal 10%" is de uitkomst gelijk (+0,286 over 688 trades). Op 33% van de dagen in de
toetsjaren stond er minstens één coin op de radar met de poort open.

**Hoe het te lezen:** het nieuwe plan is veel beter dan het oude (van -0,19 naar +0,29 R), en dat
komt uit de opzet: de ruime stop, het grote doel en de poort. Welke coin de radar kiest doet daar
weinig aantoonbaars bovenop. Een coin van voor 2019 doet het niet beter dan willekeurig, dus een
deel van het effect in de afsteljaren leunde op nieuwkomers.

**Aanvulling na review (12 nov 2026).** De zin "dat komt uit de opzet" klopt maar half. Met
hetzelfde plan en dezelfde poort, in dezelfde toetsjaren, en zonder iets bij te stellen:

| toetsjaren, 1% per kant, stop 3x ATR, doel 3R, poort open | n | netto | basis van de dag | excess | doel / stop / tijd om |
|---|---|---|---|---|---|
| elke coin | 1952 | +0,099 | +0,110 | -0,010 | 15% / 41% / 45% |
| radar 70 (Kansen nieuw) | 691 | +0,290 | +0,250 | +0,040 | 21% / 41% / 38% |

"Basis van de dag" is het gemiddelde van alle coins op de instapdag (netto min excess). Opzet en
poort samen geven +0,10 R (huidige poort; N4 noemt +0,08 R met de strengere EMA200-poort); de
radar zit daar +0,19 R boven (90%-interval -0,10 tot +0,45, bootstrap per instapmaand). Dat
verschil zit vooral in *wanneer* de radar iets toont (+0,14 R aan betere dagen) en weinig in
*welke* coin (+0,05 R: excess +0,04 tegen -0,01 voor elke coin). Excess R meet alleen het tweede,
dus de lat kon het eerste niet zien. Het besluit verandert niet: ook dit verschil is niet aantoonbaar, en de
toetsjaren zijn na meting M en N twee keer bekeken, dus een nieuwe regel hierop toetsen kan niet
meer eerlijk. Of de radar een goed moment aanwijst, moet het live trackrecord laten zien.

Twee kleinere punten uit dezelfde review:

- Eis 3b ("wint van Markt KOOP met poort") vergeleek Kansen nieuw met Markts KOOP op Markts eigen,
  oude plan. Dat meet plan en keuze samen, dus het "ja" zegt weinig. Met hetzelfde plan haalde Markts
  KOOP +0,13 R (meting N4), en dan wint de radar nog steeds.
- Het doel ligt bij een mediane stop van 17% zo'n 50% boven de instap. Bijna acht van de tien trades
  in de toets haalden het doel niet en liepen op de stop of op de 30 dagen af. Lees het doel dus als een
  plafond, niet als de verwachte uitkomst.

### Wat er in de app veranderd is

- Kansen is een volglijst: altijd WATCH. De kaart zegt wat het plan na kosten deed. (In #115 ging de
  koopknop eruit; #116 zette hem terug, omdat handelen vanuit Kader het doel is. Sinds de review van
  12 nov 2026 is hij alleen de hoofdknop bij een radar-coin in een gunstig klimaat. Daarbuiten, en
  bij de coins van een lege radar, is het een gewone knop.)
- Het plan is stop 3x ATR en doel 3R (`radarNiveaus` in `engine/momentum.ts`).
- Het oordeel valt op de laatste afgesloten dag; de app rekende tot nu toe met de lopende dag,
  wat de backtest nooit gemeten heeft.
- Het klimaat van Markt staat ook op Kansen.
- Signaalresultaat volgt elke radar-coin met het plan van de kaart en toont het gemiddelde na
  kosten naast het ijkpunt van +0,29 R. Zo wordt deze meting live nagekeken. Het logboek stapt in
  op de koers van het moment van de scan, de meting op de open van de dag erna.

### Kanttekeningen

- Met de poort open zijn er maar drie meetbare afsteljaren (2020, 2021, 2022): de marktbreedte
  vraagt minstens 20 coins met historie.
- De minimale stop is alleen voor BTC gemeten (10%). Voor de andere coins is hij onbekend.
- De live spread van eToro komt nog boven de 1% per kant. Die is niet gemeten.
- Overlevingsbias: het universum zijn coins die nu op eToro staan.
- Het interval komt uit een bootstrap per kalendermaand van instap. Trades lopen tot 30 dagen en
  steken dus over maandgrenzen heen, waardoor het interval eerder te smal dan te breed is. De
  uitkomst valt daar niet door om: de regel haalt de lat ook met dit interval niet.
- Een trade die bij het einde van de data nog loopt telt niet mee.
- Na een onafhankelijke review zijn twee dingen in het script aangescherpt (de maand tussen
  afstellen en toetsen, en lopende trades aan het einde). De toets gaf daarna exact dezelfde
  uitkomst; de afstelcijfers verschoven in de derde decimaal en de keuzes bleven gelijk.
- De toetsjaren zijn één keer bekeken voor de regel die getoetst is. De bestaande regels (Markt
  KOOP, Kansen oud) stonden als ijk in dezelfde tabel en waren niet te vermijden.

### Vervolgvoorstel voor Markt

Niet uitgevoerd, wel gemeten: Markts KOOP met de poort open gaat met 1% per kant van +0,220 naar
-0,052 R per trade, en naar -0,140 in 2023 t/m 2026. De oorzaak is dezelfde als bij Kansen: de
stop onder de swing low ligt op mediaan 11% van de koers. Wat een vervolg zou moeten meten:
dezelfde ruime opzet op Markts selectie, de kosten in de drempels van `drempels.ts`, en de
afgesloten dag in `analyseerMarkt`. Tot dan beloven de cijfers in `drempels.ts` meer dan er na
kosten overblijft.

## Meting N: Markt na kosten (11 nov 2026)

Vervolg op meting M. Script: `app/scripts/meting-markt.ts`, dat de kern van `meting-kansen.ts`
gebruikt. Draaien vanuit `app/`: `npx tsx scripts/meting-markt.ts poort|score|onderdelen|toets`.
De beslisregels lagen vooraf vast in `docs/markt-kosten-plan.md`, paragraaf 5.

Zelfde opzet als meting M: 1% kosten per kant, instap op de open na het signaal, afstellen op
signalen t/m november 2022, toetsen op 2023 t/m 2026. Het plan is niet opnieuw afgesteld: stop
3x ATR, doel 3R, hoogstens 30 dagen.

Twee trappen. Trap 1 (KOOP): het signaal volgen houdt na kosten aantoonbaar geld over. Trap 2
(STERK KOOP, BEVESTIGD): aantoonbaar beter dan de gewone KOOP-coins op dezelfde dag.

### N1: de klimaatpoort, op de afsteljaren

Elke coin met het plan, zonder verdere selectie.

| poort | n | netto R | 90%-interval | jaren positief |
|---|---|---|---|---|
| geen poort | 1911 | +0,107 | -0,08 tot +0,32 | 3 van 5 |
| huidig: BTC boven EMA50, breedte stijgt | 942 | +0,284 | -0,02 tot +0,58 | 2 van 3 |
| **huidig, plus BTC boven EMA200** | 707 | **+0,474** | +0,12 tot +0,80 | 2 van 3 |
| huidig, plus breedte minstens 50% | 835 | +0,263 | -0,09 tot +0,62 | 2 van 3 |
| BTC boven EMA50 en EMA200, zonder breedte | 922 | +0,386 | +0,10 tot +0,67 | 2 van 4 |

Alleen de huidige poort met "BTC boven EMA200" erbij haalt in de afsteljaren de eis (interval
boven nul, meerderheid van de jaren). 2022 blijft in elke variant een zwaar verliesjaar; een poort
maakt er minder trades van, geen betere.

### N2: de score en BEVESTIGD, op de afsteljaren

Met die poort open. Excess is de netto R min die van elke coin op dezelfde dag met de poort open.

| selectie | n | netto R | excess | 90%-interval excess |
|---|---|---|---|---|
| elke coin, poort open | 707 | +0,474 | -0,014 | -0,04 tot +0,01 |
| score 55 of hoger (KOOP) | 689 | +0,460 | -0,018 | -0,07 tot +0,03 |
| score 72 of hoger (STERK KOOP) | 606 | +0,483 | -0,015 | -0,08 tot +0,05 |
| BEVESTIGD | 420 | +0,504 | -0,012 | -0,09 tot +0,07 |
| score onder 55 (geen KOOP) | 324 | +0,657 | -0,003 | -0,07 tot +0,07 |

Tegen de gewone KOOP-coins op dezelfde dag (de eis van trap 2): score 72+ -0,024, score 75+
-0,028, BEVESTIGD -0,022, alle intervallen rond nul.

De score kiest na kosten niet. Coins onder de 55 deden het met de poort open minstens zo goed.

### N3: de losse onderdelen, op de afsteljaren

| onderdeel | n | netto R | excess | 90%-interval excess |
|---|---|---|---|---|
| trend op (EMA20 boven EMA50) | 624 | +0,421 | +0,006 | -0,05 tot +0,06 |
| slot boven EMA20 | 691 | +0,460 | -0,014 | -0,06 tot +0,03 |
| RSI gezond (45 tot 68) | 633 | +0,465 | +0,010 | -0,04 tot +0,06 |
| MACD bullish | 660 | +0,474 | +0,005 | -0,05 tot +0,06 |
| volume 1,2x of meer | 582 | +0,548 | -0,008 | -0,07 tot +0,05 |
| volume 1,5x of meer | 502 | +0,594 | +0,005 | -0,04 tot +0,05 |

Geen enkel onderdeel komt aantoonbaar boven de andere coins uit.

**Trap 2 heeft daarmee geen kandidaat.** Geen scoreband, BEVESTIGD of onderdeel haalt de
afstelpoort, dus er is voor trap 2 niets getoetst.

### N4: de toets voor trap 1, 2023 t/m 2026

Eén regel ging naar de toets: score 55 of hoger, poort open met BTC ook boven EMA200, het plan.

| regel, 1% per kant | n | netto R | 90%-interval | 23 | 24 | 25 | 26 |
|---|---|---|---|---|---|---|---|
| **KOOP: score 55+, poort met BTC boven EMA200** | 1586 | **+0,112** | -0,18 tot +0,41 | +0,21 | +0,17 | -0,22 | +0,26 |
| idem, elke coin (zonder score) | 1732 | +0,079 | -0,21 tot +0,38 | +0,15 | +0,08 | -0,14 | +0,27 |
| idem, met de huidige poort | 1780 | +0,133 | -0,16 tot +0,42 | +0,39 | +0,17 | -0,22 | +0,04 |
| idem, zonder poort | 2327 | +0,020 | -0,23 tot +0,27 | +0,33 | +0,14 | -0,37 | -0,05 |
| idem, zonder kosten | 1586 | +0,232 | -0,06 tot +0,54 | | | | |
| idem, 1,5% per kant | 1586 | +0,052 | -0,24 tot +0,35 | | | | |
| ter vergelijking: Markt nu (eigen niveaus, huidige poort) | 1269 | -0,140 | | +0,02 | -0,13 | -0,44 | -0,03 |

Tegen de lat:

- ja: minstens 150 trades in de toetsjaren (1586)
- **nee**: netto R aantoonbaar boven nul (ondergrens interval -0,18)
- ja: netto R positief in minstens 3 van de 4 toetsjaren (3 van 4)
- ja: netto R positief in de meerderheid van alle jaren (5 van 7)

**Trap 1 haalt de lat niet.** Drie van de vier eisen kloppen, maar het gemiddelde is niet
aantoonbaar boven nul. Met "stop minimaal 10%" is de uitkomst gelijk (+0,109). Op 29% van de dagen
in de toetsjaren stond de poort open met minstens één KOOP.

### Hoe het te lezen

- **Het ruime plan is ook op Markt veel beter dan het huidige**: van -0,14 naar +0,11 R per trade
  na kosten. Dat komt uit het plan, niet uit de score.
- **De score kiest niet.** Elke coin met de poort open deed +0,08 R, KOOP-coins +0,11 R. In de
  afsteljaren was het verschil zelfs licht negatief.
- **De poort doet werk, maar minder dan gedacht.** Zonder poort +0,02 R, met poort +0,11 tot
  +0,13 R. De variant met EMA200 erbij, die in de afsteljaren het beste was, is op de toets niet
  beter dan de huidige poort (+0,112 tegen +0,133). Er is dus geen reden de poort te veranderen.
- **"Niet aantoonbaar" is niet hetzelfde als "werkt niet".** Vier toetsjaren van coins die samen
  bewegen geven een interval van ongeveer 0,3 R aan weerszijden. Een gemiddelde van +0,11 R valt
  daar niet van nul te onderscheiden. Om de lat te halen had het rond +0,3 R moeten liggen, of
  moeten er meer jaren bij. Dat is de prijs van de strenge lat, en die was vooraf gekozen.

### Wat er in de app veranderd is

Zie `docs/markt-kosten-plan.md`, paragraaf 10. Kort: Markt toont geen kooplabels tot ze zich
bewijzen (twee schakelaars in `drempels.ts`), het plan is stop 3x ATR en doel 3R, de score rekent
op de afgesloten dag, en het signaalboek volgt het ruwe signaal na kosten. De koopknop blijft.

### Kanttekeningen

- De toetsjaren waren in meting M al één keer bekeken. Daarom de afstelpoort en hoogstens twee
  regels naar de toets; er is er één gegaan.
- Met een poort die marktbreedte vraagt zijn er drie meetbare afsteljaren (2020, 2021, 2022). De
  eis "meerderheid van de jaren" is daar gelezen als 2 van de 3.
- De regel met de minste onderdelen was "elke coin met de poort open". Getoetst is de regel met
  score 55 of hoger, omdat dat het label is waar het om gaat; trap 1 vraagt niet dat de coin beter
  is dan een andere. De uitkomst van "elke coin" staat ernaast.
- Verder gelden de kanttekeningen van meting M: de minimale stop is alleen voor BTC gemeten, de
  live spread komt nog boven de 1%, en het universum bestaat uit coins die nu op eToro staan.

## Meting O: het Markt-algoritme als portefeuille, met nieuwe toetscoins (12 nov 2026)

Script: `app/scripts/meting-algoritme.ts`. Draaien vanuit `app/`:
`npx tsx scripts/meting-algoritme.ts ijk|uitstap|instap|selectie|combinatie`, en één keer `toets`.
Holdout-data: `node scripts/haal-holdout.mjs` vanuit de repo-root. Beslisregels vooraf vast in
`docs/algoritme-plan.md`, met aanvulling 6a na de review en vóór de toets. Het rapport met het
voorstel staat in `docs/review-markt-algoritme.md`.

Drie dingen zijn nieuw ten opzichte van meting M en N:

- **Geld in plaats van R.** Een portefeuille van 10 plekken (of 3 of 5), 1% per kant, instap op de
  open na het signaal, cash rendeert niets. Jaarrendement (CAGR), grootste terugval, per jaar.
  Periode 15 nov 2019 (vanaf dan is de poort te bepalen) t/m 11 nov 2026.
- **Uitstappen zonder vast doel**: een stop die meeloopt, of verkopen op een regel.
- **Een nieuwe toetsset**: 359 coinreeksen van Binance die nooit in een meting zaten (352 coins,
  118 gedelist, geknipt bij redenominaties). Afstellen op de 57, één keer toetsen op de holdout.

Controles: Nu als losse trades geeft exact meting N4 (1780 trades, +0,133 R), BTC houden geeft
exact de koersverhouding min de kosten. Een onafhankelijke review vond geen vooruitkijken; wel
ongecorrigeerde redenominaties in de holdout, die vóór de toets zijn weggeknipt.

### O1: hoe Nu ervoor staat als portefeuille (57 coins)

| strategie | CAGR | max terugval | 20 | 21 | 22 | 23 | 24 | 25 | 26 |
|---|---|---|---|---|---|---|---|---|---|
| BTC houden | +36% | -77% | +302% | +60% | -64% | +156% | +121% | -6% | -16% |
| BTC met de poort | -2% | -76% | +44% | +20% | -49% | -21% | +19% | +5% | 0% |
| BTC boven EMA200 | +20% | -64% | +154% | -6% | -10% | +42% | +50% | -21% | 0% |
| **Nu** (score 55+, poort, stop 3x ATR, doel 3R, 30d) | **+11%** | **-89%** | +151% | +299% | -59% | +39% | -38% | -28% | -19% |
| Nu, zonder kosten | +35% | -77% | | | | | | | |

Nu verliest sinds 2024 elk jaar, en de poort als aan/uit-knop voor BTC zelf kost geld: hij wisselt
16 keer per jaar en elke wissel kost 2%.

### O2: uitstap, instap, selectie (57 coins)

Uitstap, met de instap van Nu:

| uitstap | CAGR | max terugval | netto R | mediane R |
|---|---|---|---|---|
| U0 doel 3R, 30d (Nu) | +11% | -89% | +0,18 | -0,22 |
| U1 doel 3R, 90d | +9% | -94% | +0,29 | |
| U2 stop mee, hoogste slot min 3x ATR | +20% | -71% | +0,35 | |
| U3 verkopen na slot onder EMA50 | +48% | -68% | +0,44 | |
| **U4 stop mee, laagste 20 dagen** | **+78%** | -69% | +1,33 | -0,39 |
| U5 vast tot +3R, daarna stop mee | +18% | -90% | +0,61 | |
| U6 verkopen als de poort dicht is | 0% | -86% | +0,17 | |

Instap, met U4: score 55+ +77,8%, elke coin +77,5%, uitbraak 50d +47%, uitbraak 100d +37%, EMA50
boven EMA200 +76% (terugval -56%), 90d-rendement positief +66%. De score kiest ook hier niet; volgens
de regel ging "elke coin" door.

Selectie, elke coin + U4: bij te veel signalen de **laagste volatiliteit eerst** wint met elk aantal
plekken (3: +102%, 5: +103%, 10: +88%). Score eerst +40 tot +78%, hoogste 90d-rendement +19 tot
+43%, achterblijver +32 tot +75%, willekeur +47 tot +66%. Gelijk risico in plaats van gelijk
gewicht maakt de terugval kleiner (-36% bij 3 plekken) maar het rendement ook (+27%).

### O3: de toets op de holdout, één keer

| regel | 57 coins | holdout | terugval holdout | trades | netto R holdout | 90%-interval |
|---|---|---|---|---|---|---|
| Nu | +11% | **-5%** | -96% | 660 | +0,09 | -0,11 tot +0,29 |
| A: Nu-instap + U4 | +78% | +3% | -96% | 493 | +0,47 | -0,04 tot +1,14 |
| B: elke coin + U4 | +78% | +3% | -96% | 493 | +0,47 | -0,04 tot +1,14 |
| **C: elke coin + U4, 5 plekken, rustigste eerst** | +103% | **+51%** | -68% | 259 | **+1,55** | **+0,37 tot +3,09** |

Per jaar op de holdout, C tegen Nu: 2020 +56% / +133%, 2021 +1368% / +341%, 2022 -46% / -56%,
2023 +19% / +50%, 2024 +13% / -63%, 2025 -8% / -55%, 2026 +14% / -38%.

Tegen de lat: **A en B halen hem niet** (maandverschil niet aantoonbaar, beter in 2 van 7 jaren,
terugval -96%). **C haalt alle vijf de eisen**: 259 trades, CAGR hoger, maandverschil +3,9% met
interval +0,7% tot +7,5%, beter in 5 van 7 jaren, terugval -68% tegen -77% voor BTC houden.

Gevoeligheid op C (holdout): 1,5% per kant +40%, stop minimaal 10% +51%, crashcandles slechter
gevuld +48%. Zonder de coin met de grootste bijdrage blijft de netto R aantoonbaar boven nul
(57 coins zonder DOGE +1,58, holdout zonder WRX +1,13).

### Hoe het te lezen

- **De meelopende stop is het grootste winpunt, maar alleen samen met de keuze voor rustige coins.**
  Op de holdout redt de stop alleen Nu niet (+3%, terugval -96%): wie willekeurige altcoins koopt
  verliest dat geld in 2022 en 2024 tot 2026 alsnog.
- **De score kiest niet, ook niet als portefeuille.** Score 55+ en "elke coin" doen exact hetzelfde
  op de holdout.
- **Rustig eerst is wat kiest.** Op de 57 coins betekent dat vooral BTC, BNB, TRX, ETH, XLM en XRP.
- **C wint van Nu, niet aantoonbaar van BTC houden.** Zonder 2021 haalt C op de 57 coins +36% per
  jaar en op de holdout +3%, tegen +32,5% voor BTC houden. C zakt wel minder diep (-60% en -68%
  tegen -77%). 2021 is echte historie (de review heeft de DOGE-trade nagerekend), maar het is één
  jaar.

### Kanttekeningen

- De holdout is nieuw in coins, niet in tijd: dezelfde jaren en dezelfde poort uit BTC en de 57
  coins. Dat de poort werkt is hiermee niet opnieuw bewezen.
- Op de holdout kiest "rustig eerst" vaak Tron-tokens (SUN, JST, WIN, BTTC) en XMR, die op eToro
  waarschijnlijk niet te koop zijn. Het effect geldt voor de doorsnede, niet voor die coins.
- De meelopende stop wordt op het dagslot gezet en geldt de dag erna. eToro moet de stop dan elke
  dag laten verzetten; of en hoe snel dat kan is niet gemeten.
- In de afstelronde zijn op de 57 coins zo'n dertig varianten bekeken. Daarom ging er maar één
  combinatie naar de holdout, met drie regels ernaast.

## Meting P: het klimaat op 148 coins (12 nov 2026)

Na het uitbreiden van het universum naar 148 coins: de marktbreedte in de poort over alle 148 of over de
57 gemeten coins? Beslisregel vooraf en volledige uitkomst in `docs/universum-uitbreiding.md`. Kort: de
twee poorten zeggen op 98% van de dagen hetzelfde, en de brede poort is in alle vier de combinaties (Nu
en regel C, handelen in 57 of in 148 coins) iets slechter, met 1,5 tot 3 procentpunt minder CAGR. De
breedte blijft op de 57 (`KLIMAAT_UNIVERSUM` in `analyzer.ts`).

## Meting Q: de lat voor het Kader-mandje (12 nov 2026)

Script: `app/scripts/meting-algoritme.ts lat`. Doel: de noodrem en het ijkmoment uit
`docs/mandje-lat.md` narekenen voordat het mandje (regel C) als advies in de app komt. Regel C op
de 148 coins (142 met historie), 1,5% per kant, poort over de 57. Per startmaand een verse
papieren portefeuille van 24 maanden, zoals de live naloop die leeg begint: 61 startmaanden, nov
2019 t/m nov 2024. Dit is een beschrijving van de historie, geen toets: de jaren en de coins zijn
al bekeken.

### Q1: haalt regel C op 148 coins met 1,5% nog wat meting O zei?

| strategie | CAGR | max terugval | 20 | 21 | 22 | 23 | 24 | 25 | 26 |
|---|---|---|---|---|---|---|---|---|---|
| BTC houden | +36% | -77% | +302% | +60% | -64% | +156% | +121% | -6% | -16% |
| C, 148 coins, 1,5% | +79% | -70% | +206% | +1880% | -43% | +17% | +36% | -2% | +8% |
| C, 148 coins, 1% | +89% | -64% | +221% | +1950% | -39% | +26% | +47% | +3% | +14% |
| C, 57 coins, 1,5% | +92% | -65% | +206% | +2074% | -44% | +26% | +97% | +15% | -9% |

Ja, dezelfde orde van grootte. Maar vrijwel de hele voorsprong op BTC komt uit 2020 en 2021; van
2023 t/m 2026 deed BTC houden het elk jaar beter of gelijk.

### Q2: hoe vaak gaat de lat af, en kost of spaart dat geld?

"Met lat": na het afgaan alles verkopen en cash tot het einde van de 24 maanden. Mediaan
eindvermogen na 24 maanden; de gemiddelden worden bepaald door de starts in 2020 (+3000% en meer).

| regel | gaat af, alle starts | mediaan 24m zonder / met | gaat af, starts vanaf 2022 | mediaan 24m zonder / met |
|---|---|---|---|---|
| ijkmoment: -10% na 6 of 12 mnd | 34% | +29% / +29% | 43% | +22% / +22% |
| noodrem -30% | 100% | +29% / +10% | 100% | +22% / +4% |
| noodrem -40% | 93% | +29% / -1% | 89% | +22% / -8% |
| noodrem -50% | 43% | +29% / +30% | 3% | +22% / +22% |
| noodrem -60% | 13% | +29% / +29% | 0% | +22% / +22% |

- **Een noodrem op -40% is onbruikbaar**: regel C zakt binnen twee jaar bijna altijd 40% van zijn
  top, en de rem had dan het herstel gemist. Gekozen: **-60%**.
- **Het ijkmoment gaat vaak af** en spaart geen geld: de starts waar het afging eindigden sinds 2022
  mediaan op -12% zonder lat en -21% met. Het blijft staan als eerlijkheidsschakelaar: wie na een
  half jaar op -10% staat, krijgt dat te horen en geen advies meer.
- Er is een reële kans (ongeveer 4 op 10) dat het advies op 12 mei 2027 uitgaat door een slechte
  marktfase, niet door een kapotte regel. Dat is vooraf geaccepteerd.

### Kanttekeningen

- Overlappende startmaanden: de 61 vensters zijn niet onafhankelijk. De percentages zijn een
  indruk, geen kans.
- Verkopen na het afgaan rekent 1,5% over het belegde deel, geschat uit het aantal open plekken.
- 6 van de 148 coins hebben geen historie in `data/historie/` en tellen niet mee.

## Meting R: de drie generaties van Markt naast elkaar (30 nov 2026)

Script: `app/scripts/meting-vergelijk.ts`, dat de kern van `meting-algoritme.ts` gebruikt (portefeuille,
kosten, poort, knippen bij redenominaties). Draaien vanuit `app/`: `npx tsx scripts/meting-vergelijk.ts`.
Data: `node scripts/haal-historie.mjs 9` en `node scripts/haal-holdout.mjs` vanuit de repo-root,
opgehaald op 30 nov 2026. Het rapport voor Thom en Kevin staat in `docs/vergelijking-algoritmes.md`.

**Dit is een beschrijving, geen toets.** Alle jaren en alle coins zijn in meting M tot en met Q al
bekeken, en regel C is op de 57 coins uit ongeveer dertig varianten gekozen. Er is in deze meting
niets afgesteld; de keuzes hieronder lagen vast voordat het script draaide.

### Opzet

| generatie | regel | niveaus en uitstap | plekken, volgorde |
|---|---|---|---|
| Origineel (tot 11 nov) | score 55+ en R/R 2 op de eigen niveaus, poort open | stop onder de swing low (0,5 tot 3x ATR), doel entry + 3x ATR, hoogstens 30 dagen | 10 en 5, hoogste score eerst |
| Nu (11 en 12 nov) | score 55+, poort open | stop 3x ATR, doel 3R, hoogstens 30 dagen | 10 en 5, hoogste score eerst |
| Mandje (regel C, sinds 12 nov) | elke coin, poort open | beginstop 3x ATR, geen doel, stop mee met het laagste punt van 20 dagen | 5, rustigste eerst |

- Origineel liep in de app met de poort: `analyseerMarkt()` zette KOOP op WATCH als `poortOpen()`
  dicht stond (`git show 658987e^:app/src/engine/analyzer.ts`, rond regel 385). De variant zonder
  poort staat in de tabellen als ijk.
- Kosten 1,5% per kant als hoofduitkomst, 1% ernaast. Instap op de open na het signaal. Cash rendeert
  niets. Poort altijd uit BTC en de breedte van de 57 coins.
- Periode 15 nov 2019 (eerste dag dat de poort te bepalen is) t/m **29 nov 2026** (laatste
  afgesloten dag in de data). 2019 is alleen die staart van zes weken.
- Sets: 57 coins (`KLIMAAT_UNIVERSUM`), 148 coins (`STANDAARD_UNIVERSUM`, 143 reeksen met
  historie), holdout (359 reeksen van 352 coins, 118 gedelist). Origineel en Nu draaiden in de app op
  de 57, het mandje op de 148.
- Marktfase, vooraf vast: een dag is een bull-dag als het BTC-slot van de dag ervoor boven de EMA200
  van BTC lag, anders bear. 1555 van de 2571 dagen bull (60%), 1016 bear (40%).

### Controle vooraf: geknipt op 11 nov 2026

| controle | verwacht | uitkomst |
|---|---|---|
| N4, Nu als losse trades, 57 coins, 1%, 2023+ | 1780 trades, +0,133 R | 1780, +0,133 |
| N4, Markt eigen niveaus met poort (Origineel), 1%, 2023+ | 1269 trades, -0,140 R | 1269, -0,140 |
| Q1, C, 148 coins, 1,5% | +79%, -70%, jaren +206 +1880 -43 +17 +36 -2 +8 | exact gelijk |
| Q1, C, 148 coins, 1% | +89%, -64% | exact gelijk, ook per jaar |
| Q1, C, 57 coins, 1,5% | +92%, -65% | exact gelijk, ook per jaar |
| O3, C op de holdout, 1% | +51%, -68%, 259 trades | +51%, -68%, 259 |
| O3, Nu op de holdout, 1% | -5%, -96%, 660 trades | **-4%**, -96%, 660 |

De ene afwijking komt uit de holdout zelf: die is opnieuw opgehaald. Op 11 nov geknipt zijn het nu
356 reeksen tegen 359 in meting O, terwijl de data van meting O ook op 11 nov eindigde. Dat verschil
komt dus van ongeveer drie reeksen die toen bij Binance stonden en nu niet meer. Los daarvan telt de
volledige holdout van nu weer 359 reeksen: ENSO, GIGGLE en ZBT haalden pas na 11 nov de 400 candles.
Het aantal trades van Nu is gelijk aan meting O.
Verder: de dagstappen geven op alle 46 curves dezelfde CAGR en terugval als `uitslag()` uit meting O,
en "BTC boven EMA200" is op geen enkele bear-dag belegd (de fase-indeling valt samen met zijn regel).
Een verifier draaide de bestaande onderdelen van `meting-algoritme.ts` (`ijk` t/m `klimaat`) voor en
na de wijziging: byte-identiek.

### R1: hoofdtabel, 1,5% per kant

57 coins:

| regel | CAGR | max terugval | 20 | 21 | 22 | 23 | 24 | 25 | 26 | trades/jaar | dagen in markt | n | netto R | mediane R |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| BTC houden | +32% | -77% | +302% | +60% | -64% | +156% | +121% | -6% | -32% | | 100% | | | |
| BTC boven EMA200 | +13% | -70% | +143% | -13% | -11% | +31% | +38% | -28% | -2% | | 60% | | | |
| Origineel, poort, 10 | -14% | -86% | -13% | +78% | -49% | +18% | -35% | -26% | -25% | 133 | 50% | 935 | -0,09 | -1,22 |
| Origineel, poort, 5 | -21% | -93% | -15% | +75% | -56% | +3% | -40% | -30% | -32% | 77 | 48% | 544 | -0,14 | -1,22 |
| Origineel, zonder poort, 10 | -52% | -100% | +17% | -40% | -74% | -6% | -61% | -67% | -70% | 236 | 86% | 1659 | -0,30 | -1,22 |
| Nu, 10 | +1% | -93% | +124% | +260% | -61% | +24% | -45% | -32% | -25% | 96 | 68% | 678 | +0,12 | -0,27 |
| Nu, 5 | +8% | -90% | +89% | +498% | -60% | +100% | -59% | -29% | -34% | 49 | 66% | 343 | +0,18 | -0,24 |
| **Mandje, 5** | **+91%** | **-65%** | +206% | +2074% | -44% | +26% | +97% | +15% | -9% | 28 | 65% | 197 | +6,68 | -0,40 |

148 coins:

| regel | CAGR | max terugval | 20 | 21 | 22 | 23 | 24 | 25 | 26 | trades/jaar | n | netto R | mediane R |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Origineel, poort, 10 | -18% | -92% | +10% | +78% | -52% | +1% | -44% | -42% | -20% | 154 | 1085 | -0,09 | -1,20 |
| Origineel, poort, 5 | -26% | -96% | +22% | +79% | -57% | -18% | -64% | -43% | -25% | 85 | 601 | -0,15 | -1,21 |
| Origineel, zonder poort, 10 | -60% | -100% | +57% | -35% | -79% | -18% | -67% | -86% | -79% | 290 | 2040 | -0,25 | -1,19 |
| Nu, 10 | +18% | -92% | +322% | +421% | -51% | +54% | -59% | -27% | -34% | 98 | 688 | +0,19 | -0,29 |
| Nu, 5 | -8% | -94% | +48% | +185% | -56% | +66% | -52% | -41% | -34% | 48 | 335 | +0,10 | -0,33 |
| **Mandje, 5** | **+79%** | **-70%** | +206% | +1880% | -43% | +17% | +36% | -2% | +10% | 29 | 206 | +6,19 | -0,46 |

Holdout:

| regel | CAGR | max terugval | 20 | 21 | 22 | 23 | 24 | 25 | 26 | trades/jaar | n | netto R | mediane R |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Origineel, poort, 10 | -27% | -96% | -10% | +134% | -39% | -10% | -59% | -58% | -42% | 161 | 1132 | -0,07 | -1,17 |
| Origineel, poort, 5 | -28% | -97% | +7% | +167% | -33% | -22% | -60% | -64% | -53% | 80 | 563 | -0,10 | -1,17 |
| Origineel, zonder poort, 10 | -61% | -100% | +13% | +67% | -67% | +8% | -87% | -92% | -78% | 315 | 2215 | -0,17 | -1,16 |
| Nu, 10 | -12% | -97% | +110% | +297% | -59% | +34% | -68% | -58% | -35% | 94 | 660 | +0,06 | -0,35 |
| Nu, 5 | -24% | -98% | +73% | +135% | -40% | -2% | -54% | -76% | -42% | 48 | 338 | +0,01 | -0,44 |
| **Mandje, 5** | **+40%** | **-75%** | +46% | +1296% | -50% | +10% | +3% | -13% | +8% | 37 | 258 | +1,47 | -0,52 |

Origineel zonder poort met 5 plekken staat in de uitvoer van het script; hij is overal nog slechter
dan met 10. "Dagen in markt" is het deel van de dagen met minstens één positie, over de drie sets:
48 tot 59% voor Origineel met poort, 65 tot 69% voor Nu, 65 tot 67% voor het mandje, 85 tot 97%
zonder poort.

Netto R is niet vergelijkbaar tussen de regels: Origineel rekent R op een krappe stop onder de swing
low (de kosten van 3% zijn daar vaak al meer dan 1R, vandaar de mediaan van -1,2 R), Nu op 3x ATR, het
mandje op een beginstop van 3x ATR die daarna tot een jaar meeloopt. Vergelijkbaar is de opbrengst per
trade in procenten van de inleg, na kosten aan beide kanten (gemiddeld / mediaan):

| regel | 57 coins | 148 coins | holdout |
|---|---|---|---|
| Origineel, poort, 10 | -0,4% / -8,9% | -0,4% / -9,2% | -0,9% / -10,9% |
| Nu, 10 | +2,5% / -5,6% | +4,4% / -6,8% | +1,4% / -8,9% |
| Nu, 5 | +3,7% / -5,0% | +2,3% / -7,3% | +0,0% / -13,0% |
| Mandje | +71,2% / -4,5% | +65,7% / -5,3% | +27,0% / -6,3% |

De mediane trade verliest bij elke regel. Het gemiddelde van het mandje komt uit een handvol trades
die vele malen hun inleg opbrachten. Op de 57 en de 148 stapten die niet in op een signaal in
2021 zelf: zonder de trades met een signaaldag in 2021 stijgt de netto R zelfs (R5). Op de holdout is het
andersom: daar daalt hij zonder 2021 van +1,47 naar +1,13.

Met 1% per kant (CAGR / terugval):

| regel | 57 coins | 148 coins | holdout |
|---|---|---|---|
| BTC houden | +32% / -77% | idem | idem |
| BTC boven EMA200 | +20% / -64% | idem | idem |
| Origineel, poort, 10 | -2% / -74% | -5% / -83% | -14% / -90% |
| Nu, 10 | +11% / -89% | +30% / -89% | -3% / -96% |
| Nu, 5 | +19% / -87% | +2% / -91% | -16% / -97% |
| Mandje, 5 | +102% / -60% | +89% / -64% | +50% / -68% |

De volgorde is met 1% dezelfde als met 1,5%.

### R2: bull- en bear-dagen, 1,5% per kant

Per groep: samengesteld rendement over die dagen, omgerekend per jaar, en de diepste terugval binnen
één aaneengesloten bear-periode (die lag voor bijna alles tussen 7 apr 2022 en 16 jan 2023).

| regel | set | bull per jaar | bear per jaar | diepste terugval in een bear-periode |
|---|---|---|---|---|
| BTC houden | | +63% | -5% | -64% |
| BTC boven EMA200 | | +42% | -20% (alleen kosten bij het uitstappen) | -2% |
| Origineel, poort, 10 | 57 | -7% | -25% | -43% |
| Nu, 10 | 57 | +22% | -25% | -60% |
| **Mandje** | 57 | **+198%** | **-3%** | **-35%** |
| Origineel, poort, 10 | 148 | -16% | -22% | -46% |
| Nu, 10 | 148 | +55% | -22% | -57% |
| **Mandje** | 148 | **+157%** | **+2%** | **-34%** |
| Origineel, poort, 10 | holdout | -33% | -16% | -43% |
| Nu, 10 | holdout | -1% | -26% | -64% |
| **Mandje** | holdout | **+81%** | **-5%** | **-41%** |

Wat op de open van de eerste bear-dag na een omslag verkocht wordt (kosten en de sprong sinds het
slot), telt als bear. Dat gebeurde 40 keer. De -20% per jaar van "BTC boven EMA200" op bear-dagen is
daardoor volledig uitstapkosten (40 keer 1,5%); de andere regels handelen niet op de fase, voor hen is
het effect klein.

Samengesteld over alle bull-dagen: BTC houden +706%, mandje +10384% (57), +5514% (148), +1160%
(holdout). Over alle bear-dagen: BTC -13%, mandje -8%, +6% en -14%, Nu -55%, -49% en -56%,
Origineel -54%, -49% en -38%. Bear-dagen bevatten ook de opvering na een bodem (begin 2023, 2020);
daarom zakt BTC houden over die dagen samen maar 13%.

### R3: vier blokken, 1,5% per kant

Rendement per jaar binnen het blok, met tussen haakjes de terugval binnen het blok.

| regel | set | 2020-21 | 2022 | 2023-24 | 2025 t/m nov 2026 |
|---|---|---|---|---|---|
| BTC houden | | +153% (-54%) | -64% (-67%) | **+138%** (-26%) | -21% (-53%) |
| Origineel, poort, 10 | 57 | +24% (-46%) | -49% (-50%) | -12% (-48%) | -27% (-58%) |
| Nu, 10 | 57 | +183% (-49%) | -61% (-63%) | -18% (-69%) | -30% (-68%) |
| Mandje | 57 | +713% (-52%) | -44% (-44%) | +58% (-42%) | **+2%** (-32%) |
| Origineel, poort, 10 | 148 | +40% (-46%) | -52% (-52%) | -25% (-69%) | -33% (-66%) |
| Nu, 10 | 148 | +368% (-51%) | -51% (-59%) | -20% (-74%) | -32% (-71%) |
| Mandje | 148 | +676% (-52%) | -43% (-43%) | +26% (-48%) | **+4%** (-27%) |
| Origineel, poort, 10 | holdout | +45% (-47%) | **-39%** (-44%) | -39% (-81%) | -52% (-76%) |
| Nu, 10 | holdout | +188% (-61%) | -59% (-67%) | -34% (-83%) | -49% (-78%) |
| Mandje | holdout | +351% (-40%) | -50% (-52%) | +6% (-49%) | **-3%** (-27%) |

Totaal per blok voor het mandje op de 148: +5955%, -43%, +60%, +8%; voor BTC houden +542%, -64%,
+466%, -36%.

### R4: rollende vensters van 12 maanden, 1,5% per kant

72 vensters, startmaand dec 2019 t/m nov 2025, uit de doorlopende vermogenscurve (geen verse start per
venster). De vensters overlappen elf maanden met hun buren: de aandelen zijn een beschrijving, geen
kans. Per set de drie app-varianten (Origineel met poort en Nu met 10 plekken, mandje met 5).

| regel | set | wint van de andere twee | wint van BTC houden | mediaan 12 mnd | slechtste | beste |
|---|---|---|---|---|---|---|
| Origineel | 57 | 0% | 21% | -22% | -49% | +118% |
| Nu | 57 | 11% | 25% | -23% | -70% | +391% |
| Mandje | 57 | **89%** | 67% | +26% | -44% | +4284% |
| Origineel | 148 | 4% | 24% | -30% | -60% | +102% |
| Nu | 148 | 22% | 39% | -24% | -75% | +1154% |
| Mandje | 148 | **74%** | 56% | +7% | -43% | +4116% |
| Origineel | holdout | 13% | 22% | -32% | -73% | +134% |
| Nu | holdout | 22% | 25% | -32% | -84% | +744% |
| Mandje | holdout | **65%** | 47% | -6% | -54% | +1833% |

BTC houden: mediaan 12 maanden +55%, slechtste -70%, beste +816%.

### R5: zonder 2021, 1,5% per kant

De dagrendementen van 2021 eruit, de rest aan elkaar; trades tellen op hun signaaldag.

| regel | 57 coins | 148 coins | holdout |
|---|---|---|---|
| BTC houden | +28% / -67% | idem | idem |
| BTC boven EMA200 | +18% / -48% | idem | idem |
| Origineel, poort, 10 | -24% / -87% | -28% / -92% | -39% / -97% |
| Nu, 10 | -18% / -94% | -7% / -92% | -31% / -97% |
| Nu, 5 | -19% / -90% | -23% / -94% | -37% / -98% |
| Mandje | +28% / -45% | +20% / -48% | -4% / -66% |

Netto R per trade zonder 2021: Nu +0,06, +0,12 en -0,04; het mandje +7,22, +6,72 en +1,13 (mediaan
-0,46, -0,52 en -0,53).

### R6: trades die op een knip of delisting eindigen, 1,5% per kant

`stukken()` knipt een reeks bij een gat van meer dan 3 dagen of een open buiten 0,2 tot 5x het slot
ervoor, en `handel()` verkoopt een open positie dan op het laatste slot van het stuk. Bij een
handelsstop, crash-open of delisting is dat te gunstig. Geteld: genomen trades die zo eindigden
terwijl de andere coins doorliepen, en de hoofdcijfers nog een keer met die trades op -90% van de
instap.

| regel | set | op knip (gat / sprong / einde reeks) | CAGR, gewoon / bij -90% | terugval, gewoon / bij -90% |
|---|---|---|---|---|
| alle regels | 57 en 148 | 0 | ongewijzigd | ongewijzigd |
| Origineel, poort, 10 | holdout | 1 (0 / 0 / 1) | -27% / -27% | -96% / -96% |
| Origineel, poort, 5 | holdout | 1 (0 / 0 / 1) | -28% / -29% | -97% / -97% |
| Origineel, zonder poort, 10 | holdout | 3 (1 / 0 / 2) | -61% / -62% | -100% / -100% |
| Origineel, zonder poort, 5 | holdout | 2 (0 / 0 / 2) | -65% / -67% | -100% / -100% |
| Nu, 10 | holdout | 2 (0 / 0 / 2) | -12% / -15% | -97% / -98% |
| Nu, 5 | holdout | 1 (0 / 0 / 1) | -24% / -26% | -98% / -98% |
| Mandje | holdout | 1 (0 / 0 / 1) | +40% / +37% | -75% / -79% |

De volgorde (mandje, dan Nu, dan Origineel) verandert op geen van de drie sets.

### Hoe het te lezen

- **Op CAGR is de volgorde mandje, Nu, Origineel**: op elke set, met 1,5% en 1%, met 5 plekken
  voor Origineel en Nu, zonder 2021 en met knip-trades op -90%. Eén uitzondering: met 1% en 5
  plekken op de holdout staat Origineel net voor Nu (-15% tegen -16%). Op andere maten niet altijd:
  in 2022 op de holdout verloor Origineel minder dan het mandje (-39% tegen -50%).
- **Origineel en Nu verliezen op de lange duur, maar Origineel is niet overal slechter dan Nu.**
  Origineel met poort en 10 plekken verliest 14 tot 27% per jaar (5 plekken 21 tot 28%), zonder
  poort 52 tot 61% (5 plekken 58 tot 70%). Nu met 10 plekken haalt +1% op de 57, +18% op de 148 en
  -12% op de holdout. Op terugval en op de slechtste 12 maanden is Origineel vaak minder slecht dan
  Nu (terugval op de 57: -86% tegen -93%; slechtste 12 maanden op 57/148/holdout: -49/-60/-73%
  tegen -70/-75/-84%), en
  ook in drie van de vier blokken op de 57 en op bear-dagen op de holdout.
- **Het mandje loopt voor in beide fasen, het meest op bull-dagen.** Op bull-dagen +81% tot +198%
  per jaar tegen -1% tot +55% voor Nu; op bear-dagen is het als enige ongeveer vlak (-5% tot +2%
  per jaar), waar Nu en Origineel 16 tot 26% per jaar verliezen. Van 2025 tot nu blijft het mandje
  rond nul (-6% tot +8% totaal) terwijl BTC -36% en Nu en Origineel -45 tot -76% deden.
- **BTC houden wint 2023-24 ruim**: +138% per jaar tegen +6 tot +58% voor het mandje. Zonder 2021 is
  het mandje op de 57 gelijk aan BTC houden (+28%), op de 148 lager (+20%), op de holdout negatief
  (-4%), steeds met een kleinere terugval (-45 tot -66% tegen -67%).
- **2021 draagt de CAGR van alle drie.** Op de holdout gaat het mandje van +40% naar -4% per jaar
  als 2021 eruit gaat.

### Kanttekeningen

- Beschrijving van al bekeken historie, geen toets. De holdout was in meting O één keer de toets; hem
  hier opnieuw bekijken levert geen nieuw bewijs.
- Origineel is generatie 1 zo goed als het na te rekenen valt, niet exact. De app scoorde de lopende
  (onafgesloten) dag, had geen houdtijd (de 30 dagen komen uit meting N) en sorteerde op BEVESTIGD,
  R/R-eis, score en R/R; hier telt de afgesloten dag met instap op de open erna en de volgorde score
  en dan symbool. Scorefunctie, indicatoren, drempel, niveaus en de WATCH-poort zijn wel gelijk
  (nagelopen in de review; N4 reproduceert exact). Origineel en Nu op de 148 en de holdout zijn een
  "wat als": in de app draaiden ze op de 57.
- R6 zet ook een trade die eindigt op een sprong in de open op -90%, terwijl bij een echte
  redenominatie het laatste slot klopt. Er was zo'n trade niet: alle knip-trades eindigden op een
  delisting of een gat.
- Alle reeksen die tot het einde lopen, eindigen op 29 nov 2026; geen reeks houdt op in de week
  ervoor. Een trade in een coin die eerder ophoudt telt daarom terecht als afgerond (delisting).
- De bull/bear-indeling op BTC en de EMA200 is één vooraf gekozen definitie. Ze is niet de poort, en
  bear-dagen bevatten ook het herstel na een bodem.
- Netto R is per regel anders gedefinieerd (zie R1); vergelijk regels op vermogen, niet op R.
- Overlevingsbias in de 57 en de 148 (coins die nu op eToro staan). De holdout heeft gedelistte coins,
  maar ook coins die eToro niet heeft (Tron-tokens, XMR).
- De live spread van eToro, de 1,5% en het dagelijks verzetten van de stop zijn aannames, niet gemeten.
