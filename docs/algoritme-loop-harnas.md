# Het harnas van de verbeterloop

Hoe je het harnas van de verbeterloop van het Markt-algoritme bevriest en draait. Het contract is
`docs/algoritme-loop-plan.md` in de versie van commit `88830d2` (branch van `/home/thom/dev/Kader-contract`;
met lezing 20 tot en met 23 in paragraaf 13); waar dit document en het contract
verschillen, geldt het contract. Alle commando's draaien vanuit
`app/` (eerst één keer `npm ci --ignore-scripts`).

| bestand | wat | bevroren |
|---|---|---|
| `app/scripts/meting-algoritme.ts` | het harnas met de reparatie van paragraaf 3 (schakelaar `reparatie`, `delistingVerlies`) | ja |
| `app/scripts/loop/loop.ts` | datavastheid, laden, simulator met haken, blokbootstrap, volledige beoordeling, bevriezen, logboek, runprotocol (eigen commit, top, rondes), controles vooraf, stille stand, afscherming, reproductie, zelftoets, commando's | ja |
| `app/scripts/loop/beoordeel.ts` | afronding en buren van eis f, de tabel van paragraaf 7, eis a tot en met i, de uitkomst, de keuze van de 3 coins voor d(2), de variantcontrole | ja |
| `app/scripts/loop/data-manifest.json` | SHA-256 en grootte per databestand, einddatum 2026-11-29 | ja |
| `app/tsconfig.json`, `app/package.json`, `app/package-lock.json`, `app/src/engine/`, de Node-versie | wat de code laat draaien | ja |
| `app/scripts/loop/bevroren.json` | het bevriezingsbestand (bestaat pas na het bevriezen) | wordt na het bevriezen gecommit |
| `app/scripts/loop/baan-*.ts` | de hypotheses per baan (paragraaf 8) | nee, de hash staat in de logboekregel vóór de run |
| `app/scripts/loop/uitslag/` | per run `<id>.json` (uitslag) en per poging `<id>.poging-<n>.uitvoer.txt` (alle uitvoer) | wordt meegecommit |
| `app/scripts/loop/uitslag-proef/` | hetzelfde voor proefruns (ids P1, P2, ...); nooit in de echte loop | nee |
| `docs/algoritme-loop-logboek.md` | het logboek (bestaat pas na het bevriezen) | groeit alleen |

## Data

De data staat niet in git (`data/` is gitignored) en opnieuw ophalen geeft andere data (het eerste
candle schuift per dag op en Binance laat paren vallen). Daarom is er één vaste kopie buiten de
worktrees: `/home/thom/dev/Kader-loop-data/` (`historie/` 149 bestanden, `holdout/` 353 bestanden,
samen 502, einddatum 2026-11-29). Een worktree komt eraan met

```bash
npx tsx scripts/loop/loop.ts kopieer-data --van /home/thom/dev/Kader-loop-data   # naar <worktree>/data
npx tsx scripts/loop/loop.ts controleer              # data tegen het manifest
npx tsx scripts/loop/loop.ts telling                 # de telling van contract paragraaf 4 (alleen datums)
```

De bronmap is verplicht (`--van` of `KADER_LOOP_DATA`); de code kent geen standaardpad. `kopieer-data`
controleert eerst de bron tegen het manifest, kopieert alleen naar een lege map en controleert daarna
het doel. Elke zelftoets, bevriezing en run controleert de data tegen het manifest vóór het harnas
geladen wordt (het harnas leest bij het importeren al data), en daarna nog twee keer (na het importeren
en na het laden van de sets).

Periode: 2019-11-15 t/m 2026-11-29, 2572 dagen. Hoofdset 143 reeksen (142 bestanden met historie),
holdout 359 reeksen.

**De telling van paragraaf 4** (`telling`, ook in `bevries` en in de zelftoets), op de data van 1 dec
2026 (`/home/thom/dev/Kader-loop-bewijs/fix2/telling.out`):

```
TELLING einddatum 2026-11-29; BTC laatste candle 2026-11-29, candles erna 0
TELLING hoofdset (historie): 148 bestanden, op de einddatum 148, 1 tot 3 dagen ervoor 0, meer dan 3 dagen ervoor 0, leeg 0, met een candle na de einddatum 0
TELLING holdout: 352 bestanden, op de einddatum 234, 1 tot 3 dagen ervoor 0, meer dan 3 dagen ervoor 118, leeg 0, met een candle na de einddatum 0
TELLING holdout: niet-TRADING in _verslag.json 118; gelijk aan de bestanden die meer dan 3 dagen ervoor ophouden: ja
```

Bestanden waarvan de naam met `_` begint (`_fng.json`, `_verslag.json`) tellen nergens mee. De
coinnaam van een holdoutbestand is de bestandsnaam zonder `.json`, vergeleken met `coin` in `bewaard`.
Klopt een van de vier eisen niet (BTC op en niet na de einddatum, 0 op de hoofdset, 0 bestanden 1 tot
3 dagen te vroeg op de holdout, de verzameling gelijk aan het verslag), dan bevriest `bevries` niet.

## Zelftoets

```bash
npx tsx scripts/loop/loop.ts zelftoets               # ongeveer 80 s, exitcode 0 als alles ja is
```

De zelftoets start ZONDER de Node-optie `--disallow-code-generation-from-strings`: een van zijn toetsen
leest de generator uit `meting-algoritme.ts` met `new Function`, en de toetsen van de optie zelf draaien
in een kindproces dat wel met de optie start.

266 controles, elk met `ja` of `nee`; exitcode 1 als er één faalt. Stdout is bij twee runs byte voor byte
gelijk (de rekentijd van zelfcontrole (b) gaat naar stderr). Bewijs (266 van 266 controles ja, exitcode 0):
`/home/thom/dev/Kader-loop-bewijs/fix4/` (`zelftoets-1.*` en `zelftoets-2.*`: stdout, stderr en exitcode van
twee runs) en `/home/thom/dev/Kader-loop-bewijs/verif5/` (de onafhankelijke run van de verifier, `z1.out`,
`z1.err` en `z1.rc`). Op marktdata draaien alleen de kampioen,
Nu, de ijklijnen, haken die exact de kampioen opleveren en de proefuitdager Nu; alles wat nieuw is, is
getoetst op gemaakte reeksen, posities, candles, teksten, tijdelijke git-repo's en kindprocessen, met een
met de hand uitgerekende uitkomst (de som staat in het commentaar).

- Datavastheid; de simulator zonder haken bit voor bit gelijk aan `portefeuille()` (kampioen en Nu,
  hoofdset en holdout, met en zonder delisting -90%: elke keer 2572 van 2572 dagen en alle trades); de
  neutrale haken idem; de Markt van de hoofdset tegen `meting-kansen.ts`; `setUitRuw()` tegen `laadSet()`.
- De uitbreidingen op gemaakte candles; de kluisachtige run (zie "Voor het latere kluisscript").
- De verstoringstoets op vooruitkijken, in twee varianten.
- De generator en de blokbootstrap; elke eis met gelijkheid op de grens; eis f met een buur die bit voor
  bit gelijk is aan het midden; de afronding per soort en alle buren van paragraaf 7; de koppeling in
  `beoordeelUitdager`; de bijdrage van een open positie; de variantcontrole.
- Fix 3: de tabel van paragraaf 7 (H1 tot en met H8 door, vijf afwijkingen geweigerd, waaronder H8 met de
  rem als factor); percentages alleen als fractie in (0, 1]; een gewijzigde voorwaarde met een nieuw getal
  met en zonder instelling; een vast percentage ("8%" is 0,08); het logboek met de nieuwe regels (een goed
  logboek en 23 weigeringen); de rondes van paragraaf 9 op gemaakte logboeken; de afscherming (de omwegen
  van de review); de diep bevroren hypothese; het git-scenario van ronde 1 en de variantronde in een
  tijdelijke repo (zie "Ronde 1 in git, getoetst"); het bevriezen van ingebouwde objecten en de Node-optie
  in kindprocessen; een baanbestand dat `coinVan` importeert; `bevriesTelling` op gemaakte data.
- De zelfcontroles (a) tot en met (d), de reproductie van een uitdagerreeks (Nu) en de telling.

**Ronde 1 in git, getoetst** (een tijdelijke repo buiten de worktree met drie gemaakte baanbestanden en
acht commits vóór de run in de echte volgorde, waarbij `baan-selectie.ts` bij H1, H4, H5, H6 en H7 en
`baan-poort.ts` bij H2 en H8 verandert; alleen `controleerGit`, geen run): een run weigert zolang aan de
top niet alle acht regels staan; elk van de acht ids komt op zijn eigen commit door de controles; een id
op de commit van een ander id weigert; een herhaling op een nakomeling met alleen een pogingbestand gaat
door als poging 2; een nakomeling met een andere wijziging weigert; een pogingbestand in een andere ref
telt mee en een `H2.json` in een andere ref weigert; een werkmap die niet schoon is weigert; na een
codefix is de codefix-commit de eigen commit en weigert de oude; H2v weigert zonder
`VARIANTRONDE-DICHT` en gaat daarna door; een commit die een regel van het logboek wijzigt houdt een run
tegen.

## Bevriezen: de checklist

Een echte bevriezing gebeurt één keer. Daarna verandert `loop.ts`, `beoordeel.ts`, het harnas, het
contract en de data niet meer.

1. **Contract mergen en controleren.** Merge commit `88830d2` (het contract in zijn eindversie) in deze
   branch. Controleer vóór `bevries` dat het gemergde bestand precies die versie is:
   `git diff 88830d2 HEAD -- docs/algoritme-loop-plan.md` is leeg (en `git rev-parse HEAD:docs/algoritme-loop-plan.md`
   is gelijk aan `git rev-parse 88830d2:docs/algoritme-loop-plan.md`). Toon dat het contract geen open
   plek meer heeft: `npx tsx scripts/loop/loop.ts contract` geeft "0 melding(en)".
2. **Zelftoets.** `npx tsx scripts/loop/loop.ts zelftoets` eindigt met exitcode 0; bewaar stdout,
   stderr en de exitcode buiten de repo.
3. **Byte-vergelijking.** Draai de negen onderdelen van "Byte-identiteit" hieronder op HEAD en vergelijk
   met `cmp` tegen `/home/thom/dev/Kader-loop-bewijs/basis/`: 18 van 18 gelijk.
4. **Werkmap schoon, op de looptak.** `git status --porcelain` is leeg; HEAD staat op de tak waarop de
   loop zal lopen (de looptak, de TOP), niet los. Onder `app/scripts` en `app/src` staan geen genegeerde,
   uitgezonderde of als ongewijzigd gemarkeerde bestanden (`bevries` controleert dat). Vanaf nu geldt de
   regel "de looptak wordt nooit herschreven" (zie "Wat nooit mag").
5. **Bevriezen.** `npx tsx scripts/loop/loop.ts bevries`. Het schrijft
   `app/scripts/loop/bevroren.json` (versie 3, met `tak` = de naam van de looptak; weigert als het al
   bestaat) en print aan het einde het blok voor het logboek. Bewaar de uitvoer en een kopie van
   `bevroren.json` buiten de repo: `bevries` maakt het bestand niet opnieuw (het weigert als het bestaat, en
   een nieuw bestand kreeg een andere `gemaakt` en dus een andere SHA-256). De regel `BEVROREN` noemt als
   `commit` de HEAD van vóór de commit die `bevroren.json` toevoegt (`bevries` leest `git rev-parse HEAD`
   op het moment van bevriezen); dat is de commit waarop je nu staat, dus maak tussen `bevries` en de
   bevriezingscommit geen andere commit.
