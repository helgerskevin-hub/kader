# Het harnas van de verbeterloop

Hoe je het harnas van de verbeterloop van het Markt-algoritme draait. Het contract is
`docs/algoritme-loop-plan.md`; waar dit document en het contract verschillen, geldt het contract.
Alle commando's draaien vanuit `app/` (eerst één keer `npm ci --ignore-scripts`).

| bestand | wat | bevroren |
|---|---|---|
| `app/scripts/meting-algoritme.ts` | het harnas met de reparatie van paragraaf 3 (schakelaar `reparatie`, `delistingVerlies`) | ja |
| `app/scripts/loop/loop.ts` | datavastheid, laden, simulator met haken, blokbootstrap, volledige beoordeling, bevriezen, runprotocol, zelftoets, commando's | ja |
| `app/scripts/loop/beoordeel.ts` | eis a tot en met i, de uitkomst, de keuze van de 3 coins voor d(2), de variantcontrole | ja |
| `app/scripts/loop/data-manifest.json` | SHA-256 en grootte per databestand, einddatum 2026-11-29 | ja (git-hash en SHA-256) |
| `app/scripts/loop/baan-*.ts` | de hypotheses per baan (paragraaf 8) | nee, hash staat in de commit vóór de run |
| `app/scripts/loop/uitslag/` | per run `<id>.json` (uitslag) en `<id>.uitvoer.txt` (alle uitvoer) | wordt meegecommit |

## Data

De data staat niet in git (`data/` is gitignored) en opnieuw ophalen geeft andere data (het eerste
candle schuift per dag op en Binance laat paren vallen). Daarom is er één vaste kopie buiten de
worktrees: `/home/thom/dev/Kader-loop-data/` (`historie/` 149 bestanden, `holdout/` 353 bestanden,
samen 502, einddatum 2026-11-29). Een worktree komt eraan met

```bash
npx tsx scripts/loop/loop.ts kopieer-data --van /home/thom/dev/Kader-loop-data   # naar <worktree>/data
KADER_LOOP_DATA=/home/thom/dev/Kader-loop-data npx tsx scripts/loop/loop.ts kopieer-data   # hetzelfde
npx tsx scripts/loop/loop.ts controleer              # data tegen het manifest
```

De bronmap is verplicht (`--van` of `KADER_LOOP_DATA`); de code kent geen standaardpad.

`kopieer-data` controleert eerst de bron tegen het manifest, kopieert alleen naar een lege map en
controleert daarna het doel. Elke zelftoets, bevriezing en run controleert de data tegen het manifest
vóór het harnas geladen wordt (het harnas leest bij het importeren al data) en weigert bij één
afwijkend, extra of ontbrekend bestand. Na het importeren van het harnas en na het laden van de sets
wordt de data nog een keer tegen het manifest gecontroleerd (het venster tussen controleren en
inlezen). Daarbij: de laatste BTC-dag is de einddatum, geen bestand heeft
een candle na de einddatum, en de meest voorkomende laatste dag van de holdout is de einddatum.
`manifest` maakt het manifest opnieuw en weigert te overschrijven zonder `--overschrijf`; daarom staat
de SHA-256 van het manifest ook in de bevriezing en controleert elke run hem.

Periode: 2019-11-15 t/m 2026-11-29, 2572 dagen. Hoofdset 143 reeksen (142 bestanden met historie),
holdout 359 reeksen (118 bestanden gedelist).

## Zelftoets

```bash
npx tsx scripts/loop/loop.ts zelftoets               # ongeveer 65 s, exitcode 0 als alles ja is
```

131 controles, elk met `ja` of `nee`; exitcode 1 als er één faalt (bewijs:
`/home/thom/dev/Kader-loop-bewijs/fix1/`). Ze geven geen hypothese-uitkomst
prijs: op echte data draaien alleen de kampioen, Nu, de ijklijnen en kunstmatige reeksen.

- deel A: datavastheid, de simulator zonder haken bit voor bit gelijk aan `portefeuille()` (kampioen
  en Nu, hoofdset en holdout, met en zonder delisting -90%), de uitbreidingen op gemaakte candles, de
  toets op vooruitkijken;
- de Markt van de hoofdset tegen `meting-kansen.ts`: `poortOpen` en `btcBoven200` op alle 3284 BTC-dagen,
  de poort van alle 700268 bars van de 148 en de holdout, de BTC-candles, `bullDagen()`, de ijklijnen bit
  voor bit tegen de oude berekening, `btcEma(50)` tegen `btc50`, en `setUitRuw()` tegen `laadSet()`;
- neutrale haken op echte data: poorthaak `btc50() && breedteStijgt()`, daghaak zonder besluit of met
  `standaard()` als kandidaten, bedraghaak vermogen van gisteren / 5, `delen: [20]`; de kampioen op de
  hoofdset en de holdout, met en zonder delisting -90%: elke keer 2572 van 2572 dagen bit voor bit
  gelijk aan `portefeuille()`, ook de trades. Geen pad vroeg een tolerantie;
