import { Dialog } from '@angular/cdk/dialog';
import { MatDialog } from '@angular/material/dialog';
import { Routes } from '@angular/router';

import { HttpProjectsAdminGateway, ProjectsAdminGateway } from './projects-admin.gateway';

/**
 * The Projects page (/projects). The gateway is provided here, so the code stays
 * out of the main bundle. The dialog services are provided with it: the popup of
 * a project is built from THIS injector and can then inject the gateway.
 */
export const PROJECT_ROUTES: Routes = [
  {
    path: '',
    pathMatch: 'full',
    providers: [
      { provide: ProjectsAdminGateway, useClass: HttpProjectsAdminGateway },
      Dialog,
      MatDialog,
    ],
    loadComponent: () => import('./projects.page').then((m) => m.ProjectsPage),
  },
];
