# Overdracht: de kluis met schone toetsdata

Stand: 30 nov 2026, ai-workstation. **De kluis is definitief: run 2** (manifest `e45cf8d2...`, 75 bestanden, kopie in `/home/thom/dev/Kader-kluis-data/`). De herreview van versie 4 en de verifier vonden geen afwijking in de data; er komt geen nieuwe run. Het script is daarna naar versie 5 en 6 gegaan (controles, robuustheid bij een nieuwe run, manifest-metadata en tellingen; de ophaalregels van run 2 zijn niet gewijzigd); `--controleer` en `--tel` geven op run 2 dezelfde uitkomst als ervoor. Run 2 wordt niet opnieuw gedraaid.

## De harde regel

**Niemand berekent een rendement, uitkomst, score of koop-en-houd-vergelijking op kluisdata.** Ook geen "even kijken of het werkt". Dit is de enige schone data die er is; één blik op een uitkomst maakt hem waardeloos als eindtoets. Alleen tellen, gaten en sprongen zoeken, en omzet filteren. Dit staat ook bovenaan het script.

## De oorspronkelijke brief (letterlijk)

> Task: Bouw `scripts/haal-kluis.mjs` dat dagcandles ophaalt die nog nooit in een Kader-meting zaten, controleer de kwaliteit, en beschrijf de inhoud, zonder ook maar één strategie-uitkomst op die data te berekenen.
>
> Scope:
> - Begin met `git fetch origin` en zet je branch op `origin/main`. Controleer `git status --short --branch`.
> - Nieuw: `scripts/haal-kluis.mjs` (repo-root, zelfde stijl als `scripts/haal-holdout.mjs`), uitvoer naar `data/kluis/` met een `_manifest.json`. Nieuw document `docs/kluis-data.md`.
> - Niets in `app/src/**`, niets in `app/scripts/meting-*.ts`, niets in `docs/metingen.md`.
>
> Twee delen:
> 1. Tijdkluis: dagelijkse OHLCV van vóór 15 nov 2019, zo ver terug als de bron gaat (streef naar 2014), voor minstens 25 coins die toen bestonden, in USD of USDT. Alleen gratis publieke API's zonder sleutel en zonder account (kandidaten om na te gaan in hun officiële documentatie: Poloniex, Bitfinex, Kraken, Bitstamp, Coinbase, CryptoCompare). Een BTC-genoteerd paar omrekenen via BTC/USD van dezelfde bron mag, als het in het document staat. Let op: van de 57 en 148 coins is de Binance-historie vanaf hun listing (vroegst aug 2017) al bekeken in meting C t/m L. Schoon is dus alleen: elke coin vóór zijn eerste Binance-candle, en coins die niet in de 148 en niet in de holdout zitten. Leg per coin het schone datumbereik vast in het manifest.
> 2. Coinkluis: coins die nooit een Binance-USDT-paar hadden (dus niet in de 148 en niet in de holdout), van twee of drie andere beurzen met een publieke candle-API (bijvoorbeeld OKX, Bybit, KuCoin, Gate, Coinbase), van 2019 tot nu. Zelfde filters als `docs/algoritme-plan.md` paragraaf 2: geen stablecoins, fiat, goud, wrapped of leveraged tokens, geen oude of nieuwe ticker van een bekende coin, minstens 400 dagcandles, mediane dagomzet minstens 1 miljoen USD.
>
> Kwaliteitscontrole (dit mag, en moet):
> - Gaten van meer dan 3 dagen en sprongen waar de open buiten 0,2 tot 5 keer het vorige slot ligt (de knipregel uit `docs/algoritme-plan.md` 6a): tel en benoem ze, repareer niets stilzwijgend.
> - Dubbelingen met de 148, met de holdout en tussen de bronnen onderling.
> - Per kalenderjaar: hoeveel coins hebben data, zodat duidelijk is vanaf welke datum een marktbreedte over minstens 20 coins te bepalen is.
> - Vaste einddatum als argument, en een hash per bestand in `_manifest.json`, zodat later te controleren is dat de kluis niet veranderd is.
>
> Done when:
> - `node scripts/haal-kluis.mjs` draait opnieuw uit te voeren en vult `data/kluis/`.
> - `docs/kluis-data.md` beschrijft: bronnen en hun beperkingen, aantal coins per jaar per deel, bekende gebreken, het schone bereik per coin, en in gewone taal wat elk deel wel en niet kan bewijzen (tijdkluis: de klimaatpoort en bull- en bearfases 2014 t/m 2019 buiten de afsteljaren; coinkluis: de keuze van de coin).
> - Haalt de tijdkluis de 25 coins of 2014 niet, dan staat er eerlijk wat er wel is en vanaf wanneer.
> - Gecommit op je branch. Niet pushen, geen PR.
>
> Constraints (hard):
> - GEEN rendementen van een strategie, regel, poort, score of indicator-selectie op kluisdata. Geen "even kijken of het werkt". Ook geen koop-en-houd-vergelijkingen tussen coins. Alleen tellen, gaten en sprongen zoeken, en omzet filteren. Dit is de enige schone data die er is; één blik op een uitkomst maakt hem waardeloos. Zet dezelfde waarschuwing bovenaan het script en bovenaan het document.
> - Geen API-sleutels, geen accounts, geen betaalde bronnen, geen persoonsgegevens in verzoeken (neutrale User-Agent). Respecteer rate limits met pauzes.
> - Lees de officiële API-documentatie van een bron voordat je hem gebruikt; gok geen endpoints.
> - Nederlands, geen em-dashes.
>
> Process: implement (delegate to executor subagents with explicit model where useful), then run a SEPARATE oh-my-claudecode:code-reviewer and a verifier subagent (draait het script, controleert het manifest en dat er nergens een rendement berekend wordt), fix findings, re-review.
>
> Report back: what changed, verification evidence (aantallen coins per jaar per deel, aantal gaten en sprongen), open issues.

