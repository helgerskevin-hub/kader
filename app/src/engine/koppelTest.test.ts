import { describe, it } from 'vitest';
import { assert } from '../testHulp';
import { bouwKoppelBeeld } from './koppelTest';

// Omgezet uit het self-check-blok dat onderaan koppelTest.ts stond (draaide alleen met `npx tsx` en brak nergens op af).
describe('koppelTest', () => {
  it('zelfcontrole', () => {
    const alles = bouwKoppelBeeld({
      soort: 'getest',
      magSchrijven: { demo: true, real: true },
      omgeving: { demo: { ok: true, posities: 3 }, real: { ok: true, posities: 1 } },
    });
    assert(alles.kanOpslaan && alles.foutstaat === null, 'alles werkt: opslaan mag');
    assert(alles.rijen.length === 5, 'vijf rijen');
    assert(alles.rijen[1].waarde === '3 posities' && alles.rijen[2].waarde === '1 positie', 'aantal posities, enkelvoud klopt');
    assert(alles.rijen[3].waarde === 'mag' && alles.rijen[4].waarde === 'mag', 'schrijfrecht uit de scopes');

    const leesDemo = bouwKoppelBeeld({
      soort: 'getest',
      magSchrijven: { demo: false, real: false },
      omgeving: { demo: { ok: true, posities: 0 }, real: { ok: true, posities: 0 } },
    });
    assert(leesDemo.kanOpslaan, 'leessleutel mag bewaard worden');
    assert(leesDemo.rijen[3].staat === 'nee' && leesDemo.rijen[4].staat === 'nee', 'leessleutel: handelen mag niet');

    const eenFaalt = bouwKoppelBeeld({
      soort: 'getest',
      magSchrijven: { demo: true, real: true },
      omgeving: { demo: { ok: true, posities: 2 }, real: { ok: false, fout: 'Geweigerd.' } },
    });
    assert(eenFaalt.kanOpslaan && eenFaalt.foutstaat === null, 'één omgeving werkt: opslaan mag, zoals voorheen');
    assert(eenFaalt.rijen[2].staat === 'fout' && eenFaalt.rijen[2].sub === 'Geweigerd.', 'de echte foutregel staat bij de rij');
    assert(eenFaalt.rijen[4].waarde === 'mag niet', 'geen handelen in een omgeving die niet werkt');

    const beideFalen = bouwKoppelBeeld({
      soort: 'getest',
      magSchrijven: { demo: true, real: true },
      omgeving: { demo: { ok: false, fout: 'A' }, real: { ok: false, fout: 'B' } },
    });
    assert(!beideFalen.kanOpslaan, 'beide falen: niet opslaan');
    assert(beideFalen.foutstaat?.length === 2 && beideFalen.foutstaat[0].fout === 'A', 'foutstaat per omgeving');

    const meFout = bouwKoppelBeeld({ soort: 'meFout', fout: 'Niet geaccepteerd.' });
    assert(!meFout.kanOpslaan && meFout.foutstaat?.[0].fout === 'Niet geaccepteerd.', '/me faalt: foutstaat');
  });
});
