import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { ApiUrl } from '../http/api-url';
import { Project } from './project.models';

export abstract class ProjectGateway {
  abstract list(): Observable<readonly Project[]>;
}

@Injectable()
export class HttpProjectGateway extends ProjectGateway {
  private readonly http = inject(HttpClient);
  private readonly url = inject(ApiUrl);

  list(): Observable<readonly Project[]> {
    return this.http.get<{ data: Project[] }>(this.url.to('projects')).pipe(map((r) => r.data));
  }
}
