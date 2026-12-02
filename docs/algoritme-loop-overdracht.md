# Overdracht: de verbeterloop van het Markt-algoritme (30 nov 2026)

Voor de Fable 5.2-sessie op ai-workstation die het orchestreren overneemt. De vorige orchestrator draaide op een andere pc en is gestopt. Alles wat je nodig hebt staat hier, in `docs/algoritme-loop-plan.md` (het contract, leidend) en in `docs/overdracht/` op de andere branches.

## 1. De opdracht van Thom

Letterlijk, 30 nov 2026:

> Ik wil dat je onderzoek gaat doen naar het algoritme dat we nu al een paar keer veranderd hebben. We hebben een paar weken geleden het mandje geïntroduceerd, maar daarvoor hadden we ook een algoritme. Laat het kansen-scherm en dit copy trader story eventjes buiten, maar ik wil dat je echt een vergelijking gaat trekken: welk algoritme van de twee was nu daadwerkelijk beter voor kader, en welk algoritme echt gewoon beter wint en zou optimaliseren. Ik snap dat dat in een bear market lastig is, maar je doet dit dan met gewoon bull markets, alhoewel een bear market meenemen in je analyse geen slechte keuze is. Ik wil dat je meerdere agents tegelijkertijd of sessies tegelijkertijd gaat starten en een loop voorbereidt om echt tot een goed, sterk algoritme te komen. Ik accepteer geen nee voor een antwoord. Snap wat ik bedoel? Het moet echt gewoon ijzersterk worden: ofwel hetgeen wat we al hadden, of hetgeen wat we nu hadden, of beter dan dat het was.

Thom keurde het loopplan goed met "Akkoord, start". Later: "Doe een volledige handover naar een Fable 5.2 sessie op ai-workstation zodat deze pc gewoon uit kan. [...] En ga verder op ai-workstation op dezelfde manier".

## 2. Werkwijze (zo ging het, zo gaat het verder)

- Jij bent orchestrator: lezen, plannen, sessies en subagents aansturen. Bouwen, draaien en committen gebeurt in werksessies (eigen worktree, brief begint met `[WORKER-SESSION]`) of subagents, altijd met een expliciet model: opus voor harnas, loop en kluis, sonnet voor data en documenten, haiku voor mechanisch werk.
- Na elke bouwer een aparte reviewer (code-reviewer, verifier of critic). Een bouwer keurt nooit zijn eigen werk.
- Een rapport van een sessie is geen bewijs: lees zelf de diff en de cijfers voordat je iets aan Thom meldt.
- Thom heeft ADHD-modus aan: eerste regel is de actie of de stand, "stap X van Y", korte tabellen, concrete tijden, geen inleiding en geen afsluitende beleefdheden. Nederlands, nooit em-dashes.
- Vragen aan Thom alleen als een antwoord een besluit in het contract verandert, en dan gebundeld in één ronde met twee tot vier opties.
- Niets in `app/src/**`, geen changelog, geen versienummer, geen PR en geen merge naar `main` tot Thom en Kevin over de uitkomst beslist hebben. De branches zijn gepusht om ze over te dragen, niet om ze te mergen.
- Kevin werkt in dezelfde repo. Begin met `git fetch origin` en `git log --all --oneline --graph`.

## 3. Wat er ligt

| Branch | Inhoud | Stand |
|---|---|---|
| `claude/meting-algoritme-vergelijk-4eb029` | Meting R: `app/scripts/meting-vergelijk.ts`, sectie in `docs/metingen.md`, rapport `docs/vergelijking-algoritmes.md` | klaar, gereviewd, door de orchestrator nagelezen (commit 20d2792) |
| `claude/meting-algoritme-loop-ebd3dc` | het contract `docs/algoritme-loop-plan.md` en dit bestand | zie "Stand van het contract" |
| `claude/meting-loop-harnas-ddaed3` | reparatie van het harnas en het beoordeelscript `app/scripts/meting-loop.ts`, afgetakt van de Meting R-branch | WIP, niet af; stand in `docs/overdracht/loop-harnas.md` op die branch |
| `claude/meting-kluis-data-e75925` | `scripts/haal-kluis.mjs` en `docs/kluis-data.md` | WIP, niet af; stand in `docs/overdracht/kluis-toetsdata.md` op die branch |

De map `data/` staat in `.gitignore`. Op ai-workstation is er dus geen marktdata: `node scripts/haal-historie.mjs` (alle 148 coins), `node scripts/haal-holdout.mjs` en de kluisrun moeten opnieuw. Meting R rekende met data t/m 29 nov 2026.

### Stand van het contract

