// Regels van sleutelKeuze.ts, zie docs/testregels.md (S1 t/m S5).
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { kiesSleutelbron, userKeyBijApiKeyWijziging, standaardOmgeving, type Sleutelpaar } from './sleutelKeuze';

const tekst = fc.string({ minLength: 1, maxLength: 12 });
const paar = fc.record({ apiKey: tekst, userKey: tekst });
const halfOfLeeg = fc.oneof(
  fc.record({ apiKey: fc.constant(''), userKey: fc.string({ maxLength: 12 }) }),
  fc.record({ apiKey: fc.string({ maxLength: 12 }), userKey: fc.constant('') }),
);

describe('sleutelKeuze', () => {
  it('S1: een halve of lege sleutel telt nooit als koppeling', () => {
    fc.assert(fc.property(halfOfLeeg, halfOfLeeg, (a, b) => {
      expect(kiesSleutelbron(a, b)).toBeNull();
    }));
  });

  it('S2: een complete sleutel wordt altijd gevonden, en de gekozen sleutel is er een die de gebruiker echt had', () => {
    fc.assert(fc.property(paar, halfOfLeeg, (compleet, leeg) => {
      const alleenEcht = kiesSleutelbron(compleet, leeg)!;
      expect(alleenEcht.bron).toBe('echt');
      expect(alleenEcht.apiKey).toBe(compleet.apiKey);
      const alleenDemo = kiesSleutelbron(leeg, compleet)!;
      expect(alleenDemo.bron).toBe('demo');
      expect(alleenDemo.userKey).toBe(compleet.userKey);
    }));
  });

  it('S3: staan er twee complete paren, dan wint het echte vakje en is de bron "beide"', () => {
    fc.assert(fc.property(paar, paar, (echt, demo) => {
      const k = kiesSleutelbron(echt, demo)!;
      expect(k.bron).toBe('beide');
      expect(k.apiKey).toBe(echt.apiKey);
      expect(k.userKey).toBe(echt.userKey);
    }));
  });

  it('S4: alleen een sleutel die uitsluitend in het echte vakje stond start in echt, al het andere start in demo', () => {
    expect(standaardOmgeving('echt')).toBe('real');
    expect(standaardOmgeving('demo')).toBe('demo');
    expect(standaardOmgeving('beide')).toBe('demo');
    expect(standaardOmgeving(null)).toBe('demo');
  });

  it('S5: een nieuwe publieke sleutel laat nooit de oude User Key staan, en een zelf ingetypte User Key blijft altijd staan', () => {
    fc.assert(fc.property(paar, tekst, tekst, fc.boolean(), (geladen: Sleutelpaar, nieuweApiKey, huidigeUserKey, eerderGewist) => {
      const uit = userKeyBijApiKeyWijziging(geladen, nieuweApiKey, huidigeUserKey, eerderGewist);
      const anders = nieuweApiKey.trim() !== geladen.apiKey.trim();
      if (anders && huidigeUserKey === geladen.userKey) {
        expect(uit.userKey).toBe('');
        expect(uit.gewist).toBe(true);
      }
      if (huidigeUserKey !== '' && huidigeUserKey !== geladen.userKey) {
        expect(uit.userKey).toBe(huidigeUserKey);
      }
    }));
  });

  it('S6: een spatie om de publieke sleutel telt niet als een andere sleutel, en een leeg voorgevuld veld wordt niet als gewist gemeld', () => {
    expect(userKeyBijApiKeyWijziging({ apiKey: ' K1 ', userKey: 'U1' }, 'K1', 'U1', false)).toEqual({ userKey: 'U1', gewist: false });
    expect(userKeyBijApiKeyWijziging({ apiKey: 'K1', userKey: 'U1' }, ' K1 ', 'U1', false)).toEqual({ userKey: 'U1', gewist: false });
    // Was er geen User Key voorgevuld, dan valt er bij een andere publieke sleutel niets te wissen.
    expect(userKeyBijApiKeyWijziging({ apiKey: 'K1', userKey: '' }, 'K2', '', false)).toEqual({ userKey: '', gewist: false });
  });
});