- de kluisachtige run op gemaakte candles (zie "Een kluisscript");
- de verstoringstoets op vooruitkijken: een regel met alle vier de haken roept elke methode van de Blik
  aan en legt een SHA-256 vast van alles wat hij terugkrijgt; de tweede run heeft alle candles na dag k
  willekeurig veranderd (ook BTC en de breedte in de Markt). Voor k = 70, 160 en 215: alles t/m
  beslisdag k gelijk, op beslisdag k + 1 de poort-, dag- en kernhaak ook, het vermogen t/m dag k gelijk,
  en op beslisdag k + 2 wel een verschil (de toets ziet iets). Hoe vaak de bedraghaak op k + 1 wordt
  aangeroepen mag afhangen van de open van k + 1 (een uitstap op die open maakt een plek vrij), wat hij
  terugkrijgt niet. De oude toets met een met de hand gebouwde lekkende Blik staat er nog;
- de generator naast `maandVerschil()` in `meting-algoritme.ts` (de uitdrukking wordt uit dat bestand
  gelezen en uitgevoerd, eerste 1000 getallen gelijk) en het eerste getal met BigInt;
- de blokbootstrap op met de hand getelde gevallen en tegen een letterlijke uitwerking;
- elke eis b tot en met i, eis a (grenzen in gehele getallen), de uitkomst, de afronding van eis f,
  elke weigering van de variantcontrole, de importcontrole van de baanbestanden en de
  contractcontrole van `bevries`, op zelfgemaakte reeksen en posities met een met de hand
  uitgerekende uitkomst;
- de zelfcontroles (a) tot en met (d): (a) de kampioen tegen zichzelf heeft hoofdgetal precies 0 en
  valt af op eis a; (b) Nu als uitdager, volledige beoordeling a tot en met i, wordt verworpen;
  (c) de kampioen plus 0,0001 per dag in log-groei haalt eis a, ook a-K bij `K` = 41; (d) de
  blokbootstrap geeft twee keer op dezelfde reeks hetzelfde `aantal`.

## Bevriezen

```bash
npx tsx scripts/loop/loop.ts bevries                           # echt: app/scripts/loop/bevroren.json
npx tsx scripts/loop/loop.ts bevries --proef --uit <map>       # proef: <map>/bevroren.json
```

Een echte bevriezing weigert als de werkmap niet schoon is, als `bevroren.json` al bestaat, of als het
contract in paragraaf 10a nog "OPEN" of "Nog niet ingevuld" heeft of in paragraaf 14 nog "(OPEN". Dat is
nu zo, dus `bevries` weigert op dit moment (getoond in de zelftoets en met het commando zelf). Een
proefbevriezing slaat de eerste en de laatste weigering over en moet naar een eigen map.

Het bestand bevat: de commit, of de werkmap schoon was, de git-hashes van paragraaf 3 punt 1 (de tree
`app/src/engine` en de blobs van `app/package-lock.json`, `meting-algoritme.ts`, `meting-kansen.ts`,
`docs/algoritme-loop-plan.md`, `loop/beoordeel.ts`, `loop/loop.ts`) plus de blob van
`data-manifest.json`, de SHA-256 van `data-manifest.json`, de einddatum, het aantal coinbestanden per
einddag-categorie per set, de datums, en zeven dagreeksen met elk een SHA-256 over de exacte doubles
(8 bytes little-endian per dag): de kampioen op de hoofdset en de holdout, elk met en zonder delisting
-90%, BTC houden, BTC boven EMA200 en Nu op de hoofdset. Commit hem na het bevriezen; daarna
verandert hij niet meer.

## Een run, stap voor stap

1. De integrator geeft `K` uit. De baan zet de hypothese in haar baanbestand (de uitleg staat bovenin
   elk baanbestand) en schrijft de logboekregel in `docs/algoritme-loop-logboek.md` (id, de hypothese
   in één zin, mechanisme, verwachte richting en grootte, instellingen met buren, `K`; bij een variant
   de drie aftekeningen). De integrator loopt het baanbestand met de hand na: geen imports behalve
   `import type` uit `./loop` en `coinVan`, en de regel leest alleen via de Blik. **Logboekcommit 1**
   met het baanbestand en de logboekregel.
2. `npx tsx scripts/loop/loop.ts run <baan> <id>`. De run doet in deze volgorde:
   1. weigert bij een niet-schone werkmap, bij een bestaand `uitslag/<id>.json`, zonder
      bevriezingsbestand, en als een proefbevriezing en een echte hypothese gemengd worden;
   2. berekent de hashes van paragraaf 3 punt 1 en de SHA-256 van het manifest en vergelijkt ze met de
      bevriezing vóór de eerste regel uitvoer; print daarna de HEAD-hash, elke hash met `ja` of `nee`,
      de hash van het baanbestand en de SHA-256 van het bevriezingsbestand, en weigert bij een afwijking;
   3. controleert de imports van alle drie de baanbestanden, laadt de hypothese, controleert `K`
      (geheel getal, minstens 41), weigert walk-forward en controleert een variant (paragraaf 6);
   4. controleert de data tegen het manifest, de einddatum en de bestanden per einddag tegen de
      bevriezing;
   5. reproduceert alle zeven bevroren reeksen bit voor bit met de hypothese uitgeschakeld, en
      controleert de SHA-256 van elke bevroren reeks; anders is de run ongeldig;
   6. rekent in de stille stand: elk cijfer in de uitvoer (scherm en bestand, ook een foutmelding) wordt
      een `#`. Gerekend worden de hoofdset op het midden, elke buur, de holdout, delisting -90%, en de
      herruns van d(2) voor uitdager en kampioen;
   7. schrijft `uitslag/<id>.json` in één schrijfactie (weigert als hij al bestaat) en zet pas daarna
      de samenvatting op het scherm.
   Alles wat de run naar stdout en stderr schrijft, gaat ook naar `uitslag/<id>.uitvoer.txt`
   (toegevoegd, zodat een herhaalde run de eerdere uitvoer houdt). Dat begint na de weigeringen van
   stap 2.1.
