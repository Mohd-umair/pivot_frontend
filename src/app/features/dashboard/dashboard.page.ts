import { DecimalPipe, PercentPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';

import { AuthService } from '../../core/auth/auth.service';
import { ProjectContextService } from '../../core/project/project-context.service';
import { KpiCard } from '../../shared/ui/kpi-card';
import { PageHeader } from '../../shared/ui/page-header';
import { ProjectLabelPipe, projectLabel } from '../../shared/util/project-label';
import { STATUS_META, STATUS_ORDER, donutArcs, stackSegments } from './dashboard.charts';
import { DashboardGateway } from './dashboard.gateway';
import { DashboardAlerts, DashboardSummary } from './dashboard.models';
import { NeedsAction } from './needs-action';

const DONUT_RADIUS = 48;
const DONUT_CIRCUMFERENCE = 2 * Math.PI * DONUT_RADIUS;

/**
 * Dashboard. Every figure comes from the API already limited to the user's
 * projects; the project switcher narrows it to one project.
 *
 * Charts follow the data-viz rules: status colours only for status (with an
 * icon + label legend), 2px spacers between fills, hover/focus tooltips, a
 * table view, and a 2-part donut with legend and direct values.
 */
@Component({
  selector: 'app-dashboard-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    PageHeader,
    ProjectLabelPipe,
    KpiCard,
    NeedsAction,
    MatIconModule,
    MatProgressBarModule,
    MatButtonToggleModule,
    DecimalPipe,
    PercentPipe,
  ],
  templateUrl: './dashboard.page.html',
  styleUrls: ['../admin/admin.scss', './dashboard.page.scss'],
})
export class DashboardPage {
  private readonly gateway = inject(DashboardGateway);
  private readonly auth = inject(AuthService);
  /** Induction and certificate figures only for users who may see the HSE part (not the medical team). */
  protected readonly showHse = computed(() => this.auth.can('hse.view'));
  protected readonly projectContext = inject(ProjectContextService);

  protected readonly summary = signal<DashboardSummary | null>(null);
  protected readonly alerts = signal<DashboardAlerts | null>(null);
  protected readonly loading = signal(true);
  protected readonly failed = signal(false);
  protected readonly projectView = signal<'chart' | 'table'>('chart');

  protected readonly statusOrder = STATUS_ORDER;
  protected readonly statusMeta = STATUS_META;
  protected readonly donutRadius = DONUT_RADIUS;

  protected readonly subtitle = computed(() => {
    const p = this.projectContext.selected();
    return p ? projectLabel(p) : 'All projects you have access to';
  });

  /** Induction status per project, largest headcount first. */
  protected readonly projectRows = computed(() =>
    [...(this.summary()?.by_project ?? [])]
      .filter((r) => r.employees > 0)
      .sort((a, b) => b.employees - a.employees)
      .map((r) => ({ ...r, segments: stackSegments(r.induction) })),
  );

  /** Company (or project) totals for the legend. */
  protected readonly inductionTotals = computed(() => this.summary()?.compliance.induction ?? null);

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
        error: () => this.alerts.set(null),
      });
      onCleanup(() => {
        summary.unsubscribe();
        alerts.unsubscribe();
      });
    });
  }

  protected rowLabel(r: { segments: readonly { status: string; count: number }[] }): string {
    return r.segments
      .map((s) => `${STATUS_META[s.status as keyof typeof STATUS_META].label} ${s.count}`)
      .join(', ');
  }
}
