# Plan: de verbeterloop van het Markt-algoritme

Branch: `claude/meting-algoritme-loop-ebd3dc`, afgetakt van `origin/main` op 30 nov 2026. Het huidige
koopadvies is "het mandje" (regel C, `docs/mandje-lat.md`). Deze ronde zoekt of er een regel is die
het mandje verslaat en daarbij ook naast BTC houden overeind blijft. Aan de app verandert niets tot
Thom en Kevin over de uitkomst beslist hebben, en de live lat in `docs/mandje-lat.md` blijft zoals hij
is.

Dit bestand stond in de repo voordat het loopscript voor het eerst draaide. Paragraaf 10a (de
kluisdetails) en de besluiten onder paragraaf 14 zijn op 30 nov 2026 ingevuld met de besluiten van
Thom van die dag. Na een laatste volledige review wordt dit bestand vóór stap 0 bevroren (paragraaf
3, punt 1) en niet meer gewijzigd. Verder staat alles hieronder vast.

Zelfde vorm als `docs/algoritme-plan.md`. Waar een eis staat, is hij zo geschreven dat het script
hem met ja of nee beantwoordt.

---

## 1. Aanleiding en doel

Een audit op 30 nov 2026 vond vier dingen:

1. Het mandje wint overtuigend van het oude algoritme (Nu), maar niet aantoonbaar van BTC houden:
   bijna alle voorsprong komt uit 2020 en 2021. Van 2023 t/m 2026 deed BTC houden het elk jaar beter
   of gelijk (meting Q).
2. Er zijn ongeveer 40 varianten bekeken zonder correctie voor het aantal pogingen.
3. De bootstrap per kalendermaand (meting O) is te optimistisch: opeenvolgende maanden hangen samen,
   en 80 maanden zijn weinig onafhankelijke stukken.
4. Een positie in een coin die stilvalt of gedelist wordt, wordt te gunstig verkocht op het laatste
   slot.

Doel: een regel vinden die het mandje verslaat, in bull en bear apart, en die naast BTC houden
overeind blijft. Wie dat niet haalt, wordt verworpen. Dat het mandje blijft staan als er niets
beters komt, is ook een uitkomst.

## 2. Kampioen en ijklijnen

**Kampioen**: regel C zoals onderdeel `lat` van `app/scripts/meting-algoritme.ts`:

| onderdeel | waarde |
|---|---|
| coins | de 148 van `STANDAARD_UNIVERSUM` (142 met historie) |
| plekken | 5, elk 1/5 van het vermogen bij instap |
| rangorde | rustigste eerst (laagste ATR/koers op het slot van de signaaldag) |
| instap | I1: elke coin met open poort, op de open na het signaal |
| uitstap | U4: beginstop 3x ATR, geen doel, stop loopt mee met het laagste punt van de laatste 20 dagen (alleen omhoog), hoogstens 365 dagen |
| poort | BTC boven EMA50 en de breedte (aandeel van de 57 `KLIMAAT_UNIVERSUM`-coins boven hun EMA50) stijgt ten opzichte van 20 dagen eerder |
| kosten | 1,5% per kant |

**Ijklijnen**, alleen ernaast, nooit afgesteld:

| ijklijn | wat |
|---|---|
| BTC houden | dag één kopen, nooit verkopen |
| BTC boven EMA200 | BTC houden als het BTC-slot van de dag ervoor boven de EMA200 van BTC lag, anders cash |
| Nu | score 55 of hoger, huidige poort, stop 3x ATR, doel 3R, hoogstens 30 dagen, 10 plekken (`NU` in het harnas) |

Alle vier lopen met 1,5% per kant, op dezelfde dagen en met dezelfde dagelijkse boekhouding als de
uitdagers.

## 3. Stap 0: het harnas eerst repareren, dan bevriezen

Dit gebeurt in een latere sessie, vóór de eerste hypothese. De audit vond dat het harnas
(`app/scripts/meting-algoritme.ts`) een open positie te gunstig sluit als een coin stilvalt. De
reparatie, vooraf vastgelegd:

| situatie | uitstap van een open positie |
|---|---|
| Gat van meer dan 3 dagen tussen twee candles | op de open van de eerste candle na het gat, mits die open binnen 0,2 tot 5 keer het laatste slot ligt; anders op het laatste slot (hergebruikte ticker) |
| Sprong in de open buiten 0,2 tot 5 keer het vorige slot, zonder gat | op het laatste slot, zoals nu (redenominatie) |
| Einde van de reeks terwijl andere coins doorlopen (delisting) | hoofduitkomst: het laatste slot, zoals nu. Verplichte gevoeligheid: op 10% van de instapprijs (-90% van de instapwaarde), kosten daarbovenop zoals altijd |

"Einde van de reeks terwijl andere coins doorlopen" betekent: de laatste candle van de coin ligt
vóór de gemeenschappelijke einddatum (paragraaf 4).

Het knippen in stukken voor signalen en indicatoren (`stukken()`, minstens 400 candles) blijft zoals
het is. Alleen de prijs waartegen een open positie uitgaat verandert, en die komt uit het ruwe
bestand van de coin, niet uit het stuk (de eerste candle na een gat zit in een volgend stuk, dat
kan zijn weggevallen). Voorrang als meer dan één situatie past: eerst gat, dan sprong, dan
delisting. Delisting geldt alleen voor het laatste stuk van een bestand, en alleen als de laatste
candle van dat bestand meer dan 3 dagen vóór de einddatum ligt. Een bestand dat 1 tot 3 dagen
vóór de einddatum ophoudt (verouderd) telt als doorlopend: een open positie blijft open en wordt
gewaardeerd op het laatste slot, als bij een gat van minder dan 3 dagen.
Voor eis d(2) (bijdrage, rangschikking, uitsluiten), de BTC-kern en het woord "BTC" in eis d is een
coin het symbool vóór het `#`-teken: `SYM`, `SYM#1`, `SYM#2` enzovoort zijn samen één coin. In de
simulator en in de regels van de hypotheses blijft elk stuk een eigen coin, zoals in het harnas.

Daarna, in deze volgorde:

1. Het harnas wordt bevroren, nadat 10a en paragraaf 14 zijn ingevuld en gecommit. In het logboek
   komen de git-hash van de tree `app/src/engine/`, van
   `app/package-lock.json`, van `meting-algoritme.ts` en `meting-kansen.ts`, van dit bestand (in die
   versie), van het
   beoordeelscript (paragraaf 5) en van het gedeelde loopscript (paragraaf 8), samen met een
   manifest (SHA-256 per bestand) van `data/historie/` en `data/holdout/` en de vaste einddatum.
   De baanbestanden (paragraaf 8) zijn niet bevroren; hun hash staat in de commit vóór elke run.
2. De kampioen wordt opnieuw doorgerekend op het gerepareerde harnas. Bewaard en gehasht wordt de
   dagelijkse reeks van zijn vermogen op de hoofdset, de reeksen die eis h (holdout) en eis i
   (delisting op -90%) nodig hebben, en de reeksen van de drie ijklijnen. Elke uitdager wordt met precies die reeksen vergeleken. De
   enige uitzondering is eis d(2): daar draait de kampioen per run opnieuw zonder de 3 coins, met de
   bevroren code.
3. De lat volgt uit die herberekening en verandert daarna niet.

