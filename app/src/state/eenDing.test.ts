import { describe, it } from 'vitest';
import { assert } from '../testHulp';
import type { Trade } from '../engine/types';
import { PortfolioTrade } from './portfolioTypes';
import { STOP_OPTREKKEN_BEWEZEN } from '../engine/drempels';
import { EenDingInvoer, kiesEenDing, dagSleutel, toonEenDing } from './eenDing';

// Omgezet uit het self-check-blok dat onderaan eenDing.ts stond (draaide alleen met `npx tsx` en brak nergens op af).
describe('eenDing', () => {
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
    const basis: EenDingInvoer = { open: [], livePrijzen: {}, marktPerSymbool: {}, klimaat: 'gunstig', signalen: [], remActief: false, openRisicoPct: 1 };

    assert(kiesEenDing(basis).soort === 'niets', 'leeg: niets');
    const sterk = markt({ symbool: 'AVAX', signaal: 'KOOP', highConviction: true, score: 78, rr: 2.6 });
    assert(kiesEenDing({ ...basis, signalen: [sterk] }).soort === 'signaal', 'sterk signaal');
    assert(kiesEenDing({ ...basis, signalen: [sterk], remActief: true }).soort === 'niets', 'rem blokkeert signaal');
    assert(kiesEenDing({ ...basis, signalen: [sterk], openRisicoPct: 5.2 }).soort === 'niets', 'boven plafond geen signaal');

    // +1.2 R in winst in een gunstige markt: stop optrekken, voor het signaal. Staat het advies uit
    // (STOP_OPTREKKEN_BEWEZEN in drempels.ts), dan is er geen voorstel en wint het signaal.
    const stopInv = { ...basis, open: [trade()], livePrijzen: { SOL: 112 }, marktPerSymbool: { SOL: markt() }, signalen: [sterk] };
    const s = kiesEenDing(stopInv);
    if (STOP_OPTREKKEN_BEWEZEN) {
      assert(s.soort === 'stopOptrekken' && s.voorstelStop === 107, `stop optrekken naar 107, was ${s.soort} ${s.voorstelStop}`);
    } else {
      assert(s.soort === 'signaal', `advies uit: het signaal wint, was ${s.soort}`);
    }
    // Stop staat al op de instap: geen optrekadvies meer.
    assert(kiesEenDing({ ...stopInv, open: [trade({ stopLoss: 100 })] }).soort === 'signaal', 'stop op instap: niets op te trekken');
    // Doel gehaald gaat voor alles.
    assert(kiesEenDing({ ...stopInv, open: [trade(), trade({ id: '2', symbool: 'ETH' })], livePrijzen: { SOL: 112, ETH: 131 } }).soort === 'doelBereikt', 'doel gaat voor');
    // Vlak bij doel met de stop al op instap.
    assert(kiesEenDing({ ...basis, open: [trade({ stopLoss: 100 })], livePrijzen: { SOL: 128 } }).soort === 'bijnaDoel', 'bijna op doel');

    const ding = kiesEenDing(stopInv);
    const nu = Date.UTC(2026, 10, 5, 12);
    assert(toonEenDing(ding, null, nu), 'niets weggeveegd');
    assert(!toonEenDing(ding, { dag: dagSleutel(nu), sleutel: ding.sleutel, prio: ding.prio }, nu), 'zelfde advies weg tot morgen');
    assert(toonEenDing(ding, { dag: dagSleutel(nu), sleutel: 'niets', prio: 9 }, nu), 'iets belangrijkers komt terug');
    assert(!toonEenDing(kiesEenDing(basis), { dag: dagSleutel(nu), sleutel: 'stop:1', prio: 4 }, nu), 'minder belangrijk blijft weg');
    assert(toonEenDing(ding, { dag: dagSleutel(nu - 86400000), sleutel: ding.sleutel, prio: ding.prio }, nu), 'gisteren weggeveegd telt niet');
  });
});
