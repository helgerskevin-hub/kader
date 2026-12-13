import { Candle } from './types';
import type { IntradayId } from './grafiekBereik';

const BINANCE_BASES = [
  'https://api.binance.com',
  'https://data-api.binance.vision',
  'https://api1.binance.com',
  'https://api.binance.us',
];

const COINGECKO_BASE = 'https://api.coingecko.com/api/v3';

export const COINGECKO_IDS: Record<string, string> = {
  BTC: 'bitcoin', ETH: 'ethereum', SOL: 'solana', BNB: 'binancecoin',
  XRP: 'ripple', ADA: 'cardano', AVAX: 'avalanche-2', DOGE: 'dogecoin',
  LINK: 'chainlink', DOT: 'polkadot', MATIC: 'matic-network',
  LTC: 'litecoin', ATOM: 'cosmos', NEAR: 'near', ARB: 'arbitrum',
  OP: 'optimism', INJ: 'injective-protocol', SUI: 'sui',
  APT: 'aptos', TIA: 'celestia', RNDR: 'render-token',
  FET: 'fetch-ai', SEI: 'sei-network', AAVE: 'aave',
};

const EMA_LANG = 50;
const HTTP_TIMEOUT = 15_000;
const HEADERS = { 'Accept': 'application/json' };

// eToro en CoinGecko kennen deze coins nog onder hun oude ticker; Binance niet.
const BINANCE_ALIAS: Record<string, string> = {
  MATIC: 'POL', RNDR: 'RENDER', FTM: 'S', MKR: 'SKY',
};
const pairVoor = (symbool: string) => `${BINANCE_ALIAS[symbool] ?? symbool}USDT`;

async function httpGet<T = unknown>(url: string, params?: Record<string, string>): Promise<T | null> {
  try {
    const fullUrl = params ? `${url}?${new URLSearchParams(params)}` : url;
    const res = await Promise.race([
      fetch(fullUrl, { headers: HEADERS }),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), HTTP_TIMEOUT)),
    ]) as Response;
    // await zodat een afgewezen JSON-parse (rate-limit HTML, afgekapte body) in de catch valt
    // i.p.v. dat httpGet reject; het T | null-contract moet altijd gelden.
    if (res.ok) return await res.json() as T;
    return null;
  } catch {
    return null;
  }
}

// Een candle waar de indicatoren en de niveaus op mogen rekenen: alle koersen eindig en boven nul,
// het volume eindig en niet negatief (nul mag: CoinGecko levert geen volume), de high niet onder de
// open, close of low, de low niet boven de open of close, en een eventuele tijd eindig. Alles anders
// valt weg, want zo'n koers zou stil een entry, stop of doel met onzin-bedragen worden.
export function geldigeCandle(c: Candle): boolean {
  return [c.open, c.high, c.low, c.close].every(x => Number.isFinite(x) && x > 0)
    && Number.isFinite(c.volume) && c.volume >= 0
    && c.high >= Math.max(c.open, c.close, c.low)
    && c.low <= Math.min(c.open, c.close)
    && (c.tijd === undefined || Number.isFinite(c.tijd));
}

// Afgekeurde rijen vallen weg (een gat in de reeks en soms een eerdere terugval op CoinGecko zijn
// bekende gevolgen), maar niet stil: een waarschuwing per ophaalactie met route en aantal.
function meldAfgekeurd(route: string, aantal: number): void {
  if (aantal > 0) console.warn(`marketData: ${aantal} kapotte candle(s) afgekeurd bij ${route}`);
}

export function parseBinanceKlines(data: unknown[][]): Candle[] {
  return data.map(row => ({
    open: parseFloat(row[1] as string),
    high: parseFloat(row[2] as string),
    low: parseFloat(row[3] as string),
    close: parseFloat(row[4] as string),
    volume: parseFloat(row[5] as string),
    tijd: Number(row[0]),
  })).filter(geldigeCandle);
}

// CoinGecko /ohlc: rijen van [tijd, open, high, low, close]. Geen volume, dus volume 0.
export function parseCoingeckoOhlc(data: number[][]): Candle[] {
  return data.map(row => ({
    open: row[1], high: row[2], low: row[3], close: row[4], volume: 0, tijd: row[0],
  })).filter(geldigeCandle);
}

