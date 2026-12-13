import { describe, it } from 'vitest';
import { assert } from '../testHulp';
import { PortfolioTrade, bronVan } from '../state/portfolioTypes';
import { PLATFORMS, platformVanTrade, handelbaarOp, isAlleenBekijken, noemPlatforms } from './platforms';

// Omgezet uit het self-check-blok dat onderaan platforms.ts stond (draaide alleen met `npx tsx`, brak nergens op af).
describe('platforms', () => {
  it('zelfcontrole', () => {
    let missers = 0;
    const origineleAssert = console.assert.bind(console);
    console.assert = ((voorwaarde?: boolean, ...rest: unknown[]) => {
      if (!voorwaarde) missers++;
      origineleAssert(voorwaarde, ...rest);
    }) as typeof console.assert;

    const trade = (extra: Partial<PortfolioTrade>): PortfolioTrade => ({
      id: '1', symbool: 'BTC', naam: 'Bitcoin', entryPrijs: 100, stopLoss: 90, takeProfit: 130,
      rr: 3, datum: '', status: 'open', ...extra,
    });

    // ---------- Waar staat een positie ----------
    assert(platformVanTrade(trade({ bron: 'etoro' })) === 'etoro', 'een eToro-positie staat op eToro');
    assert(platformVanTrade(trade({ bron: 'etoro', etoroOmgeving: 'demo' })) === 'etoro-demo',
      'een demo-positie krijgt een eigen platform');
    assert(platformVanTrade(trade({ bron: 'etoro', etoroOmgeving: 'real' })) === 'etoro',
      'real is gewoon eToro');
    assert(platformVanTrade(trade({ bron: 'handmatig' })) === 'handmatig', 'handmatig blijft handmatig');
    // Alles van vóór het bron-veld is handmatig ingevoerd, zie bronVan().
    assert(platformVanTrade(trade({})) === 'handmatig', 'zonder bron is een positie handmatig');

    // ---------- Waar is een coin te koop ----------
    assert(handelbaarOp('BTC').join(',') === 'etoro', 'BTC is te koop op eToro');
    assert(handelbaarOp('btc').join(',') === 'etoro', 'kleine letters horen ook te werken');
    // Een coin uit de kansen-scanner die niet op eToro staat levert een lege lijst, en dan hoort er
    // op de kaart niets getekend te worden in plaats van een grijze chip die een platform belooft.
    assert(handelbaarOp('VERZONNENCOIN').length === 0, 'een onbekende coin staat nergens');
    assert(!handelbaarOp('BTC').includes('etoro-demo'), 'demo is geen eigenschap van een coin');
    assert(handelbaarOp('FLOW').length === 0, 'FLOW is alleen bekijken en dus nergens te koop');
    assert(isAlleenBekijken('ENJ') && isAlleenBekijken('THETA'), 'ENJ en THETA zijn niet te koop');
    assert(isAlleenBekijken('flow') && !isAlleenBekijken('BTC'), 'alleen-bekijken werkt hoofdletterongevoelig');

    // ---------- Opsomming voor de schermlezer ----------
    assert(noemPlatforms(['etoro']) === 'eToro', 'één platform is gewoon de naam');
    assert(noemPlatforms(['etoro', 'handmatig']) === 'eToro en Handmatig', 'twee platforms krijgen "en"');
    assert(noemPlatforms(['etoro', 'etoro-demo', 'handmatig']) === 'eToro, eToro demo en Handmatig',
      'drie platforms krijgen komma`s en één "en"');
    assert(noemPlatforms([]) === '', 'geen platforms geeft geen tekst');

    // ---------- Register ----------
    assert(PLATFORMS.etoro.kleurIndex >= 2, 'de merkkleur mag niet op index 0 of 1 vallen (primair/cta)');
    assert(PLATFORMS.handmatig.kleurIndex === -1, 'handmatig heeft geen merkkleur');
    assert(PLATFORMS['etoro-demo'].demo === true, 'demo moet als demo gemerkt zijn');
    assert(
      Object.values(PLATFORMS).every(p => p.monogram.length === 1 && p.monogram === p.monogram.toUpperCase()),
      'elk monogram is één hoofdletter',
    );

    if (missers > 0) {
      console.error(`platforms.ts self-check: ${missers} misser(s)`);
      throw new Error('self-check gefaald');
    }
  });
});
