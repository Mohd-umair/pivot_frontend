import { describe, expect, it } from 'vitest';

import { addMonthsNoOverflow } from '../../shared/util/dates';
import { donutArcs, stackSegments } from '../dashboard/dashboard.charts';
import { hseQueryParams } from './hse.gateway';

describe('addMonthsNoOverflow (refresher preview, same rule as the API)', () => {
  it.each([
    ['2026-06-10', 6, '2026-12-10'],
    ['2026-08-31', 6, '2027-02-28'],
    ['2023-08-31', 6, '2024-02-29'],
    ['2026-11-30', 3, '2027-02-28'],
    ['2026-01-31', 1, '2026-02-28'],
    ['2025-12-15', 24, '2027-12-15'],
  ])('%s + %i months = %s', (from, months, expected) => {
    expect(addMonthsNoOverflow(from, months)).toBe(expected);
  });

  it('returns empty for a value that is not a date', () => {
    expect(addMonthsNoOverflow('', 6)).toBe('');
    expect(addMonthsNoOverflow('15-12-2026', 6)).toBe('');
  });
});

describe('hseQueryParams', () => {
  it('drops empty values and trims the search', () => {
    const params = hseQueryParams({
      project: null,
      status: 'due_soon',
      type: '',
      search: '  khan ',
      page: 2,
      per_page: 25,
    });
    expect(params.toString()).toBe('status=due_soon&search=khan&page=2&per_page=25');
  });
});

describe('hseQueryParams with worker filters', () => {
  it('sends each position and leaves out empty filters', () => {
    const params = hseQueryParams({ employee_no: ' 10017 ', name: '', position: ['01A', '01B'] });
    expect(params.get('employee_no')).toBe('10017');
    expect(params.has('name')).toBe(false);
    expect(params.getAll('position[]')).toEqual(['01A', '01B']);
  });
});

describe('stackSegments', () => {
  it('keeps the status order and skips empty statuses', () => {
    const segs = stackSegments({ valid: 6, due_soon: 0, overdue: 3, missing: 1 });
    expect(segs.map((s) => s.status)).toEqual(['valid', 'overdue', 'missing']);
    expect(segs.map((s) => s.share)).toEqual([0.6, 0.3, 0.1]);
  });

  it('draws nothing for a project without workers', () => {
    expect(stackSegments({ valid: 0, due_soon: 0, overdue: 0, missing: 0 })).toEqual([]);
  });
});

describe('donutArcs', () => {
  it('splits the circle with a gap between arcs and starts each where the last ended', () => {
    const arcs = donutArcs(
      [
        { key: 'a', value: 3 },
        { key: 'b', value: 1 },
      ],
      100,
    );
    expect(arcs.map((a) => a.dashArray)).toEqual(['73 27', '23 77']);
    expect(arcs.map((a) => a.dashOffset)).toEqual([-0, -75]);
  });

  it('uses the whole circle without a gap for a single part', () => {
    const arcs = donutArcs(
      [
        { key: 'a', value: 5 },
        { key: 'b', value: 0 },
      ],
      100,
    );
    expect(arcs).toHaveLength(1);
    expect(arcs[0].dashArray).toBe('100 0');
  });
});
