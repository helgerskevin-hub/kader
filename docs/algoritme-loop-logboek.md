# Logboek van de verbeterloop

Alleen toevoegen, en alleen onderaan: een commit wijzigt of verwijdert geen bestaande regel en voegt niets
tussen bestaande regels in (`git diff --numstat` toont nul verwijderde regels).

## Bevriezing

```
BEVROREN sha256=0b9055550f31e78d0e3d35dcbdd0e8530ac7ceed84044d5accfe2b8fec6cdba6 commit=2f80d84773d73f685837f7569eb97ad8cb435a71 tak=claude/meting-loop-harnas-ddaed3
soort echt, gemaakt 2026-12-01T02:31:28.615Z, werkmap schoon ja, node v22.23.5
52a69b0da24887037409e1be28f873ffeed02cdf  app/src/engine
723ab2c9a0dafb328f48cb82cf4b136e7b9ae7a1  app/package-lock.json
6e43d8760f8768c333608369fe3ba57126825877  app/scripts/meting-algoritme.ts
4829b6fc1bd3d5e6001aeed8d33629bf963dc4f0  app/scripts/meting-kansen.ts
fd29771872ae6bca74bce9a091f640c056703416  docs/algoritme-loop-plan.md
05c4a424bd17f3b6344b39ed3eb1f33305fb7e09  app/scripts/loop/beoordeel.ts
f1292013f3527c503033dfc029602d17ea1bf44a  app/scripts/loop/loop.ts
d19aa496ec647805d97acc0ed98853a5c328a5c9  app/scripts/loop/data-manifest.json
b9567f6052d70ca2c9035e33667fded3cc4ed71f  app/tsconfig.json
4af37954bdb56f4280dd9d11402b8b41c81c9f46  app/package.json
38 bestanden onder app/src/engine, elk met zijn blobhash in het bevriezingsbestand
data-manifest.json sha256 dbd1ac81abfe7281a84a23ee0afa9bfbabd385d806d3bf83690c5a5100d1fbe2, einddatum 2026-11-29, 2572 dagen (2019-11-15 t/m 2026-11-29)
TELLING BTC laatste candle 2026-11-29, candles erna 0
TELLING historie: 148 bestanden, op de einddatum 148, 1 tot 3 dagen ervoor 0, meer dan 3 dagen ervoor 0
TELLING holdout: 352 bestanden, op de einddatum 234, 1 tot 3 dagen ervoor 0, meer dan 3 dagen ervoor 118
TELLING holdout: niet-TRADING in _verslag.json 118, gelijk aan de bestanden die meer dan 3 dagen ervoor ophouden: ja
reeks kampioenHoofd: sha256 5500838cbbf5efbd1aacf282f76c61ed9a4c59938be6dcdb0703f683c57a6f8f
reeks kampioenHoldout: sha256 14c161f69a909caaf6bb1b137e61942c5a6fdaa00e95239da3308195fe91187b
reeks kampioenHoofdDelisting: sha256 5500838cbbf5efbd1aacf282f76c61ed9a4c59938be6dcdb0703f683c57a6f8f
reeks kampioenHoldoutDelisting: sha256 e482033a85b613cb3b3de62ecd4c9483c0db60dbd8544a02002564128ff37513
reeks btcHouden: sha256 1b1e6cf0bbb1f93274024af08bff739d3fcbf638a164ed2cf9ca9d56fecdd6c8
reeks btcBoven200: sha256 155ecfc60368b97d537482b55929f94f39406abb58c839b393694337ab6305d1
reeks nuHoofd: sha256 a9b6a3bf761cdaad657160cdff636cd597e340b764bd4320cff9e7063ad55305
LEZING omzetMediaan (H5, H6): bij een even aantal candles het gemiddelde van de twee middelste (mediaan() in meting-kansen.ts neemt de bovenste; het contract zegt niets)
```

### H1 (baan selectie), commit vóór de run

- Id: H1, BTC-kern plus mandje (contract paragraaf 7).
- Hypothese in één zin: een vaste BTC-kern van 60% van het vermogen zolang het BTC-slot van gisteren boven de EMA200 van BTC ligt, met het mandje (regel C) op de resterende 40%, 8% per plek.
- Mechanisme: BTC is in bull-markten het sterkste wat het mandje mist (2023 t/m 2026). Een vaste BTC-kern vult dat gat, en het mandje blijft de bear-bescherming.
- Verwachting (richting en grootte): kleinere terugval en een beter 2023 t/m 2026, maar minder winst in 2020 en 2021. Het hoofdgetal ligt dicht bij nul, ruwweg tussen -0,05% en +0,05% per dag in log-groei; de terugval wordt rond de 5 tot 15 procentpunt dieper of minder diep dan die van de kampioen. Of eis b gehaald wordt, hangt van de bear-dagen af.
- Instellingen met buren: BTC-deel 60% (buren 42% en 84%; het mandje is dan 58% en 16%).
- Lezing: de kern koopt op elke open waarop de regel van gisteren aan staat en er geen kernpositie is, ook meteen aan het begin van een periode.
- Lezing: een door de kas begrensde kern wordt niet aangevuld en er wordt niet geherbalanceerd, dus de verhouding 60/40 drijft weg.
- K: 41

VOOR-RUN id=H1 K=41 baan=selectie baanhash=46b669c749ed0c2da9e6d4b4f98956411d4e61d1

### H2 (baan poort), commit vóór de run

- Id: H2, poort op drie termijnen met marge (contract paragraaf 7).
- Hypothese in één zin: de BTC-voorwaarde van de poort wordt een toestand met een drempel: aan boven en uit onder een marge van 3% rond ten minste 2 van de 3 gemiddelden EMA50, EMA100 en EMA200, met de breedte-eis ongewijzigd ernaast.
- Mechanisme: de poort van BTC boven EMA50 wisselt vaak en kost bij elke valse start spreadkosten. Meerdere termijnen en een marge maken hem trager en rustiger.
- Verwachting (richting en grootte): minder poortwissels en iets minder valse starts; het hoofdgetal licht positief, ruwweg +0,01% tot +0,05% per dag, met een iets lagere in-de-markt-tijd. Gevaar: een late poort mist het begin van een stijging, wat vooral in 2020 en 2021 kost.
- Instellingen met buren: marge 3% (buren 2% en 4%); gemiddelden 50/100/200 (buren 35/70/140 en 70/140/280, alle drie samen); ten minste 2 van de 3 (buren ten minste 1 en ten minste 3).
- Lezing H2-a: de toestand begint uit op de candle waarop het langste gemiddelde bestaat (index 200, bij de buur met EMA280 index 280); de regel werkt vanaf de candle erna.
- Lezing H2-b: op een signaaldag zonder eigen BTC-candle zou de toestand van de laatste BTC-candle ervoor gelden; zo'n signaaldag komt in de loop en in de kluis niet voor.
- K: 42

VOOR-RUN id=H2 K=42 baan=poort baanhash=5b692c59e158d708bf002f96800ab5b19061aa8b

### H3 (baan uitstap), commit vóór de run

- Id: H3, uitstap op drie termijnen (contract paragraaf 7).
- Hypothese in één zin: een positie in drie gelijke delen, elk met een eigen meelopende stop op het laagste punt van 20, 50 en 100 dagen, verslaat de kampioen met één stop op het laagste van 20 dagen.
- Mechanisme: een enkele meelopende stop op het laagste van 20 dagen is een gok op één termijn. Drie termijnen spreiden dat.
- Verwachting (richting en grootte): minder snel eruit geschud (20 dagen) en bij een keerpunt minder terug dan alleen 100 dagen. Het hoofdgetal licht positief of nul; de terugval ruwweg gelijk of 0 tot 5 procentpunt dieper dan die van de kampioen, en een beter 2022.
- Instellingen met buren: dagen 20/50/100, samen verschoven (buren 14/35/70 en 28/70/140).
- Lezing: de 20, 50 en 100 dagen en de houdtijd van 365 dagen tellen in candles van het stuk, zoals low20 en de houdtijd van de kampioen.
- K: 43

VOOR-RUN id=H3 K=43 baan=uitstap baanhash=4c846a553d55d0fdc258cfaa7c1eb9eed5603eb1

### H4 (baan selectie), commit vóór de run

- Id: H4, selectie per maand met band (contract paragraaf 7).
- Hypothese in één zin: het mandje wordt alleen op de eerste dag van de kalendermaand herzien, en een coin gaat er pas uit als hij buiten de rustigste 40% valt.
- Mechanisme: de rustigste 5 wisselen elke dag een beetje; elke wissel kost 3% rondreis. Een maandelijkse herziening met een band, zodat een coin pas weggaat als hij echt niet meer rustig is, bespaart kosten.
- Verwachting (richting en grootte): minder trades en iets lagere kosten; het hoofdgetal licht positief of nul (ruwweg -0,02% tot +0,03% per dag). Gevaar: lege plekken in een snel stijgende maand.
- Instellingen met buren: band 40% (buren 28% en 56%). De herzieningsfrequentie (elke kalendermaand) is een kalenderkeuze zonder buurwaarde.
- Lezing: de houdtijd van 365 dagen van de kampioen blijft gelden; een plek die zo vrijkomt blijft leeg tot de volgende herzieningsdag.
- Lezing: nieuwe posities alleen op de herzieningsdag, dus de eerste aankoop valt op de eerste herzieningsdag van de periode (2019-12-01 op de hoofdset als de poort dan open is); tot dan staat de regel in cash.
- K: 44

VOOR-RUN id=H4 K=44 baan=selectie baanhash=d1a62ab32dc31d7c82fbbd18b1b766f4a946ba3d

### H5 (baan selectie), commit vóór de run

