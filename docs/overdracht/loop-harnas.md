# Overdracht: harnas voor de verbeterloop (stap 0, bouwdeel)

Stand op 1 dec 2026, branch `claude/meting-loop-harnas-ddaed3`. De code van het harnas is af op commit
`82dc803`: de reviews en de verificatie zijn gedaan, en `app/scripts/loop/loop.ts` en `beoordeel.ts`
veranderen niet meer. De handleiding is `docs/algoritme-loop-harnas.md`; het contract is
`docs/algoritme-loop-plan.md` in de versie van commit `88830d2`.

**Volgende stap:** bevriezen volgens de checklist "Bevriezen" in de handleiding (contract `88830d2` mergen
en controleren, zelftoets, byte-vergelijking, `bevries`, de bevriezingscommit eerst in een wegwerpkloon
toetsen). Voor de rest, ook voor het logboek en de run-checklists, geldt de handleiding; de tekst hieronder is de
oorspronkelijke brief en de bouwgeschiedenis.

---

## 1. Oorspronkelijke brief (letterlijk)

Background (from the session that started this one):
Kader is een persoonlijke Android-app (map `app/`) die crypto-signalen geeft voor handelen op eToro: long-only, geen hefboom, dagcandles. Het koopadvies is "het mandje" (regel C). De eigenaar (Thom) heeft op 30 nov 2026 een verbeterloop goedgekeurd: tot 20 hypotheses tegen het mandje als kampioen, met beslisregels die vooraf vastliggen, en een eenmalige eindtoets op nooit bekeken data ("de kluis"). Het volledige contract staat in `docs/algoritme-loop-plan.md` op branch `claude/meting-algoritme-loop-ebd3dc` (NIET op jouw branch: je haalt het binnen met een merge). Dat contract is leidend voor alles wat je bouwt; deze brief vat alleen samen. Een andere sessie verwerkt op dit moment twee besluiten van Thom in dat contract (eis d(2): bijdrage per coin in geld en de vaste BTC-kern blijft staan; verwante variant streng begrensd), dus merge die branch opnieuw vlak voordat je de eisen implementeert en nog een keer voordat je oplevert. Jouw branch is afgetakt van `claude/meting-algoritme-vergelijk-4eb029` (Meting R, commit 20d2792): daar staat `app/scripts/meting-vergelijk.ts` en zijn in `app/scripts/meting-algoritme.ts` al exports en haken toegevoegd (`niveaus`, `tot`, `opKnip`, `knipVerlies`). Een derde sessie haalt de kluisdata op (`scripts/haal-kluis.mjs`, `data/kluis/`, `docs/kluis-data.md`); daar blijf je volledig vanaf, je leest of opent geen kluisdata. De map `data/` staat in `.gitignore`, dus je worktree heeft geen marktdata. Alle tekst in de repo is Nederlands, zonder em-dashes en zonder holle AI-zinnen (zie `CLAUDE.md`). Er is geen testsuite; verificatie is het script zelf draaien en reproduceren.

Task:
[WORKER-SESSION]
Task: Voer het bouwdeel van stap 0 uit het loopcontract uit: repareer het harnas zoals paragraaf 3 voorschrijft en bouw het beoordeelscript dat een hypothese tegen de negen eisen van paragraaf 5 legt, klaar om bevroren te worden. Bevriezen en de kampioen definitief doorrekenen doe je NOG NIET.

Scope:
- Controleer `git status --short --branch`. Merge `claude/meting-algoritme-loop-ebd3dc` in je branch (alleen `docs/algoritme-loop-plan.md` komt mee) en lees het contract helemaal, plus `docs/metingen.md` meting O, Q en R en `app/scripts/meting-algoritme.ts`, `meting-vergelijk.ts`, `meting-kansen.ts`.
- Bestanden: `app/scripts/meting-algoritme.ts` (alleen wat paragraaf 3 vraagt), nieuw `app/scripts/meting-loop.ts` (beoordelaar), een map voor baanbestanden zoals paragraaf 8 hem beschrijft, en een korte `docs/algoritme-loop-harnas.md` met hoe je het draait.
- Niets in `app/src/**`, niets aan `docs/algoritme-loop-plan.md` (dat is van de contract-sessie), niets met de kluis.
- Data: haal de marktdata op met `node scripts/haal-historie.mjs` (alle 148 coins) en `node scripts/haal-holdout.mjs`.

Wat er moet staan:
1. Reparatie volgens contract paragraaf 3: gat van meer dan 3 dagen (uit op de eerste open na het gat, mits binnen 0,2 tot 5 keer het laatste slot, anders laatste slot), sprong zonder gat (laatste slot, zoals nu), delisting (hoofduitkomst laatste slot, gevoeligheid -90%). De bestaande onderdelen (`ijk`, `uitstap`, `instap`, `selectie`, `combinatie`, `toets`, `lat`) en `meting-vergelijk.ts` moeten met de reparatie UIT byte-identieke uitvoer blijven geven; laat dat zien. Rapporteer hoeveel trades van de kampioen en van Nu door de reparatie een andere uitprijs krijgen en wat het met hun hoofdcijfers doet.
2. Datavastheid: een vaste einddatum als instelling, en een manifest met een SHA-256 per databestand dat in de repo komt, zodat drie loop-sessies in eigen worktrees aantoonbaar op identieke data rekenen. Het script weigert te draaien als de data niet met het manifest klopt. Bedenk hoe een andere worktree aan dezelfde data komt (opnieuw ophalen met dezelfde einddatum en controleren, of een pad als instelling) en beschrijf dat.
3. Beoordelaar `meting-loop.ts`: neemt een hypothese (een strategie-definitie uit een baanbestand, met haar instellingen en buurwaarden) en beantwoordt eis a tot en met i exact zoals het contract ze definieert: het hoofdgetal, de blokbootstrap (91 dagen, 20000 trekkingen, seed 20261130, de generator uit `maandVerschil`), a-K en a-0,05 met gehele getallen, bull en bear, het blok 2023, zonder beste jaar en zonder de 3 coins (volgens de LAATSTE versie van het contract), terugval, plateau, aantal trades, holdout, delisting. Uitvoer: één uitslagbestand, in één keer geschreven aan het einde, met per eis ja of nee en het getal erachter, en de uitkomst (verworpen, kandidaat, bewezen). Het print vooraf geen uitslaggetallen en weigert te draaien bij een niet-schone werkmap, zoals paragraaf 6 voorschrijft.
4. Strategie-interface breed genoeg voor H1 tot en met H8 uit paragraaf 7 (BTC-kern met gewichten, een andere poort met marge, uitstap in drie delen, selectie per maand met band, omzetvloer, gewichten naar rust, noodrem op de portefeuille), zonder H1 tot en met H8 zelf te implementeren of te draaien. Waar het bestaande harnas iets niet kan (deelposities, ongelijke gewichten, een portefeuille-brede regel), breid je het uit; noem elke uitbreiding in je rapport.
5. Zelfcontroles die GEEN hypothese-uitkomst prijsgeven: (a) de kampioen tegen zichzelf geeft hoofdgetal 0 en valt af op eis a; (b) Nu als uitdager tegen de kampioen wordt verworpen; (c) een kunstmatige uitdager "kampioen plus een vaste kleine dagelijkse opslag" haalt eis a; (d) de blokbootstrap geeft bij twee runs exact dezelfde p. Nu en de kampioen zijn al bekeken, dus hun uitkomsten mogen getoond worden.
6. Een commando `bevries` dat de git-hash van het harnas, de einddatum, het datamanifest en de dagreeks van de kampioen (hoofdset en holdout, met en zonder de delisting-gevoeligheid) vastlegt in een bestand in de repo. Bouw het en test het op een tijdelijke uitvoermap, maar commit GEEN definitieve bevriezing: dat gebeurt later, als paragraaf 10a van het contract is ingevuld.

