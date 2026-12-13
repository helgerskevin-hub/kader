import { describe, it } from 'vitest';
import { assert } from '../testHulp';
import { beoordeelBlootstelling } from './blootstelling';

// Omgezet uit het self-check-blok dat onderaan blootstelling.ts stond (draaide alleen met `npx tsx` en brak nergens op af).
describe('blootstelling', () => {
  it('zelfcontrole', () => {
    const zonder = beoordeelBlootstelling(500, null, 'ongunstig');
    assert(zonder.plafondPct === 20, 'het plafond hangt alleen van het klimaat af en is altijd bekend');
    assert(zonder.huidigPct === null && zonder.binnenPlafond === null,
      'zonder kapitaal hoort er geen percentage uit te komen');

    const teVeel = beoordeelBlootstelling(500, 1000, 'ongunstig');
    assert(teVeel.huidigPct === 50, `50% verwacht, was ${teVeel.huidigPct}`);
    assert(teVeel.binnenPlafond === false, '50% zit boven het plafond van 20%');
    assert(teVeel.bovenPlafondUsd === 300, `300 boven het plafond verwacht, was ${teVeel.bovenPlafondUsd}`);

    const precies = beoordeelBlootstelling(200, 1000, 'ongunstig');
    assert(precies.binnenPlafond === true, 'precies op het plafond telt als binnen');
    assert(precies.bovenPlafondUsd === 0, 'op het plafond steekt er niets bovenuit');

    const bull = beoordeelBlootstelling(1000, 1000, 'gunstig');
    assert(bull.binnenPlafond === true, 'in een gunstig klimaat is er geen plafond onder 100%');
  });
});
