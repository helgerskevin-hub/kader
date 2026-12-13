import { describe, it } from 'vitest';
import { assert } from '../testHulp';
import { GROEPEN, HOOFDSTUKKEN, BRONNEN } from './hoofdstukken';

// Omgezet uit het self-check-blok dat onderaan hoofdstukken.ts stond (draaide alleen met `npx tsx` en brak nergens op af).
describe('hoofdstukken', () => {
  it('zelfcontrole', () => {
    const alle = HOOFDSTUKKEN;

    assert(HOOFDSTUKKEN.length === 24, `er horen 24 hoofdstukken te zijn, was ${HOOFDSTUKKEN.length}`);

    const ids = alle.map(h => h.id);
    assert(new Set(ids).size === ids.length, `ids moeten uniek zijn: ${ids.join(', ')}`);

    for (const g of GROEPEN) {
      assert(HOOFDSTUKKEN.some(h => h.groep === g.id), `groep ${g.id} is leeg`);
    }

    for (const h of alle) {
      for (const veld of ['zie', 'reken', 'doe'] as const) {
        assert(h[veld].trim().length > 0, `${h.id}: ${veld} is leeg`);
      }
    }

    // Elke string in het bestand: hoofdstukken, groepen en bronnen.
    const teksten: string[] = [
      ...GROEPEN.map(g => g.titel),
      ...alle.flatMap(h => [h.titel, h.kort, h.zie, h.reken, h.doe, h.icoon, ...h.detail]),
      ...BRONNEN.flatMap(b => [b.titel, b.tekst, b.licentie ?? '']),
    ];
    for (const t of teksten) {
      assert(!t.includes(String.fromCharCode(0x2014)), `gedachtestreepje gevonden in: ${t}`);
    }

    // "kader" als beeld alleen in de drie vaste app-zinnen. Kader (de naam) met hoofdletter mag altijd.
    const vasteZinnen = ['In het kader', 'Binnen je kader', 'nadert de rand van je kader', 'Het kader van vandaag staat klaar'];
    for (const t of teksten) {
      const zonderVast = vasteZinnen.reduce((s, z) => s.split(z).join(''), t);
      assert(!/\bkader\b/.test(zonderVast), `"kader" buiten een vaste zin in: ${t}`);
    }

    // De oude controle pinde de 'nieuw'-markering op drie vaste hoofdstukken. Die markering wisselt per
    // release (de self-check draaide nooit en liep achter), dus hier alleen: er is er minstens een.
    assert(HOOFDSTUKKEN.some(h => h.nieuw), 'minstens een hoofdstuk staat als nieuw gemarkeerd');
    assert(!ids.includes('kansscore'), 'het oude kansscore-hoofdstuk hoort er niet meer in');
  });
});
