import { Permission } from '../../core/auth/auth.models';
import { MenuNode, hasRoute } from '../../core/menu/menu.models';

export interface AdminSection {
  readonly path: string;
  readonly label: string;
  /** The tab opens with any of these. */
  readonly permissions: readonly Permission[];
  /** Highlight the tab only on its own page (not on child pages such as settings/menu). */
  readonly exact?: boolean;
  /** Show the tab only while the sidebar has a link to the page (an admin can hide it there). */
  readonly followsMenu?: boolean;
}

/** Tabs of the admin area, in display order. Data, not markup (Open/Closed). */
export const ADMIN_SECTIONS: readonly AdminSection[] = [
  { path: 'users', label: 'Users', permissions: ['admin.users.view'] },
  { path: 'roles', label: 'Roles & permissions', permissions: ['admin.roles.view'] },
  { path: 'projects', label: 'Projects', permissions: ['admin.projects.view'] },
  {
    path: 'settings',
    label: 'Settings',
    permissions: ['admin.settings.view', 'admin.alert-rules.view'],
    exact: true,
  },
  { path: 'settings/menu', label: 'Menu', permissions: ['admin.menu.view'] },
  { path: 'audit', label: 'Audit log', permissions: ['admin.audit.view'] },
  { path: 'erp-sync', label: 'ERP sync', permissions: ['admin.erp.view'] },
  {
    path: 'punch-devices',
    label: 'Punch devices',
    permissions: ['attendance.devices.view'],
    followsMenu: true,
  },
];

/** The tabs without those whose sidebar link is hidden. */
export function sectionsInMenu(menu: readonly MenuNode[]): readonly AdminSection[] {
  return ADMIN_SECTIONS.filter((s) => !s.followsMenu || hasRoute(menu, `/admin/${s.path}`));
}
