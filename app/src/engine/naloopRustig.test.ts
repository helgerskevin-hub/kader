import { describe, it } from 'vitest';
import { assert } from '../testHulp';
import type { Candle, Trade } from './types';
import { NALOOP_KOSTEN, NaloopPositie, NaloopBoek, leegBoek, migreer, vermogen, vulAan, volg, ijkmomenten, controleerLat, latStatus, nettoR, vatNaloopSamen } from './naloopRustig';

// Omgezet uit het self-check-blok dat onderaan naloopRustig.ts stond (draaide alleen met `npx tsx` en brak nergens op af).
describe('naloopRustig', () => {
  it('zelfcontrole', () => {
    const K = NALOOP_KOSTEN;
    const dag0 = Date.UTC(2026, 10, 12, 10);
    const d = (n: number) => Date.UTC(2026, 10, 12 + n);
    const tr = (symbool: string, prijs: number, atr: number) => ({ symbool, bron: 'Binance', prijs, atr } as Trade);

    // Poort dicht: alleen prijzen bij, geen posities.
    const dicht = vulAan(leegBoek(), [tr('BTC', 100, 4)], false, dag0);
    assert(dicht.posities.length === 0 && dicht.laatstePrijs.BTC === 100, 'poort dicht: niets kopen');

    // Poort open: de vijf rustigste van zeven, gelijk verdeeld, kosten bij de instap.
    const zeven = [tr('A', 100, 10), tr('B', 100, 2), tr('C', 100, 3), tr('D', 100, 4), tr('E', 100, 5), tr('F', 100, 6), tr('BTC', 100, 1)];
    const b1 = vulAan(leegBoek(), zeven, true, dag0);
    assert(b1.posities.map(p => p.symbool).join() === 'BTC,B,C,D,E', `rustigste eerst, was ${b1.posities.map(p => p.symbool)}`);
    assert(Math.abs(b1.kas) < 1e-9 && Math.abs(vermogen(b1) - 1 / (1 + K)) < 1e-9, `alles belegd na kosten, vermogen ${vermogen(b1)}`);
    assert(vulAan(b1, zeven, true, dag0 + 1000).posities.length === 5, 'vol is vol');

    // Meelopende stop: B op 100, ATR 2, beginstop 94. 20 dagen historie op laag 90, dan stijgt hij.
    const p = b1.posities.find(x => x.symbool === 'B') as NaloopPositie;
    const hist: Candle[] = Array.from({ length: 19 }, (_, i) => ({ open: 100, high: 101, low: 90, close: 100, volume: 0, tijd: d(-19 + i) }));
    const c = (n: number, o: number, h: number, l: number, cl: number): Candle => ({ open: o, high: h, low: l, close: cl, volume: 0, tijd: d(n) });
    // Instapdag (0) laag 99: de stop wordt min(laag 20d) = 90, blijft dus 94.
    const r0 = volg(p, [...hist, c(0, 100, 101, 99, 100)], d(1));
    assert(r0.p.uitkomst === 'open' && r0.p.stop === 94 && r0.p.verwerktTot === d(0), `instapdag verwerkt, stop 94, was ${r0.p.stop}`);
    // Twintig dagen hoger: laagste punt wordt 110, dan dag 21 zakt door 110.
    const hoog = Array.from({ length: 20 }, (_, i) => c(1 + i, 120, 125, 110, 120));
    const r1 = volg(r0.p, [...hist, c(0, 100, 101, 99, 100), ...hoog, c(21, 118, 119, 105, 106)], d(22));
    assert(r1.p.uitkomst === 'stop' && r1.p.uitPrijs === 110, `meelopende stop op 110, was ${r1.p.uitkomst} ${r1.p.uitPrijs}`);
    assert(Math.abs(r1.opbrengst - p.stuks * 110 * (1 - K)) < 1e-12, 'opbrengst na kosten');
    // Netto R: (110 - 100 - 0,015 * 210) / 6.
    assert(Math.abs((nettoR(r1.p) ?? 0) - (10 - 3.15) / 6) < 1e-9, `netto R klopt niet: ${nettoR(r1.p)}`);
    // Een gap door de stop rekent met de open.
    const r2 = volg(r0.p, [...hist, c(0, 100, 101, 99, 100), c(1, 80, 85, 79, 84)], d(2));
    assert(r2.p.uitkomst === 'stop' && r2.p.uitPrijs === 80, 'gap door de stop: de open');
    // De lopende dag zet de stop nog niet.
    const r3 = volg(r0.p, [...hist, c(0, 100, 101, 99, 100), c(1, 120, 125, 110, 120)], d(1) + 3_600_000);
    assert(r3.p.uitkomst === 'open' && r3.p.verwerktTot === d(0), 'lopende dag telt niet voor de stop');

    // Wie vandaag uitging komt vandaag niet terug.
    const metUit = { ...b1, posities: b1.posities.map(x => x.symbool === 'B' ? { ...x, uitkomst: 'stop' as const, uitkomstTijd: dag0 + 1000, uitPrijs: 94 } : x), kas: 0.19 };
    assert(!vulAan(metUit, zeven, true, dag0 + 2000).posities.some(x => x.symbool === 'B' && x.uitkomst === 'open'), 'niet op dezelfde dag terug');
    assert(vulAan(metUit, zeven, true, dag0 + 2000).posities.filter(x => x.uitkomst === 'open').map(x => x.symbool).includes('F'), 'de plek gaat naar de volgende rustigste');

    const sam = vatNaloopSamen({ ...b1, laatstePrijs: { ...b1.laatstePrijs, BTC: 110 } });
    assert(sam.btcRendement !== null && Math.abs(sam.btcRendement - (110 * (1 - K)) / (100 * (1 + K)) + 1) < 1e-9, 'ijklijn BTC na kosten');

    // Migratie: een boek van versie 1 met één open positie van 0,2 tegen 1% wordt 0,2 tegen 1,5%.
    const v1 = { ...leegBoek(), versie: 1, kas: 0.8, posities: [{ ...p, stuks: 0.2 / (100 * 1.01) }] } as unknown as Parameters<typeof migreer>[0];
    const m = migreer(v1);
    assert(m.versie === 2 && Math.abs(m.kas - 0.8) < 1e-9 && Math.abs(m.posities[0].stuks - 0.2 / (100 * (1 + K))) < 1e-12, 'migratie naar 1,5%');

    // De lat: ijkmomenten 12 mei en 12 nov 2027.
    const ijk = ijkmomenten(Date.UTC(2027, 0, 1));
    assert(ijk[0] === Date.UTC(2027, 4, 12) && ijk[1] === Date.UTC(2027, 10, 12), `ijkmomenten, was ${ijk.map(x => new Date(x).toISOString())}`);
    const boek = (kas: number, piek = 1): NaloopBoek => ({ ...leegBoek(), kas, piek });
    // Voor het eerste ijkmoment telt -20% niet, erna wel; de lat blijft daarna af, ook bij herstel.
    assert(!controleerLat(boek(0.8), Date.UTC(2027, 4, 11)).latAf, 'voor het ijkmoment geen oordeel');
    const af = controleerLat(boek(0.8), Date.UTC(2027, 4, 13));
    assert(!!af.latAf && !latStatus(af, Date.UTC(2027, 4, 13)).actief, 'ijkmoment onder -10%: uit');
    assert(!!controleerLat({ ...af, kas: 2 }, Date.UTC(2027, 10, 13)).latAf, 'eenmaal af blijft af');
    assert(!controleerLat(boek(0.95), Date.UTC(2027, 4, 13)).latAf, '-5% op het ijkmoment: aan');
    // Een gemist ijkmoment wordt maar één keer bekeken: herstel na het moment telt niet als nieuw oordeel.
    const goed = controleerLat(boek(0.95), Date.UTC(2027, 4, 13));
    assert(!controleerLat({ ...goed, kas: 0.5 }, Date.UTC(2027, 4, 20)).latAf, 'tussen ijkmomenten alleen de noodrem');
    // Noodrem: van piek 2 naar 0,7 is -65%.
    assert(!!controleerLat(boek(0.7, 2), Date.UTC(2027, 0, 1)).latAf, 'noodrem voorbij -60%');
    assert(!controleerLat(boek(0.9, 2), Date.UTC(2027, 0, 1)).latAf, '-55%: geen noodrem');
  });
});