Done when:
- Alles hierboven draait vanuit `app/` zonder fouten, de byte-identieke reproductie is aangetoond en de vier zelfcontroles kloppen.
- Een aparte reviewer heeft elke eis regel voor regel naast de tekst van het contract gelegd en gezocht naar vooruitkijken (elke beslissing op dag t gebruikt alleen data t/m het slot van t, uitvoering op de open van t+1), fouten in de kostenboekhouding bij deelposities en ongelijke gewichten, en plekken waar een hypothese-uitkomst kan uitlekken vóór de logboekcommit.
- Gecommit op je branch. Niet pushen, geen PR.

Constraints:
- Het contract is leidend. Is het dubbelzinnig of onuitvoerbaar, verzin dan geen eigen eis: kies de lezing die het dichtst bij de tekst blijft, zet hem onder "Gekozen lezingen" in `docs/algoritme-loop-harnas.md` en meld hem in je rapport.
- Draai geen enkele hypothese H1 tot en met H8 en geen "even proberen"-varianten. Elke run van een echte hypothese telt in de pogingenteller en hoort in het logboek.
- Open of lees geen bestanden in `data/kluis/`.
- Nederlands, geen em-dashes.

Process: implement (delegate to executor subagents with explicit model where useful), then run a SEPARATE oh-my-claudecode:code-reviewer (model opus) and a verifier subagent die de reproductie en de zelfcontroles zelf draait, fix findings, re-review.

Report back: what changed, verification evidence (reproductie, zelfcontroles, effect van de reparatie op kampioen en Nu), gekozen lezingen, open issues. Do not ask the user questions; make a reasonable choice and note it.

