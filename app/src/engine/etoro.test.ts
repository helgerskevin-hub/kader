import { describe, it } from 'vitest';
import { assert } from '../testHulp';
import { naarEtoroSymbool, koersFactor } from './etoroSymbolen';
import { EtoroPositie, EtoroWachtendeOrder, demoPad, EtoroFout, duidOrderStatus, magHandelenVolgensScopes, bepaalSaldoStand, berekenHandelskapitaal, leesWachtendeOrders, duidFout, ZoekTreffer, kiesInstrumentTreffer, zoekInstrumentId, afgerond, bouwKooporderBody, leesSluitOrderId, bouwNiveauBody, ORDER_BESTAAT_NIET_MEER, annuleerOrder, isDefinitieveStatus, statusInGewoneTaal, naarPortfolioTrade, naarGeslotenTrade } from './etoro';

// Omgezet uit het self-check-blok dat onderaan etoro.ts stond (draaide alleen met `npx tsx`, brak nergens op af).
describe('etoro', () => {
  it('zelfcontrole', () => {
    // console.assert gooit niet in Node en zet de exitcode niet, dus zonder deze wrapper zou dit
    // bestand "geslaagd" printen terwijl bijvoorbeeld demoPad stuk is. De poort uit het plan moet
    // echt een poort zijn.
    let missers = 0;
    const origineleAssert = console.assert.bind(console);
    console.assert = ((voorwaarde?: boolean, ...rest: unknown[]) => {
      if (!voorwaarde) missers++;
      origineleAssert(voorwaarde, ...rest);
    }) as typeof console.assert;

    const mock: EtoroPositie = {
      positionID: 123, instrumentID: 1, isBuy: true, amount: 500, units: 0.01,
      openRate: 50000, openDateTime: '2026-01-15T10:00:00Z', stopLossRate: 45000, takeProfitRate: 65000,
    };
    const trade = naarPortfolioTrade(mock, 'BTC');
    assert(trade.symbool === 'BTC', 'symbool moet BTC zijn');
    assert(trade.entryPrijs === 50000, 'entry moet 50000 zijn');
    assert(trade.stopLoss === 45000 && trade.takeProfit === 65000, 'SL/TP moeten overgenomen worden');
    assert(trade.rr === 3, `RR moet 3 zijn ((65000-50000)/(50000-45000)), was ${trade.rr}`);
    assert(trade.etoroPositionID === 123, 'positionID moet bewaard blijven');
    assert(trade.bron === 'etoro', 'bron moet etoro zijn');

    const geenSlTp = naarPortfolioTrade({ ...mock, stopLossRate: undefined, takeProfitRate: undefined }, 'BTC');
    assert(geenSlTp.stopLoss === 0 && geenSlTp.takeProfit === 0, 'ontbrekende SL/TP moet 0 worden');
    assert(geenSlTp.rr === 0, 'RR zonder SL/TP moet 0 zijn');

    // eToro voert SHIB per miljoen munten: een positie met instrumentID 100080 (SHIBxM), openRate 5.6
    // en stopLossRate 5.0 moet terugkomen als Kaders eigen koers per coin.
    const shibPositie: EtoroPositie = {
      positionID: 999, instrumentID: 100080, isBuy: true, amount: 56, units: 10,
      openRate: 5.6, openDateTime: '2026-01-15T10:00:00Z', stopLossRate: 5.0,
    };
    const shibTrade = naarPortfolioTrade(shibPositie, 'SHIB');
    assert(Math.abs(shibTrade.entryPrijs - 0.0000056) < 1e-12, `SHIB-entry moet ~0,0000056 zijn, was ${shibTrade.entryPrijs}`);
    assert(shibTrade.aantalCoins === 10_000_000, `SHIB-aantal moet 10 miljoen zijn, was ${shibTrade.aantalCoins}`);
    assert(Math.abs(shibTrade.stopLoss - 0.000005) < 1e-12, `SHIB-stop moet ~0,000005 zijn, was ${shibTrade.stopLoss}`);
    assert(shibTrade.bedragUsd === 56, 'bedragUsd blijft in dollars, geen omrekening');

    // Historie: gesloten trade uit een ruwe historie-regel.
    const ruw = {
      positionId: 123, instrumentId: 1, isBuy: true, openRate: 50000, closeRate: 65000,
      openTimestamp: '2026-01-15T10:00:00Z', closeTimestamp: '2026-02-01T12:00:00Z',
      netProfit: 150, units: 0.01, investment: 500, stopLossRate: 45000, takeProfitRate: 65000,
    };
    const gesloten = naarGeslotenTrade(ruw, 'BTC');
    assert(gesloten?.etoroPositionID === 123, 'positionId (kleine d) moet gelezen worden');
    assert(gesloten?.entryPrijs === 50000 && gesloten?.exitPrijs === 65000, 'openRate/closeRate moeten entry/exit worden');
    assert(gesloten?.slotTijd === Date.parse('2026-02-01T12:00:00Z'), 'closeTimestamp moet epoch ms worden');
    assert(gesloten?.status === 'gewonnen', 'positieve netProfit is gewonnen');
    assert(gesloten?.rr === 3, `RR moet 3 zijn, was ${gesloten?.rr}`);
    assert(gesloten?.aantalCoins === 0.01 && gesloten?.bedragUsd === 500, 'units/investment moeten overgenomen worden');
    assert(gesloten?.bron === 'etoro', 'bron moet etoro zijn');
    assert(gesloten?.resultaatUsd === 150, `netProfit moet als resultaatUsd bewaard blijven, was ${gesloten?.resultaatUsd}`);

    // Dezelfde omrekening in de historie: een gesloten SHIB-trade (SHIBxM) moet ook terugkomen in
    // Kaders eigen koers per coin.
    const shibRuw = {
      positionId: 111, instrumentId: 100080, isBuy: true, openRate: 5.6, closeRate: 6.72,
      openTimestamp: '2026-01-15T10:00:00Z', closeTimestamp: '2026-02-01T12:00:00Z',
      netProfit: 11.2, units: 10, investment: 56, stopLossRate: 5.0, takeProfitRate: 8.4,
    };
    const shibGesloten = naarGeslotenTrade(shibRuw, 'SHIB');
    assert(Math.abs((shibGesloten?.entryPrijs ?? 0) - 0.0000056) < 1e-12, `SHIB-historie-entry moet ~0,0000056 zijn, was ${shibGesloten?.entryPrijs}`);
    assert(Math.abs((shibGesloten?.exitPrijs ?? 0) - 0.00000672) < 1e-12, `SHIB-historie-exit moet ~0,00000672 zijn, was ${shibGesloten?.exitPrijs}`);
    assert(shibGesloten?.aantalCoins === 10_000_000, `SHIB-historie-aantal moet 10 miljoen zijn, was ${shibGesloten?.aantalCoins}`);
    assert(shibGesloten?.resultaatUsd === 11.2, 'resultaatUsd blijft in dollars, geen omrekening');

    // netProfit wint van de prijsvergelijking: exit boven entry, maar door kosten toch verlies.
    const kostenVerlies = naarGeslotenTrade({ ...ruw, netProfit: -2 }, 'BTC');
    assert(kostenVerlies?.status === 'verloren', 'negatieve netProfit is verloren, ook als closeRate > openRate');
    assert(kostenVerlies?.resultaatUsd === -2, 'het netto verlies moet bewaard blijven, niet alleen het teken');

    // Ontbrekende netProfit blijft undefined, wordt geen nul: anders telt een onbekend resultaat
    // als "precies break-even" mee in het totaal.
    const zonderNetProfit = naarGeslotenTrade({ ...ruw, netProfit: undefined }, 'BTC');
    assert(zonderNetProfit?.resultaatUsd === undefined, 'ontbrekende netProfit mag geen 0 worden');

    // Oude casing (positionID/instrumentID) moet ook werken.
    const oudeCasing = naarGeslotenTrade(
      { positionID: 9, instrumentID: 1, openRate: 100, closeRate: 90, closeTimestamp: '2026-02-01T12:00:00Z', netProfit: -5 },
      'ETH',
    );
    assert(oudeCasing?.etoroPositionID === 9, 'positionID (hoofdletter D) moet ook gelezen worden');
    assert(oudeCasing?.status === 'verloren', 'negatieve netProfit is verloren');
    assert(oudeCasing?.rr === 0, 'RR zonder SL/TP moet 0 zijn');
    assert(oudeCasing?.datum === oudeCasing?.slotDatum, 'zonder openTimestamp valt datum terug op de slotdatum');

    assert(naarGeslotenTrade({ ...ruw, positionId: undefined }, 'BTC') === null, 'regel zonder positionId is onbruikbaar');
    assert(naarGeslotenTrade({ ...ruw, closeRate: undefined }, 'BTC') === null, 'regel zonder closeRate is onbruikbaar');
    assert(naarGeslotenTrade({ ...ruw, openRate: undefined }, 'BTC') === null, 'regel zonder openRate is onbruikbaar');
    assert(naarGeslotenTrade({ ...ruw, closeTimestamp: 'onzin' }, 'BTC') === null, 'onparseerbare closeTimestamp is onbruikbaar');

    // ---------- Demo-paden ----------
    // Het gevaar is niet dat een demo-pad ontbreekt, maar dat een onbekend pad stilzwijgend naar het
    // echte account gaat. Dus: elk bekend pad mapt, en al het andere gooit.
    assert(demoPad('/trading/execution/orders') === '/trading/execution/demo/orders', 'orders moet het demo-segment krijgen');
    assert(demoPad('/trading/info/portfolio') === '/trading/info/demo/portfolio', 'portfolio moet het demo-segment krijgen');
    assert(demoPad('/trading/info/trade/history?minDate=2026-01-01&page=1') === '/trading/info/trade/demo/history?minDate=2026-01-01&page=1',
      'de querystring moet intact achter het demo-pad blijven staan, en /demo/ zit hier tussen trade en history');
    assert(demoPad('/trading/info/eligibility') === '/trading/info/demo/eligibility', 'eligibility heeft een eigen demo-pad');
    assert(demoPad('/trading/execution/market-close-orders/positions/123') === '/trading/execution/demo/market-close-orders/positions/123',
      'het positionID moet achter het demo-segment blijven staan');
    assert(demoPad('/market-data/instruments?instrumentIds=1,2') === '/market-data/instruments?instrumentIds=1,2', 'market-data is niet accountgebonden');
    assert(demoPad('/me') === '/me', '/me werkt in beide omgevingen');

    assert(demoPad('/trading/positions/3576802030') === '/trading/demo/positions/3576802030',
      'het demo-segment van een positie-wijziging zit achter trading, niet achter positions');

    const gooit = (pad: string) => { try { demoPad(pad); return false; } catch { return true; } };
    assert(gooit('/trading/execution/close-orders/1'), 'een onbekend schrijfpad moet gooien, niet naar het echte account gaan');
    assert(gooit('/verzonnen/pad'), 'een onbekend pad moet gooien');
    assert(gooit('/messages'), 'een pad dat toevallig met /me begint mag niet op de /me-regel vallen');
    assert(gooit('/trading/info/portfolio-extra'), 'een treffer moet op een padgrens eindigen');
    assert(demoPad('/me?veld=1') === '/me?veld=1', 'een querystring direct achter een exacte treffer blijft goed');

    // ---------- Statusduiding ----------
    assert(duidOrderStatus(200) === 'ok' && duidOrderStatus(201) === 'ok' && duidOrderStatus(202) === 'ok', '2xx is uitgevoerd');
    assert(duidOrderStatus(400) === 'fout', '400 is afgewezen door eToro, dus zeker niet uitgevoerd');
    assert(duidOrderStatus(422) === 'fout', '422 is afgewezen');
    assert(duidOrderStatus(429) === 'fout', '429 is afgewezen, niet onbekend: eToro heeft de order niet aangenomen');
    assert(duidOrderStatus(500) === 'onbekend', '500 kan uitgevoerd zijn');
    assert(duidOrderStatus(502) === 'onbekend', '502 kan uitgevoerd zijn');

    // ---------- Scopes ----------
    // Letterlijk de scopes uit een echte /api/v1/me-respons, ingekort tot wat hier telt.
    const echteScopes = [
      'etoro-public:agent-portfolio:write', 'etoro-public:crypto:write', 'etoro-public:market-data:read',
      'etoro-public:trade.demo:read', 'etoro-public:trade.demo:write',
      'etoro-public:trade.real:read', 'etoro-public:trade.real:write',
    ];
    assert(magHandelenVolgensScopes(echteScopes, 'demo') === true, 'trade.demo:write ontgrendelt handelen in demo');
    assert(magHandelenVolgensScopes(echteScopes, 'real') === true, 'trade.real:write ontgrendelt handelen in echt');

    // De omgevingen staan los van elkaar: alleen demo mogen handelen betekent niet echt mogen handelen.
    const alleenDemo = ['etoro-public:trade.demo:write', 'etoro-public:trade.real:read'];
    assert(magHandelenVolgensScopes(alleenDemo, 'demo') === true, 'demo mag handelen');
    assert(magHandelenVolgensScopes(alleenDemo, 'real') === false, 'een leesscope op echt ontgrendelt daar niets');

    // Het geval waar de oude woordherkenning op stukging: schrijfrecht dat niets met handelen te maken heeft.
    assert(magHandelenVolgensScopes(['etoro-public:agent-portfolio:write'], 'demo') === false,
      'een schrijfscope buiten handelen mag de koopknop niet ontgrendelen');
    assert(magHandelenVolgensScopes(['etoro-public:trade.demo:read'], 'demo') === false, 'alleen lezen is niet handelen');
    assert(magHandelenVolgensScopes([], 'demo') === false, 'geen scopes is niet handelen');
    assert(magHandelenVolgensScopes(undefined, 'demo') === false, 'een ontbrekend scopes-veld is niet handelen');

    // ---------- Orderbody ----------
    // Deze body is letterlijk de body die eToro op 2026-08-06 met een 200 accepteerde.
    const koopBody = bouwKooporderBody({ instrumentId: 100000, bedragUsd: 10, stopLossRate: 51592.8, takeProfitRate: 83838.3 });
    assert(koopBody.action === 'open' && koopBody.transaction === 'buy', 'een koop is action open, transaction buy');
    assert(koopBody.orderType === 'mkt' && koopBody.leverage === 1, 'marktorder zonder hefboom');
    assert(koopBody.amount === 10 && koopBody.orderCurrency === 'usd', 'bedrag in dollars');
    assert(koopBody.stopLossRate === 51592.8 && koopBody.stopLossType === 'fixed', 'de stop gaat als absolute koers mee');
    assert(koopBody.takeProfitRate === 83838.3, 'het doel gaat als absolute koers mee');
    assert(!('settlementType' in koopBody), 'settlementType wordt bewust weggelaten, eToro kiest zelf');

    // Zonder stop mag het veld er niet als 0 of null in staan: dat zou eToro als een echte stop op
    // nul lezen. Weglaten betekent "geen stop meesturen".
    const zonderStop = bouwKooporderBody({ instrumentId: 100000, bedragUsd: 10 });
    assert(!('stopLossRate' in zonderStop), 'een lege stop wordt weggelaten, niet als 0 verstuurd');
    assert(!('stopLossType' in zonderStop), 'zonder stop ook geen stopLossType');
    assert(!('takeProfitRate' in zonderStop), 'een leeg doel wordt weggelaten');
    const nulStop = bouwKooporderBody({ instrumentId: 100000, bedragUsd: 10, stopLossRate: 0, takeProfitRate: NaN });
    assert(!('stopLossRate' in nulStop) && !('takeProfitRate' in nulStop), 'een stop van 0 of NaN telt als geen niveau');

    // Drijvendekommaruis mag niet meegestuurd worden.
    const ruis = bouwKooporderBody({ instrumentId: 1, bedragUsd: 0.1 + 0.2, stopLossRate: 51592.800000000003 });
    assert(ruis.amount === 0.3, `bedrag moet afgerond worden, was ${ruis.amount}`);
    assert(ruis.stopLossRate === 51592.8, `stop moet afgerond worden, was ${ruis.stopLossRate}`);

    // eToro voert SHIB per miljoen munten (SHIBxM): Kaders koers van 0,0000054 moet als 5.4 de deur
    // uitgaan, niet als 0,0000054.
    const shibBody = bouwKooporderBody({
      instrumentId: 100080, bedragUsd: 10, stopLossRate: 0.0000054, takeProfitRate: 0.0000081, koersFactor: 1_000_000,
    });
    assert(Math.abs((shibBody.stopLossRate as number) - 5.4) < 1e-9, `SHIB-stop moet 5.4 zijn, was ${shibBody.stopLossRate}`);
    assert(Math.abs((shibBody.takeProfitRate as number) - 8.1) < 1e-9, `SHIB-doel moet 8.1 zijn, was ${shibBody.takeProfitRate}`);

    // Zonder koersFactor, en met koersFactor 1, blijft de body exact zoals voorheen: bestaande
    // aanroepen mogen niet veranderen door dit nieuwe, optionele veld.
    assert(
      JSON.stringify(bouwKooporderBody({ instrumentId: 100000, bedragUsd: 10, stopLossRate: 51592.8, takeProfitRate: 83838.3, koersFactor: 1 }))
        === JSON.stringify(koopBody),
      'koersFactor 1 mag de body niet veranderen, dat is per definitie geen omrekening');

    // ---------- Niveaubody ----------
    const alleenStop = bouwNiveauBody({ stopLossRate: 54000 });
    assert(alleenStop.stopLossRate === 54000 && !('takeProfitRate' in alleenStop),
      'een veld dat je niet wijzigt blijft weg, zodat eToro het ongemoeid laat');
    const wissen = bouwNiveauBody({ clearStopLoss: true, stopLossRate: 54000 });
    assert(wissen.clearStopLoss === true && !('stopLossRate' in wissen), 'wissen wint van een meegegeven niveau');

    // Zelfde omrekening bij het wijzigen van niveaus.
    const shibNiveau = bouwNiveauBody({ stopLossRate: 0.0000054, takeProfitRate: 0.0000081, koersFactor: 1_000_000 });
    assert(Math.abs((shibNiveau.stopLossRate as number) - 5.4) < 1e-9, `SHIB-niveauwijziging stop moet 5.4 zijn, was ${shibNiveau.stopLossRate}`);
    assert(Math.abs((shibNiveau.takeProfitRate as number) - 8.1) < 1e-9, `SHIB-niveauwijziging doel moet 8.1 zijn, was ${shibNiveau.takeProfitRate}`);
    assert(Object.keys(bouwNiveauBody({})).length === 0, 'een lege wijziging levert een lege body');

    // ---------- Foutduiding ----------
    const vid = 'verzoek-1';
    assert(duidFout(new EtoroFout('weg', null, true), vid).soort === 'onbekend', 'een afgebroken verzoek is onbekend, niet mislukt');
    assert(duidFout(new EtoroFout('netwerk', null), vid).soort === 'onbekend', 'zonder antwoord weten we het niet');
    assert(duidFout(new EtoroFout('afgewezen', 400), vid).soort === 'fout', 'een 400 is afgewezen');
    assert(duidFout(new EtoroFout('quotum', 429), vid).soort === 'fout', 'een 429 is afgewezen, dus zeker niet uitgevoerd');
    assert(duidFout(new EtoroFout('stuk', 503), vid).soort === 'onbekend', 'een 5xx kan alsnog uitgevoerd zijn');
    const onbekend = duidFout(new EtoroFout('x', null), vid);
    assert(onbekend.soort === 'onbekend' && onbekend.verzoekId === vid, 'de verzoek-id moet mee, anders kun je niet verzoenen');

    // Een fout uit onze eigen code (demoPad die gooit) betekent dat er niets verstuurd is. Dat is
    // 'fout', niet 'onbekend': anders gaat de app verzoenen voor een order die nooit bestond.
    assert(duidFout(new Error('Geen demo-pad bekend voor /iets'), vid).soort === 'fout',
      'een gewone Error komt uit onze eigen code en betekent dat er niets verstuurd is');

    // ---------- Saldo met wachtende orders ----------
    // De aanleiding: een wachtende kooporder op een aandeel (beurs dicht) hield $400 vast, maar
    // eToro's `credit` telde dat gewoon mee. Kader toonde dus $1000 te besteden terwijl er $600 was,
    // en de order die je daarop baseerde werd geweigerd.
    const metOrder = bepaalSaldoStand({ clientPortfolio: { credit: 1000, orders: [{ amount: 400 }] } });
    assert(metOrder.besteedbaarUsd === 600, `1000 min 400 gereserveerd is 600, was ${metOrder.besteedbaarUsd}`);
    assert(metOrder.creditUsd === 1000, 'het kale saldo blijft leesbaar voor de uitleg');
    assert(metOrder.gereserveerdUsd === 400 && metOrder.wachtendeOrders === 1, 'gereserveerd bedrag en aantal moeten kloppen');

    // Zonder orderlijst verandert er niets aan het gedrag van voor deze versie.
    const zonderLijst = bepaalSaldoStand({ clientPortfolio: { credit: 1000 } });
    assert(zonderLijst.besteedbaarUsd === 1000, 'zonder orderlijst blijft het kale saldo staan');
    assert(zonderLijst.gereserveerdUsd === 0 && zonderLijst.wachtendeOrders === 0, 'zonder orderlijst is er niets gereserveerd');

    // Een lege orderlijst is iets anders dan geen lijst, maar het antwoord is hetzelfde.
    assert(bepaalSaldoStand({ clientPortfolio: { credit: 50, orders: [] } }).besteedbaarUsd === 50,
      'een lege orderlijst reserveert niets');

    // De drie mogelijke veldnamen voor hetzelfde bedrag, en de eerste die een getal is wint.
    const anderVeld = bepaalSaldoStand({ clientPortfolio: { credit: 100, entryOrders: [{ investmentAmount: 25 }] } });
    assert(anderVeld.besteedbaarUsd === 75, `entryOrders telt ook mee, was ${anderVeld.besteedbaarUsd}`);

    // Eén order zonder leesbaar bedrag maakt de optelling onbetrouwbaar: dan niets aftrekken en het
    // gereserveerde bedrag als onbekend melden, in plaats van er stilzwijgend nul van te maken.
    const onleesbaar = bepaalSaldoStand({ clientPortfolio: { credit: 100, orders: [{ amount: 20 }, {}] } });
    assert(onleesbaar.besteedbaarUsd === 100, 'bij een onleesbare order wordt er niets afgetrokken');
    assert(onleesbaar.gereserveerdUsd === null, 'een onleesbaar bedrag is null, geen 0');
    assert(onleesbaar.wachtendeOrders === 2, 'het aantal wachtende orders is wel bekend');

    // Meer gereserveerd dan er staat mag geen negatief bedrag opleveren.
    assert(bepaalSaldoStand({ clientPortfolio: { credit: 10, orders: [{ amount: 50 }] } }).besteedbaarUsd === 0,
      'meer gereserveerd dan saldo geeft 0, geen negatief bedrag');

    // Geen credit betekent geen betaalbaarheidscontrole, ook niet met orders erbij.
    const geenCredit = bepaalSaldoStand({ clientPortfolio: { orders: [{ amount: 50 }] } });
    assert(geenCredit.besteedbaarUsd === null && geenCredit.creditUsd === null,
      'zonder credit blijft het saldo onbekend');
    assert(bepaalSaldoStand({}).besteedbaarUsd === null, 'een lege respons geeft geen saldo');

    // ---------- Symbool naar instrument ----------
    // De aanleiding: PEPE stond met een eToro-merkje op de kaart, maar de koopsheet meldde dat Kader
    // de coin niet aan een instrument kon koppelen.
    const pepe: ZoekTreffer = { internalSymbolFull: 'PEPE', instrumentId: 123, internalAssetClassName: 'crypto' };
    assert(kiesInstrumentTreffer([pepe], 'PEPE') === 123, 'een enkele bruikbare treffer is het antwoord');
    assert(kiesInstrumentTreffer([pepe], 'pepe') === 123, 'kleine letters horen ook te werken');

    // Crosses en futures dragen een ander internalSymbolFull en tellen dus niet mee.
    const crosses: ZoekTreffer[] = [
      { internalSymbolFull: 'PEPEEUR', instrumentId: 900, isBuyEnabled: false },
      { internalSymbolFull: 'PEPE.DEC29', instrumentId: 901 },
      pepe,
    ];
    assert(kiesInstrumentTreffer(crosses, 'PEPE') === 123, 'alleen de exacte match telt');

    // Dit is de regel die eerder omgekeerd stond: een tweede regel met hetzelfde symbool die
    // delisted, niet koopbaar of geen crypto is, mag de echte niet meeslepen.
    assert(
      kiesInstrumentTreffer([{ internalSymbolFull: 'PEPE', instrumentId: 5, isDelisted: true }, pepe], 'PEPE') === 123,
      'een delisted dubbele regel mag de levende niet blokkeren');
    assert(
      kiesInstrumentTreffer([{ internalSymbolFull: 'PEPE', instrumentId: 5, isBuyEnabled: false }, pepe], 'PEPE') === 123,
      'een niet-koopbare dubbele regel mag de koopbare niet blokkeren');
    assert(
      kiesInstrumentTreffer([{ internalSymbolFull: 'FLOW', instrumentId: 100500, isBuyEnabled: true, isInternalInstrument: true }], 'FLOW') === null,
      'een alleen-bekijken coin (isInternalInstrument) krijgt geen instrumentId, ook met isBuyEnabled true');
    assert(
      kiesInstrumentTreffer([{ internalSymbolFull: 'PEPE', instrumentId: 5, internalAssetClassName: 'stocks' }, pepe], 'PEPE') === 123,
      'een aandeel met hetzelfde symbool mag de crypto niet blokkeren');

    // En de kant waar het fail-closed moet blijven: twee bruikbare kandidaten is twijfel.
    assert(
      kiesInstrumentTreffer([pepe, { internalSymbolFull: 'PEPE', instrumentId: 456, internalAssetClassName: 'crypto' }], 'PEPE') === null,
      'twee bruikbare kandidaten geeft null, want dan weten we het niet');
    assert(kiesInstrumentTreffer([], 'PEPE') === null, 'geen treffers geeft null');
    assert(kiesInstrumentTreffer([{ internalSymbolFull: 'PEPE' }], 'PEPE') === null, 'een treffer zonder id is onbruikbaar');
    assert(kiesInstrumentTreffer([{ internalSymbolFull: 'PEPE', instrumentId: 0 }], 'PEPE') === null, 'id 0 is geen id');
    // Zonder assetclass niet afkeuren: eToro stuurt dat veld niet altijd mee.
    assert(kiesInstrumentTreffer([{ internalSymbolFull: 'PEPE', instrumentId: 7 }], 'PEPE') === 7,
      'een ontbrekende assetclass is geen bewijs dat het geen crypto is');
    // internalInstrumentId is de tweede naam voor hetzelfde veld.
    assert(kiesInstrumentTreffer([{ internalSymbolFull: 'PEPE', internalInstrumentId: 42 }], 'PEPE') === 42,
      'internalInstrumentId telt ook als id');

    // eToro voert SHIB onder een ander symbool (SHIBxM, per miljoen munten). zoekInstrumentId zoekt
    // dus op naarEtoroSymbool('SHIB') in plaats van op 'SHIB' zelf, en die treffer moet gekozen worden.
    const shibxm: ZoekTreffer = { internalSymbolFull: 'SHIBxM', instrumentId: 100080, internalAssetClassName: 'Crypto' };
    assert(kiesInstrumentTreffer([shibxm], naarEtoroSymbool('SHIB')) === 100080,
      'de SHIBxM-treffer moet gekozen worden als er op het eToro-symbool gezocht wordt');

    // ---------- Omgeving op geimporteerde trades ----------
    const demoTrade = naarPortfolioTrade(mock, 'BTC', 'demo');
    assert(demoTrade.etoroOmgeving === 'demo', 'een demo-positie moet als demo gemerkt worden');
    assert(demoTrade.etoroInstrumentID === 1, 'het instrumentID moet mee, anders kun je niet sluiten');
    assert(naarPortfolioTrade(mock, 'BTC').etoroOmgeving === 'real', 'zonder opgave is het een echte positie');

    // ---------- Wachtende orders: saldo ----------
    // De bug: `orders: []` (geen limietorders) is ook een array, dus de oude find() stopte daar en
    // de marktorder in ordersForOpen, precies het geld dat vastzat, telde niet mee.
    {
      const leegPlusMarkt = bepaalSaldoStand({ clientPortfolio: { credit: 100, orders: [], ordersForOpen: [{ amount: 40 }] } });
      assert(leegPlusMarkt.besteedbaarUsd === 60, `een lege orders mag ordersForOpen niet verbergen, was ${leegPlusMarkt.besteedbaarUsd}`);
      assert(leegPlusMarkt.wachtendeOrders === 1, 'de marktorder telt als wachtende order');

      const beide = bepaalSaldoStand({ clientPortfolio: { credit: 100, orders: [{ amount: 10 }], ordersForOpen: [{ amount: 40 }] } });
      assert(beide.gereserveerdUsd === 50 && beide.besteedbaarUsd === 50, `beide lijsten tellen op, was ${beide.gereserveerdUsd}`);
      assert(beide.wachtendeOrders === 2, 'twee lijsten met elk een order zijn twee orders');

      // frozenAmount is de naam die de derde partij voor het vastgezette bedrag van een marktorder geeft.
      assert(bepaalSaldoStand({ clientPortfolio: { credit: 100, ordersForOpen: [{ frozenAmount: 30 }] } }).besteedbaarUsd === 70,
        'frozenAmount telt als bedrag');

      // Sluitorders reserveren geen geld.
      assert(bepaalSaldoStand({ clientPortfolio: { credit: 100, ordersForClose: [{ amount: 40 }] } }).besteedbaarUsd === 100,
        'ordersForClose mag niets van het saldo afhalen');

      // Gemeten: eToro stuurt entryOrders en stockOrders altijd mee. Die tellen dus ook, maar dezelfde
      // order onder twee namen maar één keer.
      assert(bepaalSaldoStand({ clientPortfolio: { credit: 100, ordersForOpen: [], entryOrders: [{ amount: 40 }] } }).besteedbaarUsd === 60,
        'entryOrders telt mee naast een lege ordersForOpen');
      assert(bepaalSaldoStand({ clientPortfolio: { credit: 100, stockOrders: [{ orderId: 5, amount: 40 }] } }).besteedbaarUsd === 60,
        'stockOrders telt mee');
      const dubbel = bepaalSaldoStand({ clientPortfolio: { credit: 100, ordersForOpen: [{ orderId: 5, amount: 40 }], stockOrders: [{ orderID: 5, amount: 40 }] } });
      assert(dubbel.besteedbaarUsd === 60 && dubbel.wachtendeOrders === 1, `dezelfde order in twee lijsten telt één keer, was ${dubbel.besteedbaarUsd}`);
      // pendingOrders is een gok van vóór de meting en telt alleen als er geen echte lijst is.
      assert(bepaalSaldoStand({ clientPortfolio: { credit: 100, orders: [], pendingOrders: [{ amount: 40 }] } }).besteedbaarUsd === 100,
        'pendingOrders telt niet naast een echte lijst');
      // De vorm zoals eToro hem op 28 sep 2026 stuurde: alle lijsten leeg.
      const gemeten = bepaalSaldoStand({ clientPortfolio: { credit: 105998.02, orders: [], stockOrders: [], entryOrders: [], ordersForOpen: [], ordersForClose: [] } });
      assert(gemeten.besteedbaarUsd === 105998.02 && gemeten.wachtendeOrders === 0, 'de gemeten lege respons reserveert niets');

      // Rommel in de lijst mag de sync niet laten crashen en telt als onleesbaar.
      const rommel = bepaalSaldoStand({ clientPortfolio: { credit: 100, ordersForOpen: [null as unknown as EtoroWachtendeOrder] } });
      assert(rommel.gereserveerdUsd === null && rommel.wachtendeOrders === 1, 'een null-order is een onleesbare order');
    }

    // ---------- Wachtende orders: lijst ----------
    {
      const lijst = leesWachtendeOrders({
        clientPortfolio: {
          orders: [{
            orderID: 11, instrumentID: 1001, isBuy: true, rate: 180.5, amount: 25,
            stopLossRate: 0, takeProfitRate: 200, openDateTime: '2026-09-01T10:00:00Z',
          }],
          ordersForOpen: [{
            orderId: 22, instrumentId: 1002, frozenAmount: 40, statusId: 11,
            stopLossRate: 120, isNoTakeProfit: true, takeProfitRate: 90,
          }],
        },
      });
      const limiet = lijst.find(o => o.soort === 'limiet');
      const markt = lijst.find(o => o.soort === 'markt');
      assert(lijst.length === 2, `twee orders verwacht, waren het er ${lijst.length}`);
      assert(limiet?.orderId === 11 && limiet?.instrumentId === 1001, 'orderID en instrumentID (hoofdletters) moeten gelezen worden');
      assert(markt?.orderId === 22 && markt?.instrumentId === 1002, 'orderId en instrumentId (kleine d) moeten gelezen worden');
      assert(limiet?.limietKoers === 180.5 && markt?.limietKoers === null, 'alleen een limietorder heeft een limietkoers');
      assert(limiet?.stopLoss === null, 'een stop van 0 is geen stop en wordt null, geen 0');
      assert(limiet?.takeProfit === 200, 'een echt doel blijft staan');
      assert(markt?.takeProfit === null, 'isNoTakeProfit wint van een restwaarde');
      assert(markt?.stopLoss === 120, 'een echte stop op een marktorder blijft staan');
      assert(limiet?.bedragUsd === 25 && markt?.bedragUsd === 40, 'amount en frozenAmount zijn allebei een bedrag');
      assert(limiet?.openTijd === Date.parse('2026-09-01T10:00:00Z') && markt?.openTijd === null, 'tijd in epoch ms, of null');
      assert(markt?.statusId === 11 && limiet?.statusId === null, 'statusId alleen als eToro hem meestuurt');

      const zonderId = leesWachtendeOrders({ clientPortfolio: { ordersForOpen: [{ amount: 5 }] } });
      assert(zonderId.length === 1 && zonderId[0].orderId === null && zonderId[0].instrumentId === null,
        'een order zonder id staat wel in de lijst, maar met orderId null');
      // Een shortorder valt uit de lijst; een order zonder isBuy is een gewone koop en blijft staan.
      assert(leesWachtendeOrders({ clientPortfolio: { ordersForOpen: [{ orderId: 1, isBuy: false }, { orderId: 2 }] } })
        .map(o => o.orderId).join() === '2', 'een shortorder hoort niet in de lijst');
      assert(leesWachtendeOrders({}).length === 0, 'een lege respons geeft een lege lijst');
      assert(leesWachtendeOrders({ clientPortfolio: { pendingOrders: [{ orderId: 3 }] } })[0]?.soort === 'limiet',
        'de oude terugvallijst telt als limietorder');

      // stockOrders per order: met een leesbare koers limiet, zonder markt.
      const aandelen = leesWachtendeOrders({ clientPortfolio: { stockOrders: [{ orderId: 31, rate: 150 }, { orderId: 32 }, { orderId: 33, rate: 0 }] } });
      assert(aandelen[0]?.soort === 'limiet' && aandelen[0]?.limietKoers === 150, 'een stockOrder met koers is een limietorder');
      assert(aandelen[1]?.soort === 'markt' && aandelen[1]?.limietKoers === null, 'een stockOrder zonder koers is een marktorder');
      assert(aandelen[2]?.soort === 'markt', 'een koers van 0 is geen koers, dus marktorder');

      // Fail open: een positie met hetzelfde orderID verbergt de order niet (koppeling niet gemeten,
      // een gedeeltelijke vulling houdt nog geld vast). Lijst en saldo houden alle drie de orders.
      const positie = (over: Partial<EtoroPositie>): EtoroPositie => ({
        positionID: 1, instrumentID: 1001, isBuy: true, units: 1, openRate: 1, openDateTime: '2026-09-01T10:00:00Z', ...over,
      });
      const alGevuld = { clientPortfolio: { credit: 100, positions: [positie({ orderID: 41 }), positie({ orderId: 42 })],
        ordersForOpen: [{ orderId: 41, amount: 10 }, { orderID: 42, amount: 10 }, { orderId: 43, amount: 10 }] } };
      assert(leesWachtendeOrders(alGevuld).length === 3, 'een positie met hetzelfde orderID verbergt de order niet');
      assert(bepaalSaldoStand(alGevuld).gereserveerdUsd === 30, 'het bedrag van zo een order blijft gereserveerd');
    }

    // Het sluitantwoord zoals gemeten (28 sep 2026, demo): orderId genest onder orderForClose.orderID.
    {
      const gemeten = {
        orderForClose: { positionID: 3355213401, instrumentID: 1001, orderID: 384452601, orderType: 19, statusID: 1 },
        token: 'abc',
      } as unknown as Parameters<typeof leesSluitOrderId>[0];
      assert(leesSluitOrderId(gemeten) === 384452601, 'het gemeten sluitantwoord levert orderForClose.orderID');
      assert(leesSluitOrderId({ orderId: 7, orderForClose: { orderID: 8 } }) === 7, 'een plat orderId gaat voor');
      assert(leesSluitOrderId({ orderForClose: { orderId: 9 } }) === 9, 'ook orderForClose.orderId (kleine d) telt');
      assert(leesSluitOrderId(undefined) === null && leesSluitOrderId({ orderForClose: { orderID: 0 } }) === null,
        'geen of een onzinnig id wordt null, geen 0');
    }

    // ---------- Annuleren en status ----------
    assert(demoPad('/trading/execution/orders/123') === '/trading/execution/demo/orders/123',
      'annuleren van een order moet in demo het demo-segment krijgen');
    assert(demoPad('/trading/info/orders:lookup?orderId=5') === '/trading/info/demo/orders:lookup?orderId=5',
      'de orderstatus heeft een eigen demo-pad, en de querystring blijft erachter staan');
    assert(demoPad('/trading/info/orders:lookup?referenceId=abc') === '/trading/info/demo/orders:lookup?referenceId=abc',
      'ook opzoeken op verzoek-id gaat naar demo');
    // Copy trading: in demo komt /demo/ direct achter /trading/copy (uit de docs).
    assert(demoPad('/trading/copy') === '/trading/copy/demo', 'een copy starten gaat in demo naar /trading/copy/demo');
    assert(demoPad('/trading/copy/eligibility') === '/trading/copy/demo/eligibility', 'de copy-precheck heeft een demo-pad');
    assert(demoPad('/trading/copy/close') === '/trading/copy/demo/close', 'een copy stoppen heeft een demo-pad');
    assert(demoPad('/trading/copy/kader-abc') === '/trading/copy/demo/kader-abc', 'de uitkomst opvragen heeft een demo-pad');
    assert(demoPad('/user-info/people/jan/portfolio/live') === '/user-info/people/jan/portfolio/live',
      'andermans live portfolio is niet accountgebonden');
    assert(demoPad('/portfolios/rankings?period=OneYearAgo') === '/portfolios/rankings?period=OneYearAgo',
      'de ranglijst is niet accountgebonden');
    assert(isDefinitieveStatus(7) === true && isDefinitieveStatus(3) === true, 'geannuleerd en uitgevoerd zijn definitief');
    assert(isDefinitieveStatus(11) === false && isDefinitieveStatus(1) === false, 'wachten op de markt en ontvangen zijn niet definitief');
    assert(statusInGewoneTaal(11) === 'wacht tot de markt opent', 'status 11 in gewone taal');
    assert(statusInGewoneTaal(99) === 'status onbekend', 'een onbekend status-id wordt niet verzonnen');
    {
      // annuleerOrder gooit bij een 404 deze vertaalde fout; die moet een 'fout' blijven (er is niets
      // geannuleerd) en de eigen tekst tonen in plaats van eToro's rauwe body.
      const u = duidFout(new EtoroFout(ORDER_BESTAAT_NIET_MEER, 404), 'x');
      assert(u.soort === 'fout' && u.bericht === ORDER_BESTAAT_NIET_MEER, 'een 404 bij annuleren wordt een leesbare fout');
    }

    // De orderbody. Dit is het geldpad, dus expliciet vastleggen wat eToro krijgt.
    {
      const lang = bouwKooporderBody({ instrumentId: 100000, bedragUsd: 50 });
      assert(lang.transaction === 'buy', `long moet buy sturen, was ${lang.transaction}`);
      assert(!('settlementType' in lang), 'long laat settlementType weg, precies zoals in fase 1 gemeten');
      assert(lang.leverage === 1, 'Kader rekent nergens met hefboom');
    }

    // Handelskapitaal uit de portfolio-respons.
    {
      assert(berekenHandelskapitaal({ clientPortfolio: { positions: [] } }) === null,
        'zonder credit geen kapitaal: liever de handmatige waarde dan een te laag totaal');
      const k = berekenHandelskapitaal({ clientPortfolio: {
        credit: 1000,
        unrealizedPnL: -50,
        positions: [
          { positionID: 1, instrumentID: 100000, isBuy: true, amount: 400, units: 0.01, openRate: 40000, openDateTime: '' },
          // Zonder amount: initialAmountInDollars.
          { positionID: 2, instrumentID: 1001, isBuy: true, initialAmountInDollars: 100, units: 1, openRate: 100, openDateTime: '' },
        ],
        mirrors: [
          { availableAmount: 20, positions: [{ amount: 180 }] },
          // Zonder availableAmount: de netto inleg.
          { initialInvestment: 300, depositSummary: 50, withdrawalSummary: 100 },
        ],
      } })!;
      assert(k.vrijUsd === 1000 && k.inPositiesUsd === 500, `vrij en posities, was ${k.vrijUsd}/${k.inPositiesUsd}`);
      assert(k.inCopiesUsd === 450, `copies 200 + 250, was ${k.inCopiesUsd}`);
      assert(k.totaalUsd === 1900, `1000 + 500 + 450 - 50, was ${k.totaalUsd}`);
      const negatief = berekenHandelskapitaal({ clientPortfolio: { credit: -10 } })!;
      assert(negatief.totaalUsd === 0 && negatief.vrijUsd === 0, 'een negatief credit wordt geen negatief kapitaal');
    }

    // Helemaal onderaan: stond eerder halverwege, en de controles daarna telden dan niet mee.
    if (missers > 0) {
      console.error(`etoro.ts self-check GEFAALD: ${missers} controle(s) klopten niet`);
      throw new Error('self-check gefaald');
    }
  });
});
