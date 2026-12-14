import { PortfolioTrade } from '../state/portfolioTypes';
import { werkAfbouwGemeldBij } from '../state/afbouw';
import { laadMandjeSymbolen } from '../state/naloopBoek';
import { laadLijst, bewaarLijst, laadObject, bewaarObject, laadTekst, bewaarTekst, SLEUTELS } from '../storage/opslag';
import { haalData, haalLaatstePrijzen } from '../engine/marketData';
import { scoorCandles, analyseerMarkt } from '../engine/analyzer';
import { macd } from '../engine/indicators';
import { stuurTradeMelding } from './meldingen';
import { bewaarAlerts, geraakteAlerts, laadAlerts, wachtendeSymbolen } from '../state/prijsalerts';
import { meldingenAan } from '../state/meldingVoorkeur';
import {
  type Melding, type MeldingLogEntry,
  leesTijdstip, cooldownLoopt, scanMag, leesSuppressie, teVersturen, snoei, levendeSleutels,
  verhuisAfbouwSuppressie, verwerkVerstuurd, openTeBeoordelen, tradeTeBeoordelen, mandjeTeBeoordelen,
  stopMelding, mandjeMelding, koopMeldingen, afbouwMeldingen, bundel, updatesTitel, alertsTitel,
  alertMeldingen, markeerAfgegaan, nieuwLog, schoonLog,
} from '../state/tradeBeslissing';

// De beslislogica (welke melding, wanneer, met welke tekst) staat puur in state/tradeBeslissing.ts.
// Dit bestand haalt de data op, roept die functies aan en doet de bijwerkingen: opslaan, versturen
// en loggen.
export type { Melding, MeldingLogEntry } from '../state/tradeBeslissing';

// Leest een epoch-ms uit de opslag; een corrupte waarde telt als "lang geleden" (zie leesTijdstip).
async function laadTijdstip(sleutel: string): Promise<number> {
  return leesTijdstip(await laadTekst(sleutel, '0'));
}

/**
 * Leest het meldingenlog uit de opslag en schoont het doel per regel op.
 *
 * Bestaat zodat de UI niet zelf hoeft te weten dat oude regels geen doel hebben en dat een
 * opgeslagen doel van een vorige app-versie niet meer hoeft te kloppen: leesDoel geeft dan null
 * en de regel is gewoon niet aantikbaar, in plaats van dat een tik nergens op uitkomt.
 */
export async function laadMeldingLog(): Promise<MeldingLogEntry[]> {
  return schoonLog(await laadLijst<MeldingLogEntry & { doel?: unknown }>(SLEUTELS.meldingLog));
}

// Bewaart verstuurde meldingen lokaal, zodat een melding die uit de notificatiebalk is verdwenen
// (of nooit doorkwam terwijl de telefoon vergrendeld was) terug te lezen is in de app. De dagelijkse
// 09:00-herinnering loopt hier niet doorheen: die levert het OS zelf af zonder dat er app-code
// draait, en heeft toch geen trade-context om te loggen. Geëxporteerd voor de sluitingsmeldingen
// in sluitingen.ts, zodat er één log en één maximum blijft.
export async function loggeMeldingen(meldingen: Melding[], nu: number): Promise<void> {
  const bestaand = await laadLijst<MeldingLogEntry>(SLEUTELS.meldingLog);
  await bewaarLijst(SLEUTELS.meldingLog, nieuwLog(meldingen, bestaand, nu));
}

