import { describe, it, expect } from 'vitest';
import { positieSleutel, isGenegeerd } from './positieSleutel';

describe('positieSleutel', () => {
  it('geeft een sleutel per omgeving en negeert op oud getal of nieuwe sleutel', () => {
    expect(positieSleutel({ etoroPositionID: 5 }), 'zonder omgeving is het echt').toBe('real:5');
    expect(positieSleutel({ etoroPositionID: 5, etoroOmgeving: 'demo' }), 'demo telt mee').toBe('demo:5');
    expect(positieSleutel({}), 'zonder ID geen sleutel').toBeNull();
    expect(isGenegeerd(new Set([5]), { etoroPositionID: 5, etoroOmgeving: 'demo' }), 'oud getal geldt overal').toBe(true);
    expect(isGenegeerd(new Set(['real:5']), { etoroPositionID: 5, etoroOmgeving: 'demo' }), 'nieuwe sleutel alleen eigen omgeving').toBe(false);
    expect(isGenegeerd(new Set(['demo:5']), { etoroPositionID: 5, etoroOmgeving: 'demo' }), 'nieuwe sleutel treft').toBe(true);
  });
});