3. **Logboekcommit 2** met `uitslag/<id>.json`, `uitslag/<id>.uitvoer.txt` en in het logboek per eis
   ja of nee met het getal, de uitkomst en het besluit.

Een run zonder `<id>.json` is technisch mislukt: commit de uitvoer, en herhaal hem op dezelfde commit
met hetzelfde id en `K`. Een codefix is een nieuwe commit vóór de run die alleen het baanbestand raakt.

Het uitslagbestand bevat per eis `ja` en het getal (met de tussengetallen), het hoofdgetal, het
hoofdgetal over 1 jan 2020 t/m de einddatum (paragraaf 9, "sterkste"), de uitkomst, het antwoord op de
controlevraag (H6), `K`, de instellingen met hun buren, de variantvelden, de hashes, het baanbestand en
zijn hash, de SHA-256 van manifest en bevriezing, de stand van de schakelaar voor een vast getal, de
waarschuwingen, de bijdragen van de 3 coins van d(2) en de rekentijd.

**Looptijd.** Een run duurt ongeveer 40 s: laden en datacontrole ongeveer 25 s, de reproductie van
zeven reeksen ongeveer 12 s, de beoordeling zelf 0,7 s voor een uitdager zonder instellingen (Nu: zes
simulaties en de bootstrap). Elke instelling kost twee simulaties extra (ongeveer 0,1 tot 0,2 s per
simulatie zonder haken; met haken langzamer, niet gemeten omdat er nog geen hypothese is).

**Proefrun.** `run <baan> <id> --bevroren <proefbevriezing> --proef-uitdager nu|opslag` draait Nu of de
kampioen plus 0,0001 per dag als uitdager. Alleen tegen een proefbevriezing, en met een id dat in geen
baanbestand staat. Het bewijs van de proefrun (in een tijdelijke kloon buiten de repo) staat in
`/home/thom/dev/Kader-loop-bewijs/fase2b/`.

## Uitbreidingen van het harnas

In `loop.ts` (deel A; `meting-algoritme.ts` is in deel A niet gewijzigd, in fix 1 alleen de weigering van een `tot` na de einddatum):

- `simuleer()`: `portefeuille()` in dezelfde rekenvolgorde, met haken. Zonder haken bit voor bit gelijk.
- Posities met een id en een herkomst (`kern` of `mandje`), zodat dezelfde coin twee keer open kan
  staan (H1).
- Bedraghaak: ongelijke bedragen per instap, altijd begrensd door de kas (H1, H7).
- Deelposities: elke positie in delen met een eigen meelopende stop op het laagste van N dagen, kosten
  per deel; de plek is vrij als alle delen uit zijn (H3).
- Poorthaak: een andere poort met doorlopende toestand, alleen voor de instap (H2, H8).
- Daghaak: verkopen op de open en een eigen kandidatenlijst uit de bars van de signaaldag, met de
  mediane dagomzet en het aantal candles (H4, H5, H6, H8).
- Kern: een coin aan of uit op een regel, kopen en verkopen op de open (H1).
- Uitsluiten van coins voor elke herkomst (eis d(2)).
- De Blik: elke haak ziet alleen data t/m het slot van gisteren, bevroren.

Na de review van de simulator (fix 1):

- **De Markt** (`Markt`, `bouwMarkt()`): de BTC-candles, `btcBoven200`, `btc50`, `breedteStijgt`,
  `breedteVervalt`, `poortOpen` en `btcEma(lengte)`. De simulator neemt de poort van elke bar uit
  `markt.poortOpen` (niet uit het veld `poort` dat `laadCoin()` met de hoofdset vulde), de standaardpoort
  ook, en de Blik, de ijklijnen en `bullDagen()` lezen BTC alleen uit de Markt. Haken vragen een Markt.
  De Markt van de hoofdset (`laadSets()`) geeft dezelfde poort als `poortOpen()` van `meting-kansen.ts`
  op alle BTC-dagen, ook vóór 2019-11-15.
- **De optie `breedteVervaltOnder20`** van `bouwMarkt()` (voor de kluis, contract paragraaf 10 punt 4):
  `breedteStijgt(d)` is dan waar ("klopt") op elke dag waarop vandaag of 20 kalenderdagen eerder minder
  dan 20 breedtereeksen een candle hebben, en de standaardpoort is daar alleen BTC strikt boven de EMA50
  (die bestaat vanaf candle-index 50). Zonder de optie (de hoofdset) is alles zoals voorheen. Een poort in
  een baanbestand rekent de breedte-eis niet zelf uit: de Blik geeft alleen `breedteStijgt()`.