- Id: H5, omzetvloer (contract paragraaf 7).
- Hypothese in één zin: op elke signaaldag kiest het mandje de 5 rustigste uit de 40 coins met de hoogste mediane dagomzet over de laatste 90 dagen.
- Mechanisme: de rustigste coins zijn vaak ook de dunste (Tron-tokens, meting O). Een vloer op omzet houdt het mandje in verhandelbare coins.
- Verwachting (richting en grootte): het hoofdgetal licht negatief tot nul (ruwweg -0,05% tot 0% per dag): minder rendement, een iets kleinere terugval en minder risico op moeilijk verhandelbare coins. De vraag is vooral of het hoofdgetal niet sterk daalt.
- Instellingen met buren: coins 40 (buren 28 en 56); dagen 90 (buren 63 en 126).
- Lezing: een coin die door eis d(2) is uitgesloten houdt zijn plaats in de omzetranglijst; hij wordt alleen niet gekocht.
- Met N = 40 is H5 bij uitkomst kandidaat of bewezen een kandidaat zonder kluistoets (contract paragraaf 9).
- K: 45

VOOR-RUN id=H5 K=45 baan=selectie baanhash=93de161cc1bfb51e6226c2c0c93713e7b61ce33d

### H6 (baan selectie), commit vóór de run

- Id: H6, controle "is rustig gewoon groot?" (contract paragraaf 7).
- Hypothese in één zin: controle: het mandje kiest de 5 coins met de hoogste mediane dagomzet over de laatste 90 dagen in plaats van de 5 rustigste.
- Mechanisme: de rustigste coins zijn vooral BTC, BNB, TRX, ETH, XLM en XRP: de grootste. Als de 5 coins met de hoogste omzet het net zo goed doen, is "rustig" niet wat werkt maar "groot".
- Verwachting (richting en grootte): het hoofdgetal negatief, ruwweg -0,02% tot -0,10% per dag. Het mandje wint dan van "groot", en rustig voegt iets toe.
- Controlevraag, vooraf vastgelegd: "ja, rustig is gewoon groot" als het hoofdgetal van H6 groter dan of gelijk aan nul is, anders "nee". H6 kan alleen de uitkomst "gemeten" krijgen.
- Instellingen met buren: coins 5 (buren 4 en 7; het aantal coins waaruit gekozen wordt, de 5 plekken blijven); dagen 90 (buren 63 en 126).
- Lezing: een coin die door eis d(2) is uitgesloten houdt zijn plaats in de omzetranglijst. Bij H6 blijven die plekken daardoor in cash en valt het getal van d(2) per constructie laag uit; dat verandert het oordeel "gemeten" niet.
- K: 46

VOOR-RUN id=H6 K=46 baan=selectie baanhash=c02ba6ca662bf14aad8d422c29b6873b126d4ded

### H7 (baan selectie), commit vóór de run

- Id: H7, gewicht naar rust (contract paragraaf 7).
- Hypothese in één zin: het bedrag van een nieuwe instap naar rust: vermogen x min(35%; (1/natr) / S), met S de som van 1/natr over de 5 rustigste coins van de signaaldag.
- Mechanisme: een rustige coin schommelt minder; evenveel geld in elke coin geeft de rustigste de kleinste bijdrage aan risico. Gewicht naar rust laat het risico per coin gelijker zijn.
- Verwachting (richting en grootte): het hoofdgetal licht positief of nul (ruwweg -0,02% tot +0,03% per dag) en een iets kleinere terugval. Maar de rustigste coin (BTC) krijgt de meeste weging: de afhankelijkheid van BTC neemt toe.
- Instellingen met buren: bovengrens 35% (buren 25% en 49%).
- Lezing: S wordt gerekend over de coins die er op de signaaldag zijn, zonder de coins die eis d(2) uitsluit (contract lezing 10); dat kunnen er minder dan 5 zijn in de tijdkluis. Het vermogen is het slotvermogen van gisteren.
- K: 47

VOOR-RUN id=H7 K=47 baan=selectie baanhash=a00db1fef9c2f79591435abe8ddca437d971e842

### H8 (baan poort), commit vóór de run

- Id: H8, noodrem op de portefeuille (contract paragraaf 7).
- Hypothese in één zin: een noodrem op de portefeuille: zakt het slotvermogen 25% of meer onder de top, dan gaan alle posities op de volgende open uit en komt er niets bij tot de poort van dicht naar open springt.
- Mechanisme: U4 laat elke positie los lopen en de bear van 2022 kostte de kampioen -43%. Een rem op de hele portefeuille kan de diepste terugval afkappen.
- Verwachting (richting en grootte): de terugval wordt kleiner dan bij de kampioen (ruwweg 5 tot 15 procentpunt), het hoofdgetal licht negatief of nul. Kans dat de rem door ruis verkeerd afgaat en een herstel mist (meting Q: een rem op -40% was onbruikbaar).
- Instellingen met buren: rem 25% (buren 18% en 35%).
- Lezing: de blokkade eindigt op de eerste signaaldag na de remdag waarop de poort van dicht naar open springt; blijft de poort open, dan blijft het mandje leeg. Op die dag wordt de top het slotvermogen van die signaaldag (contract lezing 11).
- Bij de buur 0,18 is `1 - rem` in drijvende komma 0,8200000000000001; dat verschil is verwaarloosbaar.
- K: 48

VOOR-RUN id=H8 K=48 baan=poort baanhash=119da41fd8e0a57ed5bb64c7b3c9045b50791d96

### H1 (baan selectie), commit na de run

- Uitkomst: verworpen.
- Poging: 1 van 3 (exitcode 0).
- Uitslagcommit op de run-worktree: 786f272a0aff295cd2c2a3cdbf99f7522662ee6b; commit op de top (cherry-pick -x): 73d016958eabb91f452244b22289b1a5950d22bf.
- Dagreeks van de uitdager op de hoofdset: sha256 8b3220f671f12eeab008458603082a3c4f12a5e0661e6c179891fa86c7b1404a.
- Eisen a tot en met i en de uitkomst, letterlijk uit app/scripts/loop/uitslag/H1.poging-1.uitvoer.txt:

```
  hoofdgetal -4.4842e-4 per dag; over 1 jan 2020 t/m de einddatum -4.5659e-4
  a  nee aantal 18704 van 20000, p 0.9352; a-K (K = 41) nee, a-0,05 nee
  b  nee bear: uitdager -3.0624e-1, kampioen 5.5562e-2; bull: uitdager 3.2368e+0, kampioen 4.0279e+0
  c  nee som van g vanaf 2023: uitdager 4.0119e-1, kampioen 5.4110e-1
  d  nee d(1) zonder 2022: -6.4714e-4; d(2) zonder DOGE, XLM, BNB: -3.6989e-4
  e  ja  terugval uitdager -71.7%, kampioen -69.7%, BTC houden -76.6%, grens -74.7%
  f  nee laagste buur -7.8787e-4, midden -4.4842e-4; BTC-deel=0.42: -2.7871e-4; BTC-deel=0.84: -7.8787e-4
  g  ja  245 trades
  h  nee hoofdgetal op de holdout -2.5611e-4
  i  nee hoofdgetal op de holdout met delisting op -90% -2.1458e-4
  uitkomst: verworpen
```

- Verwachting naast de uitkomst: contract paragraaf 7 verwachtte een hoofdgetal ruwweg tussen -0,05% en +0,05% per dag in log-groei; het hoofdgetal is -4.4842e-4 per dag. Binnen het verwachte bereik: ja.
- Aantekening: de verwachting in het blok vóór de run is een ingekorte weergave; de volledige tekst van contract paragraaf 7 is leidend.
- Besluit: verworpen. Geen kandidaat en geen finalist; wat er met deze hypothese gebeurt in de variantronde (contract paragraaf 9 punt 3) wordt apart vastgelegd.

### H2 (baan poort), commit na de run

- Uitkomst: verworpen.
- Poging: 1 van 3 (exitcode 0).
- Uitslagcommit op de run-worktree: c11065df1e5cefbcf96c72eac6085530a62cf6ac; commit op de top (cherry-pick -x): e0bd55113392b25c6da74888eea367747ca07f3b.
- Dagreeks van de uitdager op de hoofdset: sha256 bdc635c30adfdbf3998b02e15bec8b74ac19018657eebbac4be081d5aebce36d.
- Eisen a tot en met i en de uitkomst, letterlijk uit app/scripts/loop/uitslag/H2.poging-1.uitvoer.txt:

```
  hoofdgetal 7.1291e-5 per dag; over 1 jan 2020 t/m de einddatum 7.2589e-5
  a  nee aantal 6521 van 20000, p 0.32605; a-K (K = 42) nee, a-0,05 nee
  b  ja  bear: uitdager 2.2479e-1, kampioen 5.5562e-2; bull: uitdager 4.0420e+0, kampioen 4.0279e+0
  c  nee som van g vanaf 2023: uitdager 2.5854e-1, kampioen 5.4110e-1
  d  nee d(1) zonder 2022: -1.3079e-4; d(2) zonder DOGE, XLM, BNB: 5.9358e-5
  e  ja  terugval uitdager -61.4%, kampioen -69.7%, BTC houden -76.6%, grens -74.7%
  f  nee laagste buur -2.1518e-4, midden 7.1291e-5; marge=0.02: 8.9052e-5; marge=0.04: -2.5984e-5; gemiddelden=[35,70,140]: -1.0597e-5; gemiddelden=[70,140,280]: -1.2888e-4; tenMinste=1: -6.4993e-5; tenMinste=3: -2.1518e-4
  g  ja  179 trades
  h  ja  hoofdgetal op de holdout 6.6101e-5
  i  ja  hoofdgetal op de holdout met delisting op -90% 6.6123e-5
  uitkomst: verworpen
```

