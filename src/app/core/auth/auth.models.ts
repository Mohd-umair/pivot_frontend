/** Permission keys mirror backend config/permissions.php. */
export type Permission =
  | 'employees.view'
  | 'hr.edit'
  | 'sensitive.view'
  | 'import.run'
  | 'hse.view'
  | 'hse.edit'
  | 'qr.manage'
  | 'qr.scan'
  | 'medical.view'
  | 'medical.edit'
  | 'medical.summary'
  | 'reports.export'
  | 'users.manage'
  | 'roles.manage'
  | 'settings.manage'
  | 'menu.manage'
  | 'audit.view'
  | 'erp.sync'
  | 'attendance.view'
  | 'attendance.devices'
  | 'transfers.approve'
  | 'manpower.view'
  | 'manpower.manage'
  | 'manpower.team'
  | 'manpower.approve'
  | 'manpower.correct'
  | 'manpower.absent'
  | 'manpower.month'
  | 'ppe.view'
  | 'ppe.issue'
  | 'ppe.settings'
  | 'ppe.allot';

export interface ProjectPermissions {
  readonly id: string; // ULID
  readonly code: string;
  readonly name: string;
  readonly permissions: readonly Permission[];
}

export interface CurrentUser {
  readonly id: string; // ULID
  readonly name: string;
  readonly email: string;
  readonly must_change_password: boolean;
  readonly last_login_at: string | null;
  readonly permissions: {
    readonly all: readonly Permission[];
    readonly company_wide: readonly Permission[];
    readonly projects: readonly ProjectPermissions[];
  };
}

export interface LoginCredentials {
  readonly email: string;
  readonly password: string;
}

export interface ChangePasswordPayload {
  readonly current_password: string;
  readonly password: string;
  readonly password_confirmation: string;
}
