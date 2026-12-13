// Welk deel van wat er in posities staat via copies loopt, voor de statuskaart op Portfolio. Copies
// zijn twee soorten: trades die je in Kader van een trader kopieerde (gewone eToro-posities,
// herkend via copyHerkomst) en eToro's eigen CopyTrader-relaties (Kopieer alles). Eigen trades zijn
// de rest.
import type { CopyHerkomst } from './copyOpslag';
import type { PortfolioTrade } from './portfolioTypes';

export interface CopyAandeel {
  // Kader-copies op de live koers plus het geld in CopyTrader-relaties.
  copiesUsd: number;
  // Hoeveel open posities uit een Kader-copy komen.
  kaderCopies: number;
  // Geld in CopyTrader-relaties; die posities staan niet in de lijst, dus dit telt bij het totaal op.
  copyTraderUsd: number;
}

// Per eToro-positie de trader van wie hij gekopieerd is. Alleen voor de actieve omgeving: een
// positionID uit demo kan in echt iets anders betekenen.
export function copyVanPerPositie(herkomst: readonly CopyHerkomst[], omgeving: 'real' | 'demo'): Map<number, string> {
  const kaart = new Map<number, string>();
  for (const h of herkomst) {
    if (h.omgeving === omgeving && typeof h.etoroPositionID === 'number') kaart.set(h.etoroPositionID, h.username);
  }
  return kaart;
}

// Dezelfde waardering als berekenPortfolioWaarde: aantal maal live koers, anders de inleg.
function waardeVan(t: PortfolioTrade, livePrijs: number | undefined): number {
  // Mutation note (no difference found): de `typeof ... === 'number'`-controle vervangen door true. Bij een ontbrekend veld is `undefined > 0` al onwaar, dus de uitkomst is gelijk. Tried: ST10 en ST12 met ontbrekende velden.
  if (typeof t.aantalCoins === 'number' && t.aantalCoins > 0 && typeof livePrijs === 'number') return t.aantalCoins * livePrijs;
  // Mutation note (no difference found): de `typeof ... === 'number'`-controle vervangen door true, of `> 0` door `>= 0`. Bij een ontbrekend veld is `undefined > 0` al onwaar, en een bedrag van 0 geeft 0 net als het alternatief. Tried: KV2 met een ontbrekend, een nul en een negatief bedrag.
  return typeof t.bedragUsd === 'number' && t.bedragUsd > 0 ? t.bedragUsd : 0;
}

export function copyAandeel(invoer: {
  trades: readonly PortfolioTrade[];
  herkomst: readonly CopyHerkomst[];
  livePrijzen: Record<string, number>;
  omgeving: 'real' | 'demo';
  copyTraderUsd: number;
}): CopyAandeel {
  const copyVan = copyVanPerPositie(invoer.herkomst, invoer.omgeving);
  const kader = invoer.trades.filter(t => t.status === 'open' && t.bron === 'etoro'
    && (t.etoroOmgeving ?? 'real') === invoer.omgeving
    // Mutation note (no difference found): de `typeof etoroPositionID`-controle vervangen door true. De kaart bevat alleen numerieke sleutels, dus `has(undefined)` is onwaar. Tried: KV3.
    && typeof t.etoroPositionID === 'number' && copyVan.has(t.etoroPositionID));
  const kaderUsd = kader.reduce((som, t) => som + waardeVan(t, invoer.livePrijzen[t.symbool]), 0);
  const copyTraderUsd = Math.max(0, invoer.copyTraderUsd);
  return { copiesUsd: kaderUsd + copyTraderUsd, kaderCopies: kader.length, copyTraderUsd };
}