- Verwachting naast de uitkomst: contract paragraaf 7 verwachtte een hoofdgetal ruwweg tussen +0,01% en +0,05% per dag; het hoofdgetal is 7.1291e-5 per dag. Binnen het verwachte bereik: nee (lager).
- Besluit: verworpen. Geen kandidaat en geen finalist; wat er met deze hypothese gebeurt in de variantronde (contract paragraaf 9 punt 3) wordt apart vastgelegd.

### H3 (baan uitstap), commit na de run

- Uitkomst: verworpen.
- Poging: 1 van 3 (exitcode 0).
- Uitslagcommit op de run-worktree: ab7b591d946c32b347f55eb852ced7ccf4ae5e10; commit op de top (cherry-pick -x): a506d30d2175df51ed485248a77f9f407f4a117b.
- Dagreeks van de uitdager op de hoofdset: sha256 55dc933391af2a0d367856b0cdfe0e760b24b623f4374da89132bd5e85da872d.
- Eisen a tot en met i en de uitkomst, letterlijk uit app/scripts/loop/uitslag/H3.poging-1.uitvoer.txt:

```
  hoofdgetal -1.4306e-4 per dag; over 1 jan 2020 t/m de einddatum -1.4566e-4
  a  nee aantal 14572 van 20000, p 0.7286; a-K (K = 43) nee, a-0,05 nee
  b  nee bear: uitdager -1.3865e-1, kampioen 5.5562e-2; bull: uitdager 3.8543e+0, kampioen 4.0279e+0
  c  ja  som van g vanaf 2023: uitdager 8.9328e-1, kampioen 5.4110e-1
  d  nee d(1) zonder 2023: -2.5815e-4; d(2) zonder DOGE, JST, XLM: -5.7779e-4
  e  nee terugval uitdager -77.7%, kampioen -69.7%, BTC houden -76.6%, grens -74.7%
  f  nee laagste buur -7.3012e-4, midden -1.4306e-4; dagen=[14,35,70]: -3.2597e-4; dagen=[28,70,140]: -7.3012e-4
  g  nee 86 trades
  h  nee hoofdgetal op de holdout -2.7482e-4
  i  nee hoofdgetal op de holdout met delisting op -90% -2.6728e-4
  uitkomst: verworpen
```

- Verwachting naast de uitkomst: contract paragraaf 7 verwachtte een hoofdgetal licht positief of nul, zonder getallenbereik; het hoofdgetal is -1.4306e-4 per dag. Binnen de verwachte richting: nee (negatief).
- Besluit: verworpen. Geen kandidaat en geen finalist; wat er met deze hypothese gebeurt in de variantronde (contract paragraaf 9 punt 3) wordt apart vastgelegd.

### H4 (baan selectie), commit na de run

- Uitkomst: verworpen.
- Poging: 1 van 3 (exitcode 0).
- Uitslagcommit op de run-worktree: a29ca02d0bbb4a10223e56815801b4bb24174b3a; commit op de top (cherry-pick -x): e44d1a003aac7cc183cd28ca5b323c666c3d3cab.
- Dagreeks van de uitdager op de hoofdset: sha256 e429b3eddb8ded57ebbe5ec22ba3785cbe00627cab58d6cb2ca8fd945b636a53.
- Eisen a tot en met i en de uitkomst, letterlijk uit app/scripts/loop/uitslag/H4.poging-1.uitvoer.txt:

```
  hoofdgetal -1.0650e-3 per dag; over 1 jan 2020 t/m de einddatum -1.0844e-3
  a  nee aantal 19839 van 20000, p 0.99195; a-K (K = 44) nee, a-0,05 nee
  b  nee bear: uitdager -2.3145e-1, kampioen 5.5562e-2; bull: uitdager 1.5769e+0, kampioen 4.0279e+0
  c  nee som van g vanaf 2023: uitdager -9.8219e-2, kampioen 5.4110e-1
  d  nee d(1) zonder 2022: -1.3456e-3; d(2) zonder BNB, FIL, TRX: -1.4872e-3
  e  ja  terugval uitdager -58.9%, kampioen -69.7%, BTC houden -76.6%, grens -74.7%
  f  nee laagste buur -1.0650e-3, midden -1.0650e-3; band=0.28: -1.0650e-3 (bit voor bit gelijk aan het midden); band=0.56: -1.0650e-3 (bit voor bit gelijk aan het midden)
  g  ja  110 trades
  h  nee hoofdgetal op de holdout -3.1151e-5
  i  ja  hoofdgetal op de holdout met delisting op -90% 2.9314e-5
  uitkomst: verworpen
```

- Verwachting naast de uitkomst: contract paragraaf 7 verwachtte een hoofdgetal ruwweg tussen -0,02% en +0,03% per dag; het hoofdgetal is -1.0650e-3 per dag. Binnen het verwachte bereik: nee (lager).
- Aantekening: beide buren van de band (0.28 en 0.56) zijn bit voor bit gelijk aan het midden; het harnas meldt dat zelf in regel f. Een band van 28%, 40% of 56% gaf in deze periode dus overal dezelfde beslissing.
- Besluit: verworpen. Geen kandidaat en geen finalist; wat er met deze hypothese gebeurt in de variantronde (contract paragraaf 9 punt 3) wordt apart vastgelegd.

### H5 (baan selectie), commit na de run

- Uitkomst: verworpen.
- Poging: 1 van 3 (exitcode 0).
- Uitslagcommit op de run-worktree: aa1a7c23b84cb730ffae71589eb783cfe6eaaf77; commit op de top (cherry-pick -x): 5e5c3f3bcffd738264baff8923921d9307b71df3.
- Dagreeks van de uitdager op de hoofdset: sha256 f12f654e48c75f2000dfc5179130b0ff234f5005a8225df922f1bfd4b5c3fafb.
- Eisen a tot en met i en de uitkomst, letterlijk uit app/scripts/loop/uitslag/H5.poging-1.uitvoer.txt:

```
  hoofdgetal 3.5632e-5 per dag; over 1 jan 2020 t/m de einddatum 3.6281e-5
  a  nee aantal 8183 van 20000, p 0.40915; a-K (K = 45) nee, a-0,05 nee
  b  nee bear: uitdager -9.7650e-2, kampioen 5.5562e-2; bull: uitdager 4.2728e+0, kampioen 4.0279e+0
  c  ja  som van g vanaf 2023: uitdager 5.4943e-1, kampioen 5.4110e-1
  d  nee d(1) zonder 2025: -6.3308e-5; d(2) zonder DOGE, XRP, ETH: -1.8118e-4
  e  ja  terugval uitdager -70.1%, kampioen -69.7%, BTC houden -76.6%, grens -74.7%
  f  ja  laagste buur 3.8090e-5, midden 3.5632e-5; coins=28: 6.9108e-5; coins=56: 8.7260e-5; dagen=63: 3.8090e-5; dagen=126: 4.2124e-5
  g  ja  201 trades
  h  nee hoofdgetal op de holdout -3.7530e-4
  i  nee hoofdgetal op de holdout met delisting op -90% -3.1483e-4
  uitkomst: verworpen
```

- Verwachting naast de uitkomst: contract paragraaf 7 verwachtte een hoofdgetal ruwweg tussen -0,05% en 0% per dag; het hoofdgetal is 3.5632e-5 per dag. Binnen het verwachte bereik: nee (hoger).
- Besluit: verworpen. Geen kandidaat en geen finalist; wat er met deze hypothese gebeurt in de variantronde (contract paragraaf 9 punt 3) wordt apart vastgelegd.

### H6 (baan selectie), commit na de run

- Uitkomst: gemeten (controlevraag: nee).
- Poging: 1 van 3 (exitcode 0).
- Uitslagcommit op de run-worktree: bc503a5d2858b5299b78edd0848780ba8315eebb; commit op de top (cherry-pick -x): 1b19b179572106354500f9664b668e903fe76d75.
- Dagreeks van de uitdager op de hoofdset: sha256 c4a04367e7480e68137bb212df625a39ba034befc95acb2a74d7e076e3716d27.
- Eisen a tot en met i en de uitkomst, letterlijk uit app/scripts/loop/uitslag/H6.poging-1.uitvoer.txt:

```
  hoofdgetal -6.3763e-4 per dag; over 1 jan 2020 t/m de einddatum -6.4925e-4
  a  nee aantal 18320 van 20000, p 0.916; a-K (K = 46) nee, a-0,05 nee
  b  nee bear: uitdager -5.7576e-1, kampioen 5.5562e-2; bull: uitdager 3.0199e+0, kampioen 4.0279e+0
  c  ja  som van g vanaf 2023: uitdager 6.1451e-1, kampioen 5.4110e-1
  d  nee d(1) zonder 2023: -8.9027e-4; d(2) zonder BNB, ETH, SOL: -1.2550e-3
  e  nee terugval uitdager -78.4%, kampioen -69.7%, BTC houden -76.6%, grens -74.7%
  f  nee laagste buur -7.9978e-4, midden -6.3763e-4; coins=4: -6.5899e-4; coins=7: -6.1762e-4; dagen=63: -7.9978e-4; dagen=126: -5.1190e-4
  g  ja  207 trades
  h  nee hoofdgetal op de holdout -1.2026e-3
  i  nee hoofdgetal op de holdout met delisting op -90% -1.1422e-3
  uitkomst: gemeten (controlevraag: nee)
```

- Verwachting naast de uitkomst: contract paragraaf 7 verwachtte een hoofdgetal negatief, ruwweg tussen -0,02% en -0,10% per dag; het hoofdgetal is -6.3763e-4 per dag. Binnen het verwachte bereik: ja.
- Controlevraag "is rustig gewoon groot?": nee. Vooraf vastgelegd: "ja, rustig is gewoon groot" als het hoofdgetal van H6 groter dan of gelijk aan nul is, anders "nee"; het hoofdgetal is -6.3763e-4.
- Besluit: gemeten. H6 is een controle: nooit kandidaat, bewezen of finalist, en geen variant (contract paragraaf 5 en 9).

