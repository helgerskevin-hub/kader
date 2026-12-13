import { describe, it } from 'vitest';
import { assert } from '../testHulp';
import { PortfolioTrade } from './portfolioTypes';
import { bepaalSluitReden, bepaalEtoroSluitReden, niveauGeraakt } from './sluitReden';

// Omgezet uit het self-check-blok dat onderaan sluitReden.ts stond (draaide alleen met `npx tsx`, brak nergens op af).
describe('sluitReden', () => {
  it('zelfcontrole', () => {
    // console.assert gooit niet in Node en zet de exitcode niet; zonder deze wrapper zou dit bestand
    // "geslaagd" printen terwijl de regels stuk zijn.
    let missers = 0;
    const origineleAssert = console.assert.bind(console);
    console.assert = ((voorwaarde?: boolean, ...rest: unknown[]) => {
      if (!voorwaarde) missers++;
      origineleAssert(voorwaarde, ...rest);
    }) as typeof console.assert;

    const trade = (over: Partial<PortfolioTrade> = {}): PortfolioTrade => ({
      id: 'x', symbool: 'BTC', naam: 'Bitcoin', entryPrijs: 100, stopLoss: 90, takeProfit: 130, rr: 3,
      datum: '1 jan 2026', status: 'open', ...over,
    });
    const long = trade();

    // Long
    assert(bepaalSluitReden(long, 90) === 'stop', 'long: exact op de stop is stop');
    assert(bepaalSluitReden(long, 90.8) === 'stop', 'long: binnen 1% boven de stop is stop');
    assert(bepaalSluitReden(long, 80) === 'stop', 'long: slippage ver voorbij de stop is nog steeds stop');
    assert(bepaalSluitReden(long, 130) === 'doel', 'long: exact op het doel is doel');
    assert(bepaalSluitReden(long, 128.8) === 'doel', 'long: binnen 1% onder het doel is doel');
    assert(bepaalSluitReden(long, 140) === 'doel', 'long: voorbij het doel is doel');
    assert(bepaalSluitReden(long, 110) === 'handmatig', 'long: tussen stop en doel is handmatig');
    assert(bepaalSluitReden(long, 91) === 'handmatig', 'long: net buiten de speling is handmatig');

    // Niveau 0 telt niet
    assert(bepaalSluitReden(trade({ stopLoss: 0 }), 50) === 'handmatig', 'stop 0: een diepe exit is geen stop');
    assert(bepaalSluitReden(trade({ stopLoss: 0 }), 135) === 'doel', 'stop 0: het doel werkt nog wel');
    assert(bepaalSluitReden(trade({ stopLoss: 0, takeProfit: 0 }), 135) === 'handmatig', 'zonder niveaus altijd handmatig');
    assert(bepaalSluitReden(long, NaN) === 'handmatig', 'een onzinnige exitkoers is handmatig');

    // Beide raak (rare data): het dichtstbijzijnde niveau wint
    const krap = trade({ stopLoss: 100, takeProfit: 101 });
    assert(bepaalSluitReden(krap, 100.2) === 'stop', 'beide raak: dichter bij de stop is stop');
    assert(bepaalSluitReden(krap, 100.9) === 'doel', 'beide raak: dichter bij het doel is doel');

    // eToro's niveaus eerst, lokale als terugval
    const lokaalOud = trade({ stopLoss: 90, takeProfit: 130 });
    const etoroVerschoven = trade({ stopLoss: 105, takeProfit: 130 });
    assert(bepaalEtoroSluitReden(lokaalOud, etoroVerschoven, 105) === 'stop',
      'stop op eToro opgetrokken: exit op de eToro-stop is stop, ook al kent Kader die stop niet');
    assert(bepaalEtoroSluitReden(lokaalOud, trade({ stopLoss: 0, takeProfit: 0 }), 90) === 'stop',
      'eToro zonder niveaus: terugval op de lokale stop');
    assert(bepaalEtoroSluitReden(trade({ stopLoss: 90, takeProfit: 115 }), etoroVerschoven, 115) === 'doel',
      'eToro geeft handmatig: terugval op het lokale doel');
    assert(bepaalEtoroSluitReden(lokaalOud, etoroVerschoven, 115) === 'handmatig',
      'past bij geen van beide: handmatig');

    // niveauGeraakt: exact, geen speling
    assert(niveauGeraakt(long, 90) === 'stop', 'long: op de stop is geraakt');
    assert(niveauGeraakt(long, 90.5) === null, 'long: net boven de stop is niet geraakt');
    assert(niveauGeraakt(long, 130) === 'doel', 'long: op het doel is geraakt');
    assert(niveauGeraakt(long, 129.9) === null, 'long: net onder het doel is niet geraakt');
    assert(niveauGeraakt(trade({ stopLoss: 0 }), 1) === null, 'stop 0 wordt nooit geraakt');
    assert(niveauGeraakt(trade({ takeProfit: 0 }), 1000) === null, 'doel 0 wordt nooit geraakt');

    if (missers > 0) {
      console.error(`sluitReden.ts self-check GEFAALD: ${missers} controle(s) klopten niet`);
      throw new Error('self-check gefaald');
    }
  });
});
