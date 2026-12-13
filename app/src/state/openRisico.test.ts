import { describe, it } from 'vitest';
import { assert } from '../testHulp';
import type { PortfolioTrade } from './portfolioTypes';
import { berekenOpenRisico, alsPctVan } from './openRisico';

// Omgezet uit het self-check-blok dat onderaan openRisico.ts stond (draaide alleen met `npx tsx` en brak nergens op af).
describe('openRisico', () => {
  it('zelfcontrole', () => {
    const basis = { naam: '', rr: 3, datum: '', takeProfit: 0, id: 'x' } as const;
    const trades: PortfolioTrade[] = [
      { ...basis, symbool: 'BTC', entryPrijs: 100, stopLoss: 90, aantalCoins: 2, status: 'open', bron: 'etoro' },
      { ...basis, symbool: 'SOL', entryPrijs: 50, stopLoss: 55, aantalCoins: 1, status: 'open', bron: 'etoro' },
      { ...basis, symbool: 'ADA', entryPrijs: 10, stopLoss: 0, aantalCoins: 5, status: 'open', bron: 'etoro' },
      { ...basis, symbool: 'ETH', entryPrijs: 20, stopLoss: 18, bedragUsd: 200, status: 'open', bron: 'handmatig' },
      { ...basis, symbool: 'DOT', entryPrijs: 20, stopLoss: 10, aantalCoins: 1, status: 'verloren', bron: 'etoro' },
    ];
    const echt = berekenOpenRisico(trades, 'real');
    assert(echt.risicoUsd === 20 + 20, `echt risico 40, kreeg ${echt.risicoUsd}`);
    assert(echt.metRisico === 2, 'twee posities met risico');
    assert(echt.zonderRisico.join() === 'SOL', 'stop boven instap telt als 0');
    assert(echt.zonderStop.join() === 'ADA', 'zonder stop apart');
    const demo = berekenOpenRisico(trades, 'demo');
    assert(demo.risicoUsd === 20, 'handmatige trade telt niet in demo');
    assert(alsPctVan(40, 1000) === 4, '4% van 1000');
    assert(alsPctVan(40, null) === null, 'zonder kapitaal geen pct');
  });
});
