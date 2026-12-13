// Verdeling van je open posities over coins, voor het cirkeldiagram op het portfolio-scherm.
// Pure rekenmodule zonder React, in dezelfde lijn als state/statistieken.ts.
//
// Let op het verschil met berekenPortfolioWaarde: die rekent je eigen vermogen uit (inleg plus
// ongerealiseerd). Hier gaat het om blootstelling, dus om de MARKTwaarde van een
// positie: livePrijs * aantalCoins.
// Die telt hier gewoon als omvang mee, want de verdeling zegt waar je risico zit en niet of je
// erop wint of verliest.

import { PortfolioTrade } from '../state/portfolioTypes';
import { PlatformId, platformNaam, platformVanTrade } from './platforms';

export interface Segment {
  sleutel: string;      // symbool, of '__overig__'
  label: string;        // 'BTC', of 'Overig (9)'
  waardeUsd: number;
  aandeel: number;      // 0..1
  // Wordt door VerdelingKaart ingevuld uit colors.verdeling. Kleur is een themakeuze en hoort
  // niet in een rekenmodule die geen thema kent.
  kleur: string;
  leden?: { symbool: string; waardeUsd: number; aandeel: number }[];  // alleen bij overig
}

export interface Verdeling {
  segmenten: Segment[];
  totaalUsd: number;
  gewaardeerd: number;       // open posities die meetellen
  zonderLivePrijs: number;   // open posities zonder aantal of live koers
}

export const OVERIG_SLEUTEL = '__overig__';

// Zeven is het maximum dat in een ring van 150px nog uit elkaar te houden is, en het is ook de
// grens waarboven de legenda in twee kolommen langer wordt dan de ring hoog is.
export const MAX_SEGMENTEN = 7;

export function berekenVerdeling(
  trades: PortfolioTrade[],
  livePrijzen: Record<string, number>,
): Verdeling {
  const open = trades.filter(t => t.status === 'open');

  // Meerdere trades in hetzelfde symbool zijn samen één blootstelling, dus één segment.
  const perSymbool = new Map<string, number>();
  let gewaardeerd = 0;
  let zonderLivePrijs = 0;

  for (const t of open) {
    const livePrijs = livePrijzen[t.symbool];
    const heeftAantal = typeof t.aantalCoins === 'number' && t.aantalCoins > 0;
    if (heeftAantal && typeof livePrijs === 'number') {
      perSymbool.set(t.symbool, (perSymbool.get(t.symbool) ?? 0) + livePrijs * t.aantalCoins!);
      gewaardeerd += 1;
    } else {
      zonderLivePrijs += 1;
    }
  }

  const gesorteerd = [...perSymbool.entries()]
    .map(([symbool, waardeUsd]) => ({ symbool, waardeUsd }))
    .sort((a, b) => b.waardeUsd - a.waardeUsd);

  const totaalUsd = gesorteerd.reduce((s, r) => s + r.waardeUsd, 0);
  // Alles op nul waarderen kan: een coin waarvan de koers 0 binnenkomt. Dan is er geen verdeling
  // te maken en is elk aandeel 0, in plaats van een deling door nul.
  const deel = (w: number) => (totaalUsd > 0 ? w / totaalUsd : 0);

  if (gesorteerd.length <= MAX_SEGMENTEN) {
    return {
      segmenten: gesorteerd.map(r => ({
        sleutel: r.symbool,
        label: r.symbool,
        waardeUsd: r.waardeUsd,
        aandeel: deel(r.waardeUsd),
        kleur: '',
      })),
      totaalUsd,
      gewaardeerd,
      zonderLivePrijs,
    };
  }

  // Zes eigen segmenten plus één verzamelsegment is samen MAX_SEGMENTEN.
  const eersten = gesorteerd.slice(0, MAX_SEGMENTEN - 1);
  const rest = gesorteerd.slice(MAX_SEGMENTEN - 1);
  const restWaarde = rest.reduce((s, r) => s + r.waardeUsd, 0);

  const segmenten: Segment[] = eersten.map(r => ({
    sleutel: r.symbool,
    label: r.symbool,
    waardeUsd: r.waardeUsd,
    aandeel: deel(r.waardeUsd),
    kleur: '',
  }));

  segmenten.push({
    sleutel: OVERIG_SLEUTEL,
    label: `Overig (${rest.length})`,
    waardeUsd: restWaarde,
    aandeel: deel(restWaarde),
    kleur: '',
    // Al aflopend gesorteerd, want `gesorteerd` was dat al.
    leden: rest.map(r => ({
      symbool: r.symbool,
      waardeUsd: r.waardeUsd,
      aandeel: deel(r.waardeUsd),
    })),
  });

  return { segmenten, totaalUsd, gewaardeerd, zonderLivePrijs };
}

