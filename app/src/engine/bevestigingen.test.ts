import { describe, it } from 'vitest';
import { assert } from '../testHulp';
import { fmtRR } from './format';
import { HIGH_CONVICTION_SCORE, HIGH_CONVICTION_VOLUME_MIN, LABEL_STERK_BEWEZEN } from './drempels';
import { MIN_RISK_REWARD } from './analyzer';
import { bevestigingen } from './bevestigingen';

// Omgezet uit het self-check-blok dat onderaan bevestigingen.ts stond (draaide alleen met `npx tsx` en brak nergens op af).
describe('bevestigingen', () => {
  it('zelfcontrole', () => {
    // Zonder bewezen keurmerk is de kop bij vier van vier altijd kaal '4 VAN 4'.
    const kop4 = (bewezen: string) => (LABEL_STERK_BEWEZEN ? bewezen : '4 VAN 4');
    const basis = { ema20: 110, ema50: 100, macdBullish: true, volumeRatio: 1.8, score: 80, highConviction: true, voldoetAanRR: true, signaal: 'KOOP' as const };

    const alles = bevestigingen(basis, 2.5, true);
    assert(alles.bevestigd, 'highConviction met R/R hoort BEVESTIGD te geven');
    assert(alles.aantal === 4, 'alle vier moeten meetellen');
    assert(alles.kop === kop4('4 VAN 4 BEVESTIGD'), `kop was ${alles.kop}`);
    assert(alles.lijst[2].waarde === '1,8x', `volumewaarde was ${alles.lijst[2].waarde}`);
    assert(alles.lijst[3].waarde === fmtRR(2.5), `R/R-waarde was ${alles.lijst[3].waarde}`);

    const mistVolume = bevestigingen({ ...basis, volumeRatio: 1.2, highConviction: false }, 2.5, true);
    assert(!mistVolume.bevestigd, 'zonder highConviction geen keurmerk');
    assert(mistVolume.aantal === 3, 'drie van vier');
    assert(mistVolume.kop === '3 VAN 4 · MIST: VOLUME', `kop was ${mistVolume.kop}`);

    const mistTwee = bevestigingen({ ...basis, macdBullish: false, ema20: 90, highConviction: false }, 1.5, false);
    assert(mistTwee.kop === '1 VAN 4 · MIST: TREND, MACD, R/R', `kop was ${mistTwee.kop}`);

    // De volumegrens zelf telt mee, net eronder niet.
    assert(bevestigingen({ ...basis, volumeRatio: HIGH_CONVICTION_VOLUME_MIN }, 2, true).lijst[2].ok, 'volume op de grens telt mee');
    assert(!bevestigingen({ ...basis, volumeRatio: HIGH_CONVICTION_VOLUME_MIN - 0.01 }, 2, true).lijst[2].ok, 'volume net onder de grens telt niet');

    const laagScore = bevestigingen({ ...basis, score: 70, highConviction: false }, 2.5, true);
    assert(laagScore.kop === kop4(`4 VAN 4 · SCORE ONDER ${HIGH_CONVICTION_SCORE}`), `kop was ${laagScore.kop}`);

    const klimaat = bevestigingen({ ...basis, highConviction: false, signaal: 'WATCH' }, 2.5, true);
    assert(klimaat.kop === kop4('4 VAN 4 · MARKTKLIMAAT WERKT NIET MEE'), `kop was ${klimaat.kop}`);
    assert(!klimaat.bevestigd, 'ongunstig klimaat geeft geen keurmerk');

    const kaderRr = bevestigingen({ ...basis, highConviction: false, voldoetAanRR: false, signaal: 'WATCH' }, 2.2, true);
    assert(kaderRr.kop === kop4(`4 VAN 4 · R/R VAN KADER ONDER ${fmtRR(MIN_RISK_REWARD)}`), `kop was ${kaderRr.kop}`);

    // Een kruis mag nooit naast "1 : 2.0" staan.
    const krap = bevestigingen({ ...basis, highConviction: false }, 1.97, false);
    assert(krap.lijst[3].waarde === fmtRR(1.9), `R/R net onder de eis was ${krap.lijst[3].waarde}`);

    const ruim = bevestigingen({ ...basis, highConviction: false }, 1.46, false);
    assert(ruim.lijst[3].waarde === fmtRR(1.5), `R/R ver onder de eis hoort gewoon af te ronden, was ${ruim.lijst[3].waarde}`);
    const krapVolume = bevestigingen({ ...basis, volumeRatio: 1.27, highConviction: false }, 2.5, true);
    assert(krapVolume.lijst[2].waarde === '1,2x', `volume net onder de grens was ${krapVolume.lijst[2].waarde}`);
  });
});
