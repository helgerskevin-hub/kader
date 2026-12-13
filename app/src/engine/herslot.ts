// Wanneer de app weer op slot gaat en in welke stand hij start, puur: geen React, geen opslag, geen
// native klok. De provider levert de klokmetingen (KlokStand) en de gelezen kluis.
import {
  KlokStand,
  LeesUitkomst,
  PinRecord,
  SlotStatus,
  SlotTermijn,
  TERMIJN_MS,
} from '../state/vergrendelTypes';

export interface HervergrendelInvoer {
  termijn: SlotTermijn;
  // Klokmeting op het moment dat de app naar de achtergrond ging. null: onbekend (bijvoorbeeld de
  // AppState-gebeurtenis ging verloren); dan vergrendelen we, want falen moet de veilige kant op.
  achtergrondSinds: KlokStand | null;
  // Klokmeting nu, bij terugkomst.
  nu: KlokStand;
}

// Moet de app bij terugkomst op slot? 'direct' altijd. Anders als de tijd op de achtergrond de
// termijn haalt. Zijn beide metingen monotoon, dan beslist altijd het monotone verschil (een
// teruggezette wandklok verkort de wachttijd dan niet). Bij een onbekende teller (-1) kan een
// herstart onopgemerkt zijn: dan telt het grootste van het monotone en het wandverschil, en een
// teruggezette wandklok geldt als knoeien. Verschillende bekende tellers: opnieuw opgestart,
// vergrendelen. Zonder monotone bron telt de wandklok. Alles wat niet eindig of negatief is telt
// als "verstreken": liever een keer te veel een pincode dan te weinig. Een vooruitgezette wandklok
// kan alleen leiden tot vaker vergrendelen, nooit tot minder.
export function moetHervergrendelen({ termijn, achtergrondSinds, nu }: HervergrendelInvoer): boolean {
  const termijnMs = TERMIJN_MS[termijn];
  if (termijnMs === undefined) return true; // onbekende termijn: veilig
  if (termijnMs === 0) return true;
  if (!achtergrondSinds) return true;
  const metingen = [nu.monotoon, nu.wand, nu.bootTeller, achtergrondSinds.monotoon, achtergrondSinds.wand, achtergrondSinds.bootTeller];
  if (!metingen.every((n) => typeof n === 'number' && Number.isFinite(n))) return true;

  const wandVerschil = nu.wand - achtergrondSinds.wand;
  let verstreken: number;
  if (nu.bron === 'monotoon' && achtergrondSinds.bron === 'monotoon') {
    const monoVerschil = nu.monotoon - achtergrondSinds.monotoon;
    if (monoVerschil < 0) return true; // de monotone klok liep terug: opnieuw opgestart
    if (nu.bootTeller !== -1 && achtergrondSinds.bootTeller !== -1) {
      if (nu.bootTeller !== achtergrondSinds.bootTeller) return true; // opnieuw opgestart
      verstreken = monoVerschil;
    } else {
      if (wandVerschil < 0) return true;
      verstreken = Math.max(monoVerschil, wandVerschil);
    }
  } else {
    verstreken = wandVerschil;
  }
  if (!Number.isFinite(verstreken) || verstreken < 0) return true;
  return verstreken >= termijnMs;
}

export interface SlotStatusInvoer {
  // Uitkomst van het lezen van het pincode-record uit de kluis.
  pinRecord: LeesUitkomst<PinRecord>;
  etoroGekoppeld: boolean;
  // true bij het opstarten van de app (en bij "opnieuw proberen" na een kluisfout): een aanwezige
  // pincode betekent dan vergrendeld. false (bijvoorbeeld net na het instellen van een pincode of
  // een herbepaling terwijl de app al open was): dan blijft de app open.
  koudeStart: boolean;
  // De hint SLEUTELS.slotIngesteld (AsyncStorage): is er ooit een pincode ingesteld? Alleen nodig
  // om bij een kluisfout te beslissen; zonder pincode en zonder koppeling valt er niets te beschermen.
  hintIngesteld: boolean;
}

export interface SlotStatusUitkomst {
  status: SlotStatus;
  // Alleen true als de kluis niet leesbaar was; hoort bij status 'vergrendeld'.
  kluisfout: boolean;
}

// De beginstatus. Een kluisfout is niet "geen pincode": dat zou het slot openzetten. De enige
// uitzondering is dat er nooit een pincode was (hint staat uit) en er ook geen eToro-koppeling is:
// dan is er niets te beschermen en wordt het 'open'. In elk ander geval van een kluisfout is het
// 'vergrendeld' met kluisfout = true, ook zonder koude start.
// Geen record terwijl de hint aan staat, is ook een kluisfout: een legitiem uitzetten zet eerst de
// hint uit en wist pas daarna het record, dus dit hoort niet voor te komen. Een record dat zomaar
// weg is, mag het slot niet openen; herstel via het schermslot blijft de uitweg.
export function bepaalSlotStatus({
  pinRecord,
  etoroGekoppeld,
  koudeStart,
  hintIngesteld,
}: SlotStatusInvoer): SlotStatusUitkomst {
  if (pinRecord.soort === 'kluisfout') {
    if (!hintIngesteld && !etoroGekoppeld) return { status: 'open', kluisfout: false };
    return { status: 'vergrendeld', kluisfout: true };
  }
  if (pinRecord.soort === 'ja') {
    return { status: koudeStart ? 'vergrendeld' : 'open', kluisfout: false };
  }
  if (hintIngesteld) return { status: 'vergrendeld', kluisfout: true };
  // Geen pincode: bij een eToro-koppeling is het slot verplicht (migratie), anders is er niets te slotten.
  return { status: etoroGekoppeld ? 'setupVerplicht' : 'open', kluisfout: false };
}

// Mag het slot uit? Niet zolang er een eToro-koppeling is.
export function magSlotUit(etoroGekoppeld: boolean): boolean {
  return !etoroGekoppeld;
}
