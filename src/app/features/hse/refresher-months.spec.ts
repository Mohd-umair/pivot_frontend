import { describe, expect, it } from 'vitest';

import { refresherPreview } from './refresher-months';

describe('refresherPreview', () => {
  it('uses the interval that is set now', () => {
    expect(refresherPreview('2026-12-25', 12)).toBe(
      'Next refresher due 25-Dec-2027 (every 12 months)',
    );
  });

  it('says nothing until the date and the interval are known', () => {
    expect(refresherPreview('', 6)).toBe('');
    expect(refresherPreview('2026-12-25', null)).toBe('');
  });
});
