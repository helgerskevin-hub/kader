import { Candle, Opportunity, Trade } from './types';
import { haalData, haalCoingeckoMarkten } from './marketData';
import { STANDAARD_UNIVERSUM, KLIMAAT_UNIVERSUM, scoorCandles, splitsLopendeDag } from './analyzer';

const KLIMAAT_SET = new Set<string>(KLIMAAT_UNIVERSUM);
import { infoVoor } from './coinInfo';
import { StopLossLimiet, EtoroNiveaus, etoroNiveaus } from './etoroLimieten';
import { bepaalKlimaat, Marktklimaat } from './marktklimaat';
import { momentumIngredienten, momentumScore, momentumRedenen, radarNiveaus, RADAR_DREMPEL } from './momentum';

// Cryptos die verhandelbaar zijn op eToro (NL/EU). Controleer etoro.com voor updates.
//
// Dit is bewust een andere lijst dan STANDAARD_UNIVERSUM in analyzer.ts. Die twee beantwoorden
// verschillende vragen: hier staat "wat mag je op eToro aanhouden", daar staat "wat kunnen wij op
// Binance analyseren". TON hoort hier wel en daar niet (geen Binance-USDT-paar). Knoop ze niet
// weer aan elkaar: etoro.ts gebruikt deze set om bij een import te bepalen of een positie crypto
// is, en dan zou een TON-positie stilzwijgend als "geen crypto" worden overgeslagen.
// STANDAARD_UNIVERSUM moet een deelverzameling van deze lijst zijn; scripts/check-universum.mjs
// bewaakt dat.
//
// Acht coins hier voert eToro onder een andere naam of in een andere eenheid (SHIB, PEPE, BONK en
// FLOKI per miljoen munten, MATIC/FTM/MKR/RNDR onder POL/S/SKY/RENDER); zie engine/etoroSymbolen.ts.
export const ETORO_TRADABLE = new Set([
  'BTC', 'ETH', 'XRP', 'LTC', 'BCH', 'ETC',
  'ADA', 'SOL', 'DOT', 'AVAX', 'ATOM', 'BNB', 'TRX', 'XLM',
  'ALGO', 'VET', 'HBAR', 'XTZ', 'NEAR', 'FTM', 'ICP', 'FLOW',
  'APT', 'SUI', 'TON', 'INJ', 'SEI',
  'MATIC', 'OP', 'ARB',
  'LINK', 'UNI', 'AAVE', 'COMP', 'MKR', 'SNX', 'YFI', 'CRV', 'SUSHI',
  '1INCH', 'ZRX', 'GRT', 'ENJ', 'MANA', 'SAND',
  'AXS', 'CHZ', 'GALA', 'IMX',
  'DOGE', 'SHIB', 'PEPE',
  'FET', 'RNDR',
  'FIL', 'THETA', 'BAT',
  'TIA',
  // Erbij op 12 nov 2026, zie STANDAARD_UNIVERSUM in analyzer.ts.
  'NEO', 'CELR', 'ANKR', 'CVC', 'BAND', 'STX', 'KAVA', 'OGN', 'BNT', 'COTI', 'CTSI', 'KNC',
  'ZEN', 'JST', 'RSR', 'TRB', 'RUNE', 'KSM', 'UMA', 'SKL', 'CELO', 'CAKE', 'SUPER', 'AR',
  'LPT', 'C98', 'QNT', 'RAY', 'GNO', 'DYDX', 'ILV', 'ENS', 'QI', 'JASMY', 'AMP', 'BICO',
  'ACH', 'API3', 'APE', 'LDO', 'OSMO', 'LQTY', 'PENDLE', 'JTO', 'JUP', 'PYTH', 'STRK', 'AXL',
  'METIS', 'ETHFI', 'ENA', 'W', 'TAO', 'ZK', 'ZRO', 'EIGEN', 'COW', 'ORCA', 'ME', 'PENGU',
  'KAITO', 'ONDO', 'VIRTUAL', 'SYRUP', 'KMNO', 'SXT', 'A', 'NEWT', 'AVNT', '0G', 'MORPHO', 'EUL',
  'KITE', 'MET', 'GRAM', 'AERO',
  'ASTER', 'BERA', 'BONK', 'FLOKI', 'HYPE', 'NIGHT', 'NOT', 'PLUME', 'PNUT', 'PUMP', 'TRUMP', 'WIF', 'WLD', 'WLFI', 'XPL',
]);

