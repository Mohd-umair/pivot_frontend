import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { ApiUrl } from '../../core/http/api-url';
import { DashboardAlerts, DashboardSummary } from './dashboard.models';

export abstract class DashboardGateway {
  abstract summary(projectId: string | null): Observable<DashboardSummary>;
  abstract alerts(projectId: string | null): Observable<DashboardAlerts>;
}

@Injectable()
export class HttpDashboardGateway extends DashboardGateway {
  private readonly http = inject(HttpClient);
  private readonly url = inject(ApiUrl);

  summary(projectId: string | null): Observable<DashboardSummary> {
    return this.get<DashboardSummary>('dashboard/summary', projectId);
  }

  alerts(projectId: string | null): Observable<DashboardAlerts> {
    return this.get<DashboardAlerts>('dashboard/alerts', projectId);
  }

  private get<T>(path: string, projectId: string | null): Observable<T> {
    const params = projectId ? new HttpParams().set('project', projectId) : undefined;
    return this.http.get<{ data: T }>(this.url.to(path), { params }).pipe(map((r) => r.data));
  }
}
