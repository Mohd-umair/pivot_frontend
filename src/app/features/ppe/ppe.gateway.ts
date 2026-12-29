import { HttpClient, HttpParams, HttpResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, from, map, switchMap, throwError } from 'rxjs';

import { ApiUrl } from '../../core/http/api-url';
import { WorkerFilterOptions, WorkerFilterValue } from '../../shared/employee/worker-filters';
import { DownloadedFile, fileNameFrom, withJsonBody } from '../reports/reports.gateway';
import {
  PpeAllotment,
  PpeBulkIssuePayload,
  PpeBulkIssueResult,
  PpeHeldCount,
  PpeWorkerLastSize,
  PpeWorkerIds,
  PpeWorkerPage,
  PpeAllotmentPage,
  PpeAllotmentPayload,
  PpeImport,
  PpeImportOptions,
  PpeItem,
  PpeItemChange,
  PpeItemPayload,
  PpeItemVariant,
  PpeKit,
  PpeKitPayload,
  PpeReason,
  PpeReasonPayload,
  PpeStockRow,
  PpeDeductionPage,
  PpeExpiringPage,
  PpeExpiringQuery,
  PpeMonthlyQuery,
  PpeMonthlySummary,
  PpeRegisterImport,
  PpeRegisterImportOptions,
  PpeRegisterPage,
  PpeRegisterQuery,
  PpeVariantPayload,
  PpeWorkerItem,
  SubcontractorPpeIssue,
  SubcontractorPpePage,
  SubcontractorPpePayload,
  SubcontractorRef,
  SavedPpeItem,
} from './ppe.models';

