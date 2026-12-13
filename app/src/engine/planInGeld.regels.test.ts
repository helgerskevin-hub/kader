// Geldregels van planInGeld.ts, zie docs/testregels.md (regels P1 t/m P12).
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { planInGeld, schatSluiting, inlegVoorRisico, maxBedrag, deelVanSaldo, stapGrootte, klem, greepBereik, opStap, alsVeldTekst, zonderExponent } from './planInGeld';
import { bepaalStop, type StopLossLimiet } from './etoroLimieten';

const positief = fc.double({ min: 1e-9, max: 1e6, noNaN: true });
const onbruikbaar = fc.oneof(fc.constant(NaN), fc.constant(Infinity), fc.constant(-Infinity), fc.constant(0), fc.double({ max: -1e-9, noNaN: true }));

describe('planInGeld', () => {
  it('P1: NaN, oneindig, nul of negatief als bedrag of entry geeft geen plan', () => {
    fc.assert(fc.property(onbruikbaar, positief, (slecht, goed) => {
      expect(planInGeld({ bedrag: slecht, entry: goed, stop: goed * 0.9, doel: goed * 1.2 })).toBeNull();
      expect(planInGeld({ bedrag: goed, entry: slecht, stop: goed * 0.9, doel: goed * 1.2 })).toBeNull();
    }));
  });

  it('P2: bij de stop verlies je nooit meer dan je inleg, en het is echt een verlies', () => {
    fc.assert(fc.property(positief, positief, fc.double({ min: 0.001, max: 0.999, noNaN: true }), (bedrag, entry, deel) => {
      const plan = planInGeld({ bedrag, entry, stop: entry * deel });
      expect(plan!.bijStop!).toBeLessThan(0);
      expect(plan!.bijStop!).toBeGreaterThanOrEqual(-bedrag * (1 + 1e-9));
    }));
  });

  it('P3: een hoger doel geeft nooit minder winst, en winst en verlies schalen met de inleg', () => {
    fc.assert(fc.property(positief, positief, fc.double({ min: 1.001, max: 5, noNaN: true }), fc.double({ min: 1.001, max: 5, noNaN: true }), (bedrag, entry, a, b) => {
      const laag = planInGeld({ bedrag, entry, doel: entry * Math.min(a, b) })!;
      const hoog = planInGeld({ bedrag, entry, doel: entry * Math.max(a, b) })!;
      expect(hoog.bijDoel!).toBeGreaterThanOrEqual(laag.bijDoel!);
      expect(laag.bijDoel!).toBeGreaterThan(0);
      const dubbel = planInGeld({ bedrag: bedrag * 2, entry, doel: entry * Math.min(a, b) })!;
      expect(dubbel.bijDoel!).toBeCloseTo(laag.bijDoel! * 2, 6);
    }));
  });

  it('P4: de R/R bestaat alleen met een stop onder en een doel boven de entry, en is dan eindig en positief', () => {
    fc.assert(fc.property(positief, positief, fc.double({ min: 0.01, max: 3, noNaN: true }), fc.double({ min: 0.01, max: 3, noNaN: true }), (bedrag, entry, s, d) => {
      const plan = planInGeld({ bedrag, entry, stop: entry * s, doel: entry * d })!;
      if (s < 1 && d > 1) {
        expect(Number.isFinite(plan.rr)).toBe(true);
        expect(plan.rr!).toBeGreaterThan(0);
      } else {
        expect(plan.rr).toBeNull();
      }
    }));
  });

  it('P5: de inleg bij een risicopercentage laat het verlies bij de stop nooit boven dat percentage van het kapitaal uitkomen', () => {
    fc.assert(fc.property(
      fc.double({ min: 10, max: 1e7, noNaN: true }), fc.double({ min: 0.1, max: 10, noNaN: true }),
      positief, fc.double({ min: 0.01, max: 0.99, noNaN: true }),
      (kapitaal, risicoPct, entry, deel) => {
        const stop = entry * deel;
        const inleg = inlegVoorRisico(kapitaal, risicoPct, entry, stop)!;
        expect(inleg).toBeGreaterThanOrEqual(0);
        const verlies = inleg * ((entry - stop) / entry);
        expect(verlies).toBeLessThanOrEqual((kapitaal * risicoPct) / 100 + 1e-6);
      },
    ));
  });

  it('P6: zonder bruikbaar kapitaal, percentage, entry of stop onder de entry komt er geen inleg uit (NaN wordt geweigerd)', () => {
    fc.assert(fc.property(onbruikbaar, positief, (slecht, goed) => {
      expect(inlegVoorRisico(slecht, 1, goed, goed * 0.9)).toBeNull();
      expect(inlegVoorRisico(goed, slecht, goed, goed * 0.9)).toBeNull();
      expect(inlegVoorRisico(goed, 1, slecht, goed * 0.9)).toBeNull();
      expect(inlegVoorRisico(goed, 1, goed, slecht)).toBeNull();
    }));
    fc.assert(fc.property(positief, fc.double({ min: 1, max: 3, noNaN: true }), (entry, factor) => {
      expect(inlegVoorRisico(1000, 1, entry, entry * factor)).toBeNull();
    }));
  });

  it('P7: de inleg is nooit groter dan het saldo, ook niet na de kostenmarge', () => {
    fc.assert(fc.property(
      fc.double({ min: 0.01, max: 1e7, noNaN: true }), fc.double({ min: 1, max: 1.2, noNaN: true }), fc.double({ min: 0, max: 1, noNaN: true }),
      (saldo, marge, deel) => {
        const max = maxBedrag(saldo, marge);
        expect(max).toBeGreaterThanOrEqual(0);
        expect(max).toBeLessThanOrEqual(saldo);
        expect(max * marge).toBeLessThanOrEqual(saldo);
        const stuk = deelVanSaldo(saldo, deel, marge);
        expect(stuk).toBeGreaterThanOrEqual(0);
        expect(stuk).toBeLessThanOrEqual(max);
      },
    ));
  });

  it('P8: een onbruikbaar saldo geeft inleg nul, nooit NaN', () => {
    fc.assert(fc.property(onbruikbaar, (slecht) => {
      expect(maxBedrag(slecht, 1.02)).toBe(0);
      expect(deelVanSaldo(slecht, 0.5, 1.02)).toBe(0);
    }));
  });

  it('P9: een sluiting teruggeven kan alleen met bruikbare getallen, en terug = inleg + resultaat', () => {
    fc.assert(fc.property(onbruikbaar, positief, (slecht, goed) => {
      expect(schatSluiting({ inleg: slecht, aantal: goed, entry: goed, prijs: goed })).toBeNull();
      expect(schatSluiting({ inleg: goed, aantal: goed, entry: goed, prijs: slecht })).toBeNull();
    }));
    fc.assert(fc.property(positief, positief, positief, positief, (inleg, aantal, entry, prijs) => {
      const s = schatSluiting({ inleg, aantal, entry, prijs })!;
      expect(s.terug).toBeCloseTo(inleg + s.resultaat, 6);
    }));
  });

  it('P10: de stapgrootte is positief en ongeveer een kwart procent van de prijs (hooguit 2,5 keer te grof)', () => {
    fc.assert(fc.property(fc.double({ min: 1e-9, max: 1e7, noNaN: true }), (prijs) => {
      const stap = stapGrootte(prijs);
      expect(stap).toBeGreaterThan(0);
      expect(stap).toBeGreaterThanOrEqual(prijs * 0.0025 * (1 - 1e-9));
      expect(stap).toBeLessThanOrEqual(prijs * 0.0025 * 2.5 * (1 + 1e-9));
    }));
    expect(stapGrootte(NaN)).toBe(0);
  });

  it('P11: klem houdt een waarde altijd binnen het bereik', () => {
    fc.assert(fc.property(fc.double({ noNaN: true, min: -1e6, max: 1e6 }), positief, positief, (w, a, b) => {
      const bereik = { min: Math.min(a, b), max: Math.max(a, b) };
      const k = klem(w, bereik);
      expect(k).toBeGreaterThanOrEqual(bereik.min);
      expect(k).toBeLessThanOrEqual(bereik.max);
    }));
  });

  it('P12: een greep kan alleen een stop onder de koers en een doel boven de koers kiezen, en bepaalStop keurt elk punt goed', () => {
    const limiet = fc.record({
      symbool: fc.constant('BTC'), bewerkbaar: fc.constant(true),
      minPct: fc.option(fc.double({ min: 0.5, max: 30, noNaN: true }), { nil: null }),
      maxPct: fc.option(fc.double({ min: 31, max: 95, noNaN: true }), { nil: null }),
    }) as fc.Arbitrary<StopLossLimiet>;
    fc.assert(fc.property(positief, fc.double({ min: 0.5, max: 2, noNaN: true }), limiet, (entry, f, lim) => {
      const live = entry * f;
      const stap = stapGrootte(live);
      const b = greepBereik({ entry, live, referentie: live, limiet: lim, stap });
      expect(b.doel!.min).toBeGreaterThan(live);
      if (b.stop) {
        expect(b.stop.min).toBeGreaterThan(0);
        expect(b.stop.min).toBeLessThanOrEqual(b.stop.max);
        expect(b.stop.max).toBeLessThan(live);
        for (const w of [b.stop.min, (b.stop.min + b.stop.max) / 2, b.stop.max]) {
          expect(bepaalStop(entry, w, lim, live).soort).toBe('ok');
        }
      }
    }));
  });
});