Achtergrond uit dezelfde brief: Kader is een persoonlijke Android-app die crypto-signalen geeft, long-only, op dagcandles. De 57 coins van `KLIMAAT_UNIVERSUM` en de 148 van `STANDAARD_UNIVERSUM` zijn gebruikt om af te stellen, de holdout van 359 andere Binance-reeksen is op 12 nov 2026 één keer gebruikt. De portefeuillemetingen lopen van 15 nov 2019 tot nu. De eigenaar wil een verbeterloop met een eindtoets op data die niemand ooit gezien heeft. Een andere sessie bouwt `app/scripts/meting-vergelijk.ts` en schrijft in `docs/metingen.md`; daar blijf je vanaf.

## Aanvullingen van de orchestrator (letterlijk)

Twee dingen die de loop van de kluis nodig heeft, te noemen in `docs/kluis-data.md`:

> (1) de totale lengte van elk deel in dagen en het aantal dagen met minstens 20 coins, en (2) per deel het aantal dagen waarop BTC zelf data heeft. Alleen tellen, geen rendementen.

De orchestrator vroeg ook om te melden of een bron weigert of te traag is, en om bij een hangende run de oorzaak te zoeken of de bron over te slaan en dat in `docs/kluis-data.md` te noteren.

Voor de overdracht (de orchestrator citeert Thom): "Doe een volledige handover naar een Fable 5.2 sessie op ai-workstation zodat deze pc gewoon uit kan. Was eigenlijk de bedoeling dat het daar op draaide. Dus stop hier. En ga verder op ai-workstation op dezelfde manier". Daarom is "niet pushen" uit de brief vervangen door "wip-commit en push van de branch". Een PR blijft verboden. Dat het ophalen op ai-workstation opnieuw moet gebeuren is een gevolg: `data/` zit in `.gitignore`.

Om (1) en (2) te kunnen leveren heeft het script een telmodus (alleen tellen, geen prijzen): `node scripts/haal-kluis.mjs --tel`.

## Wat er in deze branch staat

- `scripts/haal-kluis.mjs` versie 6. Run 2 is gemaakt met versie 4. Voor zover bekend is het script niet gewijzigd: laatste wijziging 19:19:28 UTC, vóór de start om 19:21:29 UTC; de hash na afloop (`42e0c5e9...`) is gelijk aan die van commit `17c45ee`. Het manifest van versie 4 legt de scripthash niet vast, dus dit is afgeleid en niet bewezen. Versie 5 en 6 voegen `--zelftoets`, `--ander-holdout` en `--ander-manifest` toe. Schrijft `data/kluis/tijd/<bron>/<COIN>__<paar>.json`, `data/kluis/coin/<bron>/<COIN>__<paar>.json` en `_manifest.json`. Opties: `--einddatum=`, `--uit=` (relatief aan de werkmap), `--holdout=` (pad naar het holdout-verslag), `--overschrijf` (zet een bestaande map opzij, wist niets), `--controleer`, `--tel`.
- `docs/kluis-data.md`: af, met de tellingen van run 2 (nu allemaal uit `--tel`), de manifest-hash, de coinlijsten, de bijlage met alle bestandshashes, de besluiten (c), (d) en (e) en de besluiten van Thom.
- Dit document.

