// Gedrag van metLabels met de schakelaars LABEL_KOOP_BEWEZEN=true en LABEL_STERK_BEWEZEN=true, zie docs/testregels.md (A27 en A28).
import { describe, it, expect, vi } from 'vitest';
import type { Trade } from './types';
import { metLabels } from './analyzer';

vi.mock('./drempels', async importOriginal => ({
  ...(await importOriginal<typeof import('./drempels')>()),
  LABEL_KOOP_BEWEZEN: true,
  LABEL_STERK_BEWEZEN: true,
}));

const trade = (extra: Partial<Trade> = {}): Trade => ({ symbool: 'X', bron: 'Binance', score: 55, highConviction: true, ...extra }) as Trade;

describe('metLabels (aan)', () => {
  it('A27: het ruwe signaal vraagt Binance, een score van minstens 55 en een open poort', () => {
    expect(metLabels(trade(), true).ruwSignaal).toBe('KOOP');
    expect(metLabels(trade({ score: 54.9 }), true).ruwSignaal).toBe('WATCH');
    expect(metLabels(trade({ bron: 'CoinGecko' }), true).ruwSignaal).toBe('WATCH');
    expect(metLabels(trade(), false).ruwSignaal).toBe('WATCH');
  });

  it('A28: een kooplabel en sterk koop verschijnen als ze bewezen zijn en het ruwe signaal KOOP is', () => {
    expect(metLabels(trade(), true)).toMatchObject({ ruwSignaal: 'KOOP', ruwHighConviction: true, signaal: 'KOOP', highConviction: true });
    expect(metLabels(trade({ highConviction: false }), true)).toMatchObject({ signaal: 'KOOP', ruwHighConviction: false, highConviction: false });
    expect(metLabels(trade(), false)).toMatchObject({ signaal: 'WATCH', ruwHighConviction: false, highConviction: false });
  });
});
