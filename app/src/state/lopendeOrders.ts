// Orders waarvan Kader niet weet of ze zijn doorgegaan.
//
// Het afbreken van een verzoek annuleert niets aan eToro's kant. Een timeout, een weggevallen
// verbinding of een 5xx betekent dus niet "mislukt", het betekent "onbekend". De enige veilige
// reactie is verzoenen: kijken of de positie verschijnt. Nooit opnieuw versturen, want dan koop je
// mogelijk twee keer.
//
// Dit bestand is bewust puur (geen netwerk, geen AsyncStorage), zodat de opruimregels los te
// draaien zijn met de tests in lopendeOrders.test.ts.
import { PortfolioTrade } from './portfolioTypes';
import { EtoroOmgeving } from '../engine/etoro';

export interface OnbekendeOrder {
  // Dezelfde id als de x-request-id waarmee de order de deur uitging.
  verzoekId: string;
  soort: 'koop' | 'verkoop' | 'niveaus';
  symbool: string;
  omgeving: EtoroOmgeving;
  bedragUsd?: number;
  // Bij verkoop en niveaus: welke positie het betrof.
  positionId?: number;
  // De eToro-positie-ID's die al open stonden toen dit verzoek uitging. Zonder deze lijst zou een
  // positie die je al had een onbevestigde koop in dezelfde coin "oplossen", en dan verdwijnt de
  // waarschuwing terwijl er mogelijk een tweede positie is bijgekomen.
  bekendePosities: number[];
  // epoch ms, het moment waarop het verzoek uitging.
  tijd: number;
}

// Na een kwartier zonder uitsluitsel houdt automatisch verzoenen op en vraagt de app de gebruiker
// om zelf te kijken. Langer wachten helpt niet: als de order gevuld was, stond hij er allang.
export const VERLOOPT_NA_MS = 15 * 60 * 1000;

// Is deze order opgelost door wat er nu in het portfolio staat?
function isOpgelost(order: OnbekendeOrder, trades: PortfolioTrade[]): boolean {
  if (order.soort === 'koop') {
    // Een koop is opgelost zodra er een open eToro-positie in dezelfde coin en omgeving staat die
    // er vóór het versturen nog niet was. Op positionId matchen kan niet: het orderantwoord geeft
    // een orderId, en de positie krijgt pas een positionId als de marktorder gevuld is. Vandaar de
    // vergelijking met bekendePosities in plaats van een directe match.
    return trades.some(t =>
      t.bron === 'etoro'
      && t.status === 'open'
      && t.symbool === order.symbool
      && (t.etoroOmgeving ?? 'real') === order.omgeving
      && t.etoroPositionID !== undefined
      // ?? [] omdat deze vorm via SLEUTELS.onbekendeOrders op schijf staat: een record dat vóór een
      // latere vormwijziging is weggeschreven mag geen TypeError geven midden in de verzoening.
      && !(order.bekendePosities ?? []).includes(t.etoroPositionID),
    );
  }

  // Verkoop: alleen oplossen op positief bewijs, namelijk dat diezelfde positie er nu als gesloten
  // staat. Bewust niet "de positie staat niet meer open", want dan lost een lijst die nog niet
  // geladen is of een sync die net faalde de order op zonder dat er iets bewezen is. Verdwijnt de
  // rij helemaal, dan verloopt de order na een kwartier en ziet de gebruiker de banner. Dat is de
  // goede kant om op te falen.
  if (order.soort === 'verkoop') {
    return trades.some(t => t.etoroPositionID === order.positionId
      && (t.etoroOmgeving ?? 'real') === order.omgeving && t.status !== 'open');
  }

  // Niveauwijziging: hier valt niets betrouwbaars aan af te lezen zonder de nieuwe waarden te
  // kennen, dus die laten we simpelweg verlopen. Geen order, geen dubbele aankoop, geen risico.
  return false;
}

export interface OpruimResultaat {
  // Nog onopgelost en nog binnen het kwartier: blijven proberen.
  open: OnbekendeOrder[];
  // Te lang onopgelost: de banner met "Opnieuw controleren" hoort hierbij.
  verlopen: OnbekendeOrder[];
}

// Opgeloste orders verdwijnen simpelweg uit beide lijsten.
export function ruimOnbekendeOrdersOp(
  orders: OnbekendeOrder[],
  trades: PortfolioTrade[],
  nu: number,
): OpruimResultaat {
  const open: OnbekendeOrder[] = [];
  const verlopen: OnbekendeOrder[] = [];

  for (const order of orders) {
    if (isOpgelost(order, trades)) continue;
    if (nu - order.tijd >= VERLOOPT_NA_MS) verlopen.push(order);
    else open.push(order);
  }

  return { open, verlopen };
}

// Nederlandse tekst voor de banner. Neutraal: we weten het niet, dus we beweren niets.
export function omschrijfOnbekendeOrder(order: OnbekendeOrder): string {
  const tijd = new Date(order.tijd).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
  if (order.soort === 'koop') {
    const bedrag = order.bedragUsd ? ` voor $${order.bedragUsd}` : '';
    return `Je koop${bedrag} in ${order.symbool} van ${tijd} is niet bevestigd.`;
  }
  if (order.soort === 'verkoop') return `Je verkoop van ${order.symbool} van ${tijd} is niet bevestigd.`;
  return `De wijziging van je stop-loss of doel voor ${order.symbool} van ${tijd} is niet bevestigd.`;
}
