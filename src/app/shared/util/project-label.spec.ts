import { describe, expect, it } from 'vitest';

import { historyValue } from '../../features/employees/profile/history-tab';
import { isDerivedCode, projectLabel, projectShort } from './project-label';

describe('project labels', () => {
  const real = { code: 'P172C', name: 'Saadiyat Villas' };
  const derived = {
    code: '398-VILLAS-TOWN-HOUSES-IN-FIJI',
    name: '398 Villas/Town Houses in Fiji Cluster 01 at DAMAC Islands',
  };

  it('shows code and name for real project codes', () => {
    expect(isDerivedCode(real)).toBe(false);
    expect(projectLabel(real)).toBe('P172C · Saadiyat Villas');
    expect(projectShort(real)).toBe('P172C');
  });

  it('shows only the name when the import generated the code from it', () => {
    expect(isDerivedCode(derived)).toBe(true);
    expect(isDerivedCode({ ...derived, code: `${derived.code}-2` })).toBe(true);
    expect(projectLabel(derived)).toBe(derived.name);
    expect(projectShort(derived)).toBe(derived.name);
  });

  it('handles missing projects and code-only projects', () => {
    expect(projectLabel(null)).toBe('');
    expect(projectLabel({ code: 'HO', name: 'HO' })).toBe('HO');
  });
});

describe('history values', () => {
  it('formats dates, enums and empties', () => {
    expect(historyValue('start_date', '2026-12-15')).toBe('15-Dec-2026');
    expect(historyValue('status', 'on_leave')).toBe('On leave');
    expect(historyValue('contract_type', 'LABOUR')).toBe('Labour');
    expect(historyValue('notes', null)).toBe('—');
    expect(historyValue('is_primary', true)).toBe('Yes');
    expect(historyValue('full_name', 'Ali Khan')).toBe('Ali Khan');
  });
});