// CoinGecko /market_chart: punten van [tijd, prijs]. Open, high, low en close krijgen dezelfde waarde.
export function parseCoingeckoMarktChart(punten: [number, number][]): Candle[] {
  return punten
    .filter(p => Array.isArray(p) && typeof p[0] === 'number' && typeof p[1] === 'number')
    .map(([tijd, prijs]) => ({ open: prijs, high: prijs, low: prijs, close: prijs, volume: 0, tijd }))
    .filter(geldigeCandle);
}

export async function haalBinanceKlines(
  symbool: string,
  interval = '1d',
  limit = 200,
  // Minder candles dan dit telt als mislukt. Standaard genoeg voor de EMA50 van de analyse.
  minimum = EMA_LANG + 1,
): Promise<Candle[] | null> {
  const pair = pairVoor(symbool);
  for (const base of BINANCE_BASES) {
    const data = await httpGet<unknown[][]>(`${base}/api/v3/klines`, {
      symbol: pair, interval, limit: String(limit),
    });
    if (Array.isArray(data) && data.length >= minimum) {
      const candles = parseBinanceKlines(data);
      meldAfgekeurd('Binance', data.length - candles.length);
      if (candles.length >= minimum) return candles;
    }
  }
  return null;
}

// ponytail: CoinGecko /ohlc geeft bij days=30 vier-uurs candles, niet dagelijks zoals de
// Binance-tak. Dezelfde RSI/EMA/ATR-periodes draaien op beide, dus op deze fallback zijn
// EMA50-span en ATR (en dus stop/doel) grover en niet 1-op-1 vergelijkbaar met Binance.
// CoinGecko heeft op deze ranges geen dagelijkse granulariteit, dus dit is niet te fixen,
// alleen te labelen ('CoinGecko (fallback)').
export async function haalCoingeckoOhlc(symbool: string, days = 30): Promise<Candle[] | null> {
  const cgId = COINGECKO_IDS[symbool];
  if (!cgId) return null;
  const data = await httpGet<number[][]>(`${COINGECKO_BASE}/coins/${cgId}/ohlc`, {
    vs_currency: 'usd', days: String(days),
  });
  if (!Array.isArray(data) || data.length <= EMA_LANG) return null;
  const candles = parseCoingeckoOhlc(data);
  meldAfgekeurd('CoinGecko ohlc', data.length - candles.length);
  return candles;
}

export async function haalData(symbool: string): Promise<{ candles: Candle[]; bron: string } | null> {
  const binance = await haalBinanceKlines(symbool);
  if (binance && binance.length > EMA_LANG) return { candles: binance, bron: 'Binance' };
  const cg = await haalCoingeckoOhlc(symbool);
  if (cg && cg.length > EMA_LANG) return { candles: cg, bron: 'CoinGecko (fallback)' };
  return null;
}

// Dagsluitingen over een langer venster dan de analyse nodig heeft. haalData geeft 200 candles,
// genoeg voor de indicatoren maar te kort om je resultaat over een jaar af te zetten tegen de koers
// van toen. Eén ophaal per symbool levert alle referentiepunten tegelijk (een dag, een maand, drie,
// zes en twaalf maanden terug), dus wisselen tussen periodes kost daarna niets meer.
//
// Bewust een eigen functie en niet een parameter op haalData: die heeft een contract (meer dan
// EMA_LANG candles, anders null) dat op de indicatoren is afgestemd. Hier is minder historie geen
// fout maar gewoon minder ver terug kunnen kijken, en dat mag de aanroeper zelf afhandelen.
export async function haalDagHistorie(symbool: string, dagen = 400): Promise<Candle[] | null> {
  const limit = Math.min(1000, Math.max(dagen, 1));
  const binance = await haalBinanceKlines(symbool, '1d', limit);
  if (binance && binance.length > 0) return binance;
  return haalCoingeckoMarktChart(symbool, dagen);
}

// Koersverloop binnen een dag of week, alleen voor de grafiek. 24U is 96 kwartiercandles, 7D 168
// uurcandles. Geen indicatoren hierop, dus geen minimum van EMA_LANG. Valt Binance weg, dan geeft
// CoinGecko's /market_chart bij days=1 vijfminutenpunten en bij days=7 uurpunten.
export async function haalIntraday(symbool: string, id: IntradayId): Promise<Candle[] | null> {
  const [interval, limit, dagen] = id === '24U' ? ['15m', 96, 1] as const : ['1h', 168, 7] as const;
  const binance = await haalBinanceKlines(symbool, interval, limit, 2);
  if (binance) return binance;
  const cg = await haalCoingeckoMarktChart(symbool, dagen);
  return cg && cg.length >= 2 ? cg : null;
}