Elke run controleert de hashes vóór zijn eerste regel uitvoer en print ze. Een run waarvan een hash
afwijkt van de bevroren hash is ongeldig. Daarnaast moet de simulator van een baan, met de
hypothese uitgeschakeld, de bewaarde kampioenreeks bit voor bit reproduceren; die controle draait
vóór er een uitslag te zien is, en klopt ze niet dan is de run ongeldig.

## 4. Data, kosten en periode

| onderdeel | keuze |
|---|---|
| Afstelset | alle al bekeken Binance-data: de 57, de 148 en de holdout (359 coinreeksen). De 57 zitten in de 148 en leveren de breedte van de poort |
| Hoofdset | de 148 coins (wat op eToro te koop is). De holdout wordt alleen gebruikt voor eis h |
| Periode | 15 nov 2019 (vanaf dan is de poort te bepalen) t/m een vaste einddatum |
| Einddatum | de laatste dag waarop BTC in `data/historie/` een candle heeft op het moment van bevriezen (stap 0). Wordt in het logboek vastgelegd en daarna niet meer verschoven |
| Kosten | altijd 1,5% per kant, instap op de open na het signaal |
| Walk-forward | wordt er een instelling gekozen, dan op data t/m jaar Y-1 en gemeten op jaar Y, voor 2020 t/m het laatste jaar. Een hypothese met vooraf vaste instellingen wordt op alle jaren gemeten |
| Kluis | blijft dicht tot de loop gestopt is (paragraaf 10) |

Voor walk-forward geldt, vooraf vastgelegd: gekozen wordt uit een in de hypothese genoemde verzameling
instellingen, met de hoogste totale log-groei over de data t/m Y-1 (bij gelijkspel de eenvoudigste).
De gekozen instelling draait een doorlopende simulatie vanaf de start van de periode; van die
simulatie telt alleen de dagelijkse groei in jaar Y. De uitdager is de aaneengeplakte reeks, en de
kampioen en ijklijnen worden dan over dezelfde dagen (1 jan 2020 t/m einddatum) vergeleken. H1 tot
en met H8 hebben vaste instellingen en worden dus op alle jaren gemeten.

## 5. Wanneer een uitdager de kampioen verslaat

**Begrippen.**

- Dagelijkse log-groei van een strategie: `g(t) = ln(V(t) / V(t-1))`, met `V` het vermogen op het slot.
  De eerste dag van de periode heeft geen `g`; er zijn `n` dagen met een `g`.
- Verschil `d(t) = g_uitdager(t) - g_kampioen(t)`, op elke dag van de periode.
- **Hoofdgetal** = het gemiddelde van `d(t)` over alle dagen.
- Dag `t` is een bull-dag als `btcBoven200(datum[t-1])` waar is, dus als het BTC-slot van de dag ervoor
  boven de EMA200 van BTC lag (zoals `aan(datums[k-1])` in `eenMunt`). Anders is het een bear-dag.
- Een **trade** is een geopende positie, ook als hij aan het einde nog loopt. Bij H3 telt de hele
  positie als één trade, niet elk derde deel. Bij H1 tellen de BTC-kernposities mee. Voor de
  bijdrage per coin (eis d) telt elke positie, ook een lopende, en de bijdrage wordt in geld
  gemeten (zie eis d); bij H3 telt elk derde deel als eigen positie met een derde van het `bedrag`
  (de som per coin is hetzelfde).
- **Vaste BTC-kern**: een BTC-positie die geopend is door de kernregel van H1 (of van H1v, de
  variant van H1), niet door de selectie van het mandje. De simulator houdt kernposities en
  mandjeposities als aparte posities bij, elk met zijn herkomst. Een andere hypothese kan geen kern
  instellen: voor haar geldt eis d zonder kern. Een BTC-positie die het mandje zelf kiest is geen kern.
- Een **kalenderjaar** voor eis d(1) is elk jaar met dagen in de periode, dus ook het deeljaar 2019
  (15 nov t/m 31 dec) en het deeljaar van de einddatum.

**De eisen.** Alle negen moeten kloppen. Het beoordeelscript beantwoordt elke met ja of nee.

| eis | ja als |
|---|---|
| a. Hoofdgetal | hoofdgetal > 0 en `p` kleiner dan de grens uit de tabel hieronder. `p` is het deel van 20000 trekkingen met een gemiddeld verschil van nul of lager. Trekking: aaneengesloten blokken van 91 dagen, één startdag per blok, `floor(rnd() * n)` (de dagen liggen op een kring: na de laatste dag volgt de eerste), `ceil(n/91)` blokken aan elkaar en afgekapt op `n` dagen. Vaste seed 20261130, generator zoals `maandVerschil` in het harnas (`s = s*1664525 + 1013904223 mod 2^32`), voor elke test opnieuw begonnen. Twee drempels: **a-K** (`p` < 0,10/`K`) en **a-0,05** (`p` < 0,05). Met `aantal` = het aantal trekkingen met een gemiddelde van nul of lager rekent het script met gehele getallen: a-K is `aantal x K < 2000`, a-0,05 is `aantal < 1000` |
| b. Bull en bear | som van `g` over de bear-dagen van de uitdager >= die van de kampioen, én som van `g` over de bull-dagen van de uitdager >= 0,9 keer die van de kampioen. Is de bull-som van de kampioen nul of negatief, dan geldt: uitdager >= kampioen |
| c. Het blok 2023 | som van `g` van 1 jan 2023 t/m de einddatum is hoger dan die van de kampioen |
| d. Zonder uitschieters | (1) hoofdgetal > 0 over alle dagen buiten het kalenderjaar waarin de som van `d` het grootst is; (2) hoofdgetal > 0 als de uitdager en de kampioen allebei opnieuw lopen zonder de 3 coins met de grootste bijdrage aan het resultaat van de uitdager. **Bijdrage per coin in geld**: de som, over alle posities in die coin (`SYM`, `SYM#1`, ... samen), van `stuks x uitprijs x (1 - kosten) - bedrag`, met `bedrag` wat bij instap uit de kas ging (inclusief de instapkosten) en kosten 1,5%. `uitprijs` is de uitstapprijs van het gerepareerde harnas (paragraaf 3, hoofduitkomst, dus niet de gevoeligheid van eis i). Een positie die na de laatste dag van de periode nog in de open posities van de simulator staat (ongeacht `af`) telt tegen het slot van die coin op de laatste dag waarop hij op of vóór de einddatum een candle had (`Positie.laatste` in `portefeuille`), met verkoopkosten; elke andere positie telt tegen haar uitstapprijs. Het resultaat is in eenheden van het startvermogen (1 op de eerste dag). De coins worden gerangschikt op die som, de hoogste eerst (de 3 beste, ook als die negatief zijn); bij gelijke som gaat het symbool voor dat het eerst komt op tekencode (zoals `<` in JavaScript). Zijn er minder dan 3 coins met een positie onder de coins waaruit gekozen wordt (bij een vaste kern: zonder BTC), dan worden al die coins uitgesloten. Dit werkt ook bij ongelijke gewichten (H7). Bij walk-forward telt per jaar Y elke positie uit de simulatie van Y die in Y werd geopend, met haar bijdrage gedeeld door het vermogen van die simulatie op 31 dec Y-1 en vermenigvuldigd met het vermogen van de aaneengeplakte reeks op die dag; de herrun zonder de 3 coins kiest de instelling per jaar opnieuw. **Regel met een vaste BTC-kern (H1, H1v)**: de kern blijft staan. De 3 coins worden dan gekozen uit de coins anders dan BTC, op de bijdrage van hun posities; BTC-posities van het mandje zelf tellen dan niet mee voor die keuze, en BTC als geheel valt buiten deze eis. Zonder vaste kern worden de 3 coins gekozen uit alle coins, BTC meegerekend. De 3 coins worden uitgesloten uit alles wat verhandeld wordt (voor beide strategieën dezelfde 3). Uitsluiten betekent alleen: de coin wordt niet gekocht. De poort blijft ongewijzigd, met de BTC-voorwaarde en de breedte van de 57 zoals in de volledige run, ook als BTC een van de 3 coins is. De kern van H1 wordt daardoor niet door deze eis getoetst maar door de eisen b (bull en bear), c (2023 t/m nu), de kluis en de rest |
| e. Terugval | maximale terugval van de uitdager over zijn eigen dagen (de periode, of 1 jan 2020 t/m de einddatum bij walk-forward; de kampioen en BTC houden over dezelfde dagen) >= het maximum van (terugval kampioen minus 5 procentpunt) en (terugval BTC houden). Terugvallen zijn negatief: bij -70% voor de kampioen en -77% voor BTC houden mag de uitdager niet dieper dan -75% |
| f. Plateau | elke getalsinstelling van de hypothese is ook gedraaid op ongeveer 0,7 en 1,4 keer zijn waarde, een instelling per keer (de rest op het midden). Afronding: op het dichtstbijzijnde hele getal, halven omhoog (percentages op een heel procent). Elke buur heeft hoofdgetal > 0, en het laagste hoofdgetal van alle buren is minstens de helft van het hoofdgetal van het midden. Buren tellen niet mee in K. Getalsinstellingen zijn precies die onder "Instellingen en buren" per hypothese in paragraaf 7; andere getallen in een regel (zoals de EMA200 bij H1 of de ondergrens van 90 candles bij H5) liggen vast en schuiven niet mee. De enige uitzondering: een vast getal dat een verwante variant wijzigt (paragraaf 6) is voor die variant ook een getalsinstelling, met buren op 0,7 en 1,4 keer zijn nieuwe waarde en dezelfde afronding |
| g. Genoeg trades | minstens 100 genomen trades over de periode |
| h. Holdout | hoofdgetal op de holdout (zelfde periode, zelfde poort uit BTC en de breedte van de 57; de uitdager draait opnieuw op de holdout, de kampioen komt uit de bevroren reeks van stap 0) > 0. Alleen het teken, geen `p`. Een vaste BTC-kern koopt hier BTC uit de hoofdset (paragraaf 13) |
| i. Delisting | met de gevoeligheid "delisting op -90%" uit stap 0 is het hoofdgetal nog steeds > 0 (uitdager met die regel, de kampioen uit de bevroren reeks met die regel). Alleen het teken |

