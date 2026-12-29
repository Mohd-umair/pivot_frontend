import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { ApiUrl } from '../../core/http/api-url';
import { MonthOptions, MonthRecord } from './month.models';
import { Sum } from './report.models';

/** The manpower record of a month (manpower.view), confirmed with manpower.month. */
export abstract class MonthGateway {
  abstract options(): Observable<MonthOptions>;
  abstract record(project: string, month: string): Observable<MonthRecord>;
  /** The final report; only for a confirmed month. */
  abstract excel(project: string, month: string): Observable<Blob>;
  /** seen = the total on the screen: a record that changed since is not confirmed. */
  abstract confirm(
    project: string,
    month: string,
    seen: Sum,
    note: string | null,
  ): Observable<MonthRecord>;
  abstract reopen(project: string, month: string, reason: string): Observable<MonthRecord>;
}

interface Envelope<T> {
  readonly data: T;
}

const MONTH = 'manpower/month';

@Injectable()
export class HttpMonthGateway extends MonthGateway {
  private readonly http = inject(HttpClient);
  private readonly url = inject(ApiUrl);

  options(): Observable<MonthOptions> {
    return this.http
      .get<Envelope<MonthOptions>>(this.url.to(`${MONTH}/options`))
      .pipe(map((r) => r.data));
  }

  record(project: string, month: string): Observable<MonthRecord> {
    return this.http
      .get<Envelope<MonthRecord>>(this.url.to(MONTH), { params: this.params(project, month) })
      .pipe(map((r) => r.data));
  }

  excel(project: string, month: string): Observable<Blob> {
    return this.http.get(this.url.to(`${MONTH}/export.xlsx`), {
      params: this.params(project, month),
      responseType: 'blob',
    });
  }

  confirm(project: string, month: string, seen: Sum, note: string | null): Observable<MonthRecord> {
    return this.http
      .post<Envelope<MonthRecord>>(this.url.to(`${MONTH}/confirm`), {
        project,
        month,
        man_days: seen.people,
        minutes: seen.minutes,
        note,
      })
      .pipe(map((r) => r.data));
  }

  reopen(project: string, month: string, reason: string): Observable<MonthRecord> {
    return this.http
      .post<Envelope<MonthRecord>>(this.url.to(`${MONTH}/reopen`), { project, month, reason })
      .pipe(map((r) => r.data));
  }

  private params(project: string, month: string): HttpParams {
    return new HttpParams().set('project', project).set('month', month);
  }
}
