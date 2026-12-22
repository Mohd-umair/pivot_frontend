import { describe, expect, it } from 'vitest';

import { monthChoices, monthKey } from './ppe-monthly.page';

describe('Monthly PPE report months', () => {
  it('starts with this month and goes back across the year', () => {
    const months = monthChoices(new Date(2026, 1, 15), 3);

    expect(months.map((m) => m.value)).toEqual(['2026-02', '2026-01', '2025-12']);
    expect(months[0].label).toBe('February 2026');
  });

  it('pads the month number', () => {
    expect(monthKey(new Date(2026, 8, 1))).toBe('2026-09');
  });
});
