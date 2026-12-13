import { describe, it } from 'vitest';
import { assert } from '../../testHulp';
import { fractiesVoor, unieFracties, bemonster, metAlfa } from './morph';

// Omgezet uit het self-check-blok dat onderaan morph.ts stond (draaide alleen met `npx tsx`, brak nergens op af).
describe('morph', () => {
  it('zelfcontrole', () => {
    const gelijk = (a: number, b: number) => Math.abs(a - b) < 1e-9;

    // ---------- Vereniging van x-rasters ----------
    const drie = fractiesVoor(3);   // 0, 0.5, 1
    const vijf = fractiesVoor(5);   // 0, 0.25, 0.5, 0.75, 1
    const unie = unieFracties(drie, vijf);
    assert(unie.join(',') === '0,0.25,0.5,0.75,1', `unie zonder dubbelen, was: ${unie.join(',')}`);
    const vier = fractiesVoor(4);   // 0, 1/3, 2/3, 1
    assert(unieFracties(drie, vier).length === 5, 'derden en helften geven vijf punten');

    // ---------- Elk echt punt zit exact in de bemonstering ----------
    const ys = [10, 50, 20];
    const opUnie = bemonster(drie, ys, unieFracties(drie, vier));
    assert(gelijk(opUnie[0], 10) && gelijk(opUnie[2], 50) && gelijk(opUnie[4], 20),
      `echte punten blijven exact, was: ${opUnie.join(',')}`);
    // 1/3 ligt op tweederde van het eerste stuk: 10 + (50 - 10) * 2/3.
    assert(gelijk(opUnie[1], 10 + 40 * (2 / 3)), `tussenpunt ligt op de lijn, was: ${opUnie[1]}`);

    // ---------- Randen ----------
    assert(bemonster([0, 1], [5, 5], [0, 0.5, 1]).every(y => y === 5), 'vlakke lijn blijft vlak');
    assert(bemonster([0, 1], [0, 10], [1])[0] === 10, 'laatste punt wordt exact geraakt');

    // ---------- Kleur ----------
    assert(metAlfa('#16A34A', 0) === 'rgba(22, 163, 74, 0)', `hex naar rgba, was: ${metAlfa('#16A34A', 0)}`);
    assert(metAlfa('red', 0) === 'red', 'onbekend formaat blijft ongemoeid');
  });
});
