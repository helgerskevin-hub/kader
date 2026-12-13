import { describe, it } from 'vitest';
import { assert } from '../testHulp';
import { genereerKoopadvies } from './coinInfo';

// Omgezet uit het self-check-blok dat onderaan coinInfo.ts stond (draaide alleen met `npx tsx` en brak nergens op af).
describe('coinInfo', () => {
  it('zelfcontrole', () => {
    const koop = genereerKoopadvies({ score: 90, rsi: 60, trendOp: true, macdBullish: true, volumeRatio: 1.6 });
    assert(koop.label === 'Sterke koop' && koop.kleur === 'groen', 'een sterke coin is een sterke koop');
    assert(genereerKoopadvies({ score: 20 }).kleur === 'rood', 'een zwakke coin is rood');
  });
});