6. **Het logboek opstellen en de bevriezingscommit toetsen.** Het logboek wordt in DEZELFDE commit als
   `bevroren.json` aangemaakt (de code laat ook een logboekcommit direct erna toe, want het logboek wordt
   gecontroleerd vanaf de bevriezingscommit; deze handleiding schrijft één commit voor). Volg het recept
   "Een logboekcommit maken en toetsen" hieronder, in een wegwerpkloon: kopieer `bevroren.json` erheen,
   maak het logboek met het sjabloon hieronder (alleen titel, de zin dat het alleen onderaan groeit, en het blok
   Bevriezing met het blok dat `bevries` printte, vanaf de regel `BEVROREN`), controleer dat precies één regel
   in het logboek met een sleutelwoord begint (`BEVROREN`), commit "bevriezing" en draai
   `controleer-run`. Pas na de verwachte uitkomst komt dezelfde commit op de echte top.
7. **Controle op de echte top.** In de werkmap van de looptak: `git status --porcelain` is leeg,
   `git hash-object app/scripts/loop/bevroren.json` is gelijk aan die van de bewaarde kopie, en
   `git diff --numstat HEAD~1 HEAD` toont voor het logboek nul verwijderde regels. Draai daar nog
   één keer `controleer-run` (zelfde verwachte uitkomst als in de kloon). Elke run controleert verder
   mechanisch dat het logboek sinds de bevriezing alleen groeit (zie "Een run").

Een echte bevriezing weigert als het pad niet `app/scripts/loop/bevroren.json` is, als het bestand al
bestaat, als HEAD los staat, als de werkmap niet schoon is, als er verborgen bestanden onder
`app/scripts` of `app/src` staan, als een bestand onder `app/src/engine` afwijkt van HEAD, als het contract
een open plek heeft, of als de telling van paragraaf 4 niet klopt. In deze worktree heeft het contract, vóór
het mergen van `88830d2`, nog de oude versie, dus `bevries` weigert hier en laat geen `bevroren.json` achter (getoond:
`/home/thom/dev/Kader-loop-bewijs/fix3/bevries-echt.out`).

Een proefbevriezing (`bevries --proef --uit <map>`) slaat de weigering bij een niet-schone werkmap en
een open contract over en moet naar een map buiten de repo. Ook zij legt de tak vast.

Het bevriezingsbestand (versie 3) bevat: `soort` (`echt` of `proef`), de commit, de looptak (`tak`), of
de werkmap schoon was, de Node-versie, de git-blobhashes VAN DE BESTANDEN OP SCHIJF (`git hash-object`)
van `app/package-lock.json`, `meting-algoritme.ts`, `meting-kansen.ts`, het contract, `beoordeel.ts`,
`loop.ts`, `data-manifest.json`, `app/tsconfig.json` en `app/package.json`, de tree-hash van
`app/src/engine` (alleen als elk bestand op schijf gelijk is aan HEAD) en de blobhash van elk bestand
daaronder, de SHA-256 van het manifest, de einddatum, de bestanden per einddag, de telling van paragraaf
4, de datums en zeven dagreeksen met elk een SHA-256 over de exacte doubles: de kampioen op de hoofdset
en de holdout, elk met en zonder delisting -90%, BTC houden, BTC boven EMA200 en Nu op de hoofdset.

`soort` en `tak` zitten in de SHA-256 van het bestand en die SHA-256 staat in het logboek: een met de
hand omgezette proefbevriezing of tak past niet meer bij de regel `BEVROREN`. Een echte run vraagt
bovendien dat het bestand op `app/scripts/loop/bevroren.json` staat en zo in HEAD gecommit is, dat
`werkmapSchoon` waar was en dat de commit van de bevriezing een voorouder van HEAD en van de top is.

## Het logboek

`docs/algoritme-loop-logboek.md` groeit alleen, en alleen ONDERAAN. Dat is geen stijlregel maar wat
`controleerGit` mechanisch eist: het logboek in HEAD en in elke commit van `<bevriezing>..<top>` die het
logboek raakt, moet een tekstprefix zijn van het logboek aan de top. Eén regel die ergens in het midden
wordt ingevoegd (ook onder een kop die er al staat), of één gewijzigde of verwijderde regel, maakt
alle eerdere versies tot geen prefix meer van de top, en dan weigert elke latere run en elke reproductie,
voorgoed. De regels:

1. Het logboek is strikt chronologisch. Elke toevoeging komt onderaan, na de laatste regel van het bestand,
   nooit tussen bestaande regels. Het bestand eindigt altijd met een regeleinde en een toevoeging begint
   op een nieuwe regel, anders verandert de laatste regel van de vorige versie.
2. Elke inzending krijgt een eigen kop met de baan erin, zodat het contract (paragraaf 8: een eigen kop per
   baan) gedekt is zonder koppen vooraf aan te maken. Voorbeelden van koppen:
   `### H2 (baan poort), commit vóór de run`, `### H2 (baan poort), commit na de run`,
   `### H2 (baan poort), codefix`, `### H2 (baan poort), zonder uitslagbestand`,
   `### H2v (baan poort), commit vóór de run`, `### Variantronde, geen variant voor H1`,
   `### Variantronde, dicht`. Een kop begint met `#` en wordt dus niet als regel gelezen.
3. Bij het bevriezen bevat het logboek alleen: de titel, de zin dat het alleen onderaan groeit, en het
   blok Bevriezing met de regel `BEVROREN ...` en de rest van het blok dat `bevries` print. Geen koppen
   per baan, geen kop Variantronde, geen voorbeeldregels.
4. Elke commit die het logboek raakt wordt eerst in een wegwerpkloon gemaakt en getoetst (zie
   "Een logboekcommit maken en toetsen"). Er is bewust geen correctieroute.
5. Het logboek wordt nooit herschreven (zie "Wat nooit mag").

### Vorm van de logboekregels

Het script leest uit het logboek alleen regels die aan het BEGIN van de regel (kolom 1) met een van de
zes sleutelwoorden beginnen: `BEVROREN`, `VOOR-RUN`, `CODEFIX`, `ZONDER-UITSLAG`, `GEEN-VARIANT`,
`VARIANTRONDE-DICHT` (`leesLogboek`, de tests `^BEVROREN\b` enzovoort in `loop.ts` regel 1281 tot en met
1300; een afsluitende `\r` valt weg). Zo'n regel moet precies in de vorm staan, velden met één spatie
ertussen; een regel die met zo'n woord begint maar niet in de vorm staat, is een fout die blijft. Een regel
die niet in kolom 1 met het woord begint wordt NIET gelezen: ook niet met vier spaties ervoor, met `> ` ervoor
of als lijstpunt. Daarom staan de voorbeelden hieronder met een `> ` ervoor. **Neem ze niet letterlijk over
in het logboek**: een echte regel schrijf je zonder `> ` en met echte waarden, en alleen op het moment
dat hij hoort (zie de tabel met fouten). Tijdelijke plaatshouders als `<id>` in een echte regel zijn
een vormfout.

```
> BEVROREN sha256=<64 hex> commit=<40 hex> tak=<naam van de looptak>
> VOOR-RUN id=<id> K=<geheel getal> baan=<poort|uitstap|selectie> baanhash=<40 hex>
> CODEFIX id=<id> K=<geheel getal> baan=<poort|uitstap|selectie> baanhash=<40 hex>
> ZONDER-UITSLAG id=<id>
> GEEN-VARIANT id=<Hn>
> VARIANTRONDE-DICHT
```

`baanhash` is `git hash-object app/scripts/loop/baan-<baan>.ts` van het baanbestand in die commit.
De regel `BEVROREN` is de regel die `bevries` print (kopieer hem uit de uitvoer, niet uit dit voorbeeld).
`ZONDER-UITSLAG` zet de integrator voor een run die als run telt zonder uitslagbestand (hij printte een
uitslaggetal, of hij had na drie technisch mislukte pogingen nog geen uitslagbestand; paragraaf 6 en 9):
verworpen, elke eis nee, geen variant. Dat geldt ook voor een variant (`H2v`). `GEEN-VARIANT` en
`VARIANTRONDE-DICHT` horen bij de variantronde (paragraaf 9 punt 3). Begin ook in lopende tekst geen regel met
een van de zes woorden (ook niet met een koppelteken erachter: `\b` laat `VOOR-RUN-test` door als begin
van een regel).

Een voorbeeld van de inhoud van een inzending vóór de run (de echte regel `VOOR-RUN` komt zonder `> `
en met echte waarden onderaan de inzending; de waarden hieronder zijn alleen een illustratie van de volgorde):

```
> ### H2 (baan poort), commit vóór de run
>
> - Hypothese in één zin: ...
> - Mechanisme: ...
> - Verwachting (richting en grootte): ...
> - Instellingen met buren: marge 3% (2% en 4%); gemiddelden 50/100/200 (35/70/140 en 70/140/280); ten minste 2 van de 3 (1 en 3)
> - K: 42
> - de regel VOOR-RUN (zonder `> `, met de echte baanhash) als laatste regel van de inzending
```

Een inzending na de run (`### H2 (baan poort), commit na de run`) bevat: a: ja/nee met het getal (a-K,
a-0,05, aantal); b tot en met i: ja/nee met het getal; de uitkomst (verworpen, kandidaat of bewezen) en het
besluit. Een eis zonder uitkomst in het uitslagbestand telt als nee. Deze inzending bevat geen regel met een
sleutelwoord.

### Fouten in het logboek en of ze te herstellen zijn

Het logboek wordt NOOIT gecorrigeerd: het groeit alleen, dus een verkeerde regel blijft staan. Wat dat voor
elke soort fout betekent (nagegaan in `controleerLogboek`, `rondeFouten` en `controleerGit`):

| fout | wat er gebeurt | te herstellen? |
|---|---|---|
| een verkeerde `K` in een regel `VOOR-RUN` (H1 tot en met H8: `K` is 40 + n; varianten 49, 50, ... zonder gat) | `controleerLogboek` geeft een fout voor elke latere run en reproductie, ook van andere ids; een `CODEFIX` met een andere `K` geeft een eigen fout | nee, de loop is geblokkeerd |
| een ongeldig id (geen H1 tot en met H8, H1v tot en met H8v of proef-id), of een geldig maar verkeerd id (dan volgt bijna altijd een `K`- of volgordefout) | fout voor elke latere run | nee |
| een tweede regel `VOOR-RUN` voor hetzelfde id, of dezelfde `K` voor twee ids | fout voor elke latere run | nee |
| een regel in de verkeerde volgorde: H3 vóór H2, `BEVROREN` na een `VOOR-RUN`, een variant vóór alle acht, `CODEFIX` of `ZONDER-UITSLAG` vóór de `VOOR-RUN` van dat id | fout voor elke latere run | nee |
| een regel met een sleutelwoord die niet in de vorm staat (ook een plaatshouder uit een voorbeeld) | `leesLogboek` meldt een vormfout voor elke latere run | nee |
| een regel `BEVROREN` die niet past bij `bevroren.json` (SHA-256, commit of tak) | elke run weigert; een nieuwe bevriezing kan niet (`bevries` weigert als het bestand bestaat) | nee |
| `GEEN-VARIANT` voor H6, voor een id buiten H1 tot en met H8, een tweede keer voor hetzelfde id, of vóór alle acht regels `VOOR-RUN` | `controleerLogboek`: fout voor elke latere run | nee |
| `GEEN-VARIANT` voor een hypothese met uitkomst kandidaat, bewezen of gemeten | `rondeFouten` weigert elke variant (H1v tot en met H8v); de runs van H1 tot en met H8 niet | nee, de variantronde is dan geblokkeerd |
| een regel `VOOR-RUN` voor een variant van een id met `ZONDER-UITSLAG` zonder uitslagbestand, of van een id met uitkomst kandidaat, bewezen of gemeten | `rondeFouten` weigert elke variant (H1v tot en met H8v), ook die van andere ids, met "<h> heeft een regel ZONDER-UITSLAG en geen uitslagbestand: deze run is verworpen en krijgt geen variant, ..." of "<h> heeft uitkomst <u> en krijgt geen variant en geen regel GEEN-VARIANT ..."; de runs van H1 tot en met H8 niet | nee, de variantronde is dan geblokkeerd |
| `ZONDER-UITSLAG` voor een id dat (later) toch een uitslagbestand heeft | de rondes volgen het bestand: is de uitkomst verworpen, dan is alsnog precies één van een variant of `GEEN-VARIANT` nodig; bij kandidaat, bewezen of gemeten mag het id geen van beide hebben. Het id zelf draait niet meer (`rondeFouten`, en "bestaat al") | hangt af van de uitkomst; de enige echte bescherming is vooraf: schrijf `ZONDER-UITSLAG` alleen als er in geen enkele ref een `<id>.json` staat. Ga dat na met `git log --all --name-only -- app/scripts/loop/uitslag/<id>.json`: de uitvoer moet leeg zijn |
| `VARIANTRONDE-DICHT` te vroeg (een variant of `GEEN-VARIANT` die er nog niet is, of een variant die er daarna alsnog komt) | wat nog ontbreekt kan niet meer worden toegevoegd (een variant of `GEEN-VARIANT` na de regel is een fout voor elke run), en `rondeFouten` mist dan een van de twee | nee |
| een invoeging in het midden, of een gewijzigde of verwijderde regel | het logboek in een eerdere commit is geen prefix meer van de top | nee, voor elke latere run en elke reproductie |
| een verkeerde `baanhash` in `VOOR-RUN` of `CODEFIX` | alleen dat id draait niet (de hash van het baanbestand op schijf wijkt af) | ja, alleen dat id: een nieuwe regel `CODEFIX` met dezelfde `K` en baan en de juiste hash; die commit is dan de eigen commit van het id (zie "Een codefix"). Het contract kent een codefix alleen na een mislukte poging (paragraaf 6): zeg in de kop dat het een herstel van een baanhash is en meld het aan Thom |
| `ZONDER-UITSLAG` voor het verkeerde id (een geldig id met een eerdere `VOOR-RUN`) | dat id draait nooit meer (`rondeFouten`) en telt in de variantronde als verworpen zonder uitslagbestand, zonder variant; het script geeft hier GEEN fout, dus de toets in de kloon ziet het NIET | nee: de integrator controleert het id met de hand vóór de commit |

