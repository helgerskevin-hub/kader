// Je portfoliowaarde per dag, voor de grafiek bovenin Historie.
//
// Twee bronnen, en de echte gaat altijd voor:
//
//   1. Momentopnames. Elke keer dat de portfoliokaart een volledig totaal kent (eToro-saldo plus
//      alle posities met een live koers), bewaart Kader dat bedrag voor die kalenderdag. Dat is
//      exact wat eToro als equity toont, maar het bestaat pas vanaf de dag dat deze versie draait.
//   2. Terugrekenen. Voor de dagen daarvoor gaan we uit van de waarde op een bekend moment en
//      halen we eraf wat je portfolio sindsdien heeft verdiend of verloren: het gerealiseerde
//      resultaat van wat je in de tussentijd sloot, plus hoeveel de posities van toen bewogen.
//      Stortingen en opnames kent Kader niet, dus die zitten er niet in. De grafiek zegt dat erbij.
//
// Puur rekenwerk zonder React of opslag, zodat de tests in portfolioWaarde.test.ts in Node draaien.
import { PortfolioTrade } from './portfolioTypes';
import { resultaatVan } from './statistieken';
import { KoersPunt, koersOp } from './periodeResultaat';

const DAG_MS = 24 * 60 * 60 * 1000;
// Hoe ver de grafiek terugkijkt. Gelijk aan de langste periode in Historie (1J) en binnen de
// ~400 dagcandles die useResultaatHistorie per coin bewaart.
export const WAARDE_DAGEN = 365;
// Bovengrens op het aantal bewaarde momentopnames per omgeving: ruim een jaar.
export const MAX_MOMENTOPNAMES = 400;

export interface Momentopname {
  dag: string;    // lokale kalenderdag, 'JJJJ-MM-DD'
  tijd: number;   // epoch ms van de opname
  waarde: number; // totaal in dollars
}

export interface WaardePunt {
  tijd: number;
  waarde: number;
  // true = teruggerekend uit je trades, false = een echte momentopname of de waarde van nu.
  berekend: boolean;
}

