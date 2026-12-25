import { describe, expect, it } from 'vitest';

import { DashboardAlerts, WorkList } from './dashboard.models';
import { ppeGroups, screeningGroups } from './work-groups';

const NOTHING: DashboardAlerts = {
  refresher_overdue: null,
  refresher_due_soon: null,
  certificates: null,
  ids: null,
  screening_pre_employment: null,
  screening_post_induction: null,
  ppe_expired: null,
  ppe_due_soon: null,
};

const list = (label: string | null): WorkList => ({
  total: 7,
  items: [
    {
      label,
      date: '2026-12-10',
      employee: { id: 'E1', employee_no: '30039', full_name: 'Amit Shah' },
      project: { id: 'P1', code: 'P165', name: 'Reem Hills' },
    },
  ],
});

describe('Dashboard work cards', () => {
  it('leaves a card out when the API sends null for its lists', () => {
    expect(screeningGroups(null)).toBeNull();
    expect(screeningGroups(NOTHING)).toBeNull();
    expect(ppeGroups(NOTHING, () => true)).toBeNull();
  });

  it('lists workers waiting for a screening, linked to the same list of the worklist page', () => {
    const groups = screeningGroups({
      ...NOTHING,
      screening_pre_employment: list(null),
      screening_post_induction: { total: 0, items: [] },
    });

    expect(groups?.map((g) => [g.title, g.total, g.link, g.query])).toEqual([
      ['Pre-employment', 7, '/medical', { type: 'pre_employment' }],
      ['Post-induction', 0, '/medical', { type: 'post_induction' }],
    ]);
    expect(groups?.[0].rows[0]).toMatchObject({
      what: 'P165',
      when: expect.stringMatching(/^joined /),
    });
    expect(groups?.[0].rows[0].action).toEqual({
      label: 'Review',
      link: ['/employees', 'E1'],
      query: { section: 'health' },
    });
  });

  it('offers Give PPE only on projects where the user may give it', () => {
    const alerts = { ...NOTHING, ppe_expired: list('Safety shoes'), ppe_due_soon: list('Vest') };

    const officer = ppeGroups(alerts, (projectId) => projectId === 'P1');
    expect(officer?.[0].rows[0]).toMatchObject({
      what: 'P165 · Safety shoes',
      when: expect.stringMatching(/^expired /),
    });
    expect(officer?.[0].rows[0].action).toEqual({
      label: 'Give PPE',
      link: ['/ppe/issue'],
      query: { employee: 'E1' },
    });
    expect(officer?.[1].query).toEqual({ status: 'due_soon' });

    const reader = ppeGroups(alerts, () => false);
    expect(reader?.[0].rows[0].action.label).toBe('Review');
  });
});