### H7 (baan selectie), commit na de run

- Uitkomst: verworpen.
- Poging: 1 van 3 (exitcode 0).
- Uitslagcommit op de run-worktree: eb44e856a221ebb4b9022abbe85f4f0b9b5ffe63; commit op de top (cherry-pick -x): 36d98c4fde02721966f943d6bfa97eab98a57fe8.
- Dagreeks van de uitdager op de hoofdset: sha256 83b7ae7c1405707ee81abd12894835b51e4e5c9b6e81300c9a027973fa33a7c9.
- Eisen a tot en met i en de uitkomst, letterlijk uit app/scripts/loop/uitslag/H7.poging-1.uitvoer.txt:

```
  hoofdgetal 5.4250e-5 per dag; over 1 jan 2020 t/m de einddatum 5.5239e-5
  a  nee aantal 2669 van 20000, p 0.13345; a-K (K = 47) nee, a-0,05 nee
  b  ja  bear: uitdager 8.8998e-2, kampioen 5.5562e-2; bull: uitdager 4.1340e+0, kampioen 4.0279e+0
  c  nee som van g vanaf 2023: uitdager 5.1998e-1, kampioen 5.4110e-1
  d  ja  d(1) zonder 2021: 1.2347e-5; d(2) zonder DOGE, XLM, JST: 1.0679e-5
  e  ja  terugval uitdager -69.9%, kampioen -69.7%, BTC houden -76.6%, grens -74.7%
  f  ja  laagste buur 5.0120e-5, midden 5.4250e-5; bovengrens=0.25: 5.0120e-5; bovengrens=0.49: 5.3871e-5
  g  ja  207 trades
  h  ja  hoofdgetal op de holdout 3.2406e-5
  i  ja  hoofdgetal op de holdout met delisting op -90% 5.0891e-5
  uitkomst: verworpen
```

- Verwachting naast de uitkomst: contract paragraaf 7 verwachtte een hoofdgetal ruwweg tussen -0,02% en +0,03% per dag; het hoofdgetal is 5.4250e-5 per dag. Binnen het verwachte bereik: ja.
- Aantekening: verduidelijking van de lezing in het blok vóór de run. S loopt over de 5 rustigste coins van de signaaldag die eis d(2) niet uitsluit (contract lezing 10); zijn het er minder dan 5, dan over de coins die er zijn. De code deed dit al; alleen de zin was onvolledig.
- Besluit: verworpen. Geen kandidaat en geen finalist; wat er met deze hypothese gebeurt in de variantronde (contract paragraaf 9 punt 3) wordt apart vastgelegd.

### H8 (baan poort), commit na de run

- Uitkomst: verworpen.
- Poging: 1 van 3 (exitcode 0).
- Uitslagcommit op de run-worktree: 4e9f936d92b5d29e23df18e7cb63d43b799e480f; commit op de top (cherry-pick -x): d40a4f8675a36bcc8b5abca292a9af010569302d.
- Dagreeks van de uitdager op de hoofdset: sha256 7f7f8fc15ceefeb6cd79e20a3fff8166fa756977c0843e1877ed0e3e520d8033.
- Eisen a tot en met i en de uitkomst, letterlijk uit app/scripts/loop/uitslag/H8.poging-1.uitvoer.txt:

```
  hoofdgetal -8.8631e-5 per dag; over 1 jan 2020 t/m de einddatum -9.0246e-5
  a  nee aantal 13151 van 20000, p 0.65755; a-K (K = 48) nee, a-0,05 nee
  b  nee bear: uitdager -1.2297e-1, kampioen 5.5562e-2; bull: uitdager 3.9786e+0, kampioen 4.0279e+0
  c  ja  som van g vanaf 2023: uitdager 5.4728e-1, kampioen 5.4110e-1
  d  nee d(1) zonder 2020: -1.5533e-4; d(2) zonder DOGE, XLM, BNB: -1.5672e-4
  e  ja  terugval uitdager -65.1%, kampioen -69.7%, BTC houden -76.6%, grens -74.7%
  f  nee laagste buur -6.9372e-4, midden -8.8631e-5; rem=0.18: -6.9372e-4; rem=0.35: 1.7190e-4
  g  ja  228 trades
  h  nee hoofdgetal op de holdout -3.0423e-4
  i  nee hoofdgetal op de holdout met delisting op -90% -2.8866e-4
  uitkomst: verworpen
```

- Verwachting naast de uitkomst: contract paragraaf 7 verwachtte een hoofdgetal licht negatief of nul, zonder getallenbereik; het hoofdgetal is -8.8631e-5 per dag. Binnen de verwachte richting: ja (negatief).
- Besluit: verworpen. Geen kandidaat en geen finalist; wat er met deze hypothese gebeurt in de variantronde (contract paragraaf 9 punt 3) wordt apart vastgelegd.

### Ronde 1, verloop, verificatie en stand na de runs

- Verloop: alle acht runs slaagden in poging 1 van 3, met exitcode 0.
- De groep runs H2, H4, H6 en H8 (na elkaar gedraaid, tegelijk met de groep H1, H3, H5 en H7) stopte één keer vóór `controleer-run` van H2 omdat een samengestelde commandoregel werd geweigerd; er is toen niets uitgevoerd en geen poging verbruikt.
- Bij H1 brak `npm ci` één keer af (SIGTERM) vóór de run en slaagde bij herhaling.
- De uitvoer van `controleer-run` voor H2 staat niet in een bewijsbestand; de run zelf herhaalt die controles en toont ze in het pogingbestand.
- De commitberichten van de uitslagcommits van de twee groepen runs verschillen in vorm.
- Verificatie: een aparte verifier draaide op 1 dec 2026 `reproduceer` voor alle acht uitslagbestanden: acht keer "Reproductie van <id>: ja" (H1 tot en met H8), elke keer 2572 van 2572 dagen bit voor bit gelijk (uitvoer in Kader-loop-bewijs/ronde1-run/reproductie/).
- Stand na ronde 1: geen run met uitkomst kandidaat of bewezen (H1, H2, H3, H4, H5, H7 en H8 verworpen, H6 gemeten), dus minder dan twee mogelijke finalisten. Volgens contract paragraaf 9 punt 3 volgt de variantronde; die wordt apart besloten en vastgelegd.

### Variantronde, geen variant voor H1

- Id: H1 (baan selectie), BTC-kern plus mandje; uitkomst verworpen, K 41.
- Besluit van de eigenaar (Thom), 1 dec 2026: de variantronde heeft precies één variant, H7v. H1 krijgt geen variant (contract paragraaf 9 punt 3).
- Reden: het hoofdgetal is negatief bij alle drie de gemeten waarden van het BTC-deel (0,42: -2.7871e-4; 0,60: -4.4842e-4; 0,84: -7.8787e-4) en de hypothese faalt op zeven eisen (a, b, c, d, f, h en i).
- Bron van de getallen: app/scripts/loop/uitslag/H1.poging-1.uitvoer.txt (het hoofdgetal en eis f) en H1.json (het midden 0,60).

GEEN-VARIANT id=H1

### Variantronde, geen variant voor H2

- Id: H2 (baan poort), poort op drie termijnen met marge; uitkomst verworpen, K 42.
- Besluit van de eigenaar (Thom), 1 dec 2026: de variantronde heeft precies één variant, H7v. H2 krijgt geen variant (contract paragraaf 9 punt 3).
- Reden: een marge van 1% kan niet (beide buren vallen na de afronding van eis f samen met het midden), en 2% en 4% zijn al gemeten; de buren van de gemiddelden (-1.0597e-5 en -1.2888e-4) en van "ten minste" (-6.4993e-5 en -2.1518e-4) zijn alle vier negatief; zonder 2022 is het hoofdgetal negatief (d(1): -1.3079e-4).
- Bron van de getallen: app/scripts/loop/uitslag/H2.poging-1.uitvoer.txt (eis d en eis f).

GEEN-VARIANT id=H2

### Variantronde, geen variant voor H3

- Id: H3 (baan uitstap), uitstap op drie termijnen; uitkomst verworpen, K 43.
- Besluit van de eigenaar (Thom), 1 dec 2026: de variantronde heeft precies één variant, H7v. H3 krijgt geen variant (contract paragraaf 9 punt 3).
- Reden: het midden en beide buren zijn negatief (midden -1.4306e-4; dagen [14,35,70]: -3.2597e-4; dagen [28,70,140]: -7.3012e-4) en de hypothese faalt op acht eisen (a, b, d, e, f, g, h en i).
- Bron van de getallen: app/scripts/loop/uitslag/H3.poging-1.uitvoer.txt (het hoofdgetal en eis f).

GEEN-VARIANT id=H3

### Variantronde, geen variant voor H4

- Id: H4 (baan selectie), selectie per maand met band; uitkomst verworpen, K 44.
- Besluit van de eigenaar (Thom), 1 dec 2026: de variantronde heeft precies één variant, H7v. H4 krijgt geen variant (contract paragraaf 9 punt 3).
- Reden: het hoofdgetal is -1.0650e-3; de drie waarden van de band (0,28, 0,40 en 0,56) gaven dezelfde reeks (beide buren bit voor bit gelijk aan het midden); er is geen wijziging van één onderdeel met een onderbouwd mechanisme.
- Bron van de getallen: app/scripts/loop/uitslag/H4.poging-1.uitvoer.txt (het hoofdgetal en eis f).

GEEN-VARIANT id=H4

### Variantronde, geen variant voor H5

