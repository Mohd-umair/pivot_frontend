import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { Permission } from '../../core/auth/auth.models';
import { signedInWith } from '../../core/auth/auth.testing';
import { ProjectContextService } from '../../core/project/project-context.service';
import { ReportGateway } from './report.gateway';
import { AbsentList, ManpowerReport, Sum, hoursText } from './report.models';
import { ManpowerReportPage } from './report.page';

const project = {
  id: 'p1',
  code: 'P164',
  name: 'Site',
  status: 'active',
  is_head_office: false,
  group: 'project',
} as const;

const none: Sum = { people: 0, minutes: 0 };
const two: Sum = { people: 2, minutes: 1290 };
const trades = {
  carpenter: none,
  steel_fixer: none,
  scaffolder: none,
  mason: two,
  helper: none,
  other: none,
};
const report: ManpowerReport = {
  rows: [
    {
      foreman: 'Omar',
      status: 'sent',
      supplier: null,
      zone: 'Zone A',
      category: 'Direct Labor',
      trades,
      total: two,
    },
    {
      foreman: null,
      status: null,
      supplier: 'Demo Supplier',
      zone: null,
      category: null,
      trades,
      total: two,
    },
  ],
  own: two,
  supplier: two,
  categories: [{ category: 'Direct Labor', own: two, supplier: none }],
  trades,
  teams: { approved: 1, sent: 1, returned: 0, not_sent: 0 },
  left_out: { staff: 3, unknown: 0, no_punch: 1, no_project: 0 },
  no_hours: 1,
  month: [
    { date: '2026-12-01', own: two, supplier: none },
    { date: '2026-12-28', own: two, supplier: two },
  ],
};
const absent: AbsentList = {
  people: [{ punch_no: '104', name: 'Ali', trade: 'Labour', supplier: null, reason: 'Sick' }],
  on_leave: 1,
  elsewhere: 2,
  present: 4,
  confirmation: {
    by: 'Sara',
    at: '2026-12-29T05:00:00Z',
    people: 2,
    added: [],
    removed: ['Bilal'],
  },
};

async function render(
  permissions: readonly Permission[] = ['manpower.absent.view'],
  over: Partial<ManpowerReport> = {},
) {
  const confirmAbsent = vi.fn(() => of(absent));
  const gateway = {
    options: () => of({ projects: [project] }),
    report: () => of({ ...report, ...over }),
    absent: () => of(absent),
    confirmAbsent,
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      signedInWith(permissions),
      { provide: ReportGateway, useValue: gateway },
      { provide: ProjectContextService, useValue: { selectedId: () => null } },
      { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of(true) }) } },
    ],
  });
  const fixture = TestBed.createComponent(ManpowerReportPage);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const text = () => (el.textContent ?? '').replace(/\s+/g, ' ');
  const click = async (name: string) => {
    [...el.querySelectorAll('button')].find((b) => b.textContent.trim() === name)?.click();
    await fixture.whenStable();
  };
  return { el, text, click, confirmAbsent };
}

describe('ManpowerReportPage', () => {
  it('adds the people up by package only when work areas are part of a package', async () => {
    const parts = (el: HTMLElement) =>
      [...el.querySelectorAll('section.part h2')].map((h) => h.textContent?.trim());
    const plain = await render();
    expect(parts(plain.el)).toEqual(['By foreman', 'By category', 'Month so far']);
    expect(plain.text()).toContain('Work area');
    TestBed.resetTestingModule();

    const { el } = await render(['manpower.absent.view'], {
      packages: [
        { package: 'Package T1', own: two, supplier: none },
        { package: null, own: none, supplier: two },
      ],
    });
    expect(parts(el)).toEqual(['By foreman', 'By category', 'By package', 'Month so far']);
    const rows = [...el.querySelectorAll('section[aria-label="By package"] tbody tr')].map((tr) =>
      tr.querySelector('td')?.textContent?.trim(),
    );
    expect(rows).toEqual(['Package T1', 'No package (or in no team)', 'Total']);
  });

  it('shows the teams, the trades and the month with its total', async () => {
    const { el, text } = await render();
    expect(text()).toContain('Teams: 1 approved, 1 with the engineer.');
    expect(text()).toContain('1 person is counted without hours');
    expect(text()).toContain('3 staff, 1 chosen by a foreman but without a punch.');
    expect(text()).toContain('In no team');
    const month = el.querySelector('[aria-label="Month so far"] tr.total')?.textContent ?? '';
    expect(month.replace(/\s+/g, ' ')).toContain('Total man-days 4 43 h 2 21.5 h 6 64.5 h');
  });

  it('shows who was absent and what changed since it was confirmed', async () => {
    const { text, click } = await render();
    await click('Absent');
    expect(text()).toContain('Confirmed by Sara');
    expect(text()).toContain('Removed since then: Bilal');
    expect(text()).toContain('Ali');
    expect(text()).not.toContain('Confirm list');
  });

  it('shows the absent list and Excel only with their own permission', async () => {
    const { el } = await render([]);
    const names = [...el.querySelectorAll('button')].map((b) => b.textContent.trim());
    expect(names).not.toContain('Absent');
    expect(names.some((n) => n.includes('Excel'))).toBe(false);
  });

  it('confirms the list with the number the user saw', async () => {
    const { click, confirmAbsent } = await render([
      'manpower.absent.view',
      'manpower.absent.confirm',
    ]);
    await click('Absent');
    await click('Confirm list');
    expect(confirmAbsent).toHaveBeenCalledWith('p1', expect.stringMatching(/^\d{4}-/), 1);
  });
});

it('writes minutes as hours', () => {
  expect(hoursText(1290)).toBe('21.5 h');
  expect(hoursText(120)).toBe('2 h');
});
