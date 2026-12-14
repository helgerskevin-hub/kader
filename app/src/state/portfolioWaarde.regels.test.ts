// Regels van portfolioWaarde.ts, zie docs/testregels.md (PW1 t/m PW15).
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { dagSleutel, metMomentopname, resultaatOp, berekenWaardeReeks, MAX_MOMENTOPNAMES, WAARDE_DAGEN } from './portfolioWaarde';
import type { PortfolioTrade } from './portfolioTypes';

const DAG = 24 * 60 * 60 * 1000;
const nu = new Date(2026, 5, 15, 14, 30).getTime();
const trade = (t: Partial<PortfolioTrade>): PortfolioTrade =>
  ({ id: 't', symbool: 'BTC', naam: 'Bitcoin', rr: 3, datum: '1 jan 2026', entryPrijs: 100, stopLoss: 90, takeProfit: 130, status: 'open', ...t }) as PortfolioTrade;

describe('portfolioWaarde', () => {
  it('PW1: de dagsleutel is de lokale kalenderdag als JJJJ-MM-DD met voorloopnullen', () => {
    expect(dagSleutel(new Date(2026, 0, 5, 12).getTime())).toBe('2026-01-05');
    expect(dagSleutel(new Date(2026, 8, 9, 23, 59).getTime())).toBe('2026-09-09');
    expect(dagSleutel(new Date(2026, 11, 31, 0, 0).getTime())).toBe('2026-12-31');
  });

  it('PW2: per kalenderdag blijft een momentopname over, de laatste wint, de lijst blijft op tijd gesorteerd en begrensd', () => {
    const d1 = new Date(2026, 5, 10, 9).getTime();
    const d2 = new Date(2026, 5, 11, 9).getTime();
    const lijst = metMomentopname([{ dag: dagSleutel(d2), tijd: d2, waarde: 20 }], d1, 10);
    expect(lijst.map(m => m.waarde)).toEqual([10, 20]);
    const vervangen = metMomentopname(lijst, d2 + 1000, 25);
    expect(vervangen).toEqual([{ dag: dagSleutel(d1), tijd: d1, waarde: 10 }, { dag: dagSleutel(d2), tijd: d2 + 1000, waarde: 25 }]);
    const vol = Array.from({ length: MAX_MOMENTOPNAMES }, (_, i) => ({ dag: `x${i}`, tijd: i, waarde: i }));
    const afgekapt = metMomentopname(vol, nu, 1);
    expect(afgekapt).toHaveLength(MAX_MOMENTOPNAMES);
    expect(afgekapt[0].dag).toBe('x1');
    expect(afgekapt[afgekapt.length - 1].waarde).toBe(1);
  });

  it('PW3: het resultaat op een moment is het gerealiseerde van wat toen al sloot plus de koersbeweging van wat toen open stond', () => {
    const trades = [
      trade({ id: 'dicht', status: 'gewonnen', aantalCoins: 1, exitPrijs: 150, slotTijd: nu - 5 * DAG, openTijd: nu - 20 * DAG }),
      trade({ id: 'later', status: 'gewonnen', aantalCoins: 1, exitPrijs: 300, slotTijd: nu + DAG, openTijd: nu - 20 * DAG }),
      trade({ id: 'open', aantalCoins: 2, openTijd: nu - 10 * DAG }),
    ];
    const koers = () => 120;
    // Dicht: +50. Later: nog open op `nu`, dus (120-100)*1. Open: (120-100)*2.
    expect(resultaatOp(trades, koers, nu)).toBe(50 + 20 + 40);
    // Op de slottijd zelf telt de gesloten trade al als gesloten.
    expect(resultaatOp([trades[0]], koers, nu - 5 * DAG)).toBe(50);
  });

  it('PW4: een positie zonder openingstijd, van na het moment, zonder aantal of dichtgegaan zonder slottijd blijft buiten het resultaat', () => {
    const koers = () => 120;
    expect(resultaatOp([trade({ aantalCoins: 1 })], koers, nu)).toBe(0);
    expect(resultaatOp([trade({ aantalCoins: 1, openTijd: nu + 1 })], koers, nu)).toBe(0);
    expect(resultaatOp([trade({ aantalCoins: 1, openTijd: nu })], koers, nu)).toBe(20);
    expect(resultaatOp([trade({ openTijd: nu - DAG })], koers, nu)).toBe(0);
    expect(resultaatOp([trade({ aantalCoins: 0, openTijd: nu - DAG })], koers, nu)).toBe(0);
    expect(resultaatOp([trade({ aantalCoins: 1, openTijd: nu - DAG, status: 'gewonnen' })], koers, nu)).toBe(0);
    expect(resultaatOp([trade({ status: 'gewonnen', slotTijd: nu - DAG, aantalCoins: 1, exitPrijs: 150 })], koers, nu)).toBe(50);
    expect(resultaatOp([trade({ status: 'gewonnen', slotTijd: nu - DAG })], koers, nu)).toBe(0);
  });

  it('PW5: een open positie zonder koers maakt het resultaat onbekend in plaats van een gat te laten vallen', () => {
    expect(resultaatOp([trade({ aantalCoins: 1, openTijd: nu - DAG })], () => null, nu)).toBeNull();
  });

  it('PW6: de reeks eindigt met de waarde van nu, een echte opname gaat voor terugrekenen, en teruggerekende dagen verschuiven met wat er sindsdien verdiend is', () => {
    const vandaag = new Date(2026, 5, 15).getTime();
    const trades = [trade({ symbool: 'BTC', entryPrijs: 100, aantalCoins: 1, openTijd: vandaag - 3 * DAG })];
    const dagKoers = (d: number, close: number) => ({ tijd: new Date(2026, 5, 15 - d, 12).getTime(), close });
    const koersen = { BTC: [dagKoers(3, 100), dagKoers(2, 110), dagKoers(1, 120)] };
    const reeks = berekenWaardeReeks({ trades, koersen, livePrijzen: { BTC: 130 }, momentopnames: [], nu, waardeNu: 1000 });
    expect(reeks[reeks.length - 1]).toEqual({ tijd: nu, waarde: 1000, berekend: false });
    const berekend = reeks.filter(p => p.berekend);
    expect(berekend.length).toBeGreaterThanOrEqual(3);
    // Gisteren stond BTC op 120: 10 lager dan nu.
    expect(reeks[reeks.length - 2].waarde).toBe(990);
    expect(reeks[reeks.length - 3].waarde).toBe(980);
    expect(reeks[reeks.length - 4].waarde).toBe(970);
    expect(reeks.map(p => p.tijd)).toEqual([...reeks.map(p => p.tijd)].sort((a, b) => a - b));

    const gisteren = new Date(2026, 5, 14, 20).getTime();
    const metOpname = berekenWaardeReeks({ trades, koersen, livePrijzen: { BTC: 130 }, momentopnames: [{ dag: dagSleutel(gisteren), tijd: gisteren, waarde: 2000 }], nu, waardeNu: 1000 });
    const opnamePunt = metOpname.find(p => p.tijd === gisteren)!;
    expect(opnamePunt).toEqual({ tijd: gisteren, waarde: 2000, berekend: false });
    // Een dag eerder is teruggerekend vanaf die opname (BTC 10 lager dan op die dag).
    expect(metOpname[metOpname.indexOf(opnamePunt) - 1]).toMatchObject({ berekend: true, waarde: 1990 });
  });

  it('PW7: zonder waarde van nu eindigt de reeks bij de opname van vandaag, en zonder bekende punten blijft hij leeg', () => {
    const op = new Date(2026, 5, 15, 9).getTime();
    const reeks = berekenWaardeReeks({ trades: [], koersen: {}, livePrijzen: {}, momentopnames: [{ dag: dagSleutel(op), tijd: op, waarde: 500 }], nu, waardeNu: null });
    expect(reeks[reeks.length - 1]).toEqual({ tijd: op, waarde: 500, berekend: false });
    expect(reeks.slice(0, -1).every(p => p.berekend && p.waarde === 500 && p.tijd < op)).toBe(true);
    expect(berekenWaardeReeks({ trades: [], koersen: {}, livePrijzen: {}, momentopnames: [], nu, waardeNu: null })).toEqual([]);
    const vrij = berekenWaardeReeks({ trades: [], koersen: {}, livePrijzen: {}, momentopnames: [], nu, waardeNu: 100 });
    expect(vrij[vrij.length - 1]).toEqual({ tijd: nu, waarde: 100, berekend: false });
    expect(vrij.slice(0, -1).every(p => p.berekend && p.waarde === 100)).toBe(true);
    expect(WAARDE_DAGEN).toBe(365);
  });

  it('PW8: een positie zonder positief aantal telt niet mee in het resultaat, ook niet als de koers onbekend is', () => {
    const open = (aantalCoins: number) => trade({ aantalCoins, openTijd: nu - DAG });
    expect(resultaatOp([open(0)], () => null, nu)).toBe(0);
    expect(resultaatOp([open(-1)], () => 120, nu)).toBe(0);
    expect(resultaatOp([open(-1)], () => null, nu)).toBe(0);
    expect(resultaatOp([open(1)], () => 120, nu)).toBe(20);
  });

  it('PW9: een trade zonder openingstijd verkort de reeks van de andere posities niet', () => {
    const vandaag = new Date(2026, 5, 15).getTime();
    const dagKoers = (d: number, close: number) => ({ tijd: new Date(2026, 5, 15 - d, 12).getTime(), close });
    const koersen = { BTC: [dagKoers(3, 100), dagKoers(2, 110), dagKoers(1, 120)] };
    const metBeide = [trade({ symbool: 'BTC', aantalCoins: 1, openTijd: vandaag - 3 * DAG }), trade({ id: 'oud', symbool: 'ETH' })];
    const reeks = berekenWaardeReeks({ trades: metBeide, koersen, livePrijzen: { BTC: 130 }, momentopnames: [], nu, waardeNu: 1000 });
    expect(reeks.filter(p => p.berekend).length).toBeGreaterThanOrEqual(3);
    expect(reeks[reeks.length - 2].waarde).toBe(990);
  });

  it('PW10: zonder koers van nu voor een open positie wordt er niet teruggerekend en bevat de reeks geen onbekende waarden', () => {
    const trades = [trade({ symbool: 'BTC', aantalCoins: 1, openTijd: nu - 3 * DAG })];
    const koersen = { BTC: [{ tijd: nu - 2 * DAG, close: 110 }] };
    const reeks = berekenWaardeReeks({ trades, koersen, livePrijzen: {}, momentopnames: [], nu, waardeNu: 1000 });
    expect(reeks).toEqual([{ tijd: nu, waarde: 1000, berekend: false }]);
  });

  it('PW11: een dag waarvan het resultaat onbekend is geeft geen teruggerekend punt, en een opname van zo een dag is geen uitgangspunt', () => {
    const vandaag = new Date(2026, 5, 15).getTime();
    const einde = (d: number) => new Date(2026, 5, 15 - d, 23, 59, 59, 999).getTime();
    // Alleen gisteren heeft een koers; de twee dagen daarvoor (positie al open) hebben er geen.
    const trades = [trade({ symbool: 'BTC', aantalCoins: 1, openTijd: vandaag - 3 * DAG })];
    const koersen = { BTC: [{ tijd: new Date(2026, 5, 14, 12).getTime(), close: 120 }] };
    const reeks = berekenWaardeReeks({ trades, koersen, livePrijzen: { BTC: 130 }, momentopnames: [], nu, waardeNu: 1000 });
    expect(reeks.some(p => p.tijd === einde(1))).toBe(true);
    expect(reeks.some(p => p.tijd === einde(2) || p.tijd === einde(3))).toBe(false);
    expect(reeks.some(p => p.tijd === einde(4))).toBe(true);
    // Een opname op een dag zonder bekend resultaat levert geen punten op voor de dagen ervoor.
    const gisteren = new Date(2026, 5, 14, 20).getTime();
    const opname = [{ dag: dagSleutel(gisteren), tijd: gisteren, waarde: 2000 }];
    const alleenOpname = berekenWaardeReeks({ trades, koersen: {}, livePrijzen: {}, momentopnames: opname, nu, waardeNu: null });
    expect(alleenOpname).toEqual([{ tijd: gisteren, waarde: 2000, berekend: false }]);
  });

  it('PW12: opnames van vóór de oudste trade verlengen de reeks tot de oudste opname', () => {
    const oud = new Date(2026, 5, 5, 9).getTime();
    const reeks = berekenWaardeReeks({ trades: [], koersen: {}, livePrijzen: {}, momentopnames: [{ dag: dagSleutel(oud), tijd: oud, waarde: 700 }], nu, waardeNu: 1000 });
    expect(reeks.find(p => p.tijd === oud)).toEqual({ tijd: oud, waarde: 700, berekend: false });
    expect(reeks[0].tijd).toBeLessThanOrEqual(oud);
    expect(reeks.filter(p => p.tijd > oud && p.tijd < nu).every(p => p.berekend)).toBe(true);
  });

  it('PW13: de reeks kijkt hooguit WAARDE_DAGEN dagen terug, ook bij oudere trades of opnames', () => {
    const oud = nu - 500 * DAG;
    const reeks = berekenWaardeReeks({ trades: [], koersen: {}, livePrijzen: {}, momentopnames: [{ dag: dagSleutel(oud), tijd: oud, waarde: 700 }], nu, waardeNu: 1000 });
    expect(reeks[0].tijd).toBeGreaterThanOrEqual(nu - (WAARDE_DAGEN + 1) * DAG);
    expect(reeks.length).toBeLessThanOrEqual(WAARDE_DAGEN + 2);
    expect(reeks.some(p => p.tijd === oud)).toBe(false);
  });

  it('PW14: een teruggerekende dag wordt gemeten aan het einde van die kalenderdag', () => {
    const gisterAvond = new Date(2026, 5, 14, 20).getTime();
    const trades = [trade({ symbool: 'BTC', entryPrijs: 100, aantalCoins: 1, openTijd: gisterAvond })];
    const koersen = { BTC: [{ tijd: new Date(2026, 5, 14, 21).getTime(), close: 110 }] };
    const reeks = berekenWaardeReeks({ trades, koersen, livePrijzen: { BTC: 130 }, momentopnames: [], nu, waardeNu: 1000 });
    const eindeGisteren = new Date(2026, 5, 14, 23, 59, 59, 999).getTime();
    // Aan het einde van gisteren stond BTC op 110: 20 lager dan nu. De 970 is de waarde op 13 juni, de dag voor het openen van de positie.
    expect(reeks.find(p => p.tijd === eindeGisteren)).toEqual({ tijd: eindeGisteren, waarde: 980, berekend: true });
    expect(reeks.find(p => p.tijd === new Date(2026, 5, 13, 23, 59, 59, 999).getTime())!.waarde).toBe(970);
  });
});

