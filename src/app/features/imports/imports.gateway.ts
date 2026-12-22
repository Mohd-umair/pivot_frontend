import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { ApiUrl } from '../../core/http/api-url';

/** Shapes mirror backend ImportBatchResource and ImportAnalyzer's summary. */

export type ImportStatus =
  'uploaded' | 'analysing' | 'previewed' | 'processing' | 'completed' | 'failed';

export interface ImportField {
  readonly key: string;
  readonly label: string;
  readonly required: boolean;
}

export interface ImportHeader {
  readonly index: number;
  readonly label: string;
}

export interface ImportProblem {
  readonly row: number;
  readonly column: string | null;
  readonly message: string;
}

export interface ImportSummary {
  readonly sheet?: string;
  /** The row of the sheet the headings were found on. */
  readonly header_row?: number;
  readonly headers?: readonly ImportHeader[];
  readonly fields?: readonly ImportField[];
  /** field key -> header column index (null = not mapped). */
  readonly mapping?: Readonly<Record<string, number | null>>;
  readonly missing_required?: readonly string[];
  readonly ready?: boolean;
  readonly total_rows?: number;
  readonly valid_rows?: number;
  readonly invalid_rows?: number;
  readonly new_employees?: number;
  readonly existing_employees?: number;
  readonly duplicates?: readonly { employee_no: string; rows: readonly number[] }[];
  readonly new_projects?: Readonly<
    Record<string, { text: string; code: string; name: string; rows: number }>
  >;
  readonly new_positions?: Readonly<Record<string, { title: string; rows: number }>>;
  readonly new_departments?: readonly { name: string; rows: number }[];
  readonly errors_sample?: readonly ImportProblem[];
  readonly preview?: readonly {
    row: number;
    employee_no: string;
    full_name: string;
    contract_type: string;
    position: string | null;
    project: string;
  }[];
  readonly result?: {
    readonly created?: number;
    readonly updated?: number;
    readonly unchanged?: number;
    readonly transferred?: number;
    readonly failed?: number;
  };
  readonly error?: string;
}

export interface ImportBatch {
  readonly id: string;
  readonly status: ImportStatus;
  readonly file_name: string | null;
  readonly total_rows: number;
  readonly ok_rows: number;
  readonly failed_rows: number;
  /** 0-100 while processing; null before the row count is known. */
  readonly progress: number | null;
  readonly summary: ImportSummary | null;
  readonly created_by: string | null;
  readonly created_at: string | null;
  readonly started_at: string | null;
  readonly finished_at: string | null;
}

export interface ConfirmOptions {
  readonly create_projects: boolean;
  readonly create_positions: boolean;
  readonly create_departments: boolean;
}

export abstract class ImportsGateway {
  abstract list(): Observable<readonly ImportBatch[]>;
  abstract get(id: string): Observable<ImportBatch>;
  abstract upload(file: File): Observable<ImportBatch>;
  abstract analyse(id: string, mapping: Record<string, number | null>): Observable<ImportBatch>;
  abstract confirm(id: string, options: ConfirmOptions): Observable<ImportBatch>;
  abstract errorReport(id: string): Observable<Blob>;
}

interface Envelope<T> {
  readonly data: T;
}

@Injectable()
export class HttpImportsGateway extends ImportsGateway {
  private readonly http = inject(HttpClient);
  private readonly url = inject(ApiUrl);

  list(): Observable<readonly ImportBatch[]> {
    return this.http.get<Envelope<ImportBatch[]>>(this.url.to('imports')).pipe(map((r) => r.data));
  }
  get(id: string): Observable<ImportBatch> {
    return this.http.get<Envelope<ImportBatch>>(this.path(id)).pipe(map((r) => r.data));
  }
  upload(file: File): Observable<ImportBatch> {
    const body = new FormData();
    body.append('file', file, file.name);
    return this.http
      .post<Envelope<ImportBatch>>(this.url.to('imports'), body)
      .pipe(map((r) => r.data));
  }
  analyse(id: string, mapping: Record<string, number | null>): Observable<ImportBatch> {
    return this.http
      .post<Envelope<ImportBatch>>(`${this.path(id)}/analyse`, { mapping })
      .pipe(map((r) => r.data));
  }
  confirm(id: string, options: ConfirmOptions): Observable<ImportBatch> {
    return this.http
      .post<Envelope<ImportBatch>>(`${this.path(id)}/confirm`, options)
      .pipe(map((r) => r.data));
  }
  errorReport(id: string): Observable<Blob> {
    return this.http.get(`${this.path(id)}/errors`, { responseType: 'blob' });
  }

  private path(id: string): string {
    return this.url.to(`imports/${encodeURIComponent(id)}`);
  }
}
