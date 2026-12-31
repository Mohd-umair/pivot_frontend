import { inject } from '@angular/core';
import { Routes } from '@angular/router';
import { map } from 'rxjs';

import { authGuard, companyWideGuard, guestGuard, permissionGuard } from './core/auth/auth.guards';
import { AuthService } from './core/auth/auth.service';
import { ADMIN_PERMISSIONS, firstPage } from './layout/navigation';

export const routes: Routes = [
  {
    path: 'login',
    title: 'Sign in · Induction Records',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/login.page').then((m) => m.LoginPage),
  },
  // Helmet scan (public): a finder sees name/photo/project, qr.tags.scan holders the emergency card.
  {
    path: 's/:code',
    title: 'Helmet tag · Pivot',
    loadComponent: () => import('./features/qr/scan-card.page').then((m) => m.ScanCardPage),
  },
  // Full-screen camera scanner, outside the shell so it can use the whole screen.
  {
    path: 'scan',
    title: 'Scan helmet · Induction Records',
    data: { help: 'scan' },
    // authGuard first: a signed-out user goes to login (and comes back), not to 'no access'.
    canActivate: [authGuard, permissionGuard('qr.tags.scan')],
    loadComponent: () => import('./features/qr/scanner.page').then((m) => m.ScannerPage),
  },
  {
    path: '',
    canActivate: [authGuard],
    loadComponent: () => import('./layout/shell').then((m) => m.Shell),
    children: [
      {
        path: '',
        pathMatch: 'full',
        // Signed out: login first, and the choice is made after it.
        redirectTo: () => {
          const auth = inject(AuthService);
          return auth.ensureSession().pipe(map((ok) => (ok ? firstPage(auth) : '/login')));
        },
      },
      {
        path: 'dashboard',
        title: 'Dashboard · Induction Records',
        data: { help: 'dashboard' },
        canMatch: [permissionGuard('dashboard.overview.view')],
        loadComponent: () =>
          import('./features/dashboard/dashboard.page').then((m) => m.DashboardPage),
      },
      {
        path: 'change-password',
        title: 'Change password · Induction Records',
        data: { help: 'account' },
        loadComponent: () =>
          import('./features/auth/change-password.page').then((m) => m.ChangePasswordPage),
      },
      {
        path: 'employees',
        canMatch: [permissionGuard('employees.list.view')],
        loadChildren: () =>
          import('./features/employees/employees.routes').then((m) => m.EMPLOYEE_ROUTES),
      },
      {
        path: 'org-chart',
        title: 'Organisation chart · Induction Records',
        data: { help: 'org-chart', wide: true },
        canMatch: [permissionGuard('org-chart.chart.view')],
        loadComponent: () =>
          import('./features/org-chart/org-chart.page').then((m) => m.OrgChartPage),
      },
      {
        path: 'standard-structure',
        title: 'Standard structure · Induction Records',
        data: { help: 'org-chart.structure' },
        canMatch: [companyWideGuard('org-chart.designations.view')],
        loadComponent: () =>
          import('./features/org-chart/standard-structure.page').then(
            (m) => m.StandardStructurePage,
          ),
      },
      {
        path: 'towers',
        title: 'Towers & departments · Induction Records',
        data: { help: 'org-chart.setup' },
        canMatch: [permissionGuard('org-chart.towers.view')],
        loadComponent: () => import('./features/org-chart/towers.page').then((m) => m.TowersPage),
      },
      {
        // The list of projects: its own menu now, the page and its API permission are the admin ones.
        path: 'projects',
        title: 'Projects · Induction Records',
        data: { help: 'admin.projects' },
        canMatch: [permissionGuard('admin.projects.view')],
        loadChildren: () =>
          import('./features/admin/projects/projects.routes').then((m) => m.PROJECT_ROUTES),
      },
      // Where these pages were before the Projects menu.
      { path: 'admin/projects', pathMatch: 'full', redirectTo: 'projects' },
      { path: 'chart-setup', pathMatch: 'full', redirectTo: 'towers' },
      {
        path: 'staff-requirement',
        title: 'Staff requirement · Induction Records',
        data: { help: 'org-chart.requirement' },
        canMatch: [permissionGuard('org-chart.requirement.view')],
        loadComponent: () =>
          import('./features/org-chart/staff-requirement.page').then((m) => m.StaffRequirementPage),
      },
      {
        path: 'attendance/daily',
        title: 'Daily attendance · Induction Records',
        data: { help: 'attendance.daily' },
        canMatch: [permissionGuard('attendance.daily.view')],
        loadComponent: () =>
          import('./features/attendance/daily-attendance.page').then((m) => m.DailyAttendancePage),
      },
      {
        path: 'manpower/supplier-workers',
        title: 'Supplier workers · Induction Records',
        data: { help: 'manpower.supplier-workers' },
        canMatch: [permissionGuard('manpower.supplier-workers.view')],
        loadComponent: () =>
          import('./features/manpower/supplier-workers.page').then((m) => m.SupplierWorkersPage),
      },
      {
        path: 'manpower/zones',
        title: 'Project zones · Induction Records',
        data: { help: 'manpower.zones' },
        canMatch: [permissionGuard('manpower.zones.view')],
        loadComponent: () => import('./features/manpower/zones.page').then((m) => m.ZonesPage),
      },
      {
        path: 'manpower/team',
        title: 'My team · Induction Records',
        data: { help: 'manpower.team' },
        canMatch: [permissionGuard('manpower.team.view')],
        loadComponent: () => import('./features/manpower/team.page').then((m) => m.TeamPage),
      },
      {
        path: 'manpower/approvals',
        title: 'Team approvals · Induction Records',
        data: { help: 'manpower.approvals' },
        canMatch: [permissionGuard('manpower.approvals.view')],
        loadComponent: () =>
          import('./features/manpower/approvals.page').then((m) => m.TeamApprovalsPage),
      },
      {
        path: 'manpower/problems',
        title: 'Attendance issues · Induction Records',
        data: { help: 'manpower.problems' },
        canMatch: [permissionGuard('manpower.issues.view')],
        loadComponent: () =>
          import('./features/manpower/problems.page').then((m) => m.AttendanceProblemsPage),
      },
      {
        path: 'manpower/report',
        title: 'Daily manpower report · Induction Records',
        data: { help: 'manpower.report' },
        canMatch: [permissionGuard('manpower.report.view')],
        loadComponent: () =>
          import('./features/manpower/report.page').then((m) => m.ManpowerReportPage),
      },
      {
        path: 'manpower/timesheets',
        title: 'Supplier timesheets · Induction Records',
        data: { help: 'manpower.timesheets' },
        canMatch: [permissionGuard('manpower.timesheets.view')],
        loadComponent: () =>
          import('./features/manpower/timesheets.page').then((m) => m.SupplierTimesheetsPage),
      },
      {
        path: 'manpower/month',
        title: 'Monthly record · Induction Records',
        data: { help: 'manpower.month' },
        canMatch: [permissionGuard('manpower.month.view')],
        loadComponent: () => import('./features/manpower/month.page').then((m) => m.MonthPage),
      },
      {
        path: 'attendance/other-site',
        title: 'At another site · Induction Records',
        data: { help: 'attendance.other-site' },
        canMatch: [companyWideGuard('attendance.other-site.view')],
        loadComponent: () =>
          import('./features/attendance/other-site.page').then((m) => m.OtherSitePage),
      },
      {
        path: 'attendance/transfers',
        title: 'Transfer requests · Induction Records',
        data: { help: 'attendance.transfers' },
        canMatch: [permissionGuard('attendance.transfer-requests.view')],
        loadComponent: () =>
          import('./features/attendance/transfer-requests.page').then(
            (m) => m.TransferRequestsPage,
          ),
      },
      {
        path: 'import',
        title: 'Import HR list · Induction Records',
        data: { help: 'import' },
        canMatch: [companyWideGuard('employees.list.import')],
        loadComponent: () =>
          import('./features/imports/import-wizard.page').then((m) => m.ImportWizardPage),
      },
      {
        path: 'inductions',
        title: 'Induction register · Induction Records',
        data: { help: 'inductions' },
        canMatch: [permissionGuard('safety.inductions.view')],
        loadComponent: () =>
          import('./features/hse/inductions/induction-register.page').then(
            (m) => m.InductionRegisterPage,
          ),
      },
      {
        path: 'certificates',
        title: 'Certificates · Induction Records',
        data: { help: 'certificates' },
        canMatch: [permissionGuard('safety.certificates.view')],
        loadComponent: () =>
          import('./features/hse/certificates/certificates.page').then((m) => m.CertificatesPage),
      },
      {
        path: 'incidents',
        data: { help: 'incidents' },
        canMatch: [permissionGuard('safety.incidents.view')],
        children: [
          {
            path: '',
            title: 'Incidents · Induction Records',
            loadComponent: () =>
              import('./features/hse/incidents/incidents.page').then((m) => m.IncidentsPage),
          },
          {
            path: 'new',
            title: 'Report incident · Induction Records',
            canMatch: [permissionGuard('safety.incidents.add')],
            loadComponent: () =>
              import('./features/hse/incidents/incident-form.page').then((m) => m.IncidentFormPage),
          },
          {
            path: ':id',
            title: 'Incident · Induction Records',
            loadComponent: () =>
              import('./features/hse/incidents/incident-form.page').then((m) => m.IncidentFormPage),
          },
        ],
      },
      // Old address of the page (bookmarks, menu rows not migrated yet).
      { path: 'qr', pathMatch: 'full', redirectTo: 'qr-stickers' },
      {
        path: 'qr-stickers',
        title: 'QR & stickers · Induction Records',
        data: { help: 'qr' },
        canMatch: [permissionGuard('qr.tags.view')],
        loadComponent: () => import('./features/qr/qr-stickers.page').then((m) => m.QrStickersPage),
      },
      {
        path: 'medical',
        title: 'Medical worklist · Induction Records',
        data: { help: 'medical' },
        canMatch: [permissionGuard('medical.screenings.view')],
        loadComponent: () =>
          import('./features/medical/worklist.page').then((m) => m.MedicalWorklistPage),
      },
      {
        path: 'reports',
        title: 'Reports · Induction Records',
        data: { help: 'reports' },
        canMatch: [permissionGuard('employees.list.export', 'safety.compliance.export')],
        loadComponent: () => import('./features/reports/reports.page').then((m) => m.ReportsPage),
      },
      // Guards ask for the same permission as the page's sidebar link (app.routes.spec.ts).
      {
        path: 'ppe',
        children: [
          {
            path: 'issue',
            title: 'Issue PPE · Induction Records',
            data: { help: 'ppe.issue' },
            canMatch: [permissionGuard('ppe.given.add')],
            loadComponent: () =>
              import('./features/ppe/issue/ppe-issue.page').then((m) => m.PpeIssuePage),
          },
          {
            path: 'expiring',
            title: 'Expiring PPE · Induction Records',
            data: { help: 'ppe.expiring' },
            canMatch: [permissionGuard('ppe.reports.view')],
            loadComponent: () =>
              import('./features/ppe/expiring/ppe-expiring.page').then((m) => m.PpeExpiringPage),
          },
          {
            path: 'subcontractors',
            title: 'Subcontractor PPE · Induction Records',
            data: { help: 'ppe.subcontractors' },
            canMatch: [permissionGuard('ppe.subcontractors.view')],
            loadComponent: () =>
              import('./features/ppe/subcontractors/subcontractor-ppe.page').then(
                (m) => m.SubcontractorPpePage,
              ),
          },
          {
            path: 'allotments',
            title: 'Project stock · Induction Records',
            data: { help: 'ppe.allotments' },
            canMatch: [permissionGuard('ppe.stock.view')],
            loadComponent: () =>
              import('./features/ppe/allotments/ppe-allotments.page').then(
                (m) => m.PpeAllotmentsPage,
              ),
          },
          {
            path: 'register',
            title: 'PPE register · Induction Records',
            data: { help: 'ppe.register' },
            canMatch: [permissionGuard('ppe.given.view')],
            loadComponent: () =>
              import('./features/ppe/register/ppe-register.page').then((m) => m.PpeRegisterPage),
          },
          {
            path: 'monthly',
            title: 'Monthly PPE report · Induction Records',
            data: { help: 'ppe.monthly' },
            canMatch: [permissionGuard('ppe.reports.view')],
            loadComponent: () =>
              import('./features/ppe/monthly/ppe-monthly.page').then((m) => m.PpeMonthlyPage),
          },
          {
            path: 'settings',
            title: 'PPE items · Induction Records',
            data: { help: 'ppe.settings' },
            canMatch: [companyWideGuard('ppe.items.view')],
            loadComponent: () =>
              import('./features/ppe/settings/ppe-settings.page').then((m) => m.PpeSettingsPage),
          },
          {
            path: 'reasons',
            title: 'PPE reasons · Induction Records',
            data: { help: 'ppe.reasons' },
            canMatch: [companyWideGuard('ppe.reasons.view')],
            loadComponent: () =>
              import('./features/ppe/reasons/ppe-reasons.page').then((m) => m.PpeReasonsPage),
          },
          {
            path: 'kits',
            title: 'Standard kits · Induction Records',
            data: { help: 'ppe.kits' },
            canMatch: [companyWideGuard('ppe.kits.view')],
            loadComponent: () =>
              import('./features/ppe/kits/ppe-kits.page').then((m) => m.PpeKitsPage),
          },
        ],
      },
      {
        path: 'admin',
        canMatch: [permissionGuard(...ADMIN_PERMISSIONS)],
        loadChildren: () => import('./features/admin/admin.routes').then((m) => m.ADMIN_ROUTES),
      },
      {
        path: 'forbidden',
        title: 'No access · Induction Records',
        loadComponent: () =>
          import('./features/placeholder/status.pages').then((m) => m.ForbiddenPage),
      },
      {
        path: '**',
        title: 'Not found · Induction Records',
        loadComponent: () =>
          import('./features/placeholder/status.pages').then((m) => m.NotFoundPage),
      },
    ],
  },
];
