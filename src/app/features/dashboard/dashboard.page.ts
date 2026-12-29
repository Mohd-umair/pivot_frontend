import { DecimalPipe, PercentPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { RouterLink } from '@angular/router';

import { AuthService } from '../../core/auth/auth.service';
import { ProjectContextService } from '../../core/project/project-context.service';
import { PageHeader } from '../../shared/ui/page-header';
import { ProjectLabelPipe, projectLabel } from '../../shared/util/project-label';
import { ReportDownloads } from '../reports/report-downloads';
import {
  STATUS_META,
  STATUS_ORDER,
  complianceBadge,
  donutArcs,
  expiryBadge,
  formatPercent,
  percentOf,
  stackSegments,
} from './dashboard.charts';
import { DashboardGateway } from './dashboard.gateway';
import { DashboardAlerts, DashboardSummary } from './dashboard.models';
import { NeedsAction } from './needs-action';
import { StatTile } from './stat-tile';
import { WorkCard } from './work-card';
import { ppeGroups, screeningGroups } from './work-groups';

const DONUT_RADIUS = 48;
const DONUT_CIRCUMFERENCE = 2 * Math.PI * DONUT_RADIUS;
/** Projects shown before "View all projects". */
const PROJECT_PREVIEW = 8;

/**
 * Dashboard. Every figure comes from the API already limited to the user's
 * projects; the project switcher narrows it to one project.
 *
 * Who sees what: the API sends null for every part the user may not see
 * (safety.inductions.view, safety.certificates.view, medical.screenings.view,
 * ppe.view; ID documents: employees.documents.reveal or .edit) and the page leaves that
 * card out. Never by role name. No department labels are shown.
 *
 * Charts follow the data-viz rules: status colours only for status (with a
 * label legend), 2px spacers between fills, a table view, and a 2-part donut
 * with legend and direct values.
 */
@Component({
  selector: 'app-dashboard-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    PageHeader,
    ProjectLabelPipe,
    StatTile,
    NeedsAction,
    WorkCard,
    RouterLink,
    MatButtonModule,
    MatIconModule,
    MatProgressBarModule,
    MatButtonToggleModule,
    DecimalPipe,
    PercentPipe,
  ],
  templateUrl: './dashboard.page.html',
  styleUrls: ['../admin/admin.scss', './dashboard-badges.scss', './dashboard.page.scss'],
})
export class DashboardPage {
  private readonly gateway = inject(DashboardGateway);
  private readonly auth = inject(AuthService);
  protected readonly reports = inject(ReportDownloads);
  protected readonly projectContext = inject(ProjectContextService);

  /** Figures are null in the API's answer when the user may not see them. */
  protected readonly showInductions = computed(() => !!this.summary()?.compliance.induction);
  protected readonly showCertificates = computed(
    () => (this.summary()?.compliance.certificates_expiring ?? null) !== null,
  );
  protected readonly showIds = computed(
    () => (this.summary()?.compliance.ids_expiring ?? null) !== null,
  );
  protected readonly showNeedsAction = computed(() => {
    const a = this.alerts();
    return !!a && !!(a.refresher_overdue || a.refresher_due_soon || a.certificates || a.ids);
  });
  protected readonly screenings = computed(() => screeningGroups(this.alerts()));
  protected readonly ppe = computed(() =>
    ppeGroups(this.alerts(), (projectId) => this.auth.can('ppe.given.add', projectId)),
  );
  /** Anything for the wide column; without it the cards sit in one narrow column. */
  protected readonly hasMain = computed(
    () => this.showInductions() || this.screenings() !== null || this.ppe() !== null,
  );
  protected readonly canExport = computed(() => this.auth.can('safety.compliance.export'));
  protected readonly canImport = computed(() => this.auth.canCompanyWide('employees.list.import'));
  protected readonly canRecord = computed(() =>
    this.projectContext.projects().some((p) => this.auth.can('safety.inductions.add', p.id)),
  );

  protected readonly summary = signal<DashboardSummary | null>(null);
  protected readonly alerts = signal<DashboardAlerts | null>(null);
  protected readonly loading = signal(true);
  protected readonly failed = signal(false);
  protected readonly projectView = signal<'chart' | 'table'>('table');
  protected readonly showAllProjects = signal(false);