export function dagSleutel(tijd: number): string {
  const d = new Date(tijd);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

// Zet de opname van vandaag in de lijst: één per kalenderdag, de laatste van de dag wint.
export function metMomentopname(lijst: Momentopname[], tijd: number, waarde: number): Momentopname[] {
  const dag = dagSleutel(tijd);
  const zonder = lijst.filter(m => m.dag !== dag);
  return [...zonder, { dag, tijd, waarde }]
    .sort((a, b) => a.tijd - b.tijd)
    .slice(-MAX_MOMENTOPNAMES);
}

// Wat je portfolio tot en met dit moment heeft opgeleverd: alles wat vóór `tijd` sloot, plus de
// koersbeweging van wat er op `tijd` open stond. Null als een open positie geen koers heeft, want
// dan zou de waarde van die dag stilzwijgend een gat bevatten.
export function resultaatOp(
  trades: PortfolioTrade[],
  koers: (symbool: string) => number | null,
  tijd: number,
): number | null {
  let som = 0;
  for (const t of trades) {
    // Mutation note (open survivor): `t.status !== 'open'` vervangen door true. Het verschilt alleen voor een open trade met een slotTijd, en voor zover te zien zet de app slotTijd alleen op gesloten trades; er is geen regel voor wat Kader met zo een trade moet doen.
    const gesloten = t.status !== 'open' && typeof t.slotTijd === 'number';
    if (gesloten && t.slotTijd! <= tijd) {
      som += resultaatVan(t) ?? 0;
      continue;
    }
    // Zonder openingstijd valt niet te zeggen of de positie er toen al was; zonder aantal valt
    // hij niet te waarderen. Die blijven buiten de berekening.
    if (typeof t.openTijd !== 'number' || t.openTijd > tijd) continue;
    if (t.status !== 'open' && !gesloten) continue;
    if (typeof t.aantalCoins !== 'number' || t.aantalCoins <= 0) continue;
    const k = koers(t.symbool);
    if (k === null) return null;
    som += (k - t.entryPrijs) * t.aantalCoins;
  }
  return som;
}

// Einde van de lokale kalenderdag, of `nu` voor vandaag.
function eindeVanDag(tijd: number): number {
  const d = new Date(tijd);
  d.setHours(23, 59, 59, 999);
  return d.getTime();
}

// Einde van de dag vóór de dag van `tijd`. Telt kalenderdagen, geen 24 uur: op een dag met
// zomer- of wintertijd duurt een dag 23 of 25 uur.
function eindeVorigeDag(tijd: number): number {
  const d = new Date(tijd);
  d.setDate(d.getDate() - 1);
  return eindeVanDag(d.getTime());
}

export interface WaardeInvoer {
  trades: PortfolioTrade[];
  koersen: Record<string, KoersPunt[]>;
  livePrijzen: Record<string, number>;
  momentopnames: Momentopname[];
  nu: number;
  // Het totaal van nu, zoals de portfoliokaart het toont. Null zonder eToro-saldo.
  waardeNu: number | null;
}

// De reeks, oudste eerst. Loopt van vandaag terug: elke dag zonder momentopname wordt afgeleid van
// het dichtstbijzijnde bekende punt erna, zodat een gat in je opnames de lijn niet laat verspringen.
export function berekenWaardeReeks(inv: WaardeInvoer): WaardePunt[] {
  const { trades, koersen, livePrijzen, momentopnames, nu, waardeNu } = inv;
  const perDag = new Map(momentopnames.map(m => [m.dag, m]));

  const live = (s: string) => (typeof livePrijzen[s] === 'number' ? livePrijzen[s] : null);
  const opDag = (tijd: number) => (s: string) => koersOp(koersen[s], tijd);

  const punten: WaardePunt[] = [];
  let anker: { waarde: number; resultaat: number } | null = null;

  if (waardeNu !== null) {
    const r = resultaatOp(trades, live, nu);
    punten.push({ tijd: nu, waarde: waardeNu, berekend: false });
    if (r !== null) anker = { waarde: waardeNu, resultaat: r };
  }

  const oudsteOpen = trades.reduce((min, t) => (typeof t.openTijd === 'number' ? Math.min(min, t.openTijd) : min), nu);
  const oudsteOpname = momentopnames.length > 0 ? momentopnames[0].tijd : nu;
  const begin = Math.max(Math.min(oudsteOpen, oudsteOpname), nu - WAARDE_DAGEN * DAG_MS);

  // Gisteren en verder terug. Vandaag is hierboven al gedaan met de live waarde; zonder live waarde
  // telt de opname van vandaag als eerste punt.
  // Mutation note (open survivor): `dag >= begin - DAG_MS` vervangen door `>`. Het verschilt alleen als een dageinde precies op `begin - DAG_MS` valt, dus als het begin (de oudste opname of trade, of de grens van WAARDE_DAGEN) precies om 23:59:59.999 valt; de extra dag vóór het oudste punt is dan weg.
  for (let dag = waardeNu !== null ? eindeVorigeDag(nu) : eindeVanDag(nu); dag >= begin - DAG_MS; dag = eindeVorigeDag(dag)) {
    const tijd = Math.min(dag, nu);
    const opname = perDag.get(dagSleutel(tijd));
    const r = resultaatOp(trades, opDag(tijd), tijd);
    if (opname) {
      punten.push({ tijd: opname.tijd, waarde: opname.waarde, berekend: false });
      if (r !== null) anker = { waarde: opname.waarde, resultaat: r };
      continue;
    }
    if (anker === null || r === null) continue;
    punten.push({ tijd, waarde: anker.waarde - (anker.resultaat - r), berekend: true });
  }

  return punten.reverse();
}
