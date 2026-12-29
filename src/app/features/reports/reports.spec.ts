import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { APP_CONFIG, parseAppConfig } from '../../core/config/app-config';
import { apiErrorMessage } from '../../shared/http/api-error';
import { auditParams } from '../admin/settings/settings.gateways';
import { auditValue } from '../admin/audit/audit.page';
import { DownloadedFile, HttpReportsGateway, fileNameFrom } from './reports.gateway';

describe('fileNameFrom', () => {
  it('reads the file name from Content-Disposition, never a path', () => {
    expect(fileNameFrom('attachment; filename=employees-2026-12-15.xlsx')).toBe(
      'employees-2026-12-15.xlsx',
    );
    expect(fileNameFrom('attachment; filename="compliance-2026-12-15.xlsx"')).toBe(
      'compliance-2026-12-15.xlsx',
    );
    expect(fileNameFrom("attachment; filename*=UTF-8''..%2F..%2Fevil.xlsx")).toBe('evil.xlsx');
    expect(fileNameFrom(null)).toBeNull();
  });
});

describe('HttpReportsGateway', () => {
  let gateway: HttpReportsGateway;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: APP_CONFIG,
          useValue: parseAppConfig({
            apiBaseUrl: '/api/v1',
            scanBaseUrl: 'http://localhost:4200/s',
            envName: 'development',
            logLevel: 'debug',
            sentryDsn: null,
            featureFlags: {},
            sessionIdleTimeoutMinutes: 60,
          }),
        },
        provideHttpClient(),
        provideHttpClientTesting(),
        HttpReportsGateway,
      ],
    });
    gateway = TestBed.inject(HttpReportsGateway);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  it('sends the list filters and sort, and names the file from the response', () => {
    let result: DownloadedFile | undefined;
    gateway
      .download('employees', {
        search: ' Ravi ',
        project: ['p1', 'p2'],
        status: ['active'],
        compliance: null,
        sort: 'full_name',
        direction: 'desc',
      })
      .subscribe((r) => (result = r));

    const req = backend.expectOne((r) => r.url === '/api/v1/exports/employees.xlsx');
    expect(req.request.responseType).toBe('blob');
    expect(req.request.params.get('search')).toBe('Ravi');
    expect(req.request.params.getAll('project[]')).toEqual(['p1', 'p2']);
    expect(req.request.params.getAll('status[]')).toEqual(['active']);
    expect(req.request.params.has('compliance')).toBe(false);
    expect(req.request.params.get('sort')).toBe('full_name');
    req.flush(new Blob(['xlsx']), {
      headers: { 'Content-Disposition': 'attachment; filename=employees-2026-12-15.xlsx' },
    });

    expect(result?.fileName).toBe('employees-2026-12-15.xlsx');
  });

  it('turns a JSON error inside a blob back into a readable message', async () => {
    const failure = new Promise<unknown>((resolve) =>
      gateway.download('compliance', {}).subscribe({ error: resolve }),
    );
    backend
      .expectOne((r) => r.url === '/api/v1/exports/compliance.xlsx')
      .flush(
        new Blob([JSON.stringify({ message: 'x', errors: { compliance: ['Pick a status.'] } })]),
        { status: 422, statusText: 'Unprocessable Content' },
      );

    const err = await failure;
    expect(err).toBeInstanceOf(HttpErrorResponse);
    expect(apiErrorMessage(err)).toBe('Pick a status.');
  });
});

describe('audit helpers', () => {
  it('shows logged values as readable text', () => {
    expect(auditValue(null)).toBe('—');
    expect(auditValue(true)).toBe('Yes');
    expect(auditValue('health_register')).toBe('health register');
    expect(auditValue('2026-12-15')).toBe('2026-12-15');
    expect(auditValue({ added: ['employees.list.edit'], removed: [] })).toBe(
      'added: employees.list.edit; removed: ',
    );
  });

  it('leaves empty filters out of the query', () => {
    const params = auditParams({ page: 2, per_page: 25, log: null, user: '', from: '2026-12-01' });
    expect(params.keys()).toEqual(['page', 'per_page', 'from']);
  });
});
