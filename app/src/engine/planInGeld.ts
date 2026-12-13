// Het plan van Kader in dollars: wat je verliest als de stop geraakt wordt en wat je wint bij het
// doel, voor het bedrag dat je nu intikt. Plus de rekenregels achter de grepen in het venster
// Stop en doel. Bewust puur (geen UI, geen netwerk), zodat de tests in planInGeld.test.ts hem los kunnen draaien.
//
// Alles rekent zonder hefboom, net als de rest van Kader: je aantal coins is bedrag / entry, en
// elk resultaat is aantal * (koers - entry).
import { bepaalStop, type StopLossLimiet } from './etoroLimieten';

// Mutation note (no difference found): de typeof-controle vervangen door true. Voor elk getal geeft isFinite hetzelfde antwoord; alleen een niet-getal (buiten de typen) zou verschillen. Tried: P1 met NaN, Infinity, nul en negatief.
const geldig = (n: number | undefined): n is number => typeof n === 'number' && isFinite(n) && n > 0;

export interface PlanInGeld {
  // Resultaat in dollars als de stop geraakt wordt. Negatief is verlies; positief kan ook, als de
  // stop al voorbij de entry ligt en er dus winst vaststaat. null als er geen stop is.
  bijStop: number | null;
  // Resultaat in dollars bij het doel. null als er geen doel is.
  bijDoel: number | null;
  // Beloning gedeeld door risico. null als er geen stop of doel is, of als de stop geen risico meer
  // draagt (hij ligt al aan de winstkant van de entry).
  rr: number | null;
}

export function planInGeld(invoer: {
  bedrag: number;
  entry: number;
  stop?: number;
  doel?: number;
}): PlanInGeld | null {
  const { bedrag, entry, stop, doel } = invoer;
  if (!geldig(bedrag) || !geldig(entry)) return null;
  const aantal = bedrag / entry;
  const bijStop = geldig(stop) ? aantal * (stop - entry) : null;
  const bijDoel = geldig(doel) ? aantal * (doel - entry) : null;
  // Mutation note (no difference found): `bijStop !== null` of `bijDoel !== null` vervangen door true, of && door ||. null < 0 en null > 0 zijn allebei onwaar, dus de rest van de voorwaarde sluit null al uit. Tried: P13 met een ontbrekende stop en een ontbrekend doel.
  const rr = bijStop !== null && bijDoel !== null && bijStop < 0 && bijDoel > 0 ? bijDoel / -bijStop : null;
  return { bijStop, bijDoel, rr };
}

export interface Sluiting {
  // Geschat resultaat in dollars op de koers van nu. eToro sluit op zijn eigen koers en rekent kosten.
  resultaat: number;
  // Resultaat als percentage van de inleg.
  pct: number;
  // Wat er ongeveer terugkomt op je saldo: inleg plus resultaat.
  terug: number;
}

export function schatSluiting(invoer: {
  inleg: number;
  aantal: number;
  entry: number;
  prijs: number | undefined;
}): Sluiting | null {
  const { inleg, aantal, entry, prijs } = invoer;
  if (!geldig(inleg) || !geldig(aantal) || !geldig(entry) || !geldig(prijs)) return null;
  const resultaat = aantal * (prijs - entry);
  return { resultaat, pct: (resultaat / inleg) * 100, terug: inleg + resultaat };
}

// Een nette stapgrootte voor de -/+ knoppen en de grepen, ongeveer 0,25% van de prijs, afgerond op
// 1, 2 of 5 keer een macht van tien. Zo krijgt BTC stappen van $200 en PEPE stappen van een paar
// honderdmiljoensten, in plaats van één vaste $10 die voor de ene coin te grof en de andere te fijn is.
export function stapGrootte(prijs: number): number {
  if (!geldig(prijs)) return 0;
  const doel = prijs * 0.0025;
  const macht = Math.pow(10, Math.floor(Math.log10(doel)));
  for (const f of [1, 2, 5, 10]) {
    if (f * macht >= doel) return f * macht;
  }
  // Mutation note (no difference found): 10 * macht vervangen door 10 / macht. Onbereikbaar: de lus hierboven eindigt altijd bij f = 10, omdat macht <= doel < 10 * macht. Tried: P14 over stappen van 1, 2, 5 en 10.
  return 10 * macht;
}

