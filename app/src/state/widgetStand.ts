// De inhoud van de Android-widget: het open resultaat van je portfolio in R, en welke posities dicht
// bij hun stop of doel staan. Puur rekenwerk zonder React of opslag; de app en de achtergrondtaak
// rekenen dit uit en bewaren het, de widget zelf tekent alleen wat er bewaard is.
//
// Self-check onderaan: `npx tsx src/state/widgetStand.ts` vanuit app/.

import { PortfolioTrade, bronVan } from './portfolioTypes';
import { behaaldeRR, resultaatVan } from './statistieken';
import { drempelBijnaOpDoel } from './advies';
import { inOmgeving } from './openRisico';

// Zoveel posities passen er hoogstens op de brede widget (4x2); de gebruiker kiest 2, 3 of 4.
export const MAX_WIDGET_POSITIES = 4;
// Zoveel worden er bewaard, zodat de widget bij een andere volgorde zelf kan kiezen zonder opnieuw
// te rekenen.
const MAX_BEWAARD = 12;

// Het laatste deel van de weg dat als "dicht bij" telt. Gelijk aan drempelBijnaOpDoel (de laatste
// 10% tussen instap en doel), zodat de widget hetzelfde zegt als Portfolio en Eén ding vandaag.
const DICHT_BIJ_DEEL = 0.1;

export type WidgetNabij = 'stop' | 'doel' | null;

export interface WidgetPositie {
  symbool: string;
  // Open resultaat in R tegen de oorspronkelijke stop. Null zonder stop onder de instap.
  r: number | null;
  // Open resultaat in dollars. Null zonder aantal coins.
  usd: number | null;
  // Koersverschil met de instap in procenten. Altijd bekend als er een koers is.
  pct: number;
  // Ingelegd bedrag (instap maal aantal). Null zonder aantal coins.
  inleg: number | null;
  // Waar de koers staat tussen stop (0) en doel (1), begrensd. Null zonder stop of doel.
  baan: number | null;
  nabij: WidgetNabij;
  // Hoe urgent: het deel van de weg naar stop of doel dat nog over is. Kleiner is urgenter.
  rest: number;
}

export interface WidgetStand {
  omgeving: 'real' | 'demo';
  // Open posities in deze omgeving, ook die zonder koers.
  aantalOpen: number;
  // Hoeveel daarvan een koers hadden. Minder dan aantalOpen betekent een totaal over een deel.
  metKoers: number;
  // Som over de posities met een koers en een R. Null als er geen enkele meetelt.
  totaalR: number | null;
  totaalUsd: number | null;
  // Open resultaat als deel van wat erin zit: totaalUsd gedeeld door de inleg van dezelfde
  // posities. Null zonder posities met een aantal coins.
  totaalPct: number | null;
  // Het handelskapitaal (vermogen) van deze omgeving, of null als Kader het niet weet.
  vermogen: number | null;
  // Met een koers, de meest urgente eerst. De widget kiest er zelf uit (kiesPosities).
  posities: WidgetPositie[];
  // Epoch ms van de berekening.
  tijd: number;
}

// Zelfde scheiding als op Portfolio. De opgeslagen lijst bevat beide omgevingen, dus eerst wat
// Portfolio in deze omgeving toont (zichtbareTrades in PortfolioProvider), en daarvan in Demo alleen
// wat speelgeld is: handmatige trades niet (inOmgeving in openRisico.ts).
export function hoortBijWidget(t: PortfolioTrade, omgeving: 'real' | 'demo'): boolean {
  const zichtbaar = bronVan(t) === 'handmatig' || (t.etoroOmgeving ?? 'real') === omgeving;
  return zichtbaar && inOmgeving(t, omgeving);
}

// Vanaf welke koers een positie dicht bij zijn stop staat: het laatste tiende van de weg van de
// instap naar de stop, gespiegeld aan drempelBijnaOpDoel. Staat de stop al op of boven de instap,
// dan is de weg van de stop naar het doel de maat, want onder de instap ligt dan niets meer.
export function drempelDichtBijStop(t: PortfolioTrade): number | null {
  if (!(t.stopLoss > 0)) return null;
  const basis = t.stopLoss < t.entryPrijs ? t.entryPrijs : t.takeProfit;
  if (!(basis > t.stopLoss)) return null;
  return t.stopLoss + (basis - t.stopLoss) * DICHT_BIJ_DEEL;
}