Een bijzonder geval: `ZONDER-UITSLAG` voor H6. Sinds fix 4 laat dat de variantronde niet meer vastlopen:
een id met `ZONDER-UITSLAG` en zonder uitslagbestand krijgt geen variant en heeft geen `GEEN-VARIANT`
nodig, dus `rondeFouten` eist voor H6 niets (een `GEEN-VARIANT` voor H6 blijft een fout in
`controleerLogboek`, een `VOOR-RUN` voor H6v een fout in `rondeFouten`). De varianten van de andere
hypotheses kunnen dan gewoon draaien.

### Een logboekcommit maken en toetsen

Dit is verplicht voor ELKE commit die het logboek raakt: de bevriezingscommit, elke commit vóór de run,
elke commit na de run, `CODEFIX`, `ZONDER-UITSLAG`, `GEEN-VARIANT`, de varianten en `VARIANTRONDE-DICHT`.
De commit wordt eerst in een wegwerpkloon gemaakt en getoetst; pas daarna komt dezelfde commit op de echte top.

1. Een kloon buiten alle worktrees, uit de repo: de hoofdmap of een worktree ervan (dezelfde
   objectenopslag en dezelfde takken, dus het maakt niet uit welke):
   `KLOON=$(mktemp -d) && git clone <repo> "$KLOON/repo" && cd "$KLOON/repo"`, met voor `<repo>`
   bijvoorbeeld `/home/thom/dev/Kader` of de worktree van de looptak.
2. `git checkout <looptak>`. Een kloon heeft alleen de tak van de bron als lokale tak; de controle leest
   `refs/heads/<looptak>`, dus de top moet daar een lokale tak zijn (`git checkout` maakt hem uit
   `origin/<looptak>`). Controleer met `git rev-parse HEAD` dat de kloon dezelfde HEAD heeft als de echte top.
3. `cd app && npm ci --ignore-scripts` (een echte map `node_modules`; met dezelfde Node-versie als bij de bevriezing).
4. De commit in de kloon maken (het baanbestand en/of het logboek, onderaan aangevuld). Na de
   bevriezing: kopieer eerst `app/scripts/loop/bevroren.json` uit de echte werkmap naar de kloon.
5. In `app/` van de kloon: `node --disallow-code-generation-from-strings --import tsx scripts/loop/loop.ts controleer-run <baan> <id>`,
   met een id waarvan de foutmeldingen tellen (zie de tabel hieronder). `controleer-run` laadt geen
   marktdata en schrijft niets. De controle eist dat HEAD de eigen commit van het id is (of een nakomeling
   met alleen pogingbestanden van dat id). Staat de nieuwe commit bovenop de eigen commit van het id, wat
   bij elke commit na de run, `ZONDER-UITSLAG` en `GEEN-VARIANT` zo is (en bij elke variant waarna nog een commit komt),
   dan is HEAD op de top een nakomeling met andere wijzigingen en geeft `controleerGit` altijd de melding
   "HEAD is een nakomeling van de eigen commit van <id> (<hash>) met andere wijzigingen dan uitvoerbestanden
   van <id>: <bestanden>", vaak plus een melding over de baanhash. Toets dan eerst
   `git checkout --detach <eigen commit van het id>` (de top wordt gelezen uit `refs/heads/<looptak>`, dus de
   nieuwe commit blijft de top terwijl HEAD op de eigen commit staat), draai daar `controleer-run`, en ga
   daarna terug met `git checkout <looptak>`. De tabel zegt per soort commit wat er verwacht wordt.
   Een proefid (P1, P2, ...) heeft extra vlaggen, zie "Proefrun".
6. Pas als dat de verwachte uitkomst geeft komt dezelfde commit op de echte top: in de werkmap van de
   looptak `git fetch "$KLOON/repo" <looptak>` en `git merge --ff-only FETCH_HEAD`. Dat is dezelfde commit
   (dezelfde hash) en herschrijft niets. (Een `git cherry-pick` van de commit uit de kloon mag ook, maar maakt
   een nieuwe commit; kies één van de twee en toets na afloop in de echte werkmap nog eens met `controleer-run`.)
   Mislukt `--ff-only` omdat de top intussen verder is dan de kloon: doe GEEN gewone merge en GEEN rebase.
   Zet de kloon gelijk met de top (kloon opnieuw maken, of in de kloon `git fetch <echte werkmap> <looptak>`
   en `git reset --hard FETCH_HEAD`, IN DE KLOON, nooit op de echte tak), maak de commit opnieuw en toets
   opnieuw.
   Bij de bevriezingscommit staan `bevroren.json` en het logboek niet in de echte werkmap (zie de checklist
   "Bevriezen": haal `bevroren.json` weg uit de echte werkmap vóór de `merge`, want een niet-gevolgd bestand
   met dezelfde naam laat de `merge` mislukken, en controleer erna dat zijn hash gelijk is aan de bewaarde kopie).
7. Gooi de kloon weg (`rm -rf "$KLOON"`). Een kloon mag een paar opeenvolgende commits blijven leven, zolang je
   hem na elke stap gelijk houdt aan de echte top met `git fetch origin <looptak>` en `git merge --ff-only FETCH_HEAD`.

**In een wegwerpkloon draait ALLEEN `controleer-run`.** Nooit `kopieer-data`, `bevries`, `run` of `reproduceer`:
een kloon met een eigen bevriezing en een eigen logboek kan een niet-vastgelegde regel op marktdata
draaien zonder dat het script het ziet, en dat verbiedt contract paragraaf 6. (De proefbevriezing en de
proefrun met de vaste proefuitdagers uit "Proefrun" blijven toegestaan als oefening vóór de echte bevriezing.)

Wat `controleer-run` in de kloon moet geven:

| na deze commit | commando | verwachte uitkomst |
|---|---|---|
| alleen de bevriezing | `controleer-run poort H2` (een willekeurig geldig id) | geweigerd met precies één logboekmelding: "logboek: het logboek aan de top heeft geen regel VOOR-RUN voor H2". De logboekfouten komen vóór die melding, dus elke regel "logboek aan de top: ..." is een fout in de bevriezingscommit |
| een commit vóór de run in ronde 1, nog niet de achtste | `controleer-run <baan> <id>` van de nieuwe regel | geweigerd met precies één melding: "ronde: aan de top staat nog geen regel VOOR-RUN voor ..." (de ids die nog moeten komen) |
| de achtste commit vóór de run | voor elk van H1 tot en met H8: eerst `git checkout --detach <eigen commit van het id>`, dan `controleer-run <baan> <id>`; daarna `git checkout <looptak>` | "Controles vooraf van <id>: ja" voor alle acht |
| een commit na de run (uitslag, logboektekst) | eerst `git checkout --detach <eigen commit van het id>`, dan `controleer-run <baan> <id>`. Voor een id dat nog moet draaien (zijn eigen commit staat vóór de nieuwe commit); is er geen meer, voor hetzelfde id als de run. Daarna `git checkout <looptak>` | voor een id dat nog moet draaien: "Controles vooraf van <id>: ja", dus geen enkele melding. Voor hetzelfde id als de run: alleen de melding "<id>.json bestaat al (op schijf of in een ref): deze run is gedaan en definitief" (daarbij hoort GEEN melding "logboek aan de top: ...", "ronde: ..." of over een nakomeling of de baanhash). Slaagde de run pas in poging 3, dan komt er ook de melding "<id> heeft al 3 technisch mislukte pogingen. ..." bij (het uitvoerbestand van de geslaagde poging telt mee) |
| `ZONDER-UITSLAG id=<id>` | eerst `git checkout --detach <eigen commit van het id>`, dan `controleer-run <baan> <id>`; daarna `git checkout <looptak>` | alleen "ronde: <id> heeft een regel ZONDER-UITSLAG: deze run telt al als run zonder uitslagbestand (paragraaf 9)". Waren er al drie uitvoerbestanden van het id, dan komt er ook de melding "<id> heeft al 3 technisch mislukte pogingen. Volgens contract paragraaf 9 telt deze run als run zonder uitslagbestand: verworpen, elke eis nee, geen variant. Zet de regel ZONDER-UITSLAG id=<id> in het logboek." bij. Dit bevestigt de vorm en de volgorde, NIET dat het het juiste id is: controleer dat met de hand. Komt er ook de melding "<id>.json bestaat al (op schijf of in een ref): ..." bij, dan heeft het id een uitslagbestand en hoort er geen `ZONDER-UITSLAG` voor |
| een variant (`VOOR-RUN` voor `<id>v`), de nieuwe commit is de top | `controleer-run <baan> <id>v` (HEAD is de eigen commit van de variant, dus zonder `--detach`). Staat er na de variant al een andere commit, dan eerst `git checkout --detach <eigen commit van de variant>` | geen melding "logboek aan de top: ...". Goed zijn alleen deze rondemeldingen: "ronde: <h> is verworpen en heeft geen regel VOOR-RUN voor <h>v en geen regel GEEN-VARIANT; de variantronde legt voor elke verworpen hypothese precies één van beide vast (paragraaf 9 punt 3)" voor ids <h> die NOG KOMEN, en "ronde: aan de top staat geen regel VARIANTRONDE-DICHT; de variantronde wordt eerst helemaal vastgelegd, dan pas draait de eerste variant (paragraaf 9 punt 3)". Elke andere rondemelding betekent: niet op de top zetten. Voorbeelden: "... heeft nog geen definitieve uitslag", "er zijn N mogelijke finalisten", "<h> heeft een regel ZONDER-UITSLAG en geen uitslagbestand: ...", "<h> heeft uitkomst <u> en krijgt geen variant ...", "... zowel een variant als GEEN-VARIANT" en "op de commit vóór de run van <id>v had ... nog geen definitieve uitslag" |
| `GEEN-VARIANT id=<Hn>` | als er al een variant staat: eerst `git checkout --detach <eigen commit van die variant>`, dan `controleer-run <baan> <id>v`; daarna `git checkout <looptak>`. De nieuwe regel staat dan op de top, voorbij HEAD | idem als bij een variant: alleen rondemeldingen over wat nog moet komen (de melding "... is verworpen en heeft geen regel VOOR-RUN voor <h>v en geen regel GEEN-VARIANT; ..." voor ids die nog komen) en het ontbrekende `VARIANTRONDE-DICHT`. Het id waarvoor de regel net kwam hoort niet meer in die lijst. Staat er nog geen enkele variant, dan ziet de toets de rondefouten niet (zonder eigen regel stopt `controleer-run` bij "logboek: het logboek aan de top heeft geen regel VOOR-RUN voor <id>v" vóór de rondecontrole, en `<id>v` mag dan elke id van de vorm H1v tot en met H8v zijn): toets dan alleen dat er geen melding is die met "logboek aan de top:" begint, en controleer de rondes met de hand: elke hypothese met een uitslagbestand met uitkomst verworpen heeft precies één van een regel `VOOR-RUN` voor haar variant en `GEEN-VARIANT`; een hypothese met uitkomst kandidaat, bewezen of gemeten heeft geen van beide; een id met `ZONDER-UITSLAG` zonder uitslagbestand heeft geen variant (en volgens deze handleiding `GEEN-VARIANT`, behalve H6); voor H6 nooit `GEEN-VARIANT` (zie "De variantronde en de finalisten") |
| `VARIANTRONDE-DICHT` | voor ELKE variant: `git checkout --detach <eigen commit van de variant>`, dan `controleer-run <baan> <id>v`; daarna `git checkout <looptak>` | "Controles vooraf van <id>v: ja" voor elke variant. Dit toont ook dat de ouder een uitslagbestand heeft (de variantcontrole weigert anders) |