// Rond een niveau af op het raster van de stap, zonder zwevende-komma-staartjes als 0.30000000000000004.
export function opStap(waarde: number, stap: number): number {
  if (!geldig(stap)) return waarde;
  const decimalen = Math.max(0, -Math.floor(Math.log10(stap)) + 1);
  return Number((Math.round(waarde / stap) * stap).toFixed(decimalen));
}

// Tekst voor een veld na slepen of een -/+ stap: afgerond op het raster van de halve stap, zonder
// staartje als 0.31292999965. Ligt de afgeronde waarde net buiten het bereik (de rand van eToro's
// grens is zelden een rond getal), dan een raster-tik terug naar binnen, zodat het veld nooit een
// stop toont die bepaalStop zou bijstellen.
export function alsVeldTekst(waarde: number, stap: number, bereik: Bereik | null): string {
  // Mutation note (no difference found): de isFinite-controle weggelaten. NaN en oneindig komen dan via toFixed en Number terug als NaN of oneindig, en zonderExponent geeft daar toch ''. Tried: P16 met NaN en oneindig.
  if (!isFinite(waarde)) return '';
  if (!geldig(stap)) return String(waarde);
  const decimalen = Math.max(0, -Math.floor(Math.log10(stap / 2)) + 1);
  const tik = Math.pow(10, -decimalen);
  let r = Number(waarde.toFixed(decimalen));
  if (bereik && r > bereik.max) r = Number((r - tik).toFixed(decimalen));
  if (bereik && r < bereik.min) r = Number((r + tik).toFixed(decimalen));
  return zonderExponent(r);
}

export interface Bereik {
  min: number;
  max: number;
}

export interface GreepBereik {
  // null = er is geen stop te kiezen die zowel eToro's grens als de koers van nu respecteert. De
  // greep staat dan stil; een getypt niveau gaat door bepaalStop zoals altijd.
  stop: Bereik | null;
  doel: Bereik | null;
}

// Hoe ver je de grepen mag slepen. Drie soorten grenzen:
// - de koers van nu: een stop hoort aan de verlieskant van de koers, een doel aan de winstkant,
//   met minstens één stap ruimte;
// - eToro's stop-loss-grens voor deze coin (minimaal en maximaal zoveel procent van de entry, met
//   `referentie` van die koers, want zo meet eToro bij het wijzigen). `referentie` is
//   dezelfde waarde die bepaalStop krijgt; zonder referentie blijft de entry de basis;
// - een optioneel `plafond`: de stop blijft minstens één stap daaronder. NiveausSheet
//   geeft in je echte account de aankoopprijs mee, want een stop daarboven is in echt nog niet gemeten.
// Zonder limiet (geen koppeling of een API-fout) verzinnen we geen eToro-grens; zonder live koers
// geen koersgrens. Alles binnen het bereik geeft bij bepaalStop 'ok', dus een greep kan nooit een
// stop opleveren die eToro weigert of die Kader zelf zou bijstellen.
export function greepBereik(invoer: {
  entry: number;
  live?: number;
  referentie?: number;
  plafond?: number;
  limiet: StopLossLimiet | null;
  stap: number;
}): GreepBereik {
  const { entry, live, referentie, plafond, limiet, stap } = invoer;
  if (!geldig(entry) || !geldig(stap)) return { stop: null, doel: null };
  const heeftLive = geldig(live);
  // Mutation note (no difference found): `limiet && limiet.bewerkbaar` vervangen door true. Een niet-bewerkbare limiet is hierboven al afgehandeld, dus hier is limiet null of bewerkbaar. Tried: P20 met bewerkbaar false.
  const eToroGrens = limiet && limiet.bewerkbaar ? limiet : null;

  let stop: Bereik | null;
  if (limiet && !limiet.bewerkbaar) {
    // eToro laat de stop voor deze coin niet zetten: niets te slepen.
    stop = null;
  } else {
    // Mutation note (no difference found): [Infinity] vervangen door []. Math.min van een lege lijst is Infinity. Tried: P19 zonder koers en zonder grens.
    const plafonds = [Infinity];
    const vloeren = [stap];
    if (heeftLive) plafonds.push(live - stap);
    if (geldig(plafond)) plafonds.push(plafond - stap);
    if (eToroGrens) {
      // Bij een lopende positie meet eToro de afstand vanaf de huidige koers (meting 1 okt 2026), en
      // bepaalStop krijgt in NiveausSheet die koers als referentie. Met referentie mag de greep dus
      // tot het minimum onder de koers, ook boven de entry: zo zet je winst vast. Zonder referentie
      // keurt bepaalStop elke stop op of boven de entry af, dus dan blijft de entry de basis.
      const basis = geldig(referentie) ? referentie : entry;
      const basisMarge = basis * 1e-9;
      plafonds.push(eToroGrens.minPct !== null ? basis * (1 - eToroGrens.minPct / 100) - basisMarge : basis - stap);
      if (eToroGrens.maxPct !== null) vloeren.push(basis * (1 - eToroGrens.maxPct / 100) + basisMarge);
    }
    const min = Math.max(...vloeren);
    const max = Math.min(...plafonds);
    // Zonder koers en zonder limiet is er geen plafond; de baan zelf begrenst het slepen dan.
    stop = min <= max ? { min, max } : null;
  }

  const doel: Bereik | null = { min: heeftLive ? live + stap : stap, max: Infinity };

  return { stop, doel };
}

