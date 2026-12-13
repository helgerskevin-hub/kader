// De beslissing achter de eenmalige samenvoeging van de eToro-sleutels, apart gezet zodat hij te
// toetsen is. state/etoroSleutels.ts trekt expo-secure-store binnen en draait daardoor niet in Node;
// deze twee functies wel, en juist hier zit het risico: kiezen we het verkeerde paar, dan staat er
// een sleutel die eToro weigert, en kiezen we te gretig een omgeving, dan wijst de app naar een
// echt account terwijl de gebruiker dacht in demo te zitten.
//
// Achtergrond: Kader bewaarde tot nu toe twee sleutelparen, een voor demo en een voor echt, terwijl
// eToro er maar een uitgeeft die in allebei de omgevingen werkt (gemeten, zie engine/etoro.ts en
// docs/etoro-direct-handelen-plan.md paragraaf 9a).
import { EtoroOmgeving } from './etoro';

export interface Sleutelpaar {
  apiKey: string;
  userKey: string;
}

// 'echt' en 'demo' zeggen in welk oud vakje de sleutel gevonden is, 'beide' dat ze er allebei
// stonden. Dat onderscheid heeft maar een doel: bepalen op welke omgeving een bestaande installatie
// hoort te beginnen als de gebruiker nog nooit expliciet gekozen heeft.
export type Sleutelbron = 'echt' | 'demo' | 'beide' | null;

// Een paar telt alleen mee als het compleet is: een halve invoer is geen sleutel maar een 401 die je
// pas dagen later ziet.
export function kiesSleutelbron(
  echt: Sleutelpaar,
  demo: Sleutelpaar,
): (Sleutelpaar & { bron: Sleutelbron }) | null {
  const echtCompleet = Boolean(echt.apiKey && echt.userKey);
  const demoCompleet = Boolean(demo.apiKey && demo.userKey);

  // Allebei gevuld: in de praktijk staat er twee keer dezelfde sleutel, want eToro geeft er maar een
  // uit. Verschillen ze toch, dan wint het echte vakje, omdat dat het vakje is dat er al was voordat
  // de demo-variant bestond. Belangrijk: de verliezer wordt nergens gewist. Een User Key laat eToro
  // maar een keer zien, dus een weggegooide sleutel is niet terug te halen.
  if (echtCompleet && demoCompleet) return { ...echt, bron: 'beide' };
  if (echtCompleet) return { ...echt, bron: 'echt' };
  if (demoCompleet) return { ...demo, bron: 'demo' };
  return null;
}

// Wat er met het User Key-veld moet gebeuren zodra iemand de publieke sleutel aanpast.
//
// eToro geeft bij een nieuwe sleutel ook een nieuwe User Key, en toont die precies één keer. De
// wizard vulde allebei de velden voor met wat er op het toestel stond, dus wie een nieuwe publieke
// sleutel plakte hield de oude User Key eronder staan, gemaskeerd als bolletjes en dus ogenschijnlijk
// gewoon ingevuld. Dat is precies de combinatie die eToro met een 401 weigert, en de melding daarbij
// adviseerde je te doen wat je net gedaan dacht te hebben.
//
// Hier als pure functie omdat het een sleutelbeslissing is, net als kiesSleutelbron hierboven: het
// gaat over een User Key die je niet opnieuw kunt opvragen, dus het moet toetsbaar zijn.
export interface Sleutelwissel {
  userKey: string;
  // Staat het veld leeg omdat de publieke sleutel veranderde? Dan moet de wizard uitleggen waarom,
  // anders leest een leeg veld als een bug.
  gewist: boolean;
}

export function userKeyBijApiKeyWijziging(
  geladen: Sleutelpaar | null,
  nieuweApiKey: string,
  huidigeUserKey: string,
  eerderGewist: boolean,
): Sleutelwissel {
  // Niets voorgevuld: er is ook niets dat niet meer bij elkaar kan horen.
  if (!geladen) return { userKey: huidigeUserKey, gewist: eerderGewist };

  const anders = nieuweApiKey.trim() !== geladen.apiKey.trim();

  // Andere publieke sleutel terwijl de voorgevulde User Key er nog staat: die hoort er niet meer bij.
  if (anders && huidigeUserKey === geladen.userKey && huidigeUserKey !== '') {
    return { userKey: '', gewist: true };
  }

  // Weer terug op de oude publieke sleutel: dan mag de oude User Key ook terug. Zonder dit sta je
  // met een leeg veld terwijl er per saldo niets veranderd is, en eToro laat hem je niet nog eens
  // zien. Alleen als het veld nog leeg is, zodat een zelf ingetypte User Key nooit overschreven wordt.
  if (!anders && eerderGewist && huidigeUserKey === '') {
    return { userKey: geladen.userKey, gewist: false };
  }

  return { userKey: huidigeUserKey, gewist: eerderGewist };
}

// Op welke omgeving hoort iemand te starten die nog nooit expliciet gekozen heeft? Dit houdt precies
// het gedrag aan van voor deze wijziging (echt && !demo ? 'real' : 'demo'): alleen een sleutel die
// uitsluitend in het echte vakje stond hoort bij een bestaande echte koppeling van voor 0.1.13, en
// die mag door een update niet stilzwijgend op een leeg demo-portfolio uitkomen.
//
// Al het andere begint in demo. Dat is de kant om op te falen: wie niets gekozen heeft hoort niet
// per ongeluk met echt geld te beginnen.
export function standaardOmgeving(bron: Sleutelbron): EtoroOmgeving {
  return bron === 'echt' ? 'real' : 'demo';
}