// Hoeveel van de weg naar stop of doel er nog over is, als deel van die weg: 0 is erop, 1 is net
// begonnen. Het kleinste van de twee bepaalt hoe urgent een positie is.
function restVanWeg(t: PortfolioTrade, koers: number): number {
  let rest = Infinity;
  if (t.stopLoss > 0) {
    const basis = t.stopLoss < t.entryPrijs ? t.entryPrijs : t.takeProfit;
    if (basis > t.stopLoss) rest = Math.min(rest, (koers - t.stopLoss) / (basis - t.stopLoss));
  }
  if (t.takeProfit > t.entryPrijs) rest = Math.min(rest, (t.takeProfit - koers) / (t.takeProfit - t.entryPrijs));
  return rest;
}

function nabijVan(t: PortfolioTrade, koers: number): WidgetNabij {
  const stopDrempel = drempelDichtBijStop(t);
  if (stopDrempel !== null && koers <= stopDrempel) return 'stop';
  if (t.takeProfit > t.entryPrijs && koers > drempelBijnaOpDoel(t.entryPrijs, t.takeProfit)) return 'doel';
  return null;
}

// Waar de koers staat op de weg van de huidige stop naar het doel, als deel van 0 tot 1.
function baanVan(t: PortfolioTrade, koers: number): number | null {
  if (!(t.stopLoss > 0) || !(t.takeProfit > t.stopLoss)) return null;
  return Math.min(1, Math.max(0, (koers - t.stopLoss) / (t.takeProfit - t.stopLoss)));
}

export type WidgetVolgorde = 'urgent' | 'grootste' | 'uitersten';

// Welke posities de brede widget toont. Urgent: dichtst bij stop of doel (zo bewaard). Grootste:
// meeste inleg eerst. Uitersten: om en om de beste en de slechtste.
export function kiesPosities(posities: WidgetPositie[], volgorde: WidgetVolgorde, aantal: number): WidgetPositie[] {
  if (volgorde === 'grootste') {
    return [...posities].sort((a, b) => (b.inleg ?? -1) - (a.inleg ?? -1)).slice(0, aantal);
  }
  if (volgorde === 'uitersten') {
    const opPct = [...posities].sort((a, b) => b.pct - a.pct);
    const uit: WidgetPositie[] = [];
    while (uit.length < aantal && opPct.length > 0) {
      uit.push(uit.length % 2 === 0 ? opPct.shift()! : opPct.pop()!);
    }
    // Beste bovenaan, slechtste onderaan.
    return uit.sort((a, b) => b.pct - a.pct);
  }
  return posities.slice(0, aantal);
}

export function berekenWidgetStand(
  trades: PortfolioTrade[],
  livePrijzen: Record<string, number>,
  omgeving: 'real' | 'demo',
  tijd: number,
  vermogen: number | null = null,
): WidgetStand {
  const open = trades.filter(t => t.status === 'open' && hoortBijWidget(t, omgeving));
  let totaalR: number | null = null;
  let totaalUsd: number | null = null;
  let usdMetInleg = 0;
  let inlegTotaal = 0;
  const metKoers: WidgetPositie[] = [];

  for (const t of open) {
    const koers = livePrijzen[t.symbool];
    if (typeof koers !== 'number' || !(koers > 0)) continue;
    // Alsof de positie nu op de actuele koers sloot: dan rekenen behaaldeRR en resultaatVan precies
    // zoals bij een gesloten trade. resultaatUsd leeg, want dat is eToro's gerealiseerde resultaat.
    const nu: PortfolioTrade = { ...t, exitPrijs: koers, resultaatUsd: undefined };
    const r = behaaldeRR(nu);
    const usd = resultaatVan(nu);
    if (r !== null) totaalR = (totaalR ?? 0) + r;
    if (usd !== null) totaalUsd = (totaalUsd ?? 0) + usd;
    const inleg = typeof t.aantalCoins === 'number' && t.aantalCoins > 0 && t.entryPrijs > 0
      ? t.entryPrijs * t.aantalCoins : null;
    if (inleg !== null && usd !== null) {
      inlegTotaal += inleg;
      usdMetInleg += usd;
    }
    metKoers.push({
      symbool: t.symbool,
      r,
      usd,
      pct: t.entryPrijs > 0 ? (koers - t.entryPrijs) / t.entryPrijs * 100 : 0,
      inleg,
      baan: baanVan(t, koers),
      nabij: nabijVan(t, koers),
      rest: restVanWeg(t, koers),
    });
  }

  metKoers.sort((a, b) => a.rest - b.rest);
  return {
    omgeving,
    aantalOpen: open.length,
    metKoers: metKoers.length,
    totaalR,
    totaalUsd,
    totaalPct: inlegTotaal > 0 ? usdMetInleg / inlegTotaal * 100 : null,
    vermogen: vermogen !== null && vermogen > 0 ? vermogen : null,
    posities: metKoers.slice(0, MAX_BEWAARD),
    tijd,
  };
}