// ============================================================================
// HET VOLLEDIGE OVERZICHT
//
// Wat het detailscherm nodig heeft en de kaart niet: de volledige coinlijst zonder Overig, de
// verdeling over de platforms waar je posities staan, het kruispunt van die twee (dezelfde coin
// kan op meer dan één plek staan), en met naam en toenaam wat er niet te wegen viel.
//
// Zelfde weegregel als berekenVerdeling hierboven, en dat is geen toeval maar een eis: totaalUsd,
// gewaardeerd en zonderLivePrijs moeten op dezelfde invoer exact gelijk zijn aan die van
// berekenVerdeling. Anders staat er op het detailscherm een ander totaal dan in het gat van de ring
// die je aantikte, en dan gelooft niemand meer een van beide. De tests in verdeling.test.ts bewaken dat.
// ============================================================================

export interface CoinRegel {
  symbool: string;
  waardeUsd: number;
  aandeel: number;              // 0..1 van het totaal
  posities: number;             // open trades in deze coin die meetellen
  platforms: PlatformId[];      // aflopend op waarde, uniek
}

export interface PlatformRegel {
  id: PlatformId;
  waardeUsd: number;
  aandeel: number;              // 0..1 van het totaal
  posities: number;
  coins: number;
}

// Alleen coins die op twee of meer platforms staan. Voor de rest zegt de merkjesrij in de coinlijst
// het al, en een blok met louter regels van 100 procent voegt niets toe.
export interface KruisRegel {
  symbool: string;
  waardeUsd: number;
  // aandeel is het aandeel BINNEN deze coin, niet binnen je portfolio.
  delen: { platform: PlatformId; waardeUsd: number; aandeel: number }[];
}

export interface NietGewogen {
  symbool: string;
  reden: 'geen aantal' | 'geen live koers';
  platform: PlatformId;
}

export interface VolledigeVerdeling {
  coins: CoinRegel[];           // aflopend, volledig, geen Overig
  platforms: PlatformRegel[];   // aflopend
  kruis: KruisRegel[];
  nietGewogen: NietGewogen[];
  totaalUsd: number;
  gewaardeerd: number;
  zonderLivePrijs: number;
}

// Percentage zoals het in beeld komt. Een aandeel onder een tiende procent afronden op 0.0% is
// onwaar: die positie bestaat wel degelijk, hij is alleen klein.
export function aandeelTekst(aandeel: number): string {
  if (aandeel > 0 && aandeel < 0.001) return '<0.1%';
  return `${(aandeel * 100).toFixed(1)}%`;
}

// Voor de schermlezer, die "34.3%" voorleest als "vierendertig punt drie". Uitgeschreven met een
// komma en het woord procent leest dat wel als een Nederlands percentage.
export function spreekAandeel(aandeel: number): string {
  if (aandeel > 0 && aandeel < 0.001) return 'minder dan 0,1 procent';
  return `${(aandeel * 100).toFixed(1).replace('.', ',')} procent`;
}

