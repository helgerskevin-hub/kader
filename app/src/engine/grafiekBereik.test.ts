import { describe, it } from 'vitest';
import { assert } from '../testHulp';
import { Candle } from './types';
import {spanInDagen, beschikbareBereiken, geldigBereik, reeksVoorBereik} from './grafiekBereik';

// Omgezet uit het self-check-blok dat onderaan grafiekBereik.ts stond (draaide alleen met `npx tsx` en brak nergens op af).
describe('grafiekBereik', () => {
  it('zelfcontrole', () => {
    const DAG_MS = 86_400_000;
    const DAG = DAG_MS;
    const nu = Date.parse('2026-09-03T00:00:00Z');
    // n dagelijkse candles die op `nu` eindigen.
    const dagelijks = (n: number): Candle[] =>
      Array.from({ length: n }, (_, i) => ({
        open: 1, high: 1, low: 1, close: 1, volume: 0,
        tijd: nu - (n - 1 - i) * DAG,
      }));

    // ---------- Hoeveel historie zit erin ----------
    assert(Math.round(spanInDagen(dagelijks(200))) === 199, '200 dagcandles spannen 199 dagen');
    assert(spanInDagen([]) === 0, 'geen candles is geen span');
    assert(spanInDagen([{ open: 1, high: 1, low: 1, close: 1, volume: 0 }]) === 0,
      'candles zonder tijd geven geen span');

    // ---------- Welke knoppen horen er te staan ----------
    const bij200 = beschikbareBereiken(dagelijks(200)).map(b => b.id);
    assert(bij200.join(',') === '1M,3M,6M,alles',
      `met 200 dagen staan alle bereiken er, was: ${bij200.join(',')}`);

    const bij100 = beschikbareBereiken(dagelijks(100)).map(b => b.id);
    assert(bij100.join(',') === '1M,3M,alles',
      `met 100 dagen valt 6M weg, was: ${bij100.join(',')}`);

    // 30 dagen historie: 1M laat exact hetzelfde zien als Alles, dus er valt niets te kiezen.
    assert(beschikbareBereiken(dagelijks(30)).length === 0,
      'met 30 dagen is er geen zinnige keuze en verdwijnt de rij');
    assert(beschikbareBereiken([]).length === 0, 'zonder candles geen keuzerij');

    // ---------- Terugvallen ----------
    assert(geldigBereik(dagelijks(100), '6M') === 'alles',
      '6M op een coin met 100 dagen zakt terug naar alles');
    assert(geldigBereik(dagelijks(200), '6M') === '6M', '6M mag bij genoeg historie gewoon');
    assert(geldigBereik(dagelijks(10), '3M') === 'alles', 'te weinig historie valt terug');

    // ---------- De reeks zelf ----------
    const maand = reeksVoorBereik(dagelijks(200), '1M');
    assert(maand.length === 31, `1M houdt 31 dagcandles over, was: ${maand.length}`);
    assert(maand[maand.length - 1].tijd === nu, '1M eindigt op de laatste candle');

    const alles = reeksVoorBereik(dagelijks(200), 'alles');
    assert(alles.length === 200, 'alles houdt alles');

    // Een bereik dat deze coin niet heeft levert de hele reeks, geen lege grafiek.
    const teKort = reeksVoorBereik(dagelijks(40), '6M');
    assert(teKort.length === 40, `te lang bereik geeft de hele reeks, was: ${teKort.length}`);

    // Vier-uurs candles: filteren op tijd, niet op aantal. 30 dagen aan 4h-candles is 180 punten,
    // en 1M hoort ze dan allemaal te houden in plaats van er 90 te pakken.
    const vierUurs: Candle[] = Array.from({ length: 180 }, (_, i) => ({
      open: 1, high: 1, low: 1, close: 1, volume: 0,
      tijd: nu - (179 - i) * (DAG / 6),
    }));
    assert(reeksVoorBereik(vierUurs, '1M').length === 180,
      'bij vier-uurs candles telt de tijd, niet het aantal');

    // Zonder tijdstempels valt alles terug op de hele reeks in plaats van te crashen.
    const zonderTijd: Candle[] = Array.from({ length: 50 }, () => ({
      open: 1, high: 1, low: 1, close: 1, volume: 0,
    }));
    assert(reeksVoorBereik(zonderTijd, '1M').length === 50,
      'candles zonder tijd geven gewoon de hele reeks');

    // ---------- Intraday ----------
    const metIntra = beschikbareBereiken(dagelijks(200), true).map(b => b.id);
    assert(metIntra.join(',') === '24U,7D,1M,3M,6M,alles',
      `intraday staat vooraan, was: ${metIntra.join(',')}`);
    const kortMetIntra = beschikbareBereiken(dagelijks(30), true).map(b => b.id);
    assert(kortMetIntra.join(',') === '24U,7D,alles',
      `met weinig dagdata blijven 24U, 7D en Alles, was: ${kortMetIntra.join(',')}`);
    assert(geldigBereik(dagelijks(200), '24U', true) === '24U', '24U mag met een intraday-bron');
    assert(geldigBereik(dagelijks(200), '7D') === 'alles', 'zonder intraday-bron valt 7D terug');
    assert(reeksVoorBereik(dagelijks(200), '24U').length === 200, 'op dagcandles is 24U alles');
  });
});