- `btcEma(lengte)` (Markt en Blik): de EMA van het BTC-slot met de conventie van `meting-kansen.ts`
  (`ema()` vanaf de eerste candle, startwaarde het eerste slot; een waarde vanaf candle-index `lengte`,
  daarvoor `null`). De Blik geeft hem t/m de signaaldag, één waarde per candle van `btcCandles()`.
- Kandidaten van de daghaak gaan door de instapregel met de poort van die dag, zoals de kampioen. De
  uitzondering `Haken.kandidatenZonderPoort` moet een regel bewust aanzetten; H1 tot en met H8 hebben
  hem niet nodig.
- `omzetMediaan(sym, n)`: zie lezing 21. `standaard()` laat de uitgesloten coins weg (lezing 43).
- De kern: alleen BTC; BTC uitgesloten bij een kernregel weigert; een kern op een set zonder BTC
  zonder `kernCoins` weigert. `uitdagerVan` controleert de kern bij elke aanroep van de regel.
  `Sets.kernCoins` zegt waar de kern zijn BTC zoekt (de loop: de hoofdset).
- Een uitstap van soort `poort` (U6) weigert de simulator: `handel()` leest daarvoor de poort van de
  hoofdset, niet die van de Markt.
- `setUitRuw(ruw, tot)` bouwt een set uit ruwe candles per coin, zoals `laadSet()`.

## Een kluisscript

Na het bevriezen verandert `loop.ts` niet meer; een kluisscript hoeft daarom alleen bestanden te lezen:
de set met `setUitRuw(ruw, tot)`, de Markt met `bouwMarkt(btcCandles, { breedte, breedteVervaltOnder20:
true })`, de periode als `datums`, en dan `simuleer(set, kampioen(), datums, { markt, kernCoins })`,
`ijklijnen({ markt, datums })` en `bullDagen(markt, datums)`. Een uitdager draait via `uitdagerVan(h,
sets)` met een eigen `Sets` (`set148` de kluisset, `datums`, `markt`, `kernCoins`). De zelftoets
"kluisachtige run" doet dat op gemaakte candles: BTC vanaf 2014-01-01, zes coins, 420 dagen opwarmen,
een periode van 10 dagen, de optie aan (en uit, en met 21 breedtereeksen), de kampioen, een regel met
een kern, dezelfde kern op een set zonder BTC met `kernCoins`, een poorthaak met een eigen marge op
`btcEma(50)` plus `breedteStijgt()`, en de twee ijklijnen, elk met de hand nagerekend (instapdag, een
dag met de poort dicht, eindvermogen).

In deel B:

- De blokbootstrap (`bootstrapAantal`, `generator`).
- `uitdagerVan`: een hypothese als uitdager; `regel(w)` wordt voor elke simulatie opnieuw aangeroepen,
  zodat toestand in een haak niet van de ene run naar de volgende loopt. Elke simulatie krijgt `markt`.
- `beoordeelUitdager`: alle runs van één beoordeling en daarna eis a tot en met i.
- Bevriezen, de reproductiecontrole, de contractcontrole en het runprotocol.
- `controleerBaanBron`: een baanbestand mag alleen `import type`/`export type` uit `./loop` en de
  waarde `coinVan` importeren; een andere module, een dynamische import, `require`, `process`,
  `globalThis`, `eval`, `Function`, `import.meta` en `__dirname` worden geweigerd.

## De schakelaar voor open punt 4 (een vast getal in een variant)

Besluit van Thom op 30 nov 2026: een variant mag een vast getal uit de regel wijzigen, maar dat getal
krijgt voor die variant buren op 0,7x en 1,4x en moet eis f halen. De schakelaar staat daarom op
`'met-buren'`, in regel 23 van `app/scripts/loop/beoordeel.ts`:

```ts
export const VAST_GETAL_IN_VARIANT: VastGetalStand = 'met-buren';
```

De drie standen: `'met-buren'` (het besluit; het vaste getal staat als enige nieuwe instelling in de
variant, met dezelfde naam als het gewijzigde onderdeel, midden gelijk aan "wordt" en buren precies op
0,7x en 1,4x afgerond zoals eis f; anders weigert de controle; eis f past zich er vanzelf op toe),
`'zonder-buren'` (de oorspronkelijke tekst van paragraaf 6: het getal blijft vast en krijgt geen buren,
een extra instelling wordt geweigerd) en `'verboden'` (een vast getal wijzigen wordt geweigerd). Alle
drie zijn getoetst. Omdat de schakelaar in een bevroren bestand staat, wordt hij vóór het bevriezen gezet.

## Gekozen lezingen

Fase 1 (de reparatie):

1. Houdtijd bij een gat-uitstap telt in candles en telt niet opnieuw: de candle na het gat valt binnen
   `i + maxDagen`. Uit op de open van die candle, ook als dat in kalenderdagen veel later is (CVC#1:
   vijf maanden). Stop en doel worden op die candle niet getoetst.