## Stand op 30 nov 2026 (ai-workstation)

De kluis is opgehaald, gecontroleerd en vastgezet. Alleen run 2 telt.

- Run 2: `node scripts/haal-kluis.mjs --einddatum=2026-11-29 --overschrijf --holdout=/home/thom/dev/Kader-harnas/data/holdout/_verslag.json`, 26,7 minuten, exit 0, 75 bestanden.
- SHA-256 van `_manifest.json`: `e45cf8d2af93ea606df5cd729caca6ae71f6ea936c6744fff30b5115799bdc01`.
- Vaste kopie: `/home/thom/dev/Kader-kluis-data/` (buiten de repo, op ai-workstation), byte voor byte gelijk, `--controleer --uit=/home/thom/dev/Kader-kluis-data` geeft "Kluis ongewijzigd: 75 bestanden".
- Logbestanden in `/home/thom/dev/Kader-kluis-log/` (buiten de repo, op ai-workstation): `run-1.log`, `run-2.log`, `controleer-run-2.txt`, `tel-run-2.txt`, `controleer-kopie.txt`, `kopie-sha256.txt`, `manifest-sha256.txt`, `audit-run-1.txt`, `audit-run-2.txt` en `audit-manifest.mjs` (leest alleen het manifest).
- Tijdkluis: 24 coins, 48 reeksen, 3011 dagen (2011-08-18 t/m 2019-11-14), 0 dagen met 20 coins (maximaal 13), BTC op 2191 dagen (tot 2017-08-16).
- Coinkluis: 23 coins, 27 reeksen, 2890 dagen (2019-01-01 t/m 2026-11-29), 722 dagen met 20 coins (vanaf 2024-12-08), geen BTC.
- Gaten van meer dan 3 dagen 23 en 3, sprongen 41 en 0, mislukte verzoeken 4 (Poloniex, lege antwoorden op nooit gehandelde markten, geen storing).
- Run 1 (scriptversie 3, manifest `da4ff125...`) staat opzij in `data/kluis.oud-2026-11-30T19-21-29-253Z` in de worktree `/home/thom/dev/Kader-kluis`. Niet gebruiken.

## Rename-controle van `BINANCE_NAMEN` (vóór run 1)

Bron: de klines-endpoint van `data-api.binance.vision`, die ook gedelistte paren levert. Per kandidaat-naam is één verzoek gedaan (`symbol=<naam>USDT`, `interval=1d`, `startTime` 2017-01-01, `limit=1`). Toegevoegd, met de eerste USDT-candle: NPXS 2019-08-13 / PUNDIX, ERD 2019-07-04 / EGLD, STORM 2019-08-27 / STMX, GXS 2020-05-13 / GXC, TOMO 2019-08-24 / VIC, KEEP 2021-06-17 en NU 2021-06-04 / T, EOS 2018-05-28 / A, KLAY 2021-06-24 / KAIA, GAL 2022-05-05 / G, MFT 2019-08-27 / HIFI, EPS 2021-04-02 / EPX, POLY 2021-09-09 / POLYX, STRAT 2020-02-19 / STRAX, DAR 2021-11-04 / D, MC 2021-12-02 / BEAMX, WAXP 2021-08-23 (WAX zelf: nooit), plus GNT/GLM, BQX/VGX en CGLD/CELO als bekende oude namen. Officiële aankondigingen van Binance zijn niet gelezen; de endpoint is de bron.

## Reviewbevindingen

**Eerste review (versie 1 naar 2)**: zie de git-historie van dit document; alles verwerkt in versie 2.

