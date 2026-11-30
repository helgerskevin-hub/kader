# Vergelijking: Origineel, Nu en het mandje (30 nov 2026)

Voor Thom en Kevin. De tabellen en de opzet staan in meting R in `docs/metingen.md`, het script is
`app/scripts/meting-vergelijk.ts`. Aan de app is niets veranderd.

**Dit is een beschrijving van al bekeken historie, geen toets.** Alle jaren (15 nov 2019 t/m 29 nov
2026) en alle coins zaten al in eerdere metingen, en het mandje is op de 57 coins uit ongeveer dertig
varianten gekozen. In deze meting is geen nieuwe regel en geen drempel afgesteld.

## De drie generaties

- **Origineel** (tot 11 nov): KOOP bij score 55+ en R/R 2, met de stop onder de recente bodem en
  het doel op 3x ATR. Alleen bij open marktklimaat (zo toonde de app hem).
- **Nu** (11 en 12 nov): score 55+ bij open klimaat, stop 3x ATR, doel 3R, hoogstens 30 dagen.
- **Mandje** (sinds 12 nov): bij open klimaat de 5 rustigste coins, geen doel, de stop schuift mee
  met het laagste punt van de laatste 20 dagen.

Gerekend als portefeuille met 1,5% kosten per kant (1% ernaast), instap op de open na het signaal.
Origineel en Nu met 10 plekken, en ook met 5 zodat het aantal plekken het verschil niet verklaart.

## Wie won

**Het mandje, en ruim.** Op jaarrendement staat op elke set coins het mandje bovenaan, Nu in het
midden en Origineel onderaan. Dat blijft zo met 1% kosten, met 5 plekken voor de andere twee, zonder
2021 en als de paar trades die op een delisting of datagat eindigden op -90% gezet worden. Eén
uitzondering: met 1% en 5 plekken op de nieuwe coins staat Origineel net voor Nu (-15% tegen -16%,
allebei verlies). Op andere maten is
het minder strak: in 2022 verloor Origineel op de nieuwe coins minder dan het mandje, en op terugval
en op de slechtste 12 maanden is Origineel vaak minder slecht dan Nu.

| per jaar (terugval), 1,5% per kant | 57 coins | 148 coins | 352 nieuwe coins |
|---|---|---|---|
| BTC houden | +32% (-77%) | +32% (-77%) | +32% (-77%) |
| Origineel | -14% (-86%) | -18% (-92%) | -27% (-96%) |
| Nu | +1% (-93%) | +18% (-92%) | -12% (-97%) |
| Mandje | **+91% (-65%)** | **+79% (-70%)** | **+40% (-75%)** |

In de app draaiden Origineel en Nu op de 57 coins en het mandje op de 148. Die combinatie: Origineel
-14%, Nu +1%, mandje +79% per jaar.

## Waar het verschil zit

**Bear-dagen** (BTC onder zijn 200-daags gemiddelde, 40% van de dagen): het mandje staat daar
ongeveer stil (-5% tot +2% per jaar), Nu en Origineel verliezen 16 tot 26% per jaar. BTC houden
verliest op die dagen 5% per jaar, maar zakt binnen de bear-periode van 2022 wel 64%; het mandje
34 tot 41%, Nu 57 tot 64%.

**Bull-dagen**: het mandje haalt +81% tot +198% per jaar, BTC houden +63%, Nu tussen -1% en +55%,
Origineel verliest ook hier geld (-7% tot -33%).

**Per periode** (per jaar, 148 coins):

| | 2020-21 | 2022 | 2023-24 | 2025 t/m nov 2026 |
|---|---|---|---|---|
| BTC houden | +153% | -64% | **+138%** | -21% |
| Origineel | +40% | -52% | -25% | -33% |
| Nu | +368% | -51% | -20% | -32% |
| Mandje | **+676%** | **-43%** | +26% | **+4%** |

**Rollend over 12 maanden** (72 vensters): het mandje deed het beter dan de andere twee in 74% van de
vensters op de 148 coins (89% op de 57, 65% op de nieuwe coins). Tegen BTC houden won het in 56%
(67%, 47%). De vensters overlappen elkaar elf maanden, dus dat zijn geen kansen.

## Wat er NIET uit volgt

- **Dat het mandje BTC houden verslaat.** Zonder 2021 haalt het mandje +28% per jaar op de 57
  coins, +20% op de 148 en -4% op de nieuwe coins, tegen +28% voor BTC houden. Het voordeel is dan
  de kleinere terugval (-45% tot -66% tegen -67%), niet het rendement. In 2023-24 liep BTC houden
  ver voor.
- **Dat het mandje het zo blijft doen.** Dit is dezelfde historie waarop het gekozen is. Het enige
  schone bewijs is de papieren naloop sinds 12 nov 2026 met de lat uit `docs/mandje-lat.md`.
- **Dat Origineel precies zo in de app werkte.** De app rekende op de lopende dag, had geen houdtijd
  van 30 dagen en sorteerde iets anders. De grote lijn (na kosten verlies) zagen meting M en N al.
- **Iets over gemiddelde R per trade tussen de regels.** Elke regel rekent R op zijn eigen stop. Per
  trade in procenten van de inleg staat in meting R; het mandje leeft van een handvol grote winnaars,
  de mediane trade verliest bij alle drie.
- **Iets over eToro zelf.** De 1,5% kosten, de spread, het dagelijks verzetten van de stop en welke
  coins eToro heeft (op de nieuwe coins kiest het mandje ook Tron-tokens en XMR) zijn aannames.

## Voor de loop

Hypotheses die uit deze cijfers opkomen. Niet uitgewerkt, niet gemeten:

1. Het mandje loopt in beide fasen voor, het meest op bull-dagen, en is als enige ongeveer vlak op
   bear-dagen. Welk deel doet dat werk: de meelopende stop of de keuze voor rustige coins?
2. In 2023-24 bleef het mandje ver achter bij BTC houden. Een kern van BTC houden met het mandje
   ernaast (al genoemd in `docs/review-markt-algoritme.md`) zou daar iets aan kunnen doen.
3. Origineel verloor op de nieuwe coins in 2022 minder dan het mandje (-39% tegen -50%). Een krappe
   stop beperkt een crashjaar, ook al kost hij elders geld.
4. Nu met 10 plekken deed het op de 148 coins beter dan op de 57, met 5 plekken andersom. De
   verschillen tussen varianten van Nu zijn kennelijk niet stevig.
5. 2021 bepaalt bij alle drie de CAGR. Een lat of toets die 2021 apart zet, zegt meer over de jaren
   erna.
