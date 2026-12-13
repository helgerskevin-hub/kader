// De pincode zelf, puur: keuren, hashen en controleren. Geen React, geen opslag en geen native
// imports. De sleutelafleiding (PBKDF2) wordt geïnjecteerd: in de app is dat
// KaderBeveiligingModule.pbkdf2Sha256Hex, in de self-check onderaan Node's crypto.pbkdf2Sync.
// Wat er in de kluis staat (PinRecord) en de constanten komen uit het contract.
import {
  Kdf,
  PBKDF2_ITERATIES,
  PIN_LENGTE,
  PIN_RECORD_VERSIE,
  PIN_SALT_BYTES,
  PinRecord,
} from '../state/vergrendelTypes';

// Precies PIN_LENGTE cijfers, niets anders (geen spaties, geen letters, ook geen Unicode-cijfers).
export function isGeldigePin(pin: string): boolean {
  return typeof pin === 'string' && pin.length === PIN_LENGTE && /^[0-9]+$/.test(pin);
}

// Zwak is: zes gelijke cijfers, of een strikte reeks met stappen van +1 (123456, 012345) of -1
// (654321, 987654). Een reeks die om de tien heen loopt (890123, 901234) telt NIET als zwak: dat is
// een eigen keuze, het plan noemt alleen "oplopende of aflopende reeksen", en een wrap is voor een
// gokker geen voor de hand liggende volgorde. Een ongeldige invoer is niet zwak maar ongeldig.
export function isZwakkePin(pin: string): boolean {
  if (!isGeldigePin(pin)) return false;
  const cijfers = Array.from(pin, Number);
  const stappen = cijfers.slice(1).map((c, i) => c - cijfers[i]);
  const alleStappen = (s: number) => stappen.every((x) => x === s);
  return alleStappen(0) || alleStappen(1) || alleStappen(-1);
}

const HEX_KLEIN = /^[0-9a-f]*$/;
const HASH_HEX = /^[0-9a-f]{64}$/;

// Grenzen voor wat we in een record of een nieuwe aanroep vertrouwen. Daarbuiten is het record
// beschadigd of geknoeid en draait de KDF (een native aanroep) niet eens.
const MIN_ITERATIES = 10_000;
const MAX_ITERATIES = 10_000_000;
const MIN_SALT_HEX = 32;

export function geldigeIteraties(it: unknown): it is number {
  return typeof it === 'number' && Number.isInteger(it) && it >= MIN_ITERATIES && it <= MAX_ITERATIES;
}

function geldigeSalt(salt: unknown): salt is string {
  return typeof salt === 'string' && salt.length >= MIN_SALT_HEX && salt.length % 2 === 0 && HEX_KLEIN.test(salt);
}

// Maakt een nieuw record. De salt (PIN_SALT_BYTES willekeurige bytes als hex) levert de aanroeper
// (KaderBeveiligingModule.willekeurigeHex), zodat deze functie deterministisch en dus toetsbaar blijft.
export async function maakPinRecord(
  pin: string,
  saltHex: string,
  kdf: Kdf,
  iteraties: number = PBKDF2_ITERATIES,
): Promise<PinRecord> {
  if (!isGeldigePin(pin)) throw new Error('Pincode moet uit precies zes cijfers bestaan.');
  if (saltHex.length !== PIN_SALT_BYTES * 2 || !HEX_KLEIN.test(saltHex)) {
    throw new Error('Salt moet ' + PIN_SALT_BYTES * 2 + ' hex-tekens in kleine letters zijn.');
  }
  if (!geldigeIteraties(iteraties)) {
    throw new Error('Ongeldig aantal iteraties (' + MIN_ITERATIES + ' tot ' + MAX_ITERATIES + ').');
  }
  const hash = await kdf(pin, saltHex, iteraties);
  if (typeof hash !== 'string' || !HASH_HEX.test(hash)) {
    throw new Error('De sleutelafleiding gaf geen geldige hash (64 hex-tekens in kleine letters).');
  }
  return { v: PIN_RECORD_VERSIE, alg: 'pbkdf2-sha256', it: iteraties, salt: saltHex, hash };
}

// Vergelijking van twee strings in constante tijd (voor zover JS dat kan): geen vroegtijdige
// terugkeer, de lengteverschillen lopen in dezelfde som mee. Bedoeld voor hex-strings.
export function gelijkInConstanteTijd(a: string, b: string): boolean {
  let verschil = a.length ^ b.length;
  const lengte = Math.max(a.length, b.length);
  for (let i = 0; i < lengte; i++) {
    verschil |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return verschil === 0;
}

// Klopt de ingevoerde pincode met het record? Het record wordt gecontroleerd met zijn EIGEN
// parameters (iteraties, salt), ook als het van een oudere versie of met andere iteraties is: een
// versiebump of een andere iteratiewaarde mag nooit elke poging als fout laten tellen. Alleen een
// onbekend algoritme, een beschadigd record of een ongeldige invoer geeft false, zonder dat de KDF
// (een native aanroep) draait. Na true bepaalt moetHerhashen of het record vernieuwd moet worden.
export async function controleerPin(pin: string, record: PinRecord, kdf: Kdf): Promise<boolean> {
  if (!isGeldigePin(pin)) return false;
  if (!record || record.alg !== 'pbkdf2-sha256') return false;
  if (!geldigeIteraties(record.it) || !geldigeSalt(record.salt)) return false;
  if (typeof record.hash !== 'string' || !HASH_HEX.test(record.hash)) return false;
  const hash = await kdf(pin, record.salt, record.it);
  if (typeof hash !== 'string' || !HASH_HEX.test(hash)) return false;
  return gelijkInConstanteTijd(hash, record.hash);
}

// Moet het record na een geslaagde controle opnieuw gehasht worden? Ja bij minder iteraties dan de
// huidige waarde, of bij een ouder formaat of ander algoritme.
export function moetHerhashen(record: PinRecord, iteraties: number = PBKDF2_ITERATIES): boolean {
  return (
    record.it < iteraties || record.v !== PIN_RECORD_VERSIE || record.alg !== 'pbkdf2-sha256'
  );
}
