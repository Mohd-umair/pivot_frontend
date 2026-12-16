import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { ApiUrl } from '../http/api-url';
import { MenuNode } from './menu.models';

/** Abstraction over the menu API, so tests (or a static menu) can supply another. */
export abstract class MenuGateway {
  abstract myMenu(): Observable<readonly MenuNode[]>;
}

@Injectable()
export class HttpMenuGateway extends MenuGateway {
  private readonly http = inject(HttpClient);
  private readonly url = inject(ApiUrl);

  myMenu(): Observable<readonly MenuNode[]> {
    return this.http
      .get<{ data: readonly MenuNode[] }>(this.url.to('me/menu'))
      .pipe(map((res) => res.data));
  }
}
