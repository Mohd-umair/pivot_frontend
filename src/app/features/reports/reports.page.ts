import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { catchError, of } from 'rxjs';

import { Permission } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { ProjectContextService } from '../../core/project/project-context.service';
import { PageHeader } from '../../shared/ui/page-header';
import { SelectSearch } from '../../shared/ui/select-search.directive';
import { ComplianceStatus } from '../../shared/ui/status-pill';
import { ProjectLabelPipe } from '../../shared/util/project-label';
import { EmployeesGateway } from '../employees/employees.gateway';
import {
  COMPLIANCE_LABELS,
  CONTRACT_LABELS,
  ContractType,
  EMPTY_OPTIONS,
  EmployeeFilters,
  EmployeeStatus,
  NO_FILTERS,
  STATUS_LABELS,
} from '../employees/employees.models';
import { ReportDownloads } from './report-downloads';
import { ReportKind } from './reports.gateway';

interface ReportCard {
  readonly kind: ReportKind;
  readonly permission: Permission;
  readonly icon: string;
  readonly title: string;
  readonly description: string;
  readonly contents: readonly string[];
}

const REPORTS: readonly ReportCard[] = [
  {
    kind: 'employees',
    permission: 'employees.list.export',
    icon: 'groups',
    title: 'Employee list',
    description: 'Everyone matching the filters, one row per employee.',
    contents: [
      'Employee no, name, contract, status, position, department, nationality',
      'Project, joining date, blood group',
      'Induction, certificate and ID status with their dates, where you may see them',
      'No ID numbers and no medical data',
    ],
  },
  {
    kind: 'compliance',
    permission: 'safety.compliance.export',
    icon: 'verified_user',
    title: 'Compliance report',
    description: 'Active employees only: who is valid, due soon, overdue or missing.',
    contents: [
      'Summary sheet: counts per project with a total row',
      'Employees sheet: induction, certificate and ID status per person',
      'Flags for missing personal details, induction and health data, where you may see them',
    ],
  },
];

/**
 * Reports: Excel downloads with filters. Each report has its own permission, and
 * its rows come only from projects where the user holds it; every download is
 * written to the audit log by the API.
 */