// De Kansen-scan is een momentum-radar over hetzelfde universum als de Markt: welke coins staan
// vlak onder hun 90-dagen-high? Het is een volglijst, geen koopsignaal: meting M (zie momentum.ts
// en docs/metingen.md) liet zien dat de keuze van de coin na eToro's kosten niet aantoonbaar beter
// is dan willekeurig. Score, drempel en plan komen uit engine/momentum.ts; hier staat alleen het
// ophalen en het samenvoegen tot een lijst.

// Minder coins dan dit op de radar = de radar geldt als leeg. Bewust 1 en niet hoger: de drempel
// van 70 is als lijst gemeten, ook op de dagen met maar één of twee coins erop. Aanvullen tot een
// vast aantal zou coins onder de drempel ertussen zetten die nooit als radar gemeten zijn, en de
// lijst mooier laten lijken dan de markt is.
export const RADAR_MIN = 1;

// Zonder radar laten we de sterkste paar coins zien, zodat het scherm uitlegt waarom het leeg is
// in plaats van niets te tonen.
const LEGE_RADAR_TOON = 3;

// Aantal punten in de sparkline op de kaart.
export const SPARKLINE_DAGEN = 30;

// ponytail: zelfde blokgrootte als analyzer.ts, zie de comment daar.
const GELIJKTIJDIG = 6;

export const DAG_MS = 86_400_000;

/**
 * Het plan zoals het bij eToro te zetten is. eToro accepteert Kaders stop niet altijd (bij BTC
 * minimaal 10% onder de entry); schuift de stop op, dan zakt de R/R mee. Eén functie voor kaart,
 * carrousel en detailscherm, zodat die nooit uit elkaar lopen. Zonder limiet blijft het plan van
 * Kader staan; zonder plan null.
 */
export function etoroPlan(
  kans: Pick<Opportunity, 'niveaus'>,
  limiet: StopLossLimiet | null,
): EtoroNiveaus | null {
  const plan = kans.niveaus;
  return plan ? etoroNiveaus(plan.entry, plan.stopLoss, plan.takeProfit, limiet) : null;
}

// Hoogste momentumscore eerst. Die is afgerond, dus bij gelijkspel wint wie dichter bij zijn top
// staat, en daarna de hogere technische score.
export function vergelijkKansen(a: Opportunity, b: Opportunity): number {
  if (b.momentumScore !== a.momentumScore) return b.momentumScore - a.momentumScore;
  const afstandA = a.ingredienten.afstandHigh90d ?? -Infinity;
  const afstandB = b.ingredienten.afstandHigh90d ?? -Infinity;
  if (afstandB !== afstandA) return afstandB - afstandA;
  return b.trade.score - a.trade.score;
}

/**
 * Van alle gescoorde coins naar de lijst voor het scherm. Staan er genoeg op de radar, dan zijn
 * dat precies de coins met momentumScore >= RADAR_DREMPEL. Anders is `radarLeeg` true en komen de
 * LEGE_RADAR_TOON hoogste scores terug, zodat het scherm kan laten zien hoe ver de rest eraf zit.
 */
export function bouwRadar(alle: Opportunity[]): { kansen: Opportunity[]; radarLeeg: boolean } {
  const gesorteerd = [...alle].sort(vergelijkKansen);
  const opRadar = gesorteerd.filter(k => k.momentumScore >= RADAR_DREMPEL);
  if (opRadar.length >= RADAR_MIN) return { kansen: opRadar, radarLeeg: false };
  return { kansen: gesorteerd.slice(0, LEGE_RADAR_TOON), radarLeeg: true };
}

/**
 * BTC-slotkoersen op dezelfde dagen als `candles`, zoals momentumIngredienten ze verwacht. Hebben
 * beide reeksen een `tijd`, dan op kalenderdag uitgelijnd (net als btcUitgelijnd in de backtest);
 * een dag zonder BTC-koers wordt NaN en levert dan geen relatieve sterkte op. Zonder tijd vallen
 * we terug op het laatste element: dan hoort de laatste candle bij de laatste BTC-candle.
 */
