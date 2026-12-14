// Karakterisering van tradeChecks.ts: legt het gedrag van checkOpenTrades, checkPrijsalerts en het
// meldingenlog vast zoals het nu is, met nagebootste opslag, marktdata en meldingen (vi.mock). Deze
// tests beschrijven elk beslispad van buiten af (wat er verstuurd, bewaard en gelogd wordt), zodat
// het verplaatsen van de beslislogica naar een pure module aantoonbaar niets verandert.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { PortfolioTrade } from '../state/portfolioTypes';
import type { Candle, Trade } from '../engine/types';

const staat = vi.hoisted(() => ({
  opslag: new Map<string, string>(),
  verstuurd: [] as { titel: string; tekst: string; doel?: unknown }[],
  stuurOk: true,
  aan: true,
  mandje: [] as string[],
  data: {} as Record<string, { candles: unknown[]; bron: string } | null | 'fout'>,
  dataVerzoeken: [] as string[],
  vers: {} as Record<string, { prijs: number; atr: number } | null>,
  histogram: [] as number[],
  scan: null as null | 'fout' | { trades: unknown[]; alle: unknown[]; klimaat: unknown },
  scanAanroepen: 0,
  prijzen: {} as Record<string, number>,
  prijsVerzoeken: [] as string[][],
  optrekken: false,
  logGooit: false,
}));

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (k: string) => staat.opslag.get(k) ?? null,
    setItem: async (k: string, v: string) => { staat.opslag.set(k, v); },
    removeItem: async (k: string) => { staat.opslag.delete(k); },
    multiRemove: async (ks: string[]) => ks.forEach(k => staat.opslag.delete(k)),
  },
}));
vi.mock('./meldingen', () => ({
  stuurTradeMelding: async (titel: string, tekst: string, doel?: unknown) => {
    if (!staat.stuurOk) return false;
    staat.verstuurd.push({ titel, tekst, doel });
    return true;
  },
}));
vi.mock('../state/meldingVoorkeur', () => ({ meldingenAan: async () => staat.aan }));
vi.mock('../state/naloopBoek', () => ({ laadMandjeSymbolen: async () => new Set(staat.mandje) }));
vi.mock('../engine/marketData', () => ({
  haalData: async (symbool: string) => {
    staat.dataVerzoeken.push(symbool);
    const d = staat.data[symbool];
    if (d === 'fout') throw new Error('netwerk');
    return d ?? null;
  },
  haalLaatstePrijzen: async (symbolen: string[]) => {
    staat.prijsVerzoeken.push(symbolen);
    return Object.fromEntries(symbolen.filter(s => s in staat.prijzen).map(s => [s, staat.prijzen[s]]));
  },
}));
vi.mock('../engine/analyzer', () => ({
  scoorCandles: (symbool: string) => staat.vers[symbool] ?? null,
  analyseerMarkt: async () => {
    staat.scanAanroepen += 1;
    if (staat.scan === 'fout') throw new Error('scan');
    return staat.scan ?? { trades: [], alle: [], klimaat: null };
  },
}));
vi.mock('../engine/indicators', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../engine/indicators')>()),
  macd: () => ({ histogram: staat.histogram }),
}));
// Het log schrijven vangt opslagfouten zelf af, dus om een gooiende loggeMeldingen na te bootsen gooit
// nieuwLog hier op verzoek.
vi.mock('../state/tradeBeslissing', async (importOriginal) => {
  const echt = await importOriginal<typeof import('../state/tradeBeslissing')>();
  return {
    ...echt,
    nieuwLog: (...args: Parameters<typeof echt.nieuwLog>) => {
      if (staat.logGooit) throw new Error('log stuk');
      return echt.nieuwLog(...args);
    },
  };
});
// Het optrekken van de stop staat in productie uit (STOP_OPTREKKEN_BEWEZEN). Om ook dat pad vast te
// leggen schakelen de tests het hier per geval aan, met de echte berekening.
vi.mock('../state/afbouw', async (importOriginal) => {
  const echt = await importOriginal<typeof import('../state/afbouw')>();
  return {
    ...echt,
    voorstelTrailingStop: (entry: number, koers: number, atr: number, stop: number) =>
      staat.optrekken ? echt.rekenTrailingStop(entry, koers, atr, stop) : null,
  };
});

import { checkOpenTrades, checkPrijsalerts, laadMeldingLog, loggeMeldingen, type Melding } from './tradeChecks';
import { SLEUTELS } from '../storage/opslag';

const UUR = 60 * 60 * 1000;
const DAG = 24 * UUR;
const NU = Date.UTC(2026, 11, 13, 12, 0, 0);

const zet = (k: string, v: unknown) => staat.opslag.set(k, typeof v === 'string' ? v : JSON.stringify(v));
const lees = (k: string) => {
  const r = staat.opslag.get(k);
  return r === undefined ? undefined : JSON.parse(r);
};
const leesTekst = (k: string) => staat.opslag.get(k);

