# Het harnas van de verbeterloop

Hoe je het harnas van de verbeterloop van het Markt-algoritme bevriest en draait. Het contract is
`docs/algoritme-loop-plan.md` in de versie van commit `ecbd30a` (branch van `/home/thom/dev/Kader-contract`);
waar dit document en het contract verschillen, geldt het contract. Alle commando's draaien vanuit
`app/` (eerst één keer `npm ci --ignore-scripts`).

| bestand | wat | bevroren |
|---|---|---|
| `app/scripts/meting-algoritme.ts` | het harnas met de reparatie van paragraaf 3 (schakelaar `reparatie`, `delistingVerlies`) | ja |
| `app/scripts/loop/loop.ts` | datavastheid, laden, simulator met haken, blokbootstrap, volledige beoordeling, bevriezen, logboek, runprotocol, stille stand, afscherming, reproductie, zelftoets, commando's | ja |
| `app/scripts/loop/beoordeel.ts` | afronding en buren van eis f, eis a tot en met i, de uitkomst, de keuze van de 3 coins voor d(2), de variantcontrole | ja |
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
npx tsx scripts/loop/loop.ts zelftoets               # ongeveer 70 s, exitcode 0 als alles ja is
```

202 controles, elk met `ja` of `nee`; exitcode 1 als er één faalt (bewijs:
`/home/thom/dev/Kader-loop-bewijs/fix2/zelftoets.out`, `.err`, `.rc`). Op marktdata draaien alleen de
kampioen, Nu, de ijklijnen, haken die exact de kampioen opleveren en de proefuitdager Nu; alles wat nieuw
is, is getoetst op gemaakte reeksen, posities, candles en teksten met een met de hand uitgerekende
uitkomst (de som staat in het commentaar).

- Datavastheid; de simulator zonder haken bit voor bit gelijk aan `portefeuille()` (kampioen en Nu,
  hoofdset en holdout, met en zonder delisting -90%: elke keer 2572 van 2572 dagen en alle trades); de
  neutrale haken idem; de Markt van de hoofdset tegen `meting-kansen.ts`; `setUitRuw()` tegen `laadSet()`.
- De uitbreidingen op gemaakte candles; de kluisachtige run (zie "Voor het latere kluisscript"), met
  `setsVoor()`, `setUitRuw()` met candles na `tot`, een poorthaak die een andere poort geeft dan de
  Markt samen met kandidaten uit de daghaak, en de kern over een BTC-reeks in twee stukken.
- De verstoringstoets op vooruitkijken, in twee varianten: de vier haken op zich, en met deelposities,
  een uitgesloten coin, `kernCoins` en `breedteVervaltOnder20`. Op beslisdag k + 1 ook het
  gemeenschappelijke begin van de aanroepen van de bedraghaak.
- De generator en de blokbootstrap; elke eis met gelijkheid op de grens (b, e en f ja, c nee); eis f
  met een buur die bit voor bit gelijk is aan het midden; de afronding per soort en alle buren van
  paragraaf 7 plus twee factoren; de weigeringen van de buren; `controle` alleen bij H6; de koppeling
  in `beoordeelUitdager` (bull-dagen uit `bullDagen()`, eis h op de holdout, eis i op de holdout met
  delisting); de bijdrage van een open positie; elke weigering van de variantcontrole; het logboek
  (een goed logboek en dertien weigeringen); de pogingen; de afscherming (34 bronnen, waarvan 31 omwegen
  die geweigerd worden en drie geldige baanbestanden, plus de drie echte); de stille stand (een
  proefregel die via `console.log`, `console.error` met cijfers als letters, `process.stdout` en de tekst
  van een fout probeert te lekken); de klasse en plek van een fout; `contractOpen` op gemaakte teksten.
- De zelfcontroles (a) tot en met (d), de reproductie van een uitdagerreeks (Nu) en de telling.

## Bevriezen: de checklist

Een echte bevriezing gebeurt één keer. Daarna verandert `loop.ts`, `beoordeel.ts`, het harnas, het
contract en de data niet meer.

1. **Contract mergen.** Merge commit `ecbd30a` (het contract in zijn eindversie) in deze branch. Toon
   dat het contract geen open plek meer heeft: `npx tsx scripts/loop/loop.ts contract` geeft
   "0 melding(en)" (op 1 dec 2026 al gecontroleerd op de tekst in `/home/thom/dev/Kader-contract`:
   `/home/thom/dev/Kader-loop-bewijs/fix2/contract-ecbd30a.out`).
2. **Zelftoets.** `npx tsx scripts/loop/loop.ts zelftoets` eindigt met exitcode 0; bewaar stdout,
   stderr en de exitcode buiten de repo.
3. **Byte-vergelijking.** Draai de negen onderdelen van "Byte-identiteit" hieronder op HEAD en vergelijk
   met `cmp` tegen `/home/thom/dev/Kader-loop-bewijs/basis/`: 18 van 18 gelijk.
4. **Werkmap schoon.** `git status --porcelain` is leeg; onder `app/scripts` en `app/src` staan geen
   genegeerde, uitgezonderde of als ongewijzigd gemarkeerde bestanden (`bevries` controleert dat).
5. **Bevriezen.** `npx tsx scripts/loop/loop.ts bevries`. Het schrijft
   `app/scripts/loop/bevroren.json` (weigert als het al bestaat) en print aan het einde het blok voor
   het logboek. Bewaar de uitvoer.
6. **Committen.** Maak `docs/algoritme-loop-logboek.md` aan met het sjabloon hieronder en zet het
   geprinte blok er in een codeblok in (de regel `BEVROREN sha256=... commit=...` wordt door elke run
   gelezen). Commit `bevroren.json` en het logboek samen: "bevriezing".
7. **Controle.** `git diff --numstat` van elke latere logboekcommit toont nul verwijderde regels.

Een echte bevriezing weigert als het pad niet `app/scripts/loop/bevroren.json` is, als het bestand al
bestaat, als de werkmap niet schoon is, als er verborgen bestanden onder `app/scripts` of `app/src`
staan, als een bestand onder `app/src/engine` afwijkt van HEAD, als het contract een open plek heeft,
of als de telling van paragraaf 4 niet klopt. In deze worktree heeft het contract nog de oude versie,
dus `bevries` weigert hier (getoond: `/home/thom/dev/Kader-loop-bewijs/fix2/bevries-echt.out`).

Een proefbevriezing (`bevries --proef --uit <map>`) slaat de weigering bij een niet-schone werkmap en
een open contract over en moet naar een map buiten de repo.

Het bevriezingsbestand (versie 2) bevat: `soort` (`echt` of `proef`), de commit, of de werkmap schoon
was, de Node-versie, de git-blobhashes VAN DE BESTANDEN OP SCHIJF (`git hash-object`) van
`app/package-lock.json`, `meting-algoritme.ts`, `meting-kansen.ts`, het contract, `beoordeel.ts`,
`loop.ts`, `data-manifest.json`, `app/tsconfig.json` en `app/package.json`, de tree-hash van
`app/src/engine` (alleen als elk bestand op schijf gelijk is aan HEAD) en de blobhash van elk bestand
daaronder, de SHA-256 van het manifest, de einddatum, de bestanden per einddag, de telling van paragraaf
4, de datums en zeven dagreeksen met elk een SHA-256 over de exacte doubles: de kampioen op de hoofdset
en de holdout, elk met en zonder delisting -90%, BTC houden, BTC boven EMA200 en Nu op de hoofdset.

`soort` zit in de SHA-256 van het bestand en die SHA-256 staat in het logboek: een met de hand omgezette
proefbevriezing past niet meer bij de regel `BEVROREN`. Een echte run vraagt bovendien dat het bestand
op `app/scripts/loop/bevroren.json` staat en zo in HEAD gecommit is, dat `werkmapSchoon` waar was en
dat de commit van de bevriezing een voorouder van HEAD is.

## Het logboek

`docs/algoritme-loop-logboek.md` groeit alleen. Het script leest er alleen regels uit die aan het
begin van de regel met `BEVROREN`, `VOOR-RUN` of `CODEFIX` beginnen, precies in deze vorm (velden met
één spatie ertussen):

```
BEVROREN sha256=<64 hex> commit=<40 hex>
VOOR-RUN id=<id> K=<geheel getal> baan=<poort|uitstap|selectie> baanhash=<40 hex>
CODEFIX id=<id> K=<geheel getal> baan=<poort|uitstap|selectie> baanhash=<40 hex>
```

`baanhash` is `git hash-object app/scripts/loop/baan-<baan>.ts` van het baanbestand in die commit. Een
regel die met zo'n woord begint maar niet in deze vorm staat, is een fout. Zet ze in een codeblok zodat
Markdown ze niet verandert. Wat het script controleert (een fout ergens in het logboek houdt elke run
tegen):

- precies één regel `BEVROREN`, vóór elke regel `VOOR-RUN` of `CODEFIX`, met de SHA-256 van het
  bevriezingsbestand;
- elk id heeft hoogstens één regel `VOOR-RUN`; geen twee ids met dezelfde `K`;
- H1 tot en met H8 hebben `K` = 41 tot en met 48 (Hn heeft `K` = 40 + n) en staan in die volgorde;
- varianten (H1v tot en met H8v) staan na de regels van alle acht, in de volgorde H1v tot en met H8v,
  met `K` = 49, 50, ... zonder gat;
- een `CODEFIX` staat na de `VOOR-RUN` van hetzelfde id, met dezelfde `K` en baan;
- voor de run zelf: het id heeft een regel `VOOR-RUN` in deze baan, de `K` in het baanbestand is die
  `K`, de hash van het baanbestand op schijf is de `baanhash` van de laatste regel van dit id (na een
  codefix die van de codefix), en bij H1 tot en met H8 staan alle acht regels `VOOR-RUN` er al.

**Sjabloon** (het logboek wordt bij het bevriezen aangemaakt, niet eerder):

````markdown
# Logboek van de verbeterloop

Alleen toevoegen: een commit wijzigt of verwijdert geen bestaande regel (`git diff --numstat`).

## Bevriezing

```
<het blok dat bevries print, met als eerste regel BEVROREN sha256=... commit=...>
```

## Baan poort (H2, H8)

### H2, commit vóór de run

- Hypothese in één zin: ...
- Mechanisme: ...
- Verwachting (richting en grootte): ...
- Instellingen met buren: marge 3% (2% en 4%); gemiddelden 50/100/200 (35/70/140 en 70/140/280); ten minste 2 van de 3 (1 en 3)
- K: 42

```
VOOR-RUN id=H2 K=42 baan=poort baanhash=<git hash-object app/scripts/loop/baan-poort.ts>
```

### H2, na de run

- a: ja/nee, getal ... (a-K, a-0,05, aantal)
- b tot en met i: ja/nee, getal ...
- uitkomst: verworpen, kandidaat of bewezen
- besluit: ...

## Baan uitstap (H3)

## Baan selectie en verdeling (H1, H4, H5, H6, H7)
````

## Een run: de checklist

1. **Het baanbestand schrijven.** De baan zet de hypothese in haar baanbestand (de uitleg staat
   bovenin elk baanbestand). Elke getalsinstelling draagt haar soort (`aantal`, `procent` of `factor`)
   en de buren precies op 0,7x en 1,4x afgerond zoals eis f; anders weigert de run vóór het rekenen.
   `controle` staat alleen bij H6.
2. **Alleen op zelfgemaakte candles toetsen.** Nooit een regel, een deel ervan, een buur of een proef op
   marktdata (contract paragraaf 6). Gebruik gemaakte candles en reken de uitkomst met de hand uit.
3. **De handmatige controle van het baanbestand (verplicht).** De afscherming van het script is
   mechanisch (zie "De afscherming") maar sluit niet elke omweg uit; de integrator leest het
   baanbestand regel voor regel: alleen namen uit `TOEGESTAAN_UIT_LOOP`, geen toestand tussen runs,
   niets naar het scherm, een regel leest alleen via de Blik.
4. **De commit vóór de run.** In het logboek, onder de kop van de baan: id, de hypothese in één zin,
   mechanisme, verwachte richting en grootte, instellingen met buren, `K` (bij een variant de drie
   aftekeningen), en de regel `VOOR-RUN id=... K=... baan=... baanhash=...` met
   `git hash-object app/scripts/loop/baan-<baan>.ts`. Commit het baanbestand en het logboek samen.
   **Ronde 1: eerst alle acht commits vóór de run (H1 tot en met H8, `K` 41 tot en met 48), dan pas de
   eerste run.** Het script weigert een run van H1 tot en met H8 zolang niet alle acht regels er staan.
5. **De run in een eigen worktree op die commit.** Elke run draait met de werkmap op zijn eigen commit
   vóór de run (een latere commit in hetzelfde baanbestand heeft een andere baanhash):

   ```bash
   git worktree add --detach ../Kader-run-H2 <commit vóór de run van H2>
   cd ../Kader-run-H2/app
   npm ci --ignore-scripts                     # een echte map node_modules (een symlink is niet genegeerd)
   npx tsx scripts/loop/loop.ts kopieer-data --van /home/thom/dev/Kader-loop-data
   node --version                              # moet de Node-versie van de bevriezing zijn
   npx tsx scripts/loop/loop.ts run poort H2
   ```

   De run schrijft `scripts/loop/uitslag/H2.poging-1.uitvoer.txt` en, als hij slaagt,
   `scripts/loop/uitslag/H2.json`.
6. **De commit na de run** komt op de top van de branch (in de gewone worktree): kopieer
   `uitslag/H2.json` en `uitslag/H2.poging-*.uitvoer.txt` erheen en zet in het logboek per eis ja of nee
   met het getal, de uitkomst en het besluit. Een eis zonder uitkomst in het uitslagbestand telt als nee.
7. **Het logboek groeit alleen.** `git diff --numstat` van elke logboekcommit toont nul verwijderde regels.
8. Verwijder de run-worktree (`git worktree remove ../Kader-run-H2`).

**Een technisch mislukte poging** (geen uitslagbestand): commit het uitvoerbestand IN DE RUN-WORKTREE
(`git add scripts/loop/uitslag/H2.poging-1.uitvoer.txt && git commit -m "H2 poging 1 mislukt"`). Die
commit heeft dezelfde bevroren hashes en dezelfde baanhash (lezing 17 van het contract), dus de herhaling
draait daarop en telt de poging mee. Kopieer het bestand ook naar de top van de branch en commit het daar.
Herhaal dan de run in de run-worktree: hij schrijft `H2.poging-2.uitvoer.txt`. Hoogstens drie pogingen;
de vierde weigert met de melding dat de run volgens paragraaf 9 als run zonder uitslagbestand telt
(verworpen, elke eis nee, geen variant). **Een codefix** is een nieuwe commit vóór de run op de top van
de branch die alleen het baanbestand raakt, met een regel `CODEFIX id=H2 K=42 baan=poort baanhash=...`
in het logboek; de run draait dan in een nieuwe run-worktree op de codefix-commit (die de eerder
gecommitte pogingbestanden al bevat) en alleen zijn eigen id.

**Wat de run doet**, in deze volgorde:

1. Vóór de eerste regel uitvoer, en alles samen in één weigering: het id (`H1` tot en met `H8v`, een
   proefrun `P1`, `P2`, ...), een schone werkmap, geen verborgen bestanden, de bevriezing (soort, plek,
   gecommit, werkmap schoon, voorouder van HEAD), alle hashes op schijf tegen de bevriezing (ook de
   engine per bestand, tsconfig, package.json en het manifest), de Node-versie, het contract in HEAD
   zonder open plek, het logboek in HEAD (alles hierboven), de baanhash, geen bestaand `<id>.json` en
   hoogstens twee eerdere pogingen.
2. Het uitvoerbestand van deze poging openen; vanaf hier gaat alle uitvoer ook daarheen. De hashes, de
   bevriezing, de logboekregel en de baanhash worden geprint.
3. De afscherming van alle drie de baanbestanden op de bytes op schijf, dan het importeren met de
   extensie `.ts` (precies dat bestand), dan controleren dat de bytes niet veranderd zijn.
4. De hypothese: één keer in de baanbestanden, in deze baan, de vorm (`controleerHypothese`), `K` gelijk
   aan het logboek, de buren (weigering vóór het rekenen), bij een variant de variantcontrole (met de
   regel-alinea van de ouder uit het contract in HEAD en het uitslagbestand van de ouder).
5. De data, de einddatum, de bestanden per einddag en de telling tegen de bevriezing; de zeven bevroren
   reeksen bit voor bit reproduceren met de hypothese uitgeschakeld.
6. Rekenen in de stille stand (zie hieronder): de hoofdset op het midden, elke buur, de holdout, de
   holdout met delisting -90% en de herruns van d(2).
7. Eén schrijfactie: `uitslag/<id>.json`, en pas daarna de samenvatting.

**Het uitslagbestand** bevat per eis `ja` en het getal (met de tussengetallen), het hoofdgetal (alle
dagen; dit is "sterkste" van paragraaf 9), ter informatie het hoofdgetal over 1 jan 2020 t/m de
einddatum (beslist niets), de uitkomst, het antwoord op de controlevraag (H6), `K`, de poging, de
instellingen met soort en buren, de variantvelden, de commit, de Node-versie, alle hashes, het
baanbestand en zijn hash, de SHA-256 van manifest en bevriezing, het aantal onderdrukte schrijfacties,
de bijdragen van de 3 coins van d(2), de rekentijd en **de dagreeks van het vermogen van de uitdager op
de hoofdset** (`reeks`: datums, exacte doubles en een SHA-256 over de doubles).

**Reproduceren.** `npx tsx scripts/loop/loop.ts reproduceer scripts/loop/uitslag/H2.json` controleert dat
de bevroren hashes en de hash van het baanbestand op schijf gelijk zijn aan wat het uitslagbestand noemt,
draait dezelfde uitdager (zelfde id, of dezelfde proefuitdager) op de hoofdset en vergelijkt de dagreeks
bit voor bit (en zijn eigen SHA-256). Uitkomst ja (exitcode 0) of nee (exitcode 1). Dit is wat een later
kluisscript per finalist eerst moet halen (paragraaf 10 punt 2). Draai het in de run-worktree van die run.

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

**Looptijd** (1 dec 2026): zelftoets 71 s; proefbevriezing 43 s; een proefrun met Nu 43 s (laden en
controles ongeveer 28 s, de reproductie van zeven reeksen ongeveer 13 s, de beoordeling 0,8 s). Elke
instelling kost twee simulaties extra; de rekentijd van een regel met haken is niet gemeten (er mag geen
hypothese op marktdata draaien buiten een run).

**Proefrun.** `run <baan> P<n> --bevroren <proefbevriezing> --proef-uitdager nu|opslag [--uit <map>]`
draait Nu of de kampioen plus 0,0001 per dag als uitdager, alleen tegen een proefbevriezing, met een id
P1, P2, ... (Pn heeft `K` = 40 + n in het logboek), en schrijft naar `uitslag-proef/` (nooit naar
`uitslag/`). Het logboek moet ook dan een regel `BEVROREN` met de SHA-256 van de proefbevriezing en een
regel `VOOR-RUN` voor het proef-id hebben. Een echte run telt alleen H-ids en een proef alleen P-ids,
zodat een proef nooit een echt id blokkeert. Het bewijs (in een tijdelijke kloon buiten de repo):
`/home/thom/dev/Kader-loop-bewijs/fix2/proefrun.sh` en `proefrun.out`.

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
met een van die namen; een berekende eigenschapsnaam uit tekst (`x['a' + b]`, `` x[`${y}`] ``); een
expressie, `class`, `enum`, `let` of `var` op het hoogste niveau.

**Toestand op moduleniveau**, mechanisch: geen `let` of `var` op het hoogste niveau; een `const` op het
hoogste niveau die geen vast getal, tekst, waarheidswaarde, `null` of functie is (een object, een rijtje,
de uitkomst van een aanroep) wordt nergens in het bestand gebruikt (alleen geëxporteerd, zoals
`HYPOTHESES`); een toewijzing, `++`, `--` of `delete` mag alleen op een naam die binnen een functie
gedeclareerd is (dus niet op een naam van het hoogste niveau, niet op een globale naam zoals `Math`, niet
op `this`). Toestand per run hoort binnen `regel(w)` of de fabrieken van de haken, die per simulatie
opnieuw worden aangeroepen.

Deze controle sluit niet elke omweg uit (bijvoorbeeld een eigenschap van een ingebouwd object via een
aanroep). **De controle door de integrator met de hand blijft daarom verplicht** in de commit vóór de run.
Het script meldt ook hoe vaak het woord `throw` in een baanbestand staat.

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

1. Roep eerst `laadHarnas()` aan. Dat controleert de hoofddata tegen het manifest en laadt het harnas;
   dat past bij paragraaf 10 punt 2, dat eerst de reproductie op de hoofdset eist (`laadSets()` en
   `controleerReproductie()` tegen het bevriezingsbestand, en `reproduceerReeks()` per finalist tegen de
   reeks in zijn uitslagbestand, in de run-worktree van die finalist).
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
1,4x afgerond naar zijn soort, en dat "was" als getal in de regel-alinea van de ouder staat.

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
29. Eis i rekent op de HOLDOUT (contract ecbd30a, paragraaf 5 eis i): de uitdager op de holdout met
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
    `VOOR-RUN` er staan; een variant staat na alle acht.
49. Proefruns hebben ids P1, P2, ... met dezelfde K-regel (Pn heeft `K` = 40 + n) en schrijven naar
    `uitslag-proef/`. Een echte run kijkt alleen naar H-ids in het logboek, een proef alleen naar P-ids.
50. Een herhaling na een mislukte poging draait op een commit met dezelfde bevroren hashes en dezelfde
    baanhash waarin het uitvoerbestand van de mislukte poging gecommit is (in de run-worktree; contract
    lezing 17); het aantal pogingen is het aantal bestanden `<id>.poging-<n>.uitvoer.txt` in de map.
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

De gaten 1 tot en met 11 uit de vorige versie van dit document zijn in contract `ecbd30a` gesloten of
als lezing vastgelegd (eis h en i bij H1: lezing 5; H8: lezing 11; H7: lezing 10; d(2): de tekst van eis
d; eis i op de holdout; eis f zonder instellingen: lezing 14; eis e gelijk: lezing 15; varianten:
paragraaf 6 en lezing 16). Wat bij het bouwen van fix 2 opviel; het contract is niet gewijzigd en geen
van deze punten houdt het bevriezen tegen:

1. **Paragraaf 6, "een gewijzigde voorwaarde bevat geen getal dat niet al in de regel stond"**: "de
   regel" is niet afgebakend. Gebouwd: de regel-alinea van de ouder in paragraaf 7 ("*Regel*:" tot de
   lege regel), lezing 37. Voorstel: zo vastleggen.
2. **Paragraaf 6, de herhaling op "exact dezelfde commit"** samen met "elke run draait op zijn eigen
   commit vóór de run": het uitvoerbestand van een mislukte poging kan alleen meetellen als het in een
   commit met dezelfde hashes staat. Gebouwd als lezing 50 (een commit in de run-worktree). Voorstel: zo
   vastleggen.
3. **Paragraaf 6 en 9, proefruns**: het contract noemt de proefuitdagers maar niet hun ids of hun plek in
   het logboek. Gebouwd als lezing 49. Geen wijziging nodig.
4. **Eis f, een buur die samenvalt met het midden bij een hypothese uit paragraaf 7**: "komt niet voor";
   het script weigert dan ook (lezing 36). Geen wijziging nodig.
5. **Paragraaf 8, "houdt geen toestand bij tussen runs"**: niet mechanisch omschreven. Gebouwd als
   lezing 53; de handmatige controle blijft verplicht.

## Open punten

- De kluisrun (paragraaf 10) is niet gebouwd; zie "Voor het latere kluisscript".
- De rekentijd van een hypothese met haken is niet gemeten (er mag geen hypothese op marktdata draaien
  buiten een run).
- De echte bevriezing wacht op het mergen van contract `ecbd30a` (checklist "Bevriezen").
