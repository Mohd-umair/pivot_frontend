import { HttpClient, HttpParams, HttpResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, from, map, switchMap, throwError } from 'rxjs';

import { ApiUrl } from '../../core/http/api-url';
import { DownloadedFile, fileNameFrom, withJsonBody } from '../reports/reports.gateway';
import {
  PpeImport,
  PpeImportOptions,
  PpeItem,
  PpeItemPayload,
  PpeItemVariant,
  PpeReason,
  PpeReasonPayload,
  PpeRegisterPage,
  PpeRegisterQuery,
  PpeVariantPayload,
  PpeWorkerItem,
} from './ppe.models';

/** PPE API port; bound to HttpPpeGateway in app.config.ts. */
export abstract class PpeGateway {
  abstract items(): Observable<readonly PpeItem[]>;
  abstract createItem(item: PpeItemPayload): Observable<PpeItem>;
  abstract updateItem(id: string, item: Partial<PpeItemPayload>): Observable<PpeItem>;
  abstract removeItem(id: string): Observable<void>;
  abstract createVariant(itemId: string, variant: PpeVariantPayload): Observable<PpeItemVariant>;
  abstract updateVariant(
    itemId: string,
    variantId: string,
    variant: Partial<PpeVariantPayload>,
  ): Observable<PpeItemVariant>;
  abstract removeVariant(itemId: string, variantId: string): Observable<void>;
  abstract reasons(): Observable<readonly PpeReason[]>;
  abstract createReason(reason: PpeReasonPayload): Observable<PpeReason>;
  abstract updateReason(id: string, reason: Partial<PpeReasonPayload>): Observable<PpeReason>;
  abstract removeReason(id: string): Observable<void>;
  /** Each PPE item for one worker: status and when it was last given. */
  abstract workerStatus(employeeId: string): Observable<readonly PpeWorkerItem[]>;
  /** Every item given, newest first, with totals for the same filters. */
  abstract register(
    query: PpeRegisterQuery,
    page: number,
    perPage: number,
  ): Observable<PpeRegisterPage>;
  /** The register as Excel, in the site form's layout (PR-029-01-F02). */
  abstract downloadRegister(query: PpeRegisterQuery): Observable<DownloadedFile>;
  /** Excel import: upload, then preview (analyse) as often as needed, then confirm once. */
  abstract uploadImport(file: File): Observable<PpeImport>;
  abstract analyseImport(id: string, options: PpeImportOptions): Observable<PpeImport>;
  abstract confirmImport(id: string): Observable<PpeImport>;
}

interface Envelope<T> {
  readonly data: T;
}

@Injectable()
export class HttpPpeGateway extends PpeGateway {
  private readonly http = inject(HttpClient);
  private readonly url = inject(ApiUrl);

  items(): Observable<readonly PpeItem[]> {
    return this.http.get<Envelope<PpeItem[]>>(this.url.to('ppe/items')).pipe(map((r) => r.data));
  }
  createItem(item: PpeItemPayload): Observable<PpeItem> {
    return this.http
      .post<Envelope<PpeItem>>(this.url.to('ppe/items'), item)
      .pipe(map((r) => r.data));
  }
  updateItem(id: string, item: Partial<PpeItemPayload>): Observable<PpeItem> {
    return this.http.patch<Envelope<PpeItem>>(this.itemPath(id), item).pipe(map((r) => r.data));
  }
  removeItem(id: string): Observable<void> {
    return this.http.delete<unknown>(this.itemPath(id)).pipe(map(() => undefined));
  }
  createVariant(itemId: string, variant: PpeVariantPayload): Observable<PpeItemVariant> {
    return this.http
      .post<Envelope<PpeItemVariant>>(`${this.itemPath(itemId)}/variants`, variant)
      .pipe(map((r) => r.data));
  }
  updateVariant(
    itemId: string,
    variantId: string,
    variant: Partial<PpeVariantPayload>,
  ): Observable<PpeItemVariant> {
    return this.http
      .patch<Envelope<PpeItemVariant>>(this.variantPath(itemId, variantId), variant)
      .pipe(map((r) => r.data));
  }
  removeVariant(itemId: string, variantId: string): Observable<void> {
    return this.http
      .delete<unknown>(this.variantPath(itemId, variantId))
      .pipe(map(() => undefined));
  }

