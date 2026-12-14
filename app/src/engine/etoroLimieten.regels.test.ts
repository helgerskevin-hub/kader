// Regels van etoroLimieten.ts, zie docs/testregels.md (E1 t/m E12).
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { grens, kiesLimiet, bepaalStop, bepaalStopBijEntryveld, etoroNiveaus, type StopLossLimiet } from './etoroLimieten';

const positief = fc.double({ min: 1e-9, max: 1e6, noNaN: true });
const limiet = fc.record({
  symbool: fc.constant('BTC'),
  bewerkbaar: fc.constant(true),
  minPct: fc.option(fc.double({ min: 0.5, max: 30, noNaN: true }), { nil: null }),
  maxPct: fc.option(fc.double({ min: 31, max: 95, noNaN: true }), { nil: null }),
}) as fc.Arbitrary<StopLossLimiet>;

describe('etoroLimieten', () => {
  it('E1: alleen een eindig getal boven nul telt als grens, al het andere (NaN, nul, negatief, tekst) is "geen grens"', () => {
    fc.assert(fc.property(fc.anything(), (w) => {
      const g = grens(w);
      if (typeof w === 'number' && Number.isFinite(w) && w > 0) expect(g).toBe(w);
      else expect(g).toBeNull();
    }));
    // Een getal als tekst is geen getal: de API levert getallen, en tekst als '5' telt niet als grens.
    for (const tekst of ['5', '0.5', ' 7 ', '1e3']) expect(grens(tekst)).toBeNull();
  });

  it('E2: de limiet komt alleen uit de koop-config met hefboom 1, nooit uit een verkoop-config of hogere hefboom', () => {
    const verkoopOnly = { symbol: 'btc', leverageConfigs: [{ direction: 'Sell', leverageValues: [1], minStopLossPercentage: 5 }] };
    const hefboomOnly = { symbol: 'btc', leverageConfigs: [{ direction: 'Buy', leverageValues: [2, 5], minStopLossPercentage: 5 }] };
    expect(kiesLimiet(verkoopOnly)).toBeNull();
    expect(kiesLimiet(hefboomOnly)).toBeNull();
    expect(kiesLimiet({ symbol: 'btc', leverageConfigs: [] })).toBeNull();
    const goed = kiesLimiet({ symbol: 'btc', leverageConfigs: [{ direction: 'Sell', leverageValues: [1], minStopLossPercentage: 99 }, { direction: 'Buy', leverageValues: [1], minStopLossPercentage: 10, maxStopLossPercentage: 0 }] })!;
    expect(goed).toEqual({ symbool: 'BTC', bewerkbaar: true, minPct: 10, maxPct: null });
  });

  it('E3: zonder limiet verzint Kader geen advies; een entry of stop die NaN, oneindig, nul of negatief is geeft nooit ok maar een waarschuwing', () => {
    fc.assert(fc.property(positief, positief, (entry, stop) => {
      expect(bepaalStop(entry, stop, null)).toEqual({ soort: 'ok' });
    }));
    const lim: StopLossLimiet = { symbool: 'BTC', bewerkbaar: true, minPct: 10, maxPct: 50 };
    const vast: StopLossLimiet = { ...lim, bewerkbaar: false };
    for (const slecht of [NaN, 0, -5, Infinity, -Infinity]) {
      for (const l of [lim, vast, null]) {
        for (const uit of [bepaalStop(slecht, 90, l), bepaalStop(100, slecht, l), bepaalStop(100, slecht, l, 95)]) {
          expect(uit.soort).toBe('waarschuwing');
          // De uitleg zegt wat er mis is, en noemt geen verzonnen niveau.
          if (uit.soort === 'waarschuwing') expect(uit.uitleg).toMatch(/geen geldig/);
        }
      }
    }
    // etoroNiveaus houdt bij zo'n waarschuwing gewoon Kaders eigen niveaus aan.
    expect(etoroNiveaus(100, NaN, 130, lim)).toMatchObject({ aangepast: false, vast: false, uitleg: '' });
  });

  it('E12: een leeg of half getypt entryveld (geen getal boven nul) geeft geen waarschuwing; een bruikbare entry gaat gewoon door de toets', () => {
    const lim: StopLossLimiet = { symbool: 'BTC', bewerkbaar: true, minPct: 10, maxPct: 50 };
    const vast: StopLossLimiet = { ...lim, bewerkbaar: false };
    for (const l of [lim, vast, null]) {
      for (const leeg of [NaN, 0, -5, Infinity, -Infinity]) {
        expect(bepaalStopBijEntryveld(leeg, 90, l)).toEqual({ soort: 'ok' });
      }
      expect(bepaalStopBijEntryveld(100, 95, l)).toEqual(bepaalStop(100, 95, l));
      expect(bepaalStopBijEntryveld(100, NaN, l).soort).toBe('waarschuwing');
      if (l && l.bewerkbaar) expect(bepaalStopBijEntryveld(100, 105, l).soort).toBe('waarschuwing');
    }
  });

  it('E4: een stop op of boven de entry (of de koers) wordt nooit stil verschoven, maar krijgt een waarschuwing', () => {
    fc.assert(fc.property(positief, fc.double({ min: 1, max: 3, noNaN: true }), limiet, (entry, f, lim) => {
      expect(bepaalStop(entry, entry * f, lim).soort).toBe('waarschuwing');
      const koers = entry * 0.5;
      expect(bepaalStop(entry, koers * f, lim, koers).soort).toBe('waarschuwing');
    }));
  });

  it('E5: een aangepaste stop ligt altijd onder de basis, boven nul, en precies op de grens die eToro eist', () => {
    fc.assert(fc.property(positief, fc.double({ min: 0.01, max: 0.99, noNaN: true }), limiet, (entry, deel, lim) => {
      const uit = bepaalStop(entry, entry * deel, lim);
      if (uit.soort === 'aangepast') {
        expect(uit.stop).toBeLessThan(entry);
        expect(uit.stop).toBeGreaterThan(0);
        const afstand = ((entry - uit.stop) / entry) * 100;
        const opGrens = [lim.minPct, lim.maxPct].some(g => g !== null && Math.abs(g - afstand) < 1e-6);
        expect(opGrens).toBe(true);
      }
    }));
  });

  it('E6: een stop binnen de grenzen van eToro blijft ongemoeid', () => {
    fc.assert(fc.property(positief, limiet, fc.double({ min: 0.01, max: 0.99, noNaN: true }), (entry, lim, t) => {
      const min = lim.minPct ?? 0;
      const max = lim.maxPct ?? 99;
      const afstandPct = min + (max - min) * (0.05 + 0.9 * t);
      const stop = entry * (1 - afstandPct / 100);
      if (stop > 0) expect(bepaalStop(entry, stop, lim).soort).toBe('ok');
    }));
  });

  it('E7: etoroNiveaus houdt de stop onder de entry met een eindige R/R, en zonder limiet blijft Kaders eigen stop staan', () => {
    fc.assert(fc.property(positief, fc.double({ min: 0.5, max: 0.99, noNaN: true }), fc.double({ min: 1.01, max: 4, noNaN: true }), fc.option(limiet, { nil: null }), (entry, stopDeel, doelDeel, lim) => {
      const eigenStop = entry * stopDeel;
      const doel = entry * doelDeel;
      const n = etoroNiveaus(entry, eigenStop, doel, lim);
      expect(n.stop).toBeLessThan(entry);
      expect(Number.isFinite(n.rr)).toBe(true);
      expect(n.rr).toBeGreaterThanOrEqual(0);
      if (lim === null) {
        expect(n.stop).toBe(eigenStop);
        expect(n.aangepast).toBe(false);
      }
    }));
  });

  it('E8: een koop-config zonder hefboomlijst of zonder symbool levert geen limiet op; een verbod op stop aanpassen komt altijd terug als niet bewerkbaar', () => {
    expect(kiesLimiet({ leverageConfigs: [{ direction: 'Buy', leverageValues: [1] }] })).toBeNull();
    expect(kiesLimiet({ symbol: 'BTC', leverageConfigs: [{ direction: 'Buy', leverageValues: [1] }] })!.symbool).toBe('BTC');
    // Een config zonder leverageValues mag de zoektocht niet breken: de volgende telt gewoon.
    const lim = kiesLimiet({
      symbol: 'btc',
      leverageConfigs: [{ direction: 'Buy' }, { direction: 'Buy', leverageValues: [1], allowEditStopLoss: false, minStopLossPercentage: 10 }],
    });
    expect(lim).toEqual({ symbool: 'BTC', bewerkbaar: false, minPct: 10, maxPct: null });
    expect(kiesLimiet({ symbol: 'BTC', leverageConfigs: [{ direction: 'Buy', leverageValues: [1], allowEditStopLoss: true }] })!.bewerkbaar).toBe(true);
  });

  it('E9: de uitleg bij een stop aan de verkeerde kant zegt aan welke prijs hij hangt (koers of aankoopprijs)', () => {
    const lim: StopLossLimiet = { symbool: 'BTC', bewerkbaar: true, minPct: 10, maxPct: 50 };
    const zonder = bepaalStop(100, 105, lim);
    expect(zonder.soort).toBe('waarschuwing');
    expect((zonder as { uitleg: string }).uitleg).toContain('aankoopprijs');
    const met = bepaalStop(100, 125, lim, 120);
    expect(met.soort).toBe('waarschuwing');
    expect((met as { uitleg: string }).uitleg).toContain('huidige koers');
    // Op de basis zelf geldt hetzelfde: een stop op de entry is ook aan de verkeerde kant.
    expect(bepaalStop(100, 100, lim).soort).toBe('waarschuwing');
  });

  it('E10: de uitleg bij een aangepaste stop noemt de grens, de afstand en de prijs waarvan hij gemeten wordt', () => {
    const lim: StopLossLimiet = { symbool: 'BTC', bewerkbaar: true, minPct: 10, maxPct: 50 };
    const dichtbij = bepaalStop(100, 95, lim) as { stop: number; uitleg: string };
    expect(dichtbij.stop).toBeCloseTo(90, 9);
    expect(dichtbij.uitleg).toContain('minimaal 10,0% onder je aankoopprijs, jouw stop lag 5,0% eronder');
    const ver = bepaalStop(100, 30, lim) as { stop: number; uitleg: string };
    expect(ver.stop).toBeCloseTo(50, 9);
    expect(ver.uitleg).toContain('maximaal 50,0% onder je aankoopprijs, jouw stop lag 70,0% eronder');
    const metKoers = bepaalStop(100, 115, lim, 120) as { stop: number; uitleg: string };
    expect(metKoers.stop).toBeCloseTo(108, 9);
    expect(metKoers.uitleg).toContain('onder de huidige koers');
  });

  it('E11: etoroNiveaus meldt alleen een aangepaste stop als eToro hem echt verschoof, en een vaste stop alleen als eToro hem niet laat zetten', () => {
    const lim: StopLossLimiet = { symbool: 'BTC', bewerkbaar: true, minPct: 10, maxPct: null };
    const ok = etoroNiveaus(100, 85, 130, lim);
    expect(ok).toMatchObject({ stop: 85, aangepast: false, vast: false, uitleg: '' });
    expect(ok.rr).toBeCloseTo(2, 9);
    const verschoven = etoroNiveaus(100, 95, 130, lim);
    expect(verschoven.stop).toBeCloseTo(90, 9);
    expect(verschoven).toMatchObject({ aangepast: true, vast: false, uitleg: '' });
    expect(verschoven.rr).toBeCloseTo(3, 9);
    const vast = etoroNiveaus(100, 95, 130, { ...lim, bewerkbaar: false });
    expect(vast).toMatchObject({ stop: 95, aangepast: false, vast: true });
    expect(vast.uitleg).not.toBe('');
    // Stop op de entry: geen risico, dus R/R 0 in plaats van oneindig.
    expect(etoroNiveaus(100, 100, 130, null).rr).toBe(0);
  });
});
