import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { Permission } from '../../core/auth/auth.models';
import { signedInWith } from '../../core/auth/auth.testing';
import { ProjectContextService } from '../../core/project/project-context.service';
import { TeamChoiceData, TeamChoiceDialog, addDays } from './team-choice.dialog';
import { TeamGateway } from './team.gateway';
import { TeamDay, TeamOptions } from './team.models';
import { TeamPage } from './team.page';

const project = {
  id: 'p1',
  code: 'P164',
  name: 'Site',
  status: 'active',
  is_head_office: false,
  group: 'project',
} as const;
const options: TeamOptions = {
  projects: [project],
  categories: [
    { id: 'direct', name: 'Direct Labor' },
    { id: 'rework', name: 'Rework' },
  ],
};
const day: TeamDay = {
  date: '2026-12-29',
  can_change: true,
  sent: null,
  returned: [],
  team: [
    {
      punch_no: '101',
      name: 'Ali',
      trade: 'Mason',
      supplier: null,
      in_at: null,
      zone: { id: 'z1', name: 'Zone A' },
      category: 'direct',
      until: '2026-12-31',
    },
  ],
  others: [
    {
      punch_no: '102',
      name: 'Ravi',
      trade: 'Helper',
      supplier: 'Al Noor',
      in_at: '2026-12-29T02:00:00+00:00',
      foreman: null,
    },
    {
      punch_no: '103',
      name: 'Sunil',
      trade: null,
      supplier: null,
      in_at: '2026-12-29T02:00:00+00:00',
      foreman: { name: 'Omar', project: 'P164' },
    },
  ],
  unknown: 2,
  zones: [{ id: 'z1', name: 'Zone A' }],
};

describe('TeamPage', () => {
  async function page(
    gateway: object,
    answer: unknown,
    permissions: readonly Permission[] | 'all' = 'all',
  ) {
    const open = vi.fn<(...args: unknown[]) => object>(() => ({ afterClosed: () => of(answer) }));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        signedInWith(permissions),
        {
          provide: TeamGateway,
          useValue: { options: () => of(options), day: () => of(day), ...gateway },
        },
        { provide: MatDialog, useValue: { open } },
        { provide: ProjectContextService, useValue: { selectedId: () => null } },
      ],
    });
    const fixture = TestBed.createComponent(TeamPage);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const click = async (text: string) => {
      [...el.querySelectorAll<HTMLElement>('button, label')]
        .find((b) => b.textContent.includes(text))
        ?.click();
      await fixture.whenStable();
    };
    return { el, open, click };
  }

  it('adds free workers and says who is in another team', async () => {
    const taken = [{ punch_no: '103', name: 'Sunil', foreman: 'Omar', project: 'P164', days: 1 }];
    const { el, open, click } = await page({}, { saved: 1, taken });
    expect(el.textContent).toContain('No punch here');

    await click('Workers on site');
    expect(el.textContent).toContain('With Omar, P164');
    expect(el.textContent).toContain('2 people who punched have no name');
    const boxes = el.querySelectorAll<HTMLInputElement>('input[type=checkbox]');
    expect([...boxes].map((b) => b.disabled)).toEqual([false, true]);

    await click('Ravi');
    await click('Add to my team');
    expect(open.mock.calls[0][1]).toEqual({
      data: expect.objectContaining({ people: ['102'], change: null, project: 'p1' }) as unknown,
    });
    expect(el.textContent).toContain('Sunil: Omar, P164 (1 day)');
    expect(el.textContent).not.toContain('1 chosen');
  });

  it('lets one person choose and another send', async () => {
    const send = await page({}, null, ['manpower.team.view', 'manpower.team.send']);
    expect(send.el.querySelector<HTMLInputElement>('input[type=checkbox]')?.disabled).toBe(true);
    expect(send.el.textContent).toContain('Send to engineer');

    TestBed.resetTestingModule();
    const edit = await page({}, null, ['manpower.team.view', 'manpower.team.edit']);
    expect(edit.el.querySelector<HTMLInputElement>('input[type=checkbox]')?.disabled).toBe(false);
    expect(edit.el.textContent).not.toContain('Send to engineer');
  });

  it('removes on this and later days when asked', async () => {
    const remove = vi.fn(() => of(undefined));
    const { open, click } = await page({ remove }, true);
    await click('Ali');
    await click('Remove');
    expect(open.mock.calls[0][1]).toEqual({ data: { count: 1, hasLater: true } });
    expect(remove).toHaveBeenCalledWith('p1', '2026-12-29', ['101'], true);
  });
});

describe('TeamChoiceDialog', () => {
  it('asks for the category and saves for one day by default', async () => {
    const data: TeamChoiceData = {
      project: 'p1',
      date: '2026-12-29',
      people: ['102'],
      zones: day.zones,
      categories: options.categories,
      change: null,
    };
    const choose = vi.fn(() => of({ saved: 1, taken: [] }));
    const close = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: MatDialogRef, useValue: { close } },
        { provide: TeamGateway, useValue: { choose } },
      ],
    });
    const fixture = TestBed.createComponent(TeamChoiceDialog);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const save = el.querySelector<HTMLButtonElement>('button[type=submit]');
    save?.click();
    await fixture.whenStable();
    expect(el.textContent).toContain('Choose the category.');

    fixture.componentInstance['form'].controls.category.setValue('direct');
    save?.click();
    expect(choose).toHaveBeenCalledWith({
      project: 'p1',
      date: '2026-12-29',
      until: '2026-12-29',
      people: ['102'],
      zone: 'z1',
      category: 'direct',
    });
    expect(close).toHaveBeenCalled();
  });

  it('counts days over the end of a month', () => {
    expect(addDays('2026-12-29', 30)).toBe('2027-01-28');
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
  });
});
