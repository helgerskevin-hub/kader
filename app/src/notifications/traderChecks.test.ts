// Speelt checkFavorieteTraders na (negen rondes) met nagebootste opslag, meldingen en eToro-antwoorden.
// Omgezet uit scripts/test-traderChecks.ts: de nagebootste modules lopen nu via vi.mock.
import { describe, it, expect, vi } from 'vitest';

const staat = vi.hoisted(() => ({
  opslag: new Map<string, string>(),
  meldingen: [] as { titel: string; tekst: string; data?: unknown }[],
  scenario: {} as Record<string, { positions: any[] }>,
  // Draait midden in het ophalen, om een gelijktijdige schrijfactie van de gebruiker na te bootsen.
  tijdensOphalen: null as (() => void) | null,
}));

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (k: string) => staat.opslag.get(k) ?? null,
    setItem: async (k: string, v: string) => { staat.opslag.set(k, v); },
    removeItem: async (k: string) => { staat.opslag.delete(k); },
    multiRemove: async (ks: string[]) => ks.forEach(k => staat.opslag.delete(k)),
  },
}));
vi.mock('expo-notifications', () => ({
  setNotificationHandler: () => {},
  requestPermissionsAsync: async () => ({ status: 'granted' }),
  setNotificationChannelAsync: async () => {},
  cancelAllScheduledNotificationsAsync: async () => {},
  scheduleNotificationAsync: async ({ content }: any) => { staat.meldingen.push({ titel: content.title, tekst: content.body, data: content.data }); },
  AndroidImportance: { HIGH: 4, DEFAULT: 3 },
  SchedulableTriggerInputTypes: { DAILY: 'daily' },
}));
vi.mock('react-native', () => ({ Platform: { OS: 'android', select: (o: any) => o.android ?? o.default } }));
// Koers van nu, voor de uitstap in het trackrecord.
vi.mock('../engine/marketData', () => ({
  haalLaatstePrijzen: async (s: string[]) => Object.fromEntries(s.map(x => [x, x === 'BTC' ? 63000 : 1])),
}));
vi.mock('../state/etoroSleutels', () => ({
  actieveSleutels: async () => ({ apiKey: 'a', userKey: 'b', omgeving: 'demo' }),
}));
vi.mock('../state/meldingVoorkeur', () => ({ meldingenAan: async () => true }));
vi.mock('../engine/etoroTraders', () => ({
  haalLivePortfolio: async (naam: string) => {
    if (staat.tijdensOphalen) { const f = staat.tijdensOphalen; staat.tijdensOphalen = null; f(); }
    if (!staat.scenario[naam]) throw new Error('onbereikbaar');
    return staat.scenario[naam];
  },
  vulSymbolenAan: async (ids: number[], kaart: Record<string, string | null>) => {
    const v = { ...kaart };
    for (const id of ids) v[String(id)] = id === 100000 ? 'BTC' : id === 100001 ? 'ETH' : id === 100043 ? 'SHIB' : null;
    return v;
  },
}));

import { checkFavorieteTraders } from './traderChecks';
import { SLEUTELS } from '../storage/opslag';

const controle = (ok: boolean, tekst: string) => expect(ok, tekst).toBe(true);