// Beoordeelt één open trade op verse candles. Retourneert de meldingen die op grond van de markt
// terecht zijn; de suppressie beslist daarna pas of ze ook echt verstuurd worden.
async function beoordeelTrade(trade: PortfolioTrade, mandje: Set<string>): Promise<Melding[]> {
  if (mandje.has(trade.symbool)) return beoordeelMandjeTrade(trade);
  if (!tradeTeBeoordelen(trade)) return [];

  const data = await haalData(trade.symbool);
  if (!data) return [];

  // minRR: 0 omdat de R/R-filter hier niet hoort: deze trade lóópt al, we willen alleen weten wat
  // de verse niveaus en het momentum nu zeggen. Met de standaardfilter zou scoorCandles null geven
  // zodra de actuele R/R onder de 2 zakt en zwegen we juist als er iets te melden valt.
  const vers = scoorCandles(trade.symbool, data.candles, data.bron, { minRR: 0 });
  if (!vers) return [];

  const { histogram } = macd(data.candles.map(c => c.close));
  return stopMelding(trade, { koers: vers.prijs, atr: vers.atr, histogram });
}

// Een positie in een coin uit het Kader-mandje, zie mandjeMelding. De suppressie van zes uur houdt
// de melding op hoogstens een paar keer per dag, en in de praktijk verandert het niveau maar één
// keer per dagslot.
async function beoordeelMandjeTrade(trade: PortfolioTrade): Promise<Melding[]> {
  if (!mandjeTeBeoordelen(trade)) return [];
  const data = await haalData(trade.symbool);
  if (!data) return [];
  return mandjeMelding(trade, data, Date.now());
}

// Eén marktronde: haalt de scan één keer op en leidt daar alle marktbrede meldingen uit af. Bewust
// gebundeld en niet drie losse functies, want elke scan is het hele universum aan requests.
//
// De koopsignalen leunen op analyseerMarkt en niet op een eigen scan, zodat de marktklimaat-poort
// er al op zit: in een ongunstig klimaat zwijgen ze vanzelf, net als het Marktscherm. De lat is high
// conviction, de sterkste bucket uit de backtest.
//
// `afbouwGemeld` zijn de trade-id's waarvoor "winst beschermen" al gemeld is: die worden niet eens
// als kandidaat voorgesteld, anders eet een melding die toch niet uitgaat de uur-cooldown op of
// duikt hij op in een bundel. Een overgeslagen of mislukte scan geeft een lege lijst `hersteld`,
// dus telt nooit als herstel.
async function beoordeelMarkt(
  open: PortfolioTrade[],
  nu: number,
  afbouwGemeld: ReadonlySet<string>,
): Promise<{ meldingen: Melding[]; hersteld: string[] }> {
  const laatst = await laadTijdstip(SLEUTELS.laatsteSterkeKoopScan);
  if (!scanMag(nu, laatst)) return { meldingen: [], hersteld: [] };
  // Claimen vóór de scan, niet erna: een mislukte scan brandt het venster op, maar zo kan een
  // tweede aanroeper er niet naast gaan draaien.
  await bewaarTekst(SLEUTELS.laatsteSterkeKoopScan, String(nu));

  const { trades, alle, klimaat } = await analyseerMarkt({ topN: 10 });
  const meldingen = koopMeldingen(trades, open);

  if (!klimaat) return { meldingen, hersteld: [] };

  // De scan levert voor elke coin een verse koers en EMA50/ATR, dus het afbouwadvies over de open
  // posities kost hier geen enkel extra verzoek. De achtergrondtaak heeft ook geen andere prijsbron:
  // die draait buiten de React-tree en kan niet bij de live prijzen in PortfolioProvider.
  const afbouw = afbouwMeldingen(open, alle, klimaat.klimaat, afbouwGemeld);

  // De klimaatstand blijft bewaard, ook nu de omslagmelding weg is. Het veld zwakGemeld hoorde bij
  // de vervallen portefeuillemelding en staat er alleen nog voor de vorm.
  await bewaarObject(SLEUTELS.laatsteKlimaat, { klimaat: klimaat.klimaat, zwakGemeld: 0 });

  return { meldingen: [...meldingen, ...afbouw.meldingen], hersteld: afbouw.hersteld };
}

