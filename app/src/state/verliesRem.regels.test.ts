// Regels van verliesRem.ts, zie docs/testregels.md (VR1 t/m VR7).
import { describe, it, expect } from 'vitest';
import { bepaalRem, remTotTekst, REM_DUUR_MS } from './verliesRem';
import type { PortfolioTrade } from './portfolioTypes';

// Entry 100, stop 90: een exit van 97,5 is precies -0,25 R, 90 is -1 R, 130 is +3 R.
const gesloten = (slotTijd: number | undefined, exitPrijs: number, extra: Partial<PortfolioTrade> = {}): PortfolioTrade =>
  ({ id: String(slotTijd), symbool: 'BTC', naam: 'Bitcoin', rr: 3, datum: '1 jan 2026', entryPrijs: 100, stopLoss: 90, takeProfit: 130, status: exitPrijs >= 100 ? 'gewonnen' : 'verloren', exitPrijs, slotTijd, bron: 'etoro', ...extra }) as PortfolioTrade;

const nu = 10_000_000;

describe('verliesRem', () => {
  it('VR1: drie verliestrades op rij zetten de rem 24 uur aan, gerekend vanaf de laatste sluiting', () => {
    const trades = [gesloten(1000, 90), gesloten(2000, 90), gesloten(3000, 90)];
    expect(bepaalRem(trades, 'real', null, nu)).toEqual({ anker: 3000, tot: 3000 + REM_DUUR_MS });
  });

  it('VR2: met minder dan drie beoordeelbare trades is er geen rem', () => {
    expect(bepaalRem([gesloten(1000, 90), gesloten(2000, 90)], 'real', null, nu)).toBeNull();
    expect(bepaalRem([], 'real', null, nu)).toBeNull();
  });

  it('VR3: de grens ligt op -0,25 R: precies daarop is een verlies, net erboven niet', () => {
    expect(bepaalRem([gesloten(1000, 97.5), gesloten(2000, 97.5), gesloten(3000, 97.5)], 'real', null, nu)).not.toBeNull();
    expect(bepaalRem([gesloten(1000, 97.6), gesloten(2000, 97.5), gesloten(3000, 97.5)], 'real', null, nu)).toBeNull();
  });

  it('VR4: alleen de drie laatste sluitingen tellen, ongeacht de volgorde van de lijst; een winst als laatste breekt de reeks', () => {
    const lijst = [gesloten(5000, 130), gesloten(1000, 90), gesloten(4000, 90), gesloten(2000, 90), gesloten(3000, 90)];
    expect(bepaalRem(lijst, 'real', null, nu)).toBeNull();
    const oudeWinst = [gesloten(100, 130), gesloten(3000, 90), gesloten(1000, 90), gesloten(2000, 90)];
    expect(bepaalRem(oudeWinst, 'real', null, nu)).toEqual({ anker: 3000, tot: 3000 + REM_DUUR_MS });
  });

  it('VR5: open trades, trades zonder sluittijd en trades zonder R tellen niet mee', () => {
    const basis = [gesloten(1000, 90), gesloten(2000, 90)];
    expect(bepaalRem([...basis, gesloten(3000, 90, { status: 'open' })], 'real', null, nu)).toBeNull();
    expect(bepaalRem([...basis, gesloten(undefined, 90)], 'real', null, nu)).toBeNull();
    expect(bepaalRem([...basis, gesloten(3000, 90, { stopLoss: 0 })], 'real', null, nu)).toBeNull();
    // Een trade zonder R tussen drie verliezen haalt geen van hen uit de reeks.
    expect(bepaalRem([...basis, gesloten(2500, 90, { stopLoss: 0 }), gesloten(3000, 90)], 'real', null, nu)).not.toBeNull();
  });

  it('VR6: de rem loopt precies 24 uur en stopt als de gebruiker hem voor deze reeks ophief', () => {
    const trades = [gesloten(1000, 90), gesloten(2000, 90), gesloten(3000, 90)];
    const tot = 3000 + REM_DUUR_MS;
    expect(bepaalRem(trades, 'real', null, tot - 1)).not.toBeNull();
    expect(bepaalRem(trades, 'real', null, tot)).toBeNull();
    expect(bepaalRem(trades, 'real', 3000, nu)).toBeNull();
    expect(bepaalRem(trades, 'real', 2000, nu)).not.toBeNull();
  });

  it('VR7: in Demo tellen handmatige trades niet mee voor de rem', () => {
    const trades = [gesloten(1000, 90), gesloten(2000, 90), gesloten(3000, 90, { bron: 'handmatig' })];
    expect(bepaalRem(trades, 'real', null, nu)).not.toBeNull();
    expect(bepaalRem(trades, 'demo', null, nu)).toBeNull();
  });

  it('VR8: de remtekst noemt vandaag of morgen en de tijd met voorloopnullen', () => {
    const dag = (u: number, m: number, d = 15) => new Date(2026, 0, d, u, m).getTime();
    expect(remTotTekst(dag(21, 40), dag(8, 0))).toBe('vandaag 21:40');
    expect(remTotTekst(dag(9, 5, 16), dag(21, 0))).toBe('morgen 09:05');
    expect(remTotTekst(dag(0, 30, 16), dag(23, 59))).toBe('morgen 00:30');
    expect(remTotTekst(dag(23, 59), dag(0, 1))).toBe('vandaag 23:59');
  });
});
