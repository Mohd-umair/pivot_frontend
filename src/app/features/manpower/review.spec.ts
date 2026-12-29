import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { signedInWith } from '../../core/auth/auth.testing';
import { ProjectContextService } from '../../core/project/project-context.service';
import { TeamApprovalsPage } from './approvals.page';
import { ProblemDialog, ProblemDialogData } from './problem.dialog';
import { AttendanceProblemsPage } from './problems.page';
import { ReviewGateway } from './review.gateway';
import { Problem, ProblemsOfDay, TeamDetail, TeamsOfDay, chosenProject } from './review.models';
import { TeamDayDialog } from './team-day.dialog';

const project = {
  id: 'p1',
  code: 'P164',
  name: 'Site',
  status: 'active',
  is_head_office: false,
  group: 'project',
} as const;
const nobody = { punch_no: '101', name: 'Ali', trade: null, supplier: null };

async function render<T>(type: new () => T, gateway: object, extra: unknown[] = []) {
  const open = vi.fn<(...args: unknown[]) => object>(() => ({ afterClosed: () => of(undefined) }));
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      signedInWith(),
      { provide: ReviewGateway, useValue: gateway },
      { provide: ProjectContextService, useValue: { selectedId: () => null } },
      { provide: MatDialog, useValue: { open } },
      ...(extra as []),
    ],
  });
  const fixture = TestBed.createComponent(type);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const click = async (text: string) => {
    [...el.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(text))?.click();
    await fixture.whenStable();
  };
  return { el, open, click, fixture };
}

describe('TeamApprovalsPage', () => {
  it('shows sent and unsent teams, and opens only a sent one', async () => {
    const row = { project: 'P164', people: 4, no_punch: 1, reviewed_at: null, note: null };
    const answer: TeamsOfDay = {
      waiting: [{ date: '2026-12-28', teams: 1 }],
      teams: [
        {
          ...row,
          id: 't1',
          foreman: 'Omar',
          status: 'sent',
          sent_at: '2026-12-28T14:00:00Z',
          reviewed_by: null,
        },
        { ...row, id: null, foreman: 'Bilal', status: null, sent_at: null, reviewed_by: null },
      ],
    };
    const { el, open, click } = await render(TeamApprovalsPage, {
      approvalProjects: () => of([project]),
      teams: () => of(answer),
    });
    expect(el.textContent).toContain('28-Dec-2026 (1)');
    expect(el.textContent).toContain('Not sent');
    expect(el.textContent).toContain('No punch: 1');
    await click('Open');
    expect(open).toHaveBeenCalledExactlyOnceWith(TeamDayDialog, { data: 't1' });
  });
});

describe('TeamDayDialog', () => {
  const detail: TeamDetail = {
    id: 't1',
    project,
    foreman: 'Omar',
    date: '2026-12-28',
    status: 'sent',
    own: false,
    people: [
      {
        ...nobody,
        zone: null,
        category: 'Direct Labor',
        in_at: null,
        out_at: null,
        minutes: null,
        missing_out: false,
        correction: null,
      },
    ],
    steps: [],
  };
  const dialog = (d: TeamDetail, decide = vi.fn(() => of(d))) =>
    render(TeamDayDialog, { team: () => of(d), decide }, [
      { provide: MAT_DIALOG_DATA, useValue: 't1' },
      { provide: MatDialogRef, useValue: { close: vi.fn() } },
    ]).then((r) => ({ ...r, decide }));

  it('sends back only with a reason', async () => {
    const { el, click, fixture, decide } = await dialog(detail);
    expect(el.textContent).toContain('No punch here');
    await click('Send back');
    await click('Send back');
    expect(decide).not.toHaveBeenCalled();
    fixture.componentInstance['note'].setValue(' Zone is wrong ');
    await click('Send back');
    expect(decide).toHaveBeenCalledWith('t1', 'return', 'Zone is wrong');
  });

  it('only shows the team without the right to approve', async () => {
    const { el } = await render(TeamDayDialog, { team: () => of(detail) }, [
      signedInWith(['manpower.approvals.view']),
      { provide: MAT_DIALOG_DATA, useValue: 't1' },
      { provide: MatDialogRef, useValue: { close: vi.fn() } },
    ]);
    expect(el.textContent).toContain('No punch here');
    expect(el.textContent).not.toContain('Send back');
  });

  it('gives no decision on your own team', async () => {
    const { el } = await dialog({ ...detail, own: true });
    expect(el.textContent).not.toContain('Approve');
    expect(el.textContent).toContain('another engineer');
  });
});

describe('AttendanceProblemsPage', () => {
  const problem = (over: Partial<Problem>): Problem => ({
    ...nobody,
    problem: 'missing_out',
    in_at: '2026-12-28T02:00:00Z',
    foreman: null,
    waiting_for_erp: false,
    elsewhere: null,
    ...over,
  });

  it('offers what fits each problem', async () => {
    const answer: ProblemsOfDay = {
      open: [
        problem({}),
        problem({ punch_no: '102', problem: 'no_punch', in_at: null, elsewhere: 'P165' }),
        problem({ punch_no: '103', problem: 'no_foreman' }),
      ],
      settled: [],
      unknown: 3,
    };
    const { el } = await render(AttendanceProblemsPage, {
      problemProjects: () => of([project]),
      problems: () => of(answer),
    });
    const buttons = [...el.querySelectorAll('td.actions button')].map((b) => b.textContent.trim());
    // No times for someone who punched at another project.
    expect(buttons).toEqual(['Enter times', 'Was not here', 'No foreman needed']);
    expect(el.textContent).toContain('Punched at P165');
    expect(el.textContent).toContain('3 people who punched have no name');
  });

  it('saves times with the reason', async () => {
    const settle = vi.fn(() => of(undefined));
    const data: ProblemDialogData = {
      project: 'p1',
      date: '2026-12-28',
      problem: problem({}),
      kind: 'times',
    };
    const { click, fixture } = await render(ProblemDialog, { settle }, [
      { provide: MAT_DIALOG_DATA, useValue: data },
      { provide: MatDialogRef, useValue: { close: vi.fn() } },
    ]);
    await click('Save');
    expect(settle).not.toHaveBeenCalled();
    fixture.componentInstance['form'].setValue({
      in: '06:00',
      out: '17:30',
      reason: 'Machine off',
    });
    await click('Save');
    expect(settle).toHaveBeenCalledWith({
      project: 'p1',
      date: '2026-12-28',
      punch_no: '101',
      kind: 'times',
      in: '06:00',
      out: '17:30',
      reason: 'Machine off',
    });
  });
});

describe('chosenProject', () => {
  it('ignores a project the user may not use here', () => {
    const two = [project, { ...project, id: 'p2' }];
    expect(chosenProject(two, 'x', 'p2')).toBe('p2');
    expect(chosenProject(two, null, 'x')).toBeNull();
    expect(chosenProject([project], null, 'x')).toBe('p1');
  });
});
