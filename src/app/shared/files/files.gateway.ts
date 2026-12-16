import { HttpClient, HttpEventType } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, filter, map } from 'rxjs';

import { ApiUrl } from '../../core/http/api-url';
import { StoredFileMeta, UploadState, UploadTarget } from './files.models';

/** Port for employee attachments (bound in app.config.ts). */
export abstract class FilesGateway {
  /** Uploads and attaches in one request, reporting progress. */
  abstract upload(file: File, target: UploadTarget): Observable<UploadState>;
  /** The bytes, through the permission-checked endpoint (every call is logged). */
  abstract content(id: string): Observable<Blob>;
  abstract remove(id: string): Observable<void>;
}

@Injectable()
export class HttpFilesGateway extends FilesGateway {
  private readonly http = inject(HttpClient);
  private readonly url = inject(ApiUrl);

  upload(file: File, target: UploadTarget): Observable<UploadState> {
    const body = new FormData();
    body.append('file', file, file.name);
    body.append('category', target.category);
    body.append('employee', target.employee);
    if (target.record) body.append('record', target.record);
    if (target.side) body.append('side', target.side);

    return this.http
      .post<{ data: StoredFileMeta }>(this.url.to('files'), body, {
        reportProgress: true,
        observe: 'events',
      })
      .pipe(
        map((event): UploadState | null => {
          if (event.type === HttpEventType.UploadProgress) {
            const percent = event.total ? Math.round((100 * event.loaded) / event.total) : 0;
            return { kind: 'progress', percent };
          }
          if (event.type === HttpEventType.Response && event.body) {
            return { kind: 'done', file: event.body.data };
          }
          return null;
        }),
        filter((s): s is UploadState => s !== null),
      );
  }

  content(id: string): Observable<Blob> {
    return this.http.get(this.url.to(`files/${encodeURIComponent(id)}`), { responseType: 'blob' });
  }

  remove(id: string): Observable<void> {
    return this.http
      .delete(this.url.to(`files/${encodeURIComponent(id)}`))
      .pipe(map(() => undefined));
  }
}
