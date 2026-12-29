import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { Permission } from '../../core/auth/auth.models';
import { signedInWith } from '../../core/auth/auth.testing';
import { ProjectContextService } from '../../core/project/project-context.service';
import { MonthGateway } from './month.gateway';
import { MonthRecord, lastMonths, monthName } from './month.models';
import { MonthPage } from './month.page';
import { ReasonDialog, ReasonDialogData } from './reason.dialog';
import { TimesheetGateway } from './timesheet.gateway';
import { SupplierMonth, TimesheetMonth } from './timesheet.models';
import { SupplierTimesheetsPage } from './timesheets.page';

const project = {
  id: 'p1',
  code: 'P164',
  name: 'Site',
  status: 'active',
  is_head_office: false,
  group: 'project',
} as const;

const supplier: SupplierMonth = {
  id: 's1',
  supplier: 'Demo Supplier',
  timesheet: { file: 'dec.xlsx', by: 'Sara', at: '2027-01-02T05:00:00Z' },
  workers: 2,
  theirs: { days: 2, minutes: 1260 },
  ours: { days: 1, minutes: 600 },
  open: 1,
  settled: 0,
  people: [
    {
      punch_no: '285001',
      name: 'Hired One',
      trade: 'Mason',
      note: null,
      theirs: { days: 2, minutes: 1260 },
      ours: { days: 1, minutes: 600 },
      differences: [
        { day: 2, kind: 'no_punch', theirs: 600, ours: null, elsewhere: 'P165' },
        { day: 3, kind: 'more_hours', theirs: 660, ours: 600, elsewhere: null },
      ],
      settled: null,
    },
    {
      punch_no: '285002',
      name: 'Hired Two',
      trade: null,
      note: null,
      theirs: { days: 0, minutes: 0 },
      ours: { days: 0, minutes: 0 },
      differences: [],
      settled: null,
    },
  ],
};

const record: MonthRecord = {
  own: { people: 1200, minutes: 720000 },
  supplier: { people: 1, minutes: 600 },
  days: [
    {
      date: '2026-12-01',
      own: { people: 1200, minutes: 720000 },
      supplier: { people: 1, minutes: 600 },
    },
  ],
  suppliers: [{ ...supplier, open: 0, settled: 1 }],
  open: {
    teams_sent: 1,
    teams_returned: 0,
    teams_not_sent: 0,
    no_hours: 0,
    no_team: 0,
    no_timesheet: ['Other Supplier'],
    differences: 0,
  },
  over: true,
  confirmation: null,
  reopened: [],
};

/** The reason dialog answers at once with "Because". */
const dialog = {
  open: vi.fn((_: unknown, config: { data: ReasonDialogData }) => {
    config.data.save('Because').subscribe();
    return { afterClosed: () => of(true) };
  }),
};

async function render(
  page: typeof MonthPage | typeof SupplierTimesheetsPage,
  gateway: object,
  permissions: readonly Permission[] | 'all',
) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      signedInWith(permissions),
      { provide: page === MonthPage ? MonthGateway : TimesheetGateway, useValue: gateway },
      { provide: ProjectContextService, useValue: { selectedId: () => null } },
      { provide: MatDialog, useValue: dialog },
    ],
  });
  const fixture = TestBed.createComponent<MonthPage | SupplierTimesheetsPage>(page);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const button = (name: string) =>
    [...el.querySelectorAll('button')].find((b) => b.textContent.trim().endsWith(name));
  return {
    text: () => (el.textContent ?? '').replace(/\s+/g, ' '),
    button,
    click: async (name: string) => {
      button(name)?.click();
      await fixture.whenStable();
    },
  };
}