2. Een stuk dat precies op `i + maxDagen` eindigt: houdtijd om, uit op het slot, geen reparatie.
3. "Laatste stuk" is het laatste bewaarde stuk; delisting vereist ook dat er na het stuk t/m de
   einddatum geen candle meer in het ruwe bestand staat.
4. Dagen tot de einddatum als datumverschil: meer dan 3 is delisting, 1 tot 3 doorlopend, 0 via de
   bestaande code.
5. Doorlopend: `af = false`, `uitDatum` = de einddatum, uitprijs het laatste slot.
6. Een candle na de einddatum telt als afwezig. Een gat dat tot na de einddatum loopt valt onder
   delisting of doorlopend, gerekend vanaf de laatste candle van het stuk. Daarom wordt elke set met
   `tot` = de einddatum geladen.
7. `delistingVerlies` werkt alleen met `reparatie` aan; anders gooit `handel()` een fout.
8. `opKnip` blijft true bij gat buiten 0,2 tot 5x, sprong en delisting; false bij een gat-uitstap op de
   open en bij doorlopend.
9. Onderdeel `reparatie` telt per genomen trade hetzelfde signaal onder de andere instelling.
10. Bestandsnamen volgens contract paragraaf 8 (`loop/loop.ts`, `loop/beoordeel.ts`).
11. Walk-forward is niet gebouwd; een hypothese met een keuzeset wordt geweigerd.
12. Eis d(1): bij gelijke jaarsommen telt het vroegste jaar.
13. Een doorlopende positie wordt op het slot van de einddatum gesloten met verkoopkosten, net als elke
    positie die op de einddatum nog loopt.
14. Een gat is meer dan 3 dagen tussen twee candles, zoals `stukken()` knipt; 0,2x en 5x tellen als binnen.

Fase 2, deel A:

15. Elke set wordt geladen met `tot` = de einddatum en de reparatie staat aan voor kampioen, Nu en elke
    uitdager. De kampioen zoals onderdeel `lat` hem bouwt geeft met en zonder `tot` dezelfde dagreeks.
16. Verkopen door een regel: op de open van de eerste candle van die coin op of na de beslisdag, als dat
    eerder is dan de eigen uitstap; heeft het stuk geen candle meer, dan blijft de eigen uitstap staan.
17. Volgorde op de open: eigen uitstappen, verkopen door een regel, de kern, dan het mandje.
18. De kern heeft geen stop, geen doel en geen houdtijd; hij koopt alleen op een dag met een candle,
    met `min(deel x vermogen van gisteren, kas)`, en telt niet als plek van het mandje.
19. Deelposities: gelijke delen, elk een eigen `handel()` met het laagste van N dagen; alleen met een
    uitstap van soort `low20`.
20. Een haak ziet de stand na het slot van gisteren; "coins met een bar die dag" zijn de coins die de
    dag erna handelen (zoals `laadCoin`).
21. Mediane dagomzet (`omzetMediaan(sym, n)`, contract lezing 8): over de laatste `n` candles van het
    stuk t/m de signaaldag, bij een even aantal het gemiddelde van de twee middelste. De ondergrens van
    90 candles ligt vast en schuift niet mee: minder dan 90 geeft `null`, 90 of meer maar minder dan `n`
    de mediaan over de candles die er zijn. (Gewijzigd in fix 1; eerst was het `null` bij minder dan `n`.)
22. Kandidaten uit de daghaak gaan door de instapregel met de poort van die dag, tenzij
    `kandidatenZonderPoort`; uitsluiten, "al in het mandje", "pas na de uitstapdag opnieuw" en "de
    volgende candle is morgen" gelden altijd. (Gewijzigd in fix 1; eerst gingen ze zonder poort door.)
23. Bedraghaak: een bedrag onder 1e-9 slaat de kandidaat over; een lege kas stopt het kopen.
24. Een trade (eis g) is een positie-id: delen samen één, kernposities en lopende posities tellen mee.
25. De poorthaak wordt vanaf de tweede dag één keer per dag aangeroepen; een poort met een eerdere
    toestand bouwt die zelf op uit `btcCandles()`. Sinds fix 1 geeft `btcEma(lengte)` de EMA van BTC met de conventie van `meting-kansen.ts`, zodat
    een poort op drie gemiddelden (H2) geen eigen EMA hoeft te bouwen.
26. Uitsluiten geldt voor het mandje; bij een kernregel weigert de simulator als BTC uitgesloten is
    (gewijzigd in fix 1). Met een vaste kern worden de 3 coins van d(2)
    gekozen uit de coins anders dan BTC (ook de BTC-posities van het mandje tellen niet mee), dus BTC
    wordt dan nooit uitgesloten: de kern blijft staan en het mandje mag BTC blijven kopen. Zonder kern
    worden de 3 uit alle coins gekozen, BTC meegerekend; zit BTC erbij, dan koopt geen herkomst nog
    BTC, maar de poort blijft BTC gebruiken. (Nagekeken in deel B en getoetst in de simulator.)
