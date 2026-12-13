import { Trade } from './types';
import { fmtRR } from './format';
import { HIGH_CONVICTION_SCORE, HIGH_CONVICTION_VOLUME_MIN, LABEL_STERK_BEWEZEN } from './drempels';
import { MIN_RISK_REWARD } from './analyzer';

// De vier eisen achter het BEVESTIGD-keurmerk, los van elkaar leesbaar. High conviction bestaat
// niet meer als eigen label: het is nu STERK KOOP plus dit keurmerk, en deze lijst laat zien welke
// van de vier eisen meedoen. Bewust puur, geen React, zodat de kop hieronder te toetsen is.
export interface Bevestiging {
  naam: 'Trend' | 'MACD' | 'Volume' | 'R/R';
  waarde: string;
  ok: boolean;
}

export interface BevestigingenUitkomst {
  lijst: Bevestiging[];
  aantal: number;
  kop: string;
  bevestigd: boolean;
}

// Afronden op één decimaal, zoals de rest van de kaart, behalve als een waarde die de eis niet
// haalt daardoor precies op de grens uitkomt: 1.27x wordt anders "1,3x" met een kruis ernaast,
// terwijl er bij de grens 1,3x staat. Dan naar beneden. Alleen in dat geval, anders zegt het
// raster "1 : 1.4" onder een kaart die "1 : 1.5" toont.
function eenDecimaal(waarde: number, ok: boolean, grens: number): number {
  const afgerond = Math.round(waarde * 10) / 10;
  return !ok && afgerond >= grens ? Math.floor(waarde * 10) / 10 : afgerond;
}

// `rr` en `haaltRr` komen van de kaart en niet uit de trade: schuift eToro de stop op, dan zakt de
// R/R mee en is dat de waarde die je werkelijk krijgt (zie haaltRr in TradeCard).
export function bevestigingen(
  trade: Pick<Trade, 'ema20' | 'ema50' | 'macdBullish' | 'volumeRatio' | 'score' | 'highConviction' | 'voldoetAanRR' | 'signaal'>,
  rr: number,
  haaltRr: boolean,
): BevestigingenUitkomst {
  const trendOp = trade.ema20 > trade.ema50;
  const volumeOk = trade.volumeRatio >= HIGH_CONVICTION_VOLUME_MIN;
  const lijst: Bevestiging[] = [
    { naam: 'Trend', waarde: trendOp ? 'Op' : 'Neer', ok: trendOp },
    { naam: 'MACD', waarde: trade.macdBullish ? 'Bullish' : 'Bearish', ok: trade.macdBullish },
    {
      naam: 'Volume',
      waarde: `${eenDecimaal(trade.volumeRatio, volumeOk, HIGH_CONVICTION_VOLUME_MIN).toFixed(1).replace('.', ',')}x`,
      ok: volumeOk,
    },
    { naam: 'R/R', waarde: fmtRR(eenDecimaal(rr, haaltRr, MIN_RISK_REWARD)), ok: haaltRr },
  ];
  const aantal = lijst.filter(b => b.ok).length;
  const bevestigd = trade.highConviction && haaltRr;

  let kop: string;
  if (!LABEL_STERK_BEWEZEN) {
    // BEVESTIGD heeft zijn lat niet gehaald (meting N), dus de kop belooft niets: hij telt alleen
    // hoeveel van de vier indicatoren meestaan. Geen "marktklimaat werkt niet mee" als verklaring
    // voor een keurmerk dat er sowieso niet is.
    const missend = lijst.filter(b => !b.ok).map(b => b.naam.toUpperCase()).join(', ');
    kop = aantal < 4 ? `${aantal} VAN 4 · MIST: ${missend}` : '4 VAN 4';
  } else if (bevestigd) {
    kop = '4 VAN 4 BEVESTIGD';
  } else if (aantal < 4) {
    const missend = lijst.filter(b => !b.ok).map(b => b.naam.toUpperCase()).join(', ');
    kop = `${aantal} VAN 4 · MIST: ${missend}`;
  } else if (trade.score < HIGH_CONVICTION_SCORE) {
    kop = `4 VAN 4 · SCORE ONDER ${HIGH_CONVICTION_SCORE}`;
  } else if (!trade.voldoetAanRR) {
    // De R/R hierboven is die van de kaart, en die kan door eToro's stopgrens hoger uitvallen dan
    // die van Kader zelf. High conviction kijkt naar Kaders eigen R/R.
    kop = `4 VAN 4 · R/R VAN KADER ONDER ${fmtRR(MIN_RISK_REWARD)}`;
  } else if (trade.signaal !== 'KOOP') {
    // Score en R/R halen het en toch geen koopsignaal: dat doet alleen het marktklimaat (zie
    // analyseerMarkt, dat bij een ongunstig klimaat elk KOOP terugzet naar WATCH).
    kop = '4 VAN 4 · MARKTKLIMAAT WERKT NIET MEE';
  } else {
    kop = '4 VAN 4 · NIET BEVESTIGD';
  }

  return { lijst, aantal, kop, bevestigd };
}
