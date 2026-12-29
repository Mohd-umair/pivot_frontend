import { provideHttpClient, withInterceptors, withNoXsrfProtection } from '@angular/common/http';
import {
  ApplicationConfig,
  isDevMode,
  provideBrowserGlobalErrorListeners,
  provideZonelessChangeDetection,
} from '@angular/core';
import { MAT_DIALOG_DEFAULT_OPTIONS } from '@angular/material/dialog';
import { MAT_FORM_FIELD_DEFAULT_OPTIONS } from '@angular/material/form-field';
import { MAT_ICON_DEFAULT_OPTIONS } from '@angular/material/icon';
import { MAT_SELECT_CONFIG } from '@angular/material/select';
import { provideRouter, withComponentInputBinding, withInMemoryScrolling } from '@angular/router';
import { provideServiceWorker } from '@angular/service-worker';

import { routes } from './app.routes';
import { AuthGateway, HttpAuthGateway } from './core/auth/auth.gateway';
import { APP_CONFIG, AppConfig } from './core/config/app-config';
import { apiCredentialsInterceptor } from './core/http/api-credentials.interceptor';
import { authErrorInterceptor } from './core/http/auth-error.interceptor';
import { HelpGateway, HttpHelpGateway } from './core/help/help.gateway';
import {
  HttpNotificationsGateway,
  NotificationsGateway,
} from './core/notifications/notifications.gateway';
import { HttpMenuGateway, MenuGateway } from './core/menu/menu.gateway';
import { HttpProjectGateway, ProjectGateway } from './core/project/project.gateway';
import { HttpManpowerGateway, ManpowerGateway } from './features/manpower/manpower.gateway';
import { HttpOrgChartGateway, OrgChartGateway } from './features/org-chart/org-chart.gateway';
import { HttpMonthGateway, MonthGateway } from './features/manpower/month.gateway';
import { HttpReportGateway, ReportGateway } from './features/manpower/report.gateway';
import { HttpReviewGateway, ReviewGateway } from './features/manpower/review.gateway';
import { HttpTeamGateway, TeamGateway } from './features/manpower/team.gateway';
import { HttpTimesheetGateway, TimesheetGateway } from './features/manpower/timesheet.gateway';
import { AttendanceGateway, HttpAttendanceGateway } from './features/attendance/attendance.gateway';
import { DashboardGateway, HttpDashboardGateway } from './features/dashboard/dashboard.gateway';
import { EmployeesGateway, HttpEmployeesGateway } from './features/employees/employees.gateway';
import { HseGateway, HttpHseGateway } from './features/hse/hse.gateway';
import { HttpImportsGateway, ImportsGateway } from './features/imports/imports.gateway';
import { HttpQrGateway, QrGateway } from './features/qr/qr.gateway';
import { HttpMedicalGateway, MedicalGateway } from './features/medical/medical.gateway';
import { DIALOG_DEFAULTS } from './shared/ui/dialog-defaults';
import { FilesGateway, HttpFilesGateway } from './shared/files/files.gateway';
import { HttpReportsGateway, ReportsGateway } from './features/reports/reports.gateway';
import { HttpPpeGateway, PpeGateway } from './features/ppe/ppe.gateway';

/**
 * Composition root of the SPA. Abstract gateways are bound to their HTTP
 * implementations here (Dependency Inversion), mirroring the backend's
 * DomainServiceProvider.
 */
export function appConfig(config: AppConfig): ApplicationConfig {
  return {
    providers: [
      { provide: APP_CONFIG, useValue: config },
      { provide: PpeGateway, useClass: HttpPpeGateway },
      { provide: OrgChartGateway, useClass: HttpOrgChartGateway },
      { provide: ManpowerGateway, useClass: HttpManpowerGateway },
      { provide: ReportGateway, useClass: HttpReportGateway },
      { provide: TimesheetGateway, useClass: HttpTimesheetGateway },
      { provide: MonthGateway, useClass: HttpMonthGateway },
      { provide: ReviewGateway, useClass: HttpReviewGateway },
      { provide: TeamGateway, useClass: HttpTeamGateway },
      { provide: AttendanceGateway, useClass: HttpAttendanceGateway },
      provideBrowserGlobalErrorListeners(),
      provideZonelessChangeDetection(),
      // PWA: caches the app shell only (ngsw-config.json); API responses are never cached.
      provideServiceWorker('ngsw-worker.js', {
        enabled: !isDevMode(),
        registrationStrategy: 'registerWhenStable:30000',
      }),
      provideRouter(
        routes,
        withComponentInputBinding(),
        withInMemoryScrolling({ scrollPositionRestoration: 'top' }),
      ),
      // Built-in XSRF handling skips absolute URLs; apiCredentialsInterceptor does it for our API only.
      provideHttpClient(
        withNoXsrfProtection(),
        withInterceptors([apiCredentialsInterceptor, authErrorInterceptor]),
      ),

      { provide: AuthGateway, useClass: HttpAuthGateway },
      { provide: MenuGateway, useClass: HttpMenuGateway },
      { provide: HelpGateway, useClass: HttpHelpGateway },
      { provide: NotificationsGateway, useClass: HttpNotificationsGateway },
      { provide: ProjectGateway, useClass: HttpProjectGateway },
      { provide: DashboardGateway, useClass: HttpDashboardGateway },
      { provide: EmployeesGateway, useClass: HttpEmployeesGateway },
      { provide: ImportsGateway, useClass: HttpImportsGateway },
      { provide: HseGateway, useClass: HttpHseGateway },
      { provide: QrGateway, useClass: HttpQrGateway },
      { provide: MedicalGateway, useClass: HttpMedicalGateway },
      { provide: FilesGateway, useClass: HttpFilesGateway },
      { provide: ReportsGateway, useClass: HttpReportsGateway },

      { provide: MAT_ICON_DEFAULT_OPTIONS, useValue: { fontSet: 'material-symbols-rounded' } },
      { provide: MAT_DIALOG_DEFAULT_OPTIONS, useValue: DIALOG_DEFAULTS },
      { provide: MAT_FORM_FIELD_DEFAULT_OPTIONS, useValue: { appearance: 'outline' } },
      // null = the panel fits its longest option (capped in styles.scss), so long names stay on one line.
      { provide: MAT_SELECT_CONFIG, useValue: { panelWidth: null } },
    ],
  };
}