27. De kern zoekt zijn coin in `kernCoins`, standaard de handelset; heeft die geen BTC en is `kernCoins`
    niet gegeven, dan weigert de simulator. De kern is alleen BTC (`coinVan(sym) === 'BTC'`).

Fase 2, deel B:

28. **Eis h bij een regel met een kern**: de holdout bevat geen BTC, dus de kern koopt op de holdout BTC
    uit de hoofdset (`kernCoins` = de hoofdset); de poort komt zoals altijd uit BTC van de hoofdset en
    de breedte van de 57. Kanttekening: dit kan de uitkomst van H1 op eis h bepalen (de kern is dan op
    de holdout BTC, niet iets uit de holdout). Het komt daarom als gekozen lezing in het contract en
    wordt aan de eigenaar gemeld.
29. Eis i rekent op de hoofdset (paragraaf 4: de holdout is alleen voor eis h), tegen de bevroren
    kampioenreeks op de hoofdset met delisting -90%. Zie gat 7.
30. Eis d(2): de bijdrage van elke positie is `stuks x uitPrijs x (1 - kosten) - bedrag`. Met `tot` = de
    einddatum sluit elke positie uiterlijk op het slot van de laatste dag, met als uitprijs dat slot
    (`laatste`); er staat na de laatste dag nooit een positie open. Dat geeft hetzelfde getal als de
    contracttekst; de zelftoets toont op de kampioen en Nu dat `open` nooit waar is en dat een lopende
    positie als uitprijs `laatste` heeft.
31. Alleen H1 en H1v mogen een vaste kern instellen, en alleen op BTC; anders weigert het script.
32. Eis a heet "ja" als het hoofdgetal > 0 en a-K klopt; a-K en a-0,05 staan er apart bij. De uitkomst
    volgt de tabel van paragraaf 5 met a-0,05 en a-K, niet dit "ja".
33. Eis f zonder getalsinstellingen (Nu, de proefuitdagers): er zijn geen buren, dus geen buur die
    faalt, en eis f is waar. Zie gat 8.
34. Eis c en het hoofdgetal over 2020 t/m de einddatum: dag `t` telt mee als `datum[t]` op of na 1 jan
    ligt, dus de groei van 31 dec naar 1 jan hoort bij het nieuwe jaar. Bij d(1) hoort dag `t` bij het
    jaar van `datum[t]`.
35. Eis e: `terugval >= max(terugval kampioen - 0,05; terugval BTC houden)` in drijvende komma, gelijk is ja.
36. Afronding voor eis f: eerst op 12 significante cijfers (zodat 0,7 x 35 = 24,4999... als 24,5 telt),
    dan halven omhoog. Een instelling met `procent: true` is een fractie en wordt op een heel procent
    afgerond. De buren staan expliciet in het baanbestand; wijken ze af van 0,7x en 1,4x afgerond, dan
    geeft de run een waarschuwing (in de uitvoer en het uitslagbestand), geen weigering, omdat paragraaf
    7 "een bruikbaar getal" toelaat. Bij een vast getal in een variant is het wel een weigering.
37. Variantcontrole: het id is dat van de ouder met een `v`, in dezelfde baan; "gemeten" zijn de
    instellingen (midden en buren) in het uitslagbestand van de ouder; "was" is het midden van de ouder;
    bij een regelonderdeel en een vast getal zijn alle instellingen gelijk aan die van de ouder. Een
    controlehypothese (uitkomst "gemeten") is niet verworpen en krijgt dus geen variant.
38. Stille stand: vanaf het rekenen tot het uitslagbestand wordt elk cijfer een `#`, ook in een
    foutmelding. Een technisch mislukte run toont daardoor geen getallen; zoek de fout op gemaakte
    candles, niet met een tweede run op echte data.
39. De reproductie toetst alle zeven bevroren reeksen, niet alleen de kampioen op de hoofdset, plus de
    eigen SHA-256 van elke reeks.
40. Een proefuitdager draait alleen tegen een proefbevriezing en een echte hypothese alleen tegen een
    echte bevriezing.
41. Bij d(2) draait de kampioen opnieuw met `kampioen()` (de bevroren code) zonder de 3 coins; bij h en i
    komt de kampioen uit de bevroren reeksen.
42. `uitdagerVan` roept `regel` één keer extra aan op het midden, alleen om te zien of er een kern is.
    De kerncontrole (alleen H1 en H1v, alleen BTC) geldt daarna ook bij elke draai; heeft de regel bij
    een buur wel een kern en bij het midden niet (of andersom), dan weigert de draai.

Fix 1 (review van de simulator):

43. `standaard()` geeft de standaardselectie zonder de uitgesloten coins (eis d(2)); `bars()` blijft alle
    coins met een bar geven. Voor H7 is `S` dus de som over de 5 rustigste van `standaard()`: bij de
    herrun van d(2) vult de volgende coin de plek van een uitgesloten coin (besluit; gat 3 is daarmee
    gesloten). Al gehouden coins tellen mee.
44. `tot` en de reparatie: `handel()` weigert een `tot` vóór én na de einddatum. Zonder `tot` (gemaakte
    candles, de zelftoets van `meting-algoritme.ts`) blijft het toegestaan: die zelftoets gebruikt coins
    zonder `tot` en mag niet veranderen. Alleen daar kan een positie na de laatste dag open staan.