function trade(over: Partial<PortfolioTrade> = {}): PortfolioTrade {
  return {
    id: 't1', symbool: 'BTC', naam: 'Bitcoin', entryPrijs: 100, stopLoss: 90, takeProfit: 130,
    rr: 3, datum: '1 dec 2026', status: 'open', ...over,
  };
}

function marktTrade(over: Partial<Trade> = {}): Trade {
  return {
    symbool: 'ETH', bron: 'Binance', prijs: 50, entry: 50, entryLaag: 49, entryHoog: 51, stopLoss: 45,
    takeProfit: 65, rr: 3, atr: 2, rsi: 55, ema20: 48, ema50: 47, macdBullish: true, volumeRatio: 1.5,
    score: 80, redenen: [], signaal: 'KOOP', highConviction: true, voldoetAanRR: true, profiel: 'momentum',
    ...over,
  } as Trade;
}

// Dagcandles die allemaal afgesloten zijn, met de laagste low van de laatste 20 op `laagste`.
function mandjeCandles(laagste: number, slot: number, aantal = 25): Candle[] {
  return Array.from({ length: aantal }, (_, i) => ({
    tijd: NU - (aantal - i + 1) * DAG,
    open: slot, high: slot + 5, low: i === aantal - 3 ? laagste : laagste + 10, close: slot, volume: 1,
  })) as Candle[];
}

// Een trade die door de vormcontrole komt en verse data krijgt.
function metData(symbool: string, prijs: number, atr: number) {
  staat.data[symbool] = { candles: [{ close: prijs }], bron: 'Binance' };
  staat.vers[symbool] = { prijs, atr };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NU);
  staat.opslag.clear();
  staat.verstuurd = [];
  staat.stuurOk = true;
  staat.aan = true;
  staat.mandje = [];
  staat.data = {};
  staat.dataVerzoeken = [];
  staat.vers = {};
  staat.histogram = [1, 2];
  staat.scan = null;
  staat.logGooit = false;
  staat.scanAanroepen = 0;
  staat.prijzen = {};
  staat.prijsVerzoeken = [];
  staat.optrekken = false;
  // De marktronde is standaard al net gedraaid, zodat een test die hem niet nodig heeft hem niet ziet.
  zet(SLEUTELS.laatsteSterkeKoopScan, String(NU - 1000));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('checkOpenTrades: remmen en claims', () => {
  it('doet niets als meldingen uit staan: geen claim, geen verzoek', async () => {
    staat.aan = false;
    expect(await checkOpenTrades({ trades: [trade()] })).toBe(0);
    expect(leesTekst(SLEUTELS.laatsteMelding)).toBeUndefined();
    expect(staat.dataVerzoeken).toEqual([]);
  });

  it('binnen het uur na de vorige melding: niets, ook geen verzoeken', async () => {
    zet(SLEUTELS.laatsteMelding, String(NU - UUR + 1));
    expect(await checkOpenTrades({ trades: [trade()] })).toBe(0);
    expect(staat.dataVerzoeken).toEqual([]);
    expect(leesTekst(SLEUTELS.laatsteMelding)).toBe(String(NU - UUR + 1));
  });

  it('precies een uur na de vorige melding mag er weer gekeken worden', async () => {
    zet(SLEUTELS.laatsteMelding, String(NU - UUR));
    await checkOpenTrades({ trades: [trade()] });
    expect(staat.dataVerzoeken).toEqual(['BTC']);
  });

  it('een onleesbaar tijdstip telt als lang geleden', async () => {
    zet(SLEUTELS.laatsteMelding, 'kapot');
    await checkOpenTrades({ trades: [trade()] });
    expect(staat.dataVerzoeken).toEqual(['BTC']);
  });

  it('niets te melden: de claim gaat terug naar het vorige tijdstip', async () => {
    zet(SLEUTELS.laatsteMelding, String(NU - 2 * UUR));
    expect(await checkOpenTrades({ trades: [] })).toBe(0);
    expect(leesTekst(SLEUTELS.laatsteMelding)).toBe(String(NU - 2 * UUR));
  });

  it('wel iets verstuurd: de claim blijft op nu staan', async () => {
    staat.mandje = ['BTC'];
    staat.data.BTC = { candles: mandjeCandles(95, 120), bron: 'Binance' };
    expect(await checkOpenTrades({ trades: [trade()] })).toBe(1);
    expect(leesTekst(SLEUTELS.laatsteMelding)).toBe(String(NU));
  });

  it('zonder meegegeven trades laadt hij het portfolio, en alleen open trades tellen', async () => {
    zet(SLEUTELS.portfolio, [trade({ id: 'a', symbool: 'AAA' }), trade({ id: 'b', symbool: 'BBB', status: 'gewonnen' })]);
    await checkOpenTrades();
    expect(staat.dataVerzoeken).toEqual(['AAA']);
  });

  it('een eToro-positie waarvan de sluiting al gemeld is, wordt overgeslagen; een handmatige niet', async () => {
    zet(SLEUTELS.gemeldeSluitingen, ['real:7']);
    await checkOpenTrades({
      trades: [
        trade({ id: 'e', symbool: 'EEE', bron: 'etoro', etoroPositionID: 7 }),
        trade({ id: 'h', symbool: 'HHH', etoroPositionID: 7 }),
        trade({ id: 'd', symbool: 'DDD', bron: 'etoro', etoroPositionID: 7, etoroOmgeving: 'demo' }),
      ],
    });
    expect(staat.dataVerzoeken).toEqual(['HHH', 'DDD']);
  });
});