**Tweede review (versie 2, een aparte code-reviewer, verwerkt in versie 4 vóór run 2)**:
- H1 A/EOS: verwerkt. `A: ['EOS'], EOS: ['A']` in `BINANCE_NAMEN`, EOS in `ZELFDE_COIN`, `EOS: 'A'` in `TIJD_ALIAS`. A valt in de tijdkluis af (Binance 2018-05-28, minder dan 60 schone dagen).
- H2 harde toets tegen de gemeten lijsten: verwerkt. Het script leest `STANDAARD_UNIVERSUM` en `KLIMAAT_UNIVERSUM` uit `analyzer.ts`, de paren van `BINANCE_ALIAS` uit `marketData.ts` en de holdout uit `--holdout=`; pad en sha256 staan in `gemetenLijsten` in het manifest. De coinkluis stopt bij een treffer, de tijdkluis zet `in148`, `in57`, `inHoldout` per coin en stopt als zo'n coin "nooit op Binance" zou zijn.
- M1: verwerkt. `BCHSV: 'BSV'` in `TIJD_ALIAS`; de aliassen worden geprint en staan in `tijd.aliassen`.
- M2: verwerkt. `ontbrekendeDagenTotaal` en `gatenVan2Tot3Dagen` per reeks. Op de tijdstempels van run 1 gezocht naar een vast patroon op de paginanaad: geen (Coinbase heeft één gat van 2 dagen aan het begin van ETH-USD, Bitfinex de handelsstop van augustus 2016). Geen paginatie aangepast.
- M3: verwerkt. Elke mislukking is een object met bron, reden en URL, niet ontdubbeld, met een telling per bron. OKX `limit`: de officiële docs zeggen "The maximum is 300. The default is 100", dus 300 blijft; OKX leverde in run 2 9 reeksen.
- M4: verwerkt. `eersteVensterMislukt` per bron. De 4 mislukkingen van run 1 waren geen storingen: Poloniex gaf HTTP 200 met 0 bytes voor `COOL_USDT`, `TRUMPWIF_USDT`, `TUCKER_USDT` en `GASSOL_USDT` (markten op `PAUSE`, listing in 2099); `res.json()` gooide en de herhaallus noemde het "geen antwoord". Nu meldt het script "leeg antwoord (HTTP 200, 0 bytes)" zonder herhaling.
- M5: verwerkt. Stablecoin- en wrapped-lijsten aangevuld met alle genoemde namen en nog een aantal; de coinlijst van de coinkluis staat naam voor naam in `docs/kluis-data.md` en is nagelopen.
- M6: verwerkt. BCHN, BAB, EOS (en de oude namen uit de rename-controle) in `ZELFDE_COIN`.
- M7: verwerkt. `dagenWeggevallenZonderBtcUsd` per reeks; in run 2 overal 0, want Bitstamp heeft ook op 5 tot 9 januari 2015 een candle. Als gebrek beschreven, geen terugvalbron.
- L1: verwerkt. `bestanden` en `mislukteVerzoeken` gesorteerd, geen `gemaaktOp` in het manifest (het tijdstip staat in het log).
- L2: verwerkt. `dubbeleTijdenMetAndereWaarden` (in run 2: 0).
- L3: verwerkt. `--controleer=false` en dergelijke geven een fout.
- L4: verwerkt. `--uit` wordt tegen de werkmap opgelost en het absolute pad geprint.
- L5: verwerkt. Alle bestanden worden eerst verzameld en op botsingen getoetst (ook alleen in hoofdletters verschillend), en pas geschreven als beide delen klaar zijn.
- L6: verwerkt. De ruwe Bitstamp BTC/USD-lijst houdt zijn vlag; `tijd.btcUsdReferentie` in het manifest.
- L7: verwerkt. `--tel` geeft een lege telling bij een lege deellijst.
- L8: verwerkt. De fout uit `catch` komt in de melding, de User-Agent is `Mozilla/5.0 (compatible)` zonder projectnaam, en bij sprongen staat alleen de datum.

**Eigen toevoeging**: RRT (Recovery Right Token van Bitfinex) staat in `TIJD_UITSLUITEN`: geen marktmunt.

## Herreview van versie 4 en versie 5 van het script