export function btcUitgelijnd(candles: Candle[], btc: Candle[]): number[] {
  const dag = (t: number) => Math.floor(t / DAG_MS);
  if (candles.every(c => c.tijd !== undefined) && btc.every(c => c.tijd !== undefined)) {
    const perDag = new Map<number, number>();
    for (const c of btc) perDag.set(dag(c.tijd!), c.close);
    return candles.map(c => perDag.get(dag(c.tijd!)) ?? NaN);
  }
  const closes = btc.map(c => c.close);
  const tekort = candles.length - closes.length;
  return tekort > 0 ? [...Array<number>(tekort).fill(NaN), ...closes] : closes.slice(-candles.length);
}

/**
 * Eén coin naar een kans, zonder netwerk. `candles` zijn afgesloten dagen (zie splitsLopendeDag);
 * score, ingrediënten en ATR komen daaruit. `prijsNu` is de koers waarmee het plan rekent; zonder
 * (de backtest, of een reeks zonder lopende dag) is dat het laatste slot. Null als er te weinig
 * dagcandles zijn voor de 90-dagen-high of scoorCandles niets geeft: zo'n coin kan niet op de radar.
 */
export function maakKans(
  symbool: string,
  candles: Candle[],
  bron: string,
  btcCloses: number[] | undefined,
  info?: { naam?: string; marktcap?: number },
  prijsNu?: number | null,
): Opportunity | null {
  if (candles.length < 90) return null;
  // minRR: 0, want de niveaus van de Markt tellen hier niet; het plan komt uit radarNiveaus.
  const trade: Trade | null = scoorCandles(symbool, candles, bron, { minRR: 0 });
  if (!trade) return null;
  const prijs = prijsNu && prijsNu > 0 ? prijsNu : trade.prijs;
  const ingredienten = momentumIngredienten(candles, btcCloses);
  // De grafiek eindigt op de koers van nu, zodat de stip overeenkomt met de prijs op de kaart.
  const slotkoersen = candles.map(c => c.close);
  const sparkline = prijs !== trade.prijs
    ? [...slotkoersen.slice(-(SPARKLINE_DAGEN - 1)), prijs]
    : slotkoersen.slice(-SPARKLINE_DAGEN);
  return {
    symbool,
    naam: info?.naam || infoVoor(symbool).naam,
    marktcap: info?.marktcap ?? null,
    prijs,
    vandaagPct: prijs !== trade.prijs && trade.prijs > 0 ? (prijs / trade.prijs - 1) * 100 : null,
    momentumScore: momentumScore(ingredienten),
    ingredienten,
    redenen: momentumRedenen(ingredienten),
    sparkline,
    niveaus: radarNiveaus(prijs, trade.atr),
    trade,
  };
}

export interface KansenUitkomst {
  kansen: Opportunity[];
  // True als er te weinig coins op de radar staan; `kansen` zijn dan de sterkste paar.
  radarLeeg: boolean;
  // Van hoeveel coins er bruikbare dagcandles waren.
  gescand: number;
  // Het klimaat uit bepaalKlimaat, de functie van Markt, maar op de afgesloten dagen: Markt rekent
  // met de lopende dag erbij, dus rond een omslag kunnen de twee een dag verschillen. Null bij te
  // weinig historie of zonder BTC. De meting van het plan gold bij een gunstig klimaat; het scherm zegt
  // het erbij als dat nu anders is.
  klimaat: Marktklimaat | null;
}

