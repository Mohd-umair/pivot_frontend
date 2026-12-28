import { HttpClient, HttpParams, HttpResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, from, map, switchMap, throwError } from 'rxjs';

import { ApiUrl } from '../../core/http/api-url';
import { DownloadedFile, fileNameFrom, withJsonBody } from '../reports/reports.gateway';
import {
  AttendanceSyncStatus,
  DailyAttendancePage,
  DailyAttendanceQuery,
  OtherSitePage,
  OtherSiteQuery,
  PunchDevice,
  PunchDevicePayload,
  PunchDevicesAnswer,
  TransferRequestPage,
  TransferRequestQuery,
  TransferRequestRow,
} from './attendance.models';

/** Daily attendance (manpower.view), punch devices (attendance.devices), workers at another site (attendance.view), transfer requests (transfers.approve). */
export abstract class AttendanceGateway {
  abstract devices(): Observable<PunchDevicesAnswer>;
  abstract updateDevice(id: string, payload: PunchDevicePayload): Observable<PunchDevice>;
  /** Sets the suggested projects on devices that have none; answers how many. */
  abstract useSuggestions(): Observable<number>;
  /** "Update now": queued, answers at once. */
  abstract sync(): Observable<AttendanceSyncStatus>;
  /** Who worked on a day (manpower.view). */
  abstract daily(
    query: DailyAttendanceQuery,
    page: number,
    perPage: number,
  ): Observable<DailyAttendancePage>;
  abstract otherSite(
    query: OtherSiteQuery,
    page: number,
    perPage: number,
  ): Observable<OtherSitePage>;
  abstract downloadOtherSite(query: OtherSiteQuery): Observable<DownloadedFile>;
  abstract transferRequests(
    query: TransferRequestQuery,
    page: number,
    perPage: number,
  ): Observable<TransferRequestPage>;
  /** OK: transfers the worker to `project` from today. */
  abstract approveTransfer(id: string, project: string): Observable<TransferRequestRow>;
  abstract rejectTransfer(id: string, note: string): Observable<TransferRequestRow>;
}

function queryParams(q: OtherSiteQuery): HttpParams {
  let params = new HttpParams().set('min_days', q.min_days);
  if (q.project) params = params.set('project', q.project);
  if (q.search.trim()) params = params.set('search', q.search.trim());
  return params;
}

interface Envelope<T> {
  readonly data: T;
}

@Injectable()
export class HttpAttendanceGateway extends AttendanceGateway {
  private readonly http = inject(HttpClient);
  private readonly url = inject(ApiUrl);

  devices(): Observable<PunchDevicesAnswer> {
    return this.http.get<PunchDevicesAnswer>(this.url.to('admin/attendance/devices'));
  }

  updateDevice(id: string, payload: PunchDevicePayload): Observable<PunchDevice> {
    return this.http
      .patch<Envelope<PunchDevice>>(
        this.url.to(`admin/attendance/devices/${encodeURIComponent(id)}`),
        payload,
      )
      .pipe(map((r) => r.data));
  }

  useSuggestions(): Observable<number> {
    return this.http
      .post<Envelope<{ readonly set: number }>>(
        this.url.to('admin/attendance/devices/suggestions'),
        {},
      )
      .pipe(map((r) => r.data.set));
  }

  sync(): Observable<AttendanceSyncStatus> {
    return this.http
      .post<Envelope<AttendanceSyncStatus>>(this.url.to('admin/attendance/sync'), {})
      .pipe(map((r) => r.data));
  }

  daily(q: DailyAttendanceQuery, page: number, perPage: number): Observable<DailyAttendancePage> {
    let params = new HttpParams().set('date', q.date).set('page', page).set('per_page', perPage);
    if (q.project) params = params.set('project', q.project);
    if (q.who) params = params.set('who', q.who);
    if (q.show) params = params.set('show', q.show);
    if (q.search.trim()) params = params.set('search', q.search.trim());
    return this.http.get<DailyAttendancePage>(this.url.to('attendance/daily'), { params });
  }

  otherSite(query: OtherSiteQuery, page: number, perPage: number): Observable<OtherSitePage> {
    return this.http.get<OtherSitePage>(this.url.to('attendance/other-site'), {
      params: queryParams(query).set('page', page).set('per_page', perPage),
    });
  }

  transferRequests(
    q: TransferRequestQuery,
    page: number,
    perPage: number,
  ): Observable<TransferRequestPage> {
    let params = new HttpParams().set('list', q.list).set('page', page).set('per_page', perPage);
    if (q.project) params = params.set('project', q.project);
    if (q.search.trim()) params = params.set('search', q.search.trim());
    return this.http.get<TransferRequestPage>(this.url.to('attendance/transfer-requests'), {
      params,
    });
  }

  approveTransfer(id: string, project: string): Observable<TransferRequestRow> {
    return this.decide(id, 'approve', { project });
  }

  rejectTransfer(id: string, note: string): Observable<TransferRequestRow> {
    return this.decide(id, 'reject', { note: note.trim() || null });
  }

  private decide(
    id: string,
    action: 'approve' | 'reject',
    body: object,
  ): Observable<TransferRequestRow> {
    return this.http
      .post<Envelope<TransferRequestRow>>(
        this.url.to(`attendance/transfer-requests/${encodeURIComponent(id)}/${action}`),
        body,
      )
      .pipe(map((r) => r.data));
  }

  downloadOtherSite(query: OtherSiteQuery): Observable<DownloadedFile> {
    return this.http
      .get(this.url.to('attendance/other-site.xlsx'), {
        params: queryParams(query),
        responseType: 'blob',
        observe: 'response',
      })
      .pipe(
        map((res: HttpResponse<Blob>) => ({
          blob: res.body ?? new Blob(),
          fileName: fileNameFrom(res.headers.get('content-disposition')) ?? 'at-another-site.xlsx',
        })),
        catchError((err: unknown) =>
          from(withJsonBody(err)).pipe(switchMap((e) => throwError(() => e))),
        ),
      );
  }
}