Draai `controleer-run` altijd met de Node-optie: zonder voegt het een melding over codegeneratie uit tekst toe
aan elke uitkomst, en dan zijn de verwachte uitkomsten hierboven niet meer te herkennen.

### Wat nooit mag

- **De looptak niet herschrijven**: geen `git reset`, `git rebase`, `git commit --amend` of force-push op de
  looptak, en geen run-worktree weggooien voordat zijn commits (de uitslagcommit, een pogingcommit) op de top
  staan. De pogingenteller en "bestaat al" tellen over refs (`git log --all`); een herschreven tak wist dat spoor, en een
  weggegooide commit met een pogingbestand telt dan niet meer mee.
- Het pushen van de looptak naar origin na elke stap, met een beveiliging tegen force-push op GitHub, maakt deze
  regel hard. Pushen gebeurt alleen met akkoord van Thom (de eigenaar); tot dan is de regel een discipline
  van de integrator, zonder dat het script hem afdwingt.
- Eén run per id tegelijk: twee runs van hetzelfde id in twee worktrees zien elkaars poging niet (het
  uitvoerbestand van de ene is nog niet gecommit). Runs van verschillende ids mogen wel tegelijk.

### Wat het script op het logboek controleert

Op het logboek AAN DE TOP (een fout ergens houdt elke run tegen):

- precies één regel `BEVROREN`, vóór elke regel `VOOR-RUN` of `CODEFIX`, met de SHA-256 van het
  bevriezingsbestand, zijn commit en zijn tak;
- elk id heeft hoogstens één regel `VOOR-RUN`; geen twee ids met dezelfde `K`;
- H1 tot en met H8 hebben `K` = 41 tot en met 48 (Hn heeft `K` = 40 + n) en staan in die volgorde;
- varianten (H1v tot en met H8v) staan na de regels van alle acht, in de volgorde H1v tot en met H8v,
  met `K` = 49, 50, ... zonder gat;
- een `CODEFIX` staat na de `VOOR-RUN` van hetzelfde id, met dezelfde `K` en baan;
- een `ZONDER-UITSLAG` staat na de `VOOR-RUN` van dat id, hoogstens één per id;
- een `GEEN-VARIANT` alleen voor H1 tot en met H8 (niet H6), hoogstens één per id, na alle acht regels
  `VOOR-RUN`, en niet samen met een variant van hetzelfde id;
- hoogstens één `VARIANTRONDE-DICHT`, na alle acht regels `VOOR-RUN` en na elke variant en elke
  `GEEN-VARIANT`.

En voor een run (de rondes van paragraaf 9, aan de top):

- **H1 tot en met H8**: alle acht regels `VOOR-RUN` staan er; het id heeft geen `ZONDER-UITSLAG`.
- **Een variant**: elk van de acht heeft aan de top een uitslagbestand `uitslag/<Hn>.json` of een regel
  `ZONDER-UITSLAG`; er zijn minder dan twee mogelijke finalisten (uitkomst kandidaat of bewezen, H6 en H5
  niet meegeteld); elke verworpen hypothese met uitslagbestand (uitkomst verworpen) heeft precies één van
  een regel `VOOR-RUN` voor haar variant of `GEEN-VARIANT`; een id met `ZONDER-UITSLAG` zonder
  uitslagbestand heeft geen variant (`GEEN-VARIANT` mag, behalve voor H6, maar hoeft niet); een hypothese
  met een andere uitkomst geen van beide; `VARIANTRONDE-DICHT` staat er; en in de eigen commit van de variant
  hadden alle acht al een uitslagbestand (of een eerdere `ZONDER-UITSLAG`). De code telt alleen H5 en H6 niet
  mee bij de stop na ronde 1 (zie "De variantronde en de finalisten" voor de keuze van de finalisten).

**Sjabloon van het logboek bij het bevriezen** (het logboek wordt bij het bevriezen aangemaakt, niet eerder;
het bevat NIETS anders dan dit, en geen enkele regel met een van de zes sleutelwoorden behalve de regel
`BEVROREN` uit het blok van `bevries`):

````markdown
# Logboek van de verbeterloop

Alleen toevoegen, en alleen onderaan: een commit wijzigt of verwijdert geen bestaande regel en voegt niets
tussen bestaande regels in (`git diff --numstat` toont nul verwijderde regels).

## Bevriezing

```
<het blok dat bevries print, vanaf de regel BEVROREN tot en met de laatste regel>
```
````

Elke latere inzending komt onderaan, met een eigen kop met de baan erin (zie de regels bovenaan).

## Een run: de checklist

Begrippen. De **eigen commit** van een id is de commit die de laatste regel `VOOR-RUN` of `CODEFIX` voor
dat id aan het logboek toevoegde (het script vindt hem met `git blame` op het logboek aan de top). De
**top** is de looptak die bij het bevriezen is vastgelegd (`tak` in `bevroren.json` en in de regel
`BEVROREN`); het script leest het logboek van de top met `git show <tak>:docs/algoritme-loop-logboek.md`.
Een run draait altijd in een eigen worktree op zijn eigen commit (contract paragraaf 6): een latere commit
in hetzelfde baanbestand heeft een andere baanhash.

Een run, een controle vooraf en een reproductie starten met codegeneratie uit tekst uitgeschakeld (de
Node-optie, zie "De afscherming"); zonder de optie weigeren ze:

```bash
node --disallow-code-generation-from-strings --import tsx scripts/loop/loop.ts <commando> ...
```

1. **Het baanbestand schrijven.** De baan zet de hypothese in haar baanbestand (de uitleg staat bovenin
   elk baanbestand). Elke getalsinstelling draagt haar soort (`aantal`, `procent` of `factor`) en de
   buren precies op 0,7x en 1,4x afgerond zoals eis f; een percentage staat als fractie in (0, 1]. Een
   hypothese H1 tot en met H8 heeft precies de instellingen van `PARAGRAAF7` in `beoordeel.ts` (namen,
   soort, midden, buren). `controle` staat alleen bij H6.
2. **Alleen op zelfgemaakte candles toetsen.** Nooit een regel, een deel ervan, een buur of een proef op
   marktdata (contract paragraaf 6). Gebruik gemaakte candles en reken de uitkomst met de hand uit.
3. **De handmatige controle van het baanbestand (verplicht).** De afscherming van het script is
   mechanisch (zie "De afscherming") maar sluit niet elke omweg uit; de integrator leest het
   baanbestand regel voor regel en vinkt af:
   - alleen namen uit `TOEGESTAAN_UIT_LOOP`;
   - geen toestand tussen runs;
   - niets naar het scherm;
   - een regel leest alleen via de Blik;
   - elk doel van een toewijzing (`=`, `+=`, `++`, `delete`, ...) is gedeclareerd met `const` of `let` in
     dezelfde functie of in een omsluitende functie. De automatische controle accepteert een naam die in
     ELKE functie van het bestand gedeclareerd is; een naam die alleen in een ANDERE functie gedeclareerd
     is komt dus langs de controle en is in de niet-strikte stand een globale variabele: toestand
     tussen de simulaties van één run;
   - geen toewijzing aan een eigenschap van een functie, ook niet via een alias (`const a = hulp; a.n = ...`):
     de automatische controle ziet alleen functies op het hoogste niveau bij naam;
   - de regel gebruikt elke instelling uit haar waardenobject, en geen vast getal in de plaats daarvan;
   - de regel is letterlijk de regel-alinea van contract paragraaf 7, niets meer en niets minder;
   - geen toestand die van de ene simulatie naar de volgende kan overlopen: de regel wordt voor het
     midden, de buren, de holdout, de delisting en de herruns van eis d(2) telkens opnieuw aangeroepen;
   - de poort van een baanbestand gebruikt voor de breedte alleen `bl.breedteStijgt()`.
4. **De commit vóór de run, op de top (eerst in de kloon).** Onderaan het logboek, onder een eigen kop
   `### <id> (baan <baan>), commit vóór de run`: id, de hypothese in één zin, mechanisme, verwachte richting
   en grootte, instellingen met buren, `K` (bij een variant de drie aftekeningen), en als laatste de echte
   regel `VOOR-RUN id=... K=... baan=... baanhash=...` (zie "Vorm van de logboekregels") met
   `git hash-object app/scripts/loop/baan-<baan>.ts`. Commit het baanbestand en het logboek samen. Maak
   en toets die commit eerst in een wegwerpkloon ("Een logboekcommit maken en toetsen") en zet hem pas
   daarna op de looptak. Die commit is de eigen commit van het id.
   **Ronde 1: eerst alle acht commits vóór de run (H1 tot en met H8, `K` 41 tot en met 48, in die
   volgorde), dan pas de eerste run.** Het script weigert een run van H1 tot en met H8 zolang aan de top
   niet alle acht regels staan. H1, H4, H5, H6 en H7 delen `baan-selectie.ts`, H2 en H8 delen
   `baan-poort.ts`: na de acht commits staat elk id in zijn eigen commit met zijn eigen baanhash. Elke
   commit voegt alleen onderaan toe; er zijn geen koppen per baan vooraf.
5. **De controle vooraf (voor de integrator).** In de kloon (stap 4) en daarna in de run-worktree (stap 6):
   `node --disallow-code-generation-from-strings --import tsx scripts/loop/loop.ts controleer-run <baan> <id>`
   doet alle controles van de run die geen marktdata nodig hebben, laadt geen marktdata en schrijft
   niets. Een weigering hier of in de run zelf vóór het uitvoerbestand kost geen poging. Het kan ook
   vóór het uitgeven van K, met de regel in een wegwerpkloon.
6. **De run in een eigen worktree op de eigen commit** (een run per id tegelijk; verschillende ids mogen
   tegelijk in verschillende worktrees):

   ```bash
   git worktree add --detach ../Kader-run-H2 <eigen commit van H2>
   cd ../Kader-run-H2/app
   npm ci --ignore-scripts                     # een echte map node_modules (een symlink is niet genegeerd)
   npx tsx scripts/loop/loop.ts kopieer-data --van /home/thom/dev/Kader-loop-data
   npx tsx scripts/loop/loop.ts controleer     # moet "502 van 502" melden; pas dan verder
   node --version                              # moet de Node-versie van de bevriezing zijn
   node --disallow-code-generation-from-strings --import tsx scripts/loop/loop.ts controleer-run poort H2
   node --disallow-code-generation-from-strings --import tsx scripts/loop/loop.ts run poort H2
   ```

   De data wordt pas tegen het manifest gecontroleerd nadat het uitvoerbestand van de poging is geopend:
   een ontbrekende of verkeerde map `data/` kost dus een poging. Doe `kopieer-data` en `controleer`
   daarom altijd vóór de run, en ga alleen verder bij "502 van 502 gelijk aan het manifest".
   De run schrijft `scripts/loop/uitslag/H2.poging-<n>.uitvoer.txt` en, als hij slaagt,
   `scripts/loop/uitslag/H2.json`. De looptak hoeft daarvoor niet uitgecheckt te zijn: de run-worktree
   deelt de refs van de repo, dus `<tak>` is daar de top.
