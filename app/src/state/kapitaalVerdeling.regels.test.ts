// Regels van kapitaalVerdeling.ts, zie docs/testregels.md (KV1 t/m KV5).
import { describe, it, expect } from 'vitest';
import type { CopyHerkomst } from './copyOpslag';
import type { PortfolioTrade } from './portfolioTypes';
import { copyVanPerPositie, copyAandeel } from './kapitaalVerdeling';

const trade = (t: Partial<PortfolioTrade>): PortfolioTrade =>
  ({ id: 't', symbool: 'ETH', naam: 'Ether', entryPrijs: 100, stopLoss: 90, takeProfit: 130, rr: 3, datum: '1 jan 2026', status: 'open', bron: 'etoro', etoroOmgeving: 'demo', etoroPositionID: 1, ...t }) as PortfolioTrade;
const herkomst = (h: Partial<CopyHerkomst>): CopyHerkomst =>
  ({ verzoekId: 'x', username: 'jan', bronPositieId: 9, symbool: 'ETH', omgeving: 'demo', tijd: 0, etoroPositionID: 1, ...h }) as CopyHerkomst;
const invoer = (o: Partial<Parameters<typeof copyAandeel>[0]>) =>
  ({ trades: [], herkomst: [herkomst({})], livePrijzen: {}, omgeving: 'demo' as const, copyTraderUsd: 0, ...o });

describe('kapitaalVerdeling', () => {
  it('KV1: een copy-herkomst telt alleen voor de gekozen omgeving en alleen met een positionID', () => {
    const lijst = [
      herkomst({ etoroPositionID: 1, username: 'jan' }),
      herkomst({ etoroPositionID: 2, omgeving: 'real', username: 'piet' }),
      herkomst({ etoroPositionID: undefined, username: 'kees' }),
    ];
    const demo = copyVanPerPositie(lijst, 'demo');
    expect([...demo.entries()]).toEqual([[1, 'jan']]);
    expect([...copyVanPerPositie(lijst, 'real').entries()]).toEqual([[2, 'piet']]);
  });

  it('KV2: een Kader-copy wordt gewaardeerd op aantal maal live koers, zonder aantal of koers op het bedrag, en anders op nul, ook bij een negatief bedrag', () => {
    const lijst = [
      herkomst({ etoroPositionID: 1 }), herkomst({ etoroPositionID: 2 }), herkomst({ etoroPositionID: 3 }),
      herkomst({ etoroPositionID: 4 }), herkomst({ etoroPositionID: 5 }), herkomst({ etoroPositionID: 6 }),
      herkomst({ etoroPositionID: 7 }),
    ];
    const trades = [
      trade({ etoroPositionID: 1, symbool: 'A', aantalCoins: 2, bedragUsd: 999 }),
      trade({ etoroPositionID: 2, symbool: 'B', aantalCoins: 2, bedragUsd: 40 }),
      trade({ etoroPositionID: 3, symbool: 'C', bedragUsd: 30, }),
      trade({ etoroPositionID: 4, symbool: 'D', aantalCoins: 0, bedragUsd: 20 }),
      trade({ etoroPositionID: 5, symbool: 'E', aantalCoins: 3 }),
      trade({ etoroPositionID: 6, symbool: 'F', bedragUsd: 0 }),
      trade({ etoroPositionID: 7, symbool: 'G', bedragUsd: -5 }),
    ];
    const a = copyAandeel(invoer({ trades, herkomst: lijst, livePrijzen: { A: 50, C: 7, D: 8, F: 1 } }));
    // A: 2 x 50. B: geen koers, dus 40. C: geen aantal, dus 30. D: aantal 0, dus 20. E: wel aantal maar geen koers en geen bedrag, dus 0. F: 0. G: een negatief bedrag telt als 0.
    expect(a.copiesUsd).toBe(100 + 40 + 30 + 20);
    expect(a.kaderCopies).toBe(7);
  });

  it('KV3: alleen open eToro-posities van de gekozen omgeving met een herkende copy tellen mee', () => {
    const trades = [
      trade({ id: 'goed', etoroPositionID: 1, bedragUsd: 10 }),
      trade({ id: 'dicht', etoroPositionID: 1, bedragUsd: 20, status: 'gewonnen' }),
      trade({ id: 'hand', etoroPositionID: 1, bedragUsd: 40, bron: 'handmatig' }),
      trade({ id: 'real', etoroPositionID: 1, bedragUsd: 80, etoroOmgeving: 'real' }),
      trade({ id: 'zonderId', etoroPositionID: undefined, bedragUsd: 160 }),
      trade({ id: 'onbekend', etoroPositionID: 7, bedragUsd: 320 }),
    ];
    const a = copyAandeel(invoer({ trades }));
    expect(a.kaderCopies).toBe(1);
    expect(a.copiesUsd).toBe(10);
  });

  it('KV4: een ontbrekende omgeving op een trade is echt', () => {
    const t = trade({ etoroPositionID: 1, bedragUsd: 10, etoroOmgeving: undefined });
    expect(copyAandeel(invoer({ trades: [t], omgeving: 'real', herkomst: [herkomst({ omgeving: 'real' })] })).kaderCopies).toBe(1);
    expect(copyAandeel(invoer({ trades: [t], omgeving: 'demo' })).kaderCopies).toBe(0);
  });

  it('KV5: het geld in CopyTrader-relaties telt bij het totaal op en is nooit negatief', () => {
    const t = trade({ etoroPositionID: 1, bedragUsd: 10 });
    expect(copyAandeel(invoer({ trades: [t], copyTraderUsd: 100 }))).toEqual({ copiesUsd: 110, kaderCopies: 1, copyTraderUsd: 100 });
    expect(copyAandeel(invoer({ trades: [t], copyTraderUsd: -5 }))).toEqual({ copiesUsd: 10, kaderCopies: 1, copyTraderUsd: 0 });
  });
});