/**
 * Checkt de zelf ingestelde prijsalerts en meldt wat geraakt is.
 *
 * Staat bewust LOS van checkOpenTrades en dus buiten de uur-cooldown daar. Reden: die cooldown
 * hoort bij meldingen die Kader zelf bedenkt, en die mogen best een uur wachten. Een prijsalert is
 * het omgekeerde: de gebruiker heeft zelf een niveau gekozen en wil het op dat moment weten. De rem
 * zit hier ingebouwd doordat elke alert precies één keer afgaat, dus er kan per alert nooit meer
 * dan één melding uit komen.
 *
 * Kost alleen verzoeken als er echt iets te wachten staat: een ticker-call per coin met een
 * wachtende alert, en nul als de lijst leeg is.
 *
 * @returns Het aantal afgegane alerts.
 */
export async function checkPrijsalerts(): Promise<number> {
  if (!await meldingenAan()) return 0;
  const alerts = await laadAlerts();
  const symbolen = wachtendeSymbolen(alerts);
  if (symbolen.length === 0) return 0;

  const prijzen = await haalLaatstePrijzen(symbolen);
  const geraakt = geraakteAlerts(alerts, prijzen);
  const meldingen = alertMeldingen(geraakt);
  const uit = bundel(meldingen, alertsTitel);
  if (!uit) return 0;

  const nu = Date.now();
  // Eerst sturen, dan pas wegschrijven dat hij af is. Andersom zou een app-kill tussen die twee in
  // de alert stilletjes opeten en dan mis je het niveau waar je op wachtte. Nu is het ergste geval
  // dezelfde melding nog een keer, en dat is bij een alert die je zelf zette het minst erge.
  if (!await stuurTradeMelding(uit.titel, uit.tekst, uit.doel)) return 0;

  await bewaarAlerts(markeerAfgegaan(alerts, geraakt, nu));
  await loggeMeldingen(meldingen, nu);

  return meldingen.length;
}

/**
 * Checkt de open trades en stuurt waar nodig één gebundelde melding. Wordt aangeroepen door de
 * achtergrondtaak en, wat vaker maar afgeknepen, door de prijs-poll op de voorgrond. Beide delen
 * dezelfde suppressie-state en dezelfde cooldown, zodat dezelfde melding niet twee keer binnenkomt
 * en er hooguit één melding per uur uitgaat.
 *
 * @param opties.trades De open trades. De voorgrond geeft de lijst uit het geheugen mee; de
 *   achtergrondtaak draait buiten de React-tree en laat 'm hier uit AsyncStorage laden.
 * @returns Het aantal verstuurde meldingen.
 */
