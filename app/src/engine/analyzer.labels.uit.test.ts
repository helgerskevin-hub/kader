// Gedrag van metLabels met de schakelaars LABEL_KOOP_BEWEZEN=false en LABEL_STERK_BEWEZEN=false, zie docs/testregels.md (A27 en A28).
import { describe, it, expect, vi } from 'vitest';
import type { Trade } from './types';
import { metLabels } from './analyzer';

vi.mock('./drempels', async importOriginal => ({
  ...(await importOriginal<typeof import('./drempels')>()),
  LABEL_KOOP_BEWEZEN: false,
  LABEL_STERK_BEWEZEN: false,
}));

const trade = (extra: Partial<Trade> = {}): Trade => ({ symbool: 'X', bron: 'Binance', score: 55, highConviction: true, ...extra }) as Trade;

describe('metLabels (uit)', () => {
  it('A28: zolang niets bewezen is blijft het label WATCH, terwijl het ruwe signaal bewaard blijft voor het trackrecord', () => {
    expect(metLabels(trade(), true)).toMatchObject({ ruwSignaal: 'KOOP', ruwHighConviction: true, signaal: 'WATCH', highConviction: false });
  });
});