// CoinGecko's /market_chart in plaats van /ohlc: die laatste geeft op een jaar vier-uurs of
// dagelijkse candles afhankelijk van de range, terwijl hier alleen de slotkoers per dag telt.
// /market_chart geeft bij days=365 vanzelf dagpunten en is één veld per punt, dus minder om mis te
// lezen. Alleen de close wordt gevuld; open, high en low zijn hier betekenisloos en krijgen
// dezelfde waarde in plaats van een verzonnen spreiding.
async function haalCoingeckoMarktChart(symbool: string, dagen: number): Promise<Candle[] | null> {
  const cgId = COINGECKO_IDS[symbool];
  if (!cgId) return null;
  const data = await httpGet<{ prices?: [number, number][] }>(
    `${COINGECKO_BASE}/coins/${cgId}/market_chart`,
    { vs_currency: 'usd', days: String(Math.min(365, Math.max(1, dagen))) },
  );
  const punten = data?.prices;
  if (!Array.isArray(punten) || punten.length === 0) return null;
  const candles = parseCoingeckoMarktChart(punten);
  meldAfgekeurd('CoinGecko market_chart', punten.length - candles.length);
  return candles;
}

export async function haalCoingeckoMarkten(perPage = 250): Promise<Record<string, unknown>[]> {
  const data = await httpGet<Record<string, unknown>[]>(
    `${COINGECKO_BASE}/coins/markets`,
    {
      vs_currency: 'usd', order: 'market_cap_desc',
      per_page: String(perPage), page: '1',
      price_change_percentage: '24h,7d,30d',
    },
  );
  return Array.isArray(data) ? data : [];
}

export const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export async function haalLaatstePrijs(symbool: string): Promise<number | null> {
  const pair = pairVoor(symbool);
  for (const base of BINANCE_BASES) {
    const data = await httpGet<{ price: string }>(`${base}/api/v3/ticker/price`, { symbol: pair });
    if (data && typeof data.price === 'string') {
      const prijs = parseFloat(data.price);
      if (!isNaN(prijs) && prijs > 0) return prijs;
    }
  }
  // Fallback als alle ticker-endpoints falen: laatste sluitprijs uit klines.
  // Vraag > EMA_LANG candles, anders geeft haalBinanceKlines altijd null (gate op :61).
  const candles = await haalBinanceKlines(symbool, '1d', 60);
  if (candles && candles.length > 0) return candles[candles.length - 1].close;
  return null;
}

export async function haalLaatstePrijzen(symbolen: string[]): Promise<Record<string, number>> {
  const resultaat: Record<string, number> = {};
  await Promise.all(
    symbolen.map(async sym => {
      const prijs = await haalLaatstePrijs(sym);
      if (prijs !== null) resultaat[sym] = prijs;
    }),
  );
  return resultaat;
}

// Euro per dollar, via CoinGecko's /exchange_rates (alles t.o.v. BTC, dus eur/usd is de deling).
// Geen aparte FX-provider en geen sleutel nodig; CoinGecko staat hier toch al in de keten.
export async function haalEurPerUsd(): Promise<number | null> {
  const data = await httpGet<{ rates?: Record<string, { value?: number }> }>(
    `${COINGECKO_BASE}/exchange_rates`,
  );
  const usd = data?.rates?.usd?.value;
  const eur = data?.rates?.eur?.value;
  if (typeof usd !== 'number' || typeof eur !== 'number' || usd <= 0) return null;
  const koers = eur / usd;
  // De euro/dollar-koers zweeft al decennia tussen grofweg 0.6 en 1.5. Ligt hij daarbuiten, dan
  // is er iets mis met de respons en tonen we liever dollars dan elk bedrag in de app te vertienen.
  if (!isFinite(koers) || koers < 0.5 || koers > 2) return null;
  return koers;
}

export async function haalFearGreed(): Promise<{ waarde: number; klasse: string } | null> {
  const data = await httpGet<{ data: { value: string; value_classification: string }[] }>(
    'https://api.alternative.me/fng/',
  );
  const eerste = data?.data?.[0];
  if (!eerste) return null;
  const waarde = parseInt(eerste.value, 10);
  if (isNaN(waarde)) return null;
  return { waarde, klasse: eerste.value_classification };
}
