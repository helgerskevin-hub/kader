import { describe, it } from 'vitest';
import { assert } from '../testHulp';
import type { Candle } from './types';
import {samenhangVan, dagRendementen, correlatie, effectiefAantal, berekenSpreiding, sterkMeeMet, opsomming} from './correlatie';

// Omgezet uit het self-check-blok dat onderaan correlatie.ts stond (draaide alleen met `npx tsx` en brak nergens op af).
describe('correlatie', () => {
  it('zelfcontrole', () => {
    const DAG_MS = 86_400_000;
    // Vaste pseudo-willekeur, zodat de check elke keer hetzelfde doet.
    let zaad = 7;
    const rnd = () => ((zaad = (zaad * 16807) % 2147483647) / 2147483647) - 0.5;
    const reeks = (rendementen: number[]): Candle[] => {
      let p = 100;
      return [p, ...rendementen.map(r => (p *= 1 + r))].map((close, i) => ({ open: close, high: close, low: close, close, volume: 0, tijd: i * DAG_MS }));
    };
    const markt = Array.from({ length: 40 }, () => rnd() * 0.06);
    const ruis = () => Array.from({ length: 40 }, () => rnd() * 0.06);
    const koersen: Record<string, Candle[]> = {
      BTC: reeks(markt),
      ETH: reeks(markt.map(m => m * 1.2 + rnd() * 0.005)),   // bijna gelijk aan BTC
      SOL: reeks(markt.map(m => m * 1.5 + rnd() * 0.008)),
      DOGE: reeks(ruis()),                                     // eigen pad
    };
    const eth = correlatie(dagRendementen(koersen.ETH), dagRendementen(koersen.BTC))!;
    const doge = correlatie(dagRendementen(koersen.DOGE), dagRendementen(koersen.BTC))!;
    assert(eth > 0.9, `ETH hoort sterk mee te bewegen, was ${eth}`);
    assert(Math.abs(doge) < 0.5, `DOGE hoort los te staan, was ${doge}`);
    assert(samenhangVan(0.85) === 'sterk' && samenhangVan(0.5) === 'matig' && samenhangVan(0.1) === 'zwak', 'woorden');
    assert(effectiefAantal(5, 1) === 1 && effectiefAantal(5, 0) === 5 && Math.abs(effectiefAantal(5, 0.53) - 1.6) < 0.01, 'effectief aantal');
    assert(effectiefAantal(3, -0.4) === 3, 'negatieve correlatie telt als 0');

    const samen = berekenSpreiding(['ETH', 'SOL', 'BTC'], koersen)!;
    assert(samen.effectief < 1.2, `drie die samen bewegen zijn ongeveer één weddenschap, was ${samen.effectief}`);
    assert(samen.perPositie[0].symbool === 'BTC', 'BTC bovenaan met 1');
    const los = berekenSpreiding(['ETH', 'DOGE'], koersen)!;
    assert(los.effectief > 1.4, `twee losse zijn bijna twee, was ${los.effectief}`);
    assert(berekenSpreiding(['ETH'], koersen) === null, 'een positie: niets te spreiden');
    assert(sterkMeeMet('SOL', ['ETH', 'DOGE', 'SOL'], koersen).join() === 'ETH', 'SOL beweegt sterk mee met ETH');
    assert(opsomming(['ETH', 'SOL', 'LINK']) === 'ETH, SOL en LINK', 'opsomming');
    assert(correlatie(dagRendementen(koersen.ETH, 10), dagRendementen(koersen.BTC, 10)) === null, 'te weinig dagen');
  });
});
