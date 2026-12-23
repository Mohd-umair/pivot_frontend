import { Permission } from '../../core/auth/auth.models';

export interface AdminSection {
  readonly path: string;
  readonly label: string;
  readonly permission: Permission;
  /** Highlight the tab only on its own page (not on child pages such as settings/menu). */
  readonly exact?: boolean;
}

/** Tabs of the admin area, in display order. Data, not markup (Open/Closed). */
export const ADMIN_SECTIONS: readonly AdminSection[] = [
  { path: 'users', label: 'Users', permission: 'users.manage' },
  { path: 'roles', label: 'Roles & permissions', permission: 'roles.manage' },
  { path: 'settings', label: 'Settings', permission: 'settings.manage', exact: true },
  { path: 'settings/menu', label: 'Menu', permission: 'menu.manage' },
  { path: 'audit', label: 'Audit log', permission: 'audit.view' },
  { path: 'erp-sync', label: 'ERP sync', permission: 'erp.sync' },
  { path: 'punch-devices', label: 'Punch devices', permission: 'attendance.devices' },
];
