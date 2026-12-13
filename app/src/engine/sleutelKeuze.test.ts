import { describe, it } from 'vitest';
import { assert } from '../testHulp';
import { Sleutelpaar, Sleutelbron, kiesSleutelbron, userKeyBijApiKeyWijziging, standaardOmgeving } from './sleutelKeuze';

// Omgezet uit het self-check-blok dat onderaan sleutelKeuze.ts stond (draaide alleen met `npx tsx` en brak nergens op af).
describe('sleutelKeuze', () => {
  it('zelfcontrole', () => {
    const leeg: Sleutelpaar = { apiKey: '', userKey: '' };
    const a: Sleutelpaar = { apiKey: 'API-A', userKey: 'USER-A' };
    const b: Sleutelpaar = { apiKey: 'API-B', userKey: 'USER-B' };

    // ---------- Welk paar wint ----------
    assert(kiesSleutelbron(leeg, leeg) === null, 'zonder sleutels is er niets te kiezen');

    const alleenEcht = kiesSleutelbron(a, leeg);
    assert(alleenEcht?.apiKey === 'API-A' && alleenEcht?.bron === 'echt',
      'een sleutel die alleen in het echte vakje staat wint en heet echt');

    // Dit is het geval van Kevin: zijn enige sleutel stond onder demo, en in echt was hij daardoor
    // niet gekoppeld. Die sleutel moet nu gewoon de sleutel zijn.
    const alleenDemo = kiesSleutelbron(leeg, b);
    assert(alleenDemo?.apiKey === 'API-B' && alleenDemo?.bron === 'demo',
      'een sleutel die alleen in het demo-vakje staat wint ook, en heet demo');

    const beide = kiesSleutelbron(a, b);
    assert(beide?.apiKey === 'API-A' && beide?.bron === 'beide',
      'staan er twee verschillende, dan wint het echte vakje');

    const dezelfde = kiesSleutelbron(a, a);
    assert(dezelfde?.apiKey === 'API-A' && dezelfde?.bron === 'beide',
      'twee keer dezelfde sleutel is ook beide, en levert die sleutel op');

    // Halve paren tellen niet mee, anders bewaart de app een api-sleutel zonder user-sleutel en geeft
    // eToro een 401 op iets wat nooit een koppeling was.
    assert(kiesSleutelbron({ apiKey: 'API-A', userKey: '' }, leeg) === null,
      'een api-sleutel zonder user-sleutel is geen koppeling');
    assert(kiesSleutelbron({ apiKey: '', userKey: 'USER-A' }, leeg) === null,
      'een user-sleutel zonder api-sleutel is geen koppeling');
    const halfEchtHeelDemo = kiesSleutelbron({ apiKey: 'API-A', userKey: '' }, b);
    assert(halfEchtHeelDemo?.apiKey === 'API-B' && halfEchtHeelDemo?.bron === 'demo',
      'een half echt paar verliest van een compleet demo-paar');

    // ---------- Waar begin je ----------
    assert(standaardOmgeving('echt') === 'real',
      'alleen een echte sleutel van voor 0.1.13 blijft op echt staan, anders valt de sync stilzwijgend uit');
    assert(standaardOmgeving('demo') === 'demo', 'wie alleen demo gekoppeld had blijft in demo');
    assert(standaardOmgeving('beide') === 'demo',
      'met sleutels in allebei de vakjes begin je in demo, precies zoals de oude afleiding deed');
    assert(standaardOmgeving(null) === 'demo', 'zonder sleutel is demo de veilige stand');

    // De regel die het geldrisico afdekt: er is precies een bron die 'real' oplevert.
    const bronnen: Sleutelbron[] = ['echt', 'demo', 'beide', null];
    assert(bronnen.filter(x => standaardOmgeving(x) === 'real').length === 1,
      'maar een van de vier bronnen mag op het echte account uitkomen');

    // ---------- Wat gebeurt er met de User Key als de publieke sleutel verandert ----------
    const opgeslagen: Sleutelpaar = { apiKey: 'API-OUD', userKey: 'USER-OUD' };

    // Het geval van Kevin: nieuwe sleutel bij eToro gemaakt, publieke sleutel geplakt, en de oude
    // User Key bleef eronder staan. Die moet nu weg, met uitleg.
    const geplakt = userKeyBijApiKeyWijziging(opgeslagen, 'API-NIEUW', 'USER-OUD', false);
    assert(geplakt.userKey === '' && geplakt.gewist,
      'een nieuwe publieke sleutel maakt de voorgevulde User Key leeg');

    // Tussentijds tikken mag de al ingevulde nieuwe User Key niet opeten.
    const zelfIngevuld = userKeyBijApiKeyWijziging(opgeslagen, 'API-NIEUW', 'USER-NIEUW', true);
    assert(zelfIngevuld.userKey === 'USER-NIEUW' && zelfIngevuld.gewist,
      'een zelf ingetypte User Key blijft staan');

    // Terug naar de oude sleutel: de oude User Key hoort terug te komen, want eToro toont hem niet
    // nog een keer.
    const teruggezet = userKeyBijApiKeyWijziging(opgeslagen, 'API-OUD', '', true);
    assert(teruggezet.userKey === 'USER-OUD' && !teruggezet.gewist,
      'de oude sleutel terugzetten geeft de oude User Key terug');

    // Maar niet over iets heen dat de gebruiker zelf heeft ingevuld.
    const terugMaarIngevuld = userKeyBijApiKeyWijziging(opgeslagen, 'API-OUD', 'USER-NIEUW', true);
    assert(terugMaarIngevuld.userKey === 'USER-NIEUW',
      'terugzetten overschrijft nooit een zelf ingevulde User Key');

    // Witruimte bij het plakken is geen andere sleutel.
    const metSpaties = userKeyBijApiKeyWijziging(opgeslagen, '  API-OUD  ', 'USER-OUD', false);
    assert(metSpaties.userKey === 'USER-OUD' && !metSpaties.gewist,
      'spaties rond dezelfde sleutel tellen niet als wijziging');

    // Wie nog niet gekoppeld was heeft niets te verliezen.
    const nietGekoppeld = userKeyBijApiKeyWijziging(null, 'API-NIEUW', 'USER-GETYPT', false);
    assert(nietGekoppeld.userKey === 'USER-GETYPT' && !nietGekoppeld.gewist,
      'zonder opgeslagen paar verandert er niets');

    // Halverwege het plakken van een lange sleutel mag het veld niet blijven flikkeren: is de User Key
    // eenmaal leeg, dan blijft hij leeg zolang de publieke sleutel afwijkt.
    const nogSteedsAnders = userKeyBijApiKeyWijziging(opgeslagen, 'API-NIEUWER', '', true);
    assert(nogSteedsAnders.userKey === '' && nogSteedsAnders.gewist,
      'blijft leeg zolang de publieke sleutel afwijkt');
  });
});