  reasons(): Observable<readonly PpeReason[]> {
    return this.http
      .get<Envelope<PpeReason[]>>(this.url.to('ppe/reasons'))
      .pipe(map((r) => r.data));
  }
  createReason(reason: PpeReasonPayload): Observable<PpeReason> {
    return this.http
      .post<Envelope<PpeReason>>(this.url.to('ppe/reasons'), reason)
      .pipe(map((r) => r.data));
  }
  updateReason(id: string, reason: Partial<PpeReasonPayload>): Observable<PpeReason> {
    return this.http
      .patch<Envelope<PpeReason>>(this.reasonPath(id), reason)
      .pipe(map((r) => r.data));
  }
  removeReason(id: string): Observable<void> {
    return this.http.delete<unknown>(this.reasonPath(id)).pipe(map(() => undefined));
  }
  workerStatus(employeeId: string): Observable<readonly PpeWorkerItem[]> {
    return this.http
      .get<Envelope<PpeWorkerItem[]>>(
        this.url.to(`employees/${encodeURIComponent(employeeId)}/ppe-status`),
      )
      .pipe(map((r) => r.data));
  }
  register(query: PpeRegisterQuery, page: number, perPage: number): Observable<PpeRegisterPage> {
    const params = registerParams(query).set('page', page).set('per_page', perPage);
    return this.http.get<PpeRegisterPage>(this.url.to('ppe/register'), { params });
  }
  downloadRegister(query: PpeRegisterQuery): Observable<DownloadedFile> {
    return this.http
      .get(this.url.to('ppe/register.xlsx'), {
        params: registerParams(query),
        responseType: 'blob',
        observe: 'response',
      })
      .pipe(
        map((res: HttpResponse<Blob>) => ({
          blob: res.body ?? new Blob(),
          fileName: fileNameFrom(res.headers.get('content-disposition')) ?? 'ppe-register.xlsx',
        })),
        catchError((err: unknown) =>
          from(withJsonBody(err)).pipe(switchMap((e) => throwError(() => e))),
        ),
      );
  }
  uploadImport(file: File): Observable<PpeImport> {
    const body = new FormData();
    body.append('file', file, file.name);
    return this.http
      .post<Envelope<PpeImport>>(this.url.to('ppe/imports'), body)
      .pipe(map((r) => r.data));
  }
  analyseImport(id: string, options: PpeImportOptions): Observable<PpeImport> {
    return this.http
      .post<Envelope<PpeImport>>(`${this.importPath(id)}/analyse`, options)
      .pipe(map((r) => r.data));
  }
  confirmImport(id: string): Observable<PpeImport> {
    return this.http
      .post<Envelope<PpeImport>>(`${this.importPath(id)}/confirm`, {})
      .pipe(map((r) => r.data));
  }

  private reasonPath(id: string): string {
    return this.url.to(`ppe/reasons/${encodeURIComponent(id)}`);
  }
  private importPath(id: string): string {
    return this.url.to(`ppe/imports/${encodeURIComponent(id)}`);
  }
  private itemPath(id: string): string {
    return this.url.to(`ppe/items/${encodeURIComponent(id)}`);
  }
  private variantPath(itemId: string, variantId: string): string {
    return `${this.itemPath(itemId)}/variants/${encodeURIComponent(variantId)}`;
  }
}

/** Only the filters that are set. */
function registerParams(query: PpeRegisterQuery): HttpParams {
  let params = new HttpParams();
  for (const key of ['project', 'item', 'reason', 'from', 'to'] as const) {
    const value = query[key];
    if (value) params = params.set(key, value);
  }
  const search = query.search.trim();
  if (search !== '') params = params.set('search', search);
  if (query.deductions_only) params = params.set('deductions_only', 1);
  return params;
}