export async function checkOpenTrades(opties?: { trades?: PortfolioTrade[] }): Promise<number> {
  // Bovenaan, vóór de cooldown-claim: staan de meldingen uit, dan hoeft er ook niets geclaimd of
  // opgehaald te worden.
  if (!await meldingenAan()) return 0;
  const nu = Date.now();

  // De rem staat bewust vóór alles: binnen het uur mag er toch niets gestuurd worden, dus dan
  // hoeven we ook geen candles of marktscan op te halen.
  const laatsteMelding = await laadTijdstip(SLEUTELS.laatsteMelding);
  if (cooldownLoopt(nu, laatsteMelding)) return 0;
  // Claimen vóór het werk, niet erna: anders kunnen de voorgrond-poll en de achtergrondtaak elkaar
  // overlappen en allebei de gate hierboven passeren voordat de een klaar is met versturen. Blijkt
  // er niets te versturen, dan zetten we de claim aan het eind terug (zie verstuurd === 0 hieronder).
  await bewaarTekst(SLEUTELS.laatsteMelding, String(nu));

  const alle = opties?.trades ?? await laadLijst<PortfolioTrade>(SLEUTELS.portfolio);
  // Zonder deze filter kreeg de gebruiker vanuit de achtergrond nog "momentum vlakt af" over een
  // positie die eToro al gesloten heeft.
  const gesloten = new Set(await laadLijst<number | string>(SLEUTELS.gemeldeSluitingen));
  const open = openTeBeoordelen(alle, gesloten);

  const verhuisd = verhuisAfbouwSuppressie(
    leesSuppressie(await laadObject<Record<string, unknown>>(SLEUTELS.meldingSuppressie)),
    (await laadLijst<string>(SLEUTELS.afbouwGemeld)).map(String),
  );
  const state = verhuisd.state;
  const afbouwGemeld = verhuisd.afbouwGemeld;

  const kandidaten: Melding[] = [];
  let hersteld: string[] = [];
  const mandje = await laadMandjeSymbolen();
  for (const trade of open) {
    try {
      kandidaten.push(...await beoordeelTrade(trade, mandje));
    } catch {
      // Eén coin die geen data geeft mag de rest van de ronde niet meeslepen.
    }
  }

  try {
    const markt = await beoordeelMarkt(open, nu, afbouwGemeld);
    kandidaten.push(...markt.meldingen);
    hersteld = markt.hersteld;
  } catch {
    // Een mislukte marktscan is geen reden om de trade-meldingen hierboven te laten vallen.
  }

  // Alles wat de suppressie doorlaat gaat mee in één melding. Er staat bewust geen plafond meer op:
  // dat knipte de lijst af zonder de rest weg te gooien, dus kandidaat vier en verder waren de
  // volgende ronde nog steeds niet gesuppresseerd en kwamen vijf minuten later alsnog binnen, met
  // exact dezelfde gebundelde titel. Dat was de "dubbele" meldingen. De bundeling voorkomt de
  // waslijst al en de cooldown hierboven begrenst de frequentie.
  const versturen = teVersturen(kandidaten, state, nu);

  let verstuurd = 0;
  let afbouwVerstuurd: string[] = [];
  let bijgewerkt = state;
  // Eén gebundelde melding in plaats van een stapel losse: dat voorkomt de waslijst en blijft ook
  // zonder native Android-groepering (expo-notifications biedt geen groupKey-optie) rustig.
  const uit = bundel(versturen, updatesTitel);
  if (uit && await stuurTradeMelding(uit.titel, uit.tekst, uit.doel)) {
    ({ state: bijgewerkt, afbouwVerstuurd } = verwerkVerstuurd(state, versturen, nu));
    verstuurd = versturen.length;
    // Direct bewaren, vóór het loggen: een verstuurde melding moet als verstuurd onthouden zijn
    // (afbouw-gemeldlijst en suppressie), wat het loggen daarna ook doet (TB18).
    await bewaarLijst(SLEUTELS.afbouwGemeld, werkAfbouwGemeldBij(afbouwGemeld, alle, [], afbouwVerstuurd));
    await bewaarObject(SLEUTELS.meldingSuppressie, snoei(bijgewerkt, levendeSleutels(open), nu));
    // Het log is niet essentieel: een fout hier mag de rest van de ronde (claim, snoei) niet breken.
    try {
      await loggeMeldingen(versturen, nu);
    } catch (fout) {
      console.warn('Meldingenlog bijwerken mislukt', fout);
    }
  }

  // Niets verstuurd (geen kandidaten of het versturen mislukte): de claim hierboven was voorbarig,
  // teruggezet zodat een lege ronde het uur niet opbrandt en een echte melding niet tot 55 minuten
  // later hoeft te wachten op de volgende voorgrond-poll.
  if (verstuurd === 0) {
    await bewaarTekst(SLEUTELS.laatsteMelding, String(laatsteMelding));
  }

  // Ook bewaard als er niets verstuurd is: een herstel of een gesloten trade moet er hoe dan ook
  // uit, anders blijft een trade na herstel voor altijd stil.
  await bewaarLijst(
    SLEUTELS.afbouwGemeld,
    werkAfbouwGemeldBij(afbouwGemeld, alle, hersteld, afbouwVerstuurd),
  );

  await bewaarObject(SLEUTELS.meldingSuppressie, snoei(bijgewerkt, levendeSleutels(open), nu));

  return verstuurd;
}
