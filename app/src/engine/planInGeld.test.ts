import { describe, it } from 'vitest';
import { assert } from '../testHulp';
import { bepaalStop, type StopLossLimiet } from './etoroLimieten';
import { planInGeld, Sluiting, schatSluiting, stapGrootte, opStap, alsVeldTekst, Bereik, greepBereik, maxBedrag, zonderExponent, deelVanSaldo, inlegVoorRisico } from './planInGeld';

// Omgezet uit het self-check-blok dat onderaan planInGeld.ts stond (draaide alleen met `npx tsx` en brak nergens op af).
describe('planInGeld', () => {
  // Onder Stryker (geinstrumenteerde code met dekkingsmeting) duurt deze test ruim langer dan de standaard 5 s; in een gewone run blijft die grens gelden.
  it('zelfcontrole', { timeout: process.env.STRYKER_MUTATOR_WORKER === undefined ? 5000 : 60000 }, () => {
    // $4200 kapitaal, 1% risico, stop 4% onder de entry: $42 risico / 0.04 = $1050 inleg.
    assert(inlegVoorRisico(4200, 1, 100, 96) === 1050, `inleg 1050 verwacht, was ${inlegVoorRisico(4200, 1, 100, 96)}`);
    assert(inlegVoorRisico(4200, 1, 100, 100) === null, 'stop op de entry: geen inleg');
    assert(inlegVoorRisico(0, 1, 100, 96) === null, 'zonder kapitaal: geen inleg');

    const bijna = (a: number | null | undefined, b: number, eps = 1e-6) => a !== null && a !== undefined && Math.abs(a - b) < eps;

    // Long: $250 in SOL op 148.62, stop 139.10, doel 171.30 (de cijfers uit het ontwerp).
    const sol = planInGeld({ bedrag: 250, entry: 148.62, stop: 139.1, doel: 171.3 });
    assert(bijna(sol?.bijStop, -16.0140, 1e-3), `long bij stop -16.01 verwacht, was ${sol?.bijStop}`);
    assert(bijna(sol?.bijDoel, 38.1510, 1e-3), `long bij doel +38.15 verwacht, was ${sol?.bijDoel}`);
    assert(bijna(sol?.rr, 38.151 / 16.014, 1e-3), `long rr verwacht, was ${sol?.rr}`);

    // Long met de stop al boven de entry: winst staat vast, geen risico, dus geen R/R.
    const vast = planInGeld({ bedrag: 100, entry: 100, stop: 105, doel: 120 });
    assert(bijna(vast?.bijStop, 5), `stop boven entry geeft +5, was ${vast?.bijStop}`);
    assert(vast?.rr === null, 'zonder risico geen R/R');

    // Ontbrekende niveaus en ongeldige invoer.
    const zonderStop = planInGeld({ bedrag: 100, entry: 100, doel: 120 });
    assert(zonderStop?.bijStop === null && bijna(zonderStop?.bijDoel, 20) && zonderStop?.rr === null, 'zonder stop alleen bij doel');
    assert(planInGeld({ bedrag: 0, entry: 100, stop: 90, doel: 120 }) === null, 'bedrag 0 geeft niets');
    assert(planInGeld({ bedrag: NaN, entry: 100, stop: 90 }) === null, 'NaN geeft niets');
    assert(planInGeld({ bedrag: 100, entry: 0, stop: 90 }) === null, 'entry 0 geeft niets');

    // Sluiting.
    const sl = schatSluiting({ inleg: 200, aantal: 2, entry: 100, prijs: 110 });
    assert(bijna(sl?.resultaat, 20) && bijna(sl?.pct, 10) && bijna(sl?.terug, 220), `long sluiting klopt niet: ${JSON.stringify(sl)}`);
    assert(schatSluiting({ inleg: 200, aantal: 2, entry: 100, prijs: undefined }) === null, 'zonder koers geen schatting');

    // Stapgrootte.
    assert(stapGrootte(3500) === 10, `ETH stap 10 verwacht, was ${stapGrootte(3500)}`);
    assert(stapGrootte(60000) === 200, `BTC stap 200 verwacht, was ${stapGrootte(60000)}`);
    assert(stapGrootte(148.62) === 0.5, `SOL stap 0.5 verwacht, was ${stapGrootte(148.62)}`);
    assert(stapGrootte(0) === 0, 'prijs 0 geeft stap 0');
    assert(opStap(0.1 + 0.2, 0.1) === 0.3, `opStap haalt het staartje weg, was ${opStap(0.1 + 0.2, 0.1)}`);

    // Greepbereik: elk punt binnen het stopbereik moet door bepaalStop als 'ok' komen.
    const limietLong: StopLossLimiet = { symbool: 'BTC', bewerkbaar: true, minPct: 10, maxPct: 100 };
    // `referentie` zoals NiveausSheet hem aan bepaalStop geeft: de koers, alleen bij een long.
    const allesOk = (entry: number, b: Bereik | null, limiet: StopLossLimiet, referentie?: number) => {
      if (!b) return false;
      const max = isFinite(b.max) ? b.max : b.min * 3;
      for (let i = 0; i <= 50; i += 1) {
        const w = b.min + ((max - b.min) * i) / 50;
        if (bepaalStop(entry, w, limiet, referentie).soort !== 'ok') return false;
      }
      return true;
    };

    // Lopende long met koers: eToro meet vanaf de koers, dus de greep mag tot 10% onder 62000.
    const gl = greepBereik({ entry: 60000, live: 62000, referentie: 62000, limiet: limietLong, stap: 200 });
    assert(allesOk(60000, gl.stop, limietLong, 62000), `long greepbereik bevat een stop die bepaalStop niet ok vindt: ${JSON.stringify(gl.stop)}`);
    assert(gl.stop !== null && gl.stop.max <= 55800 && gl.stop.max > 55799.99, `long stop tot 10% onder de koers, was ${JSON.stringify(gl.stop)}`);
    assert(gl.doel !== null && gl.doel.min === 62200, 'long doel minstens een stap boven de koers');

    // Winst vastzetten: entry 100, koers 120. De greep mag boven de entry, tot 108, en niet hoger.
    const winst = greepBereik({ entry: 100, live: 120, referentie: 120, limiet: limietLong, stap: 1 });
    assert(allesOk(100, winst.stop, limietLong, 120), `winstgreep bevat een stop die bepaalStop niet ok vindt: ${JSON.stringify(winst.stop)}`);
    assert(winst.stop !== null && winst.stop.max > 100 && winst.stop.max <= 108 && winst.stop.max > 107.99,
      `de greep moet boven de entry tot 108 kunnen, was ${JSON.stringify(winst.stop)}`);

    // In je echte account (plafond op de aankoopprijs): dezelfde winstpositie, maar de greep blijft
    // een stap onder de entry, want een stop boven de aankoopprijs is in echt nog niet gemeten.
    const echt = greepBereik({ entry: 100, live: 120, referentie: 120, plafond: 100, limiet: limietLong, stap: 1 });
    assert(allesOk(100, echt.stop, limietLong, 120), `echt-greep bevat een stop die bepaalStop niet ok vindt: ${JSON.stringify(echt.stop)}`);
    assert(echt.stop !== null && echt.stop.max === 99 && echt.stop.max < 100, `in echt blijft de greep onder de entry, was ${JSON.stringify(echt.stop)}`);
    // Ook zonder limiet houdt het plafond de greep onder de entry.
    const echtZonderLimiet = greepBereik({ entry: 100, live: 120, referentie: 120, plafond: 100, limiet: null, stap: 1 });
    assert(echtZonderLimiet.stop !== null && echtZonderLimiet.stop.max === 99, `plafond zonder limiet, was ${JSON.stringify(echtZonderLimiet.stop)}`);

    // Verouderde koers: NiveausSheet geeft hem nog als live mee maar niet als referentie. Dan blijft
    // de entry de basis voor eToro's minimum, ook al staat de oude koers hoog.
    const oud = greepBereik({ entry: 100, live: 120, limiet: limietLong, stap: 1 });
    assert(allesOk(100, oud.stop, limietLong), `greep bij oude koers bevat een stop die bepaalStop niet ok vindt: ${JSON.stringify(oud.stop)}`);
    assert(oud.stop !== null && oud.stop.max <= 90, `zonder verse koers blijft de stop 10% onder de entry, was ${JSON.stringify(oud.stop)}`);

    // Long zonder koers: oud gedrag, de entry blijft de basis.
    const zonderKoers = greepBereik({ entry: 60000, limiet: limietLong, stap: 200 });
    assert(allesOk(60000, zonderKoers.stop, limietLong), `long zonder koers bevat een stop die bepaalStop niet ok vindt: ${JSON.stringify(zonderKoers.stop)}`);
    assert(zonderKoers.stop !== null && zonderKoers.stop.max <= 54000, 'zonder koers blijft de stop minstens 10% onder de entry');


    // Zonder limiet: alleen de koersgrens, geen verzonnen eToro-grens.
    const zl = greepBereik({ entry: 100, live: 110, limiet: null, stap: 1 });
    assert(zl.stop !== null && zl.stop.max === 109 && zl.stop.min === 1, `zonder limiet alleen de koersgrens, was ${JSON.stringify(zl.stop)}`);

    // Zonder limiet en zonder koers: vrij, maar nog steeds boven nul.
    const vrij = greepBereik({ entry: 100, limiet: null, stap: 1 });
    assert(vrij.stop !== null && vrij.stop.min === 1 && vrij.stop.max === Infinity, 'long zonder koers en limiet: alleen boven nul, de baan begrenst de rest');

    // eToro laat de stop niet zetten: geen greep.
    const nietBewerkbaar = greepBereik({ entry: 100, live: 110, limiet: { ...limietLong, bewerkbaar: false }, stap: 1 });
    assert(nietBewerkbaar.stop === null, 'niet bewerkbaar betekent geen stopgreep');

    // Koers zo laag dat onder de koers geen stap meer past: geen geldige stop meer te slepen. (Met de
    // koers als basis telt eToro's maximum vanaf de koers, dus een diepe koers alleen is geen bezwaar.)
    const diep = greepBereik({ entry: 100, live: 1.5, referentie: 1.5, limiet: { ...limietLong, maxPct: 50 }, stap: 1 });
    assert(diep.stop === null, 'geen overlap tussen koersgrens en eToro-grens geeft geen stopgreep');

    // Veldtekst: geen staartjes, en een rand die niet rond is wordt naar binnen afgerond.
    assert(alsVeldTekst(0.31292999965, 0.001, { min: 0.0001, max: 0.31292999965 }) === '0.31292',
      `rand naar binnen afgerond verwacht, was ${alsVeldTekst(0.31292999965, 0.001, { min: 0.0001, max: 0.31292999965 })}`);
    assert(alsVeldTekst(0.3125, 0.001, null) === '0.3125', `0.3125 blijft staan, was ${alsVeldTekst(0.3125, 0.001, null)}`);
    assert(Number(alsVeldTekst(0.31292999965, 0.001, { min: 0.0001, max: 0.31292999965 })) <= 0.31292999965, 'veldtekst blijft binnen het bereik');

    // Snelknoppen.
    assert(maxBedrag(1000, 1.02) === 980.39, `max 980.39 verwacht, was ${maxBedrag(1000, 1.02)}`);
    assert(maxBedrag(1000, 1.02) * 1.02 <= 1000, 'max blijft binnen de saldocheck');
    assert(deelVanSaldo(1000, 0.25, 1.02) === 250, `25% van 1000 is 250, was ${deelVanSaldo(1000, 0.25, 1.02)}`);
    assert(maxBedrag(0, 1.02) === 0, 'geen saldo geen max');
    // Elke centstand van $10 tot $20.000: Max mag de saldocheck nooit laten afgaan.
    let maxFout = 0;
    for (let c = 1000; c <= 2000000; c += 1) {
      const v = c / 100;
      if (maxBedrag(v, 1.02) * 1.02 > v) maxFout += 1;
    }
    assert(maxFout === 0, `Max liet de saldocheck ${maxFout} keer afgaan`);
    assert(maxBedrag(14.28, 1.02) === 13.99, `Max bij 14.28 is 13.99, was ${maxBedrag(14.28, 1.02)}`);

    // Geen exponent in veldtekst.
    assert(zonderExponent(0.0000005) === '0.0000005', `zonder exponent, was ${zonderExponent(0.0000005)}`);
    assert(zonderExponent(0.00000506) === '0.00000506', `SHIB-prijs, was ${zonderExponent(0.00000506)}`);
    assert(zonderExponent(60000) === '60000', `BTC-prijs, was ${zonderExponent(60000)}`);
    assert(zonderExponent(0.311) === '0.311', `CRV-stop, was ${zonderExponent(0.311)}`);
    assert(alsVeldTekst(0.000000512, 0.000000002, null).indexOf('e') === -1, `veldtekst zonder exponent, was ${alsVeldTekst(0.000000512, 0.000000002, null)}`);
  });
});