45. De optie `breedteVervaltOnder20`: "minder dan 20 breedtereeksen een candle" telt candles op die
    datum, niet reeksen met een EMA50. "20 dagen eerder" is 20 kalenderdagen. Een dag met 20 of meer
    candles maar minder dan 20 reeksen met een EMA50 (de eerste 50 candles van nieuwe reeksen) heeft
    geen breedte en dan is `breedteStijgt` onwaar. Met de optie is `breedteStijgt` ook waar op de eerste
    20 dagen van de breedtereeksen (20 dagen eerder was er geen data).
46. De verstoringstoets vergelijkt t/m beslisdag k alles en op beslisdag k + 1 de poort-, dag- en
    kernhaak: een haak op k + 1 ziet signaaldag k, maar hoe vaak de bedraghaak op k + 1 loopt, hangt af
    van uitstappen op de open van k + 1.

## Byte-identiteit van de reparatie met de schakelaar uit

Met de reparatie uit geven de bestaande onderdelen byte voor byte dezelfde uitvoer als vóór de
reparatie (basiscommit 20d2792, dezelfde data). Bron: `/home/thom/dev/Kader-loop-bewijs/head2/hashes.txt`.

| bestand | SHA-256 basis = HEAD |
|---|---|
| ijk.out | fe5433ce762adde569bafca0c09b6bab4d526ed409b150add897fb88cdebeaf5 |
| ijk.err | e4f63eccf16519ae7db563692b5644019166c0a8724b4cbd4124862cdbb26ce7 |
| uitstap.out | 227a9a3ea9b61b68a6f4a0ed2f26b7aafe2018d4de2c30db2efbbc5833d80ef1 |
| uitstap.err | e4f63eccf16519ae7db563692b5644019166c0a8724b4cbd4124862cdbb26ce7 |
| instap.out | b455028b0464ae866de7a2d7cf64ccf302dc230b1a9dc84081c27f6fb1a21ccb |
| instap.err | e4f63eccf16519ae7db563692b5644019166c0a8724b4cbd4124862cdbb26ce7 |
| selectie.out | 4700996d770110f5500c208d205ec385c7056527185d12ef75093510254bac14 |
| selectie.err | e4f63eccf16519ae7db563692b5644019166c0a8724b4cbd4124862cdbb26ce7 |
| combinatie.out | ff5fe23d88a1f26707fdbe9abc36d0f1f4378e96f4b6ac41979379940bd31b87 |
| combinatie.err | e4f63eccf16519ae7db563692b5644019166c0a8724b4cbd4124862cdbb26ce7 |
| toets.out | 168412ead91970a4d9daa3f1bd57e1b024a9f596185706415e96e98817f9e5da |
| toets.err | ec84e06cf8166a55b9a3334a52be11805d7fa8a56e6fe7c7e7830ae2e8f1790a |
| lat.out | f5c45cca3e81406b8a3aadc1aa0f31f34d4863b93ca7d4f37053408775c2e4f4 |
| lat.err | 396c46843c986fc93cfd92ba771962bfefba6b400e1371ad969a6cce8e8f9c3f |
| klimaat.out | babe16e9b0512bae23e954f96435c8a22f83e063d11b5d24317b8d5e6df00cd4 |
| klimaat.err | 396c46843c986fc93cfd92ba771962bfefba6b400e1371ad969a6cce8e8f9c3f |
| vergelijk.out | 43ae6c06e486f28110272aa4125399fad8618d5484ac7e272bb63a71072c8a59 |
| vergelijk.err | 4176aa142287d30f9d6ba05f66df295d77467ec44a61b5db70ec3bd3fdd4d1ae |

Alle 18 gelijk. Na fix 1 (`handel()` weigert ook een `tot` na de einddatum) opnieuw gedraaid naar
`/home/thom/dev/Kader-loop-bewijs/head3/` en met `cmp` tegen `basis/`: 18 van 18 gelijk, en
`reparatie.out` gelijk aan `head2/reparatie.out`. De commando's: `npx tsx scripts/meting-algoritme.ts <onderdeel>` voor ijk, uitstap,
instap, selectie, combinatie, toets, lat en klimaat, en `npx tsx scripts/meting-vergelijk.ts`.

## Effect van de reparatie

Data t/m 2026-11-29, 1,5% per kant (`npx tsx scripts/meting-algoritme.ts reparatie`, bron
`/home/thom/dev/Kader-loop-bewijs/head2/reparatie.out`). CAGR / maximale terugval / eindvermogen /
genomen trades.