describe('checkOpenTrades: stop aantrekken', () => {
  it('trades met een stop of doel van nul of minder, of met stop/doel aan de verkeerde kant, halen geen data op', async () => {
    await checkOpenTrades({
      trades: [
        trade({ id: '1', stopLoss: 0 }),
        trade({ id: '2', takeProfit: -1 }),
        trade({ id: '3', stopLoss: 100 }),
        trade({ id: '4', takeProfit: 100 }),
        trade({ id: '5', stopLoss: NaN }),
        trade({ id: '6', takeProfit: Infinity }),
      ],
    });
    expect(staat.dataVerzoeken).toEqual([]);
  });

  it('zonder data, zonder analyse of met een te kort histogram: geen melding', async () => {
    staat.optrekken = true;
    staat.data.AAA = null;
    staat.data.BBB = { candles: [], bron: 'Binance' };
    metData('CCC', 120, 2);
    staat.histogram = [1];
    expect(await checkOpenTrades({
      trades: [trade({ id: 'a', symbool: 'AAA' }), trade({ id: 'b', symbool: 'BBB' }), trade({ id: 'c', symbool: 'CCC' })],
    })).toBe(0);
    expect(staat.dataVerzoeken).toEqual(['AAA', 'BBB', 'CCC']);
  });

  it('met het optrekken uit (zoals in productie) komt er geen stopmelding, ook niet ruim in winst', async () => {
    metData('BTC', 150, 2);
    staat.histogram = [2, 1];
    expect(await checkOpenTrades({ trades: [trade()] })).toBe(0);
    expect(staat.verstuurd).toEqual([]);
  });

  it('1R in winst: "zet je winst vast" met de R, het voorstel en voor eToro een bevestigbaar doel', async () => {
    staat.optrekken = true;
    metData('BTC', 115, 2); // 15 winst op 10 risico = 1,5R; voorstel = 113
    expect(await checkOpenTrades({ trades: [trade({ bron: 'etoro' })] })).toBe(1);
    const [m] = staat.verstuurd;
    expect(m.titel).toBe('BTC: zet je winst vast');
    expect(m.tekst).toBe('Je staat 1,5R in winst (koers $115.00). Overweeg je stop te verhogen van $90.000 naar $113.00, dan staat de winst tot daar vast. Tik om het voorstel te bekijken en te bevestigen.');
    expect(m.doel).toEqual({ soort: 'trade', tradeId: 't1', symbool: 'BTC', voorstelStop: 113 });
  });

  it('momentum vlakt af onder 1R: andere titel en tekst; een handmatige trade krijgt geen voorstel in het doel', async () => {
    staat.optrekken = true;
    metData('BTC', 105, 2);
    staat.histogram = [2, 1];
    expect(await checkOpenTrades({ trades: [trade()] })).toBe(1);
    const [m] = staat.verstuurd;
    expect(m.titel).toBe('BTC: momentum vlakt af');
    expect(m.tekst).toBe('Je staat in winst (koers $105.00), maar het momentum neemt af. Overweeg je stop te verhogen van $90.000 naar $103.00, dan staat de winst tot daar vast. Pas de stop aan via Aanpassen bij de trade.');
    expect(m.doel).toEqual({ soort: 'trade', tradeId: 't1', symbool: 'BTC' });
  });

  it('een voorstel op de instapprijs heet break-even', async () => {
    staat.optrekken = true;
    metData('BTC', 101, 2);
    staat.histogram = [2, 1];
    await checkOpenTrades({ trades: [trade()] });
    expect(staat.verstuurd[0].tekst).toContain('naar $100.00, je instapprijs (break-even).');
  });

  it('gelijk momentum telt als afvlakken', async () => {
    staat.optrekken = true;
    metData('BTC', 105, 2);
    staat.histogram = [1, 1];
    expect(await checkOpenTrades({ trades: [trade()] })).toBe(1);
  });

  it('in winst onder 1R met stijgend momentum, of niet in winst: geen melding', async () => {
    staat.optrekken = true;
    metData('BTC', 105, 2);
    metData('ETH', 100, 2);
    staat.histogram = [1, 2];
    expect(await checkOpenTrades({ trades: [trade(), trade({ id: 't2', symbool: 'ETH' })] })).toBe(0);
  });

  it('de R rekent met de oorspronkelijke stop', async () => {
    staat.optrekken = true;
    metData('BTC', 115, 2);
    // Huidige stop 99 (bijna geen risico), oorspronkelijk 80: 15/20 = 0,75R, dus geen 1R.
    staat.histogram = [1, 2];
    expect(await checkOpenTrades({ trades: [trade({ stopLoss: 99, initieleStop: 80 })] })).toBe(0);
    staat.histogram = [2, 1];
    zet(SLEUTELS.laatsteMelding, '0');
    expect(await checkOpenTrades({ trades: [trade({ stopLoss: 99, initieleStop: 80 })] })).toBe(1);
    expect(staat.verstuurd[0].titel).toBe('BTC: momentum vlakt af');
  });

  it('zonder bruikbare oorspronkelijke stop telt alleen het momentum', async () => {
    staat.optrekken = true;
    metData('BTC', 150, 2);
    staat.histogram = [1, 2];
    expect(await checkOpenTrades({ trades: [trade({ initieleStop: 120 })] })).toBe(0);
  });

  it('het voorstel gaat nooit onder de instap; zonder ATR is er geen voorstel en dus geen melding', async () => {
    staat.optrekken = true;
    metData('BTC', 115, 20); // koers - atr = 95, onder de instap: het voorstel wordt de instap
    staat.histogram = [2, 1];
    expect(await checkOpenTrades({ trades: [trade({ stopLoss: 99.5, initieleStop: 90, bron: 'etoro' })] })).toBe(1);
    expect(staat.verstuurd[0].doel).toMatchObject({ voorstelStop: 100 });
    zet(SLEUTELS.laatsteMelding, '0');
    staat.opslag.delete(SLEUTELS.meldingSuppressie);
    metData('BTC', 115, 0);
    expect(await checkOpenTrades({ trades: [trade()] })).toBe(0);
  });

  it('een fout bij het ophalen van een coin sleept de rest niet mee', async () => {
    staat.mandje = ['OK'];
    staat.data.KAPOT = 'fout';
    staat.data.OK = { candles: mandjeCandles(95, 120), bron: 'Binance' };
    expect(await checkOpenTrades({ trades: [trade({ id: 'k', symbool: 'KAPOT' }), trade({ id: 'o', symbool: 'OK' })] })).toBe(1);
  });
});

