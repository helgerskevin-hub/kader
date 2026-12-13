// Rekenwerk achter de candle-weergave van de prijsgrafiek. Apart van PrijsGrafiek.tsx omdat dat
// bestand react-native binnentrekt en niet in Node draait; dit bestand wel, met de tests in kaarsen.test.ts
// onderaan.
//
// Twee vragen: heeft deze reeks echte candles, en hoeveel candles passen er in de breedte?
import { Candle } from './types';

// Heeft deze reeks echte open, hoog, laag en slot? De CoinGecko-fallback (/market_chart) geeft
// één prijs per punt en vult alle vier met dezelfde waarde. Daar candles van tekenen levert een
// rij streepjes op die doen alsof er een spreiding is. Dan liever de lijn.
export function heeftEchteOhlc(candles: Candle[]): boolean {
  if (candles.length < 2) return false;
  const allesGeldig = candles.every(c =>
    Number.isFinite(c.open) && Number.isFinite(c.high) && Number.isFinite(c.low) && Number.isFinite(c.close));
  return allesGeldig && candles.some(c => c.high > c.low);
}

// Voegt opeenvolgende candles samen tot hooguit `maxAantal`: open van de eerste, hoogste hoog,
// laagste laag, slot van de laatste. Bij 400 dagcandles op een telefoonbreedte worden de lijfjes
// anders haarlijnen en zie je gevuld en hol niet meer uit elkaar.
//
// Elke groep is even groot (bijvoorbeeld steeds twee dagen), zodat een candle overal in de
// grafiek dezelfde tijd beslaat. De groepen tellen terug vanaf de nieuwste candle: die is de
// candle waar je naar kijkt, dus hij hoort compleet te zijn. Een kortere groep valt aan het begin.
export function bundelCandles(candles: Candle[], maxAantal: number): Candle[] {
  const max = Math.max(1, Math.floor(maxAantal));
  if (candles.length <= max) return candles;
  const perGroep = Math.ceil(candles.length / max);
  const uit: Candle[] = [];
  for (let eind = candles.length; eind > 0; eind -= perGroep) {
    const begin = Math.max(0, eind - perGroep);
    const eerste = candles[begin];
    const laatste = candles[eind - 1];
    let high = -Infinity;
    let low = Infinity;
    let volume = 0;
    for (let i = begin; i < eind; i++) {
      high = Math.max(high, candles[i].high);
      low = Math.min(low, candles[i].low);
      volume += candles[i].volume;
    }
    // De tijd van de eerste candle in de groep: zo werkt een Binance-kline ook, die draagt het
    // begin van zijn periode.
    uit.push({ open: eerste.open, high, low, close: laatste.close, volume, tijd: eerste.tijd });
  }
  return uit.reverse();
}
