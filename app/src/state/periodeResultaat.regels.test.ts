// Regels van periodeResultaat.ts, zie docs/testregels.md (PR1 t/m PR12).
import { describe, it, expect } from 'vitest';
import { periodeGrens, koersOp, berekenPeriodeResultaat } from './periodeResultaat';
import type { PortfolioTrade } from './portfolioTypes';

const DAG = 24 * 60 * 60 * 1000;
const nu = new Date(2026, 5, 15, 14, 30).getTime();
const trade = (t: Partial<PortfolioTrade>): PortfolioTrade =>
  ({ id: 't', symbool: 'BTC', naam: 'Bitcoin', rr: 3, datum: '1 jan 2026', entryPrijs: 100, stopLoss: 90, takeProfit: 130, status: 'open', ...t }) as PortfolioTrade;

describe('periodeResultaat', () => {
  it('PR1: de periode begint op een vaste afstand terug, de dag op middernacht van vandaag en alles heeft geen begin', () => {
    expect(periodeGrens('alles', nu)).toBeNull();
    expect(periodeGrens('dag', nu)).toBe(new Date(2026, 5, 15, 0, 0, 0, 0).getTime());
    expect(periodeGrens('1M', nu)).toBe(nu - 30 * DAG);
    expect(periodeGrens('3M', nu)).toBe(nu - 90 * DAG);
    expect(periodeGrens('6M', nu)).toBe(nu - 180 * DAG);
    expect(periodeGrens('1J', nu)).toBe(nu - 365 * DAG);
  });

  it('PR2: de referentiekoers is de laatste geldige slotkoers op of voor het tijdstip, ongeacht de volgorde van de reeks', () => {
    const reeks = [{ tijd: 300, close: 3 }, { tijd: 100, close: 1 }, { tijd: 200, close: 2 }];
    expect(koersOp(reeks, 250)).toBe(2);
    expect(koersOp(reeks, 200)).toBe(2);
    expect(koersOp(reeks, 1000)).toBe(3);
    expect(koersOp(reeks, 99)).toBeNull();
    expect(koersOp([], 100)).toBeNull();
    expect(koersOp(undefined, 100)).toBeNull();
  });

  it('PR3: punten met een onbruikbare slotkoers (nul, negatief, oneindig, geen getal) worden overgeslagen', () => {
    const reeks = [{ tijd: 100, close: 5 }, { tijd: 200, close: 0 }, { tijd: 300, close: -1 }, { tijd: 400, close: Infinity }, { tijd: 500, close: NaN }, { tijd: 600, close: '7' as unknown as number }];
    expect(koersOp(reeks, 1000)).toBe(5);
    expect(koersOp([{ tijd: 100, close: 0 }], 1000)).toBeNull();
    expect(koersOp([{ tijd: 100, close: 0.5 }], 1000)).toBe(0.5);
  });

  it('PR4: het gerealiseerde resultaat telt alleen trades die in de periode sloten, en zonder slotTijd alleen bij alles', () => {
    const grens = periodeGrens('1M', nu)!;
    const trades = [
      trade({ id: 'binnen', status: 'gewonnen', aantalCoins: 2, exitPrijs: 130, slotTijd: nu - DAG }),
      trade({ id: 'opdegrens', status: 'verloren', aantalCoins: 1, exitPrijs: 90, slotTijd: grens }),
      trade({ id: 'ervoor', status: 'gewonnen', aantalCoins: 1, exitPrijs: 200, slotTijd: grens - 1 }),
      trade({ id: 'zonder', status: 'gewonnen', aantalCoins: 1, exitPrijs: 150 }),
    ];
    const maand = berekenPeriodeResultaat(trades, {}, {}, '1M', nu);
    expect(maand.gesloten).toBe(2);
    expect(maand.gerealiseerdUsd).toBe(60 - 10);
    const alles = berekenPeriodeResultaat(trades, {}, {}, 'alles', nu);
    expect(alles.gesloten).toBe(4);
    expect(alles.gerealiseerdUsd).toBe(60 - 10 + 100 + 50);
  });

  it('PR5: het resultaat van eToro gaat voor, anders het koersverschil op de exit, anders op doel of stop, en zonder aantal telt het niet als nul in het bedrag', () => {
    const r = (t: Partial<PortfolioTrade>) => berekenPeriodeResultaat([trade({ status: 'gewonnen', slotTijd: nu, ...t })], {}, {}, 'alles', nu);
    expect(r({ resultaatUsd: 7, aantalCoins: 2, exitPrijs: 130 }).gerealiseerdUsd).toBe(7);
    expect(r({ resultaatUsd: 0, aantalCoins: 2, exitPrijs: 130 }).gerealiseerdUsd).toBe(0);
    expect(r({ aantalCoins: 2, exitPrijs: 110 }).gerealiseerdUsd).toBe(20);
    expect(r({ aantalCoins: 2 }).gerealiseerdUsd).toBe(60);
    expect(r({ aantalCoins: 2, status: 'verloren' }).gerealiseerdUsd).toBe(-20);
    const zonderAantal = r({});
    expect(zonderAantal.gerealiseerdUsd).toBe(0);
    expect(zonderAantal.gesloten).toBe(1);
    expect(zonderAantal.pct).toBeNull();
  });

  it('PR6: een open positie telt mee met aantal en live koers, en zonder een van beide helemaal niet', () => {
    const trades = [
      trade({ id: 'ok', symbool: 'BTC', entryPrijs: 100, aantalCoins: 2 }),
      trade({ id: 'zonderKoers', symbool: 'ETH', entryPrijs: 100, aantalCoins: 2 }),
      trade({ id: 'zonderAantal', symbool: 'SOL', entryPrijs: 100 }),
      trade({ id: 'aantalNul', symbool: 'ADA', entryPrijs: 100, aantalCoins: 0 }),
    ];
    const uit = berekenPeriodeResultaat(trades, { BTC: 130, SOL: 130, ADA: 130 }, {}, 'alles', nu);
    expect(uit).toMatchObject({ status: 'compleet', ongerealiseerdUsd: 60, meegewogen: 1, zonderReferentie: 0, gesloten: 0, totaalUsd: 60 });
    expect(uit.pct).toBeCloseTo(30, 9);
  });

  it('PR7: binnen een periode is de referentie de koers op de grens voor een positie die er al was, en de entry voor een nieuwere', () => {
    const grens = periodeGrens('1M', nu)!;
    const historie = { BTC: [{ tijd: grens - DAG, close: 80 }, { tijd: grens + DAG, close: 500 }], ETH: [{ tijd: grens - DAG, close: 1 }] };
    const trades = [
      trade({ id: 'oud', symbool: 'BTC', entryPrijs: 50, aantalCoins: 1, openTijd: grens - 10 * DAG }),
      trade({ id: 'nieuw', symbool: 'ETH', entryPrijs: 100, aantalCoins: 2, openTijd: grens + DAG }),
    ];
    const uit = berekenPeriodeResultaat(trades, { BTC: 100, ETH: 130 }, historie, '1M', nu);
    expect(uit.ongerealiseerdUsd).toBe((100 - 80) + (130 - 100) * 2);
    expect(uit.meegewogen).toBe(2);
    expect(berekenPeriodeResultaat([trades[0]], { BTC: 100 }, historie, 'alles', nu).ongerealiseerdUsd).toBe(50);
  });

  it('PR8: een positie op precies de grens telt als nieuw (entry), en zonder openingstijd of zonder historie telt hij niet mee en wordt dat gemeld', () => {
    const grens = periodeGrens('1M', nu)!;
    const op = berekenPeriodeResultaat([trade({ symbool: 'BTC', entryPrijs: 100, aantalCoins: 1, openTijd: grens })], { BTC: 130 }, { BTC: [{ tijd: grens - 1, close: 10 }] }, '1M', nu);
    expect(op.ongerealiseerdUsd).toBe(30);
    const zonderTijd = berekenPeriodeResultaat([trade({ symbool: 'BTC', aantalCoins: 1 })], { BTC: 130 }, { BTC: [{ tijd: grens - 1, close: 10 }] }, '1M', nu);
    expect(zonderTijd).toMatchObject({ status: 'alleen-gerealiseerd', meegewogen: 0, zonderReferentie: 1, ongerealiseerdUsd: 0 });
    const zonderHistorie = berekenPeriodeResultaat([trade({ symbool: 'BTC', aantalCoins: 1, openTijd: grens - DAG })], { BTC: 130 }, {}, '1M', nu);
    expect(zonderHistorie).toMatchObject({ status: 'alleen-gerealiseerd', zonderReferentie: 1 });
    const zonderEntry = berekenPeriodeResultaat([trade({ symbool: 'BTC', entryPrijs: 0, aantalCoins: 1 })], { BTC: 130 }, {}, 'alles', nu);
    expect(zonderEntry.zonderReferentie).toBe(1);
  });

  it('PR9: de status is leeg zonder iets te melden, deels als een positie geen referentie had, alleen-gerealiseerd als geen enkele meetelde, en het percentage heeft een basis nodig', () => {
    expect(berekenPeriodeResultaat([], {}, {}, 'alles', nu)).toMatchObject({ status: 'leeg', totaalUsd: null, pct: null });
    const grens = periodeGrens('1M', nu)!;
    const gesloten = trade({ id: 'g', status: 'gewonnen', aantalCoins: 1, exitPrijs: 150, slotTijd: nu });
    const goed = trade({ id: 'a', symbool: 'BTC', aantalCoins: 1, openTijd: grens + DAG });
    const kwijt = trade({ id: 'b', symbool: 'ETH', aantalCoins: 1 });
    const deels = berekenPeriodeResultaat([goed, kwijt], { BTC: 110, ETH: 5 }, {}, '1M', nu);
    expect(deels).toMatchObject({ status: 'deels', meegewogen: 1, zonderReferentie: 1, totaalUsd: 10 });
    const alleen = berekenPeriodeResultaat([gesloten, kwijt], { ETH: 5 }, {}, '1M', nu);
    expect(alleen).toMatchObject({ status: 'alleen-gerealiseerd', totaalUsd: 50 });
    expect(alleen.pct).toBeCloseTo(50, 9);
    const alleenGesloten = berekenPeriodeResultaat([gesloten], {}, {}, '1M', nu);
    expect(alleenGesloten.status).toBe('compleet');
    expect(alleenGesloten.totaalUsd).toBe(50);
    const metBasis = berekenPeriodeResultaat([gesloten, goed], { BTC: 110 }, {}, '1M', nu);
    expect(metBasis.pct).toBeCloseTo((60 / 200) * 100, 9);
  });

  it('PR10: een gesloten trade telt nooit als ongerealiseerd, ook niet met een aantal en een live koers', () => {
    const gesloten = trade({ id: 'dicht', symbool: 'BTC', status: 'gewonnen', aantalCoins: 2, exitPrijs: 130, slotTijd: nu });
    const uit = berekenPeriodeResultaat([gesloten], { BTC: 200 }, {}, 'alles', nu);
    expect(uit.ongerealiseerdUsd).toBe(0);
    expect(uit.meegewogen).toBe(0);
    expect(uit.zonderReferentie).toBe(0);
    expect(uit.gerealiseerdUsd).toBe(60);
    expect(uit.status).toBe('compleet');
  });

  it('PR11: een aantal telt alleen mee als het groter is dan nul: een negatief aantal geeft geen resultaat en geen basis', () => {
    const r = (t: Partial<PortfolioTrade>) => berekenPeriodeResultaat([trade({ status: 'gewonnen', slotTijd: nu, ...t })], {}, {}, 'alles', nu);
    const negatief = r({ aantalCoins: -2, exitPrijs: 130 });
    expect(negatief.gerealiseerdUsd).toBe(0);
    expect(negatief.gesloten).toBe(1);
    expect(negatief.pct).toBeNull();
    const nul = r({ aantalCoins: 0, exitPrijs: 130 });
    expect(nul.gerealiseerdUsd).toBe(0);
    expect(nul.pct).toBeNull();
    // Een negatief aantal naast een gewone trade verlaagt de basis van het percentage niet.
    const gewoon = trade({ id: 'g', status: 'gewonnen', aantalCoins: 1, exitPrijs: 120, slotTijd: nu });
    const raar = trade({ id: 'r', status: 'gewonnen', aantalCoins: -1, exitPrijs: 130, slotTijd: nu });
    const samen = berekenPeriodeResultaat([gewoon, raar], {}, {}, 'alles', nu);
    expect(samen.gerealiseerdUsd).toBe(20);
    expect(samen.pct).toBeCloseTo(20, 9);
  });

  it('PR12: een gesloten eToro-trade zonder aantal telt in het bedrag maar niet in de basis, en een entry van nul is geen referentie', () => {
    const grens = periodeGrens('1M', nu)!;
    const zonderAantal = trade({ id: 'e', status: 'gewonnen', resultaatUsd: 10, slotTijd: nu });
    const gewoon = trade({ id: 'g', status: 'gewonnen', aantalCoins: 1, exitPrijs: 120, slotTijd: nu });
    const samen = berekenPeriodeResultaat([zonderAantal, gewoon], {}, {}, 'alles', nu);
    expect(samen.gerealiseerdUsd).toBe(30);
    expect(samen.pct).toBeCloseTo(30, 9);
    // Een nieuwere positie met entry nul heeft geen bruikbare referentie, ook niet binnen een periode.
    const nieuw = trade({ symbool: 'BTC', entryPrijs: 0, aantalCoins: 1, openTijd: grens + DAG });
    const uit = berekenPeriodeResultaat([nieuw], { BTC: 130 }, {}, '1M', nu);
    expect(uit.zonderReferentie).toBe(1);
    expect(uit.meegewogen).toBe(0);
    expect(uit.ongerealiseerdUsd).toBe(0);
  });
});