describe('checkOpenTrades: mandje-stop', () => {
  it('stelt het laagste punt van 20 dagen voor als nieuwe stop', async () => {
    staat.mandje = ['BTC'];
    staat.data.BTC = { candles: mandjeCandles(95, 120), bron: 'Binance' };
    expect(await checkOpenTrades({ trades: [trade({ bron: 'etoro' })] })).toBe(1);
    const [m] = staat.verstuurd;
    expect(m.titel).toBe('BTC: stop omhoog');
    expect(m.tekst).toBe('Mandje-plan: zet je stop van $90.000 naar $95.000, het laagste punt van de laatste 20 dagen. Tik om te bekijken en te bevestigen.');
    expect(m.doel).toEqual({ soort: 'trade', tradeId: 't1', symbool: 'BTC', voorstelStop: 95 });
  });

  it('een handmatige mandje-trade krijgt de aanpas-tekst en geen voorstel in het doel', async () => {
    staat.mandje = ['BTC'];
    staat.data.BTC = { candles: mandjeCandles(95, 120), bron: 'Binance' };
    await checkOpenTrades({ trades: [trade()] });
    expect(staat.verstuurd[0].tekst).toContain('laatste 20 dagen. Pas de stop aan via Aanpassen bij de trade.');
    expect(staat.verstuurd[0].doel).toEqual({ soort: 'trade', tradeId: 't1', symbool: 'BTC' });
  });

  it('een mandje-trade slaat de vormcontrole over: geen doel is prima', async () => {
    staat.mandje = ['BTC'];
    staat.data.BTC = { candles: mandjeCandles(95, 120), bron: 'Binance' };
    expect(await checkOpenTrades({ trades: [trade({ takeProfit: 0 })] })).toBe(1);
  });

  it('zonder stop boven nul, met CoinGecko-data, zonder candles of zonder hoger niveau: geen melding', async () => {
    staat.mandje = ['A', 'B', 'C', 'D', 'E'];
    staat.data.B = { candles: mandjeCandles(95, 120), bron: 'CoinGecko' };
    staat.data.C = { candles: [], bron: 'Binance' };
    staat.data.D = { candles: mandjeCandles(85, 120), bron: 'Binance' };
    staat.data.E = { candles: mandjeCandles(95, 120, 19), bron: 'Binance' };
    expect(await checkOpenTrades({
      trades: [
        trade({ id: 'a', symbool: 'A', stopLoss: 0 }),
        trade({ id: 'n', symbool: 'A', stopLoss: NaN }),
        trade({ id: 'b', symbool: 'B' }),
        trade({ id: 'c', symbool: 'C' }),
        trade({ id: 'd', symbool: 'D' }),
        trade({ id: 'e', symbool: 'E' }),
      ],
    })).toBe(0);
    expect(staat.dataVerzoeken).toEqual(['B', 'C', 'D', 'E']);
  });

  it('een candle van de lopende dag telt niet mee voor het laagste punt (tijd komt van de klok)', async () => {
    staat.mandje = ['BTC'];
    const candles = mandjeCandles(95, 120);
    // Laatste candle opent een uur geleden met een low van 91: nog niet afgesloten.
    candles.push({ tijd: NU - UUR, open: 120, high: 121, low: 91, close: 120, volume: 1 } as Candle);
    staat.data.BTC = { candles, bron: 'Binance' };
    await checkOpenTrades({ trades: [trade()] });
    expect(staat.verstuurd[0].tekst).toContain('naar $95.000');
  });
});