7. **De commit na de run.** In de run-worktree:
   `git add scripts/loop/uitslag/H2.json scripts/loop/uitslag/H2.poging-*.uitvoer.txt && git commit -m "H2 uitslag"`.
   Breng die commit naar de top: in de gewone worktree op de looptak `git cherry-pick -x <die commit>`
   (de commit raakt alleen bestanden onder `uitslag/`, dus er is geen conflict). Kopiëren en op de top
   committen mag ook, maar dan zijn de bestanden byte voor byte dezelfde. De logboekregels van na de
   run (onder de kop `### H2 (baan poort), commit na de run`: per eis ja of nee met het getal, de uitkomst
   en het besluit; een eis zonder uitkomst telt als nee) komen ALLEEN aan de top, onderaan, in een eigen
   commit, eerst getoetst in een kloon; nooit in de run-worktree.
8. **Reproduceren** (paragraaf 10 punt 2) in de run-worktree, na de commit van stap 7:
   `node --disallow-code-generation-from-strings --import tsx scripts/loop/loop.ts reproduceer scripts/loop/uitslag/H2.json`.
   Reproduceer alleen uitslagbestanden die aan de top van de looptak staan, en commit nooit een
   zelfgemaakt uitslagbestand (zie "Reproduceren").
9. Verwijder de run-worktree (`git worktree remove ../Kader-run-H2`), maar pas als zijn commits (de
   uitslagcommit en elke pogingcommit) op de top van de looptak staan (zie "Wat nooit mag").

**Wat de run aan git controleert** (`controleerGit`, vóór het uitvoerbestand): een schone werkmap; HEAD
is de eigen commit, of een nakomeling waarvan `git diff --name-only <eigen commit> HEAD` alleen
`app/scripts/loop/uitslag/<id>.poging-<n>.uitvoer.txt` bevat; de eigen commit is een voorouder van de top
(`git merge-base --is-ancestor`); het logboek in HEAD is een prefix van het logboek aan de top, en dat
geldt ook voor het logboek in elke commit sinds de bevriezing die het logboek raakt (het logboek groeit
alleen); HEAD noemt de regel van dit id; de bevriezingscommit is een voorouder van HEAD en van de top; de
hash van het baanbestand op schijf is de baanhash uit de regel; de `K` in het baanbestand is de `K` uit
het logboek; en de rondes hierboven.

**Een technisch mislukte poging** (geen uitslagbestand): commit het uitvoerbestand meteen IN DE
RUN-WORKTREE (`git add scripts/loop/uitslag/H2.poging-1.uitvoer.txt && git commit -m "H2 poging 1 mislukt"`)
en zet het ook op de top (cherry-pick, zoals bij stap 7). De herhaling draait in de run-worktree op die
nakomeling (contract lezing 17) en schrijft `H2.poging-2.uitvoer.txt`. Hoogstens drie pogingen; de
vierde weigert: de run telt volgens paragraaf 9 als run zonder uitslagbestand, en de integrator zet
`ZONDER-UITSLAG id=H2` aan de top.

**Een codefix** is een nieuwe commit vóór de run op de top die alleen het baanbestand raakt, met een
regel `CODEFIX id=H2 K=42 baan=poort baanhash=...` onderaan het logboek (kop `### H2 (baan poort), codefix`, eerst
getoetst in een kloon). Die commit is daarna de eigen commit
van H2: de oude commit vóór de run weigert. De run draait in een nieuwe run-worktree op de codefix-commit
en alleen zijn eigen id. Staan er in hetzelfde baanbestand regels van latere hypotheses, dan raakt dat
de andere ids niet: hun eigen commit en baanhash blijven die van hun eigen regel.

**Pogingen tellen.** Het aantal pogingen en "bestaat al" tellen over de vereniging van de map op schijf
en de geschiedenis van alle refs (`git log --all --name-only -- app/scripts/loop/uitslag`, ook HEAD en
de top). Dat is geen harde garantie: een poging waarvan het uitvoerbestand nooit gecommit en daarna
weggegooid is, ziet het script niet. Daarom commit de integrator elke poging direct.

**Wat de run doet**, in deze volgorde:

1. De controles vooraf (`controleerRunVooraf`, ook `controleer-run`), alles samen in één weigering:
   het id (`H1` tot en met `H8v`, een proefrun `P1`, `P2`, ...), codegeneratie uit tekst uit, geen
   verborgen bestanden, de bevriezing (versie 3, soort, plek, gecommit, werkmap schoon, tak), alle hashes
   op schijf tegen de bevriezing, de Node-versie, het contract in HEAD zonder open plek, en `controleerGit`
   hierboven. Daarna de afscherming van het baanbestand van DEZE baan (een ander baanbestand wordt niet
   geladen), het bevriezen van de ingebouwde objecten, het importeren, de diep bevroren kopie, en de
   hypothese: één keer in het baanbestand, de vorm, `K` gelijk aan het logboek, de buren (eis f),
   paragraaf 7, bij een variant de variantcontrole (met de regel-alinea van de ouder uit het contract in
   HEAD en het uitslagbestand van de ouder aan de top). Tot hier is er geen uitvoerbestand.
2. Het uitvoerbestand van deze poging openen; vanaf hier gaat alle uitvoer ook daarheen. De hashes, de
   bevriezing, de eigen commit, de top, de logboekregel, de baanhash en de poging worden geprint.
3. De data, de einddatum, de bestanden per einddag en de telling tegen de bevriezing; de zeven bevroren
   reeksen bit voor bit reproduceren met de hypothese uitgeschakeld.
4. Rekenen in de stille stand (zie hieronder): de hoofdset op het midden, elke buur, de holdout, de
   holdout met delisting -90% en de herruns van d(2). Daarna de afdruk van de ingebouwde objecten
   vergelijken; een verschil maakt de run ongeldig (geen uitslagbestand).
5. Eén schrijfactie: `uitslag/<id>.json`, en pas daarna de samenvatting.

**Het uitslagbestand** bevat per eis `ja` en het getal (met de tussengetallen), het hoofdgetal (alle
dagen; dit is "sterkste" van paragraaf 9), ter informatie het hoofdgetal over 1 jan 2020 t/m de
einddatum (beslist niets), de uitkomst, het antwoord op de controlevraag (H6), `K`, de poging, de
instellingen met soort en buren, de variantvelden, HEAD, de eigen commit, de tak, de top, de logboekregel,
de Node-versie, alle hashes, het baanbestand en zijn hash, de SHA-256 van manifest en bevriezing, het
aantal onderdrukte schrijfacties, de bijdragen van de 3 coins van d(2), de rekentijd en **de dagreeks van
het vermogen van de uitdager op de hoofdset** (`reeks`: datums, exacte doubles en een SHA-256 over de
doubles).

**Reproduceren.** `reproduceer <uitslagbestand>` accepteert alleen een uitslagbestand dat (a) in HEAD of
aan de top gecommit is en byte voor byte gelijk is aan het bestand op schijf, (b) een id heeft met een
regel `VOOR-RUN` of `CODEFIX` aan de top waarvan de baanhash de hash van het baanbestand op schijf is (en
dezelfde `K` en baanhash als het uitslagbestand), en (c) dezelfde hashes en hetzelfde bevriezingsbestand
noemt als `bevroren.json`. Het doet dezelfde controles vooraf als een run (codegeneratie uit, schone
werkmap, bevriezing, afscherming en bevriezen van de ingebouwde objecten, data), draait dezelfde
uitdager op de hoofdset in de stille stand en vergelijkt de dagreeks bit voor bit (en zijn eigen
SHA-256). Een fout tijdens het rekenen geeft alleen de stap en de klasse. Uitkomst ja (exitcode 0) of nee
(exitcode 1). Een proefuitslag (P-id) reproduceert alleen met `--bevroren <proefbevriezing>`. Dit is wat
een later kluisscript per finalist eerst moet halen (paragraaf 10 punt 2). De zeven bevroren reeksen
reproduceert `reproduceer` niet opnieuw (dat doet elke run).

`reproduceer` accepteert ook een uitslagbestand dat alleen in HEAD van een zijtak gecommit is (het
bestand moet gelijk zijn aan HEAD of aan de top). Daarom: **reproduceer alleen uitslagbestanden die aan
de top van de looptak staan, en commit nooit een zelfgemaakt uitslagbestand.** Controleer vóór een
reproductie dat `git rev-parse HEAD:app/scripts/loop/uitslag/<id>.json` gelijk is aan
`git rev-parse <looptak>:app/scripts/loop/uitslag/<id>.json`.

**Reproduceren in een nieuwe worktree** (een finalist voor het kluisscript, of een controle achteraf,
nadat de run-worktree is weggegooid). `reproduceer` eist: het uitslagbestand staat op schijf en is
gecommit (in HEAD of aan de top, byte voor byte gelijk), de werkmap is schoon, het id heeft een regel
`VOOR-RUN` of `CODEFIX` aan de top waarvan de baanhash de hash van het baanbestand op schijf is, en de
hashes en het bevriezingsbestand zijn die van `bevroren.json`; daarbij horen de data en een echte map
`node_modules`. Het recept (`eigenCommit` staat in het uitslagbestand en is de commit die de laatste regel
`VOOR-RUN` of `CODEFIX` van het id toevoegde):

```bash
git worktree add --detach ../Kader-rep-H2 <eigen commit van H2>        # de eigen commit, niet de top
cd ../Kader-rep-H2
git cherry-pick <de uitslagcommit van H2 op de looptak>                # raakt alleen uitslag/, geen conflict
git rev-parse HEAD:app/scripts/loop/uitslag/H2.json <looptak>:app/scripts/loop/uitslag/H2.json   # gelijk
cd app
npm ci --ignore-scripts
npx tsx scripts/loop/loop.ts kopieer-data --van /home/thom/dev/Kader-loop-data
npx tsx scripts/loop/loop.ts controleer                               # 502 van 502
node --disallow-code-generation-from-strings --import tsx scripts/loop/loop.ts reproduceer scripts/loop/uitslag/H2.json
```

Voor een proefuitslag (P-id) is het uitslagbestand `scripts/loop/uitslag-proef/P1.json` en eindigt het
laatste commando op `reproduceer scripts/loop/uitslag-proef/P1.json --bevroren <proefbevriezing>` (zie "Proefrun").

Wijzig in die worktree niets (een niet-schone werkmap weigert), en commit er niets anders dan de
`cherry-pick`. De `git worktree remove` daarna is veilig: de cherry-pick-commit is alleen een kopie van
een commit die al op de top staat.

**De stille stand.** Tussen het begin van het rekenen en het uitslagbestand gaat alleen de eigen
voortgang van het harnas naar buiten: de vaste namen van de stappen. Elke andere schrijfactie naar
`process.stdout` of `process.stderr` (ook via `console`) wordt onderschept: de eerste wordt vervangen
door één vaste regel zonder inhoud, de rest door niets, en ze worden geteld; het aantal komt pas na het
uitslagbestand. Een fout tijdens het rekenen geeft alleen "technisch mislukt in stap <naam>" met de
klasse (een ingebouwde klasse bij naam, anders "een andere klasse"), nooit de tekst. Ontstond de fout in
code van een baanbestand (de bovenste regel van de stack, of een gegooid niet-Error-object), of schreef
er tijdens het rekenen iets anders dan het harnas, dan staat in de uitvoer dat dit volgens paragraaf 8
als run kan tellen; de integrator beslist aan de hand van het logboek. Zoek een fout op gemaakte candles,
nooit met een tweede poging op marktdata om de tekst te zien.

