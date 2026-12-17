import { Routes } from '@angular/router';

import { permissionGuard } from '../../core/auth/auth.guards';
import { unsavedChangesGuard } from '../../shared/forms/unsaved-changes.guard';

/** /employees/... (the parent route already requires employees.view). */
export const EMPLOYEE_ROUTES: Routes = [
  {
    path: '',
    title: 'Employees · Induction Records',
    data: { help: 'employees' },
    loadComponent: () => import('./list/employees.page').then((m) => m.EmployeesPage),
  },
  {
    path: 'new',
    title: 'Add employee · Induction Records',
    data: { help: 'employees.form' },
    canMatch: [permissionGuard('hr.edit')],
    canDeactivate: [unsavedChangesGuard],
    loadComponent: () => import('./form/employee-form.page').then((m) => m.EmployeeFormPage),
  },
  {
    path: ':id/edit',
    title: 'Edit employee · Induction Records',
    data: { help: 'employees.form' },
    canMatch: [permissionGuard('hr.edit')],
    canDeactivate: [unsavedChangesGuard],
    loadComponent: () => import('./form/employee-form.page').then((m) => m.EmployeeFormPage),
  },
  {
    path: ':id',
    title: 'Employee · Induction Records',
    data: { help: 'employees.profile' },
    loadComponent: () =>
      import('./profile/employee-profile.page').then((m) => m.EmployeeProfilePage),
  },
];