describe('checkOpenTrades: marktronde', () => {
  it('draait hooguit eens per uur en claimt het venster voor de scan', async () => {
    zet(SLEUTELS.laatsteSterkeKoopScan, String(NU - UUR + 1));
    await checkOpenTrades({ trades: [] });
    expect(staat.scanAanroepen).toBe(0);
    zet(SLEUTELS.laatsteSterkeKoopScan, String(NU - UUR));
    zet(SLEUTELS.laatsteMelding, '0');
    await checkOpenTrades({ trades: [] });
    expect(staat.scanAanroepen).toBe(1);
    expect(leesTekst(SLEUTELS.laatsteSterkeKoopScan)).toBe(String(NU));
  });

  it('een mislukte scan brandt het venster op maar laat de trade-meldingen staan', async () => {
    staat.opslag.delete(SLEUTELS.laatsteSterkeKoopScan);
    staat.scan = 'fout';
    staat.mandje = ['BTC'];
    staat.data.BTC = { candles: mandjeCandles(95, 120), bron: 'Binance' };
    expect(await checkOpenTrades({ trades: [trade()] })).toBe(1);
    expect(leesTekst(SLEUTELS.laatsteSterkeKoopScan)).toBe(String(NU));
  });

  it('meldt sterke koopsignalen: alleen high conviction + KOOP, niet in een open positie, hooguit drie', async () => {
    staat.opslag.delete(SLEUTELS.laatsteSterkeKoopScan);
    staat.scan = {
      trades: [
        marktTrade({ symbool: 'A' }),
        marktTrade({ symbool: 'B', highConviction: false }),
        marktTrade({ symbool: 'C', signaal: 'WATCH' }),
        marktTrade({ symbool: 'BTC' }),
        marktTrade({ symbool: 'D' }),
        marktTrade({ symbool: 'E' }),
        marktTrade({ symbool: 'F' }),
      ],
      alle: [],
      klimaat: null,
    };
    expect(await checkOpenTrades({ trades: [trade({ stopLoss: 0 })] })).toBe(3);
    const [m] = staat.verstuurd;
    expect(m.titel).toBe('Kader heeft 3 updates voor je');
    expect(m.tekst).toBe('Sterk koopsignaal: A, Sterk koopsignaal: D, Sterk koopsignaal: E. Open de app voor details.');
    expect(m.doel).toBeUndefined();
  });

  it('een enkel koopsignaal heeft de eigen tekst en een coin als doel', async () => {
    staat.opslag.delete(SLEUTELS.laatsteSterkeKoopScan);
    staat.scan = { trades: [marktTrade()], alle: [], klimaat: null };
    expect(await checkOpenTrades({ trades: [] })).toBe(1);
    expect(staat.verstuurd[0]).toEqual({
      titel: 'Sterk koopsignaal: ETH',
      tekst: 'ETH scoort 80 van de 100. Trend, MACD en volume staan mee. Entry $50.000, stop $45.000, doel $65.000.',
      doel: { soort: 'coin', symbool: 'ETH' },
    });
  });

  it('zonder klimaat: geen afbouwadvies en geen bewaarde klimaatstand', async () => {
    staat.opslag.delete(SLEUTELS.laatsteSterkeKoopScan);
    staat.scan = { trades: [], alle: [marktTrade({ symbool: 'BTC', prijs: 110, ema50: 120 })], klimaat: null };
    zet(SLEUTELS.afbouwGemeld, ['t1']);
    expect(await checkOpenTrades({ trades: [trade()] })).toBe(0);
    expect(lees(SLEUTELS.laatsteKlimaat)).toBeUndefined();
    expect(lees(SLEUTELS.afbouwGemeld)).toEqual(['t1']);
  });

  it('afbouwadvies bij winst, gebroken trend en een ongunstig klimaat; klimaatstand bewaard', async () => {
    staat.opslag.delete(SLEUTELS.laatsteSterkeKoopScan);
    staat.scan = { trades: [], alle: [marktTrade({ symbool: 'BTC', prijs: 110, ema50: 120 })], klimaat: { klimaat: 'ongunstig' } };
    expect(await checkOpenTrades({ trades: [trade()] })).toBe(1);
    expect(staat.verstuurd[0]).toEqual({
      titel: 'BTC: winst beschermen',
      tekst: 'BTC staat in winst maar is onder zijn 50-daags gemiddelde gezakt, in een dalende markt. Overweeg (deels) winst te nemen.',
      doel: { soort: 'trade', tradeId: 't1', symbool: 'BTC' },
    });
    expect(lees(SLEUTELS.laatsteKlimaat)).toEqual({ klimaat: 'ongunstig', zwakGemeld: 0 });
    expect(lees(SLEUTELS.afbouwGemeld)).toEqual(['t1']);
    // Afbouwen loopt niet via het tijdvenster.
    expect(lees(SLEUTELS.meldingSuppressie)).toEqual({});
  });

  it('gooit het loggen na het versturen, dan staat het afbouwadvies toch al als gemeld en breekt de ronde niet af', async () => {
    staat.opslag.delete(SLEUTELS.laatsteSterkeKoopScan);
    staat.scan = { trades: [], alle: [marktTrade({ symbool: 'BTC', prijs: 110, ema50: 120 })], klimaat: { klimaat: 'ongunstig' } };
    staat.logGooit = true;
    // Sinds TB18 breekt een logfout de ronde niet meer af: het aantal verstuurde meldingen komt gewoon terug.
    expect(await checkOpenTrades({ trades: [trade()] })).toBe(1);
    expect(staat.verstuurd).toHaveLength(1);
    expect(lees(SLEUTELS.afbouwGemeld)).toEqual(['t1']);
    // De cooldown blijft geclaimd, dus ook de volgende poll stuurt het niet nog eens.
    expect(leesTekst(SLEUTELS.laatsteMelding)).toBe(String(NU));
  });

  it('al gemeld afbouwadvies komt niet opnieuw; herstel zet hem weer klaar', async () => {
    staat.opslag.delete(SLEUTELS.laatsteSterkeKoopScan);
    zet(SLEUTELS.afbouwGemeld, ['t1']);
    staat.scan = { trades: [], alle: [marktTrade({ symbool: 'BTC', prijs: 110, ema50: 120 })], klimaat: { klimaat: 'ongunstig' } };
    expect(await checkOpenTrades({ trades: [trade()] })).toBe(0);
    expect(lees(SLEUTELS.afbouwGemeld)).toEqual(['t1']);

    staat.opslag.delete(SLEUTELS.laatsteSterkeKoopScan);
    staat.scan = { trades: [], alle: [marktTrade({ symbool: 'BTC', prijs: 130, ema50: 120 })], klimaat: { klimaat: 'ongunstig' } };
    expect(await checkOpenTrades({ trades: [trade()] })).toBe(0);
    expect(lees(SLEUTELS.afbouwGemeld)).toEqual([]);
  });

  it('zonder marktdata of met een onbruikbare koers is er geen herstel', async () => {
    staat.opslag.delete(SLEUTELS.laatsteSterkeKoopScan);
    zet(SLEUTELS.afbouwGemeld, ['t1', 't2']);
    staat.scan = { trades: [], alle: [marktTrade({ symbool: 'ETH', prijs: NaN })], klimaat: { klimaat: 'gunstig' } };
    await checkOpenTrades({ trades: [trade(), trade({ id: 't2', symbool: 'ETH' })] });
    expect(lees(SLEUTELS.afbouwGemeld)).toEqual(['t1', 't2']);
  });

  it('afbouwGemeld houdt alleen open trades over', async () => {
    zet(SLEUTELS.afbouwGemeld, ['t1', 'weg', 'dicht']);
    await checkOpenTrades({ trades: [trade(), trade({ id: 'dicht', status: 'verloren' })] });
    expect(lees(SLEUTELS.afbouwGemeld)).toEqual(['t1']);
  });

  it('een lege tradelijst laat afbouwGemeld staan', async () => {
    zet(SLEUTELS.afbouwGemeld, ['x']);
    await checkOpenTrades({ trades: [] });
    expect(lees(SLEUTELS.afbouwGemeld)).toEqual(['x']);
  });
});