- Id: H5 (baan selectie), omzetvloer; uitkomst verworpen, K 45.
- Besluit van de eigenaar (Thom), 1 dec 2026: de variantronde heeft precies één variant, H7v. H5 krijgt geen variant (contract paragraaf 9 punt 3).
- Reden: met N van 13 of meer kan een variant hoogstens kandidaat zonder kluistoets worden (contract paragraaf 9) en dus nooit finalist; het hoofdgetal op de holdout is -3.7530e-4 (eis h).
- Bron van het getal: app/scripts/loop/uitslag/H5.poging-1.uitvoer.txt (eis h).

GEEN-VARIANT id=H5

### H7v (baan selectie), commit vóór de run

- Id: H7v, variant van H7 (gewicht naar rust, contract paragraaf 7), baan selectie, K 49.
- Besluit van de eigenaar (Thom), 1 dec 2026, na een analyse en een onafhankelijke kritiek: de variantronde heeft precies deze ene variant. H1, H2, H3, H4, H5 en H8 krijgen geen variant; H6 kan geen variant krijgen.
- Gewijzigd onderdeel (één regelonderdeel uit de regel-alinea van H7: de definitie van natr):
  - was: "met `natr` = ATR/koers van de coin op het slot van de signaaldag"
  - wordt: "met `natr` = (ATR/koers)^2 van de coin op het slot van de signaaldag"
- Hypothese in één zin: het bedrag van een nieuwe instap naar rust, met natr in het kwadraat: vermogen x min(35%; (1/natr) / S), met natr = (ATR/koers)^2 en S de som van 1/natr over de 5 rustigste coins van de signaaldag.
- Mechanisme: een gewicht evenredig met 1/variantie is de klassieke minimum-variantieweging; H7 woog met 1/volatiliteit (natr = ATR/koers). Met (ATR/koers)^2 als maat legt de macht meer gewicht op de rustigste coins en minder op de onrustigste.
- Voorwaarde 1 (precies één onderdeel gewijzigd): ja. Alleen de definitie van natr verandert; de rest van de regel is letterlijk die van H7. Het nieuwe getal 2 stond niet in de regel-alinea van H7 en is daarom voor deze variant een getalsinstelling `macht` (soort factor, midden 2, buren 1,4 en 2,8) die eis f moet halen (contract paragraaf 6 en eis f). De instelling bovengrens blijft gelijk aan die van H7: 35%, buren 25% en 49%. Na de afronding van eis f valt geen buur samen met het midden.
- Voorwaarde 2 (geen al gemeten waarde als nieuw midden): n.v.t., want het is een regelonderdeel (contract paragraaf 6). In het baanbestand staat voor deze voorwaarde `true`, omdat de code alleen ja of nee kent.
- Voorwaarde 3 (de eis waarop H7 faalde): ja. Faaleis a: in de commit na de run van H7 staat eis a als nee, met aantal 2669 van 20000, p 0.13345, a-K (K = 47) nee en a-0,05 nee. a-0,05 klopte niet, dus eis a mag genoemd worden (contract paragraaf 6, voorwaarde 3). De zin: "Het aantal trekkingen met een gemiddeld verschil van nul of lager (2669 van 20000, p 0,133) moet dalen doordat het gewicht sterker naar de rustigste coins gaat."
- Aftekening: de integrator controleerde de drie voorwaarden tegen dit logboek (de inzending na de run van H7) en tegen app/scripts/loop/uitslag/H7.json en H7.poging-1.uitvoer.txt aan de top (commit c4cedaf97f4f56933ff8973b36eb293e148d9d12).
- Instellingen met buren: bovengrens 35% (buren 25% en 49%); macht 2 (buren 1,4 en 2,8).
- Verwachting vooraf (richting en grootte): het hoofdgetal positief, ruwweg +3e-5 tot +1e-4 per dag (H7: 5.4250e-5). Eis a-0,05 wordt naar verwachting niet gehaald. Eis c (bij H7 0,520 tegen 0,541 voor de kampioen) wordt naar verwachting eerder slechter dan beter. Eis f is onzeker: bij macht 2,8 en bij bovengrens 25% blijft meer geld in cash, en een buur van de bovengrens die bit voor bit gelijk is aan het midden telt als nee. De kans op uitkomst kandidaat is ongeveer 1% of minder.
- Lezing: de macht geldt voor de term van de kandidaat en voor elke term van S.
- Lezing: de rangorde, en dus de keuze van de 5, blijft op de echte ATR/koers.
- Lezing: zijn er minder dan 5 coins, dan loopt S over de coins die er zijn, zonder de coins die eis d(2) uitsluit (contract lezing 10).
- Lezing: het vermogen is het slotvermogen van gisteren.
- Lezing: de rekenvorm is `Math.pow(natr, macht)`.
- Code: app/scripts/loop/baan-selectie.ts, byte voor byte het gereviewde concept (commit 4d1daba, blob 124f24e60365545d6fe37c0047f93ddf1429a604); alleen regels toegevoegd (71 erbij, 0 eraf), H1 tot en met H7 ongewijzigd. Het toetsbestand van het concept is niet meegenomen.
- Handmatige controle van het baanbestand (handleiding, een run, stap 3): alleen namen uit `TOEGESTAAN_UIT_LOOP`; geen toestand tussen runs; niets naar het scherm; de regel leest alleen via de Blik; geen toewijzing aan een naam van buiten de functie of aan een eigenschap van een functie; beide instellingen (bovengrens en macht) komen uit het waardenobject; het enige vaste getal is de 5 uit "de 5 rustigste coins" van de regel-alinea; de regel is die van H7 met alleen de gewijzigde definitie van natr.
- K: 49

VOOR-RUN id=H7v K=49 baan=selectie baanhash=124f24e60365545d6fe37c0047f93ddf1429a604

### Variantronde, geen variant voor H8

- Id: H8 (baan poort), noodrem op de portefeuille; uitkomst verworpen, K 48.
- Besluit van de eigenaar (Thom), 1 dec 2026: de variantronde heeft precies één variant, H7v. H8 krijgt geen variant (contract paragraaf 9 punt 3).
- Reden: het enige positieve gemeten punt is de buur rem 0,35 (1.7190e-4); een nieuw midden steunt dan alleen op die buur, en de hypothese faalt naast eis a ook op b, d, f, h en i.
- Bron van het getal: app/scripts/loop/uitslag/H8.poging-1.uitvoer.txt (eis f).

GEEN-VARIANT id=H8

### Variantronde, dicht

- De variantronde is helemaal vastgelegd (contract paragraaf 9 punt 3): voor elke verworpen hypothese staat precies één van een variant of een regel geen variant.
- Variant: H7v (baan selectie, K 49).
- Geen variant: H1, H2, H3, H4, H5 en H8.
- H6 heeft uitkomst gemeten en krijgt geen variant en geen regel geen variant.
- Besluit van de eigenaar (Thom), 1 dec 2026. De hoogste K is 49; na de run van H7v stopt de loop.

VARIANTRONDE-DICHT

### H7v (baan selectie), commit na de run

- Uitkomst: verworpen.
- Poging: 1 van 3 (exitcode 0).
- Uitslagcommit op de run-worktree: 58b705feea2f6833fb7613478469d7a26ac3d4cb; commit op de top (cherry-pick -x): fe5a6a7ce035b612309a4f62793dd52c5f278a2c.
- Dagreeks van de uitdager op de hoofdset: sha256 966bce64cba9898059865811095943d8ccaef9a99f4054ddf2b2ff77e4f728c3.
- Eisen a tot en met i en de uitkomst, letterlijk uit app/scripts/loop/uitslag/H7v.poging-1.uitvoer.txt:

```
  hoofdgetal 9.0901e-5 per dag; over 1 jan 2020 t/m de einddatum 9.2558e-5
  a  nee aantal 3634 van 20000, p 0.1817; a-K (K = 49) nee, a-0,05 nee
  b  ja  bear: uitdager 9.9488e-2, kampioen 5.5562e-2; bull: uitdager 4.2177e+0, kampioen 4.0279e+0
  c  nee som van g vanaf 2023: uitdager 4.6626e-1, kampioen 5.4110e-1
  d  nee d(1) zonder 2021: 7.7307e-6; d(2) zonder DOGE, XLM, BNB: -8.9465e-5
  e  ja  terugval uitdager -70.2%, kampioen -69.7%, BTC houden -76.6%, grens -74.7%
  f  nee laagste buur 3.9637e-5, midden 9.0901e-5; bovengrens=0.25: 3.9637e-5; bovengrens=0.49: 9.5963e-5; macht=1.4: 7.4225e-5; macht=2.8: 1.1856e-4
  g  ja  207 trades
  h  ja  hoofdgetal op de holdout 2.2074e-5
  i  ja  hoofdgetal op de holdout met delisting op -90% 4.9457e-5
  uitkomst: verworpen
```

- Verwachting naast de uitkomst, per onderdeel van de verwachting in het blok vóór de run:
  - hoofdgetal verwacht positief, ruwweg +3e-5 tot +1e-4 per dag: het hoofdgetal is 9.0901e-5 per dag. Binnen het verwachte bereik: ja.
  - eis a-0,05 naar verwachting niet gehaald: a-0,05 nee.
  - eis c naar verwachting eerder slechter dan bij H7 (0,520 tegen 0,541): som van g vanaf 2023 voor de uitdager 4.6626e-1, kampioen 5.4110e-1 (bij H7 5.1998e-1); eis c nee, lager dan bij H7.
  - eis f onzeker: eis f nee. Alle vier de buren hebben een hoofdgetal groter dan nul en geen buur is bit voor bit gelijk aan het midden; de laagste buur, bovengrens 0.25 met 3.9637e-5, ligt onder de helft van het midden (9.0901e-5), en daarop faalt eis f.
  - kans op kandidaat ongeveer 1% of minder: de uitkomst is verworpen.
  - niet vooraf genoemd: eis d nee, op d(2): "d(2) zonder DOGE, XLM, BNB: -8.9465e-5" (d(1) zonder 2021: 7.7307e-6).
