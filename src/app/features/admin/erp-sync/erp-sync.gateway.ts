import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { ApiUrl } from '../../../core/http/api-url';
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
    let params = new HttpParams().set('page', page).set('per_page', perPage);
    if (search.trim() !== '') params = params.set('search', search.trim());
    return this.http.get<ErpSyncPage<ErpSyncError>>(
      this.url.to(`admin/erp-sync/runs/${encodeURIComponent(id)}/errors`),
      { params },
    );
  }
}
