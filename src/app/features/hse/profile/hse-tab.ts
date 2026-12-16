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
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { RouterLink } from '@angular/router';

import { AuthService } from '../../../core/auth/auth.service';
import { apiErrorMessage } from '../../../shared/http/api-error';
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
  imports: [RouterLink, MatButtonModule, MatIconModule, MatProgressBarModule],
  template: `
    <div class="section-header">
      <div>
        <h3 class="section-title">Incidents</h3>
        <p class="section-subtitle">Incidents this worker was involved in.</p>
      </div>
      @if (canReport()) {
        <a
          mat-stroked-button
          routerLink="/incidents/new"
          [queryParams]="{ employee: employee().id }"
        >
          <mat-icon>add</mat-icon>
          Report incident
        </a>
      }
    </div>
    @if (error(); as message) {
      <div class="error-banner" role="alert">
        <mat-icon aria-hidden="true">error</mat-icon>{{ message }}
      </div>
    }
    @if (loading()) {
      <mat-progress-bar mode="indeterminate" aria-label="Loading incidents" />
    } @else if (rows().length === 0) {
      <p class="empty">No incidents recorded.</p>
    } @else {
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
                  <a class="row-link mono" [routerLink]="['/incidents', i.id]">{{ i.report_no }}</a>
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
  `,
  styleUrls: ['../../admin/admin.scss', './hse-section.scss'],
})
export class EmployeeIncidents {
  private readonly gateway = inject(HseGateway);
  private readonly auth = inject(AuthService);

  readonly employee = input.required<Employee>();

  protected readonly rows = signal<readonly Incident[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly dateTime = displayDateTime;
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

export const HSE_SECTIONS = [
  { key: 'induction', label: 'Induction', icon: 'school' },
  { key: 'training', label: 'Training', icon: 'workspace_premium' },
  { key: 'ppe', label: 'PPE', icon: 'hard_hat' },
  { key: 'violations', label: 'Violations', icon: 'gpp_maybe' },
  { key: 'incidents', label: 'Incidents', icon: 'emergency' },
] as const;
export type HseSectionKey = (typeof HSE_SECTIONS)[number]['key'];

/** The profile's HSE tab: one sub-section at a time. */
@Component({
  selector: 'app-hse-tab',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatButtonToggleModule,
    MatIconModule,
    CertificatesSection,
    EmployeeIncidents,
    InductionsSection,
    PpeSection,
    ViolationsSection,
  ],
  template: `
    <div class="hse-nav">
      <mat-button-toggle-group
        hideSingleSelectionIndicator
        [value]="section()"
        (change)="section.set($event.value)"
        aria-label="HSE section"
      >
        @for (s of sections; track s.key) {
          <mat-button-toggle [value]="s.key">
            <mat-icon aria-hidden="true">{{ s.icon }}</mat-icon>
            {{ s.label }}
          </mat-button-toggle>
        }
      </mat-button-toggle-group>
      @if (!employee().abilities.hse_edit) {
        <span class="read-only"><mat-icon aria-hidden="true">visibility</mat-icon>Read only</span>
      }
    </div>

    @switch (section()) {
      @case ('induction') {
        <app-inductions-section [employee]="employee()" (changed)="changed.emit()" />
      }
      @case ('training') {
        <app-certificates-section [employee]="employee()" (changed)="changed.emit()" />
      }
      @case ('ppe') {
        <app-ppe-section [employee]="employee()" (changed)="changed.emit()" />
      }
      @case ('violations') {
        <app-violations-section [employee]="employee()" (changed)="changed.emit()" />
      }
      @case ('incidents') {
        <app-employee-incidents [employee]="employee()" />
      }
    }
  `,
  styles: `
    :host {
      display: block;
    }
    .hse-nav {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 20px;
    }
    mat-button-toggle-group {
      flex-wrap: wrap;
    }
    mat-button-toggle mat-icon {
      width: 18px;
      height: 18px;
      font-size: 18px;
      margin-right: 6px;
      vertical-align: -4px;
    }
    .read-only {
      display: inline-flex;
      align-items: center;
      gap: 4px;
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

  protected readonly sections = HSE_SECTIONS;
  protected readonly section = signal<HseSectionKey>('induction');
}
