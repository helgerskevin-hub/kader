// Bron voor het in-app wijzigingenscherm en de "nieuw in deze versie"-melding.
// Handmatig gelijk houden met CHANGELOG.md in de projectmap. Nieuwste eerst.

export interface NieuweFeature {
  icoon: 'risico' | 'doel' | 'kansen' | 'benchmark' | 'spreiding' | 'export' | 'widget' | 'copy' | 'melding' | 'ontdek' | 'ster' | 'slot';
  kleur: 'cta' | 'primair' | 'letOp' | 'winst' | 'goud';
  titel: string;
  tekst: string;
  plek: string;
  // Knop op de pagina. Een sleutel en geen callback: de plek die het scherm toont koppelt hem aan
  // een functie (onActie van NieuwInKaderScherm).
  actie?: 'pincodeInstellen';
}

export interface ChangelogEntry {
  versie: string;
  datum: string;
  punten: string[];
  // Uitgelichte wijzigingen voor de "nieuw in deze versie"-melding. Icoonnamen zijn sleutels en
  // geen componenten, zodat dit bestand vrij blijft van UI-imports; ChangelogSheet vertaalt ze.
  // `vis` is optioneel een hoofdstuk-id uit VISUALISATIES (components/informatie/vis), ook als
  // sleutel. Met `vis` wordt het hoogtepunt een veegbare kaart met die animatie; zonder `vis` valt
  // de melding terug op het icoon.
  hoogtepunten?: {
    icoon: 'kaarten' | 'keurmerk' | 'koop' | 'koppeling' | 'menu' | 'informatie';
    vis?: string;
    titel: string;
    tekst: string;
  }[];
  // Pagina's voor het scherm "Nieuw in Kader" (components/NieuwInKaderScherm): per nieuwe feature
  // een icoon, titel, uitleg en de plek waar je het vindt. Heeft de nieuwste versie dit veld, dan
  // opent dat scherm bij het eerste opstarten in plaats van de "nieuw in deze versie"-melding.
  // Icoon en kleur zijn sleutels, zodat dit bestand vrij blijft van UI-imports.
  nieuweFeatures?: NieuweFeature[];
  // Ingekorte lijst voor het scherm Wijzigingen in de app: een paar korte punten per onderdeel.
  // `punten` blijft de volledige lijst (gelijk aan CHANGELOG.md) en wordt in de app alleen getoond
  // als er geen groepen zijn.
  groepen?: { kop: string; punten: string[] }[];
  // Mijlpaal-release: toont de feestelijke opening (vallende bitcoins) bij de
  // "nieuw in deze versie"-melding.
  feest?: boolean;
}