/** PPE API port; bound to HttpPpeGateway in app.config.ts. */
export abstract class PpeGateway {
  abstract items(): Observable<readonly PpeItem[]>;
  abstract createItem(item: PpeItemPayload): Observable<PpeItem>;
  abstract updateItem(id: string, item: PpeItemChange): Observable<SavedPpeItem>;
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
  abstract kits(): Observable<readonly PpeKit[]>;
  abstract createKit(kit: PpeKitPayload): Observable<PpeKit>;
  abstract updateKit(id: string, kit: Partial<PpeKitPayload>): Observable<PpeKit>;
  abstract removeKit(id: string): Observable<void>;
  /** Workers the user may give PPE to. */
  abstract workers(
    filters: WorkerFilterValue,
    page: number,
    perPage: number,
  ): Observable<PpeWorkerPage>;
  abstract workerIds(filters: WorkerFilterValue): Observable<PpeWorkerIds>;
  abstract workerFilters(): Observable<WorkerFilterOptions>;
  /** How many of these workers hold each item. */
  abstract held(employees: readonly string[]): Observable<readonly PpeHeldCount[]>;
  /** The chosen workers with what each got last of this item. */
  abstract lastSizes(
    employees: readonly string[],
    item: string,
  ): Observable<readonly PpeWorkerLastSize[]>;
  /** The same PPE for one or more workers; all are saved, or none. */
  abstract giveToWorkers(issue: PpeBulkIssuePayload): Observable<PpeBulkIssueResult>;
  /** What one save gave (its issue ids) as an Excel file. */
  abstract downloadGiven(issues: readonly string[]): Observable<DownloadedFile>;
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
  /** PPE workers hold that has expired or expires soon, the latest given first. */
  abstract expiring(
    query: PpeExpiringQuery,
    page: number,
    perPage: number,
  ): Observable<PpeExpiringPage>;
  /** Expiring PPE as Excel. */
  abstract downloadExpiring(query: PpeExpiringQuery): Observable<DownloadedFile>;
  /** What was given in a month: per item, reason and project, with totals. */
  abstract monthly(query: PpeMonthlyQuery): Observable<PpeMonthlySummary>;
  /** The month's deductions (one row per time PPE was given), newest first. */
  abstract monthlyDeductions(
    query: PpeMonthlyQuery,
    page: number,
    perPage: number,
  ): Observable<PpeDeductionPage>;
  /** The month as one Excel file (PPE given, By reason, By project, Deductions). */
  abstract downloadMonthly(query: PpeMonthlyQuery): Observable<DownloadedFile>;
  /** Old site PPE register import: upload, preview with options, confirm, error report. */
  abstract uploadRegisterImport(file: File): Observable<PpeRegisterImport>;
  abstract analyseRegisterImport(
    id: string,
    options: PpeRegisterImportOptions,
  ): Observable<PpeRegisterImport>;
  abstract confirmRegisterImport(id: string): Observable<PpeRegisterImport>;
  abstract downloadRegisterImportErrors(id: string): Observable<DownloadedFile>;
  /** PPE given to subcontractor workers (all the user may read, or one project). */
  abstract subcontractorIssues(
    project: string | null,
    search: string,
    page: number,
    perPage: number,
  ): Observable<SubcontractorPpePage>;
  /** Company names already used, for suggestions. */
  abstract subcontractors(): Observable<readonly SubcontractorRef[]>;
  abstract createSubcontractorIssue(
    issue: SubcontractorPpePayload,
  ): Observable<SubcontractorPpeIssue>;
  abstract updateSubcontractorIssue(
    id: string,
    issue: SubcontractorPpePayload,
  ): Observable<SubcontractorPpeIssue>;
  abstract removeSubcontractorIssue(id: string): Observable<void>;
  /** PPE the central store sent to projects (all the user may read, or one project). */
  abstract allotments(
    project: string | null,
    page: number,
    perPage: number,
  ): Observable<PpeAllotmentPage>;
  abstract createAllotment(allotment: PpeAllotmentPayload): Observable<PpeAllotment>;
  abstract updateAllotment(id: string, allotment: PpeAllotmentPayload): Observable<PpeAllotment>;
  abstract removeAllotment(id: string): Observable<void>;
  /** One project's stock: sent, given and left per item and colour / size. */
  abstract stock(project: string): Observable<readonly PpeStockRow[]>;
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
  updateItem(id: string, item: PpeItemChange): Observable<SavedPpeItem> {
    return this.http
      .patch<Envelope<PpeItem> & { readonly meta?: { readonly given_updated: number } }>(
        this.itemPath(id),
        item,
      )
      .pipe(map((r) => ({ ...r.data, given_updated: r.meta?.given_updated ?? 0 })));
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
  kits(): Observable<readonly PpeKit[]> {
    return this.http.get<Envelope<PpeKit[]>>(this.url.to('ppe/kits')).pipe(map((r) => r.data));
  }
  createKit(kit: PpeKitPayload): Observable<PpeKit> {
    return this.http.post<Envelope<PpeKit>>(this.url.to('ppe/kits'), kit).pipe(map((r) => r.data));
  }
  updateKit(id: string, kit: Partial<PpeKitPayload>): Observable<PpeKit> {
    return this.http.patch<Envelope<PpeKit>>(this.kitPath(id), kit).pipe(map((r) => r.data));
  }
  removeKit(id: string): Observable<void> {
    return this.http.delete<unknown>(this.kitPath(id)).pipe(map(() => undefined));
  }
  workers(filters: WorkerFilterValue, page: number, perPage: number): Observable<PpeWorkerPage> {
    const params = workerParams(filters).set('page', page).set('per_page', perPage);
    return this.http.get<PpeWorkerPage>(this.url.to('ppe/workers'), { params });
  }
  workerIds(filters: WorkerFilterValue): Observable<PpeWorkerIds> {
    return this.http
      .get<Envelope<PpeWorkerIds>>(this.url.to('ppe/workers/ids'), {
        params: workerParams(filters),
      })
      .pipe(map((r) => r.data));
  }
  workerFilters(): Observable<WorkerFilterOptions> {
    return this.http
      .get<Envelope<WorkerFilterOptions>>(this.url.to('ppe/workers/filters'))
      .pipe(map((r) => r.data));
  }
  lastSizes(employees: readonly string[], item: string): Observable<readonly PpeWorkerLastSize[]> {
    return this.http
      .post<Envelope<PpeWorkerLastSize[]>>(this.url.to('ppe/workers/sizes'), { employees, item })
      .pipe(map((r) => r.data));
  }
  held(employees: readonly string[]): Observable<readonly PpeHeldCount[]> {
    return this.http
      .post<Envelope<PpeHeldCount[]>>(this.url.to('ppe/workers/held'), { employees })
      .pipe(map((r) => r.data));
  }
  giveToWorkers(issue: PpeBulkIssuePayload): Observable<PpeBulkIssueResult> {
    return this.http
      .post<Envelope<PpeBulkIssueResult>>(this.url.to('ppe/bulk-issues'), issue)
      .pipe(map((r) => r.data));
  }
  downloadGiven(issues: readonly string[]): Observable<DownloadedFile> {
    return this.http
      .post(
        this.url.to('ppe/bulk-issues.xlsx'),
        { issues },
        { responseType: 'blob', observe: 'response' },
      )
      .pipe(
        map((res: HttpResponse<Blob>) => ({
          blob: res.body ?? new Blob(),
          fileName: fileNameFrom(res.headers.get('content-disposition')) ?? 'ppe-issued.xlsx',
        })),
        catchError((err: unknown) =>
          from(withJsonBody(err)).pipe(switchMap((e) => throwError(() => e))),
        ),
      );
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
  expiring(query: PpeExpiringQuery, page: number, perPage: number): Observable<PpeExpiringPage> {
    const params = expiringParams(query).set('page', page).set('per_page', perPage);
    return this.http.get<PpeExpiringPage>(this.url.to('ppe/expiring'), { params });
  }
  downloadExpiring(query: PpeExpiringQuery): Observable<DownloadedFile> {
    return this.http
      .get(this.url.to('ppe/expiring.xlsx'), {
        params: expiringParams(query),
        responseType: 'blob',
        observe: 'response',
      })
      .pipe(
        map((res: HttpResponse<Blob>) => ({
          blob: res.body ?? new Blob(),
          fileName: fileNameFrom(res.headers.get('content-disposition')) ?? 'expiring-ppe.xlsx',
        })),
        catchError((err: unknown) =>
          from(withJsonBody(err)).pipe(switchMap((e) => throwError(() => e))),
        ),
      );
  }
  monthly(query: PpeMonthlyQuery): Observable<PpeMonthlySummary> {
    return this.http
      .get<Envelope<PpeMonthlySummary>>(this.url.to('ppe/monthly'), {
        params: monthlyParams(query),
      })
      .pipe(map((r) => r.data));
  }
  monthlyDeductions(
    query: PpeMonthlyQuery,
    page: number,
    perPage: number,
  ): Observable<PpeDeductionPage> {
    const params = monthlyParams(query).set('page', page).set('per_page', perPage);
    return this.http.get<PpeDeductionPage>(this.url.to('ppe/monthly/deductions'), { params });
  }
  downloadMonthly(query: PpeMonthlyQuery): Observable<DownloadedFile> {
    return this.http
      .get(this.url.to('ppe/monthly.xlsx'), {
        params: monthlyParams(query),
        responseType: 'blob',
        observe: 'response',
      })
      .pipe(
        map((res: HttpResponse<Blob>) => ({
          blob: res.body ?? new Blob(),
          fileName: fileNameFrom(res.headers.get('content-disposition')) ?? 'ppe-monthly.xlsx',
        })),
        catchError((err: unknown) =>
          from(withJsonBody(err)).pipe(switchMap((e) => throwError(() => e))),
        ),
      );
  }
  uploadRegisterImport(file: File): Observable<PpeRegisterImport> {
    const body = new FormData();
    body.append('file', file, file.name);
    return this.http
      .post<Envelope<PpeRegisterImport>>(this.url.to('ppe/register-imports'), body)
      .pipe(map((r) => r.data));
  }
  analyseRegisterImport(
    id: string,
    options: PpeRegisterImportOptions,
  ): Observable<PpeRegisterImport> {
    return this.http
      .post<Envelope<PpeRegisterImport>>(`${this.registerImportPath(id)}/analyse`, options)
      .pipe(map((r) => r.data));
  }
  confirmRegisterImport(id: string): Observable<PpeRegisterImport> {
    return this.http
      .post<Envelope<PpeRegisterImport>>(`${this.registerImportPath(id)}/confirm`, {})
      .pipe(map((r) => r.data));
  }
  downloadRegisterImportErrors(id: string): Observable<DownloadedFile> {
    return this.http
      .get(`${this.registerImportPath(id)}/errors.xlsx`, {
        responseType: 'blob',
        observe: 'response',
      })
      .pipe(
        map((res: HttpResponse<Blob>) => ({
          blob: res.body ?? new Blob(),
          fileName:
            fileNameFrom(res.headers.get('content-disposition')) ??
            'ppe-register-import-errors.xlsx',
        })),
        catchError((err: unknown) =>
          from(withJsonBody(err)).pipe(switchMap((e) => throwError(() => e))),
        ),
      );
  }
  subcontractorIssues(
    project: string | null,
    search: string,
    page: number,
    perPage: number,
  ): Observable<SubcontractorPpePage> {
    let params = new HttpParams().set('page', page).set('per_page', perPage);
    if (project) params = params.set('project', project);
    if (search.trim() !== '') params = params.set('search', search.trim());
    return this.http.get<SubcontractorPpePage>(this.url.to('ppe/subcontractor-issues'), { params });
  }
  subcontractors(): Observable<readonly SubcontractorRef[]> {
    return this.http
      .get<Envelope<SubcontractorRef[]>>(this.url.to('ppe/subcontractors'))
      .pipe(map((r) => r.data));
  }
  createSubcontractorIssue(issue: SubcontractorPpePayload): Observable<SubcontractorPpeIssue> {
    return this.http
      .post<Envelope<SubcontractorPpeIssue>>(this.url.to('ppe/subcontractor-issues'), issue)
      .pipe(map((r) => r.data));
  }
  updateSubcontractorIssue(
    id: string,
    issue: SubcontractorPpePayload,
  ): Observable<SubcontractorPpeIssue> {
    return this.http
      .patch<Envelope<SubcontractorPpeIssue>>(this.subIssuePath(id), issue)
      .pipe(map((r) => r.data));
  }
  removeSubcontractorIssue(id: string): Observable<void> {
    return this.http.delete<unknown>(this.subIssuePath(id)).pipe(map(() => undefined));
  }
  allotments(project: string | null, page: number, perPage: number): Observable<PpeAllotmentPage> {
    let params = new HttpParams().set('page', page).set('per_page', perPage);
    if (project) params = params.set('project', project);
    return this.http.get<PpeAllotmentPage>(this.url.to('ppe/allotments'), { params });
  }
  createAllotment(allotment: PpeAllotmentPayload): Observable<PpeAllotment> {
    return this.http
      .post<Envelope<PpeAllotment>>(this.url.to('ppe/allotments'), allotment)
      .pipe(map((r) => r.data));
  }
  updateAllotment(id: string, allotment: PpeAllotmentPayload): Observable<PpeAllotment> {
    return this.http
      .patch<Envelope<PpeAllotment>>(this.allotmentPath(id), allotment)
      .pipe(map((r) => r.data));
  }
  removeAllotment(id: string): Observable<void> {
    return this.http.delete<unknown>(this.allotmentPath(id)).pipe(map(() => undefined));
  }
  stock(project: string): Observable<readonly PpeStockRow[]> {
    return this.http
      .get<Envelope<PpeStockRow[]>>(this.url.to('ppe/stock'), { params: { project } })
      .pipe(map((r) => r.data));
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

  private subIssuePath(id: string): string {
    return this.url.to(`ppe/subcontractor-issues/${encodeURIComponent(id)}`);
  }
  private allotmentPath(id: string): string {
    return this.url.to(`ppe/allotments/${encodeURIComponent(id)}`);
  }
  private reasonPath(id: string): string {
    return this.url.to(`ppe/reasons/${encodeURIComponent(id)}`);
  }
  private kitPath(id: string): string {
    return this.url.to(`ppe/kits/${encodeURIComponent(id)}`);
  }
  private registerImportPath(id: string): string {
    return this.url.to(`ppe/register-imports/${encodeURIComponent(id)}`);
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
  if (query.workers) params = params.set('workers', query.workers);
  return params;
}

/** Only the filters that are set. */
function workerParams(f: WorkerFilterValue): HttpParams {
  let params = new HttpParams();
  for (const key of ['employee_no', 'name', 'contract_type', 'project'] as const) {
    const value = f[key]?.trim();
    if (value) params = params.set(key, value);
  }
  for (const id of f.position) params = params.append('position[]', id);
  return params;
}

/** Only the filters that are set. */
function expiringParams(query: PpeExpiringQuery): HttpParams {
  let params = new HttpParams();
  for (const key of ['project', 'item', 'status'] as const) {
    const value = query[key];
    if (value) params = params.set(key, value);
  }
  if (query.days !== null) params = params.set('days', query.days);
  const search = query.search.trim();
  if (search !== '') params = params.set('search', search);
  return params;
}

/** Only the filters that are set. */
function monthlyParams(query: PpeMonthlyQuery): HttpParams {
  let params = new HttpParams();
  for (const key of ['month', 'project', 'workers'] as const) {
    const value = query[key];
    if (value) params = params.set(key, value);
  }
  return params;
}
