import { Permission } from '../../core/auth/auth.models';

/* ---------- Roles ---------- */

export interface Role {
  readonly id: string; // ULID
  readonly name: string;
  readonly description: string | null;
  readonly colour: string;
  readonly is_system: boolean;
  readonly is_active: boolean;
  readonly permissions?: readonly Permission[];
  readonly assignments_count?: number;
}

/** A deleted role whose name was typed again (sent with the 422). */
export interface DeletedRole {
  readonly id: string; // ULID
  readonly name: string;
  readonly description: string | null;
  readonly permissions_count: number;
  readonly deleted_at: string | null;
}

export interface RolePayload {
  readonly name: string;
  readonly description: string | null;
  readonly colour: string;
  readonly is_active: boolean;
  readonly permissions: readonly Permission[];
}

export interface CatalogPermission {
  readonly key: Permission;
  readonly label: string;
  readonly description: string;
  /** module.feature.action; null in a module that still has the old list. */
  readonly feature: string | null;
  readonly action: string | null;
  readonly action_label: string | null;
  /** Granted together with this one (adding brings View). */
  readonly includes: readonly Permission[];
  /** The page does not work without these; the editor only warns. */
  readonly needs: readonly Permission[];
  readonly company_wide_only: boolean;
}

export interface PermissionModule {
  readonly module: string;
  readonly label: string;
  /** Admin permissions only count when the role is granted on ALL projects. */
  readonly company_wide_only: boolean;
  /** Rows of the permission table; empty = the module still has the old list. */
  readonly features: readonly { readonly key: string; readonly label: string }[];
  readonly permissions: readonly CatalogPermission[];
}

/* ---------- Users ---------- */

export interface ProjectRef {
  readonly id: string;
  readonly code: string;
  readonly name: string;
}

export interface RoleAssignment {
  readonly id: string;
  readonly role: Pick<Role, 'id' | 'name' | 'colour' | 'is_system' | 'is_active'>;
  /** null = all projects (company-wide) */
  readonly project: ProjectRef | null;
  readonly valid_from: string | null; // yyyy-mm-dd
  readonly valid_to: string | null;
  readonly is_current: boolean;
  readonly granted_at: string | null;
}

export interface AdminUser {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly designation: string | null;
  /** The employee the account was filled from, when there is one. */
  readonly employee_no?: string | null;
  readonly is_active: boolean;
  readonly is_locked: boolean;
  readonly must_change_password: boolean;
  readonly last_login_at: string | null;
  readonly created_at: string | null;
  /** The signed-in admin: the API refuses changes to one's own access. */
  readonly is_self: boolean;
  readonly assignments: readonly RoleAssignment[];
}

export type UserStatusFilter = 'active' | 'inactive' | 'locked';

export interface UserQuery {
  readonly search?: string;
  readonly status?: UserStatusFilter | null;
  readonly role?: string | null;
  readonly project?: string | null;
  readonly page?: number;
  readonly per_page?: number;
}

export interface Page<T> {
  readonly data: readonly T[];
  readonly meta: {
    readonly current_page: number;
    readonly per_page: number;
    readonly total: number;
  };
}

export interface RoleOption extends Pick<
  Role,
  'id' | 'name' | 'colour' | 'is_system' | 'is_active'
> {
  readonly permissions_count: number;
}

export interface AccessOptions {
  readonly roles: readonly RoleOption[];
  readonly projects: readonly ProjectRef[];
}

/** What the profile card of a user can change. */
export interface UserProfile {
  readonly name: string;
  readonly email: string;
  readonly designation: string;
}

export interface NewUser extends UserProfile {
  /** Empty when the person is not in the employee list. */
  readonly employee_no: string;
}

export interface CreatedUser {
  readonly user: AdminUser;
  readonly temporaryPassword: string;
}

export interface AssignmentDates {
  readonly valid_from: string | null;
  readonly valid_to: string | null;
}

export interface NewAssignment extends AssignmentDates {
  readonly role: string;
  /** null = all projects */
  readonly project: string | null;
}