**De grens voor `p` in eis a.** `K` begint op 40: de varianten die al bekeken zijn. `K` gaat met 1
omhoog voor elke hypothese en elke verwante variant die gemeten wordt, ook als hij afvalt. `K` wordt
toegekend bij de commit vóór de run (paragraaf 6) en telt de hypothese zelf mee. De eerste hypothese (H1) wordt dus gemeten met `K` = 41.

| `K` | bewezen als `p` kleiner is dan | dat is op 20000 trekkingen |
|---|---|---|
| 41 | 0,10 / 41 = 0,00244 | hoogstens 48 trekkingen met verschil nul of lager |
| 45 | 0,10 / 45 = 0,00222 | hoogstens 44 |
| 60 | 0,10 / 60 = 0,00167 | hoogstens 33 |

Een `p` van 0 wordt gerapporteerd als "kleiner dan 1/20000". De eindoordelen worden berekend met de `K`
van het moment dat de loop stopt.

**Drie uitkomsten per hypothese.**

| uitkomst | wanneer |
|---|---|
| verworpen | een van de eisen b tot en met i klopt niet, of het hoofdgetal is niet groter dan 0, of a-0,05 klopt niet |
| kandidaat | b tot en met i kloppen, hoofdgetal > 0 en a-0,05 klopt, maar a-K niet |
| bewezen | b tot en met i kloppen, hoofdgetal > 0 en a-K klopt (dan klopt a-0,05 ook) |

`K` gaat alleen omhoog, dus een "bewezen" kan bij de eindberekening een "kandidaat" worden, nooit
andersom. Of een run een finalist is (paragraaf 9) hangt niet van `K` af: een finalist is een run met
uitkomst kandidaat of bewezen, en die uitkomst verandert door `K` alleen tussen die twee.

**Controle H6** (paragraaf 7) wordt met dezelfde eisen gemeten maar kan nooit kandidaat, bewezen of
finalist worden. Haar enige uitkomst is "gemeten", plus het antwoord op de controlevraag.

## 6. Het logboek en wat de loop niet mag

`docs/algoritme-loop-logboek.md`, alleen toevoegen: een commit mag geen bestaande regel wijzigen of
verwijderen (`git diff --numstat` toont nul verwijderde regels).

- **Vóór elke run een eigen commit** met: id, de hypothese in één zin, het mechanisme, de verwachte
  richting en grootte, de instellingen met hun buurwaarden, en het `K`-getal dat de integrator
  uitgeeft. De run draait pas na die commit. Het script weigert te draaien als de werkmap niet
  schoon is en print de hash van die commit.
- **Na de run een tweede commit** met per eis (a tot en met i) de uitkomst en het getal erachter, de
  uitkomst (verworpen, kandidaat of bewezen) en het besluit.
- Het script schrijft zijn uitslag pas aan het einde, in één keer, naar een uitslagbestand; alles
  wat het naar stdout of stderr schrijft wordt bewaard en meegecommit. Een run die geen
  uitslagbestand heeft geschreven is technisch mislukt: hij mag worden herhaald, met hetzelfde id en
  hetzelfde `K`-getal, en telt niet dubbel. Een herhaling draait op exact dezelfde commit. Is een
  codefix nodig, dan is dat een nieuwe commit vóór de run, die in het logboek als zodanig staat; hij
  raakt alleen het baanbestand en verandert de beschreven regel niet. Het script print vóór het
  uitslagbestand geen enkel uitslaggetal (hoofdgetal, `p`, eisen); een run die er toch een heeft
  geprint telt als run, ook zonder uitslagbestand. Een run met een uitslagbestand (ook een
  gedeeltelijke) telt en is definitief.
- `K` wordt uitgegeven bij de commit vóór de run en telt vanaf dat moment. Elke zo gecommitte
  hypothese of variant draait ook; hij laten liggen mag niet.
- Wat de loop **niet** mag aanpassen: de eisen, de kosten, de fases, de data, het harnas, de
  kampioen en dit bestand.
