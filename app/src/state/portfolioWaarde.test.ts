import { describe, it } from 'vitest';
import { assert } from '../testHulp';
import { PortfolioTrade } from './portfolioTypes';
import { KoersPunt } from './periodeResultaat';
import {Momentopname, dagSleutel, metMomentopname, berekenWaardeReeks} from './portfolioWaarde';

// Omgezet uit het self-check-blok dat onderaan portfolioWaarde.ts stond (draaide alleen met `npx tsx` en brak nergens op af).
describe('portfolioWaarde', () => {
  it('zelfcontrole', () => {
    const DAG_MS = 86_400_000;
    const nu = new Date(2026, 9, 18, 15, 0).getTime();
    const dagen = (n: number) => nu - n * DAG_MS;
    const reeks = (prijs: (d: number) => number): KoersPunt[] =>
      Array.from({ length: 40 }, (_, i) => ({ tijd: new Date(2026, 9, 18 - 39 + i, 0, 0).getTime(), close: prijs(39 - i) }));

    const basis = {
      id: 'x', naam: 'Bitcoin', stopLoss: 0, takeProfit: 0, rr: 0, datum: '', bron: 'etoro' as const,
    };
    // Tien dagen geleden 1 BTC gekocht op 100. De koers stijgt elke dag 1: vandaag 100 + 10 = 110.
    const btc: PortfolioTrade = { ...basis, symbool: 'BTC', entryPrijs: 100, aantalCoins: 1, status: 'open', openTijd: dagen(10) };
    const koersen = { BTC: reeks(d => 100 + (10 - d)) };

    // ---------- Terugrekenen vanaf nu ----------
    const r1 = berekenWaardeReeks({ trades: [btc], koersen, livePrijzen: { BTC: 110 }, momentopnames: [], nu, waardeNu: 1000 });
    assert(r1[r1.length - 1].waarde === 1000 && !r1[r1.length - 1].berekend, 'het laatste punt is de waarde van nu');
    const gisteren = r1[r1.length - 2];
    assert(Math.abs(gisteren.waarde - 999) < 1e-9 && gisteren.berekend,
      `gisteren stond BTC 1 lager, dus 999, was ${gisteren.waarde}`);
    assert(r1.every(p => p.waarde <= 1000), 'bij een stijgende koers ligt het verleden lager');

    // ---------- Een gesloten trade ----------
    // Vijf dagen geleden met 50 winst gesloten: vóór die dag was die 50 er nog niet.
    const eth: PortfolioTrade = {
      ...basis, id: 'e', symbool: 'ETH', entryPrijs: 10, aantalCoins: 5, status: 'gewonnen',
      openTijd: dagen(20), slotTijd: dagen(5), resultaatUsd: 50,
    };
    const ethKoers = { ...koersen, ETH: reeks(() => 10) };
    const r2 = berekenWaardeReeks({ trades: [eth], koersen: ethKoers, livePrijzen: {}, momentopnames: [], nu, waardeNu: 500 });
    const voor = r2.find(p => p.tijd < dagen(6));
    const na = r2.find(p => p.tijd > dagen(4) && p.tijd < nu);
    assert(voor !== undefined && Math.abs(voor.waarde - 450) < 1e-9, `vóór het sluiten 450, was ${voor?.waarde}`);
    assert(na !== undefined && Math.abs(na.waarde - 500) < 1e-9, `na het sluiten 500, was ${na?.waarde}`);

    // ---------- Momentopnames gaan voor ----------
    const opname: Momentopname = { dag: dagSleutel(dagen(3)), tijd: dagen(3), waarde: 2000 };
    const r3 = berekenWaardeReeks({ trades: [btc], koersen, livePrijzen: { BTC: 110 }, momentopnames: [opname], nu, waardeNu: 1000 });
    const opDag3 = r3.find(p => dagSleutel(p.tijd) === opname.dag);
    assert(opDag3?.waarde === 2000 && !opDag3.berekend, 'een momentopname staat er letterlijk in');
    // De dag ervoor rekent vanaf de opname, niet vanaf nu: 2000 min 1 koerspunt.
    const opDag4 = r3.find(p => dagSleutel(p.tijd) === dagSleutel(dagen(4)));
    assert(opDag4 !== undefined && Math.abs(opDag4.waarde - 1999) < 1e-9, `vóór een opname telt die opname, was ${opDag4?.waarde}`);

    // ---------- Zonder saldo en zonder opnames geen lijn ----------
    const r4 = berekenWaardeReeks({ trades: [btc], koersen, livePrijzen: { BTC: 110 }, momentopnames: [], nu, waardeNu: null });
    assert(r4.length === 0, 'zonder bekend totaal valt er niets te verzinnen');

    // ---------- Momentopnames bijhouden ----------
    let lijst = metMomentopname([], nu, 1);
    lijst = metMomentopname(lijst, nu + 1000, 2);
    assert(lijst.length === 1 && lijst[0].waarde === 2, 'per dag één opname, de laatste wint');
  });
});
