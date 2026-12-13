// Mijn copies per trader: wat je van wie kopieerde, wat nog open staat, wat al dicht is, en hoe je
// instap zich verhoudt tot die van de trader. Plus het plafond: hoeveel van je handelskapitaal er
// in copies mag zitten. Puur, zodat het zonder app te toetsen is.
import type { CopyHerkomst, FeedItem } from './copyOpslag';
import type { PortfolioTrade } from './portfolioTypes';

export interface CopyRegel {
  trade: PortfolioTrade;
  herkomst: CopyHerkomst;
  // Resultaat in dollars en procenten, of null als het niet te rekenen is (geen koers, geen aantal).
  usd: number | null;
  pct: number | null;
  // De instap van de trader in Kaders eenheid, of null als Kader hem niet (meer) weet.
  traderEntry: number | null;
  // Hoeveel hoger (positief) of lager jij instapte dan de trader, in procenten.
  verschilPct: number | null;
}

export interface TraderGroep {
  username: string;
  open: CopyRegel[];
  gesloten: CopyRegel[];
  openUsd: number | null;
  openPct: number | null;
  geslotenUsd: number | null;
  geslotenPct: number | null;
}

const isGetal = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

function traderEntryVoor(h: CopyHerkomst, feed: readonly FeedItem[], factorVan: (symbool: string) => number): number | null {
  if (isGetal(h.bronOpenRate) && h.bronOpenRate > 0) return h.bronOpenRate;
  // Oudere copies hebben de instap niet bewaard; zolang de Feed de trade nog heeft, staat hij daar.
  const item = feed.find(i => i.username === h.username && i.positionId === h.bronPositieId);
  if (!item || !(item.openRate > 0)) return null;
  const factor = factorVan(h.symbool);
  return factor > 0 ? item.openRate / factor : null;
}

function regel(trade: PortfolioTrade, h: CopyHerkomst, livePrijs: number | undefined, traderEntry: number | null): CopyRegel {
  let usd: number | null = null;
  let pct: number | null = null;
  const aantal = isGetal(trade.aantalCoins) && trade.aantalCoins > 0 ? trade.aantalCoins : null;
  const inleg = isGetal(trade.bedragUsd) && trade.bedragUsd > 0 ? trade.bedragUsd : null;
  if (trade.status === 'open') {
    if (isGetal(livePrijs) && trade.entryPrijs > 0) {
      pct = ((livePrijs - trade.entryPrijs) / trade.entryPrijs) * 100;
      if (aantal !== null) usd = (livePrijs - trade.entryPrijs) * aantal;
    }
  } else {
    // eToro's netProfit is het echte resultaat, kosten inbegrepen. Zonder dat het koersverschil.
    if (isGetal(trade.resultaatUsd)) usd = trade.resultaatUsd;
    else if (isGetal(trade.exitPrijs) && aantal !== null) usd = (trade.exitPrijs - trade.entryPrijs) * aantal;
    if (usd !== null && inleg !== null) pct = (usd / inleg) * 100;
    else if (isGetal(trade.exitPrijs) && trade.entryPrijs > 0) pct = ((trade.exitPrijs - trade.entryPrijs) / trade.entryPrijs) * 100;
  }
  const verschilPct = traderEntry !== null && trade.entryPrijs > 0
    ? ((trade.entryPrijs - traderEntry) / traderEntry) * 100
    : null;
  return { trade, herkomst: h, usd, pct, traderEntry, verschilPct };
}

// Som in dollars, en als procent van de inleg. Mist bij één regel het resultaat of de inleg, dan
// geen totaal: een som over een deel van je copies leest als het geheel, en dat is verzonnen.
function totaal(regels: readonly CopyRegel[]): { usd: number | null; pct: number | null } {
  if (regels.length === 0 || regels.some(r => r.usd === null)) return { usd: null, pct: null };
  const usd = regels.reduce((s, r) => s + (r.usd as number), 0);
  const inlegBekend = regels.every(r => isGetal(r.trade.bedragUsd) && (r.trade.bedragUsd as number) > 0);
  const inleg = regels.reduce((s, r) => s + (r.trade.bedragUsd ?? 0), 0);
  return { usd, pct: inlegBekend && inleg > 0 ? (usd / inleg) * 100 : null };
}

