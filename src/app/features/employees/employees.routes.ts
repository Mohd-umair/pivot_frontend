import { Routes } from '@angular/router';

import { permissionGuard } from '../../core/auth/auth.guards';
import { unsavedChangesGuard } from '../../shared/forms/unsaved-changes.guard';

/** /employees/... (the parent route already requires employees.view). */
export const EMPLOYEE_ROUTES: Routes = [
  {
    path: '',
    title: 'Employees · Induction Records',
    loadComponent: () => import('./list/employees.page').then((m) => m.EmployeesPage),
  },
  {
    path: 'new',
    title: 'Add employee · Induction Records',
    canMatch: [permissionGuard('hr.edit')],
    canDeactivate: [unsavedChangesGuard],
    loadComponent: () => import('./form/employee-form.page').then((m) => m.EmployeeFormPage),
  },
  {
    path: ':id/edit',
    title: 'Edit employee · Induction Records',
    canMatch: [permissionGuard('hr.edit')],
    canDeactivate: [unsavedChangesGuard],
    loadComponent: () => import('./form/employee-form.page').then((m) => m.EmployeeFormPage),
  },
  {
    path: ':id',
    title: 'Employee · Induction Records',
    loadComponent: () =>
      import('./profile/employee-profile.page').then((m) => m.EmployeeProfilePage),
  },
];
