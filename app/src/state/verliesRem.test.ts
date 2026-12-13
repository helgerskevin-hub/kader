import { describe, it } from 'vitest';
import { assert } from '../testHulp';
import type { PortfolioTrade } from './portfolioTypes';
import { bepaalRem } from './verliesRem';

// Omgezet uit het self-check-blok dat onderaan verliesRem.ts stond (draaide alleen met `npx tsx` en brak nergens op af).
describe('verliesRem', () => {
  it('zelfcontrole', () => {
    const UUR = 60 * 60 * 1000;
    const nu = Date.UTC(2026, 10, 5, 12);
    const t = (symbool: string, exit: number, uurGeleden: number, extra: Partial<PortfolioTrade> = {}): PortfolioTrade => ({
      id: symbool + uurGeleden, symbool, naam: '', entryPrijs: 100, stopLoss: 90, takeProfit: 130, rr: 3, datum: '',
      status: exit >= 100 ? 'gewonnen' : 'verloren', exitPrijs: exit, slotTijd: nu - uurGeleden * UUR, bron: 'etoro', ...extra,
    });
    const drieVerlies = [t('A', 90, 1), t('B', 95, 5), t('C', 97, 9), t('D', 120, 20)];
    const rem = bepaalRem(drieVerlies, 'real', null, nu);
    assert(rem !== null && rem.anker === nu - UUR && rem.tot === nu + 23 * UUR, 'drie verliezen op rij geeft rem tot 24 u na de laatste');
    assert(bepaalRem(drieVerlies, 'real', nu - UUR, nu) === null, 'opgeheven rem blijft uit');
    assert(bepaalRem(drieVerlies, 'real', null, nu + 23 * UUR + 1) === null, 'na 24 uur voorbij');
    assert(bepaalRem([t('A', 90, 1), t('B', 99, 5), t('C', 97, 9)], 'real', null, nu) === null, '-0.1 R telt niet als verlies');
    assert(bepaalRem([t('A', 90, 1), t('B', 95, 5), t('C', 120, 9), t('D', 90, 12)], 'real', null, nu) === null, 'winst breekt de reeks');
    assert(bepaalRem([t('A', 90, 1), t('X', 50, 3, { stopLoss: 0 }), t('B', 95, 5), t('C', 97, 9)], 'real', null, nu) !== null, 'trade zonder stop slaan we over');
    assert(bepaalRem([t('A', 90, 1), t('B', 95, 5)], 'real', null, nu) === null, 'twee is te weinig');
    assert(bepaalRem(drieVerlies.map(x => ({ ...x, bron: 'handmatig' as const })), 'demo', null, nu) === null, 'handmatig telt niet in demo');
  });
});
