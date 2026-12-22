import { HttpClient, HttpParams, HttpResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, from, map, switchMap, throwError } from 'rxjs';

import { ApiUrl } from '../../../core/http/api-url';
import { DownloadedFile, fileNameFrom, withJsonBody } from '../../reports/reports.gateway';
import { ErpSyncError, ErpSyncPage, ErpSyncRun } from './erp-sync.models';

/** Admin > ERP sync API (backend: can:erp.sync). */
export abstract class ErpSyncGateway {
  abstract runs(page: number, perPage: number): Observable<ErpSyncPage<ErpSyncRun>>;
  abstract run(id: string): Observable<ErpSyncRun>;
  /** "Sync now"; dryRun = try without saving. Answers at once with the queued run. */
  abstract start(dryRun: boolean): Observable<ErpSyncRun>;
  abstract errors(
    id: string,
    page: number,
    perPage: number,
    search: string,
  ): Observable<ErpSyncPage<ErpSyncError>>;
  /** Every problem of a sync that matches the search, as an Excel file. */
  abstract exportErrors(id: string, search: string): Observable<DownloadedFile>;
}

function searchParams(search: string): HttpParams {
  return search.trim() === '' ? new HttpParams() : new HttpParams().set('search', search.trim());
}

interface Envelope<T> {
  readonly data: T;
}

@Injectable()
export class HttpErpSyncGateway extends ErpSyncGateway {
  private readonly http = inject(HttpClient);
  private readonly url = inject(ApiUrl);

  runs(page: number, perPage: number): Observable<ErpSyncPage<ErpSyncRun>> {
    const params = new HttpParams().set('page', page).set('per_page', perPage);
    return this.http.get<ErpSyncPage<ErpSyncRun>>(this.url.to('admin/erp-sync/runs'), { params });
  }

  run(id: string): Observable<ErpSyncRun> {
    return this.http
      .get<Envelope<ErpSyncRun>>(this.url.to(`admin/erp-sync/runs/${encodeURIComponent(id)}`))
      .pipe(map((r) => r.data));
  }

  start(dryRun: boolean): Observable<ErpSyncRun> {
    return this.http
      .post<Envelope<ErpSyncRun>>(this.url.to('admin/erp-sync/runs'), { dry_run: dryRun })
      .pipe(map((r) => r.data));
  }

  errors(
    id: string,
    page: number,
    perPage: number,
    search: string,
  ): Observable<ErpSyncPage<ErpSyncError>> {
    const params = searchParams(search).set('page', page).set('per_page', perPage);
    return this.http.get<ErpSyncPage<ErpSyncError>>(
      this.url.to(`admin/erp-sync/runs/${encodeURIComponent(id)}/errors`),
      { params },
    );
  }

  exportErrors(id: string, search: string): Observable<DownloadedFile> {
    return this.http
      .get(this.url.to(`admin/erp-sync/runs/${encodeURIComponent(id)}/errors.xlsx`), {
        params: searchParams(search),
        responseType: 'blob',
        observe: 'response',
      })
      .pipe(
        map((res: HttpResponse<Blob>) => ({
          blob: res.body ?? new Blob(),
          fileName:
            fileNameFrom(res.headers.get('content-disposition')) ?? 'erp-sync-problems.xlsx',
        })),
        catchError((err: unknown) =>
          from(withJsonBody(err)).pipe(switchMap((e) => throwError(() => e))),
        ),
      );
  }
}
