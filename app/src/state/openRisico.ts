// Open risico: wat je verliest als al je stops tegelijk geraakt worden, als deel van je
// handelskapitaal. Per positie is dat (instap - huidige stop) * aantal. Een stop op of boven de instap
// is 0: die positie kan je geen inleg meer kosten. Een positie zonder stop heeft geen grens, en
// die tellen we apart in plaats van er een getal voor te verzinnen.
//
// Tests: openRisico.test.ts.

import type { PortfolioTrade } from './portfolioTypes';

// Boven dit deel van je kapitaal kleurt het open risico oranje. Bij 1% per trade zijn dat ongeveer
// vijf volle posities.
export const PLAFOND_PCT = 5;

export interface OpenRisico {
  risicoUsd: number;
  // Open posities met een stop onder de instap: die tellen mee in risicoUsd.
  metRisico: number;
  // Open posities waarvan de stop al op of boven de instap staat.
  zonderRisico: string[];
  // Open posities zonder stop: hun risico is onbegrensd en zit dus niet in risicoUsd.
  zonderStop: string[];
}

// `trades` uit PortfolioProvider hoort al bij de actieve omgeving, behalve handmatige trades. Die
// zijn geen speelgeld, dus in Demo tellen ze niet mee.
export function inOmgeving(t: PortfolioTrade, omgeving: 'real' | 'demo'): boolean {
  return omgeving === 'real' || t.bron === 'etoro';
}

function aantalVan(t: PortfolioTrade): number | null {
  // Mutation note (no difference found): de `typeof ... === 'number'`-controle vervangen door true. Bij een ontbrekend veld is `undefined > 0` al onwaar, dus de uitkomst is gelijk. Tried: ST10 en ST12 met ontbrekende velden.
  if (typeof t.aantalCoins === 'number' && t.aantalCoins > 0) return t.aantalCoins;
  // Mutation note (no difference found): de `typeof`-controle vervangen door true. Bij een ontbrekend veld is `undefined > 0` al onwaar, dus de uitkomst is gelijk. Tried: ST10 en ST12 met ontbrekende velden.
  if (typeof t.bedragUsd === 'number' && t.bedragUsd > 0 && t.entryPrijs > 0) return t.bedragUsd / t.entryPrijs;
  return null;
}

export function berekenOpenRisico(trades: PortfolioTrade[], omgeving: 'real' | 'demo'): OpenRisico {
  const uit: OpenRisico = { risicoUsd: 0, metRisico: 0, zonderRisico: [], zonderStop: [] };
  for (const t of trades) {
    if (t.status !== 'open' || !inOmgeving(t, omgeving)) continue;
    const aantal = aantalVan(t);
    if (aantal === null) continue;
    if (!(t.stopLoss > 0)) { uit.zonderStop.push(t.symbool); continue; }
    const perCoin = t.entryPrijs - t.stopLoss;
    if (perCoin <= 0) { uit.zonderRisico.push(t.symbool); continue; }
    uit.risicoUsd += perCoin * aantal;
    uit.metRisico += 1;
  }
  return uit;
}

export function alsPctVan(usd: number, kapitaal: number | null): number | null {
  // Mutation note (no difference found): `kapitaal !== null` vervangen door true. `null > 0` is onwaar, dus null geeft ook dan null. Tried: OR5.
  return kapitaal !== null && kapitaal > 0 ? (usd / kapitaal) * 100 : null;
}

export function fmtPctKort(pct: number): string {
  return `${pct.toFixed(1)}%`;
}
