import { describe, expect, it } from 'vitest';

import { complianceBadge, expiryBadge, formatPercent, percentOf } from './dashboard.charts';

describe('dashboard badges and percentages', () => {
  it('rates induction compliance against the thresholds', () => {
    expect(complianceBadge(null)).toBeNull();
    expect(complianceBadge(95)?.label).toBe('On track');
    expect(complianceBadge(90)?.label).toBe('On track');
    expect(complianceBadge(75)?.label).toBe('Needs attention');
    expect(complianceBadge(59.9)?.label).toBe('Critical');
  });

  it('puts expired before due soon before on track', () => {
    expect(expiryBadge(3, 2)).toEqual({ label: '2 expired', tone: 'overdue' });
    expect(expiryBadge(3)).toEqual({ label: '3 due soon', tone: 'due' });
    expect(expiryBadge(0, 0)).toEqual({ label: 'On track', tone: 'valid' });
    expect(expiryBadge(0, 4, 'overdue').label).toBe('4 overdue');
  });

  it('keeps small shares visible and never rounds to 0% or 100%', () => {
    expect(percentOf(1, 0)).toBeNull();
    expect(formatPercent(percentOf(1, 12193))).toBe('0.01%');
    expect(formatPercent(percentOf(1, 1_000_000))).toBe('<0.01%');
    expect(formatPercent(percentOf(999_999, 1_000_000))).toBe('>99%');
    expect(formatPercent(percentOf(521, 10_000))).toBe('5.2%');
    expect(formatPercent(percentOf(18, 100))).toBe('18%');
    expect(formatPercent(0)).toBe('0%');
    expect(formatPercent(null)).toBe('—');
  });
});
