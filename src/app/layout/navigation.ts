import { Permission } from '../core/auth/auth.models';
import { AuthService } from '../core/auth/auth.service';
import { MenuNode, hasRoute } from '../core/menu/menu.models';

export interface NavItem {
  readonly label: string;
  readonly icon: string; // Material Symbols name
  readonly route: string;
  /** Shown when the user holds ANY of these (on any project). Empty = everyone. */
  readonly permissions: readonly Permission[];
  /** The permission must be granted on all projects (company-wide). */
  readonly companyWide?: boolean;
  /** Listed only while the sidebar has this link (an admin can hide it there). */
  readonly followsMenu?: boolean;
}

export interface NavSection {
  readonly title?: string;
  readonly items: readonly NavItem[];
}

/** Each opens one of the admin pages. */
export const ADMIN_PERMISSIONS: readonly Permission[] = [
  'admin.users.view',
  'admin.roles.view',
  'admin.settings.view',
  'admin.alert-rules.view',
  'admin.menu.view',
  'admin.audit.view',
  'admin.erp.view',
  'attendance.devices.view',
];

/**
 * Static menu, used by the role editor's "what this role will see" preview and
 * to choose the first page after sign-in. The real sidebar comes from the
 * database (GET /me/menu, see core/menu/menu.service.ts).
 */
