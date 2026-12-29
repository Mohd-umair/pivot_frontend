import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { ApiUrl } from '../../core/http/api-url';
import { AbsentList, ManpowerReport, ReportOptions } from './report.models';

/** The Daily Manpower Report (manpower.view) and its absent list (confirmed with manpower.absent). */
export abstract class ReportGateway {
  abstract options(): Observable<ReportOptions>;
  abstract report(project: string, date: string): Observable<ManpowerReport>;
  abstract excel(project: string, date: string): Observable<Blob>;
  abstract absent(project: string, date: string): Observable<AbsentList>;
  /** people = how many the user saw: a list that changed since is not confirmed. */
  abstract confirmAbsent(project: string, date: string, people: number): Observable<AbsentList>;
}

interface Envelope<T> {
  readonly data: T;
}

const REPORT = 'manpower/report';

@Injectable()
export class HttpReportGateway extends ReportGateway {
  private readonly http = inject(HttpClient);
  private readonly url = inject(ApiUrl);

  options(): Observable<ReportOptions> {
    return this.http
      .get<Envelope<ReportOptions>>(this.url.to(`${REPORT}/options`))
      .pipe(map((r) => r.data));
  }

  report(project: string, date: string): Observable<ManpowerReport> {
    return this.http
      .get<Envelope<ManpowerReport>>(this.url.to(REPORT), { params: this.params(project, date) })
      .pipe(map((r) => r.data));
  }

  excel(project: string, date: string): Observable<Blob> {
    return this.http.get(this.url.to(`${REPORT}/export.xlsx`), {
      params: this.params(project, date),
      responseType: 'blob',
    });
  }

  absent(project: string, date: string): Observable<AbsentList> {
    return this.http
      .get<Envelope<AbsentList>>(this.url.to(`${REPORT}/absent`), {
        params: this.params(project, date),
      })
      .pipe(map((r) => r.data));
  }

  confirmAbsent(project: string, date: string, people: number): Observable<AbsentList> {
    return this.http
      .post<Envelope<AbsentList>>(this.url.to(`${REPORT}/absent`), { project, date, people })
      .pipe(map((r) => r.data));
  }

  private params(project: string, date: string): HttpParams {
    return new HttpParams().set('project', project).set('date', date);
  }
}