**Looptijd** (1 dec 2026): zelftoets ongeveer 80 s; proefbevriezing ongeveer 45 s; een proefrun met Nu
ongeveer 45 s (zie `/home/thom/dev/Kader-loop-bewijs/fix3/proefrun.out`). Elke instelling kost twee
simulaties extra; de rekentijd van een regel met haken is niet gemeten (er mag geen hypothese op
marktdata draaien buiten een run).

**Proefrun.** `run <baan> P<n> --bevroren <proefbevriezing> --proef-uitdager nu|opslag [--uit <map>]`
draait Nu of de kampioen plus 0,0001 per dag als uitdager, alleen tegen een proefbevriezing, met een id
P1, P2, ... (Pn heeft `K` = 40 + n in het logboek), en schrijft naar `uitslag-proef/` (nooit naar
`uitslag/`). Een P-id werkt alleen met die vlaggen, ook bij `controleer-run`: `controleer-run <baan> P1
--bevroren <proefbevriezing> --proef-uitdager nu|opslag [--uit <map>]` (de map is standaard
`app/scripts/loop/uitslag-proef/`). Zonder `--proef-uitdager` telt het als een echte run: met alleen een
P-id komt "Ongeldig id P1: een echte run is H1 tot en met H8 of H1v tot en met H8v", en met `--bevroren` of
`--uit` maar zonder `--proef-uitdager` komt "Een echte run gebruikt app/scripts/loop/bevroren.json en
uitslag/; --bevroren en --uit horen bij een proefrun". Met `--proef-uitdager` maar zonder `--bevroren` leest
het commando de echte `bevroren.json` en weigert met "een proefuitdager draait alleen tegen een
proefbevriezing". `reproduceer` kent geen `--proef-uitdager`: voor een proefuitslag (pad
`scripts/loop/uitslag-proef/P1.json`, ook die moet gecommit zijn en gelijk aan HEAD of de top) is alleen
`--bevroren <proefbevriezing>` nodig; zonder die vlag weigert het met onder meer "id P1: een echte
reproductie is H1 tot en met H8v (een proefuitslag vraagt --bevroren)". Hetzelfde protocol: een regel `BEVROREN` met de SHA-256, commit en tak van de
proefbevriezing, een regel `VOOR-RUN` voor het proef-id, de eigen commit, de top en de Node-optie; de
rondes van paragraaf 9 gelden niet voor een proef. Een echte run telt alleen H-ids en een proef alleen
P-ids. Het bewijs (in een tijdelijke kloon buiten de repo): `/home/thom/dev/Kader-loop-bewijs/fix3/proefrun.sh`
en `proefrun.out`.

## De variantronde en de finalisten: de checklist

**Ronde 1.**

1. Leg H1 tot en met H8 vast, elk met een eigen commit vóór de run, in de volgorde H1 tot en met H8 met `K`
   41 tot en met 48 (stap 4 van "Een run"). Elke commit wordt eerst in een kloon gemaakt en getoetst en
   voegt alleen onderaan het logboek toe, onder een kop met de baan erin.
2. Pas als alle acht regels op de top staan draait de eerste run. Elke run: stappen 5 tot en met 9 van
   "Een run", in een eigen worktree op de eigen commit; verschillende ids mogen tegelijk draaien, een id
   nooit twee keer tegelijk.
3. Na elke run komen de uitslagcommit en daarna de inzending "commit na de run" (aan de top, onderaan,
   eerst in een kloon getoetst).
4. Een run zonder uitslagbestand na drie technisch mislukte pogingen, of een run die vóór het uitslagbestand een
   uitslaggetal printte, krijgt `ZONDER-UITSLAG id=<id>` (de integrator controleert het id met de hand, de
   toets in de kloon ziet een verkeerd id niet).

**Wie heeft een definitieve uitslag.** Een id heeft er een als `uitslag/<id>.json` aan de top staat, of
als er een regel `ZONDER-UITSLAG` voor staat. Een variant wordt pas vastgelegd als alle acht er een hebben.

**De keuze van de finalisten** (contract paragraaf 9) doet de integrator met de hand. De code telt alleen
bij de stop na ronde 1 mee: uitkomst kandidaat of bewezen, zonder H5 en zonder H6 (`rondeFouten`). Een H5v
en de keuze na de variantronde komen in de code niet voor.

- H6 heeft uitkomst `gemeten` en is nooit finalist.
- H5, en een H5v met N van 13 of meer (N is de instelling `coins` in het uitslagbestand van die run; bij
  H5 is dat 40), is bij uitkomst kandidaat of bewezen een "kandidaat zonder kluistoets": geen finalist, wel
  in de papieren naloop. Een H5v met N onder 13 is geen kandidaat zonder kluistoets.
- Twee of meer mogelijke finalisten (kandidaat of bewezen, niet H5, niet H6) na de acht runs: geen
  varianten, de loop stopt. De code weigert dan elke variant.
- Anders: na de variantronde zijn de finalisten de twee sterkste runs (H1 tot en met H8 en de varianten) met uitkomst
  kandidaat of bewezen, met uitzondering van een kandidaat zonder kluistoets. Sterkste is het hoogste
  hoofdgetal (alle dagen van de periode, zoals het uitslagbestand het noemt); bij gelijk hoofdgetal de
  vroegste commit vóór de run. Zijn er minder dan twee, dan gaan er één of nul naar de kluis. De code
  dwingt deze keuze niet af.

**De variantronde** (in één ronde, vóór de eerste variant draait):

1. Voor elke hypothese met uitkomst verworpen (een uitslagbestand met uitkomst `verworpen`) legt de integrator
   precies één van twee vast: een variant (`VOOR-RUN` voor `<id>v`, `K` vanaf 49 in de volgorde H1v tot en met
   H8v zonder gat) of `GEEN-VARIANT id=<id>`. Een hypothese met uitkomst kandidaat of bewezen krijgt geen
   van beide; H6 krijgt nooit `GEEN-VARIANT`.
2. **Een id met `ZONDER-UITSLAG` is verworpen en krijgt GEEN variant** (contract paragraaf 9 punt 1): leg
   er nooit een variant voor vast. De code dwingt dat af: `rondeFouten` weigert elke variant zolang er een
   regel `VOOR-RUN` voor `<id>v` staat bij een id met `ZONDER-UITSLAG` en zonder uitslagbestand. De code
   eist `GEEN-VARIANT` voor zo'n id niet (staat hij er toch, dan is dat geen fout), maar contract
   paragraaf 9 punt 3 vraagt voor elke verworpen hypothese een variant of "geen variant voor Hx", en een run
   zonder uitslagbestand is volgens punt 1 verworpen. Schrijf daarom voor een id met `ZONDER-UITSLAG` zonder
   uitslagbestand uit H1 tot en met H5, H7 en H8 WEL een regel `GEEN-VARIANT` (het kan geen kwaad en dekt
   het contract letterlijk). Voor H6 nooit: `GEEN-VARIANT id=H6` is een fout in `controleerLogboek` die niet
   te herstellen is, en `ZONDER-UITSLAG id=H6` laat de variantronde niet vastlopen (zie de opmerking bij de
   tabel met fouten).
3. Elke regel is een eigen commit onderaan het logboek, getoetst in een kloon, met een kop als
   `### H3v (baan uitstap), commit vóór de run` of `### Variantronde, geen variant voor H1`. De variant
   wordt pas gemaakt als alle acht een definitieve uitslag hebben (de code toetst dat op de eigen commit van
   de variant).
4. Daarna `VARIANTRONDE-DICHT` als laatste regel (kop `### Variantronde, dicht`). Toets in de kloon, voor
   elke variant: `git checkout --detach <eigen commit van de variant>`, dan `controleer-run <baan> <id>v`;
   alles moet "Controles vooraf van <id>v: ja" geven, anders is de ronde verkeerd vastgelegd en niet te
   herstellen (zie de tabel met fouten).
5. Elke vastgelegde variant draait (stappen 5 tot en met 9 van "Een run"). Daarna stopt de loop.

## De afscherming van baanbestanden

`controleerBaanBron` werkt op de syntaxboom van TypeScript (geen regexen). Toegestaan:

- import-declaraties uit `./loop` met alleen namen uit `TOEGESTAAN_UIT_LOOP`: de typen `Hypothese`,
  `Haken`, `Blik`, `BarBlik`, `PositieBlik`, `DagBesluit`, `Instelling`, `InstellingSoort`, `Waarde`,
  `Baan`, `Eis`, `VariantDef`, `Herkomst` en de waarden `coinVan` en `OMZET_MIN_CANDLES`; geen default-,
  namespace- of naamloze import;
- `export type { ... } from './loop'` met namen uit die lijst;
- op het hoogste niveau verder alleen `type`, `interface`, `function` en `const` met een naam.

Geweigerd: elke andere import (ook dynamisch, `require`, `import.meta`); elk gebruik van `console`,
`process`, `global`, `globalThis`, `eval`, `Function`, `Reflect`, `Proxy`, `fetch`, `setTimeout`,
`setInterval`, `setImmediate`, `queueMicrotask`, `Date`, `module`, `exports`, `__dirname`,
`__filename`, `Buffer`, `WebAssembly`, `Atomics`, `SharedArrayBuffer`, `WeakRef`,
`FinalizationRegistry`, `Intl`, `performance`, `crypto` en de browsernamen; de eigenschappen
`constructor`, `prototype`, `__proto__`, `getPrototypeOf`, `setPrototypeOf`, `getOwnPropertyNames`,
`getOwnPropertyDescriptor(s)`, `defineProperty`, `defineProperties`, `assign`, `caller`, `callee`,
`prepareStackTrace`, `captureStackTrace`, `stackTraceLimit` en `random` (dus `Math.random`); een tekst
met een van die namen; een berekende eigenschapsnaam uit tekst (`x['a' + b]`, `` x[`${y}`] ``); `this`
en `with` (sinds fix 3: een baanbestand draait in de niet-strikte stand, zie hieronder); een expressie,
`class`, `enum`, `let` of `var` op het hoogste niveau.

**Toestand op moduleniveau**, mechanisch: geen `let` of `var` op het hoogste niveau; een `const` op het
hoogste niveau bevat buiten een functielichaam geen aanroep, geen `new` en geen getagde template (dus
geen `export const HYPOTHESES = maak();` en geen IIFE); `HYPOTHESES` is een letterlijke lijst; een `const`
op het hoogste niveau die geen vast getal, tekst, waarheidswaarde, `null` of functie is wordt nergens in
het bestand gebruikt (alleen geëxporteerd); een toewijzing, `++`, `--` of `delete` mag alleen op een naam
die binnen een functie gedeclareerd is. Toestand per run hoort binnen `regel(w)` of de fabrieken van de
haken, die per simulatie opnieuw worden aangeroepen.

**Achter de syntaxboom** (fix 3):

- **Ingebouwde objecten bevroren.** Vóór het importeren van een baanbestand bevriest het script `Math`,
  `JSON`, `Object`, `Array`, `Number`, `String`, `Map`, `Set`, `Promise`, `Error`, `Boolean`, `Symbol`,
  `RegExp` en `Function` met hun prototypes (`Object.freeze`). Met tsx werkt dat volledig: het harnas, de
  simulator, de reproductie van de zeven reeksen en het schrijven van het uitslagbestand verdragen het
  (getoond met een volledige proefrun). Een wijziging daarna, ook via een alias (`const m = Math;
  m.log = () => 0`, wat de syntaxboom doorlaat), heeft geen effect. Let op: een baanbestand draait met
  tsx in de niet-strikte stand (`app/package.json` heeft geen `"type"`), dus zo'n toewijzing faalt stil in
  plaats van met een `TypeError`. Daarnaast legt het script vóór het importeren een afdruk vast van elke
  eigen eigenschap van die objecten en van hun naam op `globalThis`; na het importeren en na het rekenen
  moet die gelijk zijn, anders weigert de run (na het rekenen: ongeldig, geen uitslagbestand).