- Naast voorwaarde 3 van de variant (genoemde faaleis a): H7 had "aantal 2669 van 20000, p 0.13345", H7v heeft "aantal 3634 van 20000, p 0.1817".
- Besluit: verworpen. H7v is een variant en krijgt zelf geen variant (contract paragraaf 6).

### Variantronde en loop, verloop, verificatie en eindstand

- Verloop: de run van H7v slaagde in poging 1 van 3, met exitcode 0.
- Verificatie: een aparte verifier draaide op 1 dec 2026 `reproduceer` voor app/scripts/loop/uitslag/H7v.json: "Reproductie van H7v: ja", 2572 van 2572 dagen bit voor bit gelijk (uitvoer in Kader-loop-bewijs/variant-run/reproductie/rep-H7v.txt).
- Verduidelijkingen van de tekst van eerdere blokken. Ze veranderen geen besluit:
  - a. Bij "geen variant voor H5" is bedoeld: een variant met N van 13 of meer is bij uitkomst kandidaat of bewezen een kandidaat zonder kluistoets en kan dan geen finalist zijn (contract paragraaf 9); voor een N onder 13 noemde de analyse waarop de eigenaar besloot geen onderbouwd mechanisme.
  - b. Bij "geen variant voor H4" is de zin dat er geen wijziging van één onderdeel met een onderbouwd mechanisme is een oordeel uit de analyse waarop de eigenaar besloot, geen meetuitkomst.
  - c. Bij H7v vóór de run, "Mechanisme": een gewicht evenredig met 1/variantie is alleen de minimum-variantieweging als de coins niet met elkaar samenhangen, en (ATR/koers)^2 is een benadering van de variantie.
  - d. Bij H7v vóór de run, "Handmatige controle": met "het enige vaste getal is de 5" is bedoeld dat geen instelling door een vast getal is vervangen; in de code staan ook de 1 uit "1/natr" en tellers en beginwaarden.
- Eindstand van de loop: negen runs (H1 tot en met H8 en H7v), K van 41 tot en met 49. H1, H2, H3, H4, H5, H7, H8 en H7v verworpen; H6 gemeten (controlevraag: nee). Geen run met uitkomst kandidaat of bewezen, dus geen finalist en geen kandidaat zonder kluistoets. De loop is gestopt (contract paragraaf 9 punt 3); de K van het moment van stoppen is 49.
- Wat volgt: volgens contract paragraaf 10 gaat de kluis precies één keer open, ook bij nul finalisten, met de kampioen, Nu, BTC houden en BTC boven EMA200; de eigenaar (Thom) bevestigde dat op 1 dec 2026. Het eindoordeel volgt contract paragraaf 11; zonder finalist kan alleen rij 2 of rij 3 gelden.

### Kluis, commit met de scripts voor de kluisrun en hun hash (vóór het openen)

- Datum: 1 dec 2026.
- Dit blok hoort bij de commit met de scripts voor de kluisrun en hun hash (contract paragraaf 10 punt 2). Die commit komt vóór het openen van de kluis. Voor het maken van deze commit en voor het bouwen en toetsen van het script is geen kluisbestand geopend, gelezen, geteld of gehasht. Bij het ophalen van de kluis (30 nov 2026) zijn de bestanden wel geteld en gehasht; die logs staan in /home/thom/dev/Kader-kluis-log/.

Stand van de loop:

- De loop is gestopt (contract paragraaf 9 punt 3); de K van het moment van stoppen is 49.
- Negen runs, K 41 tot en met 49: H1 (K 41), H2 (K 42), H3 (K 43), H4 (K 44), H5 (K 45), H7 (K 47), H8 (K 48) en H7v (K 49) verworpen; H6 (K 46) gemeten (controlevraag: nee).
- Geen run met uitkomst kandidaat of bewezen, dus nul finalisten en geen kandidaat zonder kluistoets (contract paragraaf 9).
- Besluit van de eigenaar (Thom), 1 dec 2026: de kluis gaat volgens het contract open, ook bij nul finalisten (contract paragraaf 10: de kluis gaat precies één keer open, ook bij nul finalisten).
- De kluisrun draait dus alleen de kampioen (het mandje, regel C), Nu, BTC houden en BTC boven EMA200, op de tijdkluis-toets en de coinkluis-toets (contract 10a), in één opening.
- Het eindoordeel komt uit contract paragraaf 11, op de tijdkluis-toets. Zonder finalist kan alleen rij 2 (het mandje verliest van BTC houden) of rij 3 (het mandje verliest niet van BTC houden) gelden.
- Paragraaf 10 punt 3 (bewezen beter op de kluis) wordt nergens toegepast, want er is geen finalist. De blokbootstrap op de kluis en de hele coinkluis-toets zijn ter informatie en beslissen niets (lezing 10 hieronder).

De scripts:

- app/scripts/loop/kluis.ts, git-blob f9f8f99c0f4c8d365bd2f687afe0aa919c2e8ae4.
- app/scripts/loop/kluis.toets.ts, git-blob ab648b559d44c88697ed7287b9dafbe9514e797a.
- Gebouwd in drie rondes op de concepttak claude/loop-kluis-script (niet gepusht): commits 305f6d8, 1bef98f en f34f0357042b94448703cc76bfb637a52ed059a5. Deze commit neemt beide bestanden byte voor byte over uit f34f035; er is geen teken gewijzigd. Het script kent geen finalisten en laadt geen baanbestand; het weigert als er aan de top een uitslag met uitkomst kandidaat of bewezen staat.
- Review ronde 1 (op 305f6d8): één kritieke bevinding, een niet-eindig getal gaf stil rij 3; daarnaast bevindingen in de laadcode van het kluisformaat.
- Review ronde 2 (op 1bef98f): de volgorde van het slot en de omgevingscontroles, en de regels voor een herhaling. In de eindstand gaan alle controles vóór het slot en het pogingbestand (stap 1 tot en met 4 in de kop van kluis.ts).
- Review ronde 3 (op f34f035): de code-reviewer (opus) gaf het script vrij.
- De critic op het formaat van de kluisbestanden: "LOOPT DOOR VERWACHT".
- Een onafhankelijke verifier bevestigde de eindstand: 72 van 72 controles zelf gedraaid. De bouwer doodde 24 van 24 mutaties (Kader-loop-bewijs/kluis-script-v3/05-mutaties.out); de verifier las dat bewijs na.
- Bewijs: Kader-loop-bewijs/kluis-script/, Kader-loop-bewijs/kluis-script-v2/ en Kader-loop-bewijs/kluis-script-v3/ (ronde 1, 2 en 3), en Kader-loop-bewijs/kluis-vastleggen/ voor deze commit.
- De regel hieronder legt de twee blobs vast. kluis.ts zoekt hem in het logboek aan de top van de looptak, in kolom 1, en eist er precies één.

KLUIS-SCRIPT blob=f9f8f99c0f4c8d365bd2f687afe0aa919c2e8ae4 toets=ab648b559d44c88697ed7287b9dafbe9514e797a

Regels vooraf, R1 tot en met R6, letterlijk uit REGELS_VOORAF in kluis.ts. Ze zijn vastgelegd zonder iets uit de kluis te kennen, op grond van de beschrijving docs/kluis-data.md (commit d38dfa9), het ophaalscript scripts/haal-kluis.mjs (commit 17c45ee) en de logs van het ophalen (tellingen per reeks, geen prijzen).

```
  R1. Candles worden gebruikt zoals ze in de bestanden staan (contract 10a). Het script verandert geen enkele prijs en vult niets in.
  R2. Een candle waarvan open, high, low of close geen eindig getal is of niet groter dan 0, telt als een ontbrekende dag: hij wordt niet aan het harnas gegeven. Het harnas behandelt dat mechanisch als een gat (stukken() met de ondergrens van 400 candles en de reparatie). Dit geldt voor candles t/m tot van de toets; candles na tot worden niet gebruikt en niet beoordeeld.
  R3. Een candle met eindige prijzen groter dan 0 die volgens de formule van het ophaalscript "ongeldig" is (bijvoorbeeld high onder het slot), blijft staan zoals hij is, net als het bevroren harnas met de hoofddata doet.
  R4. Een volume dat null of geen eindig getal is, wordt gelezen als 0 (zo telt het ophaalscript "dagen zonder volume", en zo rekent het harnas er rekenkundig mee). Een negatief volume: de run stopt.
  R5. Het script print en bewaart per primaire reeks, alleen als AANTAL: de candles die door R2 zijn weggelaten, de candles van R3, en de candles met volume 0 of R4, uitgesplitst naar "t/m tot" en "binnen de periode". Geen datum en geen prijs vóór het uitslagbestand; in het uitslagbestand mogen de datums van de door R2 weggelaten candles staan.
  R6. Elke andere afwijking van het verwachte formaat laat de run stoppen vóór het rekenen (technisch mislukt), zonder prijs of uitslaggetal in de melding.
```

De lezingen 1 tot en met 15, letterlijk uit LEZINGEN in kluis.ts (waar het contract een definitie openlaat):

