import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { ApiUrl } from '../../../core/http/api-url';
import { AdminProject, ProjectPayload } from './projects-admin.models';

/** Admin > Projects API (backend: can:settings.manage). */
export abstract class ProjectsAdminGateway {
  abstract list(): Observable<readonly AdminProject[]>;
  abstract create(payload: ProjectPayload): Observable<AdminProject>;
  abstract update(id: string, payload: ProjectPayload): Observable<AdminProject>;
}

interface Envelope<T> {
  readonly data: T;
}

@Injectable()
export class HttpProjectsAdminGateway extends ProjectsAdminGateway {
  private readonly http = inject(HttpClient);
  private readonly url = inject(ApiUrl);

  list(): Observable<readonly AdminProject[]> {
    return this.http
      .get<Envelope<AdminProject[]>>(this.url.to('admin/projects'))
      .pipe(map((r) => r.data));
  }

  create(payload: ProjectPayload): Observable<AdminProject> {
    return this.http
      .post<Envelope<AdminProject>>(this.url.to('admin/projects'), payload)
      .pipe(map((r) => r.data));
  }

  update(id: string, payload: ProjectPayload): Observable<AdminProject> {
    return this.http
      .put<Envelope<AdminProject>>(this.url.to(`admin/projects/${encodeURIComponent(id)}`), payload)
      .pipe(map((r) => r.data));
  }
}
