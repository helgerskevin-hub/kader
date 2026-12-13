import { describe, it } from 'vitest';
import { assert } from '../testHulp';
import type { Opportunity } from './types';
import type { Klimaat } from './marktklimaat';
import { nettoR } from './signaalLog';
import { GevolgdeKans, voegKansenToe, vatVolglijstSamen } from './volglijstLog';

// Omgezet uit het self-check-blok dat onderaan volglijstLog.ts stond (draaide alleen met `npx tsx` en brak nergens op af).
describe('volglijstLog', () => {
  it('zelfcontrole', () => {
    const kans = (symbool: string, score: number, entry = 100): Opportunity => ({
      symbool, momentumScore: score,
      niveaus: { entry, stopLoss: entry * 0.8, takeProfit: entry * 1.6, rr: 3 },
    } as Opportunity);
    const nu = Date.UTC(2026, 10, 11, 20);

    const log1 = voegKansenToe([], [kans('PEPE', 82), kans('SOL', 60)], false, 'gunstig', nu);
    assert(log1.length === 1 && log1[0].symbool === 'PEPE' && log1[0].klimaat === 'gunstig',
      'alleen wie de drempel haalt komt erbij');
    assert(log1[0].stop === 80 && log1[0].doel === 160, 'het plan van de kaart hoort mee te gaan');
    assert(voegKansenToe(log1, [kans('PEPE', 90)], false, 'gunstig', nu + 86_400_000) === log1,
      'zolang de regel loopt komt er geen tweede bij');
    assert(voegKansenToe([], [kans('PEPE', 82)], true, null, nu).length === 0, 'een lege radar logt niets');
    assert(voegKansenToe([], [{ ...kans('PEPE', 82), niveaus: null }], false, null, nu).length === 0,
      'zonder plan valt er niets te volgen');

    // Netto: doel geraakt is bruto +3 R. Kosten 1% over 100 en 1% over 160, op een risico van 20.
    const doel = { entry: 100, stop: 80, behaaldeR: 3 };
    assert(Math.abs((nettoR(doel) ?? 0) - (3 - 2.6 / 20)) < 1e-9, `netto bij doel klopt niet: ${nettoR(doel)}`);
    // Stop geraakt is bruto -1 R, netto -1 min 1% over 100 en 1% over 80.
    const stop = { entry: 100, stop: 80, behaaldeR: -1 };
    assert(Math.abs((nettoR(stop) ?? 0) - (-1 - 1.8 / 20)) < 1e-9, `netto bij stop klopt niet: ${nettoR(stop)}`);
    assert(nettoR({ entry: 100, stop: 80 }) === null, 'een lopende regel heeft geen resultaat');

    const af = (klimaat: Klimaat | null, r: number): GevolgdeKans =>
      ({ ...log1[0], id: `${klimaat}${r}`, klimaat, uitkomst: r > 0 ? 'doel' : 'stop', behaaldeR: r });
    const sam = vatVolglijstSamen([af('gunstig', 3), af('gunstig', -1), af('ongunstig', -1), af(null, 3), log1[0]]);
    assert(sam.gunstig.aantal === 2 && sam.overig.aantal === 2 && sam.lopend === 1, 'de groepen kloppen niet');
    assert(Math.abs((sam.gunstig.gemNettoR ?? 0) - ((3 - 0.13) + (-1 - 0.09)) / 2) < 1e-9,
      `gemiddelde bij gunstig klopt niet: ${sam.gunstig.gemNettoR}`);
    assert(vatVolglijstSamen([]).gunstig.gemNettoR === null && vatVolglijstSamen([]).sinds === null, 'leeg hoort leeg te zijn');
  });
});