// Naam en marktcap uit CoinGecko, puur als aanvulling. Faalt het, dan gaat de scan door met de
// namen uit coinInfo.ts en zonder marktcap. Bij dubbele tickers wint de grootste (de lijst staat
// op marktcap, dus de eerste).
async function haalMarktInfo(): Promise<Map<string, { naam?: string; marktcap?: number }>> {
  const info = new Map<string, { naam?: string; marktcap?: number }>();
  try {
    for (const c of await haalCoingeckoMarkten()) {
      const sym = ((c['symbol'] as string) ?? '').toUpperCase();
      if (!sym || info.has(sym)) continue;
      const mcap = c['market_cap'];
      info.set(sym, {
        naam: typeof c['name'] === 'string' ? c['name'] : undefined,
        marktcap: typeof mcap === 'number' && mcap > 0 ? mcap : undefined,
      });
    }
  } catch {
    // Geen aanvulling, verder niets aan de hand.
  }
  return info;
}

async function haalDagcandles(symbool: string): Promise<Candle[] | null> {
  try {
    const res = await haalData(symbool);
    // Alleen Binance: de CoinGecko-fallback levert vier-uurs candles (zie marketData.ts), en dan
    // zou "90 dagen" hier 15 dagen betekenen. Liever geen coin dan een verkeerd gemeten coin.
    return res && res.bron === 'Binance' ? res.candles : null;
  } catch {
    return null;
  }
}

export async function zoekKansen(
  onProgress?: (gescand: number, totaal: number) => void,
  // Na elk blok de radar tot nu toe, al gesorteerd zoals de eindlijst. Eerlijk omdat elke kans per
  // coin definitief is (alleen de eigen candles tellen) en omdat een coin die de radar haalt ook
  // in de eindlijst staat: de tussenstand is altijd een deelverzameling van de uitkomst, in
  // dezelfde volgorde. Een kaart die landt kan dus nog schuiven, maar verdwijnt niet meer. Alleen
  // radar-coins: of de radar leeg blijft (en welke drie dan komen) weet je pas aan het eind, dus
  // die lijst komt uitsluitend via de returnwaarde.
  onTussenstand?: (kansen: Opportunity[]) => void,
): Promise<KansenUitkomst> {
  const universum = STANDAARD_UNIVERSUM;
  const nu = Date.now();
  const [btcRuw, marktInfo] = await Promise.all([haalDagcandles('BTC'), haalMarktInfo()]);
  const btc = btcRuw ? splitsLopendeDag(btcRuw, nu) : null;

  const alle: Opportunity[] = [];
  // De afgesloten dagen van elke coin, voor de marktbreedte in het klimaat. Zelfde candles als de
  // scan, dus geen extra requests.
  const geslotenReeksen: Candle[][] = [];
  let klaar = 0;
  let gescand = 0;
  for (let i = 0; i < universum.length; i += GELIJKTIJDIG) {
    const blok = universum.slice(i, i + GELIJKTIJDIG);
    const uitkomsten = await Promise.all(
      blok.map(async sym => {
        // BTC hebben we al; niet nog een keer ophalen.
        const ruw = sym === 'BTC' ? btcRuw : await haalDagcandles(sym);
        onProgress?.(++klaar, universum.length);
        if (!ruw) return null;
        gescand++;
        const { gesloten, prijsNu } = splitsLopendeDag(ruw, nu);
        // Alleen de coins van KLIMAAT_UNIVERSUM, net als op Markt: het klimaat is op die 57 gemeten.
        if (KLIMAAT_SET.has(sym)) geslotenReeksen.push(gesloten);
        // BTC tegen zichzelf is altijd 0 en zegt niets; zonder BTC-reeks blijft rsBtc30d null.
        const btcCloses = btc && sym !== 'BTC' ? btcUitgelijnd(gesloten, btc.gesloten) : undefined;
        return maakKans(sym, gesloten, 'Binance', btcCloses, marktInfo.get(sym), prijsNu);
      }),
    );
    for (const k of uitkomsten) if (k) alle.push(k);
    if (onTussenstand) {
      // Een fout in de weergave mag de scan zelf nooit laten mislukken.
      try {
        onTussenstand(alle.filter(k => k.momentumScore >= RADAR_DREMPEL).sort(vergelijkKansen));
      } catch {
        // Alleen de tussenstand valt weg.
      }
    }
  }

  if (gescand === 0) throw new Error('Geen marktdata ontvangen van Binance');
  const klimaat = btc ? bepaalKlimaat(btc.gesloten, geslotenReeksen) : null;
  return { ...bouwRadar(alle), gescand, klimaat };
}