describe('checkOpenTrades: suppressie en bundeling', () => {
  function mandjeKlaar(symbool = 'BTC') {
    staat.mandje.push(symbool);
    staat.data[symbool] = { candles: mandjeCandles(95, 120), bron: 'Binance' };
  }

  it('dezelfde melding binnen zes uur wordt niet herhaald, precies zes uur ook niet, daarna wel', async () => {
    mandjeKlaar();
    zet(SLEUTELS.meldingSuppressie, { 't1:mandjeStop': NU - 6 * UUR });
    expect(await checkOpenTrades({ trades: [trade()] })).toBe(0);
    zet(SLEUTELS.meldingSuppressie, { 't1:mandjeStop': NU - 6 * UUR - 1 });
    zet(SLEUTELS.laatsteMelding, '0');
    expect(await checkOpenTrades({ trades: [trade()] })).toBe(1);
    expect(lees(SLEUTELS.meldingSuppressie)).toEqual({ 't1:mandjeStop': NU });
  });

  it('leest oude suppressieregels ({tijd, niveau}) als tijdstip en negeert rommel', async () => {
    mandjeKlaar();
    zet(SLEUTELS.meldingSuppressie, { 't1:mandjeStop': { tijd: NU - UUR, niveau: 3 }, rommel: 'x', leeg: null, obj: { tijd: 'nee' } });
    expect(await checkOpenTrades({ trades: [trade()] })).toBe(0);
    expect(lees(SLEUTELS.meldingSuppressie)).toEqual({ 't1:mandjeStop': NU - UUR });
  });

  it('oude afbouw-suppressieregels gaan over naar de gemeld-lijst', async () => {
    zet(SLEUTELS.meldingSuppressie, { 't1:afbouwen': NU - 10 * DAG, 't1:trekStopAan': NU - UUR });
    await checkOpenTrades({ trades: [trade({ stopLoss: 0 })] });
    expect(lees(SLEUTELS.afbouwGemeld)).toEqual(['t1']);
    expect(lees(SLEUTELS.meldingSuppressie)).toEqual({ 't1:trekStopAan': NU - UUR });
  });

  it('snoei: verlopen regels van gesloten trades gaan weg, die van open trades en verse regels blijven', async () => {
    zet(SLEUTELS.meldingSuppressie, {
      'oud:trekStopAan': NU - 7 * UUR,
      'vers:trekStopAan': NU - UUR,
      't1:mandjeStop': NU - 7 * UUR,
      't1:trekStopAan': NU - 7 * UUR,
      'ETH:sterkeKoop': NU - 7 * UUR,
      'grens:trekStopAan': NU - 6 * UUR,
    });
    await checkOpenTrades({ trades: [trade({ stopLoss: 0 })] });
    expect(lees(SLEUTELS.meldingSuppressie)).toEqual({
      'vers:trekStopAan': NU - UUR,
      't1:mandjeStop': NU - 7 * UUR,
      't1:trekStopAan': NU - 7 * UUR,
      'grens:trekStopAan': NU - 6 * UUR,
    });
  });

  it('twee meldingen: een bundel zonder doel, en beide komen in het log', async () => {
    mandjeKlaar('AAA');
    mandjeKlaar('BBB');
    expect(await checkOpenTrades({ trades: [trade({ id: 'a', symbool: 'AAA' }), trade({ id: 'b', symbool: 'BBB' })] })).toBe(2);
    expect(staat.verstuurd).toEqual([{
      titel: 'Kader heeft 2 updates voor je',
      tekst: 'AAA: stop omhoog, BBB: stop omhoog. Open de app voor details.',
      doel: undefined,
    }]);
    const log = lees(SLEUTELS.meldingLog);
    expect(log.map((l: { titel: string; tijd: number }) => [l.titel, l.tijd])).toEqual([['AAA: stop omhoog', NU], ['BBB: stop omhoog', NU]]);
    expect(lees(SLEUTELS.meldingSuppressie)).toEqual({ 'a:mandjeStop': NU, 'b:mandjeStop': NU });
  });

  it('TB18: mislukt het loggen na het versturen, dan staat de melding toch als verstuurd en komt hij na de rem niet terug', async () => {
    mandjeKlaar();
    staat.logGooit = true;
    expect(await checkOpenTrades({ trades: [trade()] })).toBe(1);
    expect(staat.verstuurd).toHaveLength(1);
    expect(lees(SLEUTELS.meldingSuppressie)).toEqual({ 't1:mandjeStop': NU });

    // Een uur later is de rem voorbij maar de zes uur van de melding niet: niets meer sturen.
    vi.setSystemTime(NU + UUR);
    expect(await checkOpenTrades({ trades: [trade()] })).toBe(0);
    expect(staat.verstuurd).toHaveLength(1);
  });

  it('versturen mislukt: niets gemarkeerd, niets gelogd, claim terug', async () => {
    mandjeKlaar();
    staat.stuurOk = false;
    zet(SLEUTELS.laatsteMelding, String(NU - 3 * UUR));
    expect(await checkOpenTrades({ trades: [trade()] })).toBe(0);
    expect(lees(SLEUTELS.meldingSuppressie)).toEqual({});
    expect(lees(SLEUTELS.meldingLog)).toBeUndefined();
    expect(leesTekst(SLEUTELS.laatsteMelding)).toBe(String(NU - 3 * UUR));
  });
});