export function klem(waarde: number, bereik: Bereik): number {
  return Math.min(bereik.max, Math.max(bereik.min, waarde));
}

// Snelknoppen in het koopvenster. "Max" laat ruimte voor dezelfde kostenmarge die de saldocheck in
// KooporderSheet hanteert, en rondt naar beneden af op centen: Max mag die check nooit laten falen.
export function maxBedrag(vrijSaldo: number, kostenmarge: number): number {
  if (!geldig(vrijSaldo) || !geldig(kostenmarge)) return 0;
  let max = Math.floor((vrijSaldo / kostenmarge) * 100) / 100;
  // Zwevende komma: 14 * 1.02 is 14.280000000000001, net boven een saldo van 14.28. Dan een cent
  // terug, tot de saldocheck in KooporderSheet (bedrag * marge > saldo) zeker niet afgaat.
  // Mutation note (no difference found): `max > 0` vervangen door true of `max >= 0`. Bij max = 0 is max * kostenmarge = 0 en vrijSaldo is hier altijd groter dan 0, dus de lus stopt toch. Tried: P22 met een saldo onder een cent.
  while (max > 0 && max * kostenmarge > vrijSaldo) max = Math.round((max - 0.01) * 100) / 100;
  return Math.max(0, max);
}

// Een niveau als tekst zonder exponent: String(0.0000005) is "5e-7", en wie daarin gaat typen
// krijgt van parseFloat iets heel anders terug. Tien significante cijfers, staartnullen weg.
export function zonderExponent(waarde: number): string {
  if (!isFinite(waarde)) return '';
  // Mutation note (no difference found): de nul-controle weggelaten. 0 geeft via toFixed(20) en het wegknippen van staartnullen ook '0'. Tried: P17 met 0.
  if (waarde === 0) return '0';
  const decimalen = Math.min(20, Math.max(0, 9 - Math.floor(Math.log10(Math.abs(waarde)))));
  const tekst = waarde.toFixed(decimalen);
  return tekst.includes('.') ? tekst.replace(/\.?0+$/, '') : tekst;
}

export function deelVanSaldo(vrijSaldo: number, deel: number, kostenmarge: number): number {
  if (!geldig(vrijSaldo) || !geldig(deel)) return 0;
  return Math.min(Math.floor(vrijSaldo * deel * 100) / 100, maxBedrag(vrijSaldo, kostenmarge));
}

// Het bedrag waarbij je bij de stop precies `risicoPct` procent van je kapitaal verliest:
// risico in dollars gedeeld door het verlies per ingelegde dollar. Afgerond naar beneden op centen,
// zodat het risico nooit boven het gekozen percentage uitkomt. Null zonder kapitaal of zonder
// stop onder de entry: dan valt er niets uit te rekenen en verzint Kader niets.
export function inlegVoorRisico(kapitaal: number, risicoPct: number, entry: number, stop: number): number | null {
  if (!geldig(kapitaal) || !geldig(risicoPct) || !geldig(entry) || !geldig(stop) || stop >= entry) return null;
  const verliesPerDollar = (entry - stop) / entry;
  return Math.floor(((kapitaal * risicoPct) / 100 / verliesPerDollar) * 100) / 100;
}
