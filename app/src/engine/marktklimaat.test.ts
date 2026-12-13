// Regels van marktklimaat.ts, zie docs/testregels.md (MK1 t/m MK6).
import { describe, it, expect } from 'vitest';
import type { Candle } from './types';
import { bepaalKlimaat, poortOpen } from './marktklimaat';

type Stand = 'boven' | 'onder' | 'gelijk';
const waarde = (s: Stand) => (s === 'boven' ? 110 : s === 'onder' ? 90 : 100);
const kaars = (close: number): Candle => ({ open: close, high: close, low: close, close, volume: 1000 });
// Vlak op 100, behalve de laatste dag (nu) en de dag 20 candles daarvoor (het verleden van de breedte).
const reeks = (nu: Stand, verleden: Stand = 'gelijk', lengte = 75): Candle[] => {
  const closes = Array.from({ length: lengte }, () => 100);
  closes[lengte - 21] = waarde(verleden);
  closes[lengte - 1] = waarde(nu);
  return closes.map(kaars);
};
const universum = (aantal: number, nu: Stand, verleden: Stand): Candle[][] => Array.from({ length: aantal }, () => reeks(nu, verleden));
const btcOp = (nu: Stand) => reeks(nu, 'gelijk', 75);

describe('marktklimaat', () => {
  it('MK1: BTC heeft minstens 55 candles nodig voor een klimaat, en zonder genoeg historie is er geen klimaat', () => {
    const uni = universum(20, 'boven', 'onder');
    expect(bepaalKlimaat(reeks('boven', 'gelijk', 54), uni)).toBeNull();
    expect(bepaalKlimaat(reeks('boven', 'gelijk', 55), uni)).not.toBeNull();
  });

  it('MK2: de breedte telt alleen coins met genoeg historie (55 candles nu, 75 voor het verleden) en vraagt er minstens 20 van, op beide momenten', () => {
    const btc = btcOp('boven');
    expect(bepaalKlimaat(btc, universum(19, 'boven', 'onder'))).toBeNull();
    expect(bepaalKlimaat(btc, universum(20, 'boven', 'onder'))).not.toBeNull();
    // 20 coins hebben 75 candles, 10 hebben er 60: nu tellen er 30, het verleden heeft er maar 20.
    const kort = Array.from({ length: 10 }, () => reeks('onder', 'gelijk', 60));
    const uit = bepaalKlimaat(btc, [...universum(20, 'boven', 'onder'), ...kort])!;
    expect(uit.breedte).toBeCloseTo(20 / 30, 9);
    // Een coin met minder dan 55 candles telt nergens mee, ook niet in de noemer.
    const veelTeKort = Array.from({ length: 5 }, () => reeks('onder', 'gelijk', 40));
    expect(bepaalKlimaat(btc, [...universum(20, 'boven', 'onder'), ...veelTeKort])!.breedte).toBe(1);
    // Met 19 lange en 10 korte coins heeft het verleden er 19: geen klimaat, hoewel er nu 29 tellen.
    expect(bepaalKlimaat(btc, [...universum(19, 'boven', 'onder'), ...kort])).toBeNull();
    // Met 19 lange en 1 korte coin zijn er nu 20 maar in het verleden 19: ook geen klimaat.
    expect(bepaalKlimaat(btc, [...universum(19, 'boven', 'onder'), reeks('onder', 'gelijk', 60)])).toBeNull();
  });

  it('MK3: de breedte is het aandeel coins met een slotkoers boven de eigen EMA50, en BTC staat er alleen boven bij een koers strikt erboven', () => {
    const uni = [...universum(15, 'boven', 'onder'), ...universum(5, 'onder', 'onder')];
    const uit = bepaalKlimaat(btcOp('boven'), uni)!;
    expect(uit.breedte).toBeCloseTo(0.75, 9);
    expect(uit.btcBovenEma50).toBe(true);
    expect(bepaalKlimaat(btcOp('onder'), uni)!.btcBovenEma50).toBe(false);
    // Een vlakke reeks staat nergens boven zijn EMA50.
    expect(bepaalKlimaat(btcOp('gelijk'), uni)!.btcBovenEma50).toBe(false);
    expect(bepaalKlimaat(btcOp('boven'), universum(20, 'gelijk', 'gelijk'))!.breedte).toBe(0);
  });

  it('MK4: de breedte stijgt alleen als hij hoger is dan 20 candles terug, en gelijk is niet stijgend', () => {
    const btc = btcOp('boven');
    // Nu 15 van 20 boven, toen 5 van 20.
    const stijgend = [...universum(5, 'boven', 'boven'), ...universum(10, 'boven', 'onder'), ...universum(5, 'onder', 'onder')];
    expect(bepaalKlimaat(btc, stijgend)).toMatchObject({ breedte: 0.75, breedteStijgend: true });
    const gelijk = [...universum(10, 'boven', 'boven'), ...universum(10, 'onder', 'onder')];
    expect(bepaalKlimaat(btc, gelijk)).toMatchObject({ breedte: 0.5, breedteStijgend: false });
    const dalend = [...universum(5, 'onder', 'boven'), ...universum(15, 'onder', 'onder')];
    expect(bepaalKlimaat(btc, dalend)).toMatchObject({ breedte: 0, breedteStijgend: false });
  });

  it('MK5: het klimaat is gunstig bij BTC boven de EMA50 en een stijgende breedte, ongunstig bij geen van beide, anders gemengd', () => {
    const stijgend = universum(20, 'boven', 'onder');
    const dalend = universum(20, 'onder', 'boven');
    expect(bepaalKlimaat(btcOp('boven'), stijgend)!.klimaat).toBe('gunstig');
    expect(bepaalKlimaat(btcOp('onder'), dalend)!.klimaat).toBe('ongunstig');
    expect(bepaalKlimaat(btcOp('boven'), dalend)!.klimaat).toBe('gemengd');
    expect(bepaalKlimaat(btcOp('onder'), stijgend)!.klimaat).toBe('gemengd');
  });

  it('MK6: de uitkomst bewaart de laatste BTC-koers, en de poort is open zonder klimaat en bij een gunstig klimaat, anders dicht', () => {
    const btc = btcOp('boven');
    const gunstig = bepaalKlimaat(btc, universum(20, 'boven', 'onder'))!;
    expect(gunstig.btcPrijs).toBe(110);
    expect(poortOpen(null)).toBe(true);
    expect(poortOpen(gunstig)).toBe(true);
    expect(poortOpen({ ...gunstig, klimaat: 'gemengd' })).toBe(false);
    expect(poortOpen({ ...gunstig, klimaat: 'ongunstig' })).toBe(false);
  });
});