describe('checkPrijsalerts', () => {
  const alert = (over: Record<string, unknown> = {}) => ({ id: 'a1', symbool: 'BTC', prijs: 100, richting: 'boven', aangemaakt: NU - DAG, ...over });

  it('meldingen uit of geen wachtende alerts: niets, en zonder wachtende alerts ook geen verzoek', async () => {
    staat.aan = false;
    zet(SLEUTELS.prijsalerts, [alert()]);
    expect(await checkPrijsalerts()).toBe(0);
    staat.aan = true;
    zet(SLEUTELS.prijsalerts, [alert({ afgegaanOp: NU - UUR })]);
    expect(await checkPrijsalerts()).toBe(0);
    expect(staat.prijsVerzoeken).toEqual([]);
  });

  it('niets geraakt: niets verstuurd', async () => {
    zet(SLEUTELS.prijsalerts, [alert()]);
    staat.prijzen = { BTC: 99 };
    expect(await checkPrijsalerts()).toBe(0);
    expect(staat.verstuurd).toEqual([]);
  });

  it('een geraakte alert: eigen titel, tekst en doel; daarna afgegaan met koers en gelogd', async () => {
    zet(SLEUTELS.prijsalerts, [alert(), alert({ id: 'a2', symbool: 'ETH', prijs: 10, richting: 'onder' })]);
    staat.prijzen = { BTC: 101, ETH: 11 };
    expect(await checkPrijsalerts()).toBe(1);
    expect(staat.verstuurd).toEqual([{
      titel: 'BTC boven $100.00',
      tekst: 'Je prijsalert is geraakt: BTC staat op $101.00.',
      doel: { soort: 'coin', symbool: 'BTC' },
    }]);
    const alerts = lees(SLEUTELS.prijsalerts);
    expect(alerts[0]).toMatchObject({ id: 'a1', afgegaanOp: NU, afgegaanBij: 101 });
    expect(alerts[1].afgegaanOp).toBeUndefined();
    expect(lees(SLEUTELS.meldingLog)).toEqual([{ tijd: NU, titel: 'BTC boven $100.00', tekst: 'Je prijsalert is geraakt: BTC staat op $101.00.', doel: { soort: 'coin', symbool: 'BTC' } }]);
  });

  it('meerdere geraakt: een bundel zonder doel', async () => {
    zet(SLEUTELS.prijsalerts, [alert(), alert({ id: 'a2', symbool: 'ETH', prijs: 10, richting: 'onder' })]);
    staat.prijzen = { BTC: 101, ETH: 9 };
    expect(await checkPrijsalerts()).toBe(2);
    expect(staat.verstuurd).toEqual([{
      titel: '2 prijsalerts geraakt',
      tekst: 'BTC boven $100.00, ETH onder $10.000. Open de app voor details.',
      doel: undefined,
    }]);
  });

  it('mislukt het loggen na het versturen, dan staat de alert toch als afgegaan (TB18)', async () => {
    zet(SLEUTELS.prijsalerts, [alert()]);
    staat.prijzen = { BTC: 101 };
    staat.logGooit = true;
    await checkPrijsalerts().catch(() => undefined);
    expect(staat.verstuurd).toHaveLength(1);
    expect(lees(SLEUTELS.prijsalerts)[0]).toMatchObject({ afgegaanOp: NU, afgegaanBij: 101 });
  });

  it('versturen mislukt: de alert blijft wachten', async () => {
    zet(SLEUTELS.prijsalerts, [alert()]);
    staat.prijzen = { BTC: 101 };
    staat.stuurOk = false;
    expect(await checkPrijsalerts()).toBe(0);
    expect(lees(SLEUTELS.prijsalerts)[0].afgegaanOp).toBeUndefined();
  });
});

