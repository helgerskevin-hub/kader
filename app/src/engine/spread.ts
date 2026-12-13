// De eToro-spread uitgedrukt in R: hoeveel van je risico je al kwijt bent voordat de koers ook maar
// beweegt. Je koopt tegen de laatkoers (ask) en een long-positie sluit tegen de biedkoers (bid), dus
// de hele spread is kosten. Bij een krappe stop is dat al gauw een flink deel van wat een signaal
// gemiddeld oplevert (+0.15 R bij sterk koop in de backtest).
//
// Alleen met een live koers uit de eToro-koppeling. Zonder koppeling of bij een fout toont Kader
// niets: een geschatte spread is erger dan geen spread.
//
// Tests: spread.test.ts.

// Vanaf hier kleurt de regel oranje: dan eet de spread ongeveer de helft van het gemiddelde
// voordeel per signaal op.
export const SPREAD_LET_OP_R = 0.1;

export interface Koers { bid: number; ask: number }

// De respons van /market-data/instruments/rates. De vorm is niet tegen een echte respons
// geverifieerd, dus we lezen beide schrijfwijzen en zowel een kale lijst als een omhulsel.
export function leesKoers(data: unknown, instrumentId: number): Koers | null {
  // Mutation note (no difference found): `typeof data === 'object'` vervangen door true, en de lege lijst als terugval vervangen door een lijst met een tekst. Een niet-object geeft via Object.values een lijst zonder array, en een tekst in de lijst wordt hieronder overgeslagen. Tried: SP6 met null, een tekst en een omhulsel zonder lijst.
  const lijst: unknown[] = Array.isArray(data) ? data
    : data && typeof data === 'object'
      ? (Object.values(data as Record<string, unknown>).find(Array.isArray) as unknown[] | undefined) ?? []
      : [];
  for (const ruw of lijst) {
    // Mutation note (no difference found): `typeof ruw !== 'object'` vervangen door false. Een getal of tekst heeft geen instrumentId, dus de id-vergelijking hieronder slaat hem over. Tried: SP6 met een getal en een tekst in de lijst.
    if (!ruw || typeof ruw !== 'object') continue;
    const r = ruw as Record<string, unknown>;
    const id = r.instrumentId ?? r.instrumentID ?? r.InstrumentID ?? r.InstrumentId;
    if (Number(id) !== instrumentId) continue;
    const bid = Number(r.bid ?? r.Bid);
    const ask = Number(r.ask ?? r.Ask);
    if (Number.isFinite(bid) && Number.isFinite(ask) && bid > 0 && ask >= bid) return { bid, ask };
  }
  return null;
}

// Koersen van eToro staan in eToro's eenheid; met koersFactor terug naar Kaders koers per coin.
export function naarKaderKoers(k: Koers, factor: number): Koers {
  const f = Number.isFinite(factor) && factor > 0 ? factor : 1;
  return { bid: k.bid / f, ask: k.ask / f };
}

export function spreadInR(k: Koers, entry: number, stop: number): number | null {
  const risico = entry - stop;
  if (!(risico > 0)) return null;
  return (k.ask - k.bid) / risico;
}

// R/R na spread: het doel ligt een spread verder weg, de stop een spread dichterbij.
export function nettoRR(k: Koers, entry: number, stop: number, doel: number): number | null {
  const s = k.ask - k.bid;
  const risico = entry - stop + s;
  const winst = doel - entry - s;
  if (!(risico > 0) || !(entry - stop > 0)) return null;
  return winst / risico;
}