De herreview vond 0 kritiek, 0 hoog, 5 middel en 16 laag; geen fix verandert de bestanden van run 2. Verwerkt in versie 5:
- F1: het holdout-verslag wordt getoetst (lijsten van namen, niet leeg) en moet sha256 `4a580c21...` met 352 bewaard en 646 bekeken hebben, anders een fout tenzij `--ander-holdout`.
- F2: de tijdkluis faalt ook als de holdout een eerdere eerste candle kent dan de Binance-controle ("te laat", niet alleen "nooit").
- F3: `RON: ['RONIN']`, `RONIN: ['RON']` in `BINANCE_NAMEN`, RON in `ZELFDE_COIN`. Gecontroleerd met de klines-endpoint: RONINUSDT vanaf 2024-02-05, RONUSDT bestaat niet (-1121).
- F4: de harde toets gaat over alle namen van een coin (`BINANCE_NAMEN`, `TIJD_ALIAS`, `BINANCE_ALIAS` van de app), het voorvoegsel valt aan beide kanten weg, en de coinkluis weigert ook `ZELFDE_COIN`; `in57` klopt nu voor S, POL, RENDER en SKY.
- F5: een leeg antwoord wordt twee keer opnieuw geprobeerd; Poloniex-markten op `PAUSE` met een handelsstart in de toekomst worden vooraf overgeslagen; een overgebleven mislukt eerste venster laat de run falen tenzij het met reden in `EERSTE_VENSTER_TOEGESTAAN` staat (nu leeg).
- F6: een paginalus die op zijn maximum eindigt, zet `onvolledig`.
- F7, F8, F13: het holdout-pad staat relatief in het manifest, `opDataDetails` en `reeksen` per coin zijn gesorteerd (`alBekendBijBinanceLijst` was dat al), het manifest krijgt de sha256 van het script en per tijdkluis-coin `inHoldoutBekeken`. Alleen voor toekomstige runs.
- F9: `--tel` telt ook per jaar en deel (coins, coins met 300+ dagen, dagen met 1, 5, 10 en 20 coins, dagen met BTC, dagen met 10 coins én BTC) en de totalen daarvan. Vergeleken met het document: geen enkel verschil.
- F10: `--tel` toetst eerst de hashes en stopt bij een afwijking.
- F11: `--overschrijf` zet de oude map pas opzij vlak vóór het schrijven.
- F12: `leesLijst` zoekt `export const NAAM = [`.
- F14: alle hernoemingen uit de naamkaart van Bitfinex staan expliciet in `BITFINEX_KAART` (TON blijft TON); een nieuwe die een gemeten coin raakt laat de run falen. De kaart is daarvoor één keer opgehaald (11 hernoemingen voor USD-paren).
- F15 t/m F20 en de zinnen over de harde toets: verwerkt in `docs/kluis-data.md`. F19 deels: de besluiten (a) en (b) zijn in de repo niet gevonden; het document zegt dat en verwijst naar paragraaf 14 en 10a van het contract.
- F21: de andere richting toegevoegd voor GXS/GXC, XZC/FIRO, VEN/VET, LEND/AAVE, MIOTA/IOTA en FET/AGIX/OCEAN/ASI, plus COCOS/COMBO en BZRX/OOKI (beide bevestigd door de klines-endpoint). LUNA/LUNC ongewijzigd.

Getoetst zonder netwerk met `--zelftoets` (verzonnen verslagen voor F1, een nagebootste fetch voor F5 en F6, losse functies voor F2, F4 en F14, en de metadata van run 2). Uitvoer en controles in `/home/thom/dev/Kader-kluis-log/`: `zelftoets-v5.txt`, `controleer-v5.txt`, `controleer-kopie-v5.txt`, `tel-v5.txt`, `manifest-sha256-v5.txt`.

## Review van versie 5 en versie 6 van het script

De review van versie 5 vond 0 kritiek, 0 hoog, 3 middel en 12 laag; geen bevinding raakt de bestanden van run 2. Verwerkt in versie 6:
- M1: de sha256 van het script wordt bij de start gelezen, vóór elk netwerkverzoek, en zo in het manifest gezet.
- M2: het late opzij zetten gebeurt alleen met `--overschrijf` en alleen voor een map met `_manifest.json`; een map zonder manifest weigert het script al bij de start (getoetst met een verzonnen map: exit 2, niets verplaatst).
- M3 en de documentpunten: verwerkt in `docs/kluis-data.md`.
- L1: `KLUIS_MANIFEST_SHA256` = `e45cf8d2...`; `--controleer` en `--tel` weigeren een ander manifest, tenzij `--ander-manifest`.
- L2: `van` moet `JJJJ-MM-DD` zijn en een bewaarde coin alleen `[A-Z0-9]`. In `teKort` staan twee tickers die Binance in Chinese tekens noteert; voor `teKort`, `teDun` en `leeg` geldt daarom: niet leeg, geen witruimte.
- L3: `NEOGAS: ['GAS']` en `ABC: ['XEC']`, beide ook in `ZELFDE_COIN`; `BINANCE_NAMEN` wordt bij het laden symmetrisch gemaakt.
- L7 en L12: het commentaar bij Bitfinex (`sort=1` geeft de oudste 10000) en de verdwaalde kop rond `--zelftoets` verbeterd.
- L9: `--zelftoets` meldt het als het manifest ontbreekt en slaat de kluistoets dan uitdrukkelijk over; een verschil in `in148`, `in57` of `inHoldout` telt als mislukte toets; de F2-toets kiest een holdoutcoin zonder andere namen; zonder `--holdout=` zoekt het script ook `/home/thom/dev/Kader-loop-data/holdout/_verslag.json`, anders een melding welk argument nodig is.
- L10: `--tel` ontdubbelt de tijden per bestand.
- Nieuw in `--tel`: de eerste dag met minstens 5 coins per deel (tijdkluis 2014-05-19, coinkluis 2021-05-12).