- Na een verworpen hypothese mag er hoogstens één verwante variant komen (id met een `v`, bijvoorbeeld
  `H3v`), vooraf vastgelegd zoals elke hypothese. Die telt mee in `K` en krijgt zelf geen variant.
  Een variant telt niet mee in het maximum van 20 hypotheses. Een variant is streng begrensd, met
  drie voorwaarden die de commit vóór de run elk met ja of nee beantwoordt:
  1. hij wijzigt precies één onderdeel van de regel van de verworpen hypothese; de rest is
     letterlijk gelijk. Een instelling is een getal onder "Instellingen en buren" in paragraaf 7;
     een regelonderdeel is een vast getal of een enkele voorwaarde in de regel-alinea. Een variant
     voegt geen nieuwe instelling toe. Wijzigt hij een vast getal, dan krijgt dat getal voor die
     variant buren op 0,7 en 1,4 keer zijn nieuwe waarde (afronding zoals eis f) en moet de variant
     daarop eis f halen, zoals bij elke instelling.
     Een rijtje dat onder "Instellingen en buren" samen verschuift (H2 gemiddelden, H3 dagen) is één
     instelling; een variant verschuift het rijtje dan samen. Een kalenderkeuze zonder buurwaarde
     (de maand bij H4) is een regelonderdeel;
  2. hij neemt geen waarde als nieuw midden die al gemeten is voor die instelling van de verworpen
     hypothese. "Al gemeten" is na de afronding van eis f gelijk aan een midden of buur van die
     instelling in een run uit het logboek; bij een rijtje: het afgeronde rijtje is element voor
     element gelijk aan een gemeten midden of buur. Een waarde tussen midden en buur is toegestaan.
     Voor een regelonderdeel is het antwoord "n.v.t.";
  3. hij noemt één eis (a tot en met i) waarop de hypothese faalde (waren het er meer: een van die
     eisen naar keuze, met naam), en in één zin welk gemeten getal van die eis het gewijzigde
     onderdeel moet veranderen. Of de variant die eis daarna haalt, telt niet mee voor deze voorwaarde.
  De integrator controleert alle drie de voorwaarden tegen het logboek (bij voorwaarde 3: de
  genoemde eis staat als "nee" in de commit na de run van de verworpen hypothese) en tekent ze af in
  de commit vóór de run. Hij geeft `K` alleen uit als alle drie zijn afgetekend met ja. Een variant
  zonder `K` is niet gecommit als run, telt nergens mee en draait niet. Een variant met `K` draait
  altijd.

## 7. De eerste hypotheses

Altijd met de kampioen als basis. Wat niet genoemd is, blijft zoals bij de kampioen. "Buren" zijn de
waarden voor eis f: de instelling op ongeveer 0,7 en 1,4 keer het midden, afgerond op een
bruikbaar getal. Waar een regel een signaal "van de dag ervoor" gebruikt, handelt het harnas op de
open daarna, zoals bij de kampioen.

### H1. BTC-kern plus mandje

*Mechanisme*: BTC is in bull-markten het sterkste wat het mandje mist (2023 t/m 2026). Een vaste
BTC-kern vult dat gat, en het mandje blijft de bear-bescherming.

*Regel*: een BTC-deel van 60% van het vermogen is belegd in BTC zolang het BTC-slot van gisteren boven
de EMA200 van BTC ligt (kopen op de open als dat begint en nog niet belegd, alles verkopen op de open
als het eindigt). Het mandje (regel C) draait op de resterende 40%: elke plek is 40%/5 = 8% van het
vermogen bij instap. De rest is cash: wat niet belegd is omdat de poort dicht is, het BTC-deel
uit staat of er minder dan 5 coins zijn. Geen herbalanceren: de bedragen worden bij instap bepaald.
Het mandje mag zelf ook BTC kopen, naast de kern. Elk bedrag blijft begrensd door de kas, zoals in
het harnas (ook de herinstap van de kern).

*Verwachting*: kleinere terugval en een beter 2023 t/m 2026, maar minder winst in 2020 en 2021. Het
hoofdgetal ligt dicht bij nul, ruwweg tussen -0,05% en +0,05% per dag in log-groei; de terugval wordt
rond de 5 tot 15 procentpunt dieper of minder diep dan die van de kampioen. Of de bull/bear-eis (b)
gehaald wordt, hangt van de bear-dagen af: in bear-dagen staat de kern in cash en is het mandje 40%
kleiner.

*Instelling en buren*: BTC-deel 60% (buren 42% en 84%; het mandje is dan 58% en 16%).

### H2. Poort op drie termijnen met marge

*Mechanisme*: de poort van BTC boven EMA50 wisselt vaak en kost bij elke valse start spreadkosten.
Meerdere termijnen en een marge maken hem trager en rustiger.

*Regel*: de BTC-voorwaarde van de poort wordt een toestand met een drempel. Het poortslot is "aan"
als BTC bij ten minste 2 van de 3 gemiddelden (EMA50, EMA100, EMA200) meer dan 3% erboven staat
(slot > gemiddelde x 1,03), en "uit" als het bij ten minste 2 van de 3 meer dan 3% eronder staat
(slot < gemiddelde x 0,97). Daartussen blijft de toestand zoals hij was, en zijn beide
voorwaarden tegelijk waar (kan alleen bij "ten minste 1 van de 3"), dan blijft hij ook zoals hij was.
De toestand begint "uit" op de eerste dag waarop het langste gemiddelde van de set bestaat
(candle-index 200 bij EMA200, zoals in `meting-kansen.ts`; 280 bij de buur met EMA280) en loopt vanaf
daar door. De breedte-eis (breedte van de 57
stijgt) blijft ongewijzigd en staat ernaast: de poort is open als de toestand "aan" is én de
breedte-eis klopt. De poort stuurt alleen de instap, zoals bij de kampioen.

*Verwachting*: minder poortwissels en iets minder valse starts; het hoofdgetal licht positief, ruwweg
+0,01% tot +0,05% per dag, met een iets lagere in-de-markt-tijd. Gevaar: een late poort mist het begin
van een stijging, wat vooral in 2020 en 2021 kost.

*Instellingen en buren*: marge 3% (buren 2% en 4%); gemiddelden 50/100/200 (buren: 35/70/140 en
70/140/280, alle drie samen); "ten minste 2 van de 3" (buren: ten minste 1 en ten minste 3).

### H3. Uitstap op drie termijnen

*Mechanisme*: een enkele meelopende stop op het laagste van 20 dagen is een gok op één termijn. Drie
termijnen spreiden dat.

*Regel*: bij instap wordt de positie in drie gelijke delen gesplitst. Elk deel heeft de beginstop 3x
ATR van de kampioen en een eigen meelopende stop (alleen omhoog): het laagste punt van de laatste 20,
50 en 100 dagen (inclusief de dag zelf, zoals `low20` in het harnas). De delen gaan los uit, de
kosten van 1,5% gelden per deel over zijn eigen bedrag. De plek is pas vrij als alle drie de delen uit
zijn. Hoogstens 365 dagen.

*Verwachting*: minder snel eruit geschud (20 dagen) en bij een keerpunt minder terug dan alleen 100
dagen. Het hoofdgetal licht positief of nul; de terugval ruwweg gelijk of 0 tot 5 procentpunt
dieper dan die van de kampioen, en een beter 2022.

*Instellingen en buren*: 20, 50 en 100 dagen, samen verschoven (buren: 14/35/70 en 28/70/140).

### H4. Selectie per maand met band