- Laatste contractcommit op `claude/meting-algoritme-loop-ebd3dc`: `07faca2` ("docs: loopcontract aangescherpt na herreview van 25039ed"). Daarvoor: `25039ed` (besluiten van Thom over eis d(2) en varianten) en `7a849e2` (het eerste contract). Dit overdrachtsbestand komt in de commit erna.
- Aparte critic-reviews (opus) zijn gedraaid op het eerste contract (17 bevindingen), de herziene tekst (13), de passages van 25039ed (11) en de herreview daarvan. De formuleringsfixes uit die laatste herreview zitten in `07faca2`. Een derde review na `07faca2` is niet gedraaid.
- Open in paragraaf 14: punt 1 (de kluis, wacht op `docs/kluis-data.md`) en punt 4 (mag een variant een vast getal wijzigen, nieuw uit de laatste herreview). Punt 2 en 3 zijn door Thom beslist en verwerkt.
- Paragraaf 10a (kluisdetails) is nog leeg en moet vóór het bevriezen ingevuld en gecommit zijn.
- Het contract is nog niet bevroren. Daarvoor moeten 10a en paragraaf 14 ingevuld zijn en moet er één laatste volledige review langs.

## 4. Wat al vaststaat

- Antwoord op Thoms eerste vraag (Meting R, 1,5% kosten per kant, per jaar met terugval): Origineel -14% tot -27%, Nu +1% tot +18% met meer dan 90% terugval, mandje +40% tot +91% met 65 tot 75% terugval. Het mandje wint op elke set coins en staat op bear-dagen ongeveer stil. Tegen BTC houden is het niet bewezen: zonder 2021 +20% tegen +28% op de 148 coins, en in 2023 en 2024 liep BTC houden ver voor. Dat gat is het doel van de loop.
- Methode-audit: geen vooruitkijken en de kostenboekhouding klopt. Te rooskleurig waren: verkopen op het laatste slot bij een datagat of delisting, ongeveer 40 bekeken varianten zonder correctie, een bootstrap per kalendermaand, en de filters van de holdout (400 candles) die snel ingestorte coins weglaten.
- Literatuur (samenvattingen, geen volledige papers gelezen): trendvolgen in de tijd is sterker dan rangschikken op momentum; kansrijk zijn een BTC-kern onder een trage trendfilter, een poort op meerdere termijnen met marge, uitstappen op meerdere termijnen en minder vaak wisselen. Of "rustig eerst" meer is dan "houd de grote coins" is onbeslist; daarvoor is controle H6.
- Besluiten van Thom, 30 nov 2026: eis d(2) "BTC-kern overslaan" en varianten "Streng begrensd". Beide staan in het contract.
- Door de orchestrator ingevuld binnen het goedgekeurde plan en aan Thom gemeld: de trap "kandidaat", de extra eis op 2023 t/m einde data, delisting met een verplichte gevoeligheid op -90%, en minstens 100 trades.

## 5. Open besluiten voor Thom (leg ze in één ronde voor)

1. Punt 1 van paragraaf 14: wat de kluis is en hoe lang hij minstens moet zijn (paragraaf 10a). Voorlopige stand van de kluis-sessie: tijdkluis uit Poloniex, Bitfinex, Bitstamp en Coinbase (2014 t/m 2019), coinkluis uit OKX, KuCoin en Gate. Na 550 van de 1451 kandidaat-paren haalden maar 12 de filters, dus de coinkluis wordt klein en de tijdkluis is waarschijnlijk het zwaarste bewijs. Wacht op de definitieve tellingen in `docs/kluis-data.md` voordat je dit voorlegt.
2. Punt 4 van paragraaf 14: mag een variant een vast getal wijzigen, en zo ja met buurwaarden en eis f. Het harnas krijgt hiervoor een schakelaar.

## 6. Wat er nog moet, in volgorde

1. Kluis afmaken: run opnieuw op ai-workstation, `docs/kluis-data.md`, manifest met hashes, aparte verifier. Niemand berekent een rendement op kluisdata.
2. Harnas afmaken: review van de reparatie, het beoordeelscript voor eis a tot en met i, de vier zelfcontroles, aparte code-reviewer en verifier. Geen enkele hypothese draaien.
3. Thom beslist de twee open punten. De contract-sessie vult paragraaf 10a en 14 in, daarna één laatste volledige review van het contract en dan is het bevroren.
4. Het harnas mergt het bevroren contract en draait `bevries`: git-hash, einddatum, datamanifest en de dagreeks van de kampioen vastleggen.
5. De loop in drie banen tegelijk: poort (H2, H8), uitstap (H3), selectie en verdeling (H1, H4, H5, H6, H7). Eén integrator beheert `K` en het logboek. Vóór elke run een commit in het logboek, daarna pas draaien. Stoppen volgens paragraaf 9.
6. De kluis één keer open volgens paragraaf 10.
7. Rapport voor Thom en Kevin met het eindoordeel volgens paragraaf 11, daarna pas PR's.

## 7. Wat niet mag misgaan

- Geen hypothese of "even proberen" buiten het logboek om: elke run telt in `K`.
- De kluis gaat precies één keer open, na het stoppen van de loop.
- De loop past eisen, kosten, fases, data, harnas, kampioen en contract niet aan.
- Elk getal wordt gemeld zoals het uitvalt, ook als het mandje of een finalist verliest. Eerlijk tegen Thom gezegd: er is geen garantie dat er een regel bestaat die BTC houden aantoonbaar verslaat; de loop levert hoe dan ook een hard eindoordeel.
