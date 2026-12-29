import { inject } from '@angular/core';
import { Dialog } from '@angular/cdk/dialog';
import { MatDialog } from '@angular/material/dialog';
import { Routes } from '@angular/router';

import { permissionGuard } from '../../core/auth/auth.guards';
import { AuthService } from '../../core/auth/auth.service';
import { ADMIN_SECTIONS } from './admin.sections';
import { HttpRolesGateway, HttpUsersGateway, RolesGateway, UsersGateway } from './admin.gateways';
import {
  AuditGateway,
  HttpAuditGateway,
  HttpSettingsGateway,
  SettingsGateway,
} from './settings/settings.gateways';
import { HttpMenuAdminGateway, MenuAdminGateway } from './menu/menu-admin.gateway';
import { HttpProjectsAdminGateway, ProjectsAdminGateway } from './projects/projects-admin.gateway';
import { ErpSyncGateway, HttpErpSyncGateway } from './erp-sync/erp-sync.gateway';

const title = (t: string) => `${t} · Administration · Induction Records`;

/**
 * Lazy admin area. Gateways are provided here (not in app.config) so the
 * admin code stays out of the main bundle; pages depend on the abstractions.
 * Guards are UX only: the API checks every permission itself.
 */
export const ADMIN_ROUTES: Routes = [
  {
    path: '',
    providers: [
      { provide: UsersGateway, useClass: HttpUsersGateway },
      { provide: RolesGateway, useClass: HttpRolesGateway },
      { provide: SettingsGateway, useClass: HttpSettingsGateway },
      { provide: AuditGateway, useClass: HttpAuditGateway },
      { provide: MenuAdminGateway, useClass: HttpMenuAdminGateway },
      { provide: ProjectsAdminGateway, useClass: HttpProjectsAdminGateway },
      { provide: ErpSyncGateway, useClass: HttpErpSyncGateway },
      // Route-level dialog services build dialogs from THIS injector, so dialog
      // components can inject the gateways above (the root ones can't).
      // MatDialog delegates to the CDK Dialog, so both are needed.
      Dialog,
      MatDialog,
    ],
    loadComponent: () => import('./admin.layout').then((m) => m.AdminLayout),
    children: [
      {
        path: '',
        pathMatch: 'full',
        // First section this user may open.
        redirectTo: () => {
          const auth = inject(AuthService);
          return ADMIN_SECTIONS.find((s) => auth.canAny(s.permissions))?.path ?? '/forbidden';
        },
      },
      {
        path: 'users',
        title: title('Users'),
        data: { help: 'admin.users' },
        canMatch: [permissionGuard('admin.users.view')],
        loadComponent: () => import('./users/users.page').then((m) => m.UsersPage),
      },
      {
        path: 'users/:id',
        title: title('User'),
        data: { help: 'admin.users' },
        canMatch: [permissionGuard('admin.users.view')],
        loadComponent: () => import('./users/user-detail.page').then((m) => m.UserDetailPage),
      },
      {
        path: 'roles',
        title: title('Roles'),
        data: { help: 'admin.roles' },
        canMatch: [permissionGuard('admin.roles.view')],
        loadComponent: () => import('./roles/roles.page').then((m) => m.RolesPage),
      },
      {
        path: 'roles/new',
        title: title('New role'),
        data: { help: 'admin.roles' },
        canMatch: [permissionGuard('admin.roles.add')],
        loadComponent: () => import('./roles/role-editor.page').then((m) => m.RoleEditorPage),
      },
      {
        path: 'roles/:id',
        title: title('Role'),
        data: { help: 'admin.roles' },
        canMatch: [permissionGuard('admin.roles.view')],
        loadComponent: () => import('./roles/role-editor.page').then((m) => m.RoleEditorPage),
      },
      {
        path: 'projects',
        title: title('Projects'),
        data: { help: 'admin.projects' },
        canMatch: [permissionGuard('admin.projects.view')],
        loadComponent: () => import('./projects/projects.page').then((m) => m.ProjectsPage),
      },
      {
        path: 'settings',
        title: title('Settings'),
        data: { help: 'admin.settings' },
        canMatch: [permissionGuard('admin.settings.view', 'admin.alert-rules.view')],
        loadComponent: () => import('./settings/settings.page').then((m) => m.SettingsPage),
      },
      {
        path: 'settings/menu',
        title: title('Menu'),
        data: { help: 'admin.menu' },
        canMatch: [permissionGuard('admin.menu.view')],
        loadComponent: () => import('./menu/menu-manager.page').then((m) => m.MenuManagerPage),
      },
      {
        path: 'audit',
        title: title('Audit log'),
        data: { help: 'admin.audit' },
        canMatch: [permissionGuard('admin.audit.view')],
        loadComponent: () => import('./audit/audit.page').then((m) => m.AuditPage),
      },
      {
        path: 'erp-sync',
        title: title('ERP sync'),
        data: { help: 'admin.erp-sync' },
        canMatch: [permissionGuard('admin.erp.view')],
        loadComponent: () => import('./erp-sync/erp-sync.page').then((m) => m.ErpSyncPage),
      },
      {
        path: 'punch-devices',
        title: title('Punch devices'),
        data: { help: 'admin.punch-devices' },
        canMatch: [permissionGuard('attendance.devices.view')],
        loadComponent: () =>
          import('../attendance/punch-devices.page').then((m) => m.PunchDevicesPage),
      },
    ],
  },
];
