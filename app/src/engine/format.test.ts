import { describe, it } from 'vitest';
import { assert } from '../testHulp';
import { decimalenOnderCent, fmtPrijs, fmtBedrag, fmtPct, fmtResultaatUsd, fmtR, fmtMarktcap } from './format';
import { zetValutaStand } from './valuta';

// Omgezet uit het self-check-blok dat onderaan format.ts stond (draaide alleen met `npx tsx` en brak nergens op af).
describe('format', () => {
  it('zelfcontrole', () => {

    assert(fmtBedrag(10) === '$10.00', `een inleg van 10 moet $10.00 zijn, niet $10.000; was ${fmtBedrag(10)}`);
    assert(fmtBedrag(250) === '$250.00', 'een rond bedrag krijgt twee decimalen');
    assert(fmtBedrag(74749.84) === '$74,749.84', 'grote bedragen houden hun duizendtalscheiding');
    assert(fmtPrijs(10) === '$10.000', 'fmtPrijs blijft ongewijzigd voor koersen');
    assert(fmtPrijs(0.219) === '$0.21900', `boven de cent blijft het 5 decimalen, was ${fmtPrijs(0.219)}`);

    // De reden dat decimalenOnderCent bestaat: deze twee waren allebei "$0.00001" resp. "$0.00000".
    assert(fmtPrijs(0.00000547) === '$0.00000547', `SHIB moet leesbaar blijven, was ${fmtPrijs(0.00000547)}`);
    assert(fmtPrijs(0.0000012) === '$0.00000120', `PEPE moet leesbaar blijven, was ${fmtPrijs(0.0000012)}`);
    assert(fmtPrijs(0.0000000123) === '$0.0000000123', `ook tien nullen moet werken, was ${fmtPrijs(0.0000000123)}`);
    assert(fmtPrijs(0.005) === '$0.00500', `net onder de cent, was ${fmtPrijs(0.005)}`);
    assert(fmtPrijs(0) === '$0.00000', `nul mag niet in een log10 lopen, was ${fmtPrijs(0)}`);

    assert(fmtResultaatUsd(4.21) === '+$4.21', 'winst krijgt een plus');
    assert(fmtResultaatUsd(-4.21) === '−$4.21', `verlies krijgt een minteken, was ${fmtResultaatUsd(-4.21)}`);
    assert(fmtResultaatUsd(0) === '+$0.00', 'nul telt als niet-negatief');
    assert(fmtPct(-16.8) === '−16.8%', 'percentage krijgt een minteken');
    assert(fmtR(0.153) === '+0.15 R', `R krijgt twee decimalen en een spatie, was ${fmtR(0.153)}`);
    assert(fmtR(-1) === '−1.00 R', `verlies in R krijgt een minteken, was ${fmtR(-1)}`);
    assert(fmtR(-0.001) === '+0.00 R', `wat op nul afrondt is geen verlies, was ${fmtR(-0.001)}`);

    // Euro's: alleen als er ook echt een koers is opgehaald.
    zetValutaStand({ valuta: 'EUR' });
    assert(fmtBedrag(10) === '$10.00', `zonder koers blijft het dollars, was ${fmtBedrag(10)}`);
    zetValutaStand({ eurPerUsd: 0.92 });
    assert(fmtBedrag(10) === '€9.20', `10 dollar bij 0.92 is 9.20 euro, was ${fmtBedrag(10)}`);
    assert(fmtResultaatUsd(-10) === '−€9.20', `verlies rekent net zo om, was ${fmtResultaatUsd(-10)}`);
    assert(fmtBedrag(10, { valuta: 'USD' }) === '$10.00', 'orderschermen kunnen dollars afdwingen');
    assert(fmtMarktcap(2e9) === '€1.8B', `marktcap rekent mee, was ${fmtMarktcap(2e9)}`);
    zetValutaStand({ valuta: 'USD', eurPerUsd: null });
  });
});
