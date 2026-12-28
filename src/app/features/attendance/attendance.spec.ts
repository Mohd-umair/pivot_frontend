import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { of } from 'rxjs';

import { APP_CONFIG } from '../../core/config/app-config';
import { Project } from '../../core/project/project.models';
import { AttendanceGateway, HttpAttendanceGateway } from './attendance.gateway';
import {
  PunchDevice,
  TransferRequestRow,
  deviceState,
  suggestible,
  workedHours,
} from './attendance.models';
import { TransferDecisionData, TransferDecisionDialog } from './transfer-decision.dialog';

const project = {
  id: 'p1',
  code: 'P165',
  name: 'Site',
  status: 'active',
  is_head_office: false,
  group: 'project',
} as const;

function device(over: Partial<PunchDevice>): PunchDevice {
  return {
    id: 'd',
    serial: 'SN',
    name: 'P-165 - Face L1',
    area: 'Workers',
    counted: true,
    projects: [],
    suggested: ['p1'],
    name_changed: false,
    clock_wrong: false,
    last_punch_at: null,
    ...over,
  };
}

describe('punch devices', () => {
  it('says what a device still needs', () => {
    expect(deviceState(device({}))).toBe('needs_project');
    expect(deviceState(device({ projects: [project] }))).toBe('ready');
    expect(deviceState(device({ counted: false }))).toBe('not_counted');
  });

  it('counts only devices that "Use suggestions" would change', () => {
    expect(
      suggestible([
        device({}),
        device({ projects: [project] }),
        device({ counted: false }),
        device({ suggested: [] }),
      ]),
    ).toBe(1);
  });
});

describe('workedHours', () => {
  it('writes minutes as hours and minutes', () => {
    expect(workedHours(635)).toBe('10 h 35 min');
    expect(workedHours(null)).toBe('—');
  });
});

describe('HttpAttendanceGateway', () => {
  it('sends only the filters that are set', () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: APP_CONFIG, useValue: { apiBaseUrl: '/api/v1' } },
        { provide: AttendanceGateway, useClass: HttpAttendanceGateway },
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    const gateway = TestBed.inject(AttendanceGateway);

    gateway.otherSite({ project: null, min_days: 2, search: ' ' }, 1, 50).subscribe();
    const req = http.expectOne((r) => r.url.endsWith('attendance/other-site'));
    expect(req.request.params.toString()).toBe('min_days=2&page=1&per_page=50');

    gateway
      .daily(
        { date: '2026-12-22', project: 'p1', who: 'unknown', show: null, search: ' 28 ' },
        2,
        25,
      )
      .subscribe();
    const daily = http.expectOne((r) => r.url.endsWith('attendance/daily'));
    expect(daily.request.params.toString()).toBe(
      'date=2026-12-22&page=2&per_page=25&project=p1&who=unknown&search=28',
    );
    http.verify();
  });
});

describe('TransferDecisionDialog', () => {
  const p2 = { ...project, id: 'p2', code: 'P166' };
  const request = (sites: readonly Project[]): TransferRequestRow => ({
    id: 'r1',
    status: 'pending',
    employee: {
      id: 'e1',
      employee_no: '100200',
      full_name: 'Ramesh Thapa',
      contract_type: 'LABOUR',
      position: { title: 'Mason' },
      status: 'active',
      project: { ...project, code: 'P172' },
      can_open: false,
    },
    from_project: null,
    to_project: null,
    site: { device: 'Gate', projects: sites },
    choices: sites,
    days: 2,
    since: '2026-12-22',
    last_punch_at: '2026-12-23T03:00:00+00:00',
    decided_at: null,
    decided_by: null,
    note: null,
  });

  async function press(data: TransferDecisionData) {
    const approveTransfer = vi.fn(() => of(data.request));
    const rejectTransfer = vi.fn(() => of(data.request));
    const close = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: MatDialogRef, useValue: { close } },
        { provide: AttendanceGateway, useValue: { approveTransfer, rejectTransfer } },
      ],
    });
    const fixture = TestBed.createComponent(TransferDecisionDialog);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    el.querySelector<HTMLButtonElement>('button[type=submit]')?.click();
    await fixture.whenStable();
    return { approveTransfer, rejectTransfer, close, el };
  }

  it('transfers to the only project of the site', async () => {
    const { approveTransfer, close } = await press({
      request: request([project]),
      action: 'approve',
    });
    expect(approveTransfer).toHaveBeenCalledWith('r1', 'p1');
    expect(close).toHaveBeenCalled();
  });

  it('asks for the project at a shared gate', async () => {
    const { approveTransfer, el } = await press({
      request: request([project, p2]),
      action: 'approve',
    });
    expect(approveTransfer).not.toHaveBeenCalled();
    expect(el.textContent).toContain('Choose the new project.');
  });

  it('rejects without a project', async () => {
    const { rejectTransfer } = await press({ request: request([project, p2]), action: 'reject' });
    expect(rejectTransfer).toHaveBeenCalledWith('r1', '');
  });
});
