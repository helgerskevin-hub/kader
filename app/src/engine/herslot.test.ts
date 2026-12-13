import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import { SLOT_TERMIJNEN, KlokStand, LeesUitkomst, PinRecord, SlotTermijn } from '../state/vergrendelTypes';
import { moetHervergrendelen, bepaalSlotStatus, magSlotUit } from './herslot';

// Omgezet uit het self-check-blok dat onderaan herslot.ts stond (draaide alleen met `npx tsx` en brak nergens op af).
describe('herslot', () => {
  it('zelfcontrole', () => {

    const SEC = 1000;
    const klok = (monotoon: number, wand: number, bootTeller = 7): KlokStand =>
      ({ monotoon, bootTeller, wand, bron: 'monotoon' });
    const wandKlok = (wand: number): KlokStand => ({ monotoon: wand, bootTeller: -1, wand, bron: 'wand' });
    const W = 1_700_000_000_000;

    // ---------- Elke termijn, op de grens ----------
    const grenzen: Record<SlotTermijn, number> = { direct: 0, '30s': 30 * SEC, '1m': 60 * SEC, '5m': 300 * SEC, '15m': 900 * SEC };
    for (const termijn of SLOT_TERMIJNEN) {
      const g = grenzen[termijn];
      const bg = klok(1_000_000, W);
      const ruim = (ms: number) => moetHervergrendelen({ termijn, achtergrondSinds: bg, nu: klok(1_000_000 + ms, W + ms) });
      if (termijn === 'direct') {
        assert.ok(ruim(0), 'direct: meteen');
        assert.ok(ruim(5 * SEC), 'direct: altijd');
        continue;
      }
      assert.ok(!ruim(0), termijn + ': net weg, niet vergrendelen');
      assert.ok(!ruim(g - 1), termijn + ': een ms voor de grens');
      assert.ok(ruim(g), termijn + ': precies op de grens vergrendelt (>=)');
      assert.ok(ruim(g + 1), termijn + ': erna');
      assert.ok(ruim(g * 10), termijn + ': ruim erna');
    }
    assert.ok(moetHervergrendelen({ termijn: 'direct', achtergrondSinds: null, nu: klok(0, 0) }), 'direct zonder meting');
    assert.ok(moetHervergrendelen({ termijn: '5m', achtergrondSinds: null, nu: klok(0, 0) }), 'onbekende achtergrondtijd: vergrendelen');
    assert.ok(moetHervergrendelen({ termijn: 'weetniet' as SlotTermijn, achtergrondSinds: klok(0, 0), nu: klok(0, 0) }), 'onbekende termijn: vergrendelen');

    // ---------- Klok verzetten ----------
    const bg = klok(1_000_000, W);
    // Wandklok een dag vooruit, monotoon 5 s: monotoon beslist.
    assert.ok(!moetHervergrendelen({ termijn: '1m', achtergrondSinds: bg, nu: klok(1_005_000, W + 86_400_000) }), 'vooruitgezette wandklok vergrendelt niet vaker');
    // Wandklok een dag terug, monotoon 2 min: toch vergrendelen.
    assert.ok(moetHervergrendelen({ termijn: '1m', achtergrondSinds: bg, nu: klok(1_120_000, W - 86_400_000) }), 'teruggezette wandklok verlengt niets');
    // Zonder monotone klok: wandklok terug is "verstreken" (veilig), vooruit telt gewoon.
    assert.ok(moetHervergrendelen({ termijn: '1m', achtergrondSinds: wandKlok(W), nu: wandKlok(W - 5 * SEC) }), 'wand: teruggezet vergrendelt');
    assert.ok(!moetHervergrendelen({ termijn: '1m', achtergrondSinds: wandKlok(W), nu: wandKlok(W + 30 * SEC) }), 'wand: binnen de termijn');
    assert.ok(moetHervergrendelen({ termijn: '1m', achtergrondSinds: wandKlok(W), nu: wandKlok(W + 60 * SEC) }), 'wand: op de grens');
    // Een monotone meting en een wandmeting door elkaar: terugval op wand.
    assert.ok(!moetHervergrendelen({ termijn: '1m', achtergrondSinds: bg, nu: { ...wandKlok(W + 10 * SEC) } }), 'gemengd: wandverschil 10 s');
    assert.ok(moetHervergrendelen({ termijn: '1m', achtergrondSinds: bg, nu: wandKlok(W + 70 * SEC) }), 'gemengd: wandverschil 70 s');

    // ---------- Monotoon leidt, ook als de teller onbekend is ----------
    // Wandklok teruggezet zodat het wandverschil klein lijkt (10 min weg, wand maar 10 s verder): monotoon wint.
    assert.ok(moetHervergrendelen({ termijn: '1m', achtergrondSinds: bg, nu: klok(1_600_000, W + 10 * SEC) }), 'bekende teller: monotoon 10 min, wand 10 s: vergrendelen');
    assert.ok(moetHervergrendelen({ termijn: '1m', achtergrondSinds: klok(1_000_000, W, -1), nu: klok(1_600_000, W + 10 * SEC, -1) }), 'teller -1: monotoon 10 min, wand 10 s: vergrendelen');
    assert.ok(moetHervergrendelen({ termijn: '1m', achtergrondSinds: klok(1_000_000, W, -1), nu: klok(1_600_000, W + 10 * SEC, 7) }), 'teller deels bekend: idem');
    // En andersom: wand een uur vooruit, monotoon 5 s: bij een onbekende teller telt max, dus vergrendelen (fail-closed); bij bekende teller niet.
    assert.ok(moetHervergrendelen({ termijn: '1m', achtergrondSinds: klok(1_000_000, W, -1), nu: klok(1_005_000, W + 3_600_000, -1) }), 'teller -1, wand een uur vooruit: veilig vergrendelen');
    assert.ok(!moetHervergrendelen({ termijn: '1m', achtergrondSinds: bg, nu: klok(1_005_000, W + 3_600_000) }), 'bekende teller: monotoon beslist');
    assert.ok(!moetHervergrendelen({ termijn: '1m', achtergrondSinds: bg, nu: klok(1_005_000, W - 3_600_000) }), 'bekende teller, wand terug: monotoon beslist (5 s)');
    // Niet-eindige waarden: vergrendelen.
    assert.ok(moetHervergrendelen({ termijn: '1m', achtergrondSinds: bg, nu: klok(NaN, W) }), 'NaN monotoon');
    assert.ok(moetHervergrendelen({ termijn: '1m', achtergrondSinds: bg, nu: klok(1_001_000, Infinity) }), 'Infinity wand');
    assert.ok(moetHervergrendelen({ termijn: '1m', achtergrondSinds: { ...bg, bootTeller: NaN }, nu: klok(1_001_000, W) }), 'NaN teller');

    // ---------- Reboot ----------
    assert.ok(moetHervergrendelen({ termijn: '15m', achtergrondSinds: bg, nu: klok(5_000, W + 5_000, 8) }), 'andere bootTeller: vergrendelen');
    // Monotoon "teruggelopen" bij dezelfde teller kan niet: veilig vergrendelen.
    assert.ok(moetHervergrendelen({ termijn: '15m', achtergrondSinds: bg, nu: klok(5_000, W + 5_000, 7) }), 'negatieve monotone tijd');
    // Onbekende teller: wandklok.
    assert.ok(!moetHervergrendelen({ termijn: '5m', achtergrondSinds: klok(1_000, W, -1), nu: klok(9_000, W + 8 * SEC, -1) }), 'teller -1: via wandklok');
    assert.ok(moetHervergrendelen({ termijn: '5m', achtergrondSinds: klok(1_000, W, -1), nu: klok(2_000, W - 1, -1) }), 'teller -1 met teruggezette wand');

    // ---------- Slotstatus ----------
    const rec: PinRecord = { v: 1, alg: 'pbkdf2-sha256', it: 100_000, salt: 'aa', hash: 'bb' };
    const ja: LeesUitkomst<PinRecord> = { soort: 'ja', waarde: rec };
    const nee: LeesUitkomst<PinRecord> = { soort: 'nee' };
    const kf: LeesUitkomst<PinRecord> = { soort: 'kluisfout', bericht: 'kapot' };

    assert.deepEqual(bepaalSlotStatus({ pinRecord: ja, etoroGekoppeld: false, koudeStart: true, hintIngesteld: true }), { status: 'vergrendeld', kluisfout: false });
    assert.deepEqual(bepaalSlotStatus({ pinRecord: ja, etoroGekoppeld: true, koudeStart: true, hintIngesteld: true }), { status: 'vergrendeld', kluisfout: false });
    assert.deepEqual(bepaalSlotStatus({ pinRecord: ja, etoroGekoppeld: true, koudeStart: false, hintIngesteld: true }), { status: 'open', kluisfout: false });
    // Geen record, hint uit: migratie (koppeling) of niets te beschermen.
    assert.deepEqual(bepaalSlotStatus({ pinRecord: nee, etoroGekoppeld: true, koudeStart: true, hintIngesteld: false }), { status: 'setupVerplicht', kluisfout: false });
    assert.deepEqual(bepaalSlotStatus({ pinRecord: nee, etoroGekoppeld: true, koudeStart: false, hintIngesteld: false }), { status: 'setupVerplicht', kluisfout: false });
    assert.deepEqual(bepaalSlotStatus({ pinRecord: nee, etoroGekoppeld: false, koudeStart: true, hintIngesteld: false }), { status: 'open', kluisfout: false });
    assert.deepEqual(bepaalSlotStatus({ pinRecord: nee, etoroGekoppeld: false, koudeStart: false, hintIngesteld: false }), { status: 'open', kluisfout: false });
    // Geen record terwijl de hint aan staat: het record is zonder uitzetten verdwenen, dus vergrendeld
    // met kluisfout (herstel is de uitweg), met en zonder koppeling, koud en warm.
    for (const etoroGekoppeld of [true, false]) {
      for (const koudeStart of [true, false]) {
        assert.deepEqual(
          bepaalSlotStatus({ pinRecord: nee, etoroGekoppeld, koudeStart, hintIngesteld: true }),
          { status: 'vergrendeld', kluisfout: true },
          'geen record met hint (eToro ' + etoroGekoppeld + ', koud ' + koudeStart + ')',
        );
      }
    }
    // Kluisfout is nooit 'geen pincode', behalve als er nooit een pincode was (hint uit) en geen koppeling.
    for (const etoroGekoppeld of [true, false]) {
      for (const koudeStart of [true, false]) {
        for (const hintIngesteld of [true, false]) {
          const verwacht = !hintIngesteld && !etoroGekoppeld
            ? { status: 'open', kluisfout: false }
            : { status: 'vergrendeld', kluisfout: true };
          assert.deepEqual(
            bepaalSlotStatus({ pinRecord: kf, etoroGekoppeld, koudeStart, hintIngesteld }),
            verwacht,
            'kluisfout (eToro ' + etoroGekoppeld + ', koud ' + koudeStart + ', hint ' + hintIngesteld + ')',
          );
        }
      }
    }

    // ---------- Slot uit ----------
    assert.equal(magSlotUit(false), true);
    assert.equal(magSlotUit(true), false, 'met eToro-koppeling kan het slot niet uit');
  });
});
