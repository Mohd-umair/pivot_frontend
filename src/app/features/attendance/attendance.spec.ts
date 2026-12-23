import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { APP_CONFIG } from '../../core/config/app-config';
import { AttendanceGateway, HttpAttendanceGateway } from './attendance.gateway';
import { PunchDevice, deviceState, suggestible } from './attendance.models';

const project = {
  id: 'p1',
  code: 'P165',
  name: 'Site',
  status: 'active',
  is_head_office: false,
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
    http.verify();
  });
});
