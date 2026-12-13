import { describe, it } from 'vitest';
import { assert } from '../testHulp';
import { ETORO_ALIAS, naarEtoroSymbool, vanEtoroSymbool, koersFactor } from './etoroSymbolen';

// Omgezet uit het self-check-blok dat onderaan etoroSymbolen.ts stond (draaide alleen met `npx tsx` en brak nergens op af).
describe('etoroSymbolen', () => {
  it('zelfcontrole', () => {
    for (const [kader, alias] of Object.entries(ETORO_ALIAS)) {
      assert(naarEtoroSymbool(kader) === alias.symbool, `${kader} moet naar ${alias.symbool} vertalen`);
      assert(naarEtoroSymbool(kader.toLowerCase()) === alias.symbool, `${kader} in kleine letters moet ook vertalen`);
      assert(vanEtoroSymbool(alias.symbool) === kader, `${alias.symbool} moet terug naar ${kader}`);
      assert(vanEtoroSymbool(alias.symbool.toUpperCase()) === kader, `${alias.symbool.toUpperCase()} moet ook terug naar ${kader}`);
      assert(vanEtoroSymbool(alias.symbool.toLowerCase()) === kader, `${alias.symbool.toLowerCase()} moet ook terug naar ${kader}`);
      assert(koersFactor(kader) === alias.factor, `koersfactor van ${kader} moet ${alias.factor} zijn`);
    }

    // Onbekend symbool (BTC) blijft zichzelf, met factor 1.
    assert(naarEtoroSymbool('BTC') === 'BTC', 'een onbekend symbool blijft zichzelf');
    assert(vanEtoroSymbool('BTC') === 'BTC', 'een onbekend eToro-symbool blijft zichzelf');
    assert(koersFactor('BTC') === 1, 'een onbekende coin heeft factor 1');
    assert(naarEtoroSymbool('btc') === 'BTC', 'kleine letters worden hoofdletters');
  });
});