- **Codegeneratie uit tekst uit.** Een berekende sleutel (`const k = ['con','structor'].join('');
  (() => 0)[k]('return process')()`) laat de syntaxboom door. `run`, `controleer-run` en `reproduceer`
  weigeren daarom als `new Function('return 1')` werkt; met de Node-optie
  `--disallow-code-generation-from-strings` gooit zo'n aanroep een `EvalError`. tsx verdraagt de optie:
  `node --disallow-code-generation-from-strings --import tsx scripts/loop/loop.ts ...` (getoond:
  zelftoets en proefrun). Ook `NODE_OPTIONS=--disallow-code-generation-from-strings npx tsx ...` werkt.
- **Diep bevroren hypothese.** Na het importeren kopieert het script `HYPOTHESES` diep (gewone objecten
  en rijtjes, een getter één keer gelezen; elk ander soort object weigert) en bevriest elk niveau; de
  functies blijven functies. Alle controles en al het rekenen gebeuren op die kopie, de namen in de
  voortgangsregels ("buur van <naam>") ook. `regel` krijgt per aanroep een nieuw bevroren object met de
  waarden.
- **Een tweede module-instantie.** Importeert een baanbestand een waarde uit `./loop` (`coinVan`), dan
  kan `loop.ts` een tweede keer als module geladen worden; een vlag op `globalThis` zorgt dat alleen de
  eerste instantie een commando uitvoert (getoond in de proefrun, P3).

Deze controles sluiten niet elke omweg uit. **De controle door de integrator met de hand blijft daarom
verplicht** in de commit vóór de run. En een baanbestand kan altijd enkele bits laten lekken via een
bewust gekozen fout, een crash of de looptijd: de klasse en de stap van een fout, en of een run mislukt,
staan in het uitvoerbestand. De integrator ziet een fout uit een baanbestand in het uitvoerbestand
("de fout ontstond in code van het baanbestand") en beslist volgens paragraaf 8. Het script meldt ook
hoe vaak het woord `throw` in een baanbestand staat.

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
  `markt.poortOpen`, de standaardpoort ook, en de Blik, de ijklijnen en `bullDagen()` lezen BTC alleen
  uit de Markt. Haken vragen een Markt.
- **De optie `breedteVervaltOnder20`** van `bouwMarkt()`: zie lezing 45.
- `btcEma(lengte)` (Markt en Blik): de EMA van het BTC-slot met de conventie van `meting-kansen.ts`.
- Kandidaten van de daghaak gaan door de instapregel met de poort van die dag (lezing 22).
- `omzetMediaan(sym, n)`: zie lezing 21. `standaard()` laat de uitgesloten coins weg (lezing 43).
- De kern: alleen BTC; BTC uitgesloten bij een kernregel weigert; een kern op een set zonder BTC
  zonder `kernCoins` weigert. `uitdagerVan` controleert de kern bij elke aanroep van de regel.
- Een uitstap van soort `poort` (U6) weigert de simulator.
- `setUitRuw(ruw, tot)` bouwt een set uit ruwe candles per coin, zoals `laadSet()`.

Na de tweede review (fix 2), met de regels van de simulator die daarvoor zijn aangeraakt:

- **De kern kiest per dag het stuk** (lezing 47): in `simuleer()` de controle "de handelset heeft
  geen BTC" (nu op `coinVan`), de keuze van de kerncoin (nu `kernStukken`, alle stukken van de coin) en
  in de dagstap het stuk dat op de dag een candle heeft met een candle ervoor. Met één stuk (de echte
  sets) is dat dezelfde berekening: de kluisachtige kerntoetsen en alle reproducties blijven gelijk.
- **`breedteVervaltOnder20`** volgt de bestaande breedte (lezing 45): in `bouwMarkt()` vervangt een
  index van de breedtedagen de telling van candles. Zonder de optie verandert niets.
- **De BTC-candles van de Markt** zijn bevroren kopieën per candle (`bouwMarkt()`, het veld `btc`).
- **`setsVoor()`** bouwt de `Sets` voor een willekeurige set (zie "Voor het latere kluisscript").
- `beoordeelUitdager` rekent eis i op de holdout met delisting -90% en geeft ook de reeks op de hoofdset
  terug (voor het uitslagbestand).
- De Blik zelf is niet veranderd.

## Voor het latere kluisscript

Na het bevriezen verandert `loop.ts` niet meer; een kluisscript leest alleen bestanden en gebruikt de
geëxporteerde functies:

0. Start met de Node-optie (`node --disallow-code-generation-from-strings --import tsx ...`) en laad het
   baanbestand van een finalist met `laadBaanBestand(pad, naam)` (afscherming, bevriezen van de ingebouwde
   objecten, diep bevroren kopie), uit de commit vóór zijn eigen run.
