import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map, shareReplay } from 'rxjs';

import { ApiUrl } from '../../core/http/api-url';
import {
  Certificate,
  CertificatePayload,
  CertificateStatusFilter,
  HseOptions,
  HseQuery,
  Incident,
  IncidentPage,
  IncidentPayload,
  Induction,
  InductionPayload,
  InductionType,
  Listing,
  PpeIssue,
  PpeIssuePayload,
  RegisterQuery,
  RegisterRow,
  Violation,
  ViolationPayload,
} from './hse.models';
import { WorkerFilterOptions } from '../../shared/employee/worker-filters';
import { ComplianceStatus } from '../../shared/ui/status-pill';

/** The four record kinds kept per employee: /employees/{id}/{kind}. */
export interface EmployeeRecordKinds {
  inductions: { row: Induction; payload: InductionPayload };
  certificates: { row: Certificate; payload: CertificatePayload };
  'ppe-issues': { row: PpeIssue; payload: PpeIssuePayload };
  violations: { row: Violation; payload: ViolationPayload };
}
export type RecordKind = keyof EmployeeRecordKinds;

export interface SessionPayload {
  readonly project: string;
  readonly induction_type: InductionType;
  readonly conducted_on: string;
  readonly conducted_by: string | null;
  readonly employees: readonly string[];
}

/** Port for the HSE API (bound in app.config.ts); pages never touch HttpClient. */
export abstract class HseGateway {
  /** Lookups and settings; kept for the page load unless `fresh` asks the API again. */
  abstract options(fresh?: boolean): Observable<HseOptions>;

  abstract records<K extends RecordKind>(
    employeeId: string,
    kind: K,
  ): Observable<readonly EmployeeRecordKinds[K]['row'][]>;
  abstract addRecord<K extends RecordKind>(
    employeeId: string,
    kind: K,
    payload: EmployeeRecordKinds[K]['payload'],
  ): Observable<EmployeeRecordKinds[K]['row']>;
  abstract updateRecord<K extends RecordKind>(
    employeeId: string,
    kind: K,
    id: string,
    payload: Partial<EmployeeRecordKinds[K]['payload']>,
  ): Observable<EmployeeRecordKinds[K]['row']>;
  abstract removeRecord(employeeId: string, kind: RecordKind, id: string): Observable<void>;

  abstract register(query: RegisterQuery): Observable<Listing<RegisterRow, ComplianceStatus>>;
  /** Choices for the register's Project and Position filters. */
  abstract registerFilters(): Observable<WorkerFilterOptions>;
  abstract recordSession(session: SessionPayload): Observable<number>;
  abstract certificates(query: HseQuery): Observable<Listing<Certificate, CertificateStatusFilter>>;

  abstract incidents(query: HseQuery): Observable<IncidentPage>;
  abstract employeeIncidents(employeeId: string): Observable<readonly Incident[]>;
  abstract incident(id: string): Observable<Incident>;
  abstract createIncident(payload: IncidentPayload): Observable<Incident>;
  abstract updateIncident(id: string, payload: Partial<IncidentPayload>): Observable<Incident>;
  abstract removeIncident(id: string): Observable<void>;
}

/** Query -> HTTP params; empty values are left out. Arrays use Laravel's `key[]=` form. */
export function hseQueryParams(query: Partial<RegisterQuery>): HttpParams {
  let params = new HttpParams();
  for (const [key, value] of Object.entries(query)) {
    if (Array.isArray(value)) {
      for (const item of value as unknown[]) params = params.append(`${key}[]`, String(item));
      continue;
    }
    const v = typeof value === 'string' ? value.trim() : value;
    if (v !== null && v !== undefined && v !== '') params = params.set(key, String(v));
  }
  return params;
}

interface Envelope<T> {
  readonly data: T;
}

@Injectable()
export class HttpHseGateway extends HseGateway {
  private readonly http = inject(HttpClient);
  private readonly url = inject(ApiUrl);

  private options$?: Observable<HseOptions>;

  options(fresh = false): Observable<HseOptions> {
    if (fresh) this.options$ = undefined;
    this.options$ ??= this.data<HseOptions>(this.http.get(this.url.to('hse/options'))).pipe(
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    return this.options$;
  }

  records<K extends RecordKind>(
    employeeId: string,
    kind: K,
  ): Observable<readonly EmployeeRecordKinds[K]['row'][]> {
    return this.data(this.http.get(this.recordPath(employeeId, kind)));
  }
  addRecord<K extends RecordKind>(
    employeeId: string,
    kind: K,
    payload: EmployeeRecordKinds[K]['payload'],
  ): Observable<EmployeeRecordKinds[K]['row']> {
    return this.data(this.http.post(this.recordPath(employeeId, kind), payload));
  }
  updateRecord<K extends RecordKind>(
    employeeId: string,
    kind: K,
    id: string,
    payload: Partial<EmployeeRecordKinds[K]['payload']>,
  ): Observable<EmployeeRecordKinds[K]['row']> {
    return this.data(this.http.patch(this.recordPath(employeeId, kind, id), payload));
  }
  removeRecord(employeeId: string, kind: RecordKind, id: string): Observable<void> {
    return this.http.delete(this.recordPath(employeeId, kind, id)).pipe(map(() => undefined));
  }

  registerFilters(): Observable<WorkerFilterOptions> {
    return this.data(this.http.get(this.url.to('inductions/register/filters')));
  }
  register(query: RegisterQuery): Observable<Listing<RegisterRow, ComplianceStatus>> {
    return this.http.get<Listing<RegisterRow, ComplianceStatus>>(
      this.url.to('inductions/register'),
      { params: hseQueryParams(query) },
    );
  }
  recordSession(session: SessionPayload): Observable<number> {
    return this.data<{ recorded: number }>(
      this.http.post(this.url.to('inductions/sessions'), session),
    ).pipe(map((r) => r.recorded));
  }
  certificates(query: HseQuery): Observable<Listing<Certificate, CertificateStatusFilter>> {
    return this.http.get<Listing<Certificate, CertificateStatusFilter>>(
      this.url.to('certificates'),
      { params: hseQueryParams(query) },
    );
  }

  incidents(query: HseQuery): Observable<IncidentPage> {
    return this.http.get<IncidentPage>(this.url.to('incidents'), {
      params: hseQueryParams(query),
    });
  }
  employeeIncidents(employeeId: string): Observable<readonly Incident[]> {
    return this.data(
      this.http.get(this.url.to(`employees/${encodeURIComponent(employeeId)}/incidents`)),
    );
  }
  incident(id: string): Observable<Incident> {
    return this.data(this.http.get(this.incidentPath(id)));
  }
  createIncident(payload: IncidentPayload): Observable<Incident> {
    return this.data(this.http.post(this.url.to('incidents'), payload));
  }
  updateIncident(id: string, payload: Partial<IncidentPayload>): Observable<Incident> {
    return this.data(this.http.patch(this.incidentPath(id), payload));
  }
  removeIncident(id: string): Observable<void> {
    return this.http.delete(this.incidentPath(id)).pipe(map(() => undefined));
  }

  private data<T>(request: Observable<unknown>): Observable<T> {
    return request.pipe(map((r) => (r as Envelope<T>).data));
  }
  private recordPath(employeeId: string, kind: RecordKind, id?: string): string {
    const base = this.url.to(`employees/${encodeURIComponent(employeeId)}/${kind}`);
    return id ? `${base}/${encodeURIComponent(id)}` : base;
  }
  private incidentPath(id: string): string {
    return this.url.to(`incidents/${encodeURIComponent(id)}`);
  }
}
