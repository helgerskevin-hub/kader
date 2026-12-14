import { describe, it } from 'vitest';
import { assert } from '../testHulp';
import { EtoroEligibility, grens, kiesLimiet, bepaalStop, etoroNiveaus } from './etoroLimieten';

// Omgezet uit het self-check-blok dat onderaan etoroLimieten.ts stond (draaide alleen met `npx tsx` en brak nergens op af).
describe('etoroLimieten', () => {
  it('zelfcontrole', () => {
    const ruw: EtoroEligibility = {
      instrumentId: 100000, symbol: 'BTC',
      leverageConfigs: [
        // Volgorde bewust omgedraaid: de x2-config staat vooraan, dus een naïeve [0] pakt de verkeerde.
        { direction: 'Buy', leverageValues: [2], allowEditStopLoss: true, minStopLossPercentage: 20, maxStopLossPercentage: 50 },
        { direction: 'Sell', leverageValues: [1], allowEditStopLoss: true, minStopLossPercentage: 9, maxStopLossPercentage: 9 },
        { direction: 'Buy', leverageValues: [1], allowEditStopLoss: true, minStopLossPercentage: 1, maxStopLossPercentage: 50 },
      ],
    };

    const limiet = kiesLimiet(ruw)!;
    assert(limiet.symbool === 'BTC', 'symbool moet BTC zijn');
    assert(limiet.minPct === 1 && limiet.maxPct === 50, `de x1-buy-config moet gekozen worden, was ${limiet.minPct}-${limiet.maxPct}`);
    assert(limiet.bewerkbaar, 'allowEditStopLoss true moet bewerkbaar zijn');

    assert(kiesLimiet({ symbol: 'BTC' }) === null, 'zonder leverageConfigs is er geen limiet');
    assert(kiesLimiet({ symbol: 'BTC', leverageConfigs: [{ leverageValues: [2] }] }) === null,
      'zonder x1-config gokken we niet met een hefboomlimiet');
    assert(kiesLimiet({ leverageConfigs: [{ leverageValues: [1] }] }) === null, 'zonder symbool is de limiet onbruikbaar');

    const nul = kiesLimiet({ symbol: 'ETH', leverageConfigs: [{ leverageValues: [1], minStopLossPercentage: 0 }] })!;
    assert(nul.minPct === null, 'een min van 0 betekent geen grens, geen stop op 0%');

    // Entry 100: stop op 99,5 is 0,5% onder de entry, dus onder eToro's minimum van 1%.
    const teDicht = bepaalStop(100, 99.5, limiet);
    assert(teDicht.soort === 'aangepast', `stop binnen de minimumafstand moet bijgesteld worden, was: ${teDicht.soort}`);
    assert(teDicht.soort === 'aangepast' && teDicht.stop === 99, `te dichtbij wordt naar exact het minimum geclamped, was ${JSON.stringify(teDicht)}`);
    assert(teDicht.soort === 'aangepast' && teDicht.uitleg.includes('minimaal 1,0%'), 'de grens moet in de uitleg staan');
    assert(teDicht.soort === 'aangepast' && teDicht.uitleg.includes('0,5%'), 'de eigen afstand moet in de uitleg staan');
    assert(teDicht.soort === 'aangepast' && teDicht.uitleg.includes('$99.00'), `de nieuwe prijs moet in de uitleg staan, was: ${JSON.stringify(teDicht)}`);

    // Stop op 40 is 60% onder de entry, boven het maximum van 50%.
    const teVer = bepaalStop(100, 40, limiet);
    assert(teVer.soort === 'aangepast' && teVer.stop === 50, `te ver wordt naar exact het maximum geclamped, was ${JSON.stringify(teVer)}`);
    assert(teVer.soort === 'aangepast' && teVer.uitleg.includes('maximaal 50,0%'), 'de grens moet in de uitleg staan');

    assert(bepaalStop(100, 90, limiet).soort === 'ok', '10% onder de entry valt netjes binnen 1-50%');
    assert(bepaalStop(100, 99, limiet).soort === 'ok', 'precies op het minimum is nog goed');
    assert(bepaalStop(100, 50, limiet).soort === 'ok', 'precies op het maximum is nog goed');

    // Een stop op of boven de entry: hier verzinnen we geen niveau, want geen van beide grenzen is
    // dan een zinnig antwoord. Het formulier blokkeert opslaan in dit geval.
    const boven = bepaalStop(100, 105, limiet);
    assert(boven.soort === 'waarschuwing', `een stop boven de entry wordt niet geclamped, was ${JSON.stringify(boven)}`);
    assert(bepaalStop(100, 100, limiet).soort === 'waarschuwing', 'een stop gelijk aan de entry is ook fout');

    // Een echte coinprijs in plaats van een ronde 100: de clamp landt een haartje binnen de grens.
    // Dat is de goede kant, eToro weigert alleen buiten de grens.
    const echt = bepaalStop(3.3333, 3.2, { symbool: 'XRP', bewerkbaar: true, minPct: 9, maxPct: 50 });
    assert(echt.soort === 'aangepast', `een stop van 4% moet naar het 9%-minimum bijgesteld worden, was ${echt.soort}`);
    if (echt.soort === 'aangepast') {
      const afstandNa = ((3.3333 - echt.stop) / 3.3333) * 100;
      assert(afstandNa <= 9 + 1e-9 && afstandNa > 8.999, `de geclampte stop moet op het minimum liggen, was ${afstandNa}%`);
    }

    // Een band waarin minimum en maximum samenvallen: alles behalve exact die afstand wordt bijgesteld.
    const strak = { symbool: 'ETH', bewerkbaar: true, minPct: 9, maxPct: 9 };
    assert(bepaalStop(100, 91, strak).soort === 'ok', 'precies op de enige toegestane afstand is goed');
    const strakTeDicht = bepaalStop(100, 95, strak);
    assert(strakTeDicht.soort === 'aangepast' && strakTeDicht.stop === 91, `een gelijke min en max laat maar één stop toe, was ${JSON.stringify(strakTeDicht)}`);

    // Het belangrijkste: zonder limiet (geen eToro-koppeling of een API-fout) waarschuwen we niet.
    assert(bepaalStop(100, 99.5, null).soort === 'ok', 'zonder limiet geen verzonnen waarschuwing');
    // Een onbruikbare entry of stop is nooit 'ok' (E3): bij 'ok' ging de kooporder zonder stop de deur uit.
    assert(bepaalStop(0, 99.5, limiet).soort === 'waarschuwing', 'een entry van nul geeft een waarschuwing');
    assert(bepaalStop(NaN, 99.5, limiet).soort === 'waarschuwing', 'een onparseerbare entry geeft een waarschuwing');
    assert(bepaalStop(100, NaN, limiet).soort === 'waarschuwing', 'een onbruikbare stop geeft een waarschuwing');
    assert(bepaalStop(100, -5, limiet).soort === 'waarschuwing', 'een negatieve stop geeft een waarschuwing');

    const vast = bepaalStop(100, 90, { symbool: 'DOGE', bewerkbaar: false, minPct: 1, maxPct: 50 });
    assert(vast.soort === 'vast' && vast.uitleg.includes('niet zelf instellen'), `een niet-bewerkbare stop moet vast zijn, was ${vast.soort}`);

    // De configs hieronder zijn letterlijk wat eToro op 26 aug 2026 teruggaf voor BTC (zie
    // docs/etoro-direct-handelen-plan.md paragraaf 10): long real/x1 met max 100%, short cfd/x1 met
    // max 50%. Kader koopt alleen, dus kiesLimiet hoort de long-config te pakken.
    const gemeten: EtoroEligibility = {
      instrumentId: 100000, symbol: 'BTC',
      leverageConfigs: [
        { direction: 'long', settlementType: 'real', leverageValues: [1], allowEditStopLoss: true, minStopLossPercentage: 10, maxStopLossPercentage: 100 },
        { direction: 'short', settlementType: 'cfd', leverageValues: [1], allowEditStopLoss: true, minStopLossPercentage: 10, maxStopLossPercentage: 50 },
      ],
    };
    const lang = kiesLimiet(gemeten)!;
    assert(lang.maxPct === 100, `long moet de real-config pakken, was ${JSON.stringify(lang)}`);

    assert(bepaalStop(100, 40, lang).soort === 'ok', '60% onder de entry mag bij een long, max is daar 100%');

    // ---------- referentie: de stop van een lopende positie wijzigen ----------
    // eToro meet bij het wijzigen vanaf de huidige koers (meting 1 okt 2026). Entry 100, koers 120,
    // minimum 10%: alles tot 108 mag, ook boven de aankoopprijs. Zo zet je winst vast.
    const wijzig = { symbool: 'BTC', bewerkbaar: true, minPct: 10, maxPct: 100 };
    assert(bepaalStop(100, 105, wijzig, 120).soort === 'ok', 'een stop boven de entry maar 12,5% onder de koers is ok');
    const winstTeDicht = bepaalStop(100, 112, wijzig, 120);
    assert(winstTeDicht.soort === 'aangepast' && Math.abs(winstTeDicht.stop - 108) < 1e-9,
      `een stop 6,7% onder de koers moet naar 108 (10% onder 120), was ${JSON.stringify(winstTeDicht)}`);
    assert(winstTeDicht.soort === 'aangepast' && winstTeDicht.uitleg.includes('huidige koers'),
      `de uitleg moet over de huidige koers gaan, was ${JSON.stringify(winstTeDicht)}`);
    assert(winstTeDicht.soort === 'aangepast' && !winstTeDicht.uitleg.includes('aankoopprijs'),
      'met een koers als referentie mag de uitleg niet over de aankoopprijs gaan');
    const opKoers = bepaalStop(100, 120, wijzig, 120);
    assert(opKoers.soort === 'waarschuwing' && opKoers.uitleg.includes('huidige koers'),
      `een stop op de koers sluit de positie meteen, was ${JSON.stringify(opKoers)}`);
    assert(bepaalStop(100, 125, wijzig, 120).soort === 'waarschuwing', 'een stop boven de koers is fout');
    const winstTeVer = bepaalStop(100, 5, { ...wijzig, maxPct: 50 }, 120);
    assert(winstTeVer.soort === 'aangepast' && Math.abs(winstTeVer.stop - 60) < 1e-9,
      `het maximum telt ook vanaf de koers, was ${JSON.stringify(winstTeVer)}`);

    // Zonder bruikbare referentie: exact het oude gedrag tegen de entry.
    assert(bepaalStop(100, 105, wijzig).soort === 'waarschuwing', 'zonder referentie blijft een stop boven de entry fout');
    for (const kapot of [NaN, 0, -5, Infinity]) {
      for (const s of [105, 95, 80, 40]) {
        assert(JSON.stringify(bepaalStop(100, s, wijzig, kapot)) === JSON.stringify(bepaalStop(100, s, wijzig)),
          `referentie ${kapot} moet het oude gedrag geven bij stop ${s}`);
      }
    }

    // Het gemeten geval: open 84390.07, koers 84436.14, gevraagd 80170.57, eToro zette 75992.53.
    const btcGemeten = bepaalStop(84390.07, 80170.57, wijzig, 84436.14);
    assert(btcGemeten.soort === 'aangepast' && Math.abs(btcGemeten.stop - 75992.53) < 0.01,
      `het gemeten geval moet op ~75992.53 uitkomen, was ${JSON.stringify(btcGemeten)}`);

    // ---------- etoroNiveaus ----------
    // De hele reden dat deze functie bestaat: entry 100, Kaders stop op 97 (3%), doel op 109. Op
    // papier is dat R/R 3,0. Bij eToro mag de stop niet dichter dan 10%, dus de stop wordt 90 en de
    // werkelijke R/R is 0,9. Dat verschil hoorde de gebruiker te zien vóór hij de trade doet.
    const btcLimiet = { symbool: 'BTC', bewerkbaar: true, minPct: 10, maxPct: 100 };
    const geklemd = etoroNiveaus(100, 97, 109, btcLimiet);
    assert(geklemd.aangepast, 'een stop van 3% moet bij een minimum van 10% aangepast worden');
    assert(Math.abs(geklemd.stop - 90) < 1e-9, `de stop moet naar 90, was ${geklemd.stop}`);
    assert(Math.abs(geklemd.rr - 0.9) < 1e-9, `de R/R hoort met de stop mee te bewegen, was ${geklemd.rr}`);
    assert(geklemd.uitleg === '', 'een aangepaste stop is gewoon de stop, zonder uitleg');

    // Past de eigen stop wel, dan blijft alles exact zoals Kader het berekende.
    const past = etoroNiveaus(100, 85, 130, btcLimiet);
    assert(!past.aangepast && past.stop === 85, 'een stop van 15% valt binnen 10-100% en blijft staan');
    assert(Math.abs(past.rr - 2) < 1e-9, `R/R van 30 op 15 is 2,0, was ${past.rr}`);

    // Zonder limiet (geen koppeling of een API-fout) veranderen we niets en beweren we niets.
    const geen = etoroNiveaus(100, 97, 109, null);
    assert(!geen.aangepast && geen.stop === 97 && geen.uitleg === '', 'zonder limiet blijft alles van Kader');
    assert(Math.abs(geen.rr - 3) < 1e-9, `zonder limiet is de R/R die van Kader, was ${geen.rr}`);

    // Laat eToro de stop niet zetten, dan blijft het niveau van Kader staan, maar wel met de melding.
    const vastNiveaus = etoroNiveaus(100, 97, 109, { symbool: 'DOGE', bewerkbaar: false, minPct: 10, maxPct: 100 });
    assert(vastNiveaus.vast && vastNiveaus.stop === 97 && !vastNiveaus.aangepast,
      'een vaste stop verschuift niet, hij krijgt alleen een melding');
    assert(vastNiveaus.uitleg !== '', 'een vaste stop hoort uitleg te dragen');

    // Een stop aan de verkeerde kant van de entry: liever Kaders eigen niveau tonen dan een verzonnen
    // correctie. Dit hoort uit de engine niet te komen, maar het scherm mag er niet op stuklopen.
    const fout = etoroNiveaus(100, 105, 109, btcLimiet);
    assert(!fout.aangepast && fout.stop === 105, 'een stop aan de verkeerde kant blijft ongemoeid');

    // Entry gelijk aan de stop geeft risico 0. Delen door nul moet geen Infinity op het scherm zetten.
    assert(etoroNiveaus(100, 100, 109, null).rr === 0, 'risico 0 geeft R/R 0, geen Infinity');
  });
});