1. Roep eerst `laadHarnas()` aan. Dat controleert de hoofddata tegen het manifest en laadt het harnas;
   dat past bij paragraaf 10 punt 2, dat eerst de reproductie op de hoofdset eist (`laadSets()` en
   `controleerReproductie()` tegen het bevriezingsbestand, en `reproduceerReeks()` per finalist tegen de
   reeks in zijn uitslagbestand, in een worktree op de eigen commit van die finalist, volgens "Reproduceren
   in een nieuwe worktree").
2. Bouw een set alleen met `setUitRuw(ruw, tot)`, niet met `coinsUitRuw` rechtstreeks: zonder `tot`
   vervalt de bewaking van de einddatum in de reparatie. Candles na `tot` worden weggelaten (getoetst).
3. De tijdkluis-toets: `bouwMarkt(btcVanDeKluis, { breedte: reeksenVanDeKluis, breedteVervaltOnder20: true })`;
   de kern koopt BTC uit diezelfde reeks (`kernCoins` = de BTC-set van de kluis). De coinkluis-toets: de
   Markt van de hoofdset (`laadSets().markt`) en `kernCoins` uit de hoofdset (`laadSets().set148`).
4. Bouw de `Sets` met `setsVoor({ set, datums, markt, kernCoins })` en draai een uitdager met
   `uitdagerVan(h, sets)`, de kampioen met `simuleer(set, kampioen(), datums, { markt })`, de ijklijnen met
   `ijklijnen({ markt, datums })` en de bull-dagen met `bullDagen(markt, datums)`.

De zelftoets "kluisachtige run" doet dat op gemaakte candles: BTC vanaf 2014-01-01, zes coins, 420 dagen
opwarmen, een periode van 10 dagen, de optie aan en uit, de kampioen, een regel met een kern, dezelfde
kern op een set zonder BTC met `kernCoins`, `setsVoor()` met `uitdagerVan`, een poorthaak met een eigen
marge op `btcEma(50)`, een poorthaak die een andere poort geeft dan de Markt met kandidaten uit de
daghaak, en de ijklijnen, elk met de hand nagerekend.

In deel B:

- De blokbootstrap (`bootstrapAantal`, `generator`).
- `uitdagerVan`: een hypothese als uitdager; `regel(w)` wordt voor elke simulatie opnieuw aangeroepen.
- `beoordeelUitdager`: alle runs van één beoordeling en daarna eis a tot en met i.
- Bevriezen, de reproductiecontrole, de contractcontrole en het runprotocol.

## Een vast getal in een variant

Besluit van Thom op 30 nov 2026 (contract paragraaf 14 punt 4): een variant mag een vast getal uit de
regel wijzigen; dat getal krijgt voor die variant buren op 0,7x en 1,4x en moet eis f halen. Er is geen
schakelaar meer. De variantcontrole eist dat het vaste getal als enige nieuwe instelling in de variant
staat, met dezelfde naam als het gewijzigde onderdeel, midden gelijk aan "wordt", de buren op 0,7x en
1,4x afgerond naar zijn soort, en dat "was" als getal in de regel-alinea van de ouder staat. Een
percentage in de regel-alinea leest het script als fractie ("8%" is 0,08), net als een instelling van
soort `procent`.

Een gewijzigde voorwaarde (regelonderdeel) met een getal dat niet in de regel-alinea van de ouder stond
(contract paragraaf 6: "dan is dat getal een vast getal met buren en eis f"): de variant geeft voor elk
zo'n getal een nieuwe instelling met dat getal als midden, met soort en buren op 0,7x en 1,4x; geen
andere nieuwe instelling. Een nieuw getal zonder instelling weigert.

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
    Bij een even aantal blijft het het gemiddelde van de twee middelste (de gewone definitie), ook al neemt
    `mediaan()` in `meting-kansen.ts` de bovenste; het contract zegt niets en de vensters 90 en 126 zijn
    even. Deze lezing staat ook in het blok dat `bevries` voor het logboek print (fix 2).
22. Kandidaten uit de daghaak gaan door de instapregel met de poort van die dag, tenzij
    `kandidatenZonderPoort`; uitsluiten, "al in het mandje", "pas na de uitstapdag opnieuw" en "de
    volgende candle is morgen" gelden altijd. (Gewijzigd in fix 1; eerst gingen ze zonder poort door.)
    Heeft de regel ook een poorthaak, dan is "de poort van die dag" die van de poorthaak, niet die van de
    Markt (fix 2, getoetst in de kluisachtige run).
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
29. Eis i rekent op de HOLDOUT (contract 88830d2, paragraaf 5 eis i): de uitdager op de holdout met
    delisting -90% (de kern koopt BTC uit de hoofdset, de poort uit BTC van de hoofdset en de breedte
    van de 57), tegen de bevroren kampioenreeks `kampioenHoldoutDelisting`. Alleen het teken. (Fix 2;
    eerder rekende eis i op de hoofdset. Zelfcontrole (b), Nu tegen de kampioen: eis i was -1,1288e-3,
    gelijk aan het hoofdgetal, en is nu -1,2979e-3.)
30. Eis d(2): de bijdrage van elke positie is `stuks x prijs x (1 - kosten) - bedrag`, met als prijs
    `laatste` voor een positie die na de laatste dag nog in de open posities van de simulator staat
    (`open`) en anders `uitPrijs`, zoals de contracttekst (fix 2). Met `tot` = de einddatum is `open` op
    de echte sets nooit waar (zelftoets); beide gevallen zijn getoetst.
31. Alleen H1 en H1v mogen een vaste kern instellen, en alleen op BTC; anders weigert het script.
32. Eis a heet "ja" als het hoofdgetal > 0 en a-K klopt; a-K en a-0,05 staan er apart bij. De uitkomst
    volgt de tabel van paragraaf 5 met a-0,05 en a-K, niet dit "ja".
33. Eis f zonder getalsinstellingen (Nu, de proefuitdagers) is waar (contract lezing 14). Een buur
    waarvan de dagreeks bit voor bit gelijk is aan die van het midden (`Object.is` per dag) maakt eis f
    nee (fix 2, contract eis f).
34. Eis c en het hoofdgetal over 2020 t/m de einddatum: dag `t` telt mee als `datum[t]` op of na 1 jan
    ligt, dus de groei van 31 dec naar 1 jan hoort bij het nieuwe jaar. Bij d(1) hoort dag `t` bij het
    jaar van `datum[t]`.
35. Eis e: `terugval >= max(terugval kampioen - 0,05; terugval BTC houden)` in drijvende komma, gelijk is ja.
36. Afronding voor eis f per soort (fix 2, contract eis f): elke instelling draagt `soort`: `aantal`
    (dagen, coins, candles en andere aantallen: hele getallen), `procent` (een fractie, 0,35 = 35%: een
    heel procent) of `factor` (zoals een ATR-veelvoud: op 0,1). Eerst op 12 significante cijfers (zodat
    0,7 x 35 = 24,4999... als 24,5 telt en 0,7 x 3 = 2,0999... als 2,1), dan halven omhoog. De buren staan
    expliciet in het baanbestand; wijken ze af van 0,7x en 1,4x afgerond, of valt een buur na afronding
    samen met het midden, dan weigert de run vóór het rekenen (bij een variant: voorwaarde 1 is nee; bij
    een hypothese uit paragraaf 7 komt het niet voor, en ook dan weigert het script).
37. Variantcontrole: het id is dat van de ouder met een `v`, in dezelfde baan; "gemeten" zijn de
    instellingen (midden en buren) in het uitslagbestand van de ouder; "was" is het midden van de ouder;
    bij een regelonderdeel en een vast getal zijn alle instellingen gelijk aan die van de ouder. H6, een
    ouder met uitkomst kandidaat, bewezen of gemeten, en een ouder zonder uitslagbestand krijgen geen
    variant. Sinds fix 2: een rijtje houdt zijn aantal elementen en verschuift met één factor (er is een
    factor f met elk nieuw element = het element van de ouder maal f, afgerond zoals eis f; de nieuwe
    elementen zijn zelf afgerond); een regelonderdeel waarvan "was" en "wordt" alleen in getallen
    verschillen is een vast getal; een gewijzigde voorwaarde ("wordt") bevat alleen getallen die in de
    regel-alinea van de ouder in paragraaf 7 van het contract staan ("*Regel*:" tot de lege regel); bij
    een vast getal staat "was" als getal in die alinea. Eis a mag de faaleis zijn als a-0,05 niet klopte
    of het hoofdgetal niet groter dan 0 was (contract lezing 16), ook al staat eis a al als nee zodra a-K
    niet klopt.
38. Stille stand (fix 2): vanaf het rekenen tot het uitslagbestand gaan alleen de vaste namen van de
    stappen naar buiten; elke andere schrijfactie wordt onderschept (de eerste wordt één vaste regel, de
    rest niets) en geteld; een fout geeft alleen de stap en de klasse. Eén vaste regel voor alle vreemde
    schrijfacties samen in plaats van één per schrijfactie, zodat ook het aantal niet vóór het
    uitslagbestand naar buiten gaat. Zoek een fout op gemaakte candles, niet met een tweede poging op
    marktdata.
39. De reproductie toetst alle zeven bevroren reeksen, niet alleen de kampioen op de hoofdset, plus de
    eigen SHA-256 van elke reeks.
40. Een proefuitdager draait alleen tegen een proefbevriezing en een echte hypothese alleen tegen een
    echte bevriezing (`soort` in het bestand, gebonden via de SHA-256 in de regel `BEVROREN`).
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
45. De optie `breedteVervaltOnder20` (fix 2): de breedte-eis vervalt op een dag waarop de bestaande
    breedteberekening (zoals `meting-kansen.ts`: alleen dagen met minstens 20 coins met een EMA50,
    "stijgt" ten opzichte van de 20e breedtedag ervoor) geen uitkomst heeft: de dag heeft geen breedte,
    of de breedtedag waarmee hij vergeleken wordt bestaat niet. Daar is `breedteStijgt` waar ("klopt").
    Zo is er geen gat meer op een dag met 20 of meer candles maar minder dan 20 coins met een EMA50.
    Zonder de optie (hoofdset en holdout) verandert niets. (Eerst telde de optie candles op de dag en 20
    kalenderdagen terug.)
46. De verstoringstoets vergelijkt t/m beslisdag k alles en op beslisdag k + 1 de poort-, dag- en
    kernhaak en het gemeenschappelijke begin van de aanroepen van de bedraghaak: hoe vaak de bedraghaak
    op k + 1 loopt, hangt af van uitstappen op de open van k + 1, wat hij terugkrijgt niet.

Fix 2 (review van de beoordelaar, het runprotocol en de simulator):

47. De kern kiest op dag d het stuk van zijn coin (`coinVan(sym)`, dus `BTC`, `BTC#1`, ...) uit
    `kernCoins` dat op d een candle heeft en een candle ervoor (het signaal). Een open kernpositie gaat
    uit zoals elke positie in haar eigen stuk (de reparatie van paragraaf 3 per stuk: bij een gat op de
    open van de eerste candle na het gat); daarna mag de kern in het volgende stuk opnieuw instappen als
    de kernregel aan staat, vanaf de tweede candle van dat stuk.
48. Het logboek: alleen regels die met `BEVROREN`, `VOOR-RUN` of `CODEFIX` beginnen, in de vorm van "Het
    logboek". Ronde 1 wordt afgedwongen: een run van H1 tot en met H8 draait pas als alle acht regels
    `VOOR-RUN` er staan; een variant staat na alle acht. (Fix 3: ook `ZONDER-UITSLAG`, `GEEN-VARIANT` en
    `VARIANTRONDE-DICHT`, en de rondes gaan over het logboek aan de top; lezing 56 en 57.)
49. Proefruns hebben ids P1, P2, ... met dezelfde K-regel (Pn heeft `K` = 40 + n) en schrijven naar
    `uitslag-proef/`. Een echte run kijkt alleen naar H-ids in het logboek, een proef alleen naar P-ids.
50. Een herhaling na een mislukte poging draait op een commit met dezelfde bevroren hashes en dezelfde
    baanhash waarin het uitvoerbestand van de mislukte poging gecommit is (in de run-worktree; contract
    lezing 17); het aantal pogingen is het aantal bestanden `<id>.poging-<n>.uitvoer.txt` in de map.
    (Fix 3: geteld over de map en alle refs, lezing 59; de commit is een nakomeling van de eigen commit, lezing 55.)
51. Hashes van de bestanden op schijf (`git hash-object`). De tree-hash van `app/src/engine` is die van
    HEAD als elk bestand op schijf dezelfde blob heeft en er geen ander bestand is; daarnaast staat elk
    bestand apart in de bevriezing. Bevroren zijn ook `app/tsconfig.json`, `app/package.json` en de
    Node-versie.
52. Een fout tijdens het rekenen "ontstond in code van het baanbestand" als de bovenste regel van de
    stack (de plek van de throw, gelezen met de eigen getter van V8) in `baan-*.ts` ligt, of als er iets
    anders dan een Error-object gegooid is. Het script beslist niet of dat een eigen afbreken op een
    tussenstand of een fout was; het meldt het, de integrator beslist.
53. De afscherming: zie "De afscherming van baanbestanden"; de regel voor toestand op moduleniveau is de
    mechanische lezing van "houdt geen toestand bij tussen runs" (contract paragraaf 8).
54. `hoofdgetal2020` in het uitslagbestand is alleen ter informatie; "sterkste" in paragraaf 9 is het
    hoofdgetal over alle dagen van de periode.

Fix 3 (review van het runprotocol, de afscherming en de rondes):

55. De eigen commit van een id is de commit die zijn laatste regel `VOOR-RUN` of `CODEFIX` aan het
    logboek toevoegde (`git blame` op het logboek aan de top). HEAD is die commit of een nakomeling met
    alleen `uitslag/<id>.poging-<n>.uitvoer.txt` erbij (lezing 17 van het contract).
56. De top is `refs/heads/<tak>`, met `tak` uit de bevriezing (versie 3) en de regel `BEVROREN`. De
    controle dat het logboek alleen groeit: het logboek in HEAD en in elke commit van `<bevriezing>..<top>`
    die het logboek raakt, is een prefix (als tekst) van het logboek aan de top.
57. De rondes van paragraaf 9 gaan over het logboek en de uitslagbestanden aan de top. "Mogelijke
    finalist" telt H5 niet mee (paragraaf 9: H5 is een kandidaat zonder kluistoets) en H6 niet. Een
    hypothese met uitkomst kandidaat, bewezen of gemeten krijgt geen variant en geen `GEEN-VARIANT`; een
    `ZONDER-UITSLAG` mag ook bij een variant.
58. "Een variant wordt pas vastgelegd als alle acht een definitieve uitslag hebben" (paragraaf 9 punt 1)
    is mechanisch: in de eigen commit van de variant staat voor elk van de acht een uitslagbestand, of het
    logboek heeft vóór de regel van de variant een `ZONDER-UITSLAG`.
59. Pogingen en "bestaat al" tellen over de map op schijf en `git log --all --name-only` van de map
    (ook verwijderde bestanden in de geschiedenis tellen).
60. De instellingen van H1 tot en met H8 hebben vaste namen (`PARAGRAAF7` in `beoordeel.ts`): H1
    `BTC-deel`; H2 `marge`, `gemiddelden`, `tenMinste`; H3 `dagen`; H4 `band`; H5 `coins`, `dagen`; H6
    `coins`, `dagen`; H7 `bovengrens`; H8 `rem`. De volgorde telt niet.
61. Een percentage is een fractie in (0, 1]; `getallenIn` leest "N%" als N/100.
62. Een gewijzigde voorwaarde met een nieuw getal: per nieuw getal een nieuwe instelling met dat getal
    als midden (gelijkheid als getal), buren zoals eis f; geen nieuwe instelling zonder nieuw getal.
63. Bevroren ingebouwde objecten en de afdruk: zie "De afscherming"; `Error`, `Boolean`, `Symbol`,
    `RegExp` en `Function` komen er bovenop de lijst van de review bij, omdat het harnas ze verdraagt.
64. `this` en `with` zijn geweigerd, omdat een baanbestand met tsx in de niet-strikte stand draait
    (`this` in een gewone functie is daar het globale object).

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

De gaten 1 tot en met 11 uit een eerdere versie van dit document zijn in het contract gesloten of als
lezing vastgelegd. De vier lezingen die het harnas bij het bouwen nog ontbraken (de mediaan bij een even
aantal, de kern per BTC-stuk, de grens van eis c en de kalenderjaren, de regel-alinea van een variant) staan
nu in het contract als lezing 20 tot en met 23 (paragraaf 13, versie `88830d2`); in dit document zijn dat de lezingen 21, 47, 34 en 37. Wat verder bij het bouwen opviel;
het contract is niet gewijzigd en geen van deze punten houdt het bevriezen tegen.

1. **Paragraaf 6, de herhaling op "exact dezelfde commit"** samen met "elke run draait op zijn eigen
   commit vóór de run": gebouwd als lezing 50 en 55 (een nakomeling van de eigen commit met alleen
   pogingbestanden). Geen wijziging nodig.
2. **Paragraaf 6 en 9, proefruns**: het contract noemt de proefuitdagers maar niet hun ids of hun plek in
   het logboek. Gebouwd als lezing 49. Geen wijziging nodig.
3. **Paragraaf 8, "houdt geen toestand bij tussen runs"**: niet mechanisch omschreven. Gebouwd als
   lezing 53; de handmatige controle blijft verplicht.
4. **Paragraaf 6, alleen toevoegen, zonder correctie.** Een verkeerde regel in het logboek (een typfout in
   een `VOOR-RUN`, een tweede `GEEN-VARIANT`, een invoeging in het midden) kan niet meer weg en houdt elke
   latere run tegen; het contract heeft geen route om een fout in het logboek te herstellen (alleen een
   verkeerde baanhash is te herstellen, met een `CODEFIX`). Gebouwd: de controles zijn streng en elke
   commit die het logboek raakt wordt eerst in een wegwerpkloon gemaakt en getoetst ("Een logboekcommit
   maken en toetsen"; de tabel "Fouten in het logboek" zegt wat te herstellen is). Voorstel voor een volgende
   versie: een correctieregel die een eerdere regel met regelnummer intrekt, met een eigen commit. Het
   bevriezen hoeft er niet op te wachten, maar de integrator moet het weten.
5. **Paragraaf 9 punt 1, `ZONDER-UITSLAG` bij een variant**: het contract beschrijft de regel bij H1 tot
   en met H8 en zegt dat voor een variant "dezelfde regel van drie technisch mislukte pogingen" geldt;
   gebouwd: `ZONDER-UITSLAG` mag ook voor een variant. Geen wijziging nodig.

## Open punten

- De kluisrun (paragraaf 10) is niet gebouwd; zie "Voor het latere kluisscript".
- De rekentijd van een hypothese met haken is niet gemeten (er mag geen hypothese op marktdata draaien
  buiten een run).
- De echte bevriezing wacht op het mergen van contract `88830d2` (checklist "Bevriezen").
- `reproduceer` reproduceert de zeven bevroren reeksen niet opnieuw; een kluisscript dat dat nodig heeft,
  roept `controleerReproductie()` zelf aan.