// De trade zoals hij nu in de portfolio staat, voor een sheet die op een getikte trade opende. Ook
// als hij intussen gesloten is: dan ziet de verkoopsheet dat en houdt hij de knop dicht. Een
// gesloten trade kan in de historie een ander id hebben, dus ook op positie en omgeving zoeken.
export function versteTrade(trades: readonly PortfolioTrade[], gekozen: PortfolioTrade): PortfolioTrade {
  const omg = gekozen.etoroOmgeving ?? 'real';
  return trades.find(t => t.id === gekozen.id)
    ?? (isGetal(gekozen.etoroPositionID)
      ? trades.find(t => t.etoroPositionID === gekozen.etoroPositionID && (t.etoroOmgeving ?? 'real') === omg)
      : undefined)
    ?? gekozen;
}

export function groepeerCopies(invoer: {
  trades: readonly PortfolioTrade[];
  herkomst: readonly CopyHerkomst[];
  livePrijzen: Record<string, number>;
  omgeving: 'real' | 'demo';
  feed: readonly FeedItem[];
  factorVan: (symbool: string) => number;
}): TraderGroep[] {
  const perPositie = new Map<number, CopyHerkomst>();
  for (const h of invoer.herkomst) {
    if (h.omgeving === invoer.omgeving && isGetal(h.etoroPositionID)) perPositie.set(h.etoroPositionID, h);
  }
  const groepen = new Map<string, { open: CopyRegel[]; gesloten: CopyRegel[] }>();
  for (const t of invoer.trades) {
    if (t.bron !== 'etoro' || (t.etoroOmgeving ?? 'real') !== invoer.omgeving || !isGetal(t.etoroPositionID)) continue;
    const h = perPositie.get(t.etoroPositionID);
    if (!h) continue;
    const sleutel = h.username.toLowerCase();
    const groep = groepen.get(sleutel) ?? { open: [], gesloten: [] };
    const r = regel(t, h, invoer.livePrijzen[t.symbool], traderEntryVoor(h, invoer.feed, invoer.factorVan));
    (t.status === 'open' ? groep.open : groep.gesloten).push(r);
    groepen.set(sleutel, groep);
  }
  const uit: TraderGroep[] = [];
  for (const { open, gesloten } of groepen.values()) {
    const username = (open[0] ?? gesloten[0]).herkomst.username;
    gesloten.sort((a, b) => (b.trade.slotTijd ?? 0) - (a.trade.slotTijd ?? 0));
    const o = totaal(open);
    const g = totaal(gesloten);
    uit.push({ username, open, gesloten, openUsd: o.usd, openPct: o.pct, geslotenUsd: g.usd, geslotenPct: g.pct });
  }
  // Wie nu open copies heeft eerst, daarna de rest; binnen elk op naam.
  return uit.sort((a, b) => (b.open.length > 0 ? 1 : 0) - (a.open.length > 0 ? 1 : 0) || a.username.localeCompare(b.username));
}

export const STANDAARD_MAX_COPIES_PCT = 25;
export const MAX_COPIES_OPTIES = [10, 25, 50, 100] as const;

export interface CopyPlafond {
  grensUsd: number;
  // Het deel van het kapitaal dat nu in copies zit.
  nuPct: number;
  // Met deze nieuwe kopie erbij boven de grens?
  boven: boolean;
}

// Null zonder kapitaal: een plafond op een verzonnen noemer is geen plafond.
export function copyPlafond(invoer: { copiesUsd: number; kapitaal: number | null; maxPct: number; extraUsd?: number }): CopyPlafond | null {
  const { copiesUsd, kapitaal, maxPct } = invoer;
  if (!isGetal(kapitaal) || kapitaal <= 0 || !isGetal(maxPct) || maxPct <= 0) return null;
  const grensUsd = (kapitaal * maxPct) / 100;
  const na = Math.max(0, copiesUsd) + Math.max(0, invoer.extraUsd ?? 0);
  return { grensUsd, nuPct: (Math.max(0, copiesUsd) / kapitaal) * 100, boven: na > grensUsd + 0.005 };
}
