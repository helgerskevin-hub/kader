import { describe, it } from 'vitest';
import { assert } from '../testHulp';
import { PortfolioTrade } from './portfolioTypes';
import { beoordeelTrade, berekenDiscipline } from './discipline';

// Omgezet uit het self-check-blok dat onderaan discipline.ts stond (draaide alleen met `npx tsx`, brak nergens op af).
describe('discipline', () => {
  it('zelfcontrole', () => {
    let missers = 0;
    const origineleAssert = console.assert.bind(console);
    console.assert = ((voorwaarde?: boolean, ...rest: unknown[]) => {
      if (!voorwaarde) missers++;
      origineleAssert(voorwaarde, ...rest);
    }) as typeof console.assert;

    const trade = (over: Partial<PortfolioTrade> = {}): PortfolioTrade => ({
      id: 'x', symbool: 'BTC', naam: 'Bitcoin', entryPrijs: 100, stopLoss: 90, initieleStop: 90, takeProfit: 130, rr: 3,
      datum: '1 jan 2026', status: 'verloren', ...over,
    });

    assert(beoordeelTrade(trade({ exitPrijs: 90 })).afwijking === null, 'op de stop gesloten volgt het plan');
    assert(beoordeelTrade(trade({ exitPrijs: 89 })).afwijking === null, 'slippage onder de stop is geen afwijking');
    assert(beoordeelTrade(trade({ exitPrijs: 130, status: 'gewonnen' })).afwijking === null, 'op het doel volgt het plan');

    const verlaagd = beoordeelTrade(trade({ stopLoss: 70, exitPrijs: 70 }));
    assert(verlaagd.afwijking === 'stopVerlaagd' && verlaagd.kostenR === -2, `stop verlaagd naar 70 kost 2R extra, was ${verlaagd.afwijking} ${verlaagd.kostenR}`);

    const voorbij = beoordeelTrade(trade({ exitPrijs: 75 }));
    assert(voorbij.afwijking === 'voorbijStop' && voorbij.kostenR === -1.5, `ver onder een ongewijzigde stop, was ${voorbij.afwijking} ${voorbij.kostenR}`);

    assert(beoordeelTrade(trade({ exitPrijs: 110, status: 'gewonnen' })).afwijking === 'eerderGesloten', 'tussen stop en doel dicht is eerder gesloten');
    assert(beoordeelTrade(trade({ stopLoss: 105, exitPrijs: 105, status: 'gewonnen' })).afwijking === null, 'opgetrokken stop geraakt volgt het plan');
    assert(beoordeelTrade(trade({ stopLoss: 0, initieleStop: undefined, exitPrijs: 80 })).afwijking === 'geenStop', 'zonder stop is geen stop');
    assert(!beoordeelTrade(trade({ status: 'open' })).beoordeeld, 'open trades tellen niet');
    assert(!beoordeelTrade(trade({ exitPrijs: undefined })).beoordeeld, 'zonder exitkoers geen oordeel');

    const stand = berekenDiscipline([
      trade({ exitPrijs: 90 }), trade({ exitPrijs: 130, status: 'gewonnen' }), trade({ exitPrijs: 130, status: 'gewonnen' }),
      trade({ stopLoss: 70, exitPrijs: 70 }), trade({ stopLoss: 80, exitPrijs: 80 }), trade({ exitPrijs: 110, status: 'gewonnen' }),
    ]);
    assert(stand.score === 50, `3 van 6 gevolgd is 50, was ${stand.score}`);
    assert(stand.meestVoorkomend?.afwijking === 'stopVerlaagd' && stand.meestVoorkomend.aantal === 2, 'stop verlaagd komt het vaakst voor');
    assert(stand.kostenR === -3 && stand.stopAfwijkingen === 2, `kosten -2 en -1, was ${stand.kostenR}`);
    assert(berekenDiscipline([trade({ exitPrijs: 90 })]).score === null, 'onder 5 trades geen score');

    if (missers > 0) {
      console.error(`discipline.ts self-check GEFAALD: ${missers} controle(s) klopten niet`);
      throw new Error('self-check gefaald');
    }
  });
});