*Mechanisme*: de rustigste 5 wisselen elke dag een beetje; elke wissel kost 3% rondreis. Een
maandelijkse herziening met een band, zodat een coin pas weggaat als hij echt niet meer rustig is,
bespaart kosten.

*Regel*: het mandje wordt alleen herzien op de eerste dag van de kalendermaand, op de open, met de
rangorde van het slot van de dag ervoor (de laatste dag van de vorige maand). Dat is de enige dag
waarop nieuwe posities worden genomen of een coin op grond van de rangorde verkocht wordt. Is de
poort die dag dicht, dan verandert er niets. Anders: een coin in het mandje wordt pas vervangen als hij
buiten de rustigste 40% valt van alle coins met data op die dag (rang > 40% van het aantal coins met
een bar, naar boven afgerond); een coin zonder bar die dag blijft staan. Een vervangen coin wordt op die
open verkocht; open plekken worden gevuld met de rustigste coins die nog niet in het mandje zitten, tot
5 plekken. De meelopende stop blijft elke dag werken en kan een plek tussen twee herzieningen leeg
maken; die plek blijft leeg tot de volgende herzieningsdag.

*Verwachting*: minder trades en iets lagere kosten; het hoofdgetal licht positief of nul (ruwweg
-0,02% tot +0,03% per dag). Gevaar: lege plekken in een snel stijgende maand.

*Instellingen en buren*: band 40% (buren 28% en 56%). De herzieningsfrequentie (elke kalendermaand)
is een kalenderkeuze en heeft geen buurwaarde.

### H5. Omzetvloer

*Mechanisme*: de rustigste coins zijn vaak ook de dunste (Tron-tokens, meting O). Een vloer op omzet
houdt het mandje in verhandelbare coins.

*Regel*: op elke signaaldag wordt eerst gekozen uit de 40 coins met de hoogste mediane dagomzet over
de laatste 90 dagen (inclusief de signaaldag), en daarbinnen de 5 rustigste. Dagomzet = slot x volume
van die dag. Een coin met minder dan 90 candles historie telt niet mee. Zijn er minder dan 40 coins
met data, dan gaan ze allemaal mee.

*Verwachting*: het hoofdgetal licht negatief tot nul (ruwweg -0,05% tot 0% per dag): minder
rendement, een iets kleinere terugval en minder risico op moeilijk verhandelbare coins. De vraag is
vooral of het hoofdgetal niet sterk daalt.

*Instellingen en buren*: 40 coins (buren 28 en 56); 90 dagen (buren 63 en 126).

### H6. Controle "is rustig gewoon groot?"

*Mechanisme*: de rustigste coins zijn vooral BTC, BNB, TRX, ETH, XLM en XRP: de grootste. Als de 5
coins met de hoogste omzet het net zo goed doen, is "rustig" niet wat werkt maar "groot".

*Regel*: de 5 coins met de hoogste mediane dagomzet over de laatste 90 dagen (zelfde omzetdefinitie
als H5), met dezelfde poort, instap, stop en uitstap als de kampioen. Dit is een controlevraag, geen
kandidaat voor de app, maar telt mee in `K`. Het antwoord op de controlevraag staat vooraf vast:
"ja, rustig is gewoon groot" als het hoofdgetal van H6 groter dan of gelijk aan nul is, anders "nee".

*Verwachting*: het hoofdgetal negatief, ruwweg -0,02% tot -0,10% per dag. Het mandje wint dan van
"groot", en rustig voegt iets toe.

*Instellingen en buren*: 5 coins (buren 4 en 7); 90 dagen (buren 63 en 126).

### H7. Gewicht naar rust

*Mechanisme*: een rustige coin schommelt minder; evenveel geld in elke coin geeft de rustigste de
kleinste bijdrage aan risico. Gewicht naar rust laat het risico per coin gelijker zijn.

*Regel*: bij een nieuwe instap is het bedrag `vermogen x min(0,35; (1/natr) / S)`, met `natr` = ATR/koers
van de coin op het slot van de signaaldag en `S` de som van `1/natr` over de 5 rustigste coins van die
signaaldag (ook als sommige al gehouden worden). De selectie van de 5 en de uitstap zijn die van de
kampioen. Wat door de begrenzing op 35% overblijft, blijft cash. Het bedrag blijft begrensd door de
kas, zoals in het harnas.

*Verwachting*: het hoofdgetal licht positief of nul (ruwweg -0,02% tot +0,03% per dag) en een iets
kleinere terugval. Maar de rustigste coin (BTC) krijgt de meeste weging: de afhankelijkheid van BTC
neemt toe.

*Instellingen en buren*: bovengrens 35% (buren 25% en 49%).

### H8. Noodrem op de portefeuille

*Mechanisme*: U4 laat elke positie los lopen en de bear van 2022 kostte de kampioen -43%. Een rem
op de hele portefeuille kan de diepste terugval afkappen.

*Regel*: de top is het hoogste slotvermogen sinds de start van de periode. Zakt het slotvermogen
25% of meer onder de top (vermogen <= 0,75 x top), dan worden alle posities op de open van de volgende
dag verkocht en worden er geen nieuwe genomen. Dat duurt tot de poort opnieuw opengaat, dat wil
zeggen tot de eerste dag na de rem waarop de poort van gesloten naar open springt. Op die dag wordt
de top gelijkgesteld aan het slotvermogen en begint alles opnieuw.

*Verwachting*: de terugval wordt kleiner dan bij de kampioen (ruwweg 5 tot 15 procentpunt),
het hoofdgetal licht negatief of nul. Kans dat de rem door ruis verkeerd afgaat en een herstel mist
(meting Q: een rem op -40% was onbruikbaar).

*Instellingen en buren*: 25% (buren 18% en 35%).

### Verder

Hypotheses die "Meting R" onder "Voor de loop" aandraagt (`docs/metingen.md`) mogen achter H8
aansluiten, tot een maximum van 20 hypotheses in totaal. Op het moment van schrijven bestaat die
sectie niet in `docs/metingen.md`. Alleen een hypothese waarvan regel, mechanisme, verwachting,
instellingen en buren volledig in die sectie staan op het moment van bevriezen (stap 0) komt in
aanmerking, met de commit-hash van `metingen.md` op dat moment in het logboek. De commit vóór de run
kopieert die tekst letterlijk en geeft de hypothese de eerstvolgende vrije baan en id. Staat er niets
volledig uitgewerkt, dan zijn er geen hypotheses na H8.

## 8. Drie banen die tegelijk draaien

| baan | hypotheses | bestand met varianten |
|---|---|---|
| poort | H2, H8 | `app/scripts/loop/baan-poort.ts` |
| uitstap | H3 | `app/scripts/loop/baan-uitstap.ts` |
| selectie en verdeling | H1, H4, H5, H6, H7 | `app/scripts/loop/baan-selectie.ts` |

- Elke baan schrijft zijn eigen varianten in zijn eigen bestand en zijn eigen logboekdeel (een eigen
  kop in `docs/algoritme-loop-logboek.md`). Een baan raakt de bestanden van een andere baan niet aan.
- Eén integrator beheert `K` en het gezamenlijke logboek: hij geeft elk `K`-getal uit bij een
  commit vóór een run, in de volgorde van die commits, en houdt de stand van de loop bij (aantal
  hypotheses, rijtje zonder kandidaat, finalisten).