**Bekende beperkingen voor een toekomstige run (L4, L5, L6, L8, niet gebouwd).** De review van versie 5 noemde nog vier lage punten die alleen een nieuwe run raken. Hun tekst stond niet in de opdracht aan deze branch en is hier daarom niet overgenomen; ze staan in het reviewverslag bij de orchestrator.

Uitvoer in `/home/thom/dev/Kader-kluis-log/`: `zelftoets-v6.txt`, `controleer-v6.txt`, `controleer-kopie-v6.txt`, `tel-v6.txt`, `manifest-sha256-v6.txt`. De enige verandering in `--tel` tegenover versie 5 is het nieuwe veld `eersteDagMetMinstens5Coins`.

## Besluiten (30 nov 2026)

- Van Thom: de eindtoets is de tijdkluis als bindende toets (`p` < 0,05) plus alleen het teken op de coinkluis; daarmee is (e) beslist. De bindende toets loopt van 2014-05-19 t/m 2017-08-16 (1186 dagen, 14 blokken van 91 dagen: 13 hele plus een rest), de coinkluis-toets van 2024-12-08 t/m 2026-11-29 (722 dagen).
- Door de orchestrator overgenomen op aanbeveling van deze branch: (c) high en low van de afgeleide reeksen blijven staan, (d) de afgeleide reeks blijft primair; tenzij de eindreview van het contract anders uitwijst.
- (a) en (b) bestaan niet; het contract nummert zijn besluiten 1 tot en met 4 in paragraaf 14. De uitwerking staat in paragraaf 10a van `docs/algoritme-loop-plan.md`.

## Wat nog moet gebeuren

1. Een aparte code-reviewer op de diff van versie 6 en een verifier.
2. Paragraaf 10a van `docs/algoritme-loop-plan.md` invullen met de besluiten hierboven (dat document is vanuit deze branch niet aangeraakt).
3. Pushen en een PR alleen op opdracht.

## Wat niet geverifieerd is

- Dat een nieuwe run met dezelfde einddatum byte voor byte dezelfde bestanden geeft. Bronnen kunnen achteraf waarden corrigeren; de vaste kopie en de hash leggen de kluis vast, niet de bron.
- Of de candles van Bitstamp op 5 tot 9 januari 2015 echte handel bevatten.
- De Bitstamp-volume-eenheid (basis of quote) en de rate limits van Coinbase en Poloniex staan niet in de docs die gelezen zijn; er is geen 429 gezien.
- `BINANCE_NAMEN` is getoetst tegen de Binance-endpoint, niet tegen een volledige officiële lijst van hernoemingen. Een ontbrekende naam van een coin buiten de 148, de 57 en de holdout wordt niet automatisch gevangen. Voor de 24 tijdkluis- en 23 coinkluis-coins is de naam met de hand nagelopen.
- Overlevingsbias en het vooruitkijkende omzetfilter zijn beschreven, niet opgelost.
- Versie 5 en 6 zijn niet in een volledige run gedraaid; dat hoeft ook niet, run 2 is definitief. Ongetest zonder netwerk: het overslaan van gepauzeerde Poloniex-markten in de echte lus (alleen de losse functie is getoetst), de fout bij een onverklaard eerste venster aan het eind van een run, het late opzij zetten bij `--overschrijf` (alleen de weigering bij de start is getoetst), de sha256 van het script in een nieuw manifest, en de werking van F6 bij de andere vijf bronnen (alleen Gate is met een nagebootste fetch getoetst).
