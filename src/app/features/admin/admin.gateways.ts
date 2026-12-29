import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { ApiUrl } from '../../core/http/api-url';
import { EmployeeSummary } from '../../shared/employee/employee-details';
import {
  AccessOptions,
  AdminUser,
  AssignmentDates,
  CreatedUser,
  NewAssignment,
  NewUser,
  Page,
  PermissionModule,
  Role,
  RoleAssignment,
  RoleHistoryEntry,
  RolePayload,
  UserProfile,
  UserQuery,
} from './admin.models';

/* Abstract ports (bound in app.config.ts), so pages never touch HttpClient. */

export abstract class RolesGateway {
  abstract list(): Observable<readonly Role[]>;
  abstract get(id: string): Observable<Role>;
  abstract catalog(): Observable<readonly PermissionModule[]>;
  abstract create(payload: RolePayload): Observable<Role>;
  abstract update(id: string, payload: Partial<RolePayload>): Observable<Role>;
  abstract clone(id: string, name: string): Observable<Role>;
  abstract remove(id: string): Observable<void>;
  /** Brings a deleted role back with the permissions it had. */
  abstract restore(id: string): Observable<Role>;
  /** Who changed the role, when and why. Newest first. */
  abstract history(id: string): Observable<readonly RoleHistoryEntry[]>;
}

export abstract class UsersGateway {
  abstract list(query: UserQuery): Observable<Page<AdminUser>>;
  abstract get(id: string): Observable<AdminUser>;
  abstract options(): Observable<AccessOptions>;
  /** The employee with exactly this ID; a 422 says why there is none to use. */
  abstract findEmployee(employeeNo: string): Observable<EmployeeSummary>;
  abstract create(user: NewUser): Observable<CreatedUser>;
  abstract update(id: string, user: Partial<UserProfile>): Observable<AdminUser>;
  abstract setActive(id: string, active: boolean): Observable<AdminUser>;
  abstract resetPassword(id: string): Observable<string>;
  abstract unlock(id: string): Observable<AdminUser>;
  abstract grant(userId: string, assignment: NewAssignment): Observable<RoleAssignment>;
  abstract changeDates(
    userId: string,
    assignmentId: string,
    dates: AssignmentDates,
  ): Observable<RoleAssignment>;
  abstract revoke(userId: string, assignmentId: string): Observable<void>;
}

interface Envelope<T> {
  readonly data: T;
}

@Injectable()
export class HttpRolesGateway extends RolesGateway {
  private readonly http = inject(HttpClient);
  private readonly url = inject(ApiUrl);

  list(): Observable<readonly Role[]> {
    return this.http.get<Envelope<Role[]>>(this.url.to('admin/roles')).pipe(map((r) => r.data));
  }
  get(id: string): Observable<Role> {
    return this.http.get<Envelope<Role>>(this.path(id)).pipe(map((r) => r.data));
  }
  catalog(): Observable<readonly PermissionModule[]> {
    return this.http
      .get<Envelope<PermissionModule[]>>(this.url.to('admin/permissions'))
      .pipe(map((r) => r.data));
  }
  create(payload: RolePayload): Observable<Role> {
    return this.http
      .post<Envelope<Role>>(this.url.to('admin/roles'), payload)
      .pipe(map((r) => r.data));
  }
  update(id: string, payload: Partial<RolePayload>): Observable<Role> {
    return this.http.patch<Envelope<Role>>(this.path(id), payload).pipe(map((r) => r.data));
  }
  clone(id: string, name: string): Observable<Role> {
    return this.http
      .post<Envelope<Role>>(`${this.path(id)}/clone`, { name })
      .pipe(map((r) => r.data));
  }
  remove(id: string): Observable<void> {
    return this.http.delete<unknown>(this.path(id)).pipe(map(() => undefined));
  }

  restore(id: string): Observable<Role> {
    return this.http.post<Envelope<Role>>(`${this.path(id)}/restore`, {}).pipe(map((r) => r.data));
  }

  history(id: string): Observable<readonly RoleHistoryEntry[]> {
    return this.http
      .get<Envelope<RoleHistoryEntry[]>>(`${this.path(id)}/history`)
      .pipe(map((r) => r.data));
  }

  private path(id: string): string {
    return this.url.to(`admin/roles/${encodeURIComponent(id)}`);
  }
}

@Injectable()
export class HttpUsersGateway extends UsersGateway {
  private readonly http = inject(HttpClient);
  private readonly url = inject(ApiUrl);

  list(query: UserQuery): Observable<Page<AdminUser>> {
    let params = new HttpParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== null && value !== undefined && value !== '') params = params.set(key, value);
    }
    return this.http.get<Page<AdminUser>>(this.url.to('admin/users'), { params });
  }
  get(id: string): Observable<AdminUser> {
    return this.http.get<Envelope<AdminUser>>(this.path(id)).pipe(map((r) => r.data));
  }
  options(): Observable<AccessOptions> {
    return this.http
      .get<Envelope<AccessOptions>>(this.url.to('admin/access-options'))
      .pipe(map((r) => r.data));
  }
  findEmployee(employeeNo: string): Observable<EmployeeSummary> {
    return this.http
      .get<Envelope<EmployeeSummary>>(this.url.to('admin/employee-lookup'), {
        params: { employee_no: employeeNo },
      })
      .pipe(map((r) => r.data));
  }
  create(user: NewUser): Observable<CreatedUser> {
    return this.http
      .post<Envelope<AdminUser> & { meta: { temporary_password: string } }>(
        this.url.to('admin/users'),
        user,
      )
      .pipe(map((r) => ({ user: r.data, temporaryPassword: r.meta.temporary_password })));
  }
  update(id: string, user: Partial<UserProfile>): Observable<AdminUser> {
    return this.http.patch<Envelope<AdminUser>>(this.path(id), user).pipe(map((r) => r.data));
  }
  setActive(id: string, active: boolean): Observable<AdminUser> {
    return this.http
      .post<Envelope<AdminUser>>(`${this.path(id)}/status`, { is_active: active })
      .pipe(map((r) => r.data));
  }
  resetPassword(id: string): Observable<string> {
    return this.http
      .post<Envelope<{ temporary_password: string }>>(`${this.path(id)}/password-reset`, {})
      .pipe(map((r) => r.data.temporary_password));
  }
  unlock(id: string): Observable<AdminUser> {
    return this.http
      .post<Envelope<AdminUser>>(`${this.path(id)}/unlock`, {})
      .pipe(map((r) => r.data));
  }
  grant(userId: string, assignment: NewAssignment): Observable<RoleAssignment> {
    return this.http
      .post<Envelope<RoleAssignment>>(`${this.path(userId)}/assignments`, assignment)
      .pipe(map((r) => r.data));
  }
  changeDates(
    userId: string,
    assignmentId: string,
    dates: AssignmentDates,
  ): Observable<RoleAssignment> {
    return this.http
      .patch<Envelope<RoleAssignment>>(this.assignmentPath(userId, assignmentId), dates)
      .pipe(map((r) => r.data));
  }
  revoke(userId: string, assignmentId: string): Observable<void> {
    return this.http
      .delete<unknown>(this.assignmentPath(userId, assignmentId))
      .pipe(map(() => undefined));
  }

  private path(id: string): string {
    return this.url.to(`admin/users/${encodeURIComponent(id)}`);
  }
  private assignmentPath(userId: string, assignmentId: string): string {
    return `${this.path(userId)}/assignments/${encodeURIComponent(assignmentId)}`;
  }
}