describe('planInGeld: grenzen en afronding', () => {
  const limiet = (minPct: number | null, maxPct: number | null): StopLossLimiet => ({ symbool: 'BTC', bewerkbaar: true, minPct, maxPct });

  it('P13: een R/R bestaat alleen als de stop echt verlies geeft en het doel echt winst; op de entry zelf is er geen R/R', () => {
    expect(planInGeld({ bedrag: 100, entry: 100, stop: 100, doel: 120 })!.rr).toBeNull();
    expect(planInGeld({ bedrag: 100, entry: 100, stop: 90, doel: 100 })!.rr).toBeNull();
    expect(planInGeld({ bedrag: 100, entry: 100, stop: 90, doel: 95 })!.rr).toBeNull();
    expect(planInGeld({ bedrag: 100, entry: 100, stop: 90, doel: 130 })!.rr).toBeCloseTo(3, 9);
    expect(planInGeld({ bedrag: 100, entry: 100, stop: 90 })!.rr).toBeNull();
    expect(planInGeld({ bedrag: 100, entry: 100, doel: 130 })!.rr).toBeNull();
  });

  it('P14: de stapgrootte springt pas naar de volgende stap als het doel er echt boven ligt', () => {
    // 0,25% van 400 is precies 1: een stap van 1, niet van 2.
    expect(stapGrootte(400)).toBe(1);
    expect(stapGrootte(800)).toBe(2);
    expect(stapGrootte(2000)).toBe(5);
    expect(stapGrootte(4000)).toBe(10);
    expect(stapGrootte(3000)).toBe(10);
  });

  it('P15: op het raster afronden laat een onbruikbare stap met rust en rondt anders af op de stap', () => {
    expect(opStap(1.234, 0)).toBe(1.234);
    expect(opStap(1.234, NaN)).toBe(1.234);
    expect(opStap(0.30000000000000004, 0.1)).toBe(0.3);
    expect(opStap(148.62, 0.5)).toBe(148.5);
  });

  it('P16: een veldtekst blijft binnen het bereik, op de rand zelf blijft hij staan, en een onbruikbare invoer geeft geen verzonnen tekst', () => {
    expect(alsVeldTekst(NaN, 1, null)).toBe('');
    expect(alsVeldTekst(Infinity, 1, null)).toBe('');
    expect(alsVeldTekst(1.5, 0, null)).toBe('1.5');
    expect(alsVeldTekst(NaN, 0, null)).toBe('');
    expect(alsVeldTekst(Infinity, 0, null)).toBe('');
    const bereik = { min: 10, max: 20 };
    expect(alsVeldTekst(20, 1, bereik)).toBe('20');
    expect(alsVeldTekst(10, 1, bereik)).toBe('10');
    // Net buiten het bereik: een raster-tik (0,01 bij stap 1) terug naar binnen.
    expect(alsVeldTekst(20.04, 1, bereik)).toBe('20.03');
    expect(alsVeldTekst(9.96, 1, bereik)).toBe('9.97');
    expect(alsVeldTekst(15.04, 1, null)).toBe('15.04');
    expect(alsVeldTekst(15.04, 1, bereik)).toBe('15.04');
    expect(alsVeldTekst(25.04, 1, null)).toBe('25.04');
  });

  it('P17: een niveau als tekst heeft nooit een exponent en nooit weggevallen cijfers voor de komma', () => {
    expect(zonderExponent(NaN)).toBe('');
    expect(zonderExponent(Infinity)).toBe('');
    expect(zonderExponent(0)).toBe('0');
    expect(zonderExponent(5e-7)).toBe('0.0000005');
    expect(zonderExponent(100)).toBe('100');
    expect(zonderExponent(1e10)).toBe('10000000000');
    expect(zonderExponent(123456789012)).toBe('123456789012');
    expect(zonderExponent(0.25)).toBe('0.25');
  });

  it('P18: de greep heeft zonder bruikbare entry of stap niets te slepen', () => {
    expect(greepBereik({ entry: NaN, stap: 1, limiet: null })).toEqual({ stop: null, doel: null });
    expect(greepBereik({ entry: 100, stap: NaN, limiet: null })).toEqual({ stop: null, doel: null });
    expect(greepBereik({ entry: 0, stap: 1, limiet: null })).toEqual({ stop: null, doel: null });
    expect(greepBereik({ entry: 100, stap: 0, limiet: null })).toEqual({ stop: null, doel: null });
    expect(greepBereik({ entry: 100, stap: 1, limiet: null }).doel).not.toBeNull();
  });

  it('P19: zonder koers en zonder grens heeft de stop alleen een onderkant (een stap boven nul); met een koers ligt hij minstens een stap eronder', () => {
    expect(greepBereik({ entry: 100, stap: 1, limiet: null }).stop).toEqual({ min: 1, max: Infinity });
    // Precies een enkel punt is nog een bereik: koers 2 met stap 1 laat alleen stop 1 toe.
    expect(greepBereik({ entry: 100, live: 2, stap: 1, limiet: null }).stop).toEqual({ min: 1, max: 1 });
    expect(greepBereik({ entry: 100, live: 1.5, stap: 1, limiet: null }).stop).toBeNull();
  });

  it('P20: een eToro-grens zonder minimum houdt de stop een stap onder de basis, zonder maximum blijft de onderkant bij een stap boven nul', () => {
    const zonderMin = greepBereik({ entry: 100, stap: 1, limiet: limiet(null, 50) });
    expect(zonderMin.stop!.max).toBe(99);
    expect(zonderMin.stop!.min).toBeCloseTo(50, 6);
    const zonderMax = greepBereik({ entry: 100, stap: 1, limiet: limiet(10, null) });
    expect(zonderMax.stop!.min).toBe(1);
    expect(zonderMax.stop!.max).toBeCloseTo(90, 6);
    const beide = greepBereik({ entry: 100, stap: 1, limiet: limiet(10, 50) });
    expect(beide.stop!.min).toBeCloseTo(50, 6);
    expect(beide.stop!.max).toBeCloseTo(90, 6);
    expect(greepBereik({ entry: 100, stap: 1, limiet: { symbool: 'BTC', bewerkbaar: false, minPct: 10, maxPct: 50 } }).stop).toBeNull();
  });

  it('P21: de live koers en het plafond houden de stop een stap eronder', () => {
    expect(greepBereik({ entry: 100, live: 90, stap: 1, limiet: null }).stop).toEqual({ min: 1, max: 89 });
    expect(greepBereik({ entry: 100, plafond: 80, stap: 1, limiet: null }).stop).toEqual({ min: 1, max: 79 });
    expect(greepBereik({ entry: 100, live: 90, stap: 1, limiet: null }).doel).toEqual({ min: 91, max: Infinity });
    expect(greepBereik({ entry: 100, stap: 1, limiet: null }).doel).toEqual({ min: 1, max: Infinity });
  });

  it('P22: Max bedrag blijft precies op het saldo staan als dat zonder kostenmarge uitkomt, en geeft bij een saldo onder een cent niets', () => {
    expect(maxBedrag(10, 1)).toBe(10);
    expect(maxBedrag(0.005, 1.02)).toBe(0);
    expect(maxBedrag(14.28, 1.02)).toBe(13.99);
    expect(maxBedrag(14.28, 1.02) * 1.02).toBeLessThanOrEqual(14.28);
  });
});
