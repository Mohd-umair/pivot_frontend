import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, catchError, finalize, map, of, shareReplay, tap } from 'rxjs';

import { AuthGateway } from './auth.gateway';
import { ChangePasswordPayload, CurrentUser, LoginCredentials, Permission } from './auth.models';

/**
 * Session state for the SPA (signals). This only DRIVES THE UI: showing or
 * hiding menus and buttons. The API re-checks every permission on every
 * request, so tampering with this state in the browser grants nothing.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly gateway = inject(AuthGateway);

  private readonly userState = signal<CurrentUser | null>(null);
  private sessionCheck$: Observable<boolean> | null = null;

  readonly user = this.userState.asReadonly();
  readonly isAuthenticated = computed(() => this.userState() !== null);
  readonly mustChangePassword = computed(() => this.userState()?.must_change_password ?? false);
  /**
   * Signed in and free to use the app. While a new password is still owed, the
   * API refuses everything but the account calls, so nothing else is loaded.
   */
  readonly canUseApp = computed(() => this.isAuthenticated() && !this.mustChangePassword());

  private readonly companyWide = computed(
    () => new Set(this.userState()?.permissions.company_wide ?? []),
  );
  private readonly anywhere = computed(() => new Set(this.userState()?.permissions.all ?? []));
  private readonly byProject = computed(
    () =>
      new Map(
        (this.userState()?.permissions.projects ?? []).map((p) => [p.id, new Set(p.permissions)]),
      ),
  );

  /**
   * With a project id: may the user do this on that project?
   * Without: may the user do this on any project (menus, global buttons)?
   */
  can(permission: Permission, projectId?: string | null): boolean {
    if (this.companyWide().has(permission)) return true;
    if (projectId) return this.byProject().get(projectId)?.has(permission) ?? false;
    return this.anywhere().has(permission);
  }

  /** Granted on all projects (e.g. import: one file spans every project). */
  canCompanyWide(permission: Permission): boolean {
    return this.companyWide().has(permission);
  }

  canAny(permissions: readonly Permission[], projectId?: string | null): boolean {
    return permissions.some((p) => this.can(p, projectId));
  }

  /** Restores the session from the cookie once per app load (shared by all guards). */
  ensureSession(): Observable<boolean> {
    if (this.userState()) return of(true);
    this.sessionCheck$ ??= this.gateway.me().pipe(
      tap((user) => this.userState.set(user)),
      map(() => true),
      catchError(() => of(false)),
      finalize(() => (this.sessionCheck$ = null)),
      shareReplay(1),
    );
    return this.sessionCheck$;
  }

  login(credentials: LoginCredentials): Observable<CurrentUser> {
    return this.gateway.login(credentials).pipe(tap((user) => this.userState.set(user)));
  }

  changePassword(payload: ChangePasswordPayload): Observable<CurrentUser> {
    return this.gateway.changePassword(payload).pipe(tap((user) => this.userState.set(user)));
  }

  logout(): Observable<void> {
    return this.gateway.logout().pipe(
      catchError(() => of(undefined)),
      finalize(() => this.clearSession()),
    );
  }

  clearSession(): void {
    this.userState.set(null);
  }
}
