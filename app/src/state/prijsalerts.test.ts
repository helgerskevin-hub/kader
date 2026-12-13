import { describe, it } from 'vitest';
import { assert } from '../testHulp';
import { Prijsalert, richtingVoor, niveauProbleem, geraakteAlerts, wachtendeSymbolen } from './prijsalerts';

// Omgezet uit het self-check-blok dat onderaan prijsalerts.ts stond (draaide alleen met `npx tsx` en brak nergens op af).
describe('prijsalerts', () => {
  it('zelfcontrole', () => {
    const basis = { id: 'a', symbool: 'BTC', aangemaakt: 0 };

    // De richting komt uit de koers van het moment van aanmaken.
    assert(richtingVoor(80000, 75000) === 'boven', 'een niveau boven de koers is een boven-alert');
    assert(richtingVoor(70000, 75000) === 'onder', 'een niveau onder de koers is een onder-alert');
    assert(richtingVoor(75000, 75000) === 'boven', 'precies op de koers telt als boven');

    const boven: Prijsalert = { ...basis, prijs: 80000, richting: 'boven' };
    const onder: Prijsalert = { ...basis, id: 'b', prijs: 70000, richting: 'onder' };

    assert(geraakteAlerts([boven], { BTC: 80001 }).length === 1, 'boven het niveau is raak');
    assert(geraakteAlerts([boven], { BTC: 80000 }).length === 1, 'precies op het niveau is ook raak');
    assert(geraakteAlerts([boven], { BTC: 79999 }).length === 0, 'eronder is niet raak');
    assert(geraakteAlerts([onder], { BTC: 69999 }).length === 1, 'onder het niveau is raak');
    assert(geraakteAlerts([onder], { BTC: 70001 }).length === 0, 'erboven is niet raak');

    // Dit is de kern: een alert die al afging doet nooit meer mee, ook niet als de koers er nog staat.
    const alAfgegaan: Prijsalert = { ...boven, afgegaanOp: 123 };
    assert(geraakteAlerts([alAfgegaan], { BTC: 90000 }).length === 0,
      'een afgegane alert vuurt niet nog eens, hoe ver de koers ook doorloopt');

    // Geen koers is geen melding. Zonder deze regel zou een mislukt prijsverzoek als 0 kunnen
    // binnenkomen en elke onder-alert in één klap laten afgaan.
    assert(geraakteAlerts([onder], {}).length === 0, 'zonder koers geen treffer');
    assert(geraakteAlerts([onder], { BTC: 0 }).length === 0, 'een koers van 0 is geen koers');
    assert(geraakteAlerts([onder], { BTC: NaN }).length === 0, 'NaN is geen koers');
    assert(geraakteAlerts([boven], { ETH: 90000 }).length === 0, 'een koers van een andere coin telt niet');

    // De koers waarop hij afging komt mee, want die wijkt af van het gekozen niveau.
    const [treffer] = geraakteAlerts([boven], { BTC: 80412 });
    assert(treffer.koers === 80412, `de werkelijke koers hoort mee te komen, was ${treffer?.koers}`);

    // Invoervalidatie.
    assert(niveauProbleem(0, 100) !== null, 'nul is geen niveau');
    assert(niveauProbleem(-5, 100) !== null, 'negatief is geen niveau');
    assert(niveauProbleem(NaN, 100) !== null, 'NaN is geen niveau');
    assert(niveauProbleem(110, 100) === null, '10% erboven is prima');
    assert(niveauProbleem(100.2, 100) !== null, '0,2% erboven gaat vrijwel meteen af');
    assert(niveauProbleem(99.8, 100) !== null, 'dat geldt ook aan de onderkant');
    assert(niveauProbleem(100.6, 100) === null, '0,6% erboven mag');
    // Zonder koers valt er niets over de afstand te zeggen; dan alleen het getal zelf toetsen.
    assert(niveauProbleem(100, null) === null, 'zonder koers geen afstandsklacht');

    assert(wachtendeSymbolen([boven, onder, alAfgegaan]).length === 1,
      'wachtende symbolen ontdubbelt en slaat afgegane alerts over');
    assert(wachtendeSymbolen([alAfgegaan]).length === 0, 'alleen afgegane alerts kosten geen verzoek');
  });
});