// De tijdzone van het proces staat bij de start vast; Node leest een wijziging van process.env.TZ
// wel direct. Zo draait deze regel overal (ook op een UTC-runner en onder Stryker) in Amsterdam,
// zonder de andere tests te raken. De stand wordt na afloop teruggezet.
describe('portfolioWaarde rond zomer- en wintertijd (Europe/Amsterdam)', () => {
  let oudeTz: string | undefined;
  beforeAll(() => {
    oudeTz = process.env.TZ;
    process.env.TZ = 'Europe/Amsterdam';
  });
  afterAll(() => {
    if (oudeTz === undefined) delete process.env.TZ;
    else process.env.TZ = oudeTz;
  });

  const metTrade = (open: number, nuTijd: number) =>
    berekenWaardeReeks({
      trades: [trade({ symbool: 'BTC', entryPrijs: 100, aantalCoins: 1, openTijd: open })],
      koersen: { BTC: [{ tijd: open, close: 100 }] },
      livePrijzen: { BTC: 100 },
      momentopnames: [],
      nu: nuTijd,
      waardeNu: 1000,
    });

  // Alle kalenderdagen van `van` t/m `tot` (maand 0-gebaseerd), elk aan het einde van de dag.
  const dagEinden = (maand: number, van: number, tot: number) =>
    Array.from({ length: tot - van + 1 }, (_, i) => new Date(2026, maand, van + i, 23, 59, 59, 999).getTime());

  it('PW15: elke dag wordt aan het einde van die kalenderdag gemeten en komt precies een keer voor, ook na de wintertijd', () => {
    // De wintertijd gaat in op 25 oktober 2026 (een dag van 25 uur).
    const reeks = metTrade(new Date(2026, 9, 1, 12).getTime(), new Date(2026, 10, 3, 14, 30).getTime());
    const berekend = reeks.filter(p => p.berekend).map(p => p.tijd);
    expect(berekend).toEqual(expect.arrayContaining(dagEinden(9, 1, 31).concat(dagEinden(10, 1, 2))));
    expect(berekend.every(t => new Date(t).getHours() === 23 && new Date(t).getMinutes() === 59)).toBe(true);
    expect(new Set(berekend.map(dagSleutel)).size).toBe(berekend.length);
  });

  it('PW15: elke dag wordt aan het einde van die kalenderdag gemeten en komt precies een keer voor, ook na de zomertijd', () => {
    // De zomertijd gaat in op 29 maart 2026 (een dag van 23 uur).
    const reeks = metTrade(new Date(2026, 2, 1, 12).getTime(), new Date(2026, 3, 5, 14, 30).getTime());
    const berekend = reeks.filter(p => p.berekend).map(p => p.tijd);
    expect(berekend).toEqual(expect.arrayContaining(dagEinden(2, 1, 31).concat(dagEinden(3, 1, 4))));
    expect(berekend.every(t => new Date(t).getHours() === 23 && new Date(t).getMinutes() === 59)).toBe(true);
    expect(new Set(berekend.map(dagSleutel)).size).toBe(berekend.length);
  });
});