```
  1. CAGR: zoals uitslag() in meting-algoritme.ts (het harnas): (V(laatste dag) / V(eerste dag))^(365 / kalenderdagen tussen de eerste en de laatste dag) - 1, met V(eerste dag) = 1 (alleen kas). Tijdkluis: 1185 kalenderdagen, coinkluis: 721.
  2. Maximale terugval: zoals terugval() in beoordeel.ts en uitslag(): op het slotvermogen, met de lopende piek vanaf de eerste dag van de periode.
  3. Verliest van BTC houden (paragraaf 11): CAGR mandje < CAGR BTC houden EN terugval mandje <= terugval BTC houden + 0,05 (terugvallen negatief; "niet meer dan 5 procentpunt minder diep"; precies op de grens van 5 procentpunt telt als verliest), in drijvende komma zoals eis e. Een niet-eindige invoer is een fout, geen oordeel.
  4. Beter dan Nu (paragraaf 11 rij 3): het gemiddelde van g_mandje(t) - g_Nu(t) over de dagen met een g van de tijdkluis-toets is groter dan 0 (hoofdgetal() van beoordeel.ts).
  5. Bull-dag t: btcBoven200(datum[t-1]) van de Markt van de toets (bullDagen() van loop.ts); tijdkluis op BTC van de kluis, coinkluis op BTC van de hoofdset.
  6. Breedte tijdkluis: bouwMarkt(BTC van de kluis, { breedte: de primaire reeksen van alle coins van het deel tijd t/m 2017-08-16 (BTC inbegrepen, zoals de 57 BTC bevatten), breedteVervaltOnder20: true }). De breedte-eis moet op alle 1186 dagen vervallen (coinkluis: op 0 dagen), anders stopt het rekenen.
  7. Datums: tijdkluis de dagen met een candle in de primaire BTC-reeks van de kluis van 2014-05-19 t/m 2017-08-16; coinkluis de datums van de hoofdset (de BTC-dagen waarop de poort bekend is) van 2024-12-08 t/m 2026-11-29. Elk moet precies het aantal dagen van 10a hebben (1186 en 722), anders stopt het script.
  8. Coins per dag: het aantal coins (symbool vóór #) dat op die dag van de periode een candle heeft, na stukken() en in de primaire reeksen t/m de einddatum; alleen gepubliceerd, beslist niets.
  9. Trades van de ijklijnen: het aantal dat eenMunt() teruggeeft (de helft van het aantal wissels, naar boven afgerond).
  10. De blokbootstrap op de kluis (mandje min Nu en mandje min BTC houden, beide toetsen) en de hele coinkluis-toets zijn ter informatie en beslissen niets: er zijn geen finalisten, dus paragraaf 10 punt 3 wordt nergens toegepast; het eindoordeel (paragraaf 11) komt alleen uit de tijdkluis-toets.
  11. Vóór het slot (vooraf en het begin van run): de controles van git, bevriezing, logboek, finalisten en opening, de hoofddata en haar tellingen, de reproductie van de bevroren reeksen, en de SHA-256 van het manifest en van elk reeksbestand (tegen het manifest en de 75 vaste hashes). Volgens paragraaf 10 punt 2 is hashcontrole geen opening; er wordt in deze fase geen reeksbestand als candles ingelezen. Een fout hier is een weigering zonder slot, zonder pogingbestand en zonder poging. Na het slot worden de hashes opnieuw gecontroleerd en geprint; de reproductie niet opnieuw (hetzelfde proces).
  12. Een vermogen van precies 0 (of kleiner, of niet eindig) is een fout die het rekenen stopt (technisch mislukt), geen uitkomst.
  13. Een slot zonder gecommit pogingbestand (een opening die loopt of is afgebroken) blokkeert elke volgende poging. Het script beslist dan niets; de eigenaar wel.
  14. De kluisrun gebeurt alleen in de repo /home/thom/dev/Kader en zijn worktrees: het slot ligt in de gedeelde git-map en een uitslag wordt in de uitvoermap van elke worktree gezocht. Een losse kloon ziet het slot niet en is niet toegestaan.
  15. Een herhaling (poging N >= 2) vraagt aan de top de regel KLUIS-CODEFIX poging=<N> blob=<40 hex> toets=<40 hex> met de git-blobs van kluis.ts en kluis.toets.ts in HEAD (een regel zonder toets= is ongeldig) en een blob die verschilt van die van poging N-1; en voor elke eerdere poging een gecommit pogingbestand dat sinds de commit die het toevoegde nergens veranderd is, eindigt op een regel "Technisch mislukt ..." en geen geschreven uitslag meldt.
```

Wat te verwachten is uit de beschrijving docs/kluis-data.md en de logs van het ophalen (bron: de critic op het formaat), uitdrukkelijk NIET uit de data. Het zijn verwachtingen, geen tellingen op de kluis:

- LTC loopt in de tijdkluis-toets tot 2016-08-02, omdat het stuk na het gat van 8 dagen in augustus 2016 korter is dan 400 candles.
- De primaire reeks van ETH heeft 1 candle die het ophaalscript "ongeldig" telt; hij valt onder R2 of R3.
- De primaire BTC-reeks heeft 33 dagen zonder volume (R4).
- 12 coins van het deel tijd beginnen pas na 2017-08-16 en leveren 0 candles: BAT, BNT, KNC, LEO, LSK, MANA, PNK, REP, SC, SNT, TRX en ZRX.
- IOTA en BCH vallen af op de ondergrens van 400 candles.

Bekende punten die bewust niet meer zijn gewijzigd (derde review, alle laag):

- (1) Tussen de tweede hashcontrole en het inlezen zit een venster van milliseconden waarin alleen de kwaliteitstellingen en het aantal candles een gewijzigd bestand nog vangen.
- (2) Als de zelftoets van meting-algoritme.ts bij het importeren faalt, zet die alleen de exitcode; het kluisscript controleert dat niet apart. De bevriezingshashes en de reproductie dekken hetzelfde af.
- (3) Niet getoetst: de drempel van 200 MB vrije ruimte, de schrijflus bij een gedeeltelijke schrijfactie, de breedtecontrole van de tijdkluis met een fout, en de echte `git worktree list`. Alle vier zijn regel voor regel gelezen door de reviewer.

Procedure van de run:

- Een verse worktree van de repo /home/thom/dev/Kader op de commit die dit blok bevat (geen losse kloon, lezing 14).
- In app/: `npm ci`; dan `loop.ts kopieer-data --van /home/thom/dev/Kader-loop-data` en `loop.ts controleer`.
- De tak claude/meting-loop-harnas-ddaed3 in de repo /home/thom/dev/Kader staat op de commit met dit blok voordat `vooraf` draait, want het script leest het logboek aan de top van die tak.
- Dezelfde Node-versie als bij de bevriezing (v22.23.5).
- Een schone werkmap.
- Ontbreekt een van deze drie, dan weigert `vooraf`, vóór het slot, zonder dat het een poging kost.
- Dan `kluis.ts vooraf --kluis /home/thom/dev/Kader-kluis-data`. Dat hasht de kluisbestanden, leest geen candles, schrijft niets en kost geen poging; volgens contract paragraaf 10 punt 2 is het geen opening.
- Dan één keer `kluis.ts run --kluis /home/thom/dev/Kader-kluis-data`.
- Beide met `node --disallow-code-generation-from-strings --import tsx scripts/loop/kluis.ts ...` vanuit app/.
- De uitvoer gaat naar een bestand, niet door een pipe. Het proces wordt niet onderbroken.
- De uitslag app/scripts/loop/kluis-uitslag/kluis.json en het pogingbestand worden direct gecommit, ook bij een mislukking.

Procedure van een herhaling (contract paragraaf 10 punt 2): een herhaling mag alleen na een poging zonder uitslagbestand en zonder geprint uitslaggetal. Eerst wordt het pogingbestand van die poging gecommit. Dan volgt een codefix die alleen de laad- en kluiscode raakt, en onderaan het logboek een regel in de vorm KLUIS-CODEFIX poging=N blob=(40 hex) toets=(40 hex), met de git-blobs van de nieuwe kluis.ts en kluis.toets.ts. Daarna draait opnieuw `run`, die eerst opnieuw de reproductie haalt. Een pogingbestand dat niet op "Technisch mislukt" eindigt, of een slot zonder gecommit pogingbestand, blokkeert elke herhaling: dan beslist de eigenaar.

### Kluis, de kluisrun en zijn uitslag

- Datum: 1 dec 2026.
- Dit blok is de kluisrun (contract paragraaf 10) en zijn uitslag, met het eindoordeel volgens contract paragraaf 11.

De run:

- Plaats: de worktree /home/thom/dev/Kader-run-kluis van de repo /home/thom/dev/Kader (geen losse kloon, lezing 14), losse HEAD op 067ffacb285e0cccecb18b773ed7a248c46d129d, de commit met de scripts en hun hash.
- Node v22.23.5, gelijk aan de bevriezing; codegeneratie uit tekst uit.
- Eerst `kluis.ts vooraf` op de echte kluis: "Controles vooraf van de kluisrun: ja." Daarbij is alleen gehasht; er is geen candle ingelezen (contract paragraaf 10 punt 2: geen opening).
- Dan `kluis.ts run`: poging 1, exitcode 0 volgens het rapport van de agent die de run uitvoerde; een bestand met de exitcode is niet bewaard. Dat de run gelukt is, blijkt uit het pogingbestand, dat eindigt op het eindoordeel en niet op "Technisch mislukt", en uit het bestaan van kluis.json. Slot: /home/thom/dev/Kader/.git/kader-kluis-opening.poging-1.lock (het blijft staan).
- Uitslagcommit op de run-worktree: fad22fc1aceffc4850d502253cfeef56bd40a7e4; commit op de top (cherry-pick -x): 973b6ba9b7f0d4b149a1bea91b667de884f890af.
- Uitslag app/scripts/loop/kluis-uitslag/kluis.json: sha256 9bd20eee7b53e498a4b8904ef42302297366d94ae7dfe57a2d32f0fa70c89c53, 253296 bytes.
- Pogingbestand app/scripts/loop/kluis-uitslag/kluis.poging-1.uitvoer.txt: 253 regels.
- Bewijs: Kader-loop-bewijs/kluis-run/ (01-vooraf.out, 02-run.out en kopieën).
- De kluis is hiermee één keer open geweest (contract paragraaf 10). Er komt geen herhaling.

