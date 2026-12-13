import { describe, it } from 'vitest';
import { assert } from '../testHulp';
import { Trade } from '../engine/types';
import { STOP_OPTREKKEN_BEWEZEN } from '../engine/drempels';
import { PortfolioTrade } from './portfolioTypes';
import { rekenTrailingStop, voorstelTrailingStop, voorstelMandjeStop, bepaalAfbouwAdvies, beoordeelPortfolioRisico, werkAfbouwGemeldBij } from './afbouw';

// Omgezet uit het self-check-blok dat onderaan afbouw.ts stond (draaide alleen met `npx tsx` en brak nergens op af).
describe('afbouw', () => {
  it('zelfcontrole', () => {
    const markt = (over: Partial<Trade> = {}): Trade => ({
      symbool: 'SOL', bron: 'binance', prijs: 100, entry: 100, entryLaag: 98, entryHoog: 102,
      stopLoss: 90, takeProfit: 130, rr: 3, atr: 5, rsi: 50, ema20: 100, ema50: 100,
      macdBullish: true, volumeRatio: 1, score: 60, redenen: [], signaal: 'WATCH',
      highConviction: false, voldoetAanRR: true, profiel: 'momentum', ...over,
    });
    const trade = (over: Partial<PortfolioTrade> = {}): PortfolioTrade => ({
      id: '1', symbool: 'SOL', naam: 'Solana', entryPrijs: 100, stopLoss: 90, takeProfit: 130,
      rr: 3, datum: '', status: 'open', ...over,
    });

    assert(rekenTrailingStop(100, 110, 5, 90) === 105, 'een ATR onder de koers, want dat is hoger dan break-even');
    assert(rekenTrailingStop(100, 102, 5, 90) === 100, 'te dicht bij entry: break-even is dan het voorstel');
    assert(rekenTrailingStop(100, 110, 5, 106) === null, 'een voorstel onder de bestaande stop is geen voorstel');
    assert(rekenTrailingStop(100, 95, 5, 90) === null, 'onder water valt er geen winst vast te zetten');

    // In winst, onder EMA50, dalende markt: het geval waarin winst teruggeven het vaakst gebeurt.
    const a = bepaalAfbouwAdvies(trade(), 110, markt({ ema50: 120 }), 'ongunstig');
    assert(a?.niveau === 'afbouwen', `afbouwen verwacht, was ${a?.niveau}`);
    // Het voorstel voor een nieuwe stop hangt aan de schakelaar: uit betekent geen voorstel.
    const verwachtA = STOP_OPTREKKEN_BEWEZEN ? 105 : undefined;
    assert(a?.trailingStop === verwachtA, `trailing stop ${verwachtA} verwacht, was ${a?.trailingStop}`);
    assert(STOP_OPTREKKEN_BEWEZEN || !a?.tekst.includes('stop op te trekken'), 'zonder voorstel noemt de tekst het optrekken niet');
    assert(STOP_OPTREKKEN_BEWEZEN || voorstelTrailingStop(100, 110, 5, 90) === null, 'schakelaar uit: geen voorstel');
    // Mandje-stop: 21 afgesloten dagen, laagste van de laatste 20 is 95.
    const dag = (n: number) => Date.UTC(2027, 0, 1 + n);
    const kaarsen = Array.from({ length: 21 }, (_, i) => ({ open: 100, high: 105, low: i === 0 ? 80 : 95 + (i % 3), close: 100, volume: 0, tijd: dag(i) }));
    assert(voorstelMandjeStop(kaarsen, 90, 100, dag(21)) === 95, 'mandje-stop: laagste van 20 dagen');
    assert(voorstelMandjeStop(kaarsen, 96, 100, dag(21)) === null, 'mandje-stop: alleen omhoog');
    assert(voorstelMandjeStop(kaarsen, 90, 94, dag(21)) === null, 'mandje-stop: niet boven de koers');

    // Onder water in een dalende markt: plan volgen, geen afbouwadvies.
    const b = bepaalAfbouwAdvies(trade(), 95, markt({ ema50: 120 }), 'ongunstig');
    assert(b?.niveau === 'letOp', `letOp verwacht, was ${b?.niveau}`);
    assert(b?.trailingStop === undefined, 'onder water valt er niets vast te zetten');

    // Standhouden terwijl de markt daalt.
    const c = bepaalAfbouwAdvies(trade(), 110, markt({ ema50: 100 }), 'ongunstig');
    assert(c?.niveau === 'houden', `houden verwacht, was ${c?.niveau}`);

    // Gunstig klimaat en alles in orde: geen tweede zin onder de trade.
    assert(bepaalAfbouwAdvies(trade(), 110, markt({ ema50: 100 }), 'gunstig') === null,
      'in een gunstige markt hoort er geen extra advies bij een gezonde trade te staan');

    // Zonder marktdata of zonder live prijs: zwijgen.
    assert(bepaalAfbouwAdvies(trade(), undefined, markt(), 'ongunstig') === null, 'zonder live prijs geen advies');
    assert(bepaalAfbouwAdvies(trade(), 110, undefined, 'ongunstig') === null, 'zonder marktdata geen advies');

    const risico = beoordeelPortfolioRisico(
      [trade({ id: '1', symbool: 'SOL' }), trade({ id: '2', symbool: 'ADA' }), trade({ id: '3', symbool: 'XRP' })],
      { SOL: 95, ADA: 130 },
      { SOL: markt({ ema50: 120, atr: 10 }), ADA: markt({ symbool: 'ADA', ema50: 100, atr: 5 }) },
    );
    assert(risico.beoordeeld === 2, `XRP heeft geen prijs en telt niet mee, was ${risico.beoordeeld}`);
    assert(risico.zwak === 1, `alleen SOL staat onder zijn EMA50, was ${risico.zwak}`);
    assert(risico.onderEntry === 1, `alleen SOL staat onder entry, was ${risico.onderEntry}`);
    assert(risico.dichtBijStop === 1, `SOL staat op 5 boven zijn stop met ATR 10, was ${risico.dichtBijStop}`);

    const open = (...ids: string[]) => ids.map(id => ({ id, status: 'open' }));
    const w1 = werkAfbouwGemeldBij([], open('1', '2'), [], ['1']);
    assert(w1.join() === '1', `verstuurd telt als gemeld, was ${w1}`);
    const w2 = werkAfbouwGemeldBij(['1'], open('1'), [], []);
    assert(w2.join() === '1', 'zonder herstel blijft gemeld staan, hoe lang ook');
    const w3 = werkAfbouwGemeldBij(['1', '2'], open('1', '2'), ['1'], []);
    assert(w3.join() === '2', `herstel zet alleen die trade weer klaar, was ${w3}`);
    const w4 = werkAfbouwGemeldBij(['1', '2'], open('2'), [], []);
    assert(w4.join() === '2', 'een trade die uit een gevulde lijst verdwenen is, valt weg');
    const w5 = werkAfbouwGemeldBij(['1', '2'], [{ id: '1', status: 'gesloten' }, ...open('2')], [], []);
    assert(w5.join() === '2', `gesloten trade valt weg, was ${w5}`);
    const w6 = werkAfbouwGemeldBij(['1', '2'], [], [], []);
    assert(w6.join() === '1,2', 'een lege lijst wist niets');
  });
});
