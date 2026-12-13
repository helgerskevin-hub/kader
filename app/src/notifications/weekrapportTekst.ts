// De tekst van het weekrapport (notifications/weekrapport.ts), puur zodat de self-check onderaan
// los draait: `npx tsx src/notifications/weekrapportTekst.ts` vanuit app/.

import type { PortfolioTrade } from '../state/portfolioTypes';
import { behaaldeRR } from '../state/statistieken';
import { beoordeelTrade } from '../state/discipline';
import { nettoR, type GelogdSignaal } from '../engine/signaalLog';
import { fmtR } from '../engine/format';

const DAG_MS = 24 * 60 * 60 * 1000;

// De maandag 00:00 van de week waarin `ms` valt, in lokale tijd. Dient als sleutel: per week één
// rapport, ook als de taak die zondag vaker draait.
export function weekSleutel(ms: number): string {
  const d = new Date(ms);
  const sindsMaandag = (d.getDay() + 6) % 7;
  const maandag = new Date(d.getFullYear(), d.getMonth(), d.getDate() - sindsMaandag);
  return `${maandag.getFullYear()}-${maandag.getMonth() + 1}-${maandag.getDate()}`;
}

export function bouwWeekrapport(trades: PortfolioTrade[], signalen: GelogdSignaal[], nu: number): string | null {
  const grens = nu - 7 * DAG_MS;
  const gesloten = trades.filter(t => t.status !== 'open' && typeof t.slotTijd === 'number' && t.slotTijd >= grens);
  const sigAf = signalen.filter(s => s.uitkomst !== 'open' && typeof s.uitkomstTijd === 'number' && s.uitkomstTijd >= grens);
  if (gesloten.length === 0 && sigAf.length === 0) return null;

  const delen: string[] = [];
  if (gesloten.length > 0) {
    const r = gesloten.map(behaaldeRR).filter((x): x is number => x !== null);
    const oordelen = gesloten.map(beoordeelTrade).filter(o => o.beoordeeld);
    const gevolgd = oordelen.filter(o => o.afwijking === null).length;
    const aantal = gesloten.length === 1 ? '1 gesloten trade' : `${gesloten.length} gesloten trades`;
    let zin = r.length > 0 ? `Je trades: ${fmtR(r.reduce((a, b) => a + b, 0), 1)} uit ${aantal}.` : `Je sloot ${aantal}.`;
    if (oordelen.length > 0) zin += ` Je volgde je plan bij ${gevolgd} van de ${oordelen.length}.`;
    delen.push(zin);
  }
  if (sigAf.length > 0) {
    // Na kosten, net als Signaalresultaat. Geen koopadvies: het trackrecord van de score.
    const gem = sigAf.reduce((s, x) => s + (nettoR(x) ?? 0), 0) / sigAf.length;
    delen.push(`Trackrecord van de score: ${sigAf.length} afgesloten, gemiddeld ${fmtR(gem)} na kosten.`);
  }
  return delen.join(' ');
}
