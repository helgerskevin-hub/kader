import { describe, it } from 'vitest';
import { assert } from '../testHulp';
import type { Candle, Trade } from './types';
import {GelogdSignaal, nettoR, voegSignalenToe, bepaalUitkomst, vatSamen} from './signaalLog';

// Omgezet uit het self-check-blok dat onderaan signaalLog.ts stond (draaide alleen met `npx tsx` en brak nergens op af).
describe('signaalLog', () => {
  it('zelfcontrole', () => {
    const DAG_MS = 86_400_000;
    const dag0 = Date.UTC(2026, 10, 1, 9);
    const d = (n: number) => Date.UTC(2026, 10, 1 + n);
    const sig: GelogdSignaal = {
      id: 'x', symbool: 'BTC', tijd: dag0, score: 70, advies: 'KOOPZONE',
      entry: 100, stop: 90, doel: 130, rr: 3, uitkomst: 'open',
    };
    const c = (n: number, open: number, high: number, low: number, close: number): Candle =>
      ({ open, high, low, close, volume: 0, tijd: d(n) });

    // De candle van de signaaldag zelf telt niet mee, ook al raakt hij de stop.
    const r0 = bepaalUitkomst(sig, [c(0, 100, 101, 80, 95)], d(1));
    assert(r0.uitkomst === 'open', `signaaldag telt niet, was ${r0.uitkomst}`);

    const r1 = bepaalUitkomst(sig, [c(1, 100, 135, 99, 120)], d(2));
    assert(r1.uitkomst === 'doel' && r1.behaaldeR === 3, `doel geeft +3R, was ${r1.uitkomst} ${r1.behaaldeR}`);

    const r2 = bepaalUitkomst(sig, [c(1, 100, 135, 85, 120)], d(2));
    assert(r2.uitkomst === 'stop' && r2.behaaldeR === -1, 'stop en doel in één candle: de stop telt');

    const r3 = bepaalUitkomst(sig, [c(1, 85, 95, 80, 90)], d(2));
    assert(r3.uitkomst === 'stop' && r3.behaaldeR === -1.5, `gap door de stop rekent met de open, was ${r3.behaaldeR}`);

    const vlak = Array.from({ length: 31 }, (_, i) => c(i + 1, 100, 105, 95, 104));
    const r4 = bepaalUitkomst(sig, vlak, d(40));
    assert(r4.uitkomst === 'verlopen' && Math.abs((r4.behaaldeR ?? 0) - 0.4) < 1e-9, `verlopen na 30 dagen op de slotkoers, was ${r4.uitkomst} ${r4.behaaldeR}`);
    assert(bepaalUitkomst(sig, vlak.slice(0, 10), d(11)).uitkomst === 'open', 'binnen de looptijd blijft hij open');

    const trade = { symbool: 'ETH', signaal: 'KOOP', highConviction: false, score: 60, entry: 10, stopLoss: 9, takeProfit: 13, rr: 3 } as Trade;
    const log1 = voegSignalenToe([], [trade], dag0);
    const log2 = voegSignalenToe(log1, [trade], dag0 + DAG_MS);
    assert(log1.length === 1 && log2.length === 1, 'zolang het signaal loopt komt er geen tweede bij');
    assert(voegSignalenToe([], [{ ...trade, signaal: 'WATCH' } as Trade], dag0).length === 0, 'WATCH wordt niet gelogd');

    const sam = vatSamen([r1, r2, r4, sig]);
    assert(sam.afgesloten === 3 && sam.lopend === 1, `drie af, één lopend, was ${sam.afgesloten}/${sam.lopend}`);
    // Netto: +3 R kost 1% over 100 en 130 op een risico van 10 (0,23 R), -1 R kost 0,19 R, en +0,4 R
    // kost 0,204 R.
    assert(Math.abs((nettoR(r1) ?? 0) - (3 - 0.23)) < 1e-9, `netto bij doel klopt niet: ${nettoR(r1)}`);
    assert(Math.abs((sam.gemR ?? 0) - ((3 - 0.23) + (-1 - 0.19) + (0.4 - 0.204)) / 3) < 1e-9, `gemiddelde na kosten klopt niet: ${sam.gemR}`);
    assert(nettoR(sig) === null, 'een lopend signaal heeft geen resultaat');
    // Het ruwe signaal telt, ook als de kaart WATCH toont.
    const ruw = { ...trade, signaal: 'WATCH', ruwSignaal: 'KOOP', ruwHighConviction: true } as Trade;
    assert(voegSignalenToe([], [ruw], dag0)[0]?.advies === 'STERK KOOP', 'het ruwe signaal hoort gelogd te worden');
    assert(voegSignalenToe([], [{ ...ruw, ruwSignaal: 'WATCH' } as Trade], dag0).length === 0, 'zonder ruw signaal geen regel');
  });
});