describe('checkFavorieteTraders', () => {
  it('speelt negen rondes na: kennismaking, nieuwe trades, sluiting, bundeling, stille uren, vergeten en lege portfolio', async () => {
    const zet = (k: string, v: unknown) => staat.opslag.set(k, JSON.stringify(v));
    const lees = (k: string) => JSON.parse(staat.opslag.get(k) ?? 'null');
    zet(SLEUTELS.copyInstellingen, { bedragUsd: 50, meldingen: true, stilleUren: false, ingesteld: true });
    zet(SLEUTELS.favorieteTraders, [{ username: 'jan', cid: 1 }, { username: 'piet', cid: 2 }]);

    const nu = new Date().toISOString();
    const oud = new Date(Date.now() - 3 * 24 * 3600e3).toISOString();
    staat.scenario = {
      jan: { positions: [
        { positionId: 1, instrumentId: 100000, openRate: 60000, isBuy: true, openTimestamp: oud },
        { positionId: 2, instrumentId: 100001, openRate: 3000, isBuy: true, openTimestamp: nu },
      ] },
      piet: { positions: [] },
    };

    // Ronde 1: eerste kennismaking. Geen melding, alleen het recente in de feed.
    let u = await checkFavorieteTraders();
    controle(u.gemeld === 0 && staat.meldingen.length === 0, 'eerste ronde meldt niets');
    let feed = lees(SLEUTELS.traderFeed) ?? [];
    controle(feed.length === 1 && feed[0].positionId === 2, 'alleen de positie van vandaag staat in de feed');

    // Ronde 2: jan opent BTC long met stop, een short, een aandeel en een copy van iemand anders.
    staat.scenario.jan.positions.push(
      { positionId: 3, instrumentId: 100000, openRate: 61000, isBuy: true, stopLossRate: 58000, takeProfitRate: 70000, openTimestamp: nu },
      { positionId: 4, instrumentId: 100001, openRate: 3000, isBuy: false, openTimestamp: nu },
      { positionId: 5, instrumentId: 1001, openRate: 200, isBuy: true, openTimestamp: nu },
      { positionId: 6, instrumentId: 100000, openRate: 61000, isBuy: true, parentPositionId: 99, openTimestamp: nu },
    );
    u = await checkFavorieteTraders();
    controle(u.nieuw === 3, `drie nieuwe directe posities (was ${u.nieuw})`);
    controle(staat.meldingen.length === 1, 'één melding voor de ene kopieerbare trade');
    controle(staat.meldingen[0]?.titel === 'jan kocht BTC', `titel klopt: ${staat.meldingen[0]?.titel}`);
    controle(/Long op \$61,000\.00 · stop \$58,000\.00 · doel \$70,000\.00\. Tik om te kopiëren\./.test(staat.meldingen[0]?.tekst ?? ''), `tekst klopt: ${staat.meldingen[0]?.tekst}`);
    controle(/Geen financieel advies/.test(staat.meldingen[0]?.tekst ?? ''), 'disclaimer staat erbij');
    controle((staat.meldingen[0]?.data as any)?.doel?.soort === 'copy' && (staat.meldingen[0]?.data as any)?.doel?.sleutel === 'jan:3', 'tik opent de trade');
    feed = lees(SLEUTELS.traderFeed);
    controle(feed.some((i: any) => i.positionId === 5 && i.symbool === null), 'het aandeel staat als buiten Kader');
    let track = lees(SLEUTELS.traderTrackrecord) ?? [];
    controle(track.length === 1 && track[0].sleutel === 'jan:3' && track[0].instap === 61000 && track[0].uitstap === null,
      `trackrecord: alleen de long in een Kader-coin, nog open (${JSON.stringify(track)})`);
    controle(!feed.some((i: any) => i.positionId === 6), 'de copy van iemand anders telt niet');

    // Ronde 3: niets nieuw, geen nieuwe melding.
    u = await checkFavorieteTraders();
    controle(u.nieuw === 0 && staat.meldingen.length === 1, 'zonder nieuws geen melding');

    // Ronde 4: jij kopieerde positie 3, jouw positie 777 staat open; jan sluit 3.
    zet(SLEUTELS.copyHerkomst, [{ verzoekId: 'v1', username: 'jan', bronPositieId: 3, symbool: 'BTC', omgeving: 'demo', tijd: Date.now(), etoroPositionID: 777 }]);
    zet(SLEUTELS.portfolio, [{ id: 't1', symbool: 'BTC', status: 'open', etoroPositionID: 777, etoroOmgeving: 'demo', entryPrijs: 61000 }]);
    staat.scenario.jan.positions = staat.scenario.jan.positions.filter((p: any) => p.positionId !== 3);
    u = await checkFavorieteTraders();
    controle(u.gesloten === 1, 'sluiting gezien');
    controle(staat.meldingen.length === 2 && staat.meldingen[1].titel === 'jan is uit BTC gestapt', `uitstapmelding: ${staat.meldingen[1]?.titel}`);
    controle(lees(SLEUTELS.copyHerkomst)[0].uitstapGemeld === true, 'uitstap onthouden');
    const uitDoel = (staat.meldingen[1]?.data as any)?.doel;
    controle(uitDoel?.soort === 'trade' && uitDoel?.verkoop === true && uitDoel?.etoroPositionID === 777 && uitDoel?.omgeving === 'demo',
      `uitstapmelding opent de verkoopsheet voor precies die positie: ${JSON.stringify(uitDoel)}`);
    track = lees(SLEUTELS.traderTrackrecord);
    controle(track[0].uitstap === 63000 && typeof track[0].gesloten === 'number', 'trackrecord: uitstap met de koers van nu');
    feed = lees(SLEUTELS.traderFeed);
    controle(feed.find((i: any) => i.positionId === 3)?.gesloten === true, 'feedregel staat op gesloten');

    // Ronde 5: piet onbereikbaar, jan opent twee trades tegelijk: één gebundelde melding.
    delete (staat.scenario as any).piet;
    staat.scenario.jan.positions.push(
      { positionId: 8, instrumentId: 100000, openRate: 62000, isBuy: true, openTimestamp: nu },
      { positionId: 9, instrumentId: 100043, openRate: 20, isBuy: true, openTimestamp: nu },
    );
    u = await checkFavorieteTraders();
    controle(staat.meldingen.length === 3 && staat.meldingen[2].titel === 'jan opende 2 trades', `bundel: ${staat.meldingen[2]?.titel}`);
    controle(lees(SLEUTELS.traderPosities).piet !== undefined, 'onbereikbare piet behoudt zijn bekende posities');

    // Ronde 6: stille uren aan en het is nacht? Alleen te testen als het nu nacht is; anders staat.meldingen uit.
    zet(SLEUTELS.copyInstellingen, { bedragUsd: 50, meldingen: false, stilleUren: false, ingesteld: true });
    staat.scenario.jan.positions.push({ positionId: 10, instrumentId: 100000, openRate: 62000, isBuy: true, openTimestamp: nu });
    u = await checkFavorieteTraders();
    controle(u.nieuw === 1 && staat.meldingen.length === 3, 'staat.meldingen uit: wel in de feed, geen melding');

    // Ronde 7: je kopieert positie 10 terwijl de check nog bezig is met ophalen. De markering moet
    // blijven staan, anders komt de Kopieer-knop terug.
    staat.tijdensOphalen = () => {
      const f = lees(SLEUTELS.traderFeed);
      zet(SLEUTELS.traderFeed, f.map((i: any) => (i.sleutel === 'jan:10' ? { ...i, gekopieerd: true } : i)));
    };
    await checkFavorieteTraders();
    feed = lees(SLEUTELS.traderFeed);
    controle(feed.find((i: any) => i.sleutel === 'jan:10')?.gekopieerd === true, 'kopie tijdens de check blijft gemarkeerd');

    // Ronde 8: jan is geen favoriet meer, opent intussen drie trades, en wordt weer favoriet.
    // Dat telt als een eerste kennismaking: geen melding voor wat hij tussendoor deed.
    zet(SLEUTELS.copyInstellingen, { bedragUsd: 50, meldingen: true, stilleUren: false, ingesteld: true });
    zet(SLEUTELS.favorieteTraders, [{ username: 'piet', cid: 2 }]);
    await checkFavorieteTraders();
    controle(lees(SLEUTELS.traderPosities).jan === undefined, 'oud-favoriet jan is vergeten');
    staat.scenario.jan.positions.push(
      { positionId: 11, instrumentId: 100000, openRate: 62000, isBuy: true, openTimestamp: oud },
      { positionId: 12, instrumentId: 100001, openRate: 3100, isBuy: true, openTimestamp: oud },
      { positionId: 13, instrumentId: 100000, openRate: 62500, isBuy: true, openTimestamp: oud },
    );
    zet(SLEUTELS.favorieteTraders, [{ username: 'jan', cid: 1 }]);
    const voor = staat.meldingen.length;
    u = await checkFavorieteTraders();
    controle(u.nieuw === 0 && staat.meldingen.length === voor, `terug als favoriet: geen stortvloed (nieuw ${u.nieuw})`);

    // Ronde 9: de bel voor jan staat uit. Nieuwe trade: wel in de feed, geen melding.
    zet(SLEUTELS.favorieteTraders, [{ username: 'jan', cid: 1, meldingen: false }]);
    staat.scenario.jan.positions.push({ positionId: 14, instrumentId: 100000, openRate: 63000, isBuy: true, openTimestamp: nu });
    const voorStil = staat.meldingen.length;
    u = await checkFavorieteTraders();
    controle(u.nieuw === 1 && staat.meldingen.length === voorStil, 'bel uit: wel in de feed, geen melding');

    // Ronde 10: jij kopieerde positie 14 (jouw 888). De Feed is die regel al kwijt. Dan geeft eToro
    // een lege portfolio terug: de eerste keer kan dat een hapering zijn, dus nog niets sluiten.
    zet(SLEUTELS.copyHerkomst, [{ verzoekId: 'v2', username: 'jan', bronPositieId: 14, symbool: 'BTC', omgeving: 'demo', tijd: Date.now(), etoroPositionID: 888 }]);
    zet(SLEUTELS.portfolio, [{ id: 't2', symbool: 'BTC', status: 'open', etoroPositionID: 888, etoroOmgeving: 'demo', entryPrijs: 63000 }]);
    zet(SLEUTELS.traderFeed, lees(SLEUTELS.traderFeed).filter((i: any) => i.sleutel !== 'jan:14'));
    const bekendVoor = (lees(SLEUTELS.traderPosities).jan ?? []).length;
    staat.scenario.jan.positions = [];
    const voorLeeg = staat.meldingen.length;
    u = await checkFavorieteTraders();
    controle(u.gesloten === 0 && staat.meldingen.length === voorLeeg, 'eerste lege portfolio: nog niets gesloten, geen melding');
    controle(bekendVoor > 0 && (lees(SLEUTELS.traderPosities).jan ?? []).length === bekendVoor, 'bekende posities blijven staan');
    // Een paar minuten later nog steeds leeg: nu telt het, ook zonder Feed-regel.
    const leeg = lees(SLEUTELS.traderLeegGezien);
    zet(SLEUTELS.traderLeegGezien, { jan: leeg.jan - 4 * 60 * 1000 });
    u = await checkFavorieteTraders();
    controle(staat.meldingen.length === voorLeeg + 1 && staat.meldingen[voorLeeg].titel === 'jan is uit BTC gestapt',
      `tweede lege ronde: uitstap gemeld zonder Feed-regel (${staat.meldingen[voorLeeg]?.titel})`);
    controle((lees(SLEUTELS.traderPosities).jan ?? []).length === 0, 'daarna zijn de posities weg');
  });
});
