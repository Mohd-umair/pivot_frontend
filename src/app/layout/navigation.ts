import { Permission } from '../core/auth/auth.models';

export interface NavItem {
  readonly label: string;
  readonly icon: string; // Material Symbols name
  readonly route: string;
  /** Shown when the user holds ANY of these (on any project). Empty = everyone. */
  readonly permissions: readonly Permission[];
  /** The permission must be granted on all projects (company-wide). */
  readonly companyWide?: boolean;
}

export interface NavSection {
  readonly title?: string;
  readonly items: readonly NavItem[];
}

/**
 * Static menu, now used ONLY by the role editor's "what this role will see"
 * preview. The real sidebar comes from the database (GET /me/menu, see
 * core/menu/menu.service.ts).
 */
export const NAVIGATION: readonly NavSection[] = [
  {
    items: [
      {
        label: 'Dashboard',
        icon: 'dashboard',
        route: '/dashboard',
        permissions: ['employees.view'],
      },
    ],
  },
  {
    title: 'Records',
    items: [
      { label: 'Employees', icon: 'badge', route: '/employees', permissions: ['employees.view'] },
      {
        label: 'At another site',
        icon: 'wrong_location',
        route: '/attendance/other-site',
        permissions: ['attendance.view'],
        companyWide: true,
      },
      {
        label: 'Transfer requests',
        icon: 'move_location',
        route: '/attendance/transfers',
        permissions: ['transfers.approve'],
      },
      {
        label: 'Inductions',
        icon: 'school',
        route: '/inductions',
        permissions: ['hse.view'],
      },
      {
        label: 'Certificates',
        icon: 'workspace_premium',
        route: '/certificates',
        permissions: ['hse.view'],
      },
      { label: 'Incidents', icon: 'report', route: '/incidents', permissions: ['hse.view'] },
      {
        label: 'Medical',
        icon: 'medical_services',
        route: '/medical',
        permissions: ['medical.view'],
      },
    ],
  },
  {
    title: 'Tools',
    items: [
      {
        label: 'QR & Stickers',
        icon: 'qr_code_2',
        route: '/qr-stickers',
        permissions: ['qr.manage'],
      },
      {
        label: 'Scan helmet',
        icon: 'qr_code_scanner',
        route: '/scan',
        permissions: ['qr.scan'],
      },
      {
        label: 'Import',
        icon: 'upload_file',
        route: '/import',
        permissions: ['import.run'],
        companyWide: true,
      },
      { label: 'Reports', icon: 'bar_chart', route: '/reports', permissions: ['reports.export'] },
    ],
  },
  {
    title: 'Administration',
    items: [
      {
        label: 'Admin',
        icon: 'admin_panel_settings',
        route: '/admin',
        permissions: [
          'users.manage',
          'roles.manage',
          'settings.manage',
          'menu.manage',
          'audit.view',
          'erp.sync',
          'attendance.devices',
        ],
      },
    ],
  },
];