Shared notes folder for this group of sessions (outside the repo; read siblings' notes there, leave hand-over notes or large findings there instead of pasting them into messages): C:\Users\Thom\AppData\Roaming\Claude\side-session-notes\local_de2208c0-1446-4be5-ae65-773d0cb33771

## 2. Aanvullingen van de orchestrator (letterlijk)

Eén bericht, met twee aanvullingen (contract 07faca2 mergen; variantcontrole met schakelaar voor open punt 4):

> Het loopcontract is bijgewerkt naar commit 07faca2 op `claude/meting-algoritme-loop-ebd3dc`: merge die versie voordat je eis d(2) en de variantcontrole afrondt.
>
> Inhoudelijk anders dan 25039ed (bekijk `git diff 25039ed 07faca2`):
> 1. Wat een coin is: alleen voor eis d(2), de BTC-kern en het woord "BTC" in eis d tellen `SYM`, `SYM#1`, `SYM#2` samen als één coin. In de simulator en in de regels van de hypotheses blijft elk stuk een eigen coin.
> 2. Eis d(2): een positie die na de laatste dag nog open staat telt tegen het slot van `Positie.laatste`, met verkoopkosten; gelijkspel in de rangschikking gaat op tekencode (`<` in JavaScript); minder dan 3 coins om uit te kiezen betekent al die coins uitsluiten (bij een vaste kern zonder BTC); bij walk-forward telt per jaar Y elke in Y geopende positie, geschaald met het vermogen op 31 dec Y-1.
> 3. Varianten (paragraaf 6): een rijtje dat samen verschuift (H2 gemiddelden, H3 dagen) is één instelling; de integrator tekent alle drie de voorwaarden af en geeft alleen dan een `K` uit.
>
> Nog open in paragraaf 14 en dus NIET definitief: punt 1 (de kluis, paragraaf 10a) en punt 4 (of een variant een vast getal mag wijzigen, en zo ja met buren). Bouw de variantcontrole zo dat beide uitkomsten van punt 4 met een kleine wijziging te zetten zijn, en noem dat in je rapport. Verder verandert je opdracht niet.

Daarna kwam de opdracht tot deze overdracht, die "niet pushen" uit de brief vervangt door een push van deze branch (geen PR).

## 3. Wat af is

**Fase 1, commit 3513cd1** (`app/scripts/meting-algoritme.ts`), gebouwd door een opus-bouwer:

- Schakelaar `Strategie.reparatie?: boolean` (standaard uit) en `Strategie.delistingVerlies?: number` (alleen voor delisting-trades, 0.9 = uit op 0,1 x instap). `knipVerlies` (meting R) is ongewijzigd.
- `Coin` kreeg `ruw`, `ruwStart`, `laatsteStuk` en `tot`, gevuld door de geëxporteerde functie `coinsUitRuw(s, ruw, tot)` (r.104), die `laadSet` gebruikt; `ruwStart` via `ruw.indexOf(c[0])`. `stukken()` is ongewijzigd. (`stukNr` en `gatNaEinde` uit de eerste versie zijn weg, zie B1 en B10.)
- `Trade` kreeg `uitDatum`, `delisting` en optioneel `reparatie` (soort: `gat`, `gatSlot`, `sprong`, `delisting`, `doorlopend`, r.163). `handel()` (r.169) kreeg een 8e parameter `opties: HandelOpties`.
- Reparatieblok in `handel()` (r.215-244), alleen met de schakelaar aan en alleen als `laatste < i + maxDagen`; voorrang gat, sprong, delisting. `handel()` weigert de reparatie als de coin met een `tot` vóór de einddatum geladen is, en weigert een `delistingVerlies` buiten 0 tot 1.
- `portefeuille()` sluit op `p.t.uitDatum` (ook in het vangnet); met de schakelaar uit is dat dezelfde string als vroeger.
- Nieuw onderdeel `reparatie` (CLI: `npx tsx scripts/meting-algoritme.ts reparatie`) dat kampioen en Nu op de 148 coins en de holdout draait met reparatie uit, aan, en aan plus delisting -90%, en telt welke trades veranderen.
- Uitgebreide zelftoets onderaan het bestand (r.799 en verder: meelopende stop en vast doel, gat, gat buiten 0,2 tot 5x, gat plus sprong, sprong, delisting op slot en -90%, 4/3/1/0 dagen vóór de einddatum, gat tot na de einddatum, schakelaar uit, stuk precies op i+maxDagen, twee en drie stukken via `coinsUitRuw` (met een weggevallen middenstuk), `tot` vóór de einddatum, `delistingVerlies` buiten 0 tot 1, `portefeuille` met en zonder reparatie). Alles via `toets()`: een geslaagde zelftoets print niets, een mislukte schrijft naar stderr en zet de exitcode op 1, en een onverwachte fout binnen de toets telt als mislukte toets in plaats van de import te breken.

**Byte-identiteit (volgens de bouwer, niet onafhankelijk gecontroleerd):** `npx tsx scripts/meting-algoritme.ts x` voor x = ijk, uitstap, instap, selectie, combinatie, toets, lat, klimaat, en `npx tsx scripts/meting-vergelijk.ts` (heeft geen argumenten): 18 van 18 bestanden (stdout en stderr) identiek, zelfde SHA-256, basis gedraaid vóór de wijziging op dezelfde data. Het bewijs stond in de scratchpad van deze pc en gaat met de pc verloren; het moet op ai-workstation opnieuw.

**Effect van de reparatie (data t/m 2026-11-29, 1,5% per kant):**

| set | strategie | reparatie uit | reparatie aan | aan, delisting -90% | trades anders |
|---|---|---|---|---|---|
| 148 coins (143 reeksen) | kampioen | +78,6% / -70%, eind 59,35, 207 genomen | gelijk | gelijk | 0 |
| 148 coins | Nu | +18,3% / -92%, eind 3,26, 688 genomen | gelijk | gelijk | 0 |
| holdout (359 reeksen) | kampioen | +40,3% / -75%, eind 10,84, 259 genomen | gelijk | +37,2% / -79%, eind 9,28 | 1 (ANT) bij -90% |
| holdout | Nu | -11,9% / -97%, eind 0,41, 660 genomen | gelijk | -14,6% / -98%, eind 0,33 | 2 (COCOS#2, OMNI) bij -90% |

(CAGR / maximale terugval.) Met de reparatie aan verandert de hoofduitkomst nergens: geen trade van kampioen of Nu loopt in een portefeuille tegen een gat-uitstap aan. Los van de portefeuille (elk signaal apart, scratchscript) raakte de gat-tak op de 148 coins 59 signalen, allemaal CVC#1 (gat 2022-12-09 tot 2023-05-12). Op de 148 coins houdt geen enkel bestand vóór de einddatum op; op de holdout zijn 118 bestanden gedelist. Dit klopt met R6 in meting R.

## 4. Gereviewd

Fase 1 is gereviewd. De eerste review (aparte opus code-reviewer) gaf de bevindingen B1 tot en met B11, verwerkt in bc871c7 (zie paragraaf 7). De herreview van bc871c7 vond geen kritieke of hoge bevinding; de lage punten daaruit (`tot` op `Coin` en de weigering in `handel()`, een toets met drie stukken, de vangst van een onverwachte fout in de zelftoets, de twee oude `console.assert`s naar `toets()`, `delistingVerlies` binnen 0 tot 1, `minStop` en `crash` van de basis in onderdeel `reparatie`, en het commentaar bij 0 dagen) zijn verwerkt in de eerste commit van fase 2.

## 5. Half af

Fase 2 deel A staat in `app/scripts/loop/` (`loop.ts`, `data-manifest.json`, de drie lege baanbestanden, `uitslag/`). `beoordeel.ts` en `docs/algoritme-loop-harnas.md` bestaan nog niet (deel B).

## 6. Niet begonnen

Alles van punt 2 tot en met 6 uit de brief: datavastheid (einddatum-instelling, manifest, kopieercommando), simulator en strategie-interface voor H1 tot en met H8, beoordelaar (eis a tot en met i en uitkomst), variantcontrole met schakelaar voor open punt 4, runprotocol, zelfcontroles, `bevries`, `docs/algoritme-loop-harnas.md`, en daarna review en verificatie. De uitgewerkte brief voor fase 2 staat hieronder in paragraaf 10.

## 7. Gekozen lezingen tot nu toe

Fase 1 (reparatie):
1. Houdtijd bij een gat-uitstap telt in candles en telt niet opnieuw: de candle na het gat valt per definitie binnen `i + maxDagen` (stuk-einde < i+maxDagen). Uit op de open van die candle, ook als dat in kalenderdagen veel later is (CVC#1: vijf maanden). Stop en doel worden op die candle niet getoetst.
2. Een stuk dat precies op `i + maxDagen` eindigt: houdtijd om, uit op het slot, geen reparatie.
3. "Laatste stuk" is letterlijk het laatste bewaarde stuk; delisting vereist ook dat er na het stuk t/m de einddatum geen candle meer in het ruwe bestand staat (een candle na de einddatum telt als afwezig, lezing 6).
4. Dagen tot de einddatum als datumverschil: meer dan 3 is delisting, 1 tot 3 doorlopend, 0 via de bestaande code.
5. Doorlopend: `af = false`, `uitDatum = eindDatum`, uitprijs het laatste slot.
6. Een candle na de einddatum telt als afwezig (vervangt de eerdere lezing `gatNaEinde`, vervallen door B1). Een gat dat tot na de einddatum loopt valt dus onder delisting of doorlopend, gerekend vanaf de laatste candle van het stuk: 3 dagen of minder vóór de einddatum is doorlopend, meer dan 3 dagen is delisting. Dat gaat alleen over de afhandeling na een gegeven stuk: dan geeft dezelfde coin dezelfde uitkomst, of de set met `tot` geladen is of niet. Zonder `tot` kan `stukken()` een bestand wel anders knippen (candles na de einddatum horen dan bij het laatste stuk), daarom laadt fase 2 elke set met `tot` = de einddatum. Kwam in de data niet voor.
7. `delistingVerlies` werkt alleen met `reparatie` aan; anders gooit `handel()` (en `portefeuille()`/`losseTrades()` bij de `Strategie`) een fout.
8. `opKnip` blijft true bij gat buiten 0,2 tot 5x, sprong en delisting; false bij gat-uitstap op de open en bij doorlopend.
9. Onderdeel `reparatie` telt per genomen trade hetzelfde signaal onder de andere instelling.

Na de review van fase 1 (bevindingen B1 tot en met B11):
13. Een doorlopende positie wordt in `portefeuille()` op het slot van de einddatum gesloten met verkoopkosten, net als elke positie die op de einddatum nog loopt. Het contract (paragraaf 3) zegt "blijft open en wordt gewaardeerd op het laatste slot"; het verschil is alleen formeel (de verkoopkosten op de laatste dag gelden voor elke open positie).
14. Een gat is een tijdsverschil van meer dan 3 dagen tussen twee candles, zoals `stukken()` knipt; precies 3 dagen is geen gat. De factor 0,2 en 5 tellen als binnen, ook zoals `stukken()`; `handel()` gebruikt dezelfde uitdrukkingen.

Wat de review veranderde (commit na aee5218): een candle na de einddatum telt in `handel()` als afwezig en de soort `gatNaEinde` is weg (B1); het onderdeel `reparatie` laadt alle sets met `tot` = einddatum en telt de bestanden per einddag-categorie (B2); `handel()`, `portefeuille()` en `losseTrades()` gooien een fout bij reparatie zonder ruw bestand of geldige `ruwStart`, bij `delistingVerlies` zonder reparatie (B3) en bij `knipVerlies` samen met reparatie (B8); de route van ruwe candles naar `Coin[]` is de geëxporteerde functie `coinsUitRuw()`, getoetst met een bestand van twee stukken (B4); een volgende candle zonder gat en zonder sprong is een fout in plaats van het label `sprong` (B5); de zelftoets dekt nu de grenzen 3 dagen, 0,2x en 5x (gelijk aan `stukken()`), een gat direct na de instapcandle, het vangnet en `portefeuille()` met doorlopend en delisting (ook -90%, met kosten), en een mislukte toets schrijft naar stderr en zet de exitcode op 1 (B7); het onderdeel `reparatie` print een eigen kop met 1,5% per kant en rekent de einddagen met datumstrings (B9); `stukNr` is weg (B10). B6 en B11 zijn lezing 13 en 14. Met de schakelaar uit veranderen geen rekenpaden en geen bestaande prints.

Al besloten voor fase 2 (nog te bouwen):
10. Bestandsnamen volgens contract paragraaf 8 (`app/scripts/loop/loop.ts` en `app/scripts/loop/beoordeel.ts`) in plaats van `app/scripts/meting-loop.ts` uit de brief: het contract is leidend.
11. Walk-forward wordt niet gebouwd (H1 tot en met H8 hebben vaste instellingen); een hypothese met een keuzeset wordt geweigerd met een melding. Open punt.
12. Eis d(1): bij gelijke jaarsommen telt het vroegste jaar.

Fase 2, deel A (datavastheid en simulator in `app/scripts/loop/loop.ts`):
15. Elke set (de 148, de 57 voor de breedte, de holdout) wordt geladen met `tot` = de einddatum, ook voor de kampioen en Nu, en de reparatie staat aan voor de kampioen, Nu en elke uitdager. Onderdeel `lat` laadt zonder `tot`; de zelftoets toont dat de kampioen zoals `lat` hem bouwt (reparatie uit) met en zonder `tot` dezelfde dagreeks geeft (2572 van 2572 dagen gelijk met `Object.is`), omdat geen bestand een candle na de einddatum heeft (de datacontrole weigert dat).
16. Verkopen door een regel (daghaak, de kern die uit moet): op de open van de eerste candle van die coin op of na de beslisdag, als dat eerder is dan de eigen uitstap. Heeft het stuk geen candle meer, dan blijft de eigen uitstap staan (gat-uitstap, delisting of doorlopend); bij een gat is dat ook de eerste open daarna. Tot die open staat de positie op het laatste slot. Zo'n verkoop telt als afgerond en heeft geen reparatiesoort.
17. Volgorde op de open: eerst de eigen uitstappen op de open, dan de verkopen door een regel, dan de kern (verkopen, of kopen als hij aan moet en niet belegd is), dan het mandje. Bij een krappe kas gaat de kern dus voor het mandje.
18. De kern heeft geen stop, geen doel en geen houdtijd (stop 0, doel oneindig); hij gaat uit door de kernregel, een reparatie-uitstap of het einde van de periode. Hij koopt alleen op een dag waarop zijn coin een candle heeft, met `min(deel x vermogen van gisteren, kas)`. Hij telt niet als plek van het mandje, en het mandje mag dezelfde coin kopen. "Pas na de uitstapdag opnieuw" (`vrijNa`) geldt per herkomst.
19. Deelposities: het bedrag in gelijke delen, elk deel een eigen `handel()` met `low20` vervangen door het laagste van N dagen inclusief de dag zelf; de plek is vrij als alle delen uit zijn, en "pas na de uitstapdag opnieuw" rekent vanaf het laatste deel. Alleen met een uitstap van soort `low20` (U4: beginstop 3x ATR, 365 dagen), anders weigert de simulator.
20. Een haak ziet de stand na het slot van gisteren: `posities()` is de stand vóór de verkopen op de open, bars hebben geen `instap`, alles is bevroren. Of een coin op de signaaldag een bar heeft, hangt in het harnas (`laadCoin`) af van of zijn volgende candle de dag erna is; dat is geen prijs en blijft zo, zodat de kampioen gelijk blijft. "Coins met een bar die dag" (H4) zijn dus de coins die de dag erna handelen.
21. Mediane dagomzet: over de laatste N candles van het stuk t/m de signaaldag (candles, geen kalenderdagen), bij een even aantal het gemiddelde van de twee middelste. Sinds fix 1 (contract lezing 8): de ondergrens van 90 candles ligt vast in `omzetMediaan` zelf; minder dan 90 geeft `null`, 90 of meer maar minder dan N de mediaan over de candles die er zijn.
22. Kandidaten die de daghaak teruggeeft gaan sinds fix 1 door de instapregel met de poort van die dag, tenzij de regel `Haken.kandidatenZonderPoort` aanzet. `standaard()` laat sinds fix 1 de uitgesloten coins weg (H7: `S` zonder uitgesloten coins). Uitsluiten, "al in het mandje", "pas na de uitstapdag opnieuw" en "de volgende candle is morgen" gelden altijd.
23. Bedraghaak: een bedrag onder 1e-9 slaat die kandidaat over en gaat door met de volgende; een lege kas stopt het kopen (zonder haak stopt een bedrag onder 1e-9 het kopen, zoals in `portefeuille()`).
24. Een trade (eis g) is een positie-id (`SimUitkomst.trades`): delen samen één, kernposities en lopende posities tellen mee. Voor eis d(2) staat elk deel apart in `posities` met zijn eigen `bedrag`.
25. De poorthaak wordt vanaf de tweede dag van de periode één keer per dag aangeroepen. Een poort met een toestand die eerder begint (H2: vanaf candle 200) bouwt die toestand zelf op uit `btcCandles()` en (sinds fix 1) `btcEma(lengte)`, die de hele BTC-historie van de Markt t/m de signaaldag geven. De breedte-eis komt alleen uit `breedteStijgt()`, die in de kluis met de optie `breedteVervaltOnder20` "klopt" geeft waar de eis vervalt.
26. Uitsluiten geldt voor het mandje. Bij een kernregel wordt BTC nooit uitgesloten: sinds fix 1 weigert de simulator een kern met BTC in de uitgesloten set.
27. De kern zoekt zijn coin in `SimOpties.kernCoins`, standaard de handelset. Op de holdout staat geen BTC; zie gat 1 hieronder. Sinds fix 1: de kern is alleen BTC, en zonder BTC in de set zonder `kernCoins` weigert de simulator. Poort, bull-dagen, ijklijnen en de Blik lezen BTC uit de `Markt` van de run (`bouwMarkt()`), zodat de kluis met dezelfde code een andere BTC-reeks kan gebruiken.

Gaten in het contract (niet gewijzigd, voorstel erbij):
1. Eis h bij H1: de holdout bevat geen BTC. Het contract zegt niet of de kern op de holdout BTC uit de hoofdset koopt. Voorstel: wel (`kernCoins` = de hoofdset), naar analogie van "zelfde poort uit BTC" in eis h; de integrator legt het vast vóór de run van H1.
2. H8: "op die dag wordt de top gelijkgesteld aan het slotvermogen". Bij een poort die op de signaaldag openspringt is "die dag" de signaaldag (het slot dat op de open bekend is) of de dag van de open. Voorstel: het slot van de signaaldag, want het slot van de dag van de open is op die open nog niet bekend.
3. H7: "de 5 rustigste coins van die signaaldag": uit alle coins met een bar, of alleen die de instap kiest (poort open), en tellen bij eis d(2) uitgesloten coins mee? Voorstel: de 5 rustigste uit de standaardlijst, met uitgesloten coins eruit, zodat S over dezelfde coins gaat als die gekocht kunnen worden.
4. Eis d(2) noemt posities die "na de laatste dag van de periode nog in de open posities" staan. Met `tot` gaat elke lopende positie op de laatste dag uit op het slot van die dag (uitdatum = de einddatum, `af` false), dus die verzameling is in de praktijk leeg; de bijdrage is dezelfde (het slot van de laatste dag met verkoopkosten). Geen wijziging nodig.
5. Niet het contract maar de werkwijze: `.gitignore` sluit `*.log` uit, dus `loop/uitslag/<id>.log` uit het runprotocol komt alleen met `git add -f` in een commit (of met een andere extensie).

## 8. Data

- Einddatum: **2026-11-29** (laatste BTC-candle). Eerste periodedag 2019-11-15.
- Opgehaald vanuit de worktree-root met `node scripts/haal-historie.mjs 9` en `node scripts/haal-holdout.mjs` (tegelijk gedraaid).
- Stand: `data/historie/` 149 bestanden (148 coins plus `_fng.json`), BTC 3284 candles van 2017-12-03 t/m 2026-11-29. `data/holdout/` 353 bestanden (352 coins plus `_verslag.json`), 118 gedelist; TTWOB gaf geen data. Na het knippen 143 reeksen in de 148-set, 359 in de holdout.
- `data/` is gitignored en wordt dus NIET meegepusht. Opnieuw ophalen geeft andere data: `haal-historie.mjs` begint op Date.now() min 9 x 365 dagen (het eerste candle schuift per dag op, en daarmee elke EMA), het laatste candle is de dag vóór het ophalen, en Binance laat paren vallen. Op ai-workstation wordt de data dus opnieuw opgehaald, krijgt de einddatum een nieuwe waarde (de laatste BTC-dag bij het bevriezen, contract paragraaf 4), en moeten de effectcijfers hierboven opnieuw gedraaid worden. Het datamanifest wordt pas op ai-workstation gemaakt.
- In `app/` was `npm ci --ignore-scripts` nodig voordat `npx tsc --noEmit` en de scripts draaiden.

## 9. Niet geverifieerd

- Fase 1 is gereviewd (eerste review B1 tot en met B11, verwerkt in bc871c7; herreview zonder kritieke of hoge bevinding, zie paragraaf 4).
- De byte-identiteit is op ai-workstation opnieuw aangetoond tegen de basisuitvoer van 20d2792 op dezelfde data (`/home/thom/dev/Kader-loop-bewijs/basis/`, buiten de repo), na de lage punten van de herreview opnieuw (`head2/`).
- De effectcijfers in paragraaf 3 gelden voor de data van de oude pc; de data van ai-workstation (einddatum 2026-11-29, `/home/thom/dev/Kader-loop-data/`) gaf bij `reparatie` dezelfde tabel.

## 10. Eerstvolgende drie stappen

1. Op ai-workstation: branch ophalen, `npm ci --ignore-scripts` in `app/`, data ophalen (commando's hierboven), en de byte-identiteit opnieuw aantonen: draai de 9 commando's op de code van 20d2792 (bijvoorbeeld in een tweede worktree met dezelfde `data/` erin gekopieerd) en op HEAD, en vergelijk stdout en stderr byte voor byte. Draai `npx tsx scripts/meting-algoritme.ts reparatie` opnieuw voor de effectcijfers.
2. Laat fase 1 door een aparte opus code-reviewer bekijken: elke regel naast contract paragraaf 3, vooruitkijken, boekhouding in `portefeuille()` (sluiten op `uitDatum`, waardering tijdens een gat, eeuwig open of dubbel sluiten), byte-identiteit met de schakelaar uit, of de zelftoets onafhankelijk uitgerekende verwachtingen heeft. Fix bevindingen en review opnieuw.
3. Bouw fase 2 volgens de brief hieronder (opus-bouwer), daarna een aparte opus code-reviewer en een verifier die de zelftoets en de proefbevriezing zelf draait.

## 11. Uitgewerkte brief voor fase 2 (zoals hij aan de bouwer ging, ongewijzigd)

Twee dingen zijn sindsdien anders: de data en de einddatum komen op ai-workstation opnieuw (zie paragraaf 8, dus "2026-11-29" en de bestandsaantallen hieronder gelden niet meer), en de pushregel is vervangen door deze overdracht.

Je werkt in de git-worktree (branch claude/meting-loop-harnas-ddaed3). Kader is een persoonlijke crypto-analyse-app; dit is meetwerk in `app/scripts/`. Alle tekst in de repo (commentaar, uitvoer, docs) is Nederlands, zonder em-dashes (gebruik komma, punt, dubbele punt of haakjes) en zonder holle AI-zinnen. Geen testsuite: verificatie is scripts draaien. Marktdata staat in `data/historie/` en `data/holdout/`; `data/` is gitignored.

HARDE VERBODEN
- Niets in `app/src/**` wijzigen. `docs/algoritme-loop-plan.md` niet wijzigen. `app/scripts/meting-algoritme.ts` NIET wijzigen (heb je er echt iets uit nodig dat niet geëxporteerd is, stop dan en meld het).
- NOOIT iets in `data/kluis/` openen, lezen of listen.
- Draai GEEN hypothese H1 tot en met H8 en geen "even proberen"-variant op echte data, ook niet een deel ervan (geen BTC-kern, geen andere poort, geen omzetvloer enzovoort op de echte coins). Test de uitbreidingen alleen op zelfgemaakte candles met een bekende uitkomst. Op echte data draai je alleen de kampioen, Nu, de ijklijnen en de kunstmatige zelfcontroles hieronder.
- Geen PR, geen definitieve bevriezing committen.

Stap 1: merge en lezen.
1. `git status --short --branch`. Merge de laatste versie van het contract: `git merge --no-edit claude/meting-algoritme-loop-ebd3dc` (alleen `docs/algoritme-loop-plan.md` mag veranderen).
2. Lees `docs/algoritme-loop-plan.md` HELEMAAL. Het is leidend; deze brief vat alleen samen. Waar de brief en het contract verschillen, volg het contract en noteer het.
3. Lees `app/scripts/meting-algoritme.ts` (met de reparatie van commit 3513cd1), `app/scripts/meting-vergelijk.ts`, en het begin van `app/scripts/meting-kansen.ts` (poortOpen, poortBekend, btcBoven200). Kampioen = regel C op de 148 coins (laadSet(MAP_57, KLIMAAT_UNIVERSUM) plus de andere 91 van STANDAARD_UNIVERSUM, zoals onderdeel `lat`), I1 + U4, 5 plekken, rang 'rustig', kosten 0.015, reparatie aan. Nu = I0 + U0, 10 plekken, kosten 0.015, reparatie aan. Periode: `btc.datum.filter(poortBekend)` t/m de einddatum, eerste dag 2019-11-15 (assert dat).

Bestanden (contract paragraaf 8 is leidend voor de namen):
- `app/scripts/loop/loop.ts`: het gedeelde loopscript (laden, simuleren, bootstrap, uitslagbestand, CLI).
- `app/scripts/loop/beoordeel.ts`: eis a tot en met i en de uitkomst.
- `app/scripts/loop/baan-poort.ts`, `baan-uitstap.ts`, `baan-selectie.ts`: lege baanbestanden (lege lijst hypotheses, met het type en een commentaarblok dat uitlegt hoe een hypothese erin komt). Geen H1 tot en met H8 implementeren.
- `app/scripts/loop/data-manifest.json` (komt in de repo) en een plek voor de einddatum-instelling.
- `app/scripts/loop/uitslag/` voor uitslag- en logbestanden.
- `docs/algoritme-loop-harnas.md`: kort, hoe je het draait, plus "Gekozen lezingen" en "Open punten".

1. Datavastheid.
- Einddatum als vaste instelling (de laatste BTC-dag in data/historie; contract paragraaf 4). Alle sets laden met `tot` = einddatum.
- Manifest: SHA-256 en grootte per bestand van `data/historie/*` en `data/holdout/*` (alle bestanden, ook `_fng.json` en `_verslag.json`), plus de einddatum. Commando `manifest` maakt hem (weigert te overschrijven zonder expliciete vlag). Elke run, zelftoets en bevriezing controleert de data tegen het manifest vóór de eerste uitvoer en weigert bij één afwijking (ook een extra of ontbrekend bestand).
- Een andere worktree komt aan dezelfde data via een commando dat de bestanden uit een op te geven map kopieert naar de eigen `data/historie` en `data/holdout` en elke hash controleert (weigert bij afwijking). Opnieuw ophalen is GEEN betrouwbare route (zie paragraaf 8). Beschrijf dat in de doc, en raad aan de data één keer naar een vaste map buiten de worktrees te kopiëren.
- `bevries` controleert dat de einddatum de laatste BTC-dag is.

2. Simulator en strategie-interface. Bouw in loop.ts een algemene portefeuillesimulator. Eisen:
- Met de hypothese uitgeschakeld (de kampioen) moet hij `portefeuille()` uit meting-algoritme.ts met reparatie aan BIT VOOR BIT reproduceren (elke dagwaarde gelijk met Object.is), op de hoofdset, op de holdout, en met `delistingVerlies: 0.9`. Ook voor Nu. Houd daarvoor exact dezelfde rekenvolgorde aan als `portefeuille()`. Dit is zelfcontrole (e).
- Uitbreidingen die H1 tot en met H8 (contract paragraaf 7, lees elke regel-alinea) nodig hebben, elk met een zelftoets op gemaakte candles met een met de hand uitgerekende uitkomst:
  - posities met een id in plaats van een sleutel per symbool, met een herkomst (`kern` of `mandje`), zodat dezelfde coin twee keer open kan staan (H1);
  - ongelijke bedragen: het bedrag per nieuwe instap komt uit een haak (H1: deel van het vermogen; H7: `vermogen x min(0,35; (1/natr)/S)`), altijd begrensd door de kas zoals in het harnas;
  - deelposities (H3): een positie in delen, elk deel met een eigen meelopende stop (laagste van N dagen inclusief de dag zelf, alleen omhoog) en kosten van 1,5% per deel over zijn eigen bedrag; de plek is vrij als alle delen uit zijn; hoogstens 365 dagen; de reparatie van paragraaf 3 geldt per deel;
  - een andere poort (H2): een poortfunctie per datum, gebouwd uit BTC-candles van de hoofdset en de breedte van de 57 (stijgt t.o.v. 20 dagen eerder), met een toestand die doorloopt; de poort stuurt alleen de instap;
  - selectie en rangorde per dag uit alle coins met een bar die dag, met eigen filters (H5/H6: mediane dagomzet slot x volume over de laatste 90 dagen inclusief de signaaldag, minder dan 90 candles telt niet mee; H4: herziening op de eerste dag van de maand met band);
  - portefeuille-brede regels: verkopen op de open van de volgende dag (H4 vervanging, H8 noodrem op het slotvermogen ten opzichte van de top, met blokkade van nieuwe instappen tot de poort van dicht naar open springt). Leg vast wat er gebeurt als een coin op die open geen candle heeft;
  - een kernregel (H1): BTC aan/uit op het BTC-slot van gisteren boven de EMA200, kopen of verkopen op de open;
  - uitsluiten van coins (eis d(2)): een set coin-namen die niet gekocht mogen worden, voor elke herkomst.
- Geen vooruitkijken: een haak die op de open van dag k beslist, krijgt alleen data t/m het slot van dag k-1. Maak dat zo structureel mogelijk, en schrijf er een zelftoets voor die faalt als een haak data van dag k of later kan zien.
- Een "trade" (eis g) is een geopende positie, ook als hij aan het einde nog loopt; bij H3 is de hele positie één trade; kernposities tellen mee.
- Walk-forward hoeft niet gebouwd: een hypothese die een keuzeset opgeeft moet het script weigeren met een duidelijke melding. Zet dit onder "Open punten".
- Noem elke uitbreiding van het harnas in het rapport.

3. Beoordelaar (beoordeel.ts), exact volgens contract paragraaf 5 (laatste versie).
Begrippen: `g(t) = ln(V(t)/V(t-1))`, n dagen met een g; `d(t) = g_uit(t) - g_kamp(t)`; hoofdgetal = gemiddelde van d; bull-dag t als `btcBoven200(datum[t-1])`.
- a: bootstrap met blokken van 91 dagen, per blok één start `floor(rnd() * n)`, kringvormig, `ceil(n/91)` blokken aaneen en afgekapt op n; 20000 trekkingen; `aantal` = trekkingen met gemiddelde <= 0; generator als `maandVerschil` (`s = (Math.imul(s, 1664525) + 1013904223) >>> 0; rnd = s / 4294967296`, de update vóór het eerste getal), seed 20261130, voor elke test opnieuw begonnen. a-K: `aantal * K < 2000`; a-0,05: `aantal < 1000`; hoofdgetal > 0 hoort bij a. Een p van 0 rapporteren als "kleiner dan 1/20000".
- b, c, d(1), d(2), e, f, g, h, i precies zoals de tabel. Bij d(2) de nieuwste tekst: bijdrage in geld per positie `stuks x uitprijs x (1 - kosten) - bedrag` (bedrag inclusief instapkosten, kosten 1,5%), uitprijs van het gerepareerde harnas zonder de gevoeligheid; een positie die na de laatste dag nog in de open posities staat telt tegen `Positie.laatste` met verkoopkosten; alleen hier (en voor de BTC-kern en het woord "BTC") is een coin het symbool vóór `#`; rangschikking hoogste eerst, gelijkspel op tekencode (`<`); minder dan 3 coins om uit te kiezen = al die coins uitsluiten; bij een vaste BTC-kern worden de 3 gekozen uit de coins anders dan BTC en blijft de kern staan; dezelfde 3 coins voor uitdager en kampioen; de poort blijft ongewijzigd. Bij H3 telt elk deel als eigen positie met zijn deel van het bedrag. d(1): bij gelijke jaarsommen het vroegste jaar.
- e: terugval zoals `uitslag()` (lopende piek vanaf de eerste dag).
- f: de baanbestand-definitie geeft per getalsinstelling de midden- en buurwaarden expliciet; de beoordelaar draait elke buur met de rest op het midden. Een rijtje dat samen verschuift is één instelling. Optioneel een controle die de afronding narekent, als waarschuwing.
- h: de uitdager draait opnieuw op de holdout (zelfde periode, zelfde poort uit BTC van de hoofdset en de breedte van de 57), de kampioen komt uit de bevroren holdoutreeks.
- i: de uitdager met delisting op -90% tegen de bevroren kampioenreeks met die regel.
- Uitkomst: verworpen / kandidaat / bewezen precies als de tabel. Een controlehypothese (H6) heeft als enige uitkomst "gemeten" plus het antwoord op de controlevraag.
- Neem in het uitslagbestand ook het hoofdgetal over 1 jan 2020 t/m de einddatum op (paragraaf 9, "sterkste"), als extra getal, geen eis.
- K komt uit de hypothesedefinitie in het baanbestand; weiger een K die geen geheel getal >= 41 is.

4. Variantcontrole (contract paragraaf 6, versie 07faca2). Een hypothesedefinitie kan een variant zijn (id eindigt op `v`, `variantVan`, de ene wijziging met soort instelling/regelonderdeel/vast getal, de genoemde faaleis, en de aftekening van de integrator voor voorwaarde 1, 2 en 3). Het script controleert wat mechanisch kan en weigert anders: de ouder bestaat en heeft een uitslagbestand met uitkomst verworpen; de genoemde eis staat daar als nee; geen nieuwe instellingen; een nieuw midden is na afronding niet gelijk aan een gemeten midden of buur van de ouder (bij een rijtje element voor element); alle drie de aftekeningen staan op ja; een variant krijgt zelf geen variant. Open punt 4 in contract paragraaf 14 is nog niet beslist: maak één schakelaar met drie standen (toegestaan zonder buren, zoals de huidige tekst van paragraaf 6; toegestaan met buren op 0,7x en 1,4x en eis f; verboden), standaard op de huidige tekst, zodat het besluit met een wijziging van één regel te zetten is.

5. Runprotocol (contract paragraaf 3 en 6), commando `run <baan> <id>`. In deze volgorde, en vóór stap 6 GEEN enkel uitslaggetal (geen hoofdgetal, p, eis, ook geen aantallen trades of rendementen van de uitdager) naar stdout of stderr:
1. Weiger als `git status --porcelain` niet leeg is. Print de HEAD-hash.
2. Bereken en print de git-hashes uit paragraaf 3 punt 1 (tree `app/src/engine/`, blobs van `app/package-lock.json`, `meting-algoritme.ts`, `meting-kansen.ts`, `docs/algoritme-loop-plan.md`, `loop/beoordeel.ts`, `loop/loop.ts`) en de hash van het baanbestand; weiger bij afwijking van het bevriezingsbestand.
3. Data tegen het manifest; einddatum gelijk aan de bevroren einddatum.
4. Met de hypothese uitgeschakeld de bevroren kampioenreeks bit voor bit reproduceren (hoofdset); anders ongeldig.
5. Rekenen (hoofdset, buren, holdout, delisting, de herruns van d(2) voor uitdager en kampioen). Alleen voortgang zonder getallen uit de uitslag.
6. Eén uitslagbestand `loop/uitslag/<id>.json` in één schrijfactie aan het einde (per eis ja/nee plus het getal, de uitkomst, K, de hashes); weiger te draaien als dat bestand al bestaat. Pas daarna mag een samenvatting op het scherm.
Alles wat het script naar stdout en stderr schrijft gaat ook naar `loop/uitslag/<id>.log` (die wordt meegecommit). Het bevriezingsbestand kan via een optie uit een andere map komen (voor tests).

6. Zelfcontroles, commando `zelftoets`. Geeft geen hypothese-uitkomst prijs; Nu en de kampioen zijn al bekeken en mogen getoond worden.
(a) de kampioen tegen zichzelf: hoofdgetal precies 0 en eis a valt af;
(b) Nu als uitdager tegen de kampioen, volledige beoordeling a tot en met i: verworpen (Nu heeft geen getalsinstellingen; leg vast hoe f dan uitvalt);
(c) een kunstmatige uitdager "kampioen plus een vaste kleine dagelijkse opslag" (bijvoorbeeld g + 0,0001 per dag): haalt eis a (ook a-K bij K = 41);
(d) de blokbootstrap twee keer op dezelfde d: exact hetzelfde `aantal`;
(e) de simulator met de hypothese uitgeschakeld is bit voor bit gelijk aan `portefeuille()` (kampioen en Nu, hoofdset, holdout, delisting -90%);
plus de synthetische toetsen van de uitbreidingen en van de anti-vooruitkijk-toets. Elke controle print ja of nee; het commando eindigt met exitcode 1 als er één faalt.

7. Commando `bevries`. Legt vast in een JSON-bestand: de git-hashes uit paragraaf 3 punt 1, de commit-hash, de einddatum, het datamanifest (of zijn SHA-256 plus het pad), en de dagreeksen (datums en vermogen, exacte doubles) van de kampioen op de hoofdset en de holdout, elk met en zonder delisting -90%, plus de ijklijnen BTC houden, BTC boven EMA200 en Nu op de hoofdset, elk met een SHA-256. Standaardpad `app/scripts/loop/bevroren.json`; weigert te overschrijven; weigert een echte bevriezing als de werkmap niet schoon is of als het contract nog "OPEN" markeringen in paragraaf 10a of 14 heeft. Een proefstand (`--proef --uit <map>`) slaat die twee weigeringen over en schrijft naar een tijdelijke map. Test: bevries in proefstand naar een tijdelijke map, en laat zien dat de reproductiecontrole van stap 5.4 tegen die proefbevriezing slaagt en faalt als je één getal in een kopie van het bestand verandert. Commit GEEN bevroren.json.

Doc `docs/algoritme-loop-harnas.md`: kort, hoe je data krijgt, manifest, zelftoets, bevries, een run; wat elke uitbreiding doet; "Gekozen lezingen" (de nieuwe plus die van fase 1 uit paragraaf 7 van deze overdracht); "Effect van de reparatie" (opnieuw gedraaid op de nieuwe data); "Open punten".

Afronden: `npx tsc --noEmit` in `app/` slaagt; `zelftoets` en de proefbevriezing draaien en hun uitvoer bewaren; eigen wijzigingen nakijken op TODO's, placeholders en onafgemaakte takken; committen (geen `data/`, geen bevroren.json, geen uitslagbestanden van proeven).
