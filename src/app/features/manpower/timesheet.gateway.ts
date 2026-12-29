import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { ApiUrl } from '../../core/http/api-url';
import { TimesheetImport, TimesheetMonth, TimesheetOptions } from './timesheet.models';

/** A supplier in one project and month (YYYY-MM). */
export interface TimesheetKey {
  readonly project: string;
  readonly month: string;
  readonly supplier: string;
}

/** Supplier timesheets (manpower.view), uploaded and settled with manpower.correct. */
export abstract class TimesheetGateway {
  abstract options(): Observable<TimesheetOptions>;
  abstract month(project: string, month: string): Observable<TimesheetMonth>;
  /** The Excel file to fill in, with the workers of the supplier. */
  abstract template(key: TimesheetKey): Observable<Blob>;
  /** save = false only checks the file. */
  abstract upload(key: TimesheetKey, file: File, save: boolean): Observable<TimesheetImport>;
  /** differences = how many the user saw: other ones are not settled. */
  abstract settle(
    key: TimesheetKey,
    punchNo: string,
    differences: number,
    reason: string,
  ): Observable<void>;
}

interface Envelope<T> {
  readonly data: T;
}

const TIMESHEETS = 'manpower/timesheets';

@Injectable()
export class HttpTimesheetGateway extends TimesheetGateway {
  private readonly http = inject(HttpClient);
  private readonly url = inject(ApiUrl);

  options(): Observable<TimesheetOptions> {
    return this.http
      .get<Envelope<TimesheetOptions>>(this.url.to(`${TIMESHEETS}/options`))
      .pipe(map((r) => r.data));
  }

  month(project: string, month: string): Observable<TimesheetMonth> {
    return this.http
      .get<Envelope<TimesheetMonth>>(this.url.to(TIMESHEETS), {
        params: new HttpParams().set('project', project).set('month', month),
      })
      .pipe(map((r) => r.data));
  }

  template(key: TimesheetKey): Observable<Blob> {
    return this.http.get(this.url.to(`${TIMESHEETS}/template.xlsx`), {
      params: new HttpParams({ fromObject: { ...key } }),
      responseType: 'blob',
    });
  }

  upload(key: TimesheetKey, file: File, save: boolean): Observable<TimesheetImport> {
    const body = new FormData();
    body.set('project', key.project);
    body.set('month', key.month);
    body.set('supplier', key.supplier);
    body.set('file', file);
    body.set('save', save ? '1' : '0');
    return this.http
      .post<Envelope<TimesheetImport>>(this.url.to(TIMESHEETS), body)
      .pipe(map((r) => r.data));
  }

  settle(
    key: TimesheetKey,
    punchNo: string,
    differences: number,
    reason: string,
  ): Observable<void> {
    return this.http
      .post<unknown>(this.url.to(`${TIMESHEETS}/settle`), {
        ...key,
        punch_no: punchNo,
        differences,
        reason,
      })
      .pipe(map(() => undefined));
  }
}