- Het beoordeelscript (`app/scripts/loop/beoordeel.ts`, eis a tot en met i en de uitkomst) en het
  gedeelde loopscript (`app/scripts/loop/loop.ts`: laden, simuleren, bootstrap, uitslagbestand)
  staan niet in een baan: ze worden in stap 0 geschreven en bevroren. Een baanbestand verandert
  alleen via de commit vóór een run, en de controle uit stap 0 (met de hypothese uitgeschakeld de
  kampioenreeks bit voor bit reproduceren) geldt voor elke run.
- Een hypothese uit een baan mag een deel van een andere baan bevatten (H1 en H5 raken de selectie,
  H2 en H8 de poort). Wat een baan nodig heeft van een andere baan wordt gelezen, nooit gewijzigd.

## 9. Stoppen

De loop stopt bij de eerste van:

1. 20 hypotheses gemeten (varianten tellen niet mee);
2. 6 gemeten runs op rij zonder uitkomst "kandidaat" of "bewezen" (een variant en H6 tellen als
   run; een kandidaat of bewezen zet de teller op 0);
3. 2 finalisten: de twee sterkste runs met uitkomst "kandidaat" of "bewezen". Sterkste = het hoogste
   hoofdgetal over 1 jan 2020 t/m de einddatum (voor alle runs dezelfde dagen). Stopt de loop met
   meer dan twee, dan gaan de twee sterkste door.

"Op rij" is de volgorde van de commits vóór de run. Runs waarvan de commit er al staat op het
moment dat een stopregel valt, draaien af en tellen mee; daarna komen er geen nieuwe commits. Stopt
de loop met minder dan twee finalisten, dan gaan er één of nul naar de kluis. H6 is nooit finalist.

## 10. Kluisprotocol

De kluis (`docs/kluis-data.md`) is data die nooit bekeken is. Hij gaat precies één keer open, ook
bij nul finalisten, en alleen met: hoogstens twee finalisten plus de kampioen, Nu, BTC houden en BTC
boven EMA200.

1. De loop is gestopt (paragraaf 9) en de eindoordelen zijn berekend met de laatste `K`.
2. Er komt eerst een commit met de scripts voor de kluisrun en hun hash. Die scripts moeten eerst
   de bevroren kampioenreeks op de hoofdset bit voor bit reproduceren; pas dan mag de kluis open.
   Daarna draait de run, één keer. Een technisch mislukte kluisrun (geen uitslagbestand geschreven) mag worden herhaald, op
   dezelfde data en met dezelfde scripts; zodra er een uitslagbestand is, is de kluis gebruikt.
3. Op de kluis is een finalist **bewezen beter** als hij op de tijdkluis-toets (10a) aan alle drie
   de voorwaarden hieronder voldoet, en op de coinkluis-toets (10a) een gemiddeld verschil `d(t)`
   met de kampioen groter dan 0 heeft (alleen het teken, geen `p`):
   - het verschil in log-groei met de kampioen een `p` kleiner dan 0,05 heeft (zelfde blokbootstrap
     als eis a: blokken van 91 dagen, 20000 trekkingen, seed 20261130);
   - de terugval niet dieper is dan die van BTC houden;
   - de bear-dagen (zelfde definitie als eis b) niet slechter zijn dan die van de kampioen, op som van `g`.
4. Waar in de kluis op een dag minder dan 20 coins data hebben, vervalt de breedte-eis van de poort
   en geldt alleen de BTC-voorwaarde. Dat geldt voor alle strategieën in de kluis, de kampioen en de
   ijklijnen ook. In de tijdkluis-toets is dat elke dag, in de coinkluis-toets geen enkele dag (10a).
5. Elk getal van de kluis wordt gepubliceerd zoals het uitvalt, ook als de kluis een finalist
   onderuit haalt.

### 10a. Details die van `docs/kluis-data.md` afhangen

