import { PortfolioTrade, risicoStop } from './portfolioTypes';

export interface PortfolioStatistieken {
  afgesloten: number;
  trefferpercentage: number | null;
  gemBehaaldeRR: number | null;
  totaalResultaatUsd: number | null;
}

export interface PortfolioWaarde {
  openPosities: number;        // aantal open trades
  ingelegdUsd: number;         // som(aantalCoins * entryPrijs) van open trades met live prijs, of bedragUsd zonder
  // Ingelegd plus ongerealiseerd.
  huidigeWaardeUsd: number;
  // som((livePrijs - entryPrijs) * aantalCoins).
  // Alleen posities die zowel een aantal als een live prijs hebben.
  ongerealiseerdUsd: number;
  ongerealiseerdPct: number | null;
  gewaardeerd: number;         // aantal open posities dat in de waarde meetelt (incl. opKostprijs)
  // Daarvan op kostprijs (bedragUsd, geen aantal of live koers): ze tellen mee in de waarde, maar
  // niet in het ongerealiseerde resultaat en het percentage, want hun resultaat is onbekend.
  opKostprijs: number;
  // Inleg van alleen de posities met een live koers: de basis van ongerealiseerdPct.
  ingelegdMetKoersUsd: number;
  zonderLivePrijs: number;     // open posities zonder aantal of live prijs
}

// Met `etoroOmgeving` telt alleen wat bij eToro in die omgeving staat. Nodig zodra de kaart een
// eToro-saldo naast de posities zet: handmatige trades en trades van andere platforms zijn geen
// eToro-geld, en in Demo zou echt geld bij speelgeld opgeteld worden. Ontbreekt de omgeving op een
// trade, dan is het 'real' (zie PortfolioTrade.etoroOmgeving).
export function berekenPortfolioWaarde(
  trades: PortfolioTrade[],
  livePrijzen: Record<string, number>,
  opties?: { etoroOmgeving: 'real' | 'demo' },
): PortfolioWaarde {
  const open = trades.filter(t => t.status === 'open'
    && (!opties || (t.bron === 'etoro' && (t.etoroOmgeving ?? 'real') === opties.etoroOmgeving)));

  let ingelegdUsd = 0;
  let ongerealiseerdUsd = 0;
  let gewaardeerd = 0;
  let opKostprijs = 0;
  // Inleg van de posities met een live koers: de noemer van het percentage. Posities op kostprijs
  // horen daar niet in, anders verdunnen ze het percentage met een verzonnen 0.
  let ingelegdMetKoersUsd = 0;
  let zonderLivePrijs = 0;

  for (const t of open) {
    const livePrijs = livePrijzen[t.symbool];
    // Mutation note (no difference found): de `typeof ... === 'number'`-controle vervangen door true. Bij een ontbrekend veld is `undefined > 0` al onwaar, dus de uitkomst is gelijk. Tried: ST10 en ST12 met ontbrekende velden.
    const heeftAantal = typeof t.aantalCoins === 'number' && t.aantalCoins > 0;
    if (heeftAantal && typeof livePrijs === 'number') {
      // Ingelegd is het geld dat werkelijk is ingezet: entry * aantal.
      ingelegdUsd += t.entryPrijs * t.aantalCoins!;
      ingelegdMetKoersUsd += t.entryPrijs * t.aantalCoins!;
      ongerealiseerdUsd += (livePrijs - t.entryPrijs) * t.aantalCoins!;
      gewaardeerd += 1;
    // Mutation note (no difference found): de `typeof ... === 'number'`-controle op bedragUsd vervangen door true. Zonder bedrag is `undefined > 0` onwaar, dus de positie valt in de laatste tak. Tried: ST10 en ST12 met een positie zonder bedrag.
    } else if (typeof t.bedragUsd === 'number' && t.bedragUsd > 0) {
      // Geen aantal of live koers, maar eToro gaf wel het bedrag door. Op kostprijs waarderen is
      // beter dan de positie stil laten wegvallen; het ongerealiseerde deel is dan onbekend en
      // blijft buiten het resultaat en het percentage.
      ingelegdUsd += t.bedragUsd;
      gewaardeerd += 1;
      opKostprijs += 1;
    } else {
      zonderLivePrijs += 1;
    }
  }

  // Een negatieve waarde zou de balk en het totaal verstoren, dus de waarde zakt niet onder 0.
  const huidigeWaardeUsd = Math.max(0, ingelegdUsd + ongerealiseerdUsd);
  const ongerealiseerdPct = ingelegdMetKoersUsd > 0 ? (ongerealiseerdUsd / ingelegdMetKoersUsd) * 100 : null;

  return {
    openPosities: open.length,
    ingelegdUsd,
    huidigeWaardeUsd,
    ongerealiseerdUsd,
    ongerealiseerdPct,
    gewaardeerd,
    opKostprijs,
    ingelegdMetKoersUsd,
    zonderLivePrijs,
  };
}

