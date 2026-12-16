import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { ApiUrl } from '../../../core/http/api-url';
import { Page } from '../admin.models';
import {
  AccessEntry,
  ActivityEntry,
  AlertPreview,
  AlertRule,
  AlertRuleOptions,
  AlertRulePayload,
  AuditOptions,
  AuditQuery,
  SettingItem,
} from './settings.models';

/* Abstract ports, bound in admin.routes.ts. */

export abstract class SettingsGateway {
  abstract settings(): Observable<readonly SettingItem[]>;
  abstract saveSettings(
    values: Record<string, number | string>,
  ): Observable<readonly SettingItem[]>;
  abstract rules(): Observable<{ rules: readonly AlertRule[]; options: AlertRuleOptions }>;
  abstract createRule(rule: AlertRulePayload): Observable<AlertRule>;
  abstract updateRule(id: string, rule: Partial<AlertRulePayload>): Observable<AlertRule>;
  abstract removeRule(id: string): Observable<void>;
  abstract preview(): Observable<readonly AlertPreview[]>;
}

export abstract class AuditGateway {
  abstract options(): Observable<AuditOptions>;
  abstract activity(query: AuditQuery): Observable<Page<ActivityEntry>>;
  abstract access(query: AuditQuery): Observable<Page<AccessEntry>>;
}

interface Envelope<T> {
  readonly data: T;
}

@Injectable()
export class HttpSettingsGateway extends SettingsGateway {
  private readonly http = inject(HttpClient);
  private readonly url = inject(ApiUrl);

  settings(): Observable<readonly SettingItem[]> {
    return this.http
      .get<Envelope<SettingItem[]>>(this.url.to('admin/settings'))
      .pipe(map((r) => r.data));
  }
  saveSettings(values: Record<string, number | string>): Observable<readonly SettingItem[]> {
    return this.http
      .put<Envelope<SettingItem[]>>(this.url.to('admin/settings'), values)
      .pipe(map((r) => r.data));
  }
  rules(): Observable<{ rules: readonly AlertRule[]; options: AlertRuleOptions }> {
    return this.http
      .get<Envelope<AlertRule[]> & { meta: AlertRuleOptions }>(this.url.to('admin/alert-rules'))
      .pipe(map((r) => ({ rules: r.data, options: r.meta })));
  }
  createRule(rule: AlertRulePayload): Observable<AlertRule> {
    return this.http
      .post<Envelope<AlertRule>>(this.url.to('admin/alert-rules'), rule)
      .pipe(map((r) => r.data));
  }
  updateRule(id: string, rule: Partial<AlertRulePayload>): Observable<AlertRule> {
    return this.http.patch<Envelope<AlertRule>>(this.rulePath(id), rule).pipe(map((r) => r.data));
  }
  removeRule(id: string): Observable<void> {
    return this.http.delete<unknown>(this.rulePath(id)).pipe(map(() => undefined));
  }
  preview(): Observable<readonly AlertPreview[]> {
    return this.http
      .get<Envelope<AlertPreview[]>>(this.url.to('admin/alert-rules/preview'))
      .pipe(map((r) => r.data));
  }

  private rulePath(id: string): string {
    return this.url.to(`admin/alert-rules/${encodeURIComponent(id)}`);
  }
}

@Injectable()
export class HttpAuditGateway extends AuditGateway {
  private readonly http = inject(HttpClient);
  private readonly url = inject(ApiUrl);

  options(): Observable<AuditOptions> {
    return this.http
      .get<Envelope<AuditOptions>>(this.url.to('admin/audit-logs/options'))
      .pipe(map((r) => r.data));
  }
  activity(query: AuditQuery): Observable<Page<ActivityEntry>> {
    return this.http.get<Page<ActivityEntry>>(this.url.to('admin/audit-logs/activity'), {
      params: auditParams(query),
    });
  }
  access(query: AuditQuery): Observable<Page<AccessEntry>> {
    return this.http.get<Page<AccessEntry>>(this.url.to('admin/audit-logs/access'), {
      params: auditParams(query),
    });
  }
}

/** Query -> params, leaving out empty filters. */
export function auditParams(query: AuditQuery): HttpParams {
  let params = new HttpParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== null && value !== undefined && value !== '')
      params = params.set(key, String(value));
  }
  return params;
}
