import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { RouterLink } from '@angular/router';

import { AuthService } from '../../../core/auth/auth.service';
import { apiErrorMessage } from '../../../shared/http/api-error';
import { Card } from '../../../shared/ui/card';
import { Pill } from '../../../shared/ui/pill';
import { displayDateTime } from '../../../shared/util/dates';
import { Employee } from '../../employees/employees.models';
import { HseGateway } from '../hse.gateway';
import { Incident } from '../hse.models';
import { CertificatesSection } from './certificates.section';
import { InductionsSection } from './inductions.section';
import { PpeSection } from './ppe.section';
import { ViolationsSection } from './violations.section';

/** Incidents the worker was involved in (read here; recorded on the Incidents page). */
@Component({
  selector: 'app-employee-incidents',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Card, Pill, RouterLink, MatButtonModule, MatIconModule, MatProgressBarModule],
  template: `
    <app-card
      nested
      title="Incidents"
      [subtitle]="isEmpty() ? null : 'Incidents this worker was involved in.'"
    >
      @if (isEmpty()) {
        <app-pill cardStatus>Nothing recorded yet</app-pill>
      }
      @if (canReport()) {
        <a
          cardActions
          mat-stroked-button
          routerLink="/incidents/new"
          [queryParams]="{ employee: employee().id }"
        >
          <mat-icon>add</mat-icon>
          Report incident
        </a>
      }
      @if (error(); as message) {
        <div class="error-banner" role="alert">
          <mat-icon aria-hidden="true">error</mat-icon>{{ message }}
        </div>
      }
      @if (loading()) {
        <mat-progress-bar mode="indeterminate" aria-label="Loading incidents" />
      } @else if (rows().length > 0) {
        <div class="table-wrap">
          <table class="data-table">
            <caption class="sr-only">
              Incidents
            </caption>
            <thead>
              <tr>
                <th scope="col">Report no</th>
                <th scope="col">Date and time</th>
                <th scope="col">Type</th>
                <th scope="col">Injury</th>
                <th scope="col" class="num">Lost days</th>
                <th scope="col">Project</th>
              </tr>
            </thead>
            <tbody>
              @for (i of rows(); track i.id) {
                <tr>
                  <td>
                    <a class="row-link mono" [routerLink]="['/incidents', i.id]">{{
                      i.report_no
                    }}</a>
                  </td>
                  <td>{{ dateTime(i.occurred_at) }}</td>
                  <td>{{ i.incident_type.name }}</td>
                  <td>{{ self(i)?.injury_type?.name ?? '—' }}</td>
                  <td class="num">{{ self(i)?.lost_days ?? 0 }}</td>
                  <td>{{ i.project?.code ?? '—' }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </app-card>
  `,
  styleUrls: ['../../admin/admin.scss', './hse-section.scss'],
  host: { '[class.is-empty]': 'isEmpty()' },
})
export class EmployeeIncidents {
  private readonly gateway = inject(HseGateway);
  private readonly auth = inject(AuthService);

  readonly employee = input.required<Employee>();

  protected readonly rows = signal<readonly Incident[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly dateTime = displayDateTime;
  protected readonly isEmpty = computed(
    () => !this.loading() && !this.error() && this.rows().length === 0,
  );
  protected readonly canReport = computed(() =>
    this.auth.can('hse.edit', this.employee().project?.id ?? null),
  );

  constructor() {
    const id = computed(() => this.employee().id);
    effect(() => {
      this.loading.set(true);
      this.gateway.employeeIncidents(id()).subscribe({
        next: (rows) => {
          this.rows.set(rows);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.error.set(apiErrorMessage(err, 'Could not load incidents.'));
          this.loading.set(false);
        },
      });
    });
  }

  protected self(i: Incident) {
    return i.employees.find((w) => w.id === this.employee().id) ?? null;
  }
}

/**
 * The profile's induction & training part: every list stacked on one page
 * (induction, certificates, PPE, violations, incidents), no sub-tabs.
 */
@Component({
  selector: 'app-hse-tab',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatIconModule,
    CertificatesSection,
    EmployeeIncidents,
    InductionsSection,
    PpeSection,
    ViolationsSection,
  ],
  template: `
    @if (!employee().abilities.hse_edit) {
      <p class="read-only"><mat-icon aria-hidden="true">visibility</mat-icon>Read only</p>
    }
    <div class="stack">
      <app-inductions-section [employee]="employee()" (changed)="changed.emit()" />
      <app-certificates-section [employee]="employee()" (changed)="changed.emit()" />
      <app-ppe-section [employee]="employee()" (changed)="changed.emit()" />
      <app-violations-section [employee]="employee()" (changed)="changed.emit()" />
      <app-employee-incidents [employee]="employee()" />
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .stack > * {
      display: block;
    }
    .stack > * + * {
      margin-top: 16px;
      padding-top: 16px;
      border-top: 1px solid var(--mat-sys-outline-variant);
    }
    /* Empty lists are one line each, so keep them close together. */
    .stack > .is-empty + .is-empty {
      margin-top: 8px;
      padding-top: 8px;
    }
    .read-only {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 4px;
      margin: 0 0 8px;
      font-size: 12px;
      color: var(--mat-sys-on-surface-variant);
    }
    .read-only mat-icon {
      width: 16px;
      height: 16px;
      font-size: 16px;
    }
  `,
})
export class HseTab {
  readonly employee = input.required<Employee>();
  readonly changed = output();
}