export function berekenVolledigeVerdeling(
  trades: PortfolioTrade[],
  livePrijzen: Record<string, number>,
): VolledigeVerdeling {
  const open = trades.filter(t => t.status === 'open');

  // Eén doorloop, drie optellingen: per coin, per platform, en per combinatie van die twee.
  const perCoin = new Map<string, { waardeUsd: number; posities: number }>();
  const perPlatform = new Map<PlatformId, { waardeUsd: number; posities: number; coins: Set<string> }>();
  const perKruis = new Map<string, number>();   // `${platform}|${symbool}`
  const nietGewogen: NietGewogen[] = [];
  let gewaardeerd = 0;

  for (const t of open) {
    const platform = platformVanTrade(t);
    const livePrijs = livePrijzen[t.symbool];
    const heeftAantal = typeof t.aantalCoins === 'number' && t.aantalCoins > 0;

    if (!heeftAantal || typeof livePrijs !== 'number') {
      // De reden apart houden: op het scherm is "geen aantal" iets dat je zelf kunt oplossen door
      // de trade aan te vullen, en "geen live koers" iets dat vanzelf goed komt na een sync.
      nietGewogen.push({
        symbool: t.symbool,
        reden: heeftAantal ? 'geen live koers' : 'geen aantal',
        platform,
      });
      continue;
    }

    const waarde = livePrijs * t.aantalCoins!;
    gewaardeerd += 1;

    const coin = perCoin.get(t.symbool) ?? { waardeUsd: 0, posities: 0 };
    coin.waardeUsd += waarde;
    coin.posities += 1;
    perCoin.set(t.symbool, coin);

    const vak = perPlatform.get(platform) ?? { waardeUsd: 0, posities: 0, coins: new Set<string>() };
    vak.waardeUsd += waarde;
    vak.posities += 1;
    vak.coins.add(t.symbool);
    perPlatform.set(platform, vak);

    const kruisSleutel = `${platform}|${t.symbool}`;
    perKruis.set(kruisSleutel, (perKruis.get(kruisSleutel) ?? 0) + waarde);
  }

  const totaalUsd = [...perCoin.values()].reduce((s, c) => s + c.waardeUsd, 0);
  // Alles op nul waarderen kan: een coin waarvan de koers 0 binnenkomt. Dan is elk aandeel 0 in
  // plaats van een deling door nul, precies zoals in berekenVerdeling.
  const deel = (w: number, van: number) => (van > 0 ? w / van : 0);

  // De delen van één coin over de platforms, aflopend. Wordt twee keer gebruikt: voor de
  // merkjesrij bij een coin en voor het kruisblok.
  const delenVan = (symbool: string) =>
    [...perKruis.entries()]
      .filter(([sleutel]) => sleutel.slice(sleutel.indexOf('|') + 1) === symbool)
      .map(([sleutel, waardeUsd]) => ({
        platform: sleutel.slice(0, sleutel.indexOf('|')) as PlatformId,
        waardeUsd,
      }))
      .sort((a, b) => b.waardeUsd - a.waardeUsd);

  const coins: CoinRegel[] = [...perCoin.entries()]
    .map(([symbool, c]) => ({
      symbool,
      waardeUsd: c.waardeUsd,
      aandeel: deel(c.waardeUsd, totaalUsd),
      posities: c.posities,
      platforms: delenVan(symbool).map(d => d.platform),
    }))
    .sort((a, b) => b.waardeUsd - a.waardeUsd);

  const platforms: PlatformRegel[] = [...perPlatform.entries()]
    .map(([id, p]) => ({
      id,
      waardeUsd: p.waardeUsd,
      aandeel: deel(p.waardeUsd, totaalUsd),
      posities: p.posities,
      coins: p.coins.size,
    }))
    .sort((a, b) => b.waardeUsd - a.waardeUsd);

  const kruis: KruisRegel[] = coins
    .filter(c => c.platforms.length > 1)
    .map(c => ({
      symbool: c.symbool,
      waardeUsd: c.waardeUsd,
      delen: delenVan(c.symbool).map(d => ({
        platform: d.platform,
        waardeUsd: d.waardeUsd,
        aandeel: deel(d.waardeUsd, c.waardeUsd),
      })),
    }));

  return {
    coins,
    platforms,
    kruis,
    nietGewogen,
    totaalUsd,
    gewaardeerd,
    zonderLivePrijs: nietGewogen.length,
  };
}

// Vanaf hier noemt Kader concentratie bij naam. Bewust een keuze en geen norm, dus het getal staat
// in de zin zodat je het zelf kunt wegen.
const CONCENTRATIE_DREMPEL = 0.4;

// Feitelijke observaties over je verdeling, in vaste volgorde. Geen aanbevelingen: Kader zegt wat
// er staat, niet wat je moet doen. Dat is niet alleen een toonkwestie, het is de grens tussen een
// analysetool en beleggingsadvies.
export function duidingen(v: VolledigeVerdeling): string[] {
  if (v.coins.length === 0) return [];

  const zinnen: string[] = [];
  const grootsteCoin = v.coins[0];
  const grootstePlatform = v.platforms[0];

  zinnen.push(
    v.coins.length === 1
      ? `Alles staat in ${grootsteCoin.symbool}.`
      : `Je grootste positie is ${grootsteCoin.symbool}, ${aandeelTekst(grootsteCoin.aandeel)} van je blootstelling.`,
  );

  // Onder de vier coins zegt "de drie grootste" bijna hetzelfde als "alles", en dat is geen
  // observatie meer.
  if (v.coins.length >= 4) {
    const top3 = v.coins.slice(0, 3).reduce((s, c) => s + c.aandeel, 0);
    zinnen.push(`De drie grootste zijn samen ${aandeelTekst(top3)}.`);
  }

  if (grootstePlatform !== undefined) {
    zinnen.push(
      v.platforms.length === 1
        ? `Alles staat op ${platformNaam(grootstePlatform.id)}.`
        : `${aandeelTekst(grootstePlatform.aandeel)} staat op ${platformNaam(grootstePlatform.id)}.`,
    );
  }

  if (grootsteCoin.aandeel >= CONCENTRATIE_DREMPEL) {
    zinnen.push(
      `Meer dan ${Math.round(CONCENTRATIE_DREMPEL * 100)} procent in één coin betekent dat je resultaat vooral van die coin afhangt.`,
    );
  }

  if (v.platforms.length === 1 && v.coins.length > 1) {
    zinnen.push('Eén platform betekent dat een storing daar al je posities tegelijk raakt.');
  }

  return zinnen;
}
