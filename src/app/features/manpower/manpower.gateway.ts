import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { ApiUrl } from '../../core/http/api-url';
import {
  ManpowerOptions,
  SupplierWorker,
  SupplierWorkerImport,
  SupplierWorkerPage,
  SupplierWorkerPayload,
  SupplierWorkerQuery,
  Zone,
  ZonePayload,
  ZonePlaces,
} from './manpower.models';

/** Work areas (zones) of a project and workers of labour suppliers. */
export abstract class ManpowerGateway {
  abstract options(): Observable<ManpowerOptions>;
  abstract zones(): Observable<readonly Zone[]>;
  /** The packages and towers of a project, for the Package and Tower boxes of a work area. */
  abstract zonePlaces(project: string): Observable<ZonePlaces>;
  abstract createZone(payload: ZonePayload): Observable<Zone>;
  abstract updateZone(id: string, payload: ZonePayload): Observable<Zone>;
  abstract deleteZone(id: string): Observable<void>;
  abstract workers(
    query: SupplierWorkerQuery,
    page: number,
    perPage: number,
  ): Observable<SupplierWorkerPage>;
  abstract createWorker(payload: SupplierWorkerPayload): Observable<SupplierWorker>;
  abstract updateWorker(id: string, payload: SupplierWorkerPayload): Observable<SupplierWorker>;
  abstract deleteWorker(id: string): Observable<void>;
  /** The empty Excel file. */
  abstract workerTemplate(): Observable<Blob>;
  /** save = false only checks the file. */
  abstract importWorkers(
    project: string,
    file: File,
    save: boolean,
  ): Observable<SupplierWorkerImport>;
}

interface Envelope<T> {
  readonly data: T;
}

const ZONES = 'manpower/zones';
const WORKERS = 'manpower/supplier-workers';

@Injectable()
export class HttpManpowerGateway extends ManpowerGateway {
  private readonly http = inject(HttpClient);
  private readonly url = inject(ApiUrl);

  options(): Observable<ManpowerOptions> {
    return this.http
      .get<Envelope<ManpowerOptions>>(this.url.to('manpower/options'))
      .pipe(map((r) => r.data));
  }

  zones(): Observable<readonly Zone[]> {
    return this.http.get<Envelope<readonly Zone[]>>(this.url.to(ZONES)).pipe(map((r) => r.data));
  }

  zonePlaces(project: string): Observable<ZonePlaces> {
    return this.http
      .get<Envelope<ZonePlaces>>(this.url.to(`${ZONES}/places`), {
        params: new HttpParams().set('project', project),
      })
      .pipe(map((r) => r.data));
  }

  createZone(payload: ZonePayload): Observable<Zone> {
    return this.http.post<Envelope<Zone>>(this.url.to(ZONES), payload).pipe(map((r) => r.data));
  }

  updateZone(id: string, payload: ZonePayload): Observable<Zone> {
    return this.http.put<Envelope<Zone>>(this.one(ZONES, id), payload).pipe(map((r) => r.data));
  }

  deleteZone(id: string): Observable<void> {
    return this.http.delete<unknown>(this.one(ZONES, id)).pipe(map(() => undefined));
  }

  workers(q: SupplierWorkerQuery, page: number, perPage: number): Observable<SupplierWorkerPage> {
    let params = new HttpParams().set('page', page).set('per_page', perPage);
    if (q.project) params = params.set('project', q.project);
    if (q.supplier) params = params.set('supplier', q.supplier);
    if (q.status) params = params.set('status', q.status);
    if (q.search.trim()) params = params.set('search', q.search.trim());
    return this.http.get<SupplierWorkerPage>(this.url.to(WORKERS), { params });
  }

  createWorker(payload: SupplierWorkerPayload): Observable<SupplierWorker> {
    return this.http
      .post<Envelope<SupplierWorker>>(this.url.to(WORKERS), payload)
      .pipe(map((r) => r.data));
  }

  updateWorker(id: string, payload: SupplierWorkerPayload): Observable<SupplierWorker> {
    return this.http
      .put<Envelope<SupplierWorker>>(this.one(WORKERS, id), payload)
      .pipe(map((r) => r.data));
  }

  deleteWorker(id: string): Observable<void> {
    return this.http.delete<unknown>(this.one(WORKERS, id)).pipe(map(() => undefined));
  }

  workerTemplate(): Observable<Blob> {
    return this.http.get(this.url.to(`${WORKERS}/template.xlsx`), { responseType: 'blob' });
  }

  importWorkers(project: string, file: File, save: boolean): Observable<SupplierWorkerImport> {
    const body = new FormData();
    body.set('project', project);
    body.set('file', file);
    body.set('save', save ? '1' : '0');
    return this.http
      .post<Envelope<SupplierWorkerImport>>(this.url.to(`${WORKERS}/import`), body)
      .pipe(map((r) => r.data));
  }

  private one(list: string, id: string): string {
    return this.url.to(`${list}/${encodeURIComponent(id)}`);
  }
}
