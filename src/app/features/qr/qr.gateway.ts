import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, of, throwError } from 'rxjs';

import { ApiUrl } from '../../core/http/api-url';
import { Paged } from '../employees/employees.models';
import {
  HelmetTag,
  OldTagState,
  QrFilters,
  QrQuery,
  QrRow,
  QrSelectable,
  QrSummary,
  ScanResult,
  StickerMode,
} from './qr.models';

/** Port for helmet QR: tag management, sticker sheets and scanning (bound in app.config.ts). */
export abstract class QrGateway {
  /** Workers on projects where the user may manage QR tags, each with the active tag. */
  abstract list(query: QrQuery): Observable<Paged<QrRow>>;
  abstract summary(filters: QrFilters): Observable<QrSummary>;
  /** Ids of every worker that matches, up to one print run. */
  abstract selectable(filters: QrFilters): Observable<QrSelectable>;
  /** New tag, or a new code when one exists (the old tag stops working). */
  abstract issue(employeeId: string, oldTag?: OldTagState): Observable<HelmetTag>;
  abstract revoke(employeeId: string): Observable<void>;
  /** A4 sticker sheet PDF. "print" stamps printed_at; "preview" does not. */
  abstract stickers(employeeIds: readonly string[], mode: StickerMode): Observable<Blob>;
  /** Public: works signed in or not. An unknown or revoked tag resolves to `invalid`. */
  abstract scan(code: string): Observable<ScanResult>;
}

/** Workers still on the books; "include left" drops the status filter. */
const CURRENT_STATUSES = ['active', 'on_leave'] as const;

export function qrFilterParams(filters: QrFilters, params = new HttpParams()): HttpParams {
  if (filters.search.trim() !== '') params = params.set('search', filters.search.trim());
  if (filters.project) params = params.append('project[]', filters.project);
  if (filters.tag) params = params.set('tag', filters.tag);
  if (!filters.includeLeft) {
    for (const status of CURRENT_STATUSES) params = params.append('status[]', status);
  }
  return params;
}

export function qrQueryParams(query: QrQuery): HttpParams {
  return qrFilterParams(
    query,
    new HttpParams().set('page', query.page).set('per_page', query.per_page),
  );
}

interface Envelope<T> {
  readonly data: T;
}

@Injectable()
export class HttpQrGateway extends QrGateway {
  private readonly http = inject(HttpClient);
  private readonly api = inject(ApiUrl);

  list(query: QrQuery): Observable<Paged<QrRow>> {
    return this.http.get<Paged<QrRow>>(this.api.to('helmet-tags'), {
      params: qrQueryParams(query),
    });
  }

  summary(filters: QrFilters): Observable<QrSummary> {
    return this.http
      .get<Envelope<QrSummary>>(this.api.to('helmet-tags/summary'), {
        params: qrFilterParams({ ...filters, tag: null }),
      })
      .pipe(map((r) => r.data));
  }

  selectable(filters: QrFilters): Observable<QrSelectable> {
    return this.http
      .get<Envelope<QrSelectable>>(this.api.to('helmet-tags/ids'), {
        params: qrFilterParams(filters),
      })
      .pipe(map((r) => r.data));
  }

  issue(employeeId: string, oldTag?: OldTagState): Observable<HelmetTag> {
    return this.http
      .post<Envelope<HelmetTag>>(
        this.api.to(`employees/${encodeURIComponent(employeeId)}/helmet-tag`),
        oldTag ? { old_tag: oldTag } : {},
      )
      .pipe(map((r) => r.data));
  }

  revoke(employeeId: string): Observable<void> {
    return this.http
      .delete(this.api.to(`employees/${encodeURIComponent(employeeId)}/helmet-tag`))
      .pipe(map(() => undefined));
  }

  stickers(employeeIds: readonly string[], mode: StickerMode): Observable<Blob> {
    return this.http.post(
      this.api.to('helmet-tags/print'),
      { employee_ids: employeeIds, mode },
      { responseType: 'blob' },
    );
  }

  scan(code: string): Observable<ScanResult> {
    return this.http
      .get<Envelope<ScanResult>>(this.api.to(`scan/${encodeURIComponent(code)}`))
      .pipe(
        map((r) => r.data),
        catchError((err: unknown) =>
          err instanceof HttpErrorResponse && err.status === 404
            ? of({ access: 'invalid' } as const)
            : throwError(() => err),
        ),
      );
  }
}
