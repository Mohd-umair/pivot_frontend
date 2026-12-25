import { Injectable, computed, inject } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { Subject, catchError, combineLatest, map, of, startWith, switchMap } from 'rxjs';

import { AuthService } from '../auth/auth.service';
import { MenuGateway } from './menu.gateway';
import { MenuNode } from './menu.models';

type MenuStatus = 'idle' | 'loading' | 'ready' | 'error';

interface MenuState {
  readonly status: MenuStatus;
  readonly items: readonly MenuNode[];
}

const EMPTY: MenuState = { status: 'idle', items: [] };

/**
 * The signed-in user's sidebar menu (from the database via GET /me/menu).
 * Follows the session: loads after login and on app start when the cookie
 * session is restored, reloads when the user changes, clears on logout.
 * Not asked for while the user must set a new password (the API would refuse).
 * Hiding an item is UI only; every API route still checks its own permission.
 */
@Injectable({ providedIn: 'root' })
export class MenuService {
  private readonly gateway = inject(MenuGateway);
  private readonly auth = inject(AuthService);
  private readonly retry$ = new Subject<void>();

  private readonly state = toSignal(
    combineLatest([toObservable(this.auth.user), this.retry$.pipe(startWith(undefined))]).pipe(
      switchMap(([user]) =>
        user && !user.must_change_password
          ? this.gateway.myMenu().pipe(
              map((items): MenuState => ({ status: 'ready', items })),
              catchError(() => of<MenuState>({ status: 'error', items: [] })),
              startWith<MenuState>({ status: 'loading', items: [] }),
            )
          : of(EMPTY),
      ),
    ),
    { initialValue: EMPTY },
  );

  readonly items = computed(() => this.state().items);
  readonly status = computed(() => this.state().status);

  reload(): void {
    this.retry$.next();
  }
}
