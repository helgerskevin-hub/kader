// Geldregels van planInGeld.ts, zie docs/testregels.md (regels P1 t/m P8).
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { planInGeld, schatSluiting, inlegVoorRisico, maxBedrag, deelVanSaldo, stapGrootte, klem, greepBereik } from './planInGeld';
import { bepaalStop, type StopLossLimiet } from './etoroLimieten';

const positief = fc.double({ min: 0.0001, max: 1e6, noNaN: true });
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
