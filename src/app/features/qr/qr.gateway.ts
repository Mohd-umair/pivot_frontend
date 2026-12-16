import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, of, throwError } from 'rxjs';

import { ApiUrl } from '../../core/http/api-url';
import { Paged } from '../employees/employees.models';
import { HelmetTag, OldTagState, QrQuery, QrRow, ScanResult, StickerMode } from './qr.models';

/** Port for helmet QR: tag management, sticker sheets and scanning (bound in app.config.ts). */
export abstract class QrGateway {
  abstract list(query: QrQuery): Observable<Paged<QrRow>>;
  /** New tag, or a new code when one exists (the old tag stops working). */
  abstract issue(employeeId: string, oldTag?: OldTagState): Observable<HelmetTag>;
  abstract revoke(employeeId: string): Observable<void>;
  /** A4 sticker sheet PDF. "print" stamps printed_at; "preview" does not. */
  abstract stickers(employeeIds: readonly string[], mode: StickerMode): Observable<Blob>;
  /** Public: works signed in or not. An unknown or revoked tag resolves to `invalid`. */
  abstract scan(code: string): Observable<ScanResult>;
}

export function qrQueryParams(query: QrQuery): HttpParams {
  let params = new HttpParams()
    .set('with_tag', '1')
    .set('page', query.page)
    .set('per_page', query.per_page);
  if (query.search.trim() !== '') params = params.set('search', query.search.trim());
  if (query.project) params = params.append('project[]', query.project);
  if (query.tag) params = params.set('tag', query.tag);
  return params;
}

interface Envelope<T> {
  readonly data: T;
}

@Injectable()
export class HttpQrGateway extends QrGateway {
  private readonly http = inject(HttpClient);
  private readonly api = inject(ApiUrl);

  list(query: QrQuery): Observable<Paged<QrRow>> {
    return this.http.get<Paged<QrRow>>(this.api.to('employees'), {
      params: qrQueryParams(query),
    });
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
