import { Candle } from './types';
import { ema as berekenEma } from './indicators';

// Relatieve sterkte: hoeveel beter (of slechter) een coin het doet dan BTC over dezelfde periode.
//
// Waarom dit bestaat: de gewone score in analyzer.ts is een momentumprofiel en dat zegt in een
// dalende markt bijna niets, want dan daalt alles en scoort alles laag. Wat dan wél informatie is,
// is wie er mínder hard daalt dan BTC. Dat is geen koopsignaal, het is een watchlist: de coins die
// standhouden tijdens de daling zijn doorgaans de leiders van de volgende opgaande fase.
//
// Bewust geen onderdeel van de 0-100 score. Die score is met de backtest gekalibreerd; er een
// ongemeten component in mengen zou alle gemeten drempels in drempels.ts stilzwijgend verschuiven.

export const RS_PERIODE = 30;

const EMA_LANG = 50;
const MIN_CANDLES = EMA_LANG + 5;

export interface RelatieveSterkte {
  symbool: string;
  prijs: number;
  // Rendement van de coin zelf over de periode, in procenten.
  rendement: number;
  // Verschil met BTC over diezelfde periode, in procentpunten. Positief = houdt beter stand.
  versusBtc: number;
  // Staat de coin boven zijn eigen 50-daags EMA? In een dalende markt is dat zeldzaam en dus
  // veelzeggend. null als er te weinig historie is.
  bovenEma50: boolean | null;
}

function rendementOver(candles: Candle[], periode: number): number | null {
  if (candles.length < periode + 1) return null;
  const nu = candles[candles.length - 1].close;
  const toen = candles[candles.length - 1 - periode].close;
  if (!(toen > 0) || !(nu > 0)) return null;
  return ((nu - toen) / toen) * 100;
}

function bovenEigenEma50(candles: Candle[]): boolean | null {
  if (candles.length < MIN_CANDLES) return null;
  const close = candles.map(c => c.close);
  const ema50 = berekenEma(close, EMA_LANG);
  return close[close.length - 1] > ema50[ema50.length - 1];
}

/**
 * Rangschikt het universum op prestatie ten opzichte van BTC, sterkste eerst.
 *
 * Geeft een lege lijst terug als BTC zelf ontbreekt of te weinig historie heeft: zonder ijkpunt is
 * "relatief" een leeg woord, en een verzonnen rangschikking is erger dan geen rangschikking.
 */
export function berekenRelatieveSterkte(
  reeksen: { symbool: string; candles: Candle[] }[],
  periode: number = RS_PERIODE,
): RelatieveSterkte[] {
  const btc = reeksen.find(r => r.symbool === 'BTC');
  if (!btc) return [];
  const btcRendement = rendementOver(btc.candles, periode);
  if (btcRendement === null) return [];

  const uit: RelatieveSterkte[] = [];
  for (const { symbool, candles } of reeksen) {
    if (symbool === 'BTC') continue;
    const rendement = rendementOver(candles, periode);
    if (rendement === null) continue;
    uit.push({
      symbool,
      prijs: candles[candles.length - 1].close,
      rendement,
      versusBtc: rendement - btcRendement,
      bovenEma50: bovenEigenEma50(candles),
    });
  }

  uit.sort((a, b) => b.versusBtc - a.versusBtc);
  return uit;
}

// Wat het cijfer betekent voor een INSTAP, gemeten in meting H van de backtest (2 sep 2026, negen
// jaar, 3251 trades). De verwachting was dat voorlopers het beter zouden doen; het tegendeel bleek
// waar en de helling loopt monotoon:
//
//   rs < -20%      +0,775 R      rs 0 tot +10%    -0,146 R
//   -20 tot -10%   +0,406 R      +10 tot +25%     -0,146 R
//   -10 tot 0%     +0,132 R      +25 tot +50%     -0,122 R
//
// Zonder de marktpoort houdt het ook stand: "zwakker dan BTC" geeft +0,168 over 1879 trades,
// "sterker dan BTC" -0,032 over 1862. Te lezen als: een koopsignaal eist al een opwaartse trend en
// bullish MACD, dus een coin die daarbovenop veel harder steeg dan BTC heeft het makkelijke deel
// gehad. Dezelfde coin die juist achterbleef is een terugval binnen een opgaande trend.
//
// LET OP (nov 2026): meting M en N keken naar hetzelfde met kosten erbij en tegen de andere coins op
// dezelfde dag. Het voordeel van achterblijvers bleek een markteffect: die signalen vielen op dagen
// dat alles steeg. De uitleg bij het cijfer beweert daarom niets meer over wat beter presteert.
//
// Dit oordeel is puur informatief. Het telt niet mee in de 0-100 score en filtert niets weg: die
// score is met de backtest gekalibreerd en er een component in mengen verschuift stilzwijgend alle
// drempels in drempels.ts. Zie de openstaande keuze in TODO.md.
export type RsOordeel = 'achterblijver' | 'gelijk' | 'voorloper';

// Grenzen uit de emmers hierboven: vanaf -10pp kantelt het gemiddelde duidelijk naar positief,
// vanaf +25pp is het al twee emmers lang negatief. Daartussen zegt het cijfer weinig.
export const RS_ACHTERBLIJVER_PP = -10;
export const RS_VOORLOPER_PP = 25;

export function oordeelRs(versusBtc: number): RsOordeel {
  if (!isFinite(versusBtc)) return 'gelijk';
  if (versusBtc <= RS_ACHTERBLIJVER_PP) return 'achterblijver';
  if (versusBtc >= RS_VOORLOPER_PP) return 'voorloper';
  return 'gelijk';
}

/** Eén regel uitleg bij het cijfer, of leeg als er niets bijzonders aan de hand is. */
export function rsUitleg(versusBtc: number): string {
  switch (oordeelRs(versusBtc)) {
    case 'achterblijver':
      return `Deze coin bleef ${Math.abs(versusBtc).toFixed(0)}% achter op bitcoin in 30 dagen. Dit weegt niet mee in de score.`;
    case 'voorloper':
      return `Deze coin liep ${versusBtc.toFixed(0)}% voor op bitcoin in 30 dagen. Dit weegt niet mee in de score.`;
    default:
      return '';
  }
}

// De keuze die de gebruiker onder Filters maakt. 'alle' is de standaard en verandert niets.
export type RsFilter = 'alle' | 'geenVoorlopers' | 'achterblijvers';

/**
 * Laat dit filter deze coin door?
 *
 * Een coin zonder cijfer (te weinig historie, of BTC zelf niet opgehaald) valt NOOIT weg. Zonder
 * cijfer valt er niets te oordelen, en iets wegfilteren op basis van onbekend is erger dan het
 * laten staan: de gebruiker zou een coin missen zonder te weten waarom.
 */
export function magDoorRsFilter(filter: RsFilter, versusBtc: number | undefined): boolean {
  if (filter === 'alle' || versusBtc === undefined || !isFinite(versusBtc)) return true;
  if (filter === 'geenVoorlopers') return versusBtc < RS_VOORLOPER_PP;
  return versusBtc <= RS_ACHTERBLIJVER_PP;
}
