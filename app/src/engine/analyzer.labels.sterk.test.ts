// Gedrag van metLabels met de schakelaars LABEL_KOOP_BEWEZEN=false en LABEL_STERK_BEWEZEN=true, zie docs/testregels.md (A27 en A28).
import { describe, it, expect, vi } from 'vitest';
import type { Trade } from './types';
import { metLabels } from './analyzer';

vi.mock('./drempels', async importOriginal => ({
  ...(await importOriginal<typeof import('./drempels')>()),
  LABEL_KOOP_BEWEZEN: false,
  LABEL_STERK_BEWEZEN: true,
}));

const trade = (extra: Partial<Trade> = {}): Trade => ({ symbool: 'X', bron: 'Binance', score: 55, highConviction: true, ...extra }) as Trade;

describe('metLabels (sterk)', () => {
  it('A28: sterk koop zonder bewezen kooplabel kan niet: het label blijft WATCH', () => {
    expect(metLabels(trade(), true)).toMatchObject({ ruwSignaal: 'KOOP', signaal: 'WATCH', highConviction: false });
  });
});
