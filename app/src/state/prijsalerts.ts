// Prijsalerts: "waarschuw me als BTC boven de 80.000 komt". Het enige stuk van Kader waar de
// gebruiker zelf het niveau kiest, alles anders komt uit de analyse.
//
// Twee dingen liggen hier bewust vast:
//
// 1. Een alert vuurt precies EEN keer. Daarna blijft hij staan met `afgegaanOp` erop, zodat je in
//    de lijst ziet dat het gebeurd is. Zonder die eenmaligheid zou een koers die rond je niveau
//    schommelt elke ronde opnieuw melden, en dat is precies de meldingenbom die de rest van de app
//    met suppressie en cooldowns probeert te voorkomen.
// 2. De richting wordt bij het AANMAKEN bepaald, uit de koers van dat moment, en daarna nooit meer.
//    Zet je een alert op 80.000 terwijl BTC op 75.000 staat, dan is dat "boven". Zou de richting
//    later opnieuw uit de koers afgeleid worden, dan draait hij om zodra de koers erlangs gaat en
//    vuurt de alert nooit.
//
// De prijzen hier zijn ALTIJD in dollars, net als alle marktdata. Het omrekenen naar de
// weergavevaluta gebeurt pas in de UI.
import { laadLijst, bewaarLijst, SLEUTELS } from '../storage/opslag';

export type AlertRichting = 'boven' | 'onder';

export interface Prijsalert {
  id: string;
  symbool: string;
  // Het gekozen niveau, in dollars.
  prijs: number;
  richting: AlertRichting;
  aangemaakt: number;
  // Epoch-ms van het moment dat hij afging, of afwezig zolang hij wacht.
  afgegaanOp?: number;
  // De koers op het moment van afgaan. Staat er los van `prijs`: een alert op 80.000 kan afgaan
  // op 80.412, en dat is wat je wil terugzien.
  afgegaanBij?: number;
}

// Meer dan dit is geen alertlijst meer maar een tweede portfolio, en elke ronde kost een
// prijsverzoek per coin. Wie er meer wil, moet er eerst een wissen.
export const MAX_ALERTS = 20;

/**
 * Welke richting hoort bij een gekozen niveau, gegeven de koers van dat moment.
 *
 * Precies op de koers telt als 'boven': dat is de kant die de gebruiker vrijwel altijd bedoelt
 * ("laat het me weten als hij dit haalt"), en een alert die per definitie meteen afgaat is nooit
 * de bedoeling.
 */
export function richtingVoor(niveau: number, huidigeKoers: number): AlertRichting {
  return niveau >= huidigeKoers ? 'boven' : 'onder';
}

/**
 * Is dit een bruikbaar niveau? Geen NaN, niet nul of negatief, en niet zo dicht op de koers dat
 * de alert bij de eerstvolgende tick al afgaat.
 */
export function niveauProbleem(niveau: number, huidigeKoers: number | null): string | null {
  if (!isFinite(niveau) || niveau <= 0) return 'Vul een prijs boven nul in.';
  if (huidigeKoers === null || huidigeKoers <= 0) return null;
  const afstandPct = Math.abs(niveau - huidigeKoers) / huidigeKoers * 100;
  if (afstandPct < 0.5) {
    return 'Dat ligt te dicht op de huidige koers, de melding zou vrijwel meteen afgaan. Kies een niveau dat minstens een half procent verderop ligt.';
  }
  return null;
}

/** Wacht deze alert nog op zijn niveau? */
export const wacht = (alert: Prijsalert): boolean => alert.afgegaanOp === undefined;

/**
 * Welke wachtende alerts zijn bij deze koersen geraakt?
 *
 * Puur, zodat de regel los te toetsen is. Een symbool dat niet in `prijzen` staat (koers niet
 * opgehaald) levert nooit een treffer op: geen koers is geen reden om iets te melden.
 */
export function geraakteAlerts(
  alerts: Prijsalert[],
  prijzen: Record<string, number>,
): { alert: Prijsalert; koers: number }[] {
  const geraakt: { alert: Prijsalert; koers: number }[] = [];
  for (const alert of alerts) {
    if (!wacht(alert)) continue;
    const koers = prijzen[alert.symbool];
    if (typeof koers !== 'number' || !isFinite(koers) || koers <= 0) continue;
    const raak = alert.richting === 'boven' ? koers >= alert.prijs : koers <= alert.prijs;
    if (raak) geraakt.push({ alert, koers });
  }
  return geraakt;
}

// ---------- Opslag ----------
//
// Een gewone lijst in AsyncStorage, net als het portfolio. Geen secure-store: een prijsniveau is
// geen geheim.

/** Leest de alerts en gooit weg wat niet meer als alert te lezen is. */
export async function laadAlerts(): Promise<Prijsalert[]> {
  const ruw = await laadLijst<Partial<Prijsalert>>(SLEUTELS.prijsalerts);
  const schoon: Prijsalert[] = [];
  for (const a of ruw) {
    if (typeof a.id !== 'string' || !a.id) continue;
    if (typeof a.symbool !== 'string' || !a.symbool) continue;
    if (typeof a.prijs !== 'number' || !isFinite(a.prijs) || a.prijs <= 0) continue;
    if (a.richting !== 'boven' && a.richting !== 'onder') continue;
    schoon.push({
      id: a.id,
      symbool: a.symbool.toUpperCase(),
      prijs: a.prijs,
      richting: a.richting,
      aangemaakt: typeof a.aangemaakt === 'number' ? a.aangemaakt : 0,
      ...(typeof a.afgegaanOp === 'number' ? { afgegaanOp: a.afgegaanOp } : {}),
      ...(typeof a.afgegaanBij === 'number' ? { afgegaanBij: a.afgegaanBij } : {}),
    });
  }
  return schoon;
}

export async function bewaarAlerts(alerts: Prijsalert[]): Promise<void> {
  await bewaarLijst(SLEUTELS.prijsalerts, alerts);
}

/** De symbolen waarvoor nog een koers opgehaald moet worden. Leeg = geen enkel verzoek nodig. */
export function wachtendeSymbolen(alerts: Prijsalert[]): string[] {
  return [...new Set(alerts.filter(wacht).map(a => a.symbool))];
}