describe('MonthPage', () => {
  const page = (r: MonthRecord, permissions: readonly Permission[] | 'all' = 'all') => {
    const gateway = {
      options: () => of({ projects: [project] }),
      record: () => of(r),
      confirm: vi.fn(() => of(r)),
      reopen: vi.fn(() => of(r)),
    };
    return render(MonthPage, gateway, permissions).then((x) => ({ ...x, gateway }));
  };

  it('confirms with the total the user saw and the note about what is open', async () => {
    const { text, click, button, gateway } = await page(record);
    expect(text()).toContain('1 team of a day waits for the engineer.');
    expect(text()).toContain('No timesheet from Other Supplier.');
    expect(button('Final report')?.disabled).toBe(true);
    await click('Confirm month');
    expect(gateway.confirm).toHaveBeenCalledWith(
      'p1',
      expect.stringMatching(/^\d{4}-\d{2}$/),
      { people: 1201, minutes: 720600 },
      'Because',
    );
  });

  it('waits for the differences to be settled', async () => {
    const { text, button } = await page({ ...record, open: { ...record.open, differences: 3 } });
    expect(text()).toContain('3 workers differ');
    expect(button('Confirm month')?.disabled).toBe(true);
  });

  it('shows a confirmed month and what changed after it', async () => {
    const { text, click, button, gateway } = await page({
      ...record,
      confirmation: {
        by: 'Omar',
        at: '2027-01-02T05:00:00Z',
        note: 'Fine',
        now: { own: { people: 1201, minutes: 720600 }, supplier: record.supplier },
      },
    });
    expect(text()).toContain('by Omar on 02-Jan-2027 09:00');
    expect(text()).toContain('it is now 1,202 man-days');
    expect(button('Final report')?.disabled).toBe(false);
    await click('Open again');
    expect(gateway.reopen).toHaveBeenCalledWith('p1', expect.any(String), 'Because');
  });

  it('leaves confirming to those who may', async () => {
    const { button } = await page(record, ['manpower.month.reopen']);
    expect(button('Confirm month')).toBeUndefined();
    expect(button('Final report')).toBeUndefined();
  });
});

describe('SupplierTimesheetsPage', () => {
  const page = (answer: TimesheetMonth, permissions: readonly Permission[] | 'all' = 'all') => {
    const gateway = {
      options: () => of({ projects: [project], suppliers: [] }),
      month: () => of(answer),
      settle: vi.fn(() => of(undefined)),
    };
    return render(SupplierTimesheetsPage, gateway, permissions).then((x) => ({ ...x, gateway }));
  };

  it('opens a supplier on the workers who differ and settles one', async () => {
    const { text, click, gateway } = await page({ closed: false, suppliers: [supplier] });
    expect(text()).toContain('1 worker differs');
    await click('Open');
    expect(text()).toContain('No punch (timesheet 10 h, punched at P165)');
    expect(text()).toContain('More hours than the punches (timesheet 11 h, punches 10 h)');
    expect(text()).not.toContain('Hired Two');
    await click('Settle');
    expect(gateway.settle).toHaveBeenCalledWith(
      expect.objectContaining({ project: 'p1', supplier: 's1' }),
      '285001',
      2,
      'Because',
    );
    await click('All workers');
    expect(text()).toContain('Hired Two');
  });

  it('keeps Upload and Settle apart', async () => {
    const { button, click } = await page({ closed: false, suppliers: [supplier] }, [
      'manpower.timesheets.import',
    ]);
    expect(button('Upload timesheet')).toBeDefined();
    await click('Open');
    expect(button('Settle')).toBeUndefined();
  });

  it('has nothing to change in a confirmed month', async () => {
    const { text, click, button } = await page({ closed: true, suppliers: [supplier] });
    expect(text()).toContain('is confirmed, so nothing can be changed');
    expect(button('Upload timesheet')).toBeUndefined();
    await click('Open');
    expect(button('Settle')).toBeUndefined();
  });
});

it('saves the reason that was typed, and nothing without one', async () => {
  const save = vi.fn(() => of(true));
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      {
        provide: MAT_DIALOG_DATA,
        useValue: { title: 'T', about: [], label: 'Reason', button: 'Save', save },
      },
      { provide: MatDialogRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(ReasonDialog);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  // A form Angular does not handle would reload the page here.
  const submit = () => {
    const event = new Event('submit', { cancelable: true });
    el.querySelector('form')?.dispatchEvent(event);
    return event.defaultPrevented;
  };
  expect(submit()).toBe(true);
  expect(save).not.toHaveBeenCalled();
  const box = el.querySelector('textarea');
  if (!box) throw new Error('no text box');
  box.value = ' Agreed ';
  box.dispatchEvent(new Event('input'));
  submit();
  expect(save).toHaveBeenCalledWith('Agreed');
  expect(close).toHaveBeenCalledWith(true);
});

it('names months and lists the last ones', () => {
  expect(monthName('2026-12')).toBe('December 2026');
  expect(lastMonths('2027-01-31').slice(0, 3)).toEqual(['2027-01', '2026-12', '2026-11']);
  expect(lastMonths('2027-01-31')).toHaveLength(13);
});
