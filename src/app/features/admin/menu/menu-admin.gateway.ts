import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { ApiUrl } from '../../../core/http/api-url';
import { MenuAdminItem, MenuItemPayload, MenuMove, MenuOptions } from './menu-admin.models';

/* Abstract port, bound in admin.routes.ts. */
export abstract class MenuAdminGateway {
  abstract tree(): Observable<readonly MenuAdminItem[]>;
  abstract trashed(): Observable<readonly MenuAdminItem[]>;
  abstract options(): Observable<MenuOptions>;
  abstract create(item: MenuItemPayload): Observable<MenuAdminItem>;
  abstract update(id: number, item: MenuItemPayload): Observable<MenuAdminItem>;
  abstract remove(id: number): Observable<void>;
  abstract restore(id: number): Observable<MenuAdminItem>;
  /** Saves a drag and drop; answers with the new tree. */
  abstract reorder(moves: readonly MenuMove[]): Observable<readonly MenuAdminItem[]>;
}

interface Envelope<T> {
  readonly data: T;
}

@Injectable()
export class HttpMenuAdminGateway extends MenuAdminGateway {
  private readonly http = inject(HttpClient);
  private readonly url = inject(ApiUrl);

  tree(): Observable<readonly MenuAdminItem[]> {
    return this.http
      .get<Envelope<MenuAdminItem[]>>(this.url.to('admin/menu-items'))
      .pipe(map((r) => r.data));
  }
  trashed(): Observable<readonly MenuAdminItem[]> {
    return this.http
      .get<Envelope<MenuAdminItem[]>>(this.url.to('admin/menu-items/trashed'))
      .pipe(map((r) => r.data));
  }
  options(): Observable<MenuOptions> {
    return this.http
      .get<Envelope<MenuOptions>>(this.url.to('admin/menu-items/options'))
      .pipe(map((r) => r.data));
  }
  create(item: MenuItemPayload): Observable<MenuAdminItem> {
    return this.http
      .post<Envelope<MenuAdminItem>>(this.url.to('admin/menu-items'), item)
      .pipe(map((r) => r.data));
  }
  update(id: number, item: MenuItemPayload): Observable<MenuAdminItem> {
    return this.http.put<Envelope<MenuAdminItem>>(this.path(id), item).pipe(map((r) => r.data));
  }
  remove(id: number): Observable<void> {
    return this.http.delete<unknown>(this.path(id)).pipe(map(() => undefined));
  }
  restore(id: number): Observable<MenuAdminItem> {
    return this.http
      .post<Envelope<MenuAdminItem>>(`${this.path(id)}/restore`, {})
      .pipe(map((r) => r.data));
  }
  reorder(moves: readonly MenuMove[]): Observable<readonly MenuAdminItem[]> {
    return this.http
      .put<Envelope<MenuAdminItem[]>>(this.url.to('admin/menu-items/reorder'), { items: moves })
      .pipe(map((r) => r.data));
  }

  private path(id: number): string {
    return this.url.to(`admin/menu-items/${encodeURIComponent(String(id))}`);
  }
}
