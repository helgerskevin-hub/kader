// Regels van spread.ts, zie docs/testregels.md (SP1 t/m SP5).
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { leesKoers, naarKaderKoers, spreadInR, nettoRR } from './spread';

const positief = fc.double({ min: 0.001, max: 1e6, noNaN: true });

describe('spread', () => {
  it('SP1: een koers waarbij de ask onder de bid ligt, nul is, negatief is of NaN is wordt geweigerd', () => {
    const slecht = fc.oneof(fc.constant(NaN), fc.constant(0), fc.double({ max: -1e-9, noNaN: true }));
    fc.assert(fc.property(slecht, positief, (s, goed) => {
      expect(leesKoers([{ instrumentId: 1, bid: s, ask: goed }], 1)).toBeNull();
      expect(leesKoers([{ instrumentId: 1, bid: goed, ask: s }], 1)).toBeNull();
    }));
    fc.assert(fc.property(positief, fc.double({ min: 0.001, max: 1e5, noNaN: true }), (ask, extra) => {
      expect(leesKoers([{ instrumentId: 1, bid: ask + extra, ask }], 1)).toBeNull();
    }));
  });

  it('SP2: een geldige koers wordt altijd teruggegeven met bid onder of gelijk aan ask', () => {
    fc.assert(fc.property(positief, fc.double({ min: 0, max: 1e5, noNaN: true }), (bid, spread) => {
      const k = leesKoers([{ instrumentId: 9, bid, ask: bid + spread }], 9)!;
      expect(k.bid).toBe(bid);
      expect(k.ask).toBeGreaterThanOrEqual(k.bid);
      expect(leesKoers([{ instrumentId: 9, bid, ask: bid + spread }], 10)).toBeNull();
    }));
  });

  it('SP3: terugrekenen naar Kaders koers houdt bid onder ask, en een onbruikbare factor verandert niets', () => {
    fc.assert(fc.property(positief, fc.double({ min: 0, max: 1e4, noNaN: true }), positief, (bid, spread, factor) => {
      const k = naarKaderKoers({ bid, ask: bid + spread }, factor);
      expect(k.bid).toBeLessThanOrEqual(k.ask);
    }));
    for (const f of [NaN, 0, -3, Infinity]) {
      expect(naarKaderKoers({ bid: 2, ask: 3 }, f)).toEqual({ bid: 2, ask: 3 });
    }
  });

  it('SP4: de spread in R is nooit negatief en bestaat alleen met een stop onder de entry', () => {
    fc.assert(fc.property(positief, fc.double({ min: 0, max: 100, noNaN: true }), positief, fc.double({ min: 0.001, max: 0.999, noNaN: true }), (bid, spread, entry, deel) => {
      const k = { bid, ask: bid + spread };
      const r = spreadInR(k, entry, entry * deel)!;
      expect(r).toBeGreaterThanOrEqual(0);
      expect(spreadInR(k, entry, entry * (1 + deel))).toBeNull();
      expect(spreadInR(k, entry, entry)).toBeNull();
    }));
  });

  it('SP5: de R/R na spread is nooit hoger dan de R/R zonder spread', () => {
    fc.assert(fc.property(
      positief, fc.double({ min: 0, max: 50, noNaN: true }), fc.double({ min: 1, max: 1e5, noNaN: true }),
      fc.double({ min: 0.01, max: 0.99, noNaN: true }), fc.double({ min: 1.01, max: 5, noNaN: true }),
      (bid, spread, entry, stopDeel, doelDeel) => {
        const stop = entry * stopDeel;
        const doel = entry * doelDeel;
        const netto = nettoRR({ bid, ask: bid + spread }, entry, stop, doel)!;
        const bruto = (doel - entry) / (entry - stop);
        expect(netto).toBeLessThanOrEqual(bruto + 1e-9);
      },
    ));
  });

  it('SP6: een koers uit een omhulsel of een lijst met rommel wordt gelezen of netjes geweigerd, nooit een fout', () => {
    expect(leesKoers(null, 1)).toBeNull();
    expect(leesKoers(undefined, 1)).toBeNull();
    expect(leesKoers('tekst', 1)).toBeNull();
    expect(leesKoers({ rates: [{ instrumentId: 1, bid: 99, ask: 101 }] }, 1)).toEqual({ bid: 99, ask: 101 });
    expect(leesKoers({ geenLijst: 5 }, 1)).toBeNull();
    expect(leesKoers([null, 'x', 5, { instrumentId: 1, Bid: 99, Ask: 101 }], 1)).toEqual({ bid: 99, ask: 101 });
    expect(leesKoers([{ InstrumentID: 7, bid: 1, ask: 2 }], 1)).toBeNull();
  });

  it('SP7: een oneindige ask of bid geeft geen koers; een ask gelijk aan de bid mag wel', () => {
    expect(leesKoers([{ instrumentId: 1, bid: 99, ask: Infinity }], 1)).toBeNull();
    expect(leesKoers([{ instrumentId: 1, bid: Infinity, ask: Infinity }], 1)).toBeNull();
    expect(leesKoers([{ instrumentId: 1, bid: 99, ask: 99 }], 1)).toEqual({ bid: 99, ask: 99 });
  });

  it('SP8: de R/R na spread bestaat alleen met een stop onder de entry en een risico boven nul', () => {
    const k = { bid: 100, ask: 101 };
    // Stop op de entry: geen risico, ook niet als de spread er een geeft.
    expect(nettoRR(k, 100, 100, 110)).toBeNull();
    // Stop boven de entry, maar de spread maakt het risico formeel positief: toch geen R/R.
    expect(nettoRR(k, 100, 100.5, 110)).toBeNull();
    expect(nettoRR(k, 100, 105, 110)).toBeNull();
    // Een omgekeerde koers (ask onder bid) die het risico precies op nul zet, geeft niets.
    expect(nettoRR({ bid: 101, ask: 100 }, 100, 99, 110)).toBeNull();
    expect(nettoRR({ bid: 102, ask: 100 }, 100, 99, 110)).toBeNull();
    // Normaal geval: risico 10 + 1, winst 20 - 1.
    expect(nettoRR(k, 100, 90, 120)).toBeCloseTo(19 / 11, 9);
  });

  it('SP9: de spread in R bestaat niet bij een stop op de entry of een negatief risico', () => {
    const k = { bid: 100, ask: 101 };
    expect(spreadInR(k, 100, 100)).toBeNull();
    expect(spreadInR(k, 100, 105)).toBeNull();
    expect(spreadInR(k, 100, 90)).toBeCloseTo(0.1, 9);
  });
});