  protected readonly statusOrder = STATUS_ORDER;
  protected readonly statusMeta = STATUS_META;
  protected readonly donutRadius = DONUT_RADIUS;
  protected readonly formatPercent = formatPercent;

  protected readonly subtitle = computed(() => {
    const p = this.projectContext.selected();
    const s = this.summary();
    const parts = [p ? projectLabel(p) : 'All projects you have access to'];
    if (s) {
      if (!p)
        parts.push(
          `${s.projects.toLocaleString('en-US')} ${s.projects === 1 ? 'project' : 'projects'}`,
        );
      parts.push(`${s.active_employees.toLocaleString('en-US')} active employees`);
    }
    return parts.join(' · ');
  });

  /** Induction compliance: share of active workers whose induction is valid or due soon. */
  protected readonly compliance = computed(() => {
    const s = this.summary();
    if (!s) return null;
    const c = s.compliance.induction;
    if (!c) return null;
    const inDate = c.valid + c.due_soon;
    // Only the workers on projects where the user may see inductions.
    const total = inDate + c.overdue + c.missing;
    const percent = percentOf(inDate, total);
    return {
      counts: c,
      total,
      projects: s.by_project.filter((p) => p.induction !== null).length,
      inDate,
      percent,
      badge: complianceBadge(percent),
      segments: stackSegments(c),
    };
  });

  protected readonly tiles = computed(() => {
    const c = this.summary()?.compliance;
    if (!c) return null;
    return {
      refresherDue: expiryBadge(c.refresher_due_soon ?? 0),
      refresherOverdue: expiryBadge(0, c.refresher_overdue ?? 0, 'overdue'),
      certificates: expiryBadge(c.certificates_expiring ?? 0, c.certificates_expired ?? 0),
      ids: expiryBadge(c.ids_expiring ?? 0, c.ids_expired ?? 0),
    };
  });

  /** Induction status per project, largest headcount first. */
  protected readonly projectRows = computed(() =>
    (this.summary()?.by_project ?? [])
      .flatMap((r) => (r.employees > 0 && r.induction ? [{ ...r, induction: r.induction }] : []))
      .sort((a, b) => b.employees - a.employees)
      .map((r) => ({
        ...r,
        segments: stackSegments(r.induction),
        inDate: percentOf(r.induction.valid + r.induction.due_soon, r.employees),
      })),
  );
  protected readonly visibleProjectRows = computed(() =>
    this.showAllProjects() ? this.projectRows() : this.projectRows().slice(0, PROJECT_PREVIEW),
  );

  protected readonly split = computed(() => {
    const s = this.summary();
    const labour = s?.labour ?? 0;
    const staff = s?.staff ?? 0;
    const total = labour + staff;
    return {
      total,
      labour,
      staff,
      labourShare: total ? labour / total : 0,
      staffShare: total ? staff / total : 0,
      arcs: donutArcs(
        [
          { key: 'labour', value: labour },
          { key: 'staff', value: staff },
        ],
        DONUT_CIRCUMFERENCE,
      ),
    };
  });

  constructor() {
    // Reload whenever the selected project changes.
    effect((onCleanup) => {
      const projectId = this.projectContext.selectedId();
      this.loading.set(true);
      this.failed.set(false);
      this.showAllProjects.set(false);
      const summary = this.gateway.summary(projectId).subscribe({
        next: (s) => {
          this.summary.set(s);
          this.loading.set(false);
        },
        error: () => {
          this.failed.set(true);
          this.loading.set(false);
        },
      });
      const alerts = this.gateway.alerts(projectId).subscribe({
        next: (a) => this.alerts.set(a),
        error: () => {
          this.alerts.set(null);
          this.failed.set(true);
        },
      });
      onCleanup(() => {
        summary.unsubscribe();
        alerts.unsubscribe();
      });
    });
  }

  /** Excel compliance report for the selected project (or all the user's projects). */
  protected exportReport(): void {
    const projectId = this.projectContext.selectedId();
    this.reports.download('compliance', projectId ? { project: [projectId] } : {});
  }

  protected rowLabel(r: { segments: readonly { status: string; count: number }[] }): string {
    return r.segments
      .map((s) => `${STATUS_META[s.status as keyof typeof STATUS_META].label} ${s.count}`)
      .join(', ');
  }
}