Ingevuld op 30 nov 2026 met het besluit van Thom bij paragraaf 14 punt 1 ("Tijd beslist, coins
teken"), vóór de eerste hypothese en vóór de kampioen in stap 0 wordt doorgerekend. Het invullen
berekende niets op de kluisdata: elke telling hieronder komt uit `docs/kluis-data.md` (commit
`17c45ee` op branch `claude/meting-kluis-data-e75925`). De paragraaf vult punt 3 en 4 hierboven
aan, en vervangt ze nooit.

**De data.**

| onderdeel | waarde |
|---|---|
| Kluis | de vaste kopie `/home/thom/dev/Kader-kluis-data/`, run 2 van `scripts/haal-kluis.mjs` |
| Bestanden | 75 reeksbestanden plus `_manifest.json`; de SHA-256 van elk reeksbestand staat in dat manifest |
| SHA-256 van `_manifest.json` | `e45cf8d2af93ea606df5cd729caca6ae71f6ea936c6744fff30b5115799bdc01` |
| Beschrijving | `docs/kluis-data.md` |
| Tijdkluis (deel `tijd`) | 24 coins, 2011-08-18 t/m 2019-11-14; BTC alleen t/m 2017-08-16; op geen enkele dag 20 coins, hoogstens 13 op één dag |
| Coinkluis (deel `coin`) | 23 coins van OKX, KuCoin en Gate, 2019-01-01 t/m 2026-11-29; geen BTC en geen coin uit de 148, de 57 of de holdout; minstens 20 coins op elke dag vanaf 2024-12-08 |

De kluisrun controleert de SHA-256 van `_manifest.json` en van elk reeksbestand tegen het manifest
vóór zijn eerste regel uitvoer, en print ze. Wijkt er één af, dan is de run ongeldig.

**Twee toetsen, één opening.** De kluis bestaat uit de tijdkluis-toets (bindend, met `p`) en de
coinkluis-toets (alleen het teken). Beide draaien in dezelfde kluisrun: de kluis gaat nog steeds
precies één keer open. In beide toetsen draaien de finalisten, de kampioen en Nu opnieuw met de
bevroren code op de coins van die toets.

**Tijdkluis-toets (bindend).**

| onderdeel | keuze |
|---|---|
| Coins | de primaire reeks van elke coin uit het deel `tijd` zoals het manifest hem aanwijst (24 coins), elk geladen t/m 2017-08-16 (`tot`), geknipt met `stukken()` met de ondergrens van 400 candles zoals in het harnas. Welke coins overblijven volgt daar mechanisch uit en wordt niet met de hand gekozen |
| Periode | 2014-05-19 t/m 2017-08-16, 1186 dagen. 2014-05-19 is de eerste dag waarop 5 coins van de tijdkluis een candle hebben (BTC, LTC, DOGE, DASH en XMR); 2017-08-16 is de laatste dag waarop BTC in de kluis een candle heeft. De einddatum van deze toets is 2017-08-16 |
| Opwarmen | indicatoren mogen opwarmen op candles van vóór 2014-05-19; de vergelijking (`g`, `d`, terugval, bull- en bear-dagen) loopt alleen over de periode |
| Poort | op geen enkele dag hebben 20 coins data, dus volgens punt 4 geldt alleen de BTC-voorwaarde: BTC boven zijn EMA50, berekend op de BTC-reeks van de kluis |
| BTC | bull- en bear-dagen, BTC houden en BTC boven EMA200 op diezelfde BTC-reeks van de kluis; een vaste BTC-kern koopt BTC uit diezelfde reeks |
| Kosten | 1,5% per kant, de reparatie van paragraaf 3 aan |
| Afgeleide reeksen | high en low van de via BTC/USD afgeleide reeksen worden gebruikt zoals ze in de bestanden staan, en de primaire reeks is die uit het manifest, ook als hij afgeleid is (besluiten c en d uit `docs/kluis-data.md`, door de orchestrator overgenomen op aanbeveling) |
| Uitkomst | de drie voorwaarden van punt 3: `p` < 0,05 met dezelfde blokbootstrap als eis a, terugval niet dieper dan BTC houden, bear-dagen niet slechter dan de kampioen |

**Coinkluis-toets (alleen het teken).**

| onderdeel | keuze |
|---|---|
| Coins | de primaire reeks van elke coin uit het deel `coin` zoals het manifest hem aanwijst (23 coins), elk geladen t/m 2026-11-29 (`tot`), geknipt met `stukken()` met de ondergrens van 400 candles |
| Periode | 2024-12-08 (de eerste dag met minstens 20 coins) t/m 2026-11-29, 722 dagen. De einddatum van deze toets is 2026-11-29 |
| Opwarmen | zoals bij de tijdkluis-toets: indicatoren mogen opwarmen op candles van vóór 2024-12-08 |
| Poort | de coinkluis bevat geen BTC: de poort komt daarom, net als bij eis h, uit BTC van de hoofdset en de breedte van de 57. Elke dag van de periode heeft minstens 20 coins, dus punt 4 verandert hier niets |
| BTC | bull- en bear-dagen en de ijklijnen BTC houden en BTC boven EMA200 komen uit BTC van de hoofdset; een finalist met een vaste BTC-kern koopt BTC uit de hoofdset |
| Kosten | 1,5% per kant, de reparatie van paragraaf 3 aan |
| Uitkomst | het gemiddelde van `d(t)` met de kampioen over de periode is groter dan 0. Alleen het teken, geen `p`. De andere getallen worden gepubliceerd zoals ze uitvallen en beslissen niets |

**Bewezen beter op de kluis**: de drie voorwaarden van de tijdkluis-toets kloppen EN het gemiddelde
`d(t)` op de coinkluis-toets is groter dan 0.

**Wat deze kluis wel en niet kan bewijzen.** De tijdkluis toetst vooral de poort op BTC, de
uitstap en een BTC-kern, met weinig coins tegelijk (hoogstens 13) en zonder breedte. De keuze van
de coin wordt vooral door de coinkluis getoetst, en daar alleen op het teken, op coins die niet in
de 148 staan die Kader op eToro kan kopen.

## 11. Eindoordeel

| uitkomst op de kluis | oordeel |
|---|---|
| Een finalist is bewezen beter | voorstel voor de app, de beslissing is aan Thom en Kevin |
| Niemand is bewezen beter | het mandje blijft, met het label "beter dan Nu, niet aantoonbaar beter dan BTC houden". Een kandidaat uit de loop gaat naast het mandje in de papieren naloop |
| Het mandje verliest op de kluis van BTC houden in groei bij een vergelijkbare terugval | het eerlijke advies is BTC houden of BTC boven EMA200. Het mandje wordt alleen nog in de naloop gevolgd |

"Verliest van BTC houden in groei bij een vergelijkbare terugval" is: de jaarlijkse groei (CAGR) van
het mandje op de kluis is lager dan die van BTC houden, en de maximale terugval van het mandje is
niet meer dan 5 procentpunt minder diep dan die van BTC houden.

"Op de kluis" betekent in deze paragraaf, in de drie rijen en in de definitie van "verliest van BTC
houden", de tijdkluis-toets (10a). De coinkluis-toets telt alleen als voorwaarde binnen "bewezen
beter" (paragraaf 10 punt 3) en wordt verder gepubliceerd zoals hij uitvalt.

Gelden meer rijen tegelijk, dan is de volgorde rij 1, dan rij 3, dan rij 2. Gelden rij 2 en 3
allebei, dan geldt dus rij 3, en een kandidaat uit de loop gaat toch in de papieren naloop. Bij rij 1
wordt de uitkomst van rij 3 altijd erbij gepubliceerd. Zijn twee finalisten allebei bewezen beter,
dan worden beide gepubliceerd en is het voorstel de finalist met het hoogste gemiddelde `d` op de
tijdkluis-toets.

Elk getal wordt gepubliceerd zoals het uitvalt.

## 12. Wat er niet in zit

- Geen shorts en geen hefboom.
- Geen intraday: alles op het dagslot.
- Geen Kansen.
- Geen wijziging van de live lat in `docs/mandje-lat.md`.
- Geen wijziging in de app tot er een besluit is.

## 13. Gekozen lezingen

Waar de brief meer dan één lezing toeliet, is de eenvoudigste genomen:

- `K` telt de te meten hypothese zelf mee (H1 is `K` = 41).
- Een verwante variant is geen hypothese: hij telt in `K` en in de rij van 6, niet in de 20.
- "Bewezen" met een latere `K` kan teruggezet worden naar "kandidaat"; "finalist" hangt aan
  `p` < 0,05 en verandert niet.
- De kluis gaat ook open bij nul finalisten, omdat het derde eindoordeel de kluis nodig heeft.
- "Vergelijkbare terugval" is hier 5 procentpunt, gelijk aan eis e.
- "Rest cash" bij H1 is wat niet belegd is, niet een derde deel erbovenop.
- "Tot de poort opnieuw opengaat" (H8) is een overgang van gesloten naar open na de rem.
- Bij H4 is de herziening op de open van de eerste dag van de maand, op het slot van de dag ervoor.
- H6 en varianten tellen mee in de rij van 6 en in `K`; H6 telt ook mee in de 20.
- Een bull-dag gebruikt het BTC-slot van de dag ervoor, in alle eisen en bij H1.

Toegevoegd op 30 nov 2026, telkens de lezing die het dichtst bij de bestaande tekst blijft. De regels
zelf veranderen er niet door.

1. Einddatum en laden (paragraaf 3 en 4): elke set (de hoofdset, de 57, de holdout en de kluis) wordt
   geladen t/m de einddatum van die toets, ook voor de kampioen; candles na de einddatum bestaan niet
   voor de reparatie. De einddatum van de loop is 2026-11-29. (Bouw van het harnas, 30 nov 2026.)
2. Een gat (paragraaf 3) is een tijdsverschil van meer dan 3 dagen tussen twee opeenvolgende candles,
   zoals `stukken()` knipt; precies 3 dagen is geen gat. De grenzen 0,2 en 5 tellen als binnen.
   (Review van het harnas, 30 nov 2026.)
3. Doorlopend (paragraaf 3): een positie in een bestand dat 1 tot 3 dagen vóór de einddatum ophoudt,
   wordt net als elke positie die op de einddatum nog loopt op de einddatum gesloten tegen het
   laatste slot, met verkoopkosten. Voor eis d(2) is dat hetzelfde getal als de contracttekst.
   (Review van het harnas, 30 nov 2026.)
4. Eis d(1): bij gelijke jaarsommen telt het vroegste jaar. (Bouw van het harnas, 30 nov 2026.)
5. Eis h en de coinkluis-toets bij een regel met een vaste BTC-kern (H1, H1v): de holdout en de
   coinkluis bevatten geen BTC. De kern koopt daar BTC uit de hoofdset; de rest van de regel draait op
   de coins van de holdout of de coinkluis. Dit volgt het besluit "BTC-kern overslaan" bij eis d(2):
   de kern blijft staan. Deze keuze kan de uitkomst van eis h voor H1 bepalen; Thom kan hem omgooien
   vóór het bevriezen. (Bouw van het harnas, 30 nov 2026.)
6. H1, volgorde op de open: eerst de eigen uitstappen, dan verkopen door een regel, dan de kern, dan
   het mandje. Bij een krappe kas gaat de kern dus voor. (Bouw van het harnas, 30 nov 2026.)
7. H4, "alle coins met data op die dag": de coins met een bar op de signaaldag zoals het harnas die
   bepaalt (een coin heeft een bar als zijn volgende candle de dag erna is), dezelfde verzameling
   waaruit de kampioen kiest. (Bouw van het harnas, 30 nov 2026.)
8. H5 en H6, het omzetvenster: de mediaan loopt over de laatste N candles van de coin t/m de
   signaaldag (candles, geen kalenderdagen). De ondergrens van 90 candles ligt vast en schuift niet
   mee met de buren: bij de buur van 126 telt een coin met 90 tot 125 candles mee, met de mediaan over
   de candles die er zijn. (Bouw van het harnas, 30 nov 2026.)
9. H6, "5 coins (buren 4 en 7)": het aantal coins waaruit gekozen wordt (de 4, 5 of 7 met de hoogste
   omzet); het aantal plekken blijft 5, zoals bij de kampioen. H6 kan alleen "gemeten" worden, dus
   deze keuze verandert geen oordeel. (Bouw van het harnas, 30 nov 2026.)
10. H7, de som `S`: over de 5 rustigste coins van de standaardselectie van die signaaldag. Bij de
    herrun van eis d(2) tellen uitgesloten coins mee in `S` (uitsluiten betekent alleen dat de coin
    niet gekocht wordt). (Review van het harnas, 30 nov 2026.)
11. H8, "de top wordt gelijkgesteld aan het slotvermogen": het slotvermogen van de signaaldag waarop
    de poort van dicht naar open springt. (Review van het harnas, 30 nov 2026.)
12. Een verkoop door een regel (de vervanging bij H4, de noodrem van H8, de kern die uit gaat) gebeurt
    op de eerste open van die coin op of na de dag waarop de regel verkoopt; heeft de coin daarna in
    zijn stuk geen candle meer, dan geldt zijn eigen uitstap volgens paragraaf 3. (Bouw van het
    harnas, 30 nov 2026.)
13. Walk-forward (paragraaf 4) is in het harnas niet gebouwd: H1 tot en met H8 hebben vaste
    instellingen. Een hypothese met een keuzeset kan in deze loop niet draaien en krijgt geen `K`.
    (Bouw van het harnas, 30 nov 2026.)

## 14. Besluiten van Thom

Aparte reviews van dit contract vonden vier punten die een besluit zouden veranderen. Alle vier zijn
op 30 nov 2026 door Thom beslist en verwerkt: punt 2 en 3 eerst, punt 1 en 4 nadat
`docs/kluis-data.md` er was.

1. **De kluis. BESLOTEN door Thom op 30 nov 2026: "Tijd beslist, coins teken".** Bindend is de
   tijdkluis-toets van 2014-05-19 t/m 2017-08-16 (1186 dagen, alleen de BTC-voorwaarde van de
   poort): daar moet een finalist de drie voorwaarden van paragraaf 10 punt 3 halen, met `p` < 0,05.
   Op de coinkluis-toets (2024-12-08 t/m 2026-11-29, 722 dagen) moet het gemiddelde verschil met de
   kampioen groter dan 0 zijn, alleen het teken, net als eis h. Beide toetsen draaien in dezelfde
   kluisrun. Uitgewerkt in paragraaf 10, 10a en 11. (Aanleiding: alle Binance-data was al bekeken.
   De tijdkluis heeft op geen dag 20 coins en BTC alleen t/m 2017-08-16; de coinkluis heeft geen BTC
   en pas vanaf 2024-12-08 minstens 20 coins, ongeveer 8 blokken van 91 dagen, te kort voor een
   bindende `p`.)
2. **Eis d(2) en de BTC-kern van H1. BESLOTEN door Thom op 30 nov 2026: "BTC-kern overslaan".** De
   bijdrage per coin wordt in geld gemeten (winst of verlies op de ingelegde bedragen, na kosten),
   en bij een regel met een vaste BTC-kern blijft de kern staan: de 3 beste van de overige coins gaan
   eruit. De kern wordt getoetst door eis b, eis c en de kluis. Daarmee wordt ook BTC uit het mandje
   van H1 niet door d(2) getoetst. Uitgewerkt in eis d en de begrippen in paragraaf 5. (Aanleiding: met de ongewogen som van `uitprijs / instap - 1` kwam de BTC-kern
   vrijwel zeker in de top 3, en haalde H1 eis d(2) per constructie bijna zeker niet.)
3. **Wat een verwante variant mag zijn. BESLOTEN door Thom op 30 nov 2026: "Streng begrensd".** Een
   variant wijzigt precies één onderdeel van de regel, mag geen al gemeten waarde (midden of buur)
   als nieuw midden nemen, noemt de eis waarop de hypothese faalde, en telt mee in `K`. Uitgewerkt in
   paragraaf 6.
4. **Een vast getal in een variant. BESLOTEN door Thom op 30 nov 2026: "Ja, met plateautoets".**
   Een variant mag een vast getal uit de regel (zoals de EMA200 bij H1 of de 90 candles bij H5)
   wijzigen, maar dat getal krijgt voor die variant buren op 0,7 en 1,4 keer zijn nieuwe waarde
   (afronding zoals eis f) en moet eis f halen: elke buur hoofdgetal > 0 en het laagste hoofdgetal
   van de buren minstens de helft van dat van het midden. Uitgewerkt in eis f en paragraaf 6.
   (Aanleiding: zonder buren kon een variant na het zien van de uitslag een vast getal op een
   willekeurige waarde zetten zonder plateautoets, voor 1 punt in `K`.)

Kleinere keuzes die ik zelf heb gemaakt en die Thom kan omgooien zonder dat de rest verandert:

- "Vergelijkbare terugval" in paragraaf 11 is 5 procentpunt (zelfde getal als eis e); de brief noemt
  geen getal.
- Is de bull-som van de kampioen nul of negatief, dan geldt bij eis b: uitdager >= kampioen.
- Op de kluis krijgt elke finalist `p` < 0,05 zonder correctie; bij twee finalisten is de kans dat
  minstens één per toeval slaagt dus ongeveer twee keer zo groot.
- De rem van H8 gebruikt een overgang van dicht naar open, ook als de poort tijdens de rem open blijft.
- H6 telt mee in de rij van 6 ("zonder kandidaat"), ook al kan hij nooit kandidaat worden. Dat kan de
  loop eerder laten stoppen.

---

Goedgekeurd door Thom op 30 nov 2026, met zijn besluiten van die dag over de kluis en over een vast
getal in een variant. Kevin tekent mee bij de merge.