describe('meldingenlog', () => {
  it('nieuwste eerst, hooguit 50 regels', async () => {
    const m = (i: number): Melding => ({ sleutel: `s${i}`, titel: `t${i}`, tekst: 'x', doel: { soort: 'markt' } });
    zet(SLEUTELS.meldingLog, Array.from({ length: 49 }, (_, i) => ({ tijd: 1, titel: `oud${i}`, tekst: 'x' })));
    await loggeMeldingen([m(1), m(2)], NU);
    const log = lees(SLEUTELS.meldingLog);
    expect(log).toHaveLength(50);
    expect(log[0]).toEqual({ tijd: NU, titel: 't1', tekst: 'x', doel: { soort: 'markt' } });
    expect(log[49].titel).toBe('oud47');
  });

  it('laadMeldingLog laat een onleesbaar doel weg en houdt een goed doel', async () => {
    zet(SLEUTELS.meldingLog, [
      { tijd: 1, titel: 'a', tekst: 'x', doel: { soort: 'coin', symbool: 'BTC' } },
      { tijd: 2, titel: 'b', tekst: 'y', doel: { soort: 'onzin' } },
      { tijd: 3, titel: 'c', tekst: 'z' },
    ]);
    expect(await laadMeldingLog()).toEqual([
      { tijd: 1, titel: 'a', tekst: 'x', doel: { soort: 'coin', symbool: 'BTC' } },
      { tijd: 2, titel: 'b', tekst: 'y' },
      { tijd: 3, titel: 'c', tekst: 'z' },
    ]);
  });
});
