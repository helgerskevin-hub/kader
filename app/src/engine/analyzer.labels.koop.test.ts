// Gedrag van metLabels met de schakelaars LABEL_KOOP_BEWEZEN=true en LABEL_STERK_BEWEZEN=false, zie docs/testregels.md (A27 en A28).
import { describe, it, expect, vi } from 'vitest';
import type { Trade } from './types';
import { metLabels } from './analyzer';

vi.mock('./drempels', async importOriginal => ({
  ...(await importOriginal<typeof import('./drempels')>()),
  LABEL_KOOP_BEWEZEN: true,
  LABEL_STERK_BEWEZEN: false,
}));

const trade = (extra: Partial<Trade> = {}): Trade => ({ symbool: 'X', bron: 'Binance', score: 55, highConviction: true, ...extra }) as Trade;

describe('metLabels (koop)', () => {
  it('A28: met alleen het kooplabel bewezen blijft sterk koop uit, ook bij een ruw sterk signaal', () => {
    expect(metLabels(trade(), true)).toMatchObject({ signaal: 'KOOP', ruwHighConviction: true, highConviction: false });
  });
});