export const CHANGELOG: ChangelogEntry[] = [
  {
    versie: '0.5.2',
    datum: '2026-12-14',
    nieuweFeatures: [
      {
        icoon: 'melding',
        kleur: 'cta',
        titel: 'Betrouwbaardere meldingen en grafiek',
        tekst: 'Een stop-loss verdwijnt niet meer stilletjes, een verstuurde melding blijft onthouden en de portfoliografiek klopt ook rond zomer- en wintertijd.',
        plek: 'Meldingen, kooporders en de grafiek van Portfolio',
      },
    ],
    punten: [
      'Het resultaat in de grafiek van Portfolio klopt nu ook op de dagen dat de klok verzet wordt. De grafiek telde per 24 uur terug, waardoor rond zomer- en wintertijd een dag kon wegvallen of dubbel kon staan; nu telt hij per kalenderdag',
      'Een stop-loss verdwijnt niet meer stilletjes. Was de aankoopprijs of de stop geen geldig getal boven nul, dan kon een kooporder zonder stop naar eToro gaan; nu waarschuwt Kader en gaat er niets uit',
      'Een melding die Kader al verstuurd heeft, blijft onthouden ook als het bijhouden in het logboek misgaat. Je krijgt dezelfde melding daardoor niet opnieuw',
    ],
  },
  {
    versie: '0.5.1',
    datum: '2026-11-27',
    nieuweFeatures: [
      {
        icoon: 'melding',
        kleur: 'cta',
        titel: 'Meldingen en widget met slot',
        tekst: 'Ook met het slot van Kader aan zie je je meldingen weer gewoon zodra je telefoon ontgrendeld is, en toont de widget weer je resultaat en posities. Op het vergrendelscherm staat nooit een coin, koers of bedrag.',
        plek: 'Meldingen en de Kader-widget',
      },
    ],
    punten: [
      'Meldingen van Kader over je posities en trades tonen weer gewoon hun volledige tekst zodra je telefoon ontgrendeld is, ook met het slot van Kader aan. Op het vergrendelscherm staat nooit een coin, koers of bedrag: koos je in Android voor het verbergen van gevoelige inhoud, dan staat er alleen dat er een nieuwe melding is; anders verschijnt de melding pas na het ontgrendelen. Een tik brengt je nog steeds op de juiste plek, na je pincode',
      'De Kader-widget op je startscherm toont weer je resultaat en posities, ook als het slot van Kader aan staat. Een tik opent Kader, dat dan zoals altijd om je pincode vraagt',
    ],
  },
  {
    versie: '0.5.0',
    datum: '2026-11-26',
    nieuweFeatures: [
      {
        icoon: 'slot',
        kleur: 'cta',
        titel: 'Kader met pincode',
        tekst: 'Open Kader met een pincode, of met je vingerafdruk of gezicht. Zo ziet niemand anders je portfolio als je telefoon even ligt. Je kiest zelf hoe snel de app weer op slot gaat.',
        plek: 'Instellingen, Beveiliging',
        actie: 'pincodeInstellen',
      },
    ],
    punten: [
      'Kader kan op slot met een pincode van zes cijfers, en ook met je vingerafdruk of gezicht. Het staat uit tot je het aanzet, bij de start van de app, in Instellingen onder Beveiliging of via Nieuw in Kader. Een te makkelijke pincode, zoals 111111 of 123456, weigert Kader',
      'Heb je eToro gekoppeld, dan is een pincode verplicht. Na deze update vraagt Kader je bij het openen eerst een pincode in te stellen. Wil je dat niet, dan kun je de koppeling verwijderen; daarna opent Kader zonder pincode. Wie nieuw koppelt, stelt de pincode in voor de sleutel op je toestel wordt bewaard',
      'Je kiest zelf hoe snel Kader weer op slot gaat als de app op de achtergrond staat: direct, na 30 seconden, 1 minuut (standaard), 5 of 15 minuten. Na een herstart van de app is hij altijd op slot',
      'Pincode vergeten? Dan bevestig je met het schermslot van je telefoon (de pincode, het patroon of het wachtwoord, niet je vingerafdruk of gezicht) en kies je een nieuwe pincode. Je gegevens blijven staan. Daarom kun je alleen een pincode instellen als je telefoon zelf een schermslot heeft',
      'Na vijf onjuiste pincodes volgt een wachttijd: eerst 30 seconden, daarna 1 minuut, 5 minuten en vanaf dan 15 minuten. Een goede pincode zet de teller terug. Kader wist nooit iets. Vingerafdruk, gezicht en het herstel via je schermslot blijven tijdens het wachten werken',
      'Een echte order vraagt na het vasthouden van de knop nog om je vingerafdruk, gezicht of pincode, en een wachtende echte order annuleren ook. Annuleer je dat, dan gebeurt er niets. In demo blijft het zoals het was',
      'Zolang het slot aan staat, ziet niemand je saldo of posities in Recente apps (vanaf Android 13). Gewone schermafbeeldingen blijven werken',
      'Zolang het slot aan staat, toont de Kader-widget op je startscherm alleen dat Kader vergrendeld is, zonder resultaat of posities. Een tik opent Kader, dat dan om je pincode vraagt. Meldingen van Kader zeggen dan alleen dat er een nieuwe melding is, zonder coin, koers of bedrag, zodat er niets over je posities of trades op je vergrendelscherm staat. Een tik opent Kader, en na je pincode kom je op de juiste plek uit',
    ],
  },
  {
    versie: '0.4.5',
    datum: '2026-11-18',
    nieuweFeatures: [
      {
        icoon: 'melding',
        kleur: 'cta',
        titel: 'Rustigere meldingen',
        tekst: 'Winst beschermen komt nu één keer per situatie, niet meer elke zes uur. Pas als de situatie voorbij is en opnieuw ontstaat, meldt Kader het weer.',
        plek: 'Meldingen, bij je open posities',
      },
    ],
    punten: [
      'De melding Winst beschermen komt nu één keer per situatie, niet meer elke zes uur. Zolang je coin in winst onder zijn 50-daags gemiddelde blijft in een dalende markt, blijft Kader stil. Pas als dat voorbij is en daarna opnieuw ontstaat, krijg je weer een melding',
      'Het scherm Nieuw in Kader, de rondleiding langs wat er nieuw is, opent na een update weer. In 0.4.3 en 0.4.4 viel het terug op de oude lijst met wijzigingen',
    ],
  },
  {
    versie: '0.4.4',
    datum: '2026-11-12',
    punten: [
      'Markt heeft weer een koopadvies: het Kader-mandje, bovenaan het scherm. Bij een gunstig marktklimaat vult Kader het met de vijf coins die het minst bewegen. Er is geen doel, en de stop schuift elke dag mee naar het laagste punt van de laatste twintig dagen. Koop je een coin uit het mandje, dan gaat de order zonder doel en meldt Kader wanneer je stop omhoog kan; dat is de enige plek waar Kader nog voorstelt je stop te verzetten. Het mandje heeft een eerlijke lat: staat het op 12 mei of 12 november 2027 meer dan 10% lager dan bij de start, of zakt het meer dan 60% onder zijn hoogste stand, dan stopt het advies. Signaalresultaat laat zien hoe het ervoor staat, naast bitcoin houden. De kooplabels KOOPZONE, STERK KOOP en BEVESTIGD zijn definitief weg, en AFWACHTEN staat niet meer op elke kaart',
      'Informatie heeft een nieuw hoofdstuk Wat betekent R?, dat met een voorbeeld in euro uitlegt wat een getal als +0,11 R zegt. Het hoofdstuk Het Kader-mandje en de tekst bij het mandje in Signaalresultaat leggen in gewone woorden uit hoe het mandje koopt en verkoopt en wanneer het advies stopt',
      'Buiten het mandje stelt Kader niet meer voor je stop op te trekken, niet in Portfolio, niet op Vandaag en niet als melding. Het nieuwe plan is gemeten met een ruime stop die blijft staan. Het oude advies haalde die stop soms al bij een kleine winst naar je instap, en dat is precies de krappe stop die de kosten van eToro niet droeg. Zelf je stop verzetten kan nog steeds',
      'Op Kansen is Koop alleen nog de opvallende hoofdknop waar het plan voor gemeten is: bij een coin op de radar in een gunstig marktklimaat. Is het klimaat niet gunstig, of is de radar leeg en zie je de drie sterkste coins, dan staat Koop er als gewone knop. Kopen kan dus altijd, met hetzelfde plan',
      'De grote koersgrafiek op het detailscherm van een coin kan nu ook candles tonen. Zet het aan in Instellingen, onder Weergave, bij Grafiek. Een stijgende candle is hol, een dalende gevuld, en tijdens het schuiven over de grafiek zie je ook de hoogste en laagste koers van die candle. Passen er te veel in de breedte, dan voegt Kader er een paar samen, bijvoorbeeld twee dagen in één candle. Geeft de bron alleen slotkoersen, dan blijft het een lijn. De kleine grafiekjes op de kaarten blijven altijd een lijn',
    ],
  },
  {
    versie: '0.4.3',
    datum: '2026-11-12',
    punten: [
      'Kader kijkt nu naar 148 coins in plaats van 57: elke coin die je op eToro kunt kopen en die een handelspaar op Binance heeft, zoals Bittensor, Ethena, Jupiter, Worldcoin, Dogwifhat en Bonk. Het marktklimaat rekent nog op de 57 coins waarop het gemeten is. Een scan duurt daardoor ongeveer twee keer zo lang. Coins waarvan geen vrij logo bestaat, hebben een eigen badge in hun merkkleur',
      'Signaalresultaat loopt nu ook een nieuwe regel na: een papieren portefeuille van de vijf rustigste coins. Bij een gunstig klimaat koopt hij de coins die het minst bewegen, zonder doel, met een stop die elke dag meeloopt met het laagste punt van de laatste twintig dagen. In een meting op coins die Kader nooit eerder had bekeken deed deze regel het beter dan de huidige signalen. Hier zie je of hij dat live ook doet, naast wat bitcoin houden in dezelfde tijd opleverde. Geen koopadvies, er gaan geen echte orders uit',
      'Markt toont geen kooplabels meer tot ze zich bewijzen. Kader heeft KOOPZONE, STERK KOOP en BEVESTIGD opnieuw gemeten met de kosten van eToro erbij, op jaren die bij het afstellen niet gebruikt waren. Een koopsignaal hield gemiddeld +0,11 R per trade over, maar niet aantoonbaar meer dan nul, en STERK KOOP en BEVESTIGD kozen niet beter dan gewone koopsignalen. Elke coin staat daarom op AFWACHTEN. Kopen kan gewoon, met de knop Koop',
      'Markt heeft een nieuw plan bij elke coin: de stop drie keer de gemiddelde dagbeweging onder de koers, het doel op drie keer dat risico. Met het oude plan, de stop onder het laagste punt van tien dagen, verloor een koopsignaal na kosten gemiddeld 0,14 R per trade. De stop ligt nu ruimer, dus bij hetzelfde risico per trade koop je een kleinere positie',
      'De score op Markt kijkt nu naar de laatste afgesloten dag, net als op Kansen, en verspringt dus niet meer in de loop van de dag. De prijs en het plan volgen de koers van nu. Markt en Kansen tonen daardoor ook hetzelfde marktklimaat',
      'Signaalresultaat rekent nu na kosten en begint opnieuw, omdat de oude regels het oude plan volgden. Het blijft de signalen van de score en het klimaat volgen, ook nu Kader ze niet als koopadvies toont. Zo kan een label terugkomen als het zich bewijst. De melding bij een sterk koopsignaal, Wat moet ik nu kopen en Gemiste kansen staan uit zolang er geen bewezen label is',
      'De uitleg over voorlopers en achterblijvers op bitcoin beweert niet meer dat achterblijvers het beter doen. Dat bleek een markteffect',
      'Kansen is nu een volglijst en geeft geen koopsignaal meer. Kader heeft de radar voor het eerst doorgerekend met de kosten van eToro: 1% bij kopen en 1% bij verkopen. Met het oude plan verloor een koopsignaal op Kansen dan gemiddeld geld. Het plan op elke kaart is daarom ruimer geworden: de stop 3x ATR onder de koers en het doel op drie keer dat risico. Dat hield na kosten wel iets over, maar welke coin de radar kiest bleek niet aantoonbaar beter dan een willekeurige coin op dezelfde dag. Daarom staat er WATCH en geen KOOP. Kopen kan nog steeds met de knop Koop op de kaart',
      'De score op Kansen kijkt nu naar de laatste afgesloten dag en verspringt dus niet meer in de loop van de dag. De prijs en het plan volgen wel de koers van nu',
      'Kansen kijkt nu ook naar het marktklimaat. Is dat gemengd of ongunstig, dan staat het boven de lijst',
      'Heb je een coin van de radar al, dan staat er Heb je al op de kaart. Beweegt een coin sterk mee met een van je posities, dan zegt de kaart dat erbij',
      'Bij Waarom stond het verschil met bitcoin als sterker dan BTC. Dat las als een pluspunt, terwijl het niet meetelt in de score. Het staat er nu als kaal getal',
      'Signaalresultaat houdt nu ook de volglijst van Kansen bij. Elke coin die op de radar komt, volgt Kader met het plan van de kaart, tot stop, doel of 30 dagen. Je ziet het gemiddelde resultaat na de kosten van eToro, apart voor een gunstig en een ander marktklimaat, naast wat de meting voorspelde. Het zijn geen koopsignalen en ze tellen niet mee in de andere cijfers',
      'Op de kaart van Kansen staat nu ook hoeveel de koers vandaag bewogen is, onder NU. De score en de afstand tot de top zijn van de laatste afgesloten dag, de prijs is van nu; dit getal laat zien waarom die twee soms uit elkaar lopen',
      'Het vermogen op de widget telt je posities nu tegen de koers van nu, net als de statuskaart op Portfolio. Eerder stond er het bedrag van de laatste eToro-sync, met je posities op wat je erin stopte',
    ],
  },
  {
    versie: '0.4.2',
    datum: '2026-11-10',
    nieuweFeatures: [
      {
        icoon: 'widget',
        kleur: 'primair',
        titel: 'Een duidelijkere widget',
        tekst: 'Je open resultaat staat nu in procenten, en op de brede widget heeft elke positie een balk van stop naar doel. De widget ververst ook als je meldingen uit staan.',
        plek: 'Je startscherm',
      },
      {
        icoon: 'spreiding',
        kleur: 'cta',
        titel: 'Kies zelf wat de widget toont',
        tekst: 'Procenten, dollars of R, je resultaat of je vermogen, met of zonder balken, en welke posities. Dollars staan er alleen op als jij dat kiest.',
        plek: 'Instellingen, onder Widget',
      },
    ],
    punten: [
      'De widget is vernieuwd. Hij toont je open resultaat nu standaard in procenten, met de dollars eronder als je die aanzet, en op de brede widget per positie een balk van stop naar doel met een stip op de koers. In Instellingen, onder Widget, kies je de indeling (Resultaat of Vermogen), het hoofdgetal (%, $ of R), de balken, welke posities erop staan (dichtst bij stop of doel, grootste, of beste en slechtste) en hoeveel. Rechtsboven staat hoe laat de cijfers zijn; zijn ze ouder dan twee uur, dan is de tijd oranje. De widget ververst nu ook op de achtergrond als je meldingen uit staan',
    ],
  },
  {
    versie: '0.4.1',
    datum: '2026-11-10',
    nieuweFeatures: [
      {
        icoon: 'spreiding',
        kleur: 'primair',
        titel: 'Je kapitaal komt nu uit eToro',
        tekst: 'Met een koppeling vult Kader je handelskapitaal zelf in, apart voor Demo en Echt. Op Portfolio zie je hoeveel in je eigen trades zit en hoeveel in copies.',
        plek: 'Portfolio, bovenaan',
      },
      {
        icoon: 'ontdek',
        kleur: 'cta',
        titel: 'Traders zoeken en vergelijken',
        tekst: 'Zoek een trader op naam, sorteer op score, rendement of daling en filter op Laag risico. Het profiel toont zijn rendement tegen BTC en waar zijn geld in zit.',
        plek: 'Copy, onder Ontdek',
      },
      {
        icoon: 'ster',
        kleur: 'goud',
        titel: 'Je favorieten bovenaan de Feed',
        tekst: 'Tik op een favoriet om alleen zijn trades te zien. Met de bel in zijn profiel zet je de meldingen van één trader uit. Kader houdt bij hoe zijn trades uitpakken.',
        plek: 'Copy, onder Feed',
      },
      {
        icoon: 'copy',
        kleur: 'letOp',
        titel: 'Mijn copies per trader',
        tekst: 'Je copies staan per trader, met resultaat en je instap naast die van de trader. Verkopen kan meteen. Kies hoeveel van je kapitaal hooguit in copies mag.',
        plek: 'Copy, onder Mijn copies',
      },
    ],
    punten: [
      'Demo en Echt worden bij het ophalen uit eToro nu strikt uit elkaar gehouden. Had een demo-positie toevallig hetzelfde nummer als een echte, dan kon de ene de andere in je portfolio overschrijven. Dat kan niet meer, en ook de koppeling van copies en de afhandeling van een verkooporder kijken nu naar de omgeving',
      'Mijn copies is opnieuw opgezet. Je copies staan per trader, met wat open staat en wat al dicht is, in dollars en procenten. Een open copy is dezelfde kaart als op Portfolio, dus je kunt hem daar meteen verkopen of je stop en doel aanpassen; er gaat pas iets naar eToro als jij bevestigt. Per copy zie je hoeveel hoger of lager jij instapte dan de trader. In de Copy-instellingen kies je hoeveel van je handelskapitaal hooguit in copies mag, standaard 25%. Mijn copies laat zien waar je staat, en gaat een nieuwe kopie erboven, dan zegt de koopsheet het. Kopen blijft gewoon mogelijk. Een lege portfolio bij eToro leidt niet meer meteen tot uitstapmeldingen: Kader wacht een ronde om een hapering uit te sluiten',
      'Het traderprofiel laat meer zien. Een lijn toont zijn rendement over twaalf maanden, met als stippellijn wat BTC vasthouden in dezelfde tijd deed. Een ring toont waar zijn geld nu in zit, per coin en met alles buiten Kaders coins als één deel. Onder Gesloten sinds je ster staan de trades die Kader hem zag sluiten, met het resultaat bij benadering. Bij de Kader-score en elke deelscore legt een i-knop uit welk eToro-cijfer erachter zit en hoe het telt. Je kunt per favoriet een eigen bedrag per kopie kiezen; de koopsheet begint dan met dat bedrag, en jij bevestigt zoals altijd',
      'Ontdek heeft een zoekveld. Staat een trader niet in de lijst, dan zoekt Kader hem op bij eToro en zegt erbij waarom hij er niet in staat, bijvoorbeeld omdat hij korter dan 52 weken actief is. Je kunt sorteren op Kader-score, rendement, kleinste daling of copiers, en filteren op Laag risico en Alleen KOPIEER. Kader houdt voortaan zelf bij hoe de trades van je favorieten uitpakken. Op hun kaart staat Sinds je ster, met het gemiddelde resultaat per trade. Dat is een benadering, want Kader ziet een sluiting pas bij de volgende check',
      'In de Feed staan je favorieten nu als rij bovenaan. Een tik toont alleen de trades van die trader, lang drukken opent zijn profiel. Met de bel in een profiel zet je de meldingen over nieuwe trades van één trader uit; zijn trades komen dan nog wel in je Feed. Om het coinlogo staat Kaders eigen score voor die coin, zodat je ziet of Kader er zelf ook iets in ziet. Stapt een trader uit een trade die jij kopieerde, dan opent een tik op de melding de verkoopsheet voor precies die positie, en in de Feed en Mijn copies staat de knop Verkoop ook. Verkopen gebeurt pas als jij bevestigt',
      'Copy legt nu zelf uit hoe het werkt. Bij je eerste bezoek loop je in vier stappen langs Ontdek, de ster, kopiëren en de veiligheidsregels, en kies je daarna je bedrag. Boven de Feed staat wanneer Kader voor het laatst bij je favorieten keek en hoe vaak hij kijkt. Zonder eToro-koppeling opent de knop Koppel eToro meteen de koppelwizard. In Ontdek legt Hoe kiest Kader deze traders? uit waar de lijst vandaan komt, welke drempels gelden en hoe de score is opgebouwd. In het boek staat een nieuw hoofdstuk over Copy, en het hoofdstuk over het trader-oordeel is uitgebreid',
      'De Copy-tab heeft dezelfde kaarten als Markt en Kansen gekregen. Een trade in de Feed is compacter: coin, trader, hoeveel de koers sinds de trader bewoog, de stop-doel-baan en een duidelijk label als Kopieerbaar, Te laat of Gekopieerd. Een tik klapt de reden en de cijfers uit. In Ontdek staat de Kader-score als ring om de avatar, met het rendement en drie cijfers eronder. Ook het traderprofiel en Mijn copies zijn rustiger opgezet',
      'Met een eToro-koppeling vult Kader je handelskapitaal nu zelf in: alles wat er op je account staat, dus je vrije saldo, je posities, je copies en het resultaat dat nog open staat. Het wordt bij elke sync bijgewerkt, apart voor Demo en Echt. Blootstelling, risico per trade, open risico en de kooporder rekenen er meteen mee. Zonder koppeling vul je het zoals voorheen zelf in',
      'Op Portfolio zie je nu hoeveel van je geld in je eigen trades zit en hoeveel in copies, in dollars en als deel van je vermogen. Geld dat eToro voor je kopieert via Kopieer alles telt mee in je totale vermogen. Een tik op Copies opent Mijn copies. In de lijst met posities staat bij een gekopieerde trade van wie hij komt, en met Alles, Eigen en Copies filter je de lijst',
    ],
  },
  {
    versie: '0.4.0',
    datum: '2026-11-09',
    nieuweFeatures: [
      {
        icoon: 'copy',
        kleur: 'primair',
        titel: 'Kopieer de beste crypto-traders',
        tekst: 'De tab Copy vervangt Traders. Onder Ontdek staan de crypto-traders van eToro met een Kader-score en het oordeel KOPIEER, VOLG of VERMIJD.',
        plek: 'Copy, onder Ontdek',
      },
      {
        icoon: 'melding',
        kleur: 'cta',
        titel: 'Een melding bij elke nieuwe trade',
        tekst: 'Geef een trader een ster en Kader meldt zijn nieuwe crypto-trades. Een tik opent de kooporder, al ingevuld met je copybedrag, stop en doel.',
        plek: 'Copy, onder Feed',
      },
      {
        icoon: 'risico',
        kleur: 'letOp',
        titel: 'Veilig kopiëren',
        tekst: 'Altijd long, zonder hefboom en met een stop. Staat de koers al meer dan 2% verder dan bij de trader, dan kopieert Kader niet meer.',
        plek: 'De kooporder vanuit Copy',
      },
    ],
    punten: [
      'Nieuw: de tab Copy vervangt Traders. Onder Ontdek staan de beste crypto-traders van eToro met een Kader-score en het oordeel KOPIEER, VOLG of VERMIJD. Met de ster maak je een trader favoriet, en Kader meldt dan zijn nieuwe crypto-trades: elke minuut als Copy open staat, anders ongeveer elk kwartier. Een tik op de melding opent de kooporder al ingevuld met je copybedrag en de stop en het doel van de trader, of die van Kader als hij er zelf geen zette. Altijd zonder hefboom en alleen long. Staat de koers al meer dan 2% verder, dan zegt Kader dat je te laat bent. Mijn copies laat zien wat je kopieerde en meldt het als een trader uit een positie stapt die jij ook hebt. Bij rustige traders kun je ook alles kopiëren via eToro\'s eigen CopyTrader. De handmatige beoordeling staat onder Ontdek',
    ],
  },
  {
    versie: '0.3.0',
    datum: '2026-11-06',
    nieuweFeatures: [
      {
        icoon: 'risico',
        kleur: 'letOp',
        titel: 'Je risico in beeld',
        tekst: 'Kader toont wat je verliest als al je stops tegelijk geraakt worden, zet na drie verliestrades een rem aan en rekent de spread door in R.',
        plek: 'Portfolio en de kooporder',
      },
      {
        icoon: 'doel',
        kleur: 'cta',
        titel: 'Eén ding vandaag',
        tekst: 'Eén kaart met het belangrijkste dat je nu kunt doen: winst nemen, je stop optrekken of een sterk koopsignaal. Open posities gaan voor.',
        plek: 'Bovenaan Markt',
      },
      {
        icoon: 'kansen',
        kleur: 'primair',
        titel: 'Gemiste kansen',
        tekst: 'Signalen die hun doel haalden terwijl je niet kocht, en eerlijk daarnaast de stops die je zo ontweek.',
        plek: 'Markt en Signaalresultaat',
      },
      {
        icoon: 'benchmark',
        kleur: 'cta',
        titel: 'Jij tegen BTC',
        tekst: 'Een gestippelde lijn laat zien wat hetzelfde geld op dezelfde dagen in BTC had gedaan. Zo weet je of je beter deed dan vasthouden.',
        plek: 'Waardegrafiek in Historie',
      },
      {
        icoon: 'spreiding',
        kleur: 'primair',
        titel: 'Spreiding',
        tekst: 'Hoeveel losse weddenschappen zijn je open posities echt? Per positie zie je hoe sterk hij met BTC meebeweegt.',
        plek: 'Portfolio en de kooporder',
      },
      {
        icoon: 'export',
        kleur: 'cta',
        titel: 'Exporteren',
        tekst: 'Deel je afgesloten trades per jaar als CSV, of als PDF-jaaroverzicht met de waarde van je open posities op 1 januari.',
        plek: 'Deel-icoon rechtsboven in Historie',
      },
      {
        icoon: 'widget',
        kleur: 'cta',
        titel: 'Widget voor je startscherm',
        tekst: 'Het open resultaat van je posities in R, in één oogopslag. Breder zie je ook de posities die het dichtst bij hun stop of doel staan.',
        plek: 'Houd je startscherm lang ingedrukt',
      },
    ],
    punten: [
'Nieuw: het scherm Nieuw in Kader. Na een update loop je in een paar veegbare stappen langs wat er nieuw is, met per onderdeel waar je het vindt. Het vervangt de oude melding en opent één keer per versie. Opnieuw bekijken kan altijd via Instellingen, Wijzigingen, Bekijk de rondleiding',
      'Nieuw: een Kader-widget voor je startscherm. Klein toont hij het open resultaat van je posities in R, breder ook de drie posities die het dichtst bij hun stop of doel staan. In Demo staat er klein Demo bij. Een tik opent Portfolio. De widget ververst als je Kader gebruikt, en daarbuiten ongeveer elk half uur. Bedragen in dollars staan er alleen op als je dat in Instellingen onder Widget aanzet',
      'Nieuw in Historie: exporteren. Het deel-icoon rechtsboven opent een sheet waar je een jaar kiest en je afgesloten trades als CSV of als PDF-jaaroverzicht deelt, met per trade open- en sluitdatum, instap, uitstap, bedrag, R en resultaat in dollars en euro\'s. Het overzicht toont ook de waarde van je open posities op 1 januari in euro\'s (box 3-peildatum). Alleen echt geld, demo-trades gaan nooit mee. Is de koers van een dag niet te vinden, dan staat er "koers onbekend" of blijft het veld leeg',
      'Nieuw op Portfolio: de kaart Spreiding. Die laat zien hoeveel losse weddenschappen je open posities eigenlijk zijn, want crypto beweegt vaak samen met BTC. Per positie zie je hoe sterk hij met BTC meebeweegt, gemeten over de afgelopen 30 dagen. In de kooporder staat een regel als de coin sterk meebeweegt met posities die je al hebt',
      'Nieuw: Gemiste kansen. Signalen die hun doel haalden terwijl je binnen 3 dagen niet kocht, en eerlijk daarnaast de stops die je zo ontweek, in R en in geld bij je eigen risico. Te zien als groep in Signaalresultaat, en op Markt als compacte rij zodra er de afgelopen week iets bijkwam. Die rij opent een eigen scherm met de signalen',
      'In de waardegrafiek van Historie staat nu een gestippelde lijn: hetzelfde geld op dezelfde dagen in BTC. Daaronder zie je of je over je gesloten trades in de gekozen periode beter of slechter deed dan BTC vasthouden',
      'Nieuw bovenaan Markt: Eén ding vandaag. Eén kaart met het belangrijkste wat je vandaag kunt doen, waarbij je open posities voorgaan: winst nemen bij je doel, je stop optrekken als een positie ruim in winst staat, en pas daarna een sterk koopsignaal, als je binnen je risicoplafond zit en de rem niet loopt. Een tik opent de actie zelf. Met het kruisje veeg je de kaart weg tot morgen, tenzij er iets belangrijkers bijkomt',
      'Nieuw op Portfolio: de kaart Open risico. Die laat zien wat je verliest als de stops van al je open posities tegelijk geraakt worden, als deel van je handelskapitaal, met een plafond van 5%. Een positie waarvan de stop al op of boven je instap staat telt als 0. In de kooporder zie je daarnaast wat je open risico wordt met deze order erbij, en boven de 5% kleurt dat oranje',
      'Na 3 verliestrades op rij gaat er 24 uur een rem aan. Op Markt en Kansen staat dan een rustige kaart, en de kooporder vraagt eerst een extra tik voordat de koopknop verschijnt. Kopen blijft kunnen, en met twee tikken op Rem opheffen haal je de rem weg',
      'Met een eToro-koppeling laat de kooporder zien hoeveel R de spread je kost voordat de koers beweegt, en de R/R na spread naast de gewone R/R. Kan Kader de live koers niet ophalen, dan toont hij niets in plaats van een schatting',
      'Nieuw in Instellingen: Risico per trade, 0.5%, 1% of 2% van je handelskapitaal. In de kooporder staat daarbij de knop Mijn risico: Kader rekent het bedrag uit waarbij je bij je stop precies dat deel verliest, en vult het voor als je zelf nog niets koos. Onder het bedrag zie je wat je bij je stop verliest, in dollars, als deel van je kapitaal en ongeveer in euro\'s. Kom je boven je gekozen risico uit, of valt Mijn risico onder het eToro-minimum, dan zegt Kader dat erbij',
      'Elke zondag vanaf 18:00 een weekrapport: je resultaat van die week in R, bij hoeveel trades je je plan volgde, en hoe de signalen van Kader het deden. Een tik opent Portfolio. Uit te zetten in Instellingen onder Meldingen; een week zonder gesloten trades of signalen geeft geen melding',
      'Historie heeft een kaart Discipline. Kader kijkt per afgesloten trade of je je aan het plan hield: eindigde de trade op de stop of het doel waarmee je hem opende? Je ziet een score van 0 tot 100, de afwijking die je het vaakst maakt, en wat een stop die niet hield je extra kostte in R. Een trade die afweek krijgt in de lijst een label, zoals Stop verlaagd of Eerder gesloten. Een stop optrekken om winst vast te zetten telt als het plan volgen',
      'Nieuw scherm Signaalresultaat, in het menu rechtsboven. Kader houdt vanaf nu elk koopsignaal bij en kijkt daarna zelf of eerst het doel of de stop geraakt werd, of dat het signaal na 30 dagen verloopt. Je ziet het gemiddelde resultaat in R, hoe vaak een signaal raak was, de uitsplitsing per scoreband en per advies, en de backtest als ijkpunt ernaast. Het boek begint leeg: na een paar weken zie je of de signalen live doen wat de backtest belooft',
    ],
  },
  {
    versie: '0.2.5',
    datum: '2026-11-04',
    punten: [
      'Shorts zijn uit Kader gehaald. Er staan geen short-signalen meer op Markt, het boek-icoon heeft geen hoofdstuk Shorts meer, en via eToro kun je alleen nog kopen. Je voert ook geen short meer zelf in. Staat er bij eToro toch een shortpositie of shortorder, dan slaat de import die over en zie je bij het importeren waarom. Shorts die al in Kader stonden, ook gesloten shorts in je historie, zijn verdwenen',
    ],
  },
  {
    versie: '0.2.4',
    datum: '2026-10-26',
    punten: [
      'De bear-modus-kaart op Markt heeft de nieuwe opmaak: een kop met icoon en "Actief"-label in plaats van de rode rand, en de punten waar Kader op let staan als rijen met een eigen icoon',
      'Een eToro-positie zonder stop toont geen onzinstop als 0.0000000892 meer. Kader zegt nu gewoon: "Je hebt geen stop. Dit gaat tegen het Kader in"',
      'Bij een eToro-positie staat Verkopen nu als hoofdknop, en Verwijder staat niet meer ernaast. Wil je een positie uit Kader halen zonder te verkopen, dan staat onderaan de kaart "Niet meer tonen in Kader"',
    ],
  },
  {
    versie: '0.2.3',
    datum: '2026-10-18',
    punten: [
      'In Historie staat nu bovenaan je portfoliowaarde over tijd. Sleep met je vinger over de lijn en je ziet de waarde op elke dag. Vanaf nu bewaart Kader elke dag je echte waarde; de tijd daarvoor rekent Kader terug uit je eToro-trades, zonder stortingen en opnames',
      'De koersgrafiek van een coin heeft nu ook 24U en 7D. Je ziet het verloop per kwartier en per uur, en bij het scrubben staat het tijdstip erbij',
      'Bij de stop staat nu gewoon één waarde: de stop die je bij eToro echt kunt zetten. Het label AANGEPAST en de uitleg erover zijn weg; de R/R rekent zoals altijd met die stop. Bij een positie in je portfolio toont Kader je echte stop bij eToro',
      'Een melding "zet je winst vast" noemt nu de juiste R. Kader rekende met je huidige stop, en stond die al vlak onder je instap, dan werd een kleine winst al snel "16R". Kader onthoudt nu de stop waarmee je positie opende en rekent daarmee, ook voor de gemiddelde R in je statistieken. Bij posities van vóór deze versie gebruikt Kader je huidige stop zolang die nog onder je instap ligt',
      'Je kunt in je echte account nu ook een stop boven je aankoopprijs zetten om winst vast te zetten, net als in demo, zolang hij onder de huidige koers blijft. Een tik op de melding "zet je winst vast" opent dan altijd het stopvenster met het voorstel ingevuld; doorgeven doe je zelf',
    ],
  },
  {
    versie: '0.2.2',
    datum: '2026-10-10',
    punten: [
      'Vegen door de drie sterkste op de radar (en de carrousel op Markt) schiet niet meer per ongeluk door naar een andere tab, ook niet bij een snelle veeg',
      'Het detailscherm van een coin heeft de nieuwe opmaak: de scorering om het logo, elke sectie als kaart, het plan als stop-doelbaan met de koers erop en de indicatoren als tegels',
    ],
  },
  {
    versie: '0.2.1',
    datum: '2026-10-09',
    punten: [
      'Historie is opnieuw opgezet: kies een periode, zie je resultaat met het verloop erbij, filter op gewonnen of verloren, en je trades staan per maand met het maandtotaal. Verwijderen doe je door een trade naar links te vegen, met een paar seconden om het ongedaan te maken',
      'Een kooporder die eToro al heeft uitgevoerd, blijft niet meer hangen onder Wachtende orders. Kader vraagt de status van je eigen orders na en ververst na een order tot tien minuten lang zelf, zolang de app open staat',
      'De balk met In posities en Beschikbaar op Portfolio bleef op Android grijs zodra je eToro-saldo binnenkwam. Hij toont nu weer de verdeling, met een derde stuk Gereserveerd voor geld dat vastzit in wachtende orders',
      'Met een eToro-koppeling tellen in die balk alleen je eToro-posities van de omgeving waar je in staat. Handmatige trades worden niet meer bij je eToro-saldo opgeteld, en zo ook je demo-geld niet bij echt geld',
      'Op Markt zie je je favorieten weer, ook als ze buiten de top 20 vallen. Met Toon alle coins onder de lijst zie je alle geanalyseerde coins',
      'Nieuw hoofdstuk in Informatie: Zo komt de analyse tot stand, van 57 coins naar de lijst op Markt',
      'Minder meldingen. Kader meldt nog: de ochtendmelding om 9:00, een sterk koopsignaal, stop of doel geraakt, je eigen prijsalerts, het voorstel om je stop aan te trekken, en het advies om (deels) winst te nemen. De meldingen over een omslaand marktklimaat, over je doel verhogen en over zwakke posities zijn weg',
      'Staat een positie een volle stop-afstand in winst, dan stelt Kader voor je stop naar break-even of hoger te zetten. Kan Kader dat voorstel bij eToro doorgeven, dan opent een tik op de melding het stopvenster met het voorstel al ingevuld; doorgeven doe je zelf. In je echte account kan dat voor een stop voorbij je instapprijs nog niet, dan is het alleen een advies',
    ],
  },
  {
    versie: '0.2.0',
    datum: '2026-10-01',
    hoogtepunten: [
      {
        icoon: 'kaarten',
        vis: 'score',
        titel: 'Rustiger kaarten',
        tekst: 'Markt, Kansen en Portfolio hebben compactere kaarten die je met een tik uitklapt, en op Markt en Kansen staat de score als ring rond het coinlogo.',
      },
      {
        icoon: 'keurmerk',
        vis: 'advies',
        titel: 'Sterk koop, bevestigd',
        tekst: 'HIGH CONVICTION heet nu STERK KOOP met het keurmerk BEVESTIGD, en op een uitgeklapte kaart zie je welke bevestigingen meestaan.',
      },
      {
        icoon: 'koop',
        vis: 'handelen',
        titel: 'Kopen met overzicht',
        tekst: 'Je kiest een bedrag met snelknoppen en ziet in dollars wat je verliest bij de stop en wint bij het doel.',
      },
      {
        icoon: 'koppeling',
        vis: 'koppelen',
        titel: 'eToro koppelen in vijf stappen',
        tekst: 'Je kiest eerst of je alleen meekijkt of ook handelt, en de verbindingstest laat per regel zien wat werkt.',
      },
    ],
    groepen: [
      {
        kop: 'Kaarten en signalen',
        punten: [
          'Compactere kaarten op Markt, Kansen en Portfolio: tik om uit te klappen, Details opent het detailscherm',
          'HIGH CONVICTION heet nu STERK KOOP met het keurmerk BEVESTIGD',
          'Coins hebben hun eigen logo, en op Markt en Kansen staat de score als ring eromheen',
          'Bij een gemengd klimaat, of als de R/R door eToro\'s stop onder 2,0 zakt, geeft Kader geen koopsignaal',
        ],
      },
      {
        kop: 'Portfolio',
        punten: [
          'Je resultaat staat in procenten groot bovenaan elke kaart, met het bedrag eronder',
          'Sluit eToro een positie op je stop-loss of doel, dan krijg je een melding, ook als de app dicht is (dan kijkt Kader hooguit eens per kwartier)',
        ],
      },
      {
        kop: 'Handelen',
        punten: [
          'FLOW, ENJ en THETA zijn bij eToro alleen te bekijken; Kader biedt ze niet meer te koop aan',
          'Een nieuw ordervenster met snelknoppen voor het bedrag en het plan van Kader in dollars',
          'Stop en doel verzet je met grepen op één baan, binnen de grens die eToro hanteert',
          'Wissel je tussen demo en echt terwijl een ordervenster openstaat, dan gaat er geen order uit',
          'In demo zet je winst vast met een stop boven je aankoopprijs',
        ],
      },
      {
        kop: 'eToro',
        punten: [
          'Koppelen gaat in vijf stappen, met een verbindingstest die per regel laat zien wat werkt',
        ],
      },
      {
        kop: 'Instellingen',
        punten: [
          'Instellingen, Meldingen en Informatie zijn volledige schermen met gegroepeerde lijsten',
          'Naar Echt houd je Echt 800 ms vast; terug naar Demo is één tik',
        ],
      },
      {
        kop: 'Informatie',
        punten: [
          'Herschreven in 21 hoofdstukken, elk met een korte animatie, en je kunt zoeken',
        ],
      },
    ],
    punten: [
      'In demo kun je met de stopgreep en "winst beschermen" nu ook met een eToro-koppeling winst vastzetten, met een stop boven je aankoopprijs. Een meting wijst erop dat eToro de minimale afstand dan vanaf de huidige koers meet, dus bij bitcoin kan dat pas als je positie ruim 10% in winst staat. In je echte account blijft de stop voorlopig onder je aankoopprijs, tot dat daar ook gemeten is',
      'Het Marktklimaat-bericht klopt nu met wat Kader doet: bij een gemengd klimaat geeft Kader geen koopsignalen',
      'Schuift eToro je stop zo op dat de R/R onder 2,0 zakt, dan staat de kaart op Markt op AFWACHTEN in plaats van KOOPZONE of STERK KOOP',
      'Terug uit een hoofdstuk van Informatie kom je weer uit waar je in de index was gebleven',
      'Instellingen, Meldingen en Informatie zijn volledige schermen met gegroepeerde lijsten, zoals je dat van je telefoon kent',
      'Naar Echt overstappen doe je in Instellingen door Echt 800 ms vast te houden, net als de orderknop. Terug naar Demo is één tik. Het rode bevestigvenster is weg; met een schermlezer krijg je nog wel een bevestiging',
      'Het menu rechtsboven laat zien of eToro gekoppeld is en of je in demo of echt staat',
      'Meldingen staan per dag gegroepeerd, met het coinlogo en een link naar de positie of de markt. Bij een prijsalert staat de huidige koers erbij als Kader die kent',
      'Informatie is herschreven: 21 hoofdstukken, elk met wat je ziet, hoe Kader rekent en wat je ermee doet, plus een korte animatie. Je kunt zoeken, en onder Bronnen staat waar de koersen en de coinlogo\'s vandaan komen, met hun licenties',
      'De titel bovenaan een scherm wordt niet meer afgekapt naast het DEMO-merkje; het merkje staat nu onder de titel',
      'Nieuw in deze versie toont de hoogtepunten als kaarten die je opzij veegt, elk met een korte animatie. De lijst Alle wijzigingen in de app is ingekort tot de hoofdzaken per onderdeel',
      'eToro koppelen gaat nu in vijf stappen op een eigen scherm, met een voortgangsbalk. Je kiest eerst of je alleen wilt meekijken of ook wilt handelen, en de uitleg past zich daarop aan',
      'Sleutels plak je met een Plak-knop. Kader kijkt alleen of het eruitziet als een sleutel en zegt het als er bijvoorbeeld een spatie in staat',
      'De verbindingstest toont per regel wat werkt: de sleutel, je posities in demo en echt (met het aantal), en of handelen mag. Werkt de sleutel nergens, dan zie je per omgeving waarom en wat je kunt doen',
      'Wijzig je een sleutel na een geslaagde test, dan moet je opnieuw testen voor je kunt opslaan',
      'Koppelen via de vraag bij het opstarten ververst nu meteen of je mag handelen; eerder gebeurde dat pas na een herstart',
      'Kopen, verkopen, stop en doel en een trade vastleggen hebben een nieuw venster. Het bedrag staat groot in beeld met snelknoppen ($50, $100, $250). 25% en Max staan er alleen als eToro je vrije saldo doorgeeft; zonder saldo verzint Kader geen maximum',
      'Het plan van Kader staat nu in dollars: wat je verliest als de stop geraakt wordt en wat je wint bij het doel, voor het bedrag dat je intikt. Zet eToro de stop zelf, dan staat er geen bedrag bij stop',
      'Stop en doel verzet je met grepen op een baan, met - en + of door een bedrag te typen. De grepen gaan nooit voorbij de grens die eToro voor die coin hanteert, en het venster zegt het als je daar tegenaan zit. Weghalen is een tekstknop. Heeft Kader een voorstel om winst te beschermen, dan zet één tik het in het veld; doorgeven doe je nog steeds zelf',
      'Bij verkopen staat het geschatte resultaat groot, met wat je ongeveer terugkrijgt. Er staat eerlijk bij dat het een schatting is: eToro sluit op zijn eigen koers en rekent kosten',
      'De knop voor echt geld is nu donker in plaats van rood, want rood betekent in Kader verlies. Echt geld herken je aan het ECHT-merkje, de rode regel erboven en het vasthouden, dat nog steeds 800 ms duurt. In demo blijft het een blauwe knop die je tikt',
      'Wisselt je omgeving tussen demo en echt terwijl een ordervenster openstaat, dan gaat er geen order meer de deur uit. Je krijgt de vraag het venster opnieuw te openen',
      'Nieuwe kaarten op Markt, Kansen en Portfolio: compacter, zodat er meer op het scherm past. Tik op een kaart om hem uit te klappen; het detailscherm open je met de knop Details',
      'Op Markt en Kansen staat de score nu rond het coinlogo, met een koersgrafiek van 30 dagen en de verandering erbij. In het uitgeklapte deel vind je de knoppen Getrade en Koop',
      'Stop en doel staan nu samen op één baan, met een stip voor de huidige koers',
      'Portfolio: je resultaat staat in procenten groot bovenaan de kaart, het bedrag eronder. Bij een nieuwe koers licht het getal kort op. De wissel tussen compact en uitgebreid is weg, want elke kaart klapt nu zelf uit',
      'Portfolio-overzicht: je kiest de periode met een schuifknop en de laatste sync staat rechtsboven',
      'Coins hebben nu hun eigen logo: in het detailscherm, in je historie en in de lijst met relatieve sterkte op Markt. Heeft Kader van een coin geen logo, dan zie je de afkorting in een gekleurd rondje',
      'HIGH CONVICTION heet nu STERK KOOP met het keurmerk BEVESTIGD. Het verschil met gewoon STERK KOOP zat nooit in drie scorepunten maar in de bevestigingen: trend, MACD, volume en R/R. Klap een kaart op Markt uit en je ziet welke er meestaan en welke ontbreekt. De drempels zijn niet veranderd',
      'De kaarten op Markt hebben geen gekleurde rand of gloed meer, en AFWACHTEN ligt niet meer plat als een uitgeschakelde kaart. Het oordeel staat in de badge',
      'Kader spreekt nu op een paar vaste plekken van je kader: "In het kader" boven de top 3 op Kansen, "Binnen je kader" in plaats van "Op koers" bij een positie die volgens plan loopt, en de melding als een positie de rand van je kader nadert. De ochtendmelding heet "Het kader van vandaag staat klaar"',
      'Coins die eToro vanwege wettelijke beperkingen op alleen bekijken zet (zoals FLOW) konden in Kader nog gekocht worden, waarna eToro de order na een tijdje annuleerde. Kader heeft alle 57 coins gecontroleerd tegen eToro. Drie daarvan zijn bij eToro alleen te bekijken en niet te kopen: FLOW, ENJ en THETA. Ze hebben in Kader geen koopknop en geen eToro-label meer, ze staan niet meer in "Wat moet ik nu kopen?" en de koopsheet legt uit waarom. Ze blijven wel in de analyse staan. De andere 54 coins zijn te koop. Kader herkent FLOW ook zelf aan de gegevens van eToro, zodat een order niet meer uitgaat die later geannuleerd wordt',
      'Het percentage achter je resultaat over een periode (Portfolio) had geen uitleg en las als rendement op je hele vermogen. Het is je resultaat gedeeld door het geld dat in die periode in posities zat; je vrije saldo telt niet mee. Dat staat er nu onder',
      'De disclaimer zegt nu waarom je moet kijken: "Geen financieel advies. De koers op eToro kan afwijken." Kader rekent met openbare marktdata, eToro met een eigen koers plus spread',
      'Je krijgt nu een melding als eToro een positie voor je sluit omdat je stop-loss of doel geraakt is, met de verkoopkoers en je resultaat erbij. Dat werkt ook als de app dicht is: Kader kijkt dan hooguit eens per kwartier bij eToro, en Android bepaalt zelf het precieze moment. Verkopen die je zelf via Kader doet, of die je op eToro met de hand sluit, geven geen melding (tenzij je vlak bij je stop of doel sluit). Met de app dicht kijkt Kader alleen naar de omgeving, demo of echt, die aan staat',
      'Voor handmatige trades (niet via eToro) meldt Kader wanneer de koers je stop-loss of doel raakt, zodat je hem zelf kunt sluiten. Kader verkoopt die trades niet voor je. Omdat Kader niet continu meekijkt, kan een korte piek door je stop tussen twee controles in gemist worden',
    ],
  },
  {
    versie: '0.1.25',
    datum: '2026-09-28',
    punten: [
      'Grote Kansen is vernieuwd tot Momentum-radar. Het scherm scant dezelfde coins als Markt, maar zoekt coins die dicht bij hun hoogste koers van de afgelopen 90 dagen staan. Dat was in de backtest het enige momentum-kenmerk dat echt betere coins koos; de oude kansscore (kleine marktcap, ver onder de all-time high) was nooit getest en is weg',
      'Elke kaart op de radar heeft een uitbraak-plan: stop op de EMA20 en doel 2x ATR boven de 90-dagen-top. Dat wijkt bewust af van de niveaus op Markt. KOOP verschijnt alleen als de verhouding tussen risico en opbrengst minstens 1:2 is, anders staat er WATCH. Coins zonder genoeg koersdata krijgen geen verzonnen stop en doel meer',
      'De radar scant vanzelf als je de tab opent (hooguit eens per half uur) en onthoudt het laatste resultaat, dus je hoeft niet meer op Start scan te drukken. Bovenaan staan de drie sterkste coins in een carrousel, en elke kaart laat zien of een coin sinds de vorige scan gestegen, gezakt of nieuw is',
      'Nieuwe kaarten op de radar: een koerslijntje van 30 dagen dat zichzelf tekent, balkjes die vollopen voor de afstand tot de top en het rendement over 7 en 30 dagen, plus een favoriet-ster zoals op Markt. Staat er niets dicht bij zijn top, dan zegt het scherm dat eerlijk',
      'SHIB, PEPE, MATIC, FTM, MKR en RNDR zijn nu ook via de app te kopen. eToro voert ze onder een andere naam (POL, S, SKY, RENDER, en SHIB en PEPE per miljoen coins), en Kader kon ze daardoor niet vinden. Posities in deze coins komen nu ook met de juiste naam en koers uit eToro binnen',
    ],
  },
  {
    versie: '0.1.24',
    datum: '2026-09-28',
    punten: [
      'Portfolio heeft een nieuwe kaart "Wachtende orders": orders die eToro nog niet heeft uitgevoerd, met coin, koop of short, bedrag, markt- of limietorder, stop-loss en doel, wanneer je hem plaatste en wat eToro ermee doet. Wil je er vanaf, tik dan op Annuleren; Kader vraagt altijd eerst om bevestiging',
      'Kader onthoudt elke order die het voor je plaatst en vraagt eToro daarna wat ermee gebeurd is. Wordt een order geweigerd, geannuleerd of verloopt hij, dan zie je dat in Portfolio, met eToro\'s eigen reden erbij. Aanleiding: een kooporder bleef bij eToro wachten en werd later geannuleerd, zonder dat Kader dat liet zien',
      'Geld dat vaststaat in een wachtende marktorder telde niet mee, waardoor je beschikbare saldo te hoog kon lijken. Kader keek alleen naar limietorders. Dat is opgelost',
      'Na een koop, verkoop of wijziging van je stop-loss en doel via eToro synchroniseert Kader nu meteen, in Demo en in Echt. Eerder kwam de eerste sync pas na vijf seconden en gaf Kader het na drie pogingen binnen een minuut op, terwijl eToro een order niet altijd direct in je portfolio zet. Nu kijkt Kader direct, en daarna nog een paar keer tot anderhalve minuut na de order',
      'Het percentage achter je resultaat op de portfoliokaart stond sinds 0.1.23 uit elkaar getrokken, met cijfers die half wegvielen. De ruimte die tussen het bedrag en het percentage hoort, kwam op elk los cijfer terecht in plaats van op het getal als geheel. Dat staat weer goed',
      'De cijfers van je totale vermogen stonden sinds de rollende cijfers verder uit elkaar dan voorheen, omdat elk cijfer een vaste, even brede kolom kreeg. Elk cijfer houdt nu zijn eigen breedte, dus in rust ziet het bedrag er weer uit als gewone tekst. Tijdens het rollen schuift de breedte vloeiend mee',
    ],
  },
  {
    versie: '0.1.23',
    datum: '2026-09-26',
    punten: [
      'De hele app beweegt nu vloeiender, in lijn met hoe een moderne Apple-app aanvoelt. Een kaart tikken op Markt of Portfolio laat het detailscherm uit die kaart groeien in plaats van omhoog schuiven, en je veegt het weer dicht vanaf de linkerrand. Tussen de tabs onderin wissel je ook met een veeg, niet meer alleen met een tik, en de blauwe indicator in de tabbalk glijdt mee',
      'Vellen (sheets) zoals de instellingen of een koopformulier sleep je nu dicht aan de bovenrand, en ze schuiven ook zachter open',
      'De koersgrafiek tekent zichzelf in bij het openen, morpht vloeiend naar de nieuwe lijn als je van periode wisselt (1M, 3M, ...), en je kunt er met je vinger overheen scrubben: een korte trilling voelt langs het hoogste en laagste punt',
      'Cijfers op de portfoliokaart rollen nu per cijfer omhoog of omlaag in plaats van in één keer te wisselen. De orderknop bij een eToro-trade voelt steviger aan: vasthouden vult de knop met oplopende trillingen, en loslaten voor hij vol is veert de vulling terug. Pas als eToro de order heeft aangenomen, tekent er een groen vinkje in de knop',
      'De marktscan toont kaarten zodra hun blokje binnen is in plaats van te wachten tot de hele scan klaar is, en lege schermen en laadschermen bewegen nu rustig mee in plaats van stil te staan',
      'Heb je in Android "Verwijder animaties" of "Minder beweging" aanstaan, dan respecteert Kader dat: geen glijdende of verende overgangen meer, alleen korte, snelle wissels',
      'Het instellingenscherm scrollt nu. Op kleinere telefoons of met grotere systeemletters liep het vel eerder boven het scherm uit, waardoor je de sluitknop niet meer zag en niet meer bij de onderste opties kon. Het vel blijft nu binnen het scherm en de rest schuift eronder',
    ],
  },
  {
    versie: '0.1.22',
    datum: '2026-09-11',
    punten: [
      'Het balkje op de portfoliokaart laat nu echt zien hoe je geld verdeeld is over posities en cash. Het tekende al wel, maar zodra er weinig cash op je rekening stond was het grijze stukje een paar pixels breed, en onder een procent zag je alleen nog een effen blauwe lijn. Dat is precies de situatie waar de meeste mensen in zitten, dus in de praktijk liet de balk geen verdeling zien. Een klein aandeel krijgt nu een minimumbreedte zodat het altijd zichtbaar blijft, en het echte percentage staat ernaast in de legenda: IN POSITIES 99,7% tegenover BESCHIKBAAR 0,3%. Dat getal is altijd de waarheid, ook als het stukje op de balk iets breder getekend is dan het in werkelijkheid is. De balk zelf is ook iets dikker geworden',
      'Nieuw op de portfoliokaart: je resultaat over een periode, met knoppen voor Dag, 1M, 3M, 6M, 1J en Alles. De vijf tijdvakken zijn even grote rondjes, Alles is als enige een breder blokje omdat het geen tijdvak is maar de uitzondering erop. Dat cijfer telt twee dingen bij elkaar op, wat je in die periode hebt afgesloten en wat je nog open posities in diezelfde periode aan koers wonnen of verloren. Voor dat tweede deel haalt Kader de koers van toen op bij Binance, een keer per coin per dag, dus na het eerste ophalen is wisselen tussen de knoppen meteen klaar. Kan Kader de koers van toen voor een positie niet vinden, dan telt die positie niet mee en staat dat eronder. Lukt het voor geen enkele positie, dan verandert de kop in "Gerealiseerd resultaat", zodat je nooit denkt dat je een compleet cijfer ziet terwijl het de helft is. Dit is iets anders dan de groene of rode regel bovenaan de kaart: die gaat over je open posities sinds je ze kocht en heeft geen tijdvak',
      'Kader bewaart vanaf nu het exacte tijdstip waarop een positie geopend is. Dat is nodig voor het resultaat over een periode, want zonder dat tijdstip is niet te zeggen of een positie er aan het begin van die periode al was en of de koersbeweging van daarvoor wel van jou is geweest. Posities die uit eToro komen krijgen het bij de eerstvolgende synchronisatie vanzelf. Bij handmatige trades van voor deze versie ontbreekt het, en die tellen dan alleen mee bij Alles',
    ],
  },
  {
    versie: '0.1.21',
    datum: '2026-09-08',
    punten: [
      'In het rondje rechtsboven op een kaart staat nu het echte logo van eToro in plaats van een letter E. Dat mocht eerder niet: hun logo zat niet in de app en een nagetekende versie is erger dan een eigen vorm. We hebben nu toestemming om het te gebruiken, dus het onbewerkte bestand zit er nu in. Een platform waar we geen logo van hebben of mogen gebruiken houdt gewoon zijn letter in een vaste kleur',
      'De regel onderaan het marktscherm noemde alleen Binance en CoinGecko als bron, terwijl de angst-en-hebzuchtmeter op datzelfde scherm van Alternative.me komt. Alle drie de bronnen staan er nu',
      'Wilde je een coin kopen die Kader nog niet eerder had opgezocht, dan stond er meteen in het rood dat Kader die coin niet aan een eToro-instrument kon koppelen. Dat was niet waar: hij was nog aan het zoeken. Voor BTC merkte je het niet, want die staat na een keer kopen in het geheugen. Nu staat er "Kader zoekt PEPE op bij eToro..." zolang dat loopt, en pas als het echt niets oplevert komt de rode melding, met wat het dan kan zijn. Daarnaast is het zoeken zelf minder streng geworden op één punt: voerde eToro hetzelfde symbool twee keer op, bijvoorbeeld een oude regel die niet meer verhandeld wordt naast de levende, dan gaf Kader het op terwijl er maar één echte kandidaat was. Die dubbele regels vallen nu eerst af. Blijven er daarna twee bruikbare over, dan blijft kopen geblokkeerd: een verkeerd instrument opent een positie in een andere coin',
      'In het gat van de ring op het verdelingsscherm stond niets. Daar staat nu je ongerealiseerde resultaat over alles wat in die ring zit: het percentage over je inleg, met het bedrag eronder. Het rekent over precies dezelfde posities als de ring zelf, dus over open posities waarvan Kader het aantal munten en de live koers kent',
      'Het balkje op de portfoliokaart dat laat zien hoe je geld verdeeld is over posities en cash was helemaal leeg. Er waren twee dingen mis. De twee stukken kregen hun breedte uit een verhouding tussen de bedragen zelf, en daar kwam op Android geen breedte uit: er bleef alleen de lege baan over, ongeacht wat er in je portfolio stond. En het cash-stuk had exact dezelfde kleur als die baan, dus zelfs met breedte was het onzichtbaar geweest. De breedte wordt nu als percentage uitgerekend en beide stukken hebben een eigen kleur, met het bolletje in de legenda erbij',
    ],
  },
  {
    versie: '0.1.20',
    datum: '2026-09-07',
    punten: [
      'De melding "nieuw in deze versie" is eindelijk te scrollen, en met hem elke andere sheet met een lijst erin, zoals het formulier om een trade bij te houden. Daar viel de knop onderaan buiten beeld. Er waren twee dingen aan de hand. De lijst had geen eigen hoogte, en in React Native krimpt een lijst niet vanzelf binnen een venster: hij groeide door tot zijn volle inhoud en liep er onderaan uit, waar hij werd afgekapt. En het vel van een sheet zat zelf in een aantikbaar vlak, dat op Android de veeg opving voordat de lijst hem kon zien. Dat vlak ligt nu naast het vel in plaats van eromheen, en de lijst heeft een uitgerekende hoogte met een scrollbalk ernaast',
      'De verdelingskaart in Portfolio zet de percentages in een rechte kolom aan de rechterkant, in plaats van achter de naam van de coin. Ze stonden daardoor per rij op een andere plek, en juist dat getal is waar de kaart om draait: nu kun je met je oog van boven naar beneden lopen',
      'Tik op de verdelingskaart en je krijgt het volledige overzicht op een eigen scherm. Alle coins zonder samenvouwing tot Overig, met een staafje per coin. Daaronder je verdeling per platform, dus hoeveel er bij eToro staat en hoeveel je zelf hebt ingevoerd, en welke coin op meer dan één plek staat. Onderaan een blok "Wat opvalt" met feitelijke observaties over je concentratie, en een blok met de posities die Kader niet kon wegen, met de reden erbij. Nu zijn dat twee bronnen; het scherm is gebouwd om er platforms bij te krijgen',
      'Na een geplaatste order staat er naast Oké een tweede knop, "Naar portfolio", die je meteen naar je posities brengt. De tekst van die melding verwees al naar je portfolio, dus er hoorde ook een knop naartoe te gaan',
      'Bij een coin die de risico-opbrengstverhouding niet haalt stond onder "1 : 1.3" de melding "onder 1:2". Dat las als "onder 1,2", een grens die het getal erboven ruim haalt. Er staat nu "onder 1 : 2.0", in dezelfde schaal als de waarde zelf',
      'De kaarten op Markt laten hun niveau weer zien zonder dat je de badge hoeft te lezen. Sinds de gekleurde streep weg is verschilden ze alleen nog in een randje en een schaduw, en dat was in een lijst van twintig kaarten te weinig. Het verschil loopt nu over vier dingen tegelijk: high conviction krijgt een volle rand en als enige een gevulde badge, sterk koop een groene haarlijn, koopzone is de gewone kaart, en afwachten krijgt de achtergrond van het scherm zelf en geen schaduw, en ligt daarmee plat op de pagina. Bij de bovenste twee staat het symbool ook groter',
      'Het scorecijfer staat nu in de adviesbadge zelf, als "STERK KOOP · 74". Het stond onderaan in de rij naast R/R en RSI, in dezelfde grootte en kleur, terwijl het het cijfer is dat het meest zegt. Zo draagt een element zowel het oordeel als de maat ervan, en staat het nog steeds maar een keer op de kaart',
      'Rechtsboven op elke kaart staat nu op welke platforms die coin te koop is, als klein merkje. Er kunnen er meerdere naast elkaar staan zodra er een tweede platform bij komt',
      'Het woord ETORO naast STOP is vervangen door een pil AANGEPAST. Dat woord betekende namelijk niet "verhandelbaar op eToro" maar "deze stop is opgeschoven naar het niveau dat eToro nog accepteert", en als merknaam naast een prijs las het als een logo op een rare plek. Waarom hij is opgeschoven staat nog steeds voluit in de uitklap van de kaart',
      'De aanwijzer op de koersgrafiek volgt je vinger nu op elke periode. Hij liep alleen goed op 3M: op 1M schoot de lijn bijna drie keer zo hard als je vinger en viel hij na een derde van de breedte weg, op 6M en Alles kroop hij er juist achteraan. De grafiek bleef namelijk rekenen met het aantal punten van de periode waarin het scherm was geopend',
      'Geld dat vastzit in een order die eToro nog niet heeft gevuld telt niet meer mee als beschikbaar. Staat er bijvoorbeeld een kooporder op een aandeel terwijl de beurs dicht is, dan houdt eToro dat bedrag vast maar toont het nog gewoon als cash. Kader liet je daardoor kopen met geld dat er niet was, en eToro weigerde die order. Zowel de kooporder als de portfoliokaart trekken dat bedrag er nu af, met een regel erbij waarom je beschikbare bedrag lager is dan de cash die eToro toont. Kan Kader het bedrag van zo\'n order niet lezen, dan trekt hij niets af en meldt hij alleen dat er iets in de wacht staat',
      'Tik op het merkje rechtsboven op een kaart en je ziet bij welke providers je die coin kunt kopen. Het merkje staat er vanaf nu alleen als Kader de order zélf kan plaatsen. Moet je het bij de provider zelf doen, dan staat er niets, en dan is er ook geen koopknop. Dat betekent niet dat de coin nergens te koop is, alleen dat Kader het niet voor je doet. Zonder die regel zou een merkje "hier kun je terecht" beloven terwijl de knop niets doet',
      'Nieuw hoofdstuk onder Informatie: "Waar je kunt kopen". Daar staat diezelfde regel, plus waarom het merkje een letter in een rondje is en niet het logo van de provider. Die logo\'s zijn niet van Kader en zitten niet in de app, en een zelfgetekende benadering van andermans merk is erger dan een eigen vorm. Elke provider krijgt een vaste letter en een vaste kleur',
      'VS BTC staat alleen nog op de kaart als het cijfer iets zegt. Tussen 10 procent achter en 25 procent voor op bitcoin is het gemeten verschil verwaarloosbaar, en dan stond er een kaal getal zonder betekenis naast R/R en RSI, die wél altijd iets zeggen. Daarbuiten is het een gemeten voordeel of nadeel en staat het woord achterblijver of voorloper er meteen bij. Op het coinscherm blijft het cijfer altijd staan, met de uitleg erbij',
      'De sterkste kaarten vallen beter op. Sterk koop had een groene haarlijn van 1 punt op 20 procent dekking, en die was in een scrollende lijst simpelweg niet te zien. Hij heeft nu een rand van 2 punten op 60 procent plus een zachte groene gloed eromheen. High conviction wordt in verhouding mee opgetrokken: een volle rand van 2 punten in het donkerblauw en een sterkere gloed, zodat die het hoogste niveau blijft',
    ],
  },
  {
    versie: '0.1.19',
    datum: '2026-09-06',
    punten: [
      'Portfolio heeft een dashboard gekregen. Bovenaan staat je totale vermogen: de waarde van je open posities plus het geld dat nog vrij op je eToro-account staat, met een balkje dat laat zien hoe dat verdeeld is. Kent Kader je vrije saldo niet, omdat je niet gekoppeld bent of omdat eToro het veld niet meestuurt, dan staat er geen totaal maar alleen de waarde van je open posities, met de reden erbij. Een verzonnen bedrag is erger dan geen bedrag',
      'Nieuwe kaart eronder met een ring die laat zien hoe je posities verdeeld zijn, per coin het percentage en het bedrag. Heb je meer dan zeven posities, dan staan de zes grootste apart en vat Kader de rest samen als Overig, uitklapbaar. Posities waarvan Kader het aantal of de live koers niet kent tellen niet mee, en dat staat eronder',
      'De vierkante systeemvensters zijn vervangen door dialogen in de stijl van de app. Dat waren de meldingen van Android zelf, met een eigen lettertype en eigen knoppen die niets met Kader te maken hadden. Ze gaan nu over dezelfde vier soorten: informatie, gelukt, let op en fout',
      'Na een order krijg je nu een bevestiging. Die was er niet: de app had er wel code voor, maar geen enkel scherm gebruikte hem, dus je zag na het bevestigen alleen de sheet dichtgaan. Bij een verkoop staat het geschatte resultaat erbij, in procenten en in geld, met het aantal coins, je aankoopkoers en de koers van dat moment. Het is een schatting: eToro sluit op zijn eigen koers en rekent kosten, dus het echte bedrag komt binnen bij de volgende sync',
      'Weet Kader niet of je order is doorgegaan, dan zegt hij dat nu meteen, met de waarschuwing om niet opnieuw te versturen voordat je bij eToro hebt gekeken. Er staat bewust geen bedrag bij, ook al valt het uit te rekenen: een resultaat tonen bij een order waarvan we niet weten of hij is uitgevoerd, doet alsof we weten wat er gebeurd is',
      'Het scherm voor stop-loss en doel verspringt niet meer. Zette je een schakelaar om, dan verdween de regel eronder uit beeld en kromp het hele venster mee. De regel heeft nu een vaste plek die er ook is als hij leeg is, en er zit eindelijk ruimte onder. De schakelaar zelf is grijs geworden in plaats van groen: hij haalt je stop-loss wég, en dat is geen goedkeuring. Staat hij aan, dan kleurt die regel oranje met een waarschuwingsdriehoekje',
      'De gekleurde streep links op de trade-kaarten is weg. Die zei hetzelfde als de badge eronder en het scorecijfer ernaast, en stond ook op kaarten waar je juist niets hoefde te doen, waardoor alles even hard riep. Het oordeel staat nu bovenaan de kaart en het verschil zit in de kaart zelf: een high conviction-kans krijgt een rand en springt eruit, een afwachten-kaart verliest zijn schaduw en ligt plat op de achtergrond. In je portfolio zakt een afgesloten positie op dezelfde manier weg achter wat nog loopt',
      'Het scorecijfer stond twee keer op dezelfde kaart: als gekleurde badge naast de koers en nog eens als SCORE in de rij eronder. De badge is weg, het cijfer in de rij blijft. Samen met de adviesbadge waren dat drie kleuroordelen naast elkaar over hetzelfde signaal',
      'Skeleton-laadschermen pulseren nu zachtjes in plaats van een statisch grijs blok te tonen, zodat duidelijker is dat de app nog aan het laden is en niet is vastgelopen. Het coin-detailscherm toont tijdens het laden nu een skeleton in de vorm van de grafiek en de niveaus in plaats van alleen een spinner, en Portfolio en eToro-traders tonen bij de allereerste keer laden na het openen van de app skeleton-kaarten in plaats van eventjes de lege staat te tonen voordat de echte data verschijnt. Ververs je daarna (swipe of de eToro-knop), dan blijft de bestaande data gewoon staan; dat gedrag verandert niet. Staat verminderde beweging aan op je toestel, dan blijft het statische blok van vroeger staan',
      '"Mijn trades" heet vanaf nu Portfolio, en de kop boven je open posities heet "Open posities" in plaats van "Open trades". Dat geldt overal: de schermtitel, de meldingen die naar je trades verwijzen, en de uitleg onder het boek-icoon',
      'Stond er precies één sterk koopadvies in het vak "Wat moet ik nu kopen?", dan plakte die kaart tegen de linkerrand terwijl er rechts 32 punten ruimte wegviel. Bij twee of meer kandidaten, de swipe-carrousel, stonden de marges wel goed. Een enkele kaart krijgt nu dezelfde marges als een kaart in de carrousel',
    ],
  },
  {
    versie: '0.1.18',
    datum: '2026-09-03',
    punten: [
      'De koersgrafiek op een coinscherm heeft nu knoppen voor de periode: 1M, 3M, 6M en Alles. De grafiek stond altijd vast op ongeveer drie maanden, dus een langere trend was er niet uit te lezen en een recente beweging verdronk in de rest. Drie maanden blijft de stand waarin het scherm opent. Er staan alleen knoppen die echt iets veranderen: geeft de bron voor die coin maar een maand geschiedenis terug, dan zou elke knop dezelfde lijn tonen en verdwijnt de rij helemaal. Kies je een periode die langer is dan wat er beschikbaar is, dan valt de grafiek terug op Alles in plaats van leeg te blijven',
      'De melding "nieuw in deze versie" en het scherm Wijzigingen onder Instellingen waren niet te scrollen: alles onder de eerste paar punten was simpelweg niet te bereiken. De lijst kon niet krimpen binnen het venster en liep er dus onderuit voorbij, waar hij werd afgekapt. Dat gold ook voor het meldingenoverzicht, dat sinds de prijsalerts lang genoeg kan worden om hetzelfde te raken',
      'Het menu rechtsboven noemt de uitleg nu "Informatie" in plaats van "Achtergrond", en het scherm zelf heet ook zo. "Achtergrond" leest als iets dat op de achtergrond draait, terwijl het gewoon de uitleg bij de app is',
    ],
  },
  {
    versie: '0.1.17',
    datum: '2026-09-03',
    punten: [
      'Maakte je bij eToro een nieuwe API-sleutel aan, dan bleef Kader je oude User Key voorgevuld tonen. Gemaskeerd als bolletjes, dus stap 2 van de koppelwizard zag er ingevuld uit en je klikte eroverheen. Je koppelde daarmee een nieuwe publieke sleutel aan een oude User Key, en dat is precies de combinatie die eToro weigert. De verbindingstest zei dan dat je je sleutel opnieuw moest invullen, wat je net gedaan dacht te hebben. Vul je nu een andere publieke sleutel in, dan maakt Kader het User Key-veld leeg en legt uit waarom: eToro geeft bij een nieuwe sleutel ook een nieuwe User Key, en toont die maar een keer. Zet je de oude sleutel terug, dan komt de oude User Key ook weer terug',
      'Zegt eToro bij een geweigerde sleutel iets specifieks, dan staat dat er nu bij. Die uitleg werd weggegooid terwijl de app hem bij elke andere fout wel doorgaf. Gemeten antwoordt eToro op een geweigerde sleutel overigens alleen met "Unauthorized", ongeacht of je publieke sleutel fout is of je User Key; dat voegt niets toe aan de melding eromheen, dus in dat geval blijft het er bewust af. Gaat het om ontbrekende rechten, of zegt eToro ooit wel welk veld fout is, dan lees je het',
      '"Sleutel klopt niet" en "sleutel mag dit niet" zijn nu twee verschillende meldingen. Bij een geweigerde sleutel helpt opnieuw invullen; ontbreken alleen de rechten, dan is overtikken zinloos en moet je bij eToro een sleutel met leesrecht voor die omgeving maken. Tot nu toe kreeg je in beide gevallen het advies om over te tikken',
      'Werkte je sleutel in geen van beide omgevingen, dan toonde de test alleen de fout van je echte account, met de mededeling dat het niet aan de schakelaar lag. Dat las als een probleem met een omgeving terwijl er twee weigerden. Nu staat erbij dat het er twee waren, en als demo iets anders meldt dan echt staan ze allebei',
    ],
  },
  {
    versie: '0.1.16',
    datum: '2026-09-03',
    punten: [
      'De schermen die over het hele beeld openen (coin-detail, achtergrond, historie en de eToro-wizard) hadden bovenin een lege band van ruim honderd punten. De statusbalk werd twee keer gecompenseerd: de app telde de hoogte ervan er handmatig bij op terwijl de veilige-zone er al rekening mee hield. Dat kostte op elk van die schermen ongeveer een hele sectie aan zichtbare inhoud. De band is weg, en op toestellen waar die veilige zone er niet is vult Kader hem nog steeds zelf aan, zodat de titel daar niet alsnog onder de klok verdwijnt',
      'Nieuw filter op het marktscherm: VS BTC. Kies "Geen voorlopers" om coins weg te laten die meer dan 25 procent voorliggen op bitcoin, of "Alleen achterblijvers" voor coins die 10 procent of meer achterlopen. Dat zijn precies de grenzen uit de meting: koopsignalen op achterblijvers deden het over negen jaar beter dan dezelfde signalen op coins die al ver voorliepen. Onder het filter staat wat je ermee wegfiltert. Standaard staat het uit en verandert er niets aan de lijst, en een coin waarvan Kader het cijfer niet kent valt nooit weg',
      'Het boek-icoon heeft er twee hoofdstukken bij en een uitgebreid hoofdstuk. "Waarom de stop soms opschuift" legt uit waarom Kaders eigen stop-loss en die van eToro botsen en wat dat met de verhouding tussen risico en opbrengst doet. "Prijsalerts" legt uit hoe de richting van een alert wordt bepaald, waarom hij maar een keer afgaat en waarom een melding via de achtergrondtaak wat later kan komen. En "Wie houdt stand?" heet nu "Wie houdt stand? en VS BTC", want datzelfde cijfer betekent bij een koopsignaal iets anders dan in die lijst; de meting erachter staat erbij',
      'Je wachtende prijsalerts staan nu bij elkaar onder Meldingen, met bovenaan hoeveel het er zijn. Tot nu toe waren ze alleen per coin te vinden: zette je er een op ICP en keek je drie weken later, dan was elke coin apart openen de enige manier om erachter te komen welke er nog stonden. Tik op een alert om naar die coin te gaan, of gooi hem daar meteen weg. Alerts die al zijn afgegaan staan er niet bij, die zijn als melding langsgekomen en staan in de lijst eronder',
      'Elke coin toont nu hoeveel hij de afgelopen 30 dagen achterbleef of voorliep op bitcoin, op de kaart als "VS BTC" en op het coin-detailscherm met uitleg erbij. Dat cijfer is niet zomaar informatie: uit een meting over negen jaar en 3251 trades blijkt dat koopsignalen op coins die zijn ACHTERGEBLEVEN het duidelijk beter doen dan dezelfde signalen op coins die bitcoin al ver voorbij zijn gelopen. Achterblijvers leverden gemiddeld +0,17 op waar voorlopers -0,03 opleverden, en dat patroon loopt netjes op: hoe verder achter, hoe beter. De reden erachter is dat een koopsignaal al een stijgende trend eist, dus een coin die daarbovenop 25 procent harder steeg dan bitcoin heeft het makkelijke deel gehad, terwijl dezelfde coin die achterbleef juist een terugval binnen een opgaande trend is. Het cijfer telt bewust niet mee in de score en filtert niets weg, want dat zou elk signaal in de app veranderen',
      'Een short-signaal is nu aan te tikken. Tot nu toe kon dat niet, want het coin-detailscherm bouwde zijn "Waarom" alleen op met koop-argumenten en dan stond er onder een short letterlijk het tegenovergestelde: "geen opwaartse trend, let op" onder een signaal dat juist op die dalende trend instapt, met een rood "nu niet kopen" erboven. Er staat nu short-onderbouwing: een dalende trend en negatief momentum tellen als plus, een RSI die al diep oversold staat als waarschuwing omdat de val dan grotendeels geweest is, en een hoge score als reden om het juist niet te doen. Het scherm draagt een SHORT-label in de kop, de kop heet "Waarom short" en de knop onderin zegt "Short via eToro"',
      'Prijsalerts. Tik op het belletje rechtsboven in een coinscherm en stel zelf een prijs in; Kader stuurt een melding zodra de koers daar is. Onder het veld staat in gewone taal wat er straks gebeurt, en er zijn knoppen voor 5 en 10 procent boven of onder de huidige koers zodat je geen cryptokoers hoeft over te tikken. Een alert gaat precies een keer af en blijft daarna in de lijst staan met de koers waarop hij afging, zodat je hem kunt wissen of opnieuw kunt zetten. Maximaal twintig tegelijk',
      'Meldingen zijn nu uit te zetten onder Instellingen. Tot nu toe stonden de dagelijkse herinnering en de trade-meldingen altijd aan zodra je meldingen toestond op je toestel. Uit betekent echt uit: de geplande herinnering wordt gewist en de achtergrondcontrole stopt, dus er komt ook geen prijsalert meer doorheen. Je alerts en trades blijven gewoon staan en gaan weer werken zodra je het aanzet',
      'Zijn er meer coins tegelijk met een sterk koopsignaal, dan zie je ze nu allemaal. Het blauwe vak "Wat moet ik nu kopen?" toonde er altijd maar een, de hoogst scorende, en de rest verdween zonder dat je wist dat hij er was. Je veegt er nu horizontaal doorheen; de puntjes eronder laten zien hoeveel er zijn en waar je bent. Is er maar een kans, dan blijft het vak precies zoals het was',
      'De stop-loss die Kader toont is nu de stop die je bij eToro werkelijk kunt zetten. eToro eist per coin een minimale afstand tussen je aankoopprijs en je stop (bij bitcoin 10%), en Kaders eigen stop ligt daar meestal ruim binnen. Tot nu toe corrigeerde alleen de kooporder-sheet dat, dus op het marktscherm, bij Grote Kansen en op het coin-detailscherm stond een niveau dat je nergens kon invoeren. Die schermen tonen nu de bijgestelde stop met een klein ETORO-merkje erbij, plus de verhouding tussen risico en opbrengst die daar echt bij hoort. Dat cijfer valt vaak lager uit dan voorheen, en dat is het punt: met een stop van 10% en een doel van 9% verdien je niets, hoe hoog de score ook is. Zonder eToro-koppeling verandert er niets, dan blijft het niveau van Kader staan',
      'Op het coin-detailscherm staat nu altijd een knop "Trade via eToro". Die stond er alleen als je sleutel handelsrechten had, en anders was er niets: geen knop, geen uitleg, en geen manier om te weten of Kader dit uberhaupt kon. Tik je hem zonder koppeling of zonder handelsrecht, dan staat er nu wat er ontbreekt en waar je het oplost',
      'In het orderscherm staat je te besteden saldo nu boven het bedragveld in plaats van als voetnoot eronder, dus je weet wat er in kan voor je begint te tikken. Lukt het ophalen bij eToro niet, dan zegt de app dat ook. Stop-loss en take-profit vult Kader zelf in en stuurt hij mee met de order; het bedrag is het enige dat je nog invult',
    ],
  },
  {
    versie: '0.1.15',
    datum: '2026-08-25',
    punten: [
      'Shortposities uit eToro komen nu gewoon in de app. Tot nu toe sloeg de import ze over met de melding "short, nog niet ondersteund", want Kader ging er overal van uit dat een trade een koop was: stop eronder, doel erboven. Een short staat nu met de juiste richting in Mijn trades, met een kloppende winst- en verliesberekening, een kloppende verhouding tussen risico en opbrengst en een balk die de goede kant op leest. Ook de meldingen en het afbouwadvies weten nu welke kant een positie op staat, dus een short die in de winst loopt krijgt het voorstel om zijn stop te verlagen in plaats van te verhogen. Een short zelf invoeren kan ook',
      'Meldingen zijn aantikbaar geworden. Tik in het meldingenoverzicht op een melding en je gaat naar waar hij over gaat: de trade in Mijn trades, of de coin op het marktscherm. Onder elke melding staat waar je uitkomt, zodat je het vóór het tikken weet. Meldingen van vóór deze versie hebben die verwijzing niet en blijven gewoon leesbaar. Is de trade inmiddels gesloten of verwijderd, dan zegt de app dat in plaats van niets te doen',
      'Kader schakelt in een dalende markt over op bear-modus. Zodra het marktklimaat ongunstig is, maakt het vak "Wat moet ik nu kopen?" plaats voor een vak dat vertelt wat er aan de hand is, hoe lang dat al zo is en wat bitcoin sindsdien gedaan heeft. Dat laatste staat er met opzet bij: niet kopen voelt als niets doen, maar in een markt die 18% daalt is niet kopen een resultaat. De drempels blijven ongewijzigd, want ze verlagen om toch iets te kunnen tonen is precies de fout die geld kost',
      'Kader toont nu concrete short-signalen op het marktscherm zodra het klimaat ongunstig is: coins die het zwakst scoren, met stop, doel en risico/beloning erbij, klaar om te traden. Kies je voor direct handelen via eToro, dan maakt de kooporder-sheet onmiskenbaar duidelijk dat je een short opent: je verkoopt om de positie te beginnen en verdient als de koers daalt, met stop en doel in de juiste, omgekeerde volgorde. Het boek-icoon heeft er een hoofdstuk bij dat uitlegt wat een short is, wanneer Kader er een toont en waarom, en hoe dat bij eToro werkt',
      'Nieuw op het marktscherm zodra het klimaat niet gunstig is: "Wie houdt stand?". Die lijst toont per coin het rendement over 30 dagen min dat van bitcoin over dezelfde periode. In een dalende markt daalt alles en scoort dus alles laag op de gewone Kader-score, waardoor die nauwelijks nog onderscheid maakt. Wie minder hard daalt heeft kopers die blijven zitten, en dat zijn doorgaans de coins die als eerste omhoog gaan als de markt draait. Het is nadrukkelijk geen koopsignaal en telt niet mee in de score',
      'Mijn trades toont nu hoeveel van je kapitaal er in de markt staat, afgezet tegen wat bij het huidige klimaat past: geen plafond bij gunstig, de helft bij gemengd, een vijfde bij ongunstig. Het percentage verschijnt alleen als je zelf je handelskapitaal invult, want zonder dat bedrag zou het verzonnen zijn. Dat bedrag blijft op je telefoon staan',
      'Per open positie kan er een advies onder de trade staan over wat de markt eromheen betekent. Staat een coin in winst maar zakt hij onder zijn 50-daags gemiddelde terwijl de markt daalt, dan stelt Kader voor om winst te nemen of de stop op te trekken, met het niveau erbij. Staat hij onder je entry en onder dat gemiddelde, dan is het advies juist om niets te doen: stop niet verlagen, niet bijkopen om je gemiddelde te drukken. Is er niets bijzonders, dan staat er ook niets',
      'Je krijgt voortaan een pushmelding als het marktklimaat omslaat, in beide richtingen. De belangrijkste is die tweede: in een bearmarkt wacht je maandenlang op het moment dat de poort weer opengaat, en dat hoef je nu niet meer zelf in de gaten te houden. Daarnaast waarschuwt Kader als meer van je posities zwak komen te staan dan waarover hij al gewaarschuwd had, dus zonder elke zes uur hetzelfde te herhalen',
      'Het boek-icoon heeft er drie hoofdstukken bij: bear-modus, "Wie houdt stand?" en blootstelling en afbouwen. Daar staat per onderwerp wat er berekend wordt, waarom, en waar het cijfer vandaan komt',
      'De eToro-koppeling vroeg om twee sleutels terwijl eToro er maar een uitgeeft. Kader bewaarde een sleutel voor demo en een voor echt, en stond jouw sleutel in het andere vakje dan de omgeving waar de app op stond, dan gebeurde er domweg niets: Instellingen zei dat je gekoppeld was terwijl de importknop meldde dat er geen koppeling was. Er is nu nog een rij "eToro-sleutel", en die sleutel werkt in allebei de omgevingen. Wat naar je echte account gaat en wat naar je oefenaccount hangt alleen nog af van de schakelaar Demo/Echt',
      'Sleutels die al op je toestel staan blijven gewoon werken en je begint in dezelfde omgeving als voorheen. Stond je enige sleutel onder "demo", dan pakt Kader hem daar op en ben je meteen weer gekoppeld. Stonden er twee verschillende sleutels, dan houdt Kader de echte aan en laat hij de andere met rust: een User Key laat eToro maar een keer zien, dus die gooien we niet weg',
      'De melding "ongeldige API-sleutel" wees de verkeerde kant op. Die zei dat je waarschijnlijk op de verkeerde omgeving stond, maar dezelfde sleutel hoort in demo en in echt te werken, dus daar lag het nooit aan. De melding vertelt nu wat er wel aan de hand kan zijn: je sleutel is bij eToro ingetrokken of opnieuw aangemaakt, en dan moet je beide velden opnieuw invullen',
      'De verbindingstest in de koppelwizard toetst nu allebei de omgevingen en zet de uitslag er per omgeving bij. Weigert eToro je sleutel op een van de twee, dan zie je dat meteen in plaats van pas bij het omschakelen',
      'Kon Kader de beveiligde opslag van je toestel even niet bereiken, dan meldde de app opgewekt dat er geen koppeling was en bleef de statusindicator groen. Nu staat er wat er werkelijk aan de hand is',
    ],
  },
  {
    versie: '0.1.14',
    datum: '2026-08-25',
    punten: [
      'Het Markt-scherm kwam na een analyse leeg terug: er stond "0 coins geanalyseerd" terwijl alle 57 coins wel degelijk opgehaald waren. De oorzaak was de eis van minimaal 1:2 tussen risico en opbrengst. Ligt de steun ver onder de koers, zoals op dit moment bij vrijwel de hele markt, dan haalt geen enkele coin die verhouding en verdween dus de complete lijst, zonder enige uitleg. Coins die de drempel niet halen blijven nu staan met hun werkelijke verhouding er oranje bij, maar krijgen nooit een koopsignaal en tellen niet mee voor "Wat moet ik nu kopen?". Haalt geen enkele coin de drempel, dan legt een balk bovenaan uit waarom er die dag niets tussen staat',
      'Koersen onder een cent waren niet af te lezen. SHIB en PEPE stonden allebei op "$0.00001", en alles onder een half miljoenste dollar werd zelfs "$0.00000". Kleine koersen krijgen nu zoveel decimalen als ze nodig hebben, dus SHIB staat er nu als "$0.00000547"',
      'Nieuw onder Instellingen: kies of je bedragen in dollars of in euro\'s ziet. De keuze geldt voor koersen, je portfolio, winst en verlies, en de meldingen, en wordt onthouden. De wisselkoers komt van CoinGecko en wordt een halve dag bewaard, zodat de app ook zonder internet in euro\'s opent. Lukt het ophalen niet, dan blijft de app in dollars staan in plaats van met een verzonnen koers te rekenen. De orderschermen blijven altijd in dollars, want eToro rekent daarin af; tik je daar een bedrag in, dan staat de euro-tegenwaarde eronder',
      'De melding "ongeldige API-sleutel" bij het synchroniseren zei niet waar het misging. eToro geeft dezelfde weigering voor een sleutel die echt fout is en voor een goede sleutel die naar de verkeerde omgeving ging. De melding noemt nu de omgeving en vertelt wat je kunt doen: staat Kader op demo terwijl je alleen een sleutel voor je echte account hebt, dan zet je de schakelaar bij Instellingen op Echt',
      'De verbindingstest in de koppelwizard controleerde alleen je account, en dat adres is gelijk voor demo en echt. Een sleutel die in demo nergens werkt kreeg daardoor toch een groene "verbinding OK" en viel pas om bij de eerste synchronisatie. De test haalt nu ook je portfolio op en toetst zo echt de gekozen omgeving',
      'Bij het opstarten konden twee gelijktijdige lezingen van je opgeslagen eToro-sleutels elkaar in de weg zitten tijdens de verhuizing naar de beveiligde opslag. In het ongelukkigste geval las de app een lege sleutel en dacht hij de rest van de sessie dat je niet gekoppeld was. Die verhuizing gebeurt nu nog maar één keer tegelijk',
    ],
  },
  {
    versie: '0.1.13',
    datum: '2026-08-07',
    punten: [
      'Direct handelen via eToro. Vanaf het Markt-scherm, Grote Kansen en het coin-detailscherm kun je een coin nu meteen kopen: Kader vult het bedrag, de stop-loss en het doel voor je in en stuurt de order pas nadat je die in de sheet bevestigt',
      'Vanuit je portfolio kun je een eToro-positie verkopen en de stop-loss of het doel van een lopende positie aanpassen, zonder over te tikken in de eToro-app',
      'Een schakelaar tussen demo en echt onder Instellingen. Kader staat standaard op demo, zodat orders naar je oefenaccount bij eToro gaan; overschakelen naar echt vraagt eerst een bevestiging. Zolang demo actief is staat er een oranje DEMO-label bovenin het scherm',
      'eToro eist voor sommige coins een minimale afstand tussen je aankoopprijs en je stop-loss (bij bitcoin bijvoorbeeld 10%). Ligt de stop van Kader dichterbij, dan schuift Kader hem op naar de dichtstbijzijnde waarde die eToro accepteert en zie je dat in de sheet staan, inclusief wat dat met je risico doet',
      'Je eToro-sleutels staan nu in de beveiligde opslag van je toestel in plaats van in de gewone app-opslag. Bestaande sleutels verhuizen automatisch bij de eerste start',
      'De app doet niet meer mee aan Android\'s automatische back-up naar Google Drive. Dat hield een kopie van je sleutels buiten je toestel. Gevolg: stap je over naar een nieuw toestel, dan komt je lokale portfolio niet meer vanzelf mee. Je posities uit eToro haalt Kader daar gewoon opnieuw op',
    ],
  },
  {
    versie: '0.1.12',
    datum: '2026-07-29',
    punten: [
      'Je open trades staan nu gegroepeerd per bron: posities die uit eToro komen en posities die je zelf hebt ingevoerd staan onder een eigen balk, die je kunt in- en uitklappen. Die keuze onthoudt de app. Heb je maar één bron, dan blijft het overzicht ongewijzigd',
      'Op het trade-toevoegen-scherm stond een voorgestelde stop-loss met daaronder soms de melding dat eToro die waarde niet accepteert. Ligt de stop buiten eToro\'s grens, dan schuift Kader hem nu naar de dichtstbijzijnde waarde die eToro wel neemt, met de uitleg erbij. Laat eToro de stop voor die coin helemaal niet instellen, dan staat het niveau er als "STOP (KADER)": het niveau dat je terugziet bij je trade in het portfolio, niet iets om op eToro in te vullen',
      'De R/R op dat scherm rekent nu mee met de aankoopprijs die je zelf invult en met de eventueel bijgestelde stop. Wat je ziet is ook wat er opgeslagen wordt',
      'Tik je een aankoopprijs in die onder de voorgestelde stop-loss ligt, dan slaat Kader die trade niet meer op maar vraagt hij je de aankoopprijs na te kijken. Zo\'n trade stond anders meteen als "stop geraakt" in je portfolio',
      'Sheets en pop-ups openen nu met een fadende donkere achtergrond in plaats van een donker vlak dat van onderaf mee omhoog schoof. Het witte vel komt daar rustig overheen op. Geldt voor alle sheets in de app, en respecteert nu ook de systeeminstelling voor verminderde beweging',
    ],
  },
  {
    versie: '0.1.11',
    datum: '2026-07-22',
    punten: [
      'Belletje, boek en tandwiel in de header zijn samengevoegd tot één kebab-menu (drie puntjes) om de balk minder vol te maken. Een rood bolletje op het icoon geeft aan dat er ongelezen meldingen zijn; het aantal staat op de "Meldingen"-regel in het uitklapmenu zelf',
    ],
  },
  {
    versie: '0.1.10',
    datum: '2026-07-20',
    punten: [
      'Dagelijkse analyse-herinnering kwam elke ochtend twee keer binnen. Oorzaak: een dagelijkse melding die een oudere app-versie ooit onder een andere identifier insplande werd bij het opruimen nooit geraakt en bleef naast de nieuwe afgaan. Bij het opstarten worden nu alle ingeplande meldingen gewist voordat de herinnering opnieuw wordt ingepland',
      'De uurrem voor trade-meldingen wordt nu geclaimd vóórdat het werk begint in plaats van pas na het versturen, zodat een overlap tussen de voorgrondcheck en de achtergrondtaak dezelfde melding niet meer dubbel kan sturen',
      'Meldingen zijn nu terug te lezen in de app: het belletje in de header toont een teller en opent een overzicht met titel, uitleg en tijdstip, ook als de melding zelf al uit de notificatiebalk is verdwenen',
    ],
  },
  {
    versie: '0.1.9',
    datum: '2026-07-17',
    punten: [
      'Meldingenbom bij het openen van de app opgelost. Het plafond van drie meldingen per ronde uit 0.1.8 knipte de lijst wel af, maar gooide de rest niet weg: die kwam vijf minuten later alsnog binnen, met exact dezelfde titel. Zo kreeg je alsnog een stapel meldingen die op duplicaten leken. Alle signalen van een ronde gaan nu in één melding en Kader stuurt er hooguit één per uur',
      'Een nieuwe trade-melding vervangt de vorige in je meldingsbalk in plaats van erbovenop te stapelen. Draaide de achtergrondcheck \'s nachts een paar keer, dan stond er \'s ochtends een rij klaar; nu staat er altijd hooguit één',
      'Dezelfde melding komt weer echt hooguit eens per zes uur terug. De uitzondering "tenzij het voorgestelde niveau meer dan 2% verschuift" is vervallen: dat niveau volgt de live koers, en omdat crypto routineus 2% per uur beweegt herlaadde die uitzondering zichzelf op koersruis in plaats van op nieuws',
    ],
  },
  {
    versie: '0.1.8',
    datum: '2026-07-16',
    punten: [
      'Notificatiewaslijst bij het openen van de app opgelost: trade-meldingen hadden geen totaalplafond, dus als meerdere open trades tegelijk een trigger raakten (typisch na een tijdje afwezigheid) kwamen ze allemaal los binnen. Nu worden meerdere meldingen in één ronde gebundeld tot één melding, met een maximum van drie per ronde',
    ],
  },
  {
    versie: '0.1.7',
    datum: '2026-07-16',
    punten: [
      'Trade-bewuste meldingen: Kader checkt nu periodiek je open trades en stuurt alleen een melding als er iets te doen valt. Je doel komt in zicht terwijl het momentum nog sterk is (met een voorstel om je doel te verhogen), of je staat in winst terwijl het momentum afvlakt (met een voorstel om je stop aan te trekken en die winst vast te zetten)',
      'Melding bij een heel sterk koopsignaal: alleen voor high conviction-kansen in coins die je nog niet in je portfolio hebt. De marktklimaat-poort geldt ook hier, dus in een ongunstig klimaat blijft het stil',
      'Deze checks lopen ook door als de app dicht is. Android bepaalt zelf wanneer, met een ondergrens van een kwartier, dus een melding kan iets later komen dan het moment zelf. Zolang de app open staat wordt er elke vijf minuten gekeken',
      'Dezelfde melding komt hooguit eens per zes uur terug, tenzij het voorgestelde niveau meer dan 2% verschuift',
      'Overgang tussen tabbladen flitst niet meer op 60Hz-toestellen: er zat nog één leeg beeldje tussen het oude en het nieuwe scherm. Ook worden de schermen die je niet bekijkt niet langer opnieuw getekend als de koersen op de achtergrond ververst worden',
    ],
  },
  {
    versie: '0.1.6',
    datum: '2026-07-13',
    punten: [
      'Marktsentiment op het Marktscherm vervangen door het marktklimaat: in plaats van het gemiddelde van de al berekende scores kijkt Kader nu naar BTC ten opzichte van zijn eigen 50-daags gemiddelde en naar de richting van de marktbreedte. Bij een ongunstig klimaat toont de balk een expliciete waarschuwing',
      'Poort op de koopsignalen: staat het marktklimaat niet gunstig, dan toont Kader geen enkel KOOP-signaal meer, ongeacht de score. Uit een meting over negen jaar historie bleek dat koopsignalen in zo\'n klimaat (2018, 2022, begin 2026) gemiddeld geld verloren. Sommige dagen toont de app daardoor bewust niets',
      '"Wat moet ik nu kopen" toont voortaan alleen nog high conviction-kansen in plaats van elke coin vanaf score 60',
      'Alle score-drempels staan nu op één plek in de code met de gemeten resultaten erbij. De achtergrondinformatie en de onboarding zijn bijgewerkt op een paar plekken die niet meer klopten',
    ],
  },
  {
    versie: '0.1.5',
    datum: '2026-07-13',
    punten: [
      'Onderste tradekaart op het Portfolio-scherm werd afgekapt boven een lege grijze strook (bij 3-knops-navigatie op Android). De ruimte onder de tabbalk werd dubbel opgeteld; nu klopt de ruimte weer op alle vier de tabbladen',
      'De overgang tussen tabbladen kon knipperen op sommige toestellen (met name Samsung, 120 Hz). Schermen blijven nu gemount na een eerste bezoek en faden over elkaar heen in plaats van eerst helemaal te verdwijnen, dus geen leeg frame meer. Als bonus onthouden Grote Kansen en de Markt-filters nu ook hun stand bij het wisselen van tabblad',
      'Compacte weergave toegevoegd op het Portfolio-scherm: een schakelaar boven de tradelijst wisselt tussen de bestaande uitgebreide kaarten en compacte regels, zodat je in één oogopslag meer open trades ziet. Elke compacte regel toont het symbool, een kort advies, de live prijs, het resultaat en een dunne balk die laat zien waar de koers tussen stop en doel staat. Acties (Gewonnen/Verloren/Aanpassen/Verwijderen) zijn bereikbaar via een kebab-menu per regel. De gekozen weergave wordt onthouden',
    ],
  },
  {
    versie: '0.1.4',
    datum: '2026-07-13',
    punten: [
      'De app kon niet meer bijgewerkt worden over een bestaande installatie heen ("App niet geïnstalleerd"). Dat lag niet aan de app zelf, maar aan een verkeerd versienummer in de build: sinds versie 0.1.0 was de native build niet meer opnieuw gegenereerd, waardoor eerdere releases in werkelijkheid een lager versienummer bevatten dan wat er al op sommige telefoons stond. Vanaf nu installeert de update gewoon over de vorige versie heen, met behoud van je portfolio',
    ],
  },
  {
    versie: '0.1.3',
    datum: '2026-07-12',
    punten: [
      'Het import-wolkje bij je portfoliowaarde kleurt nu mee met de sync-status (groen/oranje/rood), net als het ernaast staande verversicoon, in plaats van altijd blauw te blijven. Eronder staat nu ook een adviesregel zodra de gegevens niet meer actueel zijn',
      'De app synchroniseert nu ook je eToro-posities en -historie zodra je terugkeert uit de achtergrond (niet alleen de koersen), met een korte pauze tussen synchronisaties zodat eToro\'s aanvraaglimiet niet te snel vol loopt',
      'Naar beneden swipen op het Marktscherm liet je hele lijst verdwijnen voor een laadscherm. Ververst nu op de achtergrond terwijl je lijst gewoon zichtbaar blijft, met dezelfde verbetering op het Grote Kansen-scherm',
      'Instellingen, Wijzigingen, filters, de eToro-koppelvraag en alle formulieren sluiten nu ook als je buiten het venster tikt, niet alleen met het kruisje. Ze houden ook rekening met de gesturebalk onderaan, zodat de onderste knop niet meer verstopt zit',
      'Het "Trade toevoegen"-formulier onthoudt nu wat je hebt ingevuld als je tussendoor naar eToro schakelt om de prijs te checken en terugkomt',
      'eToro accepteert niet elke stop-loss: ligt die te dicht op of te ver van je aankoopprijs, dan weigert eToro de order. Het Getrade-formulier waarschuwt nu vooraf, met de echte grenzen die eToro voor die coin hanteert. Zonder eToro-koppeling zie je geen waarschuwing',
    ],
  },
  {
    versie: '0.1.2',
    datum: '2026-07-10',
    punten: [
      'Sync-status bij je portfoliowaarde: het sync-icoon boven de portfoliokaart kleurt nu mee zodat je in één oogopslag ziet of je gegevens actueel zijn. Grijsgroen = net bijgewerkt, oranje = raakt verouderd, rood = te lang niet gesynchroniseerd of de laatste poging mislukte. Eronder staat wanneer er voor het laatst is gesynchroniseerd',
      'De app ververst nu automatisch zodra je hem weer opent, zodat de koersen niet verouderd op je scherm blijven staan nadat de app op de achtergrond stond',
      'Het app-icoon is kleiner gemaakt zodat het Kader-merkteken netjes binnen de ronde cirkel op je startscherm valt in plaats van tegen de rand aan te lopen',
      'Het opstartscherm (splash) toont weer het juiste Kader-logo op een blauwe achtergrond in plaats van het oude ontwerp',
      'Een mislukte eToro-synchronisatie wordt nu ook echt gemeld. Zolang de koersen binnenkwamen kleurde de status groen met "bijgewerkt", ook als je posities helemaal niet waren opgehaald (bijvoorbeeld door een verlopen sleutel). De status staat nu oranje met de reden erbij',
      'Het totaalresultaat in je statistieken gebruikt voortaan het werkelijke bedrag van eToro, inclusief kosten, in plaats van alleen het koersverschil. Daardoor spraken je trefferpercentage en je totaalbedrag elkaar niet meer tegen',
      'Trades zonder stop-loss tellen niet langer mee in je gemiddelde behaalde R/R. Zonder stop-loss valt er geen R te berekenen, en die trades trokken het gemiddelde naar nul zodra je eToro-historie was ingelezen',
      'Een trade die net boven je instapprijs sloot maar door de kosten toch verlies opleverde, liet een groen plusje zien naast een rood "verloren". Kleur en bedrag tonen nu allebei het werkelijke resultaat',
      'Een verwijderde eToro-trade blijft nu verwijderd. Eerder zette de eerstvolgende synchronisatie hem er gewoon weer bij',
      'Had je een trade zelf ingevoerd voordat je eToro koppelde, dan kwam dezelfde trade via de historie een tweede keer in je overzicht. Die worden nu herkend en samengevoegd',
      'Net geïmporteerde eToro-posities tonen meteen hun koers en waarde, in plaats van pas na een minuut',
      'TON werd bij het importeren ten onrechte niet als crypto herkend en dus overgeslagen',
      'Synchroniseren doet minder verzoeken aan eToro, waardoor je minder snel tegen de aanvraaglimiet aanloopt',
    ],
  },
  {
    versie: '0.1.1',
    datum: '2026-07-10',
    punten: [
      'De marktanalyse doorzoekt nu 57 coins in plaats van 24 (dezelfde lijst als wat je op eToro kunt kopen), toont tot 20 kansen in plaats van 10, en draait merkbaar sneller doordat coins nu in groepjes tegelijk worden opgehaald in plaats van één voor één. Twee coins (MATIC, RNDR) draaiden op de koersbron al een tijdje onder een andere naam (POL, RENDER) en misten daardoor stil; dat is nu opgelost',
      'Grote Kansen-scan toont nu ook tot 20 kansen in plaats van 10, en haalt de koersdata voor de kandidaten net als de marktanalyse in groepjes tegelijk op in plaats van één voor één, dus de scan is merkbaar sneller klaar',
      'Trades die je op eToro sluit, worden nu automatisch afgesloten in je portfolio, met de echte verkoopprijs en het werkelijke resultaat inclusief kosten. Gebeurt bij het openen van de app, bij het naar beneden swipen op Mijn Trades en bij de eToro-knop',
      'Je eToro-handelshistorie van het afgelopen jaar wordt eenmalig ingelezen, zodat je Historie-scherm en de statistieken (trefferpercentage, gemiddelde R/R, totaal resultaat) meteen kloppen. Posities die Kader al kende worden niet dubbel toegevoegd',
      'Na het instellen van de eToro-koppeling wordt er meteen gesynchroniseerd, je hoeft de app niet opnieuw te openen',
      'Naar beneden swipen op Mijn Trades synchroniseert nu: koersen verversen, open eToro-posities bijwerken en gesloten posities afsluiten',
      'De tabbalk onderaan valt niet langer onder de menu-, home- en terugknoppen van je toestel (viel op onder meer Samsung-toestellen)',
      'De eToro-knop op de portfoliokaart heeft een duidelijker icoon (wolk met pijl) in plaats van het downloadsymbool',
      'Een verlies in dollars toont nu een minteken. Eerder stond er bijvoorbeeld "$4.21" waar "−$4.21" hoorde, en verried alleen de rode kleur dat het een verlies was',
    ],
  },
  {
    versie: '0.1.0',
    datum: '2026-07-07',
    feest: true,
    punten: [
      'Portfolio importeren uit eToro: koppel een alleen-lezen API-sleutel en haal je open crypto-posities op. Bestaande geïmporteerde posities worden bijgewerkt in plaats van dubbel toegevoegd',
      'eToro-koppeling instellen gaat nu via een stap-voor-stap wizard onder Instellingen (uitleg, publieke sleutel, privésleutel, en testen met bevestiging aan het eind) in plaats van een altijd zichtbaar invulblok',
      'Tonen/verbergen-oogje zit nu bij beide sleutelvelden en is per veld te bedienen',
      'eToro-koppeling kun je nu ook weer verwijderen van het toestel',
      'Nieuwe portfolio-statuskaart bovenaan Mijn Trades: huidige waarde van je open posities, ingelegd bedrag en ongerealiseerd resultaat (bedrag en percentage), met de live-koersstatus erbij',
      'Topbalk op Mijn Trades opgeschoond: de titel past weer op één regel. De ververs- en eToro-importknop zijn verhuisd naar de statuskaart',
      'Afgesloten trades staan nu in een apart historie-scherm (via de knop op de statuskaart) met trefferpercentage, gemiddelde behaalde R/R en totaal resultaat. Het hoofdscherm toont voortaan alleen je open trades',
      'De portfoliowaarde en het ongerealiseerd resultaat tellen nu soepel mee (count-up) bij elke koers-sync',
      'Soepele slide/fade-overgangen tussen de stappen van de eToro-wizard en de onboarding',
      'Als eToro nog niet gekoppeld is, verwijzen we je bij de eerste start van v0.1 direct naar de koppeling',
      'Feestelijke opening van v0.1: een welkomscherm met confetti en vallende gouden bitcoins',
      '"Wat moet ik nu kopen?"-kaart houdt nu rekening met de actieve tab- en filterkeuzes op het Marktscherm in plaats van altijd alle coins te wegen',
      'Achtergrondinformatie staat weer als los boek-icoon in de schermheader, niet meer onder Instellingen',
      'Schermovergang bij tabwissel flitst niet meer kort volledig zichtbaar voordat hij infadet',
      'App-icoon (Kader-logo v2) wordt weer correct meegebouwd, zodat het nieuwe icoon ook bij een update op je startscherm verschijnt',
    ],
  },
  {
    versie: '0.0.8',
    datum: '2026-07-07',
    punten: [
      'Tikfout in het kopje "MARKTSENTIMENT" boven de marktbalk hersteld',
      'Op het tabblad Favorieten zonder favorieten zie je nu altijd de uitleg om coins met de ster te verzamelen, ook als er een filter actief staat',
    ],
  },
  {
    versie: '0.0.7',
    datum: '2026-07-07',
    punten: [
      'Vloeiende overgangsanimatie bij het wisselen tussen Markt, Kansen, Portfolio en Traders',
      'Filters op RSI (oversold/overbought), minimale score en minimale R/R op het Marktscherm, naast de tabs Alle coins/Favorieten, met een vloeiende overgang bij het wisselen',
      'Achtergrondinformatie is verplaatst van een los boekje in de schermheader naar Instellingen (boven Wijzigingen); dat lost ook een te krappe titel op het Mijn Trades-scherm op',
      '"Wat moet ik nu kopen?"-kaart toont nu een duidelijke "Tik voor meer info"-hint rechtsonder',
    ],
  },
  {
    versie: '0.0.6',
    datum: '2026-07-07',
    punten: [
      'Nieuw Kader-logo (open kader-mark): outline-variant linksboven in elke schermheader, donker-thema variant in het app-icoon, adaptive icon en de splash',
      '"Wat moet ik nu kopen?": nieuwe kaart bovenaan het Marktscherm met de best scorende koopkans en de reden in één zin, of een neutrale melding als niets sterk genoeg scoort',
      'Filtertabs "Alle coins" / "Favorieten" boven de tradelijst op het Marktscherm',
      'Uitklapbare uitleg bij de Fear & Greed-index en bij de marktsentimentbalk over wat de waarde betekent',
      'Coin-detailscherm heeft nu ook een Getrade-knop, zodat je vanuit het detailscherm direct een trade kunt vastleggen',
      'Laadbalk tijdens het analyseren (Markt) en scannen (Grote Kansen): vloeiend geanimeerd, toont het percentage en heeft meer ruimte voordat de skeletkaarten beginnen',
    ],
  },
  {
    versie: '0.0.5',
    datum: '2026-07-03',
    punten: [
      'Stop-loss ligt nu net onder de recente steun (laagste van de laatste tien candles) in plaats van een vaste 1,5 keer ATR; daardoor verschilt de risico/beloning per coin en filtert de app coins met te weinig ruimte nu ook echt weg',
      'Bij het sluiten van een trade vraagt de app tegen welke prijs je hebt verkocht: take-profit of stop-loss zijn voorgevuld, maar je kunt de werkelijke verkoopprijs invullen zodat trefferpercentage en behaald resultaat niet meer uiteenlopen',
      'Prijzen ophalen is robuuster: een kapot of afgekapt netwerkantwoord laat de app niet meer één keer per coin de hele prijs-sync afbreken, en de noodterugval op koersdata werkt nu daadwerkelijk als de directe prijs-endpoints geblokkeerd zijn',
      'Kleinere correcties in de score: een volumepiek wordt eerlijker gemeten (de piek-candle telt niet meer in zijn eigen gemiddelde mee) en het MACD-histogram levert alleen extra punten op als het echt stijgt',
    ],
  },
  {
    versie: '0.0.4',
    datum: '2026-07-03',
    punten: [
      'Trade opslaan vanuit Grote Kansen: kaarten met technische niveaus hebben nu een Getrade-knop, identiek aan het Marktscherm',
      'Bedrag in $ en aantal coins zijn nu ook in te vullen bij het handmatig toevoegen of aanpassen van een trade in Mijn Trades (aantal coins wordt automatisch berekend uit bedrag en aankoopprijs)',
      'Open trades in Mijn Trades hebben nu een meekleurende zijkant op basis van het actuele advies, net als op het Marktscherm',
      'Grote Kansen-kaarten tonen nu ook marktcap, trend, MACD en de kansscore waarop gesorteerd wordt',
      'Gesloten trades in Mijn Trades leggen nu de exitprijs vast en tonen het behaalde resultaat; een nieuwe statistiekenrij toont trefferpercentage, gemiddelde behaalde R/R en totaal resultaat zodra er gesloten trades zijn',
      'Coin-detailscherm voor een open trade toont nu ook de afstand tot stop-loss en take-profit; voor een gesloten trade toont het de exitprijs, slotdatum en het behaalde resultaat',
      'Achtergrond informatie: een boek-icoon in de header van elk scherm opent uitleg over de Kader-score, indicatoren, stop/doel-berekening, marktbalk, Fear & Greed, kansscore, portfolio-statistieken en het trader-oordeel, met grafische voorbeelden',
    ],
  },
  {
    versie: '0.0.3',
    datum: '2026-07-02',
    punten: [
      'Coin detail-scherm: tik op een coin op Markt, Grote Kansen of in je portfolio voor een full-screen overzicht met koersgrafiek, entry/stop/take-profit-lijnen, verse indicatoren en een onderbouwing van het advies. De grafiek toont datum- en prijslabels en reageert op aanraken: sleep over de lijn voor de exacte datum en koers op dat punt',
      'Meer "waarom kopen"-onderbouwing in het uitklapvak van de kaart op het Marktscherm',
      'Wijzigingenoverzicht in de app onder Instellingen, plus een eenmalige melding bij de eerste start na een update',
      'Dark/light mode: systeem, licht of donker via het tandwiel-icoon',
      'Error boundary zodat een kapotte component niet de hele app laat crashen',
      'Offline-melding op Markt- en Kansen-scherm gedeeld via één component',
      'Trade aanpassen in Mijn Trades: stop-loss en take-profit wijzigen, R/R herberekend',
      'Favorietenlijst op het Marktscherm: coins markeren met een ster, sorteren bovenaan',
      'Fear & Greed Index zichtbaar op het Marktscherm naast de Kader-marktbalk',
    ],
  },
  {
    versie: '0.0.2',
    datum: '2026-07-02',
    punten: [
      'Toetsenbord bedekte niet langer de invulvelden in de modal-formulieren (Trade toevoegen, Trade bijhouden, Trader beoordelen)',
    ],
  },
  {
    versie: '0.0.1',
    datum: '2026-06-28',
    punten: [
      'Eerste volledige release van de Kader-app (com.kader.app)',
      'Officieel Kader-logo in iconen en in de app',
      'Marktsentimentbalk (SELL/BALANCED/BUY)',
      'Skeleton-laadstate en pull-to-refresh op Markt en Kansen',
      'LayoutAnimation respecteert reduced-motion',
    ],
  },
];

export function nieuwsteVersie(): string {
  return CHANGELOG[0]?.versie ?? '0.0.0';
}
