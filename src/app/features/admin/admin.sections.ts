import { Permission } from '../../core/auth/auth.models';

export interface AdminSection {
  readonly path: string;
  readonly label: string;
  readonly permission: Permission;
}

/** Tabs of the admin area, in display order. Data, not markup (Open/Closed). */
export const ADMIN_SECTIONS: readonly AdminSection[] = [
  { path: 'users', label: 'Users', permission: 'users.manage' },
  { path: 'roles', label: 'Roles & permissions', permission: 'roles.manage' },
  { path: 'settings', label: 'Settings', permission: 'settings.manage' },
  { path: 'audit', label: 'Audit log', permission: 'audit.view' },
];