function behaaldeExit(t: PortfolioTrade): number {
  return t.exitPrijs ?? (t.status === 'gewonnen' ? t.takeProfit : t.stopLoss);
}

// R is een veelvoud van het bedrag dat je riskeerde, en dat bedrag bestaat alleen als er een
// stop-loss was. Trades zonder stop (veel eToro-historie) tellen dus niet mee: met stopLoss 0
// zou het risico gelijk zijn aan de hele entryprijs en kwam er een rendementsfractie uit (0,3
// voor +30%) die vervolgens werd gemiddeld met echte R-waarden van 2 of 3. Dat trok het
// gemiddelde naar nul en maakte de stat betekenisloos.
//
// Het risico rekent met de oorspronkelijke stop (risicoStop), niet met de stop waarop de trade
// eindigde: een trade die met een stop op break-even sloot had anders een risico van nul.
export function behaaldeRR(t: PortfolioTrade): number | null {
  const stop = risicoStop(t);
  if (stop === null) return null;
  const risico = t.entryPrijs - stop;
  // Mutation note (no difference found): `risico <= 0` weglaten of naar < 0. risicoStop geeft alleen een stop onder de entry terug, dus het risico is hier altijd positief. Tried: ST4 en ST5.
  if (risico <= 0) return null;
  return (behaaldeExit(t) - t.entryPrijs) / risico;
}

// Het werkelijke resultaat in dollars. eToro's netProfit is inclusief kosten en dus de waarheid;
// die gebruiken we als hij er is. Voor handmatige trades kennen we de kosten niet en blijft het
// bruto koersverschil de beste schatting.
export function resultaatVan(t: PortfolioTrade): number | null {
  if (typeof t.resultaatUsd === 'number') return t.resultaatUsd;
  // Mutation note (no difference found): de `typeof ... === 'number'`-controle vervangen door true. Bij een ontbrekend veld is `undefined > 0` al onwaar, dus de uitkomst is gelijk. Tried: ST10 en ST12 met ontbrekende velden.
  if (typeof t.aantalCoins === 'number' && t.aantalCoins > 0) {
    return (behaaldeExit(t) - t.entryPrijs) * t.aantalCoins;
  }
  return null;
}

export function berekenStatistieken(trades: PortfolioTrade[]): PortfolioStatistieken {
  const gesloten = trades.filter(t => t.status !== 'open');
  const gewonnen = gesloten.filter(t => t.status === 'gewonnen');

  const trefferpercentage = gesloten.length > 0
    ? (gewonnen.length / gesloten.length) * 100
    : null;

  const rrWaarden = gesloten.map(behaaldeRR).filter((v): v is number => v !== null);
  const gemBehaaldeRR = rrWaarden.length > 0
    ? rrWaarden.reduce((s, v) => s + v, 0) / rrWaarden.length
    : null;

  const resultaten = gesloten.map(resultaatVan).filter((v): v is number => v !== null);
  const totaalResultaatUsd = resultaten.length > 0
    ? resultaten.reduce((s, v) => s + v, 0)
    : null;

  return {
    afgesloten: gesloten.length,
    trefferpercentage,
    gemBehaaldeRR,
    totaalResultaatUsd,
  };
}
