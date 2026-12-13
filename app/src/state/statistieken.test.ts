import { describe, it } from 'vitest';
import { assert } from '../testHulp';
import { PortfolioTrade } from './portfolioTypes';
import { berekenPortfolioWaarde, berekenStatistieken } from './statistieken';

// Omgezet uit het self-check-blok dat onderaan statistieken.ts stond (draaide alleen met `npx tsx` en brak nergens op af).
describe('statistieken', () => {
  it('zelfcontrole', () => {
    const trades: PortfolioTrade[] = [
      { id: '1', symbool: 'BTC', naam: 'Bitcoin', entryPrijs: 100, stopLoss: 90, takeProfit: 130, rr: 3, datum: '', status: 'gewonnen', exitPrijs: 130, aantalCoins: 2 },
      { id: '2', symbool: 'ETH', naam: 'Ethereum', entryPrijs: 100, stopLoss: 80, takeProfit: 160, rr: 3, datum: '', status: 'verloren', exitPrijs: 80, aantalCoins: 1 },
      { id: '3', symbool: 'SOL', naam: 'Solana', entryPrijs: 50, stopLoss: 40, takeProfit: 80, rr: 3, datum: '', status: 'open' },
    ];
    const s = berekenStatistieken(trades);
    assert(s.afgesloten === 2, 'afgesloten telt open trades niet mee');
    assert(s.trefferpercentage === 50, `trefferpercentage moet 50 zijn, was ${s.trefferpercentage}`);
    assert(s.gemBehaaldeRR === 1, `gem R/R moet 1 zijn (+3 en -1 gemiddeld), was ${s.gemBehaaldeRR}`);
    assert(s.totaalResultaatUsd === 40, `totaal resultaat moet 40 zijn (60 - 20), was ${s.totaalResultaatUsd}`);

    // eToro-trade zonder stop-loss: telt niet mee in de R/R, want zonder stop is er geen risico-eenheid.
    // Zou hij dat wel doen, dan kwam er (130-100)/100 = 0,3 uit en zakte het gemiddelde van 1 naar 0,77.
    const zonderStop: PortfolioTrade[] = [
      ...trades,
      { id: '4', symbool: 'DOGE', naam: 'Dogecoin', entryPrijs: 100, stopLoss: 0, takeProfit: 0, rr: 0, datum: '', status: 'gewonnen', exitPrijs: 130, aantalCoins: 1, resultaatUsd: 28, bron: 'etoro' },
    ];
    const z = berekenStatistieken(zonderStop);
    assert(z.gemBehaaldeRR === 1, `trade zonder stop-loss mag de gem R/R niet verwateren, was ${z.gemBehaaldeRR}`);

    // resultaatUsd (netto, inclusief kosten) gaat voor op het bruto koersverschil: 40 + 28 = 68.
    // Bruto zou (130-100)*1 = 30 zijn geweest, dus 70. Die 2 dollar verschil zijn de kosten.
    assert(z.totaalResultaatUsd === 68, `netto resultaat moet voorgaan op bruto (68), was ${z.totaalResultaatUsd}`);

    // Netto verlies terwijl de koers steeg: telt als verlies én als negatief bedrag.
    const kostenVerlies = berekenStatistieken([
      { id: '5', symbool: 'BTC', naam: 'Bitcoin', entryPrijs: 100, stopLoss: 90, takeProfit: 130, rr: 3, datum: '', status: 'verloren', exitPrijs: 100.4, aantalCoins: 1, resultaatUsd: -2, bron: 'etoro' },
    ]);
    assert(kostenVerlies.totaalResultaatUsd === -2, `kosten maken dit een verlies van -2, was ${kostenVerlies.totaalResultaatUsd}`);
    assert(kostenVerlies.trefferpercentage === 0, 'netto verlies telt als verlies in het trefferpercentage');

    // Open SOL (entry 50, 3 coins) tegen live 60 => ingelegd 150, waarde 180, +30 (+20%).
    const openTrades: PortfolioTrade[] = [
      { id: '3', symbool: 'SOL', naam: 'Solana', entryPrijs: 50, stopLoss: 40, takeProfit: 80, rr: 3, datum: '', status: 'open', aantalCoins: 3 },
      { id: '4', symbool: 'ADA', naam: 'Cardano', entryPrijs: 1, stopLoss: 0.8, takeProfit: 1.6, rr: 3, datum: '', status: 'open' },
    ];
    const w = berekenPortfolioWaarde(openTrades, { SOL: 60 });
    assert(w.openPosities === 2, `openPosities moet 2 zijn, was ${w.openPosities}`);
    assert(w.ingelegdUsd === 150, `ingelegd moet 150 zijn, was ${w.ingelegdUsd}`);
    assert(w.huidigeWaardeUsd === 180, `huidige waarde moet 180 zijn, was ${w.huidigeWaardeUsd}`);
    assert(w.ongerealiseerdUsd === 30, `ongerealiseerd moet 30 zijn, was ${w.ongerealiseerdUsd}`);
    assert(w.ongerealiseerdPct === 20, `ongerealiseerd% moet 20 zijn, was ${w.ongerealiseerdPct}`);
    assert(w.gewaardeerd === 1 && w.zonderLivePrijs === 1, `ADA hoort zonder live prijs te vallen (gewaardeerd ${w.gewaardeerd}, zonder ${w.zonderLivePrijs})`);

    // Op kostprijs (eToro gaf alleen bedragUsd): telt mee in de waarde, niet in het percentage. SOL
    // +20% blijft +20%, en niet verdund tot +10% door een positie met een verzonnen resultaat van 0.
    const metKostprijs = berekenPortfolioWaarde([
      openTrades[0],
      { id: '6', symbool: 'DOT', naam: 'Polkadot', entryPrijs: 5, stopLoss: 4, takeProfit: 8, rr: 3, datum: '', status: 'open', bedragUsd: 150 },
    ], { SOL: 60 });
    assert(metKostprijs.huidigeWaardeUsd === 330, `waarde telt kostprijs mee: 330 verwacht, was ${metKostprijs.huidigeWaardeUsd}`);
    assert(metKostprijs.ongerealiseerdPct === 20, `percentage zonder kostprijs-posities: 20 verwacht, was ${metKostprijs.ongerealiseerdPct}`);
    assert(metKostprijs.opKostprijs === 1 && metKostprijs.gewaardeerd === 2, `DOT op kostprijs (op ${metKostprijs.opKostprijs}, gewaardeerd ${metKostprijs.gewaardeerd})`);
  });
});