export const NAVIGATION: readonly NavSection[] = [
  {
    items: [
      {
        label: 'Dashboard',
        icon: 'dashboard',
        route: '/dashboard',
        permissions: ['dashboard.overview.view'],
      },
      {
        label: 'Employees',
        icon: 'badge',
        route: '/employees',
        permissions: ['employees.list.view'],
      },
    ],
  },
  {
    title: 'Projects',
    items: [
      {
        label: 'Projects',
        icon: 'apartment',
        route: '/projects',
        permissions: ['admin.projects.view'],
        companyWide: true,
      },
      {
        label: 'Staff requirement',
        icon: 'groups',
        route: '/staff-requirement',
        permissions: ['org-chart.requirement.view'],
      },
      {
        label: 'Towers & departments',
        icon: 'domain',
        route: '/towers',
        permissions: ['org-chart.towers.view'],
      },
    ],
  },
  {
    title: 'Organisation',
    items: [
      {
        label: 'Organisation chart',
        icon: 'account_tree',
        route: '/org-chart',
        permissions: ['org-chart.chart.view'],
      },
      {
        label: 'Standard structure',
        icon: 'schema',
        route: '/standard-structure',
        permissions: ['org-chart.designations.view'],
        companyWide: true,
      },
    ],
  },
  {
    title: 'Attendance',
    items: [
      {
        label: 'Daily attendance',
        icon: 'event_available',
        route: '/attendance/daily',
        permissions: ['attendance.daily.view'],
      },
      {
        label: 'At another site',
        icon: 'wrong_location',
        route: '/attendance/other-site',
        permissions: ['attendance.other-site.view'],
        followsMenu: true,
        companyWide: true,
      },
      {
        label: 'Transfer requests',
        icon: 'move_location',
        route: '/attendance/transfers',
        permissions: ['attendance.transfer-requests.view'],
        followsMenu: true,
      },
      {
        label: 'Supplier workers',
        icon: 'group_add',
        route: '/manpower/supplier-workers',
        permissions: ['manpower.supplier-workers.view'],
      },
      {
        label: 'Project zones',
        icon: 'grid_view',
        route: '/manpower/zones',
        permissions: ['manpower.zones.view'],
      },
      {
        label: 'My team',
        icon: 'groups',
        route: '/manpower/team',
        permissions: ['manpower.team.view'],
      },
      {
        label: 'Team approvals',
        icon: 'fact_check',
        route: '/manpower/approvals',
        permissions: ['manpower.approvals.view'],
      },
      {
        label: 'Attendance issues',
        icon: 'rule',
        route: '/manpower/problems',
        permissions: ['manpower.issues.view'],
      },
      {
        label: 'Manpower report',
        icon: 'summarize',
        route: '/manpower/report',
        permissions: ['manpower.report.view'],
      },
      {
        label: 'Timesheets',
        icon: 'compare_arrows',
        route: '/manpower/timesheets',
        permissions: ['manpower.timesheets.view'],
      },
      {
        label: 'Monthly record',
        icon: 'calendar_month',
        route: '/manpower/month',
        permissions: ['manpower.month.view'],
      },
    ],
  },
  {
    title: 'Records',
    items: [
      {
        label: 'Inductions',
        icon: 'school',
        route: '/inductions',
        permissions: ['safety.inductions.view'],
      },
      {
        label: 'Certificates',
        icon: 'workspace_premium',
        route: '/certificates',
        permissions: ['safety.certificates.view'],
      },
      {
        label: 'Incidents',
        icon: 'report',
        route: '/incidents',
        permissions: ['safety.incidents.view'],
      },
      {
        label: 'Medical',
        icon: 'medical_services',
        route: '/medical',
        permissions: ['medical.screenings.view'],
      },
    ],
  },
  {
    title: 'PPE',
    items: [
      {
        label: 'Issue PPE',
        icon: 'assignment_ind',
        route: '/ppe/issue',
        permissions: ['ppe.given.add'],
      },
      {
        label: 'Expiring PPE',
        icon: 'event_busy',
        route: '/ppe/expiring',
        permissions: ['ppe.reports.view'],
      },
      {
        label: 'Subcontractor PPE',
        icon: 'engineering',
        route: '/ppe/subcontractors',
        permissions: ['ppe.subcontractors.view'],
      },
      {
        label: 'PPE register',
        icon: 'menu_book',
        route: '/ppe/register',
        permissions: ['ppe.given.view'],
      },
      {
        label: 'Monthly PPE report',
        icon: 'calendar_month',
        route: '/ppe/monthly',
        permissions: ['ppe.reports.view'],
      },
      {
        label: 'Project stock',
        icon: 'local_shipping',
        route: '/ppe/allotments',
        permissions: ['ppe.stock.view'],
      },
      {
        label: 'PPE items',
        icon: 'inventory_2',
        route: '/ppe/settings',
        permissions: ['ppe.items.view'],
        companyWide: true,
      },
      {
        label: 'PPE reasons',
        icon: 'rule',
        route: '/ppe/reasons',
        permissions: ['ppe.reasons.view'],
        companyWide: true,
      },
      {
        label: 'Standard kits',
        icon: 'checklist',
        route: '/ppe/kits',
        permissions: ['ppe.kits.view'],
        companyWide: true,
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
        permissions: ['qr.tags.view'],
      },
      {
        label: 'Scan helmet',
        icon: 'qr_code_scanner',
        route: '/scan',
        permissions: ['qr.tags.scan'],
      },
      {
        label: 'Import',
        icon: 'upload_file',
        route: '/import',
        permissions: ['employees.list.import'],
        companyWide: true,
      },
      {
        label: 'Reports',
        icon: 'bar_chart',
        route: '/reports',
        permissions: ['employees.list.export'],
      },
    ],
  },
  {
    title: 'Admin',
    items: [
      {
        label: 'Admin',
        icon: 'admin_panel_settings',
        route: '/admin',
        permissions: ADMIN_PERMISSIONS,
      },
    ],
  },
];

/** The static menu without the links that are hidden in the sidebar. */
export function navigationInMenu(menu: readonly MenuNode[]): readonly NavSection[] {
  return NAVIGATION.map((s) => ({
    ...s,
    items: s.items.filter((i) => !i.followsMenu || hasRoute(menu, i.route)),
  }));
}

/** Without a dashboard, a foreman, engineer, timekeeper or project head starts on their own page. */
const START_FIRST = [
  '/dashboard',
  '/manpower/team',
  '/manpower/approvals',
  '/manpower/problems',
  '/manpower/report',
];

/**
 * Where the user lands after sign-in: the first page of the menu they may open.
 * A page whose sidebar link can be hidden comes last.
 */
export function firstPage(auth: Pick<AuthService, 'can' | 'canCompanyWide'>): string {
  const open = NAVIGATION.flatMap((s) => s.items).filter((i) =>
    i.permissions.some((p) => (i.companyWide ? auth.canCompanyWide(p) : auth.can(p))),
  );
  const start = START_FIRST.find((r) => open.some((i) => i.route === r));
  return start ?? (open.find((i) => !i.followsMenu) ?? open[0])?.route ?? '/forbidden';
}