| set | strategie | reparatie uit | reparatie aan | aan, delisting -90% | trades anders |
|---|---|---|---|---|---|
| 148 coins (143 reeksen) | kampioen | +78,6% / -70% / 59,35 / 207 | gelijk | gelijk | 0 |
| 148 coins | Nu | +18,3% / -92% / 3,26 / 688 | gelijk | gelijk | 0 |
| holdout (359 reeksen) | kampioen | +40,3% / -75% / 10,84 / 259 | gelijk | +37,2% / -79% / 9,28 / 258 | 1 bij -90% (ANT) |
| holdout | Nu | -11,9% / -97% / 0,41 / 660 | gelijk | -14,6% / -98% / 0,33 / 660 | 2 bij -90% (COCOS#2, OMNI) |

Met de reparatie aan verandert de hoofduitkomst nergens: geen trade van kampioen of Nu loopt tegen een
gat-uitstap aan. Op de 148 coins houdt geen bestand vóór de einddatum op; op de holdout zijn 118
bestanden gedelist.

## Gaten in het contract

Het contract is niet gewijzigd; per gat de paragraaf en een voorstel.

1. **Paragraaf 5, eis h, bij H1**: de holdout bevat geen BTC en het contract zegt niet waar de kern op
   de holdout zijn BTC vandaan haalt. Gebouwd als lezing 28 (BTC uit de hoofdset). Voorstel: zo in het
   contract vastleggen, met de kanttekening dat eis h voor H1 dan vooral het mandjedeel toetst.
2. **Paragraaf 7, H8**: "op die dag wordt de top gelijkgesteld aan het slotvermogen": het slot van de
   signaaldag of van de dag van de open. Voorstel: het slot van de signaaldag (het slot van de dag van
   de open is op die open nog niet bekend).
3. **Paragraaf 7, H7**: beslist en gebouwd als lezing 43 (de 5 rustigste van `standaard()`, zonder de
   uitgesloten coins).
4. **Paragraaf 5, eis d(2)**: "een positie die na de laatste dag nog in de open posities staat" komt
   met `tot` = de einddatum niet voor. Opgelost met lezing 30 (hetzelfde getal); voorstel: de zin
   vervangen door "elke positie tegen haar uitprijs; een positie die op de laatste dag nog loopt, gaat
   daar uit op het slot".
5. **Paragraaf 6, de werkwijze**: `.gitignore` sluit `*.log` uit. Opgelost: de uitvoer heet
   `<id>.uitvoer.txt`.
6. **Paragraaf 3, de baanbestanden**: ze zijn niet bevroren, maar een regel kan elke module importeren
   (ook de hele data, of `btcBoven200` op de beslisdag zelf). Gebouwd: de importcontrole van `run` en
   een controle met de hand door de integrator. Voorstel: die afscherming in paragraaf 3 of 8 noemen.
7. **Paragraaf 5, eis i**: het contract noemt de set niet; volgens paragraaf 4 is dat de hoofdset (lezing
   29). Op de hoofdset houdt geen bestand vóór de einddatum op, dus met de huidige data is de reeks met
   delisting -90% gelijk aan de gewone en toetst eis i hetzelfde teken als het hoofdgetal (voor de
   kampioen dezelfde SHA-256 in de bevriezing, voor Nu hetzelfde hoofdgetal). Voorstel: eis i ook, of alleen, op de holdout (118 bestanden
   gedelist), of in het contract vastleggen dat eis i op de hoofdset met deze data niets toevoegt.
8. **Paragraaf 5, eis f zonder getalsinstellingen**: het contract zegt niet wat f is als een regel geen
   instelling heeft. Gebouwd als waar (lezing 33). Voorstel: zo vastleggen.
9. **Paragraaf 5, eis e, de grens**: het contract rekent in procentpunten; het script vergelijkt
   doubles, en `-0,70 - 0,05` is in drijvende komma niet precies `-0,75`. Een uitdager die precies op de
   grens ligt kan daardoor op een afrondingsfout vallen. Voorstel: de terugvallen vóór de vergelijking
   op een vast aantal decimalen afronden (bijvoorbeeld 1e-9), of het zo laten en dit noemen.
10. **Paragraaf 6, voorwaarde 2 bij een vast getal (stand met-buren)**: "al gemeten" zegt niets over een
    vast getal, want dat had bij de ouder geen buren. Gebouwd: alleen "wordt" mag niet gelijk zijn aan
    "was". Voorstel: vastleggen dat voor een vast getal de oude waarde de enige gemeten waarde is.
11. **Paragraaf 5, eis d(1) bij één kalenderjaar**: dan blijven er geen dagen over (gemiddelde NaN, eis
    nee). Kan met de vaste periode niet voorkomen; geen wijziging nodig.

## Open punten

- Walk-forward (paragraaf 4) is niet gebouwd: een hypothese met een keuzeset wordt geweigerd. H1 tot en
  met H8 hebben vaste instellingen; een hypothese uit "Meting R" met een keuzeset vraagt eerst een
  uitbreiding van `loop.ts`, en dat kan na het bevriezen niet meer. Beslis vóór het bevriezen.
- De echte bevriezing kan pas als paragraaf 10a en paragraaf 14 van het contract ingevuld en
  gecommit zijn; `bevries` weigert tot dan. De schakelaar voor een vast getal moet vóór het bevriezen
  op de beslissing staan (nu `'met-buren'`).
- De kluisrun (paragraaf 10) is niet gebouwd.
- De rekentijd van een hypothese met haken is niet gemeten (er is nog geen hypothese, en een proef op
  echte data mag niet).
- De gaten 1, 2, 7, 8, 9 en 10 hierboven wachten op een besluit of op een regel in het contract.