@Component({
  selector: 'app-reports-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatSelectModule,
    PageHeader,
    ProjectLabelPipe,
    SelectSearch,
  ],
  template: `
    <app-page-header
      title="Reports"
      subtitle="Excel downloads of your projects. Every download is recorded in the audit log."
    />

    <section class="panel" aria-labelledby="filters-title">
      <h2 id="filters-title" class="panel__title">Filters</h2>
      <p class="panel__subtitle">
        Every report here uses these filters. Leave a filter empty for all.
      </p>
      <div class="filters">
        <mat-form-field subscriptSizing="dynamic">
          <mat-label>Project</mat-label>
          <mat-select multiple [value]="filters().project" (valueChange)="set('project', $event)">
            @for (p of options().projects; track p.id) {
              <mat-option [value]="p.id">{{ p | projectLabel }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
        <mat-form-field subscriptSizing="dynamic">
          <mat-label>Position</mat-label>
          <mat-select multiple [value]="filters().position" (valueChange)="set('position', $event)">
            @for (p of options().positions; track p.id) {
              <mat-option [value]="p.id">{{ p.title }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
        <mat-form-field subscriptSizing="dynamic">
          <mat-label>Contract</mat-label>
          <mat-select
            multiple
            [value]="filters().contract_type"
            (valueChange)="set('contract_type', $event)"
          >
            @for (c of contractValues; track c) {
              <mat-option [value]="c">{{ contractLabels[c] }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
        <mat-form-field subscriptSizing="dynamic">
          <mat-label>Employee status</mat-label>
          <mat-select multiple [value]="filters().status" (valueChange)="set('status', $event)">
            @for (s of statusValues; track s) {
              <mat-option [value]="s">{{ statusLabels[s] }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
        @if (canSeeInductions()) {
          <mat-form-field subscriptSizing="dynamic">
            <mat-label>Induction</mat-label>
            <mat-select [value]="filters().compliance" (valueChange)="set('compliance', $event)">
              <mat-option [value]="null">Any</mat-option>
              @for (c of complianceValues; track c) {
                <mat-option [value]="c">{{ complianceLabels[c] }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
        }
        <button mat-button type="button" (click)="filters.set(noFilters)">
          <mat-icon>filter_alt_off</mat-icon>
          Clear
        </button>
      </div>
    </section>

    <div class="cards">
      @for (r of cards(); track r.kind) {
        <section class="panel card" [attr.aria-labelledby]="r.kind + '-title'">
          <div class="card__head">
            <mat-icon class="card__icon" aria-hidden="true">{{ r.icon }}</mat-icon>
            <div>
              <h2 class="panel__title" [id]="r.kind + '-title'">{{ r.title }}</h2>
              <p class="panel__subtitle">{{ r.description }}</p>
            </div>
          </div>
          <ul class="card__list">
            @for (line of r.contents; track line) {
              <li>{{ line }}</li>
            }
          </ul>
          <div class="card__actions">
            <button
              mat-flat-button
              type="button"
              [disabled]="downloads.isBusy(r.kind)"
              (click)="download(r.kind)"
            >
              <mat-icon>{{ downloads.isBusy(r.kind) ? 'hourglass_top' : 'download' }}</mat-icon>
              {{ downloads.isBusy(r.kind) ? 'Preparing…' : 'Download Excel' }}
            </button>
          </div>
        </section>
      }
    </div>
  `,
  styleUrl: '../admin/admin.scss',
  styles: `
    .filters {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      align-items: center;
      margin-top: 12px;
    }
    .filters mat-form-field {
      width: 220px;
    }
    .cards {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
      gap: 16px;
      margin-top: 16px;
    }
    .cards .panel + .panel {
      margin-top: 0;
    }
    .card {
      display: flex;
      flex-direction: column;
    }
    .card__head {
      display: flex;
      gap: 12px;
      align-items: flex-start;
      margin: calc(-1 * var(--app-card-pad-y)) calc(-1 * var(--app-card-pad-x)) 0;
      padding: var(--app-card-head-pad-y) var(--app-card-pad-x);
      border-radius: calc(var(--app-card-radius) - 1px) calc(var(--app-card-radius) - 1px) 0 0;
      background: var(--app-card-head-bg);
    }
    .card__icon {
      color: var(--mat-sys-primary);
      flex: none;
      margin-top: 2px;
    }
    .card__list {
      margin: 12px 0 16px 36px;
      padding: 0;
      color: var(--mat-sys-on-surface-variant);
      font-size: 13px;
      line-height: 1.6;
    }
    .card__actions {
      margin-top: auto;
    }
    @media (max-width: 600px) {
      .filters mat-form-field {
        width: 100%;
      }
    }
  `,
})
export class ReportsPage {
  private readonly employees = inject(EmployeesGateway);
  protected readonly downloads = inject(ReportDownloads);

  protected readonly options = toSignal(
    this.employees.options().pipe(catchError(() => of(EMPTY_OPTIONS))),
    { initialValue: EMPTY_OPTIONS },
  );

  protected readonly noFilters = NO_FILTERS;
  // Starts on the project chosen in the top bar, like the other lists.
  protected readonly filters = signal<EmployeeFilters>({
    ...NO_FILTERS,
    project: ((id) => (id ? [id] : []))(inject(ProjectContextService).selectedId()),
  });

  protected readonly contractLabels = CONTRACT_LABELS;
  protected readonly statusLabels = STATUS_LABELS;
  protected readonly complianceLabels = COMPLIANCE_LABELS;
  protected readonly contractValues: ContractType[] = ['LABOUR', 'STAFF'];
  protected readonly statusValues: EmployeeStatus[] = ['active', 'on_leave', 'left'];
  protected readonly complianceValues = Object.keys(COMPLIANCE_LABELS) as ComplianceStatus[];

  private readonly auth = inject(AuthService);
  protected readonly canSeeInductions = computed(() => this.auth.can('safety.inductions.view'));

  protected readonly cards = computed(() => REPORTS.filter((r) => this.auth.can(r.permission)));

  protected set<K extends keyof EmployeeFilters>(key: K, value: EmployeeFilters[K]): void {
    this.filters.update((f) => ({ ...f, [key]: value }));
  }

  protected download(kind: ReportKind): void {
    this.downloads.download(kind, this.filters());
  }
}
