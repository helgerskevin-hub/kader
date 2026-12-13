import { describe, it } from 'vitest';
import { assert } from '../testHulp';
import { beoordeelGeplakteSleutel } from './sleutelVorm';

// Omgezet uit het self-check-blok dat onderaan sleutelVorm.ts stond (draaide alleen met `npx tsx` en brak nergens op af).
describe('sleutelVorm', () => {
  it('zelfcontrole', () => {
    const goed = beoordeelGeplakteSleutel('  abcDEF0123456789-_ghijklmnop \n');
    assert(goed.hint === null, 'nette sleutel geeft geen hint');
    assert(goed.schoon === 'abcDEF0123456789-_ghijklmnop', 'witruimte eromheen gaat eraf');
    assert(goed.tekens === 28, 'tekens tellen na het schoonmaken');

    assert(beoordeelGeplakteSleutel('   ').hint !== null, 'leeg klembord geeft een hint');
    assert(beoordeelGeplakteSleutel('abcdefgh ijklmnopqrstu').hint !== null, 'spatie midden in geeft een hint');
    assert(beoordeelGeplakteSleutel('abcdefgh\nijklmnopqrstu').hint !== null, 'regelovergang midden in geeft een hint');
    assert(beoordeelGeplakteSleutel('abc123').hint !== null, 'te kort geeft een hint');

    const kort = beoordeelGeplakteSleutel('geheim12');
    assert(kort.hint !== null && !kort.hint.includes('geheim12'), 'de sleutel zelf staat nooit in de hint');
  });
});
