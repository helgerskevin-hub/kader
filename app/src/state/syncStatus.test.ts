import { describe, it } from 'vitest';
import { assert } from '../testHulp';
import { bepaalSyncStand } from './syncStatus';

// Omgezet uit het self-check-blok dat onderaan syncStatus.ts stond (draaide alleen met `npx tsx` en brak nergens op af).
describe('syncStatus', () => {
  it('zelfcontrole', () => {
    const nu = Date.UTC(2026, 6, 12, 12, 0, 0);
    const min = (n: number) => nu - n * 60 * 1000;

    assert(bepaalSyncStand({ laatsteSync: min(1), syncFout: false, syncing: true, nu }).niveau === 'bezig',
      'bezig gaat voor op alles');
    assert(bepaalSyncStand({ laatsteSync: min(1), syncFout: false, syncing: false, nu }).niveau === 'vers',
      'net gesynct is vers');
    assert(bepaalSyncStand({ laatsteSync: min(30), syncFout: false, syncing: false, nu }).niveau === 'verouderd',
      'een half uur oud is verouderd');
    assert(bepaalSyncStand({ laatsteSync: min(180), syncFout: false, syncing: false, nu }).niveau === 'oud',
      'ouder dan 2 uur is oud');
    assert(bepaalSyncStand({ laatsteSync: null, syncFout: false, syncing: false, nu }).niveau === 'nooit',
      'zonder tijdstip is het nooit gesynct');
    assert(bepaalSyncStand({ laatsteSync: min(1), syncFout: true, syncing: false, nu }).niveau === 'fout',
      'een prijsfout is rood');

    // De kern van de bug: verversPrijzen slaagt (en zet laatsteSync op nu), maar eToro faalt. Zonder
    // de etoro-fout-tak zou dit 'vers' zijn en meldde de indicator groen dat alles actueel was,
    // terwijl je posities helemaal niet waren opgehaald.
    const etoro = bepaalSyncStand({
      laatsteSync: min(0), syncFout: false, syncing: false, etoroFout: 'Ongeldige API-sleutel.', nu,
    });
    assert(etoro.niveau === 'etoro-fout', `verse koersen met een eToro-fout is geen 'vers', was '${etoro.niveau}'`);
    assert(etoro.kleur === 'letOp', 'eToro-fout is oranje, niet groen en niet rood: de koersen kloppen wel');
    assert(etoro.advies.includes('Ongeldige API-sleutel.'), 'de eToro-melding zelf moet in het advies staan');

    // Een kapotte internetverbinding raakt allebei; dan wint de rode prijsfout.
    assert(
      bepaalSyncStand({ laatsteSync: min(5), syncFout: true, syncing: false, etoroFout: 'timeout', nu }).niveau === 'fout',
      'als de koersen ook al falen is dat het ergere signaal',
    );
  });
});
