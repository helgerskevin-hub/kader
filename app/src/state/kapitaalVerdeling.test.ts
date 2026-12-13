import { describe, it } from 'vitest';
import { assert } from '../testHulp';
import type { CopyHerkomst } from './copyOpslag';
import type { PortfolioTrade } from './portfolioTypes';
import { copyVanPerPositie, copyAandeel } from './kapitaalVerdeling';

// Omgezet uit het self-check-blok dat onderaan kapitaalVerdeling.ts stond (draaide alleen met `npx tsx` en brak nergens op af).
describe('kapitaalVerdeling', () => {
  it('zelfcontrole', () => {
    const basis = { tijd: 0, entryPrijs: 100, status: 'open', bron: 'etoro', etoroOmgeving: 'demo' } as unknown as PortfolioTrade;
    const trades: PortfolioTrade[] = [
      { ...basis, id: 'a', symbool: 'BTC', aantalCoins: 1, etoroPositionID: 1 },
      { ...basis, id: 'b', symbool: 'ETH', aantalCoins: 2, etoroPositionID: 2 },
      // Zelfde positionID, andere omgeving: telt niet als copy.
      { ...basis, id: 'c', symbool: 'SOL', bedragUsd: 50, etoroPositionID: 3, etoroOmgeving: 'real' },
    ];
    const herkomst = [
      { verzoekId: 'x', username: 'jan', bronPositieId: 9, symbool: 'ETH', omgeving: 'demo', tijd: 0, etoroPositionID: 2 },
      { verzoekId: 'y', username: 'piet', bronPositieId: 8, symbool: 'SOL', omgeving: 'demo', tijd: 0, etoroPositionID: 3 },
    ] as CopyHerkomst[];
    const a = copyAandeel({ trades, herkomst, livePrijzen: { ETH: 150 }, omgeving: 'demo', copyTraderUsd: 100 });
    assert(a.kaderCopies === 1, `een Kader-copy, was ${a.kaderCopies}`);
    assert(a.copiesUsd === 400, `2 x 150 live + 100 CopyTrader, was ${a.copiesUsd}`);
    assert(copyVanPerPositie(herkomst, 'demo').get(2) === 'jan', 'copy van per positie');
    assert(copyVanPerPositie(herkomst, 'real').size === 0, 'andere omgeving telt niet');
    assert(copyAandeel({ trades: [], herkomst: [], livePrijzen: {}, omgeving: 'demo', copyTraderUsd: -5 }).copiesUsd === 0, 'nooit negatief');
  });
});
