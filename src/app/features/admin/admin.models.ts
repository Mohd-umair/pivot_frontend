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
  /** People holding the role (one user on two projects counts once). */
  readonly users_count?: number;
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
  /** Why the role changes; kept with the change in the audit log. */
  readonly reason?: string | null;
}

/** One entry of a role's Change history. */
export interface RoleHistoryEntry {
  readonly at: string | null;
  /** created, updated, deleted, restored or permissions_changed. */
  readonly event: string | null;
  readonly by: string | null;
  /** Permission labels, e.g. "Safety: Inductions: Add". */
  readonly granted: readonly string[];
  readonly revoked: readonly string[];
  readonly changes: readonly {
    readonly field: string;
    readonly old: unknown;
    readonly new: unknown;
  }[];
  readonly reason: string | null;
}

export interface CatalogPermission {
  readonly key: Permission;
  readonly label: string;
  readonly description: string;
  /** The key is module.feature.action. */
  readonly feature: string;
  readonly action: string;
  readonly action_label: string;
  /** Granted together with this one (adding brings View). */
  readonly includes: readonly Permission[];
  /** The page does not work without these; the editor only warns. */
  readonly needs: readonly Permission[];
  readonly company_wide_only: boolean;
  /** Marked "Sensitive" in the role editor; changes no access. */
  readonly sensitive: boolean;
  /** What the editor says while a sensitive permission is not ticked. */
  readonly when_off: string | null;
}

export interface CatalogFeature {
  readonly key: string;
  readonly label: string;
  /** The grey line under the name. */
  readonly description: string;
}

export interface PermissionModule {
  readonly module: string;
  readonly label: string;
  /** Admin permissions only count when the role is granted on ALL projects. */
  readonly company_wide_only: boolean;
  /** Rows of the permission table. */
  readonly features: readonly CatalogFeature[];
  /** A few words on why the whole module is sensitive, or null. */
  readonly sensitive: string | null;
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
