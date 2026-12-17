import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { ApiUrl } from '../http/api-url';
import { GlobalHelp, PageHelp } from './help.models';

/** Abstraction over the help API (tests can supply another). */
export abstract class HelpGateway {
  /** Everything the user can do, page by page. */
  abstract everything(): Observable<GlobalHelp>;
  /** One page; with a project id, only what the user may do on that project. */
  abstract page(key: string, projectId: string | null): Observable<PageHelp>;
}

@Injectable()
export class HttpHelpGateway extends HelpGateway {
  private readonly http = inject(HttpClient);
  private readonly url = inject(ApiUrl);

  everything(): Observable<GlobalHelp> {
    return this.http.get<{ data: GlobalHelp }>(this.url.to('me/help')).pipe(map((res) => res.data));
  }

  page(key: string, projectId: string | null): Observable<PageHelp> {
    const params: Record<string, string> = projectId ? { project: projectId } : {};
    return this.http
      .get<{ data: PageHelp }>(this.url.to(`me/help/${encodeURIComponent(key)}`), { params })
      .pipe(map((res) => res.data));
  }
}