Wat het script over de data meldde (uit het pogingbestand, alleen aantallen):

- De SHA-256 van _manifest.json en van de 75 reeksbestanden gelijk aan het manifest en aan de vaste gegevens, vóór en na het slot.
- Tijdkluis-toets, coins na `stukken()` met 400 candles: BTC, DASH, DOGE, ETH, LTC, XLM, XMR en XRP (8 coins).
- Coinkluis-toets, coins na `stukken()`: alle 23 coins van het deel coin.
- R5, per reeks (t/m tot / binnen de periode): ETH 1 / 1 candle weggelaten door R2; volume 0 of R4 bij BTC 33 / 3, DOGE 3 / 0, ETH 8 / 8 en GT 1 / 0. R3 is overal 0 / 0; alle andere tellingen zijn 0 / 0.

De uitslagregels, letterlijk uit het pogingbestand (regel 240 tot en met 253):

```
  Uitslagbestand geschreven: /home/thom/dev/Kader-run-kluis/app/scripts/loop/kluis-uitslag/kluis.json
  tijdkluis-toets (1186 dagen, coins na stukken: BTC, DASH, DOGE, ETH, LTC, XLM, XMR, XRP):
    mandje            CAGR 253.54%, terugval -50.44%, trades 152, eind 60.33450859251497
    Nu                CAGR 76.88%, terugval -30.51%, trades 234, eind 6.370071507297176
    BTC houden        CAGR 100.85%, terugval -74.42%, trades 1, eind 9.622447425654045
    BTC boven EMA200  CAGR 123.84%, terugval -35.09%, trades 5, eind 13.679734331608335
    gemiddeld g mandje min BTC houden 0.0015492030205653561, min Nu 0.0018972941153464348, min BTC boven EMA200 0.0012523111645908712
  coinkluis-toets (722 dagen, coins na stukken: ATH, BRETT, CORE, CRO, CSPR, DEEP, DOG, FARTCOIN, GRASS, GT, H, KAS, KCS, MERL, MEW, MOG, MOODENG, OKB, PI, POPCAT, RATS, SAFE, SPX):
    mandje            CAGR 19.61%, terugval -44.24%, trades 65, eind 1.4243909820806342
    Nu                CAGR -29.76%, terugval -60.99%, trades 146, eind 0.49771422991763054
    BTC houden        CAGR -23.79%, terugval -52.97%, trades 1, eind 0.5847726435355073
    BTC boven EMA200  CAGR -19.93%, terugval -40.06%, trades 11, eind 0.6446175520669136
    gemiddeld g mandje min BTC houden 0.0012347801556062135, min Nu 0.0014583544293233503, min BTC boven EMA200 0.0010996427488897409
  Eindoordeel: Rij 3: er is geen geldige finalist en het mandje verliest niet van BTC houden. Het mandje blijft, met het label "niet aantoonbaar beter dan BTC houden", aangevuld met "beter dan Nu".
```

De blokbootstrap uit kluis.json, ter informatie: hij beslist niets (lezing 10; de velden `tijdkluis.bootstrap.noot` en `coinkluis.bootstrap.noot` zeggen allebei "ter informatie, beslist niets (er zijn geen finalisten; paragraaf 10 punt 3 wordt nergens toegepast)"). Blokken van 91 dagen (`blok`), 20000 trekkingen (`trekkingen`), seed 20261130 (`seed`). Letterlijk uit de velden `aantal` en `pTekst`:

- tijdkluis-toets (`tijdkluis.bootstrap`, n 1185, 14 blokken): mandje min Nu (`mandjeMinNu`) aantal 567, p 0.02835; mandje min BTC houden (`mandjeMinBtcHouden`) aantal 4403, p 0.22015.
- coinkluis-toets (`coinkluis.bootstrap`, n 721, 8 blokken): mandje min Nu (`mandjeMinNu`) aantal 2579, p 0.12895; mandje min BTC houden (`mandjeMinBtcHouden`) aantal 1790, p 0.0895.

Het eindoordeel (contract paragraaf 11, op de tijdkluis-toets):

- Er is geen finalist, dus ook geen geldige finalist; alleen rij 2 of rij 3 kan gelden.
- "Verliest van BTC houden" vraagt twee dingen tegelijk: een lagere CAGR dan BTC houden, EN een terugval die niet meer dan 5 procentpunt minder diep is dan die van BTC houden.
- CAGR: mandje 253.54%, BTC houden 100.85%. De CAGR van het mandje is hoger, dus aan de eerste voorwaarde is niet voldaan en het mandje verliest niet van BTC houden.
- Ter volledigheid de tweede voorwaarde: terugval mandje -50.44%, BTC houden -74.42%, grens -74.42% + 5 procentpunt = -69.42% (kluis.json, `eindoordeel.terugvalGrens` -0.6942176261676665). Het mandje is meer dan 5 procentpunt minder diep, dus ook hier geen "verliest".
- Daarmee geldt rij 3: het mandje blijft, met het label "niet aantoonbaar beter dan BTC houden".
- "Beter dan Nu": het gemiddelde van g mandje min g Nu op de tijdkluis-toets is 0.0018972941153464348, groter dan 0 (alleen het teken telt). Het label wordt dus aangevuld met "beter dan Nu".
- In kluis.json: `eindoordeel.rij` 3, `verliestVanBtcHouden` false, `beterDanNu` true.

Wat dit wel en niet zegt:

- Contract 10a, "Wat deze kluis wel en niet kan bewijzen": de tijdkluis toetst vooral de poort op BTC, de uitstap en een BTC-kern, met weinig coins tegelijk en zonder breedte. Hier waren dat 8 coins na `stukken()`, 5 tot 8 op één dag (kluis.json, `tijdkluis.coins.perDagNaStukken`), en de breedte-eis verviel op alle 1186 dagen.
- De keuze van de coin wordt vooral door de coinkluis getoetst, en daar alleen op het teken, op coins buiten de 148; of eToro ze aanbiedt is niet nagegaan.
- Het label "niet aantoonbaar beter dan BTC houden" komt uit paragraaf 11: het contract toetst voor het mandje alleen of het van BTC houden verliest, niet of het beter is. Het gemiddelde verschil met BTC houden is op beide toetsen positief (0.0015492030205653561 en 0.0012347801556062135), maar ook de blokbootstrap, ter informatie, toont het niet aan: p 0.22015 op de tijdkluis-toets en 0.0895 op de coinkluis-toets, beide boven 0,05.
- Contract 10a, eerlijk vooraf punt 1: de tijdkluis-toets heeft n = 1185 dagen met een g, 14 blokken per trekking, waarvan 13 volle. Met zo weinig blokken is p < 0,05 bovendien iets te ruim.
- Contract 10a, eerlijk vooraf punt 2: in de tijdkluis hebben coins een via BTC afgeleide high en low. Hier zijn de primaire reeksen van DASH, DOGE, XLM, XMR en XRP via BTC afgeleid (de paden eindigen op _BTC.json, pogingbestand regel 131, 132 en 146 tot en met 148): 5 van de 8 coins van de tijdkluis-toets. High en low zijn daar een benadering, en de rangorde (ATR/koers), de beginstop (3x ATR) en de stop op het laagste punt van 20 dagen van het mandje rekenen daarop.
- Contract 10a, eerlijk vooraf punt 3 en 7: alle coins zijn overlevers van de huidige beurslijsten, en rij 2 en 3 vergelijken een mandje uit een handvol oude altcoins met BTC houden, niet het mandje van de 148 van nu.
- Contract 10a, eerlijk vooraf punt 5: in de coinkluis-toets komen de poort en BTC uit de al bekeken hoofdset.
- Dit blok doet geen aanbeveling voor de app; die hoort in het rapport voor de eigenaren.

Verwachting vooraf naast de uitkomst (de lijst in het blok van de scripts):

- ETH, 1 candle die het ophaalscript "ongeldig" telt, onder R2 of R3: het werd R2, 1 candle weggelaten (1 t/m tot, 1 binnen de periode).
- BTC, 33 dagen zonder volume (R4): klopt, 33 t/m tot (3 binnen de periode).
- De 12 coins met 0 candles: klopt. BAT, BNT, KNC, LEO, LSK, MANA, PNK, REP, SC, SNT, TRX en ZRX hebben elk 0 candles naar het harnas t/m 2017-08-16.
- IOTA en BCH onder de ondergrens van 400: klopt, IOTA 66 en BCH 3 candles t/m 2017-08-16.
- Aanvulling: de lijst noemde niet dat ook ETC (389 candles t/m 2017-08-16) en ZEC (293) onder de ondergrens van 400 vallen. Dat volgt mechanisch uit 10a en is geen afwijking van het script, wel een onvolledige lijst.
- LTC tot 2016-08-02: niet apart nagegaan. Het pogingbestand en kluis.json noemen per coin geen einddatum na `stukken()`; ze tonen alleen dat LTC 1540 candles naar het harnas gaf en bij de coins na `stukken()` staat.

Rechtzetting van het blok van de scripts: het bewijs van commit 067ffac staat in Kader-loop-bewijs/kluis-vastleggen-2/. Het blok noemde Kader-loop-bewijs/kluis-vastleggen/; dat is de map van de afgekeurde eerste bouw f21f5fe, en die commit staat niet op de looptak.

Wat volgt:

- Het rapport voor de eigenaren (stap 7).
- Geen wijziging van de app, geen PR en geen merge zonder akkoord van de eigenaar.
