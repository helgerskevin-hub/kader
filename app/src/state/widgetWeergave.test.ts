import { describe, it } from 'vitest';
import { assert } from '../testHulp';
import { STANDAARD_WEERGAVE, leesWeergave, pasToe } from './widgetWeergave';

// Omgezet uit het self-check-blok dat onderaan widgetWeergave.ts stond (draaide alleen met `npx tsx` en brak nergens op af).
describe('widgetWeergave', () => {
  it('zelfcontrole', () => {
    const check = (ok: boolean, m: string) => { if (!ok) throw new Error(m); };
    check(leesWeergave(null, false).hoofdgetal === 'pct', 'standaard procenten');
    check(leesWeergave({ hoofdgetal: 'usd', indeling: 'vermogen' }, false).hoofdgetal === 'pct', 'zonder bedragen geen dollars');
    check(leesWeergave({ indeling: 'vermogen' }, false).indeling === 'resultaat', 'zonder bedragen geen vermogen');
    check(leesWeergave({ aantal: 9, volgorde: 'raar' }, true).aantal === 3, 'onzin valt terug');
    check(pasToe(STANDAARD_WEERGAVE, { hoofdgetal: 'usd' }).bedragen, 'dollars kiezen zet bedragen aan');
    check(pasToe(STANDAARD_WEERGAVE, { indeling: 'vermogen' }).bedragen, 'vermogen zet bedragen aan');
    const uit = pasToe({ ...STANDAARD_WEERGAVE, bedragen: true, hoofdgetal: 'usd', indeling: 'vermogen' }, { bedragen: false });
    check(uit.hoofdgetal === 'pct' && uit.indeling === 'resultaat', 'bedragen uit: terug naar procenten');
  });
});
