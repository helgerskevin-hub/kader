// Waarom is een positie gesloten, en is een niveau geraakt? Twee kleine beslissingen die de
// sluitingsmeldingen (notifications/sluitingen.ts) nodig hebben.
//
// Bewust puur (geen React Native, geen AsyncStorage, geen netwerk), net als lopendeOrders.ts, zodat
// de regels los te draaien zijn met de tests in sluitReden.test.ts.
import { PortfolioTrade } from './portfolioTypes';

export type SluitReden = 'stop' | 'doel' | 'handmatig';

// Een procent speling bij het herkennen van een sluiting door eToro. eToro sluit op zijn eigen
// koers, niet exact op het niveau: een stop die in een snelle daling geraakt wordt vult vaak een
// stuk verder (slippage), en een doel kan net iets eronder gevuld zijn door de spread. Zonder deze
// speling zou een echte stop-loss als "handmatig gesloten" lezen en bleef de melding weg.
const SPELING = 0.01;

/**
 * Bepaalt of een gesloten positie door de stop-loss, door het doel of handmatig gesloten is.
 *
 * Voorbij de stop telt altijd als stop, hoe ver ook: dat is precies wat slippage doet. Aan de kant
 * van het doel idem. Een niveau van 0 (of ontbrekend) telt niet mee, want dan stond er niets.
 * Kunnen beide kloppen (alleen bij rare data, bijvoorbeeld een stop en doel vlak bij elkaar), dan
 * wint het niveau dat het dichtst bij de exitkoers ligt.
 */
export function bepaalSluitReden(trade: PortfolioTrade, exitPrijs: number): SluitReden {
  if (!Number.isFinite(exitPrijs) || exitPrijs <= 0) return 'handmatig';
  const stop = trade.stopLoss > 0 ? trade.stopLoss : 0;
  const doel = trade.takeProfit > 0 ? trade.takeProfit : 0;

  // De stop ligt onder de entry, dus alles tot net boven de stop is "stop geraakt".
  const stopGeraakt = stop > 0 && exitPrijs <= stop * (1 + SPELING);
  const doelGeraakt = doel > 0 && exitPrijs >= doel * (1 - SPELING);

  if (stopGeraakt && doelGeraakt) {
    return Math.abs(exitPrijs - stop) <= Math.abs(exitPrijs - doel) ? 'stop' : 'doel';
  }
  if (stopGeraakt) return 'stop';
  if (doelGeraakt) return 'doel';
  return 'handmatig';
}

/**
 * De reden voor een positie die eToro sloot, met twee bronnen voor de niveaus.
 *
 * Eerst eToro's eigen stop en doel uit de historieregel: dat zijn de niveaus die op het moment van
 * sluiten echt bij eToro stonden, en dus wat eToro heeft uitgevoerd. De lokale niveaus kunnen
 * achterlopen (stop op eToro verschoven, niet in Kader). Staat er bij eToro niets (0) of past de
 * exit daar niet bij, dan de lokale niveaus: die zijn de niveaus die de gebruiker kent, en
 * bijvoorbeeld bij een oude historieregel zonder stopLossRate de enige die er zijn.
 */
export function bepaalEtoroSluitReden(lokaal: PortfolioTrade, uitEtoro: PortfolioTrade, exitPrijs: number): SluitReden {
  const volgensEtoro = bepaalSluitReden(
    { ...lokaal, stopLoss: uitEtoro.stopLoss, takeProfit: uitEtoro.takeProfit },
    exitPrijs,
  );
  return volgensEtoro !== 'handmatig' ? volgensEtoro : bepaalSluitReden(lokaal, exitPrijs);
}

/**
 * Staat de koers op of voorbij de stop of het doel van deze trade? Zonder speling: dit is voor
 * handmatige trades, waar Kader alleen de live koers kent en niemand iets gesloten heeft. Een
 * procent speling zou hier "je stop is geraakt" melden terwijl hij er nog boven staat.
 */
export function niveauGeraakt(trade: PortfolioTrade, koers: number): 'stop' | 'doel' | null {
  if (!Number.isFinite(koers) || koers <= 0) return null;
  if (trade.stopLoss > 0 && koers <= trade.stopLoss) return 'stop';
  if (trade.takeProfit > 0 && koers >= trade.takeProfit) return 'doel';
  return null;
}
