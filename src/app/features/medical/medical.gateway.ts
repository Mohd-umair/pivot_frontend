import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map, shareReplay } from 'rxjs';

import { ApiUrl } from '../../core/http/api-url';
import { WorkerFilterOptions } from '../../shared/employee/worker-filters';
import {
  Disease,
  DiseasePayload,
  HealthRegister,
  HealthRegisterPayload,
  MedicalOptions,
  MedicalSummary,
  Screening,
  ScreeningPayload,
  WorklistPage,
  WorklistQuery,
} from './medical.models';

/** The medical record kinds kept per employee: /employees/{id}/{kind}. */
export interface MedicalRecordKinds {
  screenings: { row: Screening; payload: ScreeningPayload };
  diseases: { row: Disease; payload: DiseasePayload };
}
export type MedicalKind = keyof MedicalRecordKinds;

/**
 * Port for the Medical API (bound in app.config.ts). Every read of a
 * worker's medical data is logged by the server.
 */
export abstract class MedicalGateway {
  abstract options(): Observable<MedicalOptions>;
  abstract worklist(query: WorklistQuery): Observable<WorklistPage>;
  /** Choices for the worklist's Project and Position filters. */
  abstract worklistFilters(): Observable<WorkerFilterOptions>;
  abstract summary(employeeId: string): Observable<MedicalSummary>;

  abstract records<K extends MedicalKind>(
    employeeId: string,
    kind: K,
  ): Observable<readonly MedicalRecordKinds[K]['row'][]>;
  abstract addRecord<K extends MedicalKind>(
    employeeId: string,
    kind: K,
    payload: MedicalRecordKinds[K]['payload'],
  ): Observable<MedicalRecordKinds[K]['row']>;
  abstract updateRecord<K extends MedicalKind>(
    employeeId: string,
    kind: K,
    id: string,
    payload: Partial<MedicalRecordKinds[K]['payload']>,
  ): Observable<MedicalRecordKinds[K]['row']>;
  abstract removeRecord(employeeId: string, kind: MedicalKind, id: string): Observable<void>;

  abstract healthRegister(employeeId: string): Observable<HealthRegister | null>;
  abstract saveHealthRegister(
    employeeId: string,
    payload: HealthRegisterPayload,
  ): Observable<HealthRegister>;
}

interface Envelope<T> {
  readonly data: T;
}

@Injectable()
export class HttpMedicalGateway extends MedicalGateway {
  private readonly http = inject(HttpClient);
  private readonly url = inject(ApiUrl);

  /** The disease list changes rarely: one request per page load. */
  private options$?: Observable<MedicalOptions>;

  options(): Observable<MedicalOptions> {
    this.options$ ??= this.data<MedicalOptions>(this.http.get(this.url.to('medical/options'))).pipe(
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    return this.options$;
  }

  worklist(query: WorklistQuery): Observable<WorklistPage> {
    return this.http.get<WorklistPage>(this.url.to('medical/worklist'), {
      params: new HttpParams({ fromObject: worklistParams(query) }),
    });
  }

  worklistFilters(): Observable<WorkerFilterOptions> {
    return this.data(this.http.get(this.url.to('medical/worklist/filters')));
  }

  summary(employeeId: string): Observable<MedicalSummary> {
    return this.data(this.http.get(this.employeePath(employeeId, 'medical-summary')));
  }

  records<K extends MedicalKind>(
    employeeId: string,
    kind: K,
  ): Observable<readonly MedicalRecordKinds[K]['row'][]> {
    return this.data(this.http.get(this.employeePath(employeeId, kind)));
  }
  addRecord<K extends MedicalKind>(
    employeeId: string,
    kind: K,
    payload: MedicalRecordKinds[K]['payload'],
  ): Observable<MedicalRecordKinds[K]['row']> {
    return this.data(this.http.post(this.employeePath(employeeId, kind), payload));
  }
  updateRecord<K extends MedicalKind>(
    employeeId: string,
    kind: K,
    id: string,
    payload: Partial<MedicalRecordKinds[K]['payload']>,
  ): Observable<MedicalRecordKinds[K]['row']> {
    return this.data(this.http.patch(this.employeePath(employeeId, kind, id), payload));
  }
  removeRecord(employeeId: string, kind: MedicalKind, id: string): Observable<void> {
    return this.http.delete(this.employeePath(employeeId, kind, id)).pipe(map(() => undefined));
  }

  healthRegister(employeeId: string): Observable<HealthRegister | null> {
    return this.data(this.http.get(this.employeePath(employeeId, 'health-register')));
  }
  saveHealthRegister(
    employeeId: string,
    payload: HealthRegisterPayload,
  ): Observable<HealthRegister> {
    return this.data(this.http.put(this.employeePath(employeeId, 'health-register'), payload));
  }

  private data<T>(request: Observable<unknown>): Observable<T> {
    return request.pipe(map((r) => (r as Envelope<T>).data));
  }
  private employeePath(employeeId: string, path: string, id?: string): string {
    const base = this.url.to(`employees/${encodeURIComponent(employeeId)}/${path}`);
    return id ? `${base}/${encodeURIComponent(id)}` : base;
  }
}

/** Query -> params; empty filters are left out. Positions use Laravel's `position[]=` form. */
export function worklistParams(q: WorklistQuery): Record<string, string | readonly string[]> {
  const params: Record<string, string | readonly string[]> = {
    type: q.type,
    page: String(q.page),
    per_page: String(q.per_page),
  };
  if (q.project) params['project'] = q.project;
  if (q.employee_no.trim()) params['employee_no'] = q.employee_no.trim();
  if (q.name.trim()) params['name'] = q.name.trim();
  if (q.position.length) params['position[]'] = q.position;
  return params;
}
