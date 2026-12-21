import { HttpClient, HttpErrorResponse, HttpResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, from, map, switchMap, throwError } from 'rxjs';

import { ApiUrl } from '../../core/http/api-url';
import { employeeQueryParams } from '../employees/employees.gateway';
import { EmployeeQuery } from '../employees/employees.models';

/** The Excel reports the API offers (GET /exports/<report>.xlsx). */
export type ReportKind = 'employees' | 'compliance';

/** Filters and sort of an export: the employee list's own, without paging. */
export type ReportFilters = Partial<Omit<EmployeeQuery, 'page' | 'per_page'>>;

export interface DownloadedFile {
  readonly blob: Blob;
  readonly fileName: string;
}

export abstract class ReportsGateway {
  abstract download(report: ReportKind, filters: ReportFilters): Observable<DownloadedFile>;
}

@Injectable()
export class HttpReportsGateway extends ReportsGateway {
  private readonly http = inject(HttpClient);
  private readonly url = inject(ApiUrl);

  download(report: ReportKind, filters: ReportFilters): Observable<DownloadedFile> {
    const params = employeeQueryParams({ ...filters, search: filters.search?.trim() ?? '' });
    return this.http
      .get(this.url.to(`exports/${report}.xlsx`), {
        params,
        responseType: 'blob',
        observe: 'response',
      })
      .pipe(
        map((res: HttpResponse<Blob>) => ({
          blob: res.body ?? new Blob(),
          fileName: fileNameFrom(res.headers.get('content-disposition')) ?? `${report}.xlsx`,
        })),
        catchError((err: unknown) =>
          from(withJsonBody(err)).pipe(switchMap((e) => throwError(() => e))),
        ),
      );
  }
}

/** `attachment; filename=employees-2026-12-15.xlsx` -> the file name (never a path). */
export function fileNameFrom(disposition: string | null): string | null {
  const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition ?? '');
  if (!match) return null;
  const name = decodeURIComponent(match[1]).split(/[\\/]/).pop() ?? '';
  return name === '' ? null : name;
}

/**
 * A blob request's error body is a Blob too; turn it back into JSON so
 * apiErrorMessage() can show the server's validation message.
 */
export async function withJsonBody(err: unknown): Promise<unknown> {
  if (!(err instanceof HttpErrorResponse) || !(err.error instanceof Blob)) return err;
  try {
    const body: unknown = JSON.parse(await err.error.text());
    return new HttpErrorResponse({
      error: body,
      headers: err.headers,
      status: err.status,
      statusText: err.statusText,
      url: err.url ?? undefined,
    });
  } catch {
    return err;
  }
}
