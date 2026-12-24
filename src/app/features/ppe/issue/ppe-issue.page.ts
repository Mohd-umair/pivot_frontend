import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import {
  MatAutocompleteModule,
  MatAutocompleteSelectedEvent,
} from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { catchError, debounceTime, distinctUntilChanged, map, of, switchMap } from 'rxjs';

import { apiErrorMessage } from '../../../shared/http/api-error';
import { CONTRACT_LABELS, EmployeeStatusChip } from '../../../shared/employee/employee-status';
import { initialsOf } from '../../../shared/ui/entity-header';
import { PageHeader } from '../../../shared/ui/page-header';
import { Pill } from '../../../shared/ui/pill';
import { EmployeesGateway } from '../../employees/employees.gateway';
import { Employee, EmployeeRow, NO_FILTERS } from '../../employees/employees.models';
import { PpeSection } from '../../hse/profile/ppe.section';
import { PpeGateway } from '../ppe.gateway';
import { PpeWorkerItem } from '../ppe.models';
import { PpeGiveForm, STEP } from './ppe-give-form';

/**
 * Issue PPE (/ppe/issue, ppe.issue or hse.edit): a wizard with three steps,
 * 1 find the worker by name or number, 2 tick the items to give, 3 reason and
 * Save. The wizard is PpeGiveForm; this page gives it step 1 and shows the
 * worker's PPE history below that step. ?employee=<id> opens a worker directly.
 */
@Component({
  selector: 'app-ppe-issue-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    EmployeeStatusChip,
    MatAutocompleteModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressBarModule,
    PageHeader,
    Pill,
    PpeGiveForm,
    PpeSection,
    RouterLink,
  ],
  template: `
    <app-page-header title="Issue PPE" subtitle="Choose the worker, tick the items, then save." />

    <app-ppe-give-form
      [employeeId]="employeeId()"
      [employee]="employee()"
      [status]="status()"
      [canGive]="employee()?.abilities?.ppe_issue ?? true"
      [(step)]="step"
      (saved)="afterGive()"
    >
      <div class="finder">
        <mat-form-field subscriptSizing="dynamic">
          <mat-icon matPrefix aria-hidden="true">search</mat-icon>
          <mat-label>Search by name</mat-label>
          <input
            matInput
            [value]="nameText()"
            (input)="search('name', $any($event.target).value)"
            [matAutocomplete]="auto"
            autocomplete="off"
          />
          <mat-hint>Type at least 2 letters</mat-hint>
        </mat-form-field>
        <mat-form-field subscriptSizing="dynamic">
          <mat-icon matPrefix aria-hidden="true">badge</mat-icon>
          <mat-label>Search by employee number</mat-label>
          <input
            matInput
            [value]="numberText()"
            (input)="search('number', $any($event.target).value)"
            [matAutocomplete]="auto"
            autocomplete="off"
          />
          <mat-hint>Type at least the first 2 digits</mat-hint>
        </mat-form-field>
        <mat-autocomplete
          #auto="matAutocomplete"
          [displayWith]="emptyBox"
          (optionSelected)="pick($event)"
        >
          @for (e of matches(); track e.id) {
            <mat-option [value]="e">
              <span class="mono">{{ e.employee_no }}</span> {{ e.full_name }}
              <span class="muted">· {{ e.project?.code ?? 'No project' }}</span>
            </mat-option>
          }
        </mat-autocomplete>
      </div>
      @if (loading()) {
        <mat-progress-bar mode="indeterminate" aria-label="Loading the worker" />
      }
      @if (error(); as message) {
        <div class="error-banner" role="alert">
          <mat-icon aria-hidden="true">error</mat-icon>
          {{ message }}
        </div>
      }
      @if (employee(); as e) {
        <div class="worker">
          <span class="avatar" aria-hidden="true">
            @if (e.photo) {
              <img [src]="e.photo" alt="" />
            } @else {
              {{ initials(e.full_name) }}
            }
          </span>
          <div class="who">
            <div class="who__name">
              {{ e.full_name }} <span class="muted">({{ e.employee_no }})</span>
              <app-employee-status [status]="e.status" />
              @if (counts().overdue > 0) {
                <app-pill tone="danger">{{ counts().overdue }} expired</app-pill>
              }
              @if (counts().due_soon > 0) {
                <app-pill tone="warning">{{ counts().due_soon }} due soon</app-pill>
              }
            </div>
            <div class="muted">{{ workerLine(e) }}</div>
          </div>
          <a mat-button [routerLink]="['/employees', e.id]">Open profile</a>
        </div>
      }
    </app-ppe-give-form>

    @if (step() === 0) {
      @if (employee(); as e) {
        <app-ppe-section class="part" [employee]="e" (changed)="loadStatus(e.id)" />
      }
    }
  `,
  styles: `
    .finder {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(280px, 100%), 1fr));
      gap: 12px;
      max-width: 860px;
    }
    .part {
      display: block;
      margin-top: 16px;
    }
    .worker {
      margin-top: 20px;
      padding: 12px 16px;
      border: 1px solid var(--app-card-border);
      border-radius: 8px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 16px;
    }
    .avatar {
      display: grid;
      place-items: center;
      flex: none;
      width: 44px;
      height: 44px;
      overflow: hidden;
      border-radius: 50%;
      background: var(--app-nav-bg);
      color: #fff;
      font: 600 15px/1 var(--app-font);
    }
    .avatar img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .who {
      flex: 1 1 220px;
      min-width: 0;
    }
    .who__name {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px 8px;
      font: 600 16px/24px var(--app-font);
    }
    .who__name .muted {
      font-weight: 400;
    }
    .mono {
      font-family: var(--app-font-mono, monospace);
      margin-right: 6px;
    }
  `,
})
export class PpeIssuePage {
  private readonly employees = inject(EmployeesGateway);
  private readonly ppe = inject(PpeGateway);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly snackBar = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);

  /** Both boxes are empty again after a worker is picked. */
  protected readonly emptyBox = () => '';
  /** Only one box is used at a time: typing in one empties the other. */
  protected readonly nameText = signal('');
  protected readonly numberText = signal('');
  protected readonly employeeId = signal<string | null>(null);
  protected readonly employee = signal<Employee | null>(null);
  protected readonly status = signal<readonly PpeWorkerItem[]>([]);
  /** The open step. A link with a worker in it (Expiring PPE > Give PPE) starts at the items. */
  protected readonly step = signal<number>(
    this.route.snapshot.queryParamMap.has('employee') ? STEP.items : STEP.worker,
  );
  protected readonly initials = initialsOf;
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly counts = computed(() => {
    const rows = this.status();
    return {
      overdue: rows.filter((r) => r.status === 'overdue').length,
      due_soon: rows.filter((r) => r.status === 'due_soon').length,
    };
  });

  /** Workers in the user's projects matching the typed name or number. */
  protected readonly matches = toSignal(
    toObservable(computed(() => (this.nameText() || this.numberText()).trim())).pipe(
      debounceTime(250),
      distinctUntilChanged(),
      switchMap((text) =>
        text.length < 2
          ? of([] as readonly EmployeeRow[])
          : this.employees
              .list({
                ...NO_FILTERS,
                search: text,
                page: 1,
                per_page: 10,
                sort: null,
                direction: null,
              })
              .pipe(
                map((r) => r.data),
                catchError(() => of([] as readonly EmployeeRow[])),
              ),
      ),
    ),
    { initialValue: [] as readonly EmployeeRow[] },
  );

  constructor() {
    this.route.queryParamMap
      .pipe(
        map((q) => q.get('employee')),
        distinctUntilChanged(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((id) => {
        this.employeeId.set(id);
        if (id) this.open(id);
        else this.employee.set(null);
      });
  }

  protected search(by: 'name' | 'number', text: string): void {
    this.nameText.set(by === 'name' ? text : '');
    this.numberText.set(by === 'number' ? text : '');
  }

  protected pick(event: MatAutocompleteSelectedEvent): void {
    const row = event.option.value as EmployeeRow;
    this.nameText.set('');
    this.numberText.set('');
    // The URL keeps the worker, so a reload or a shared link opens them again.
    void this.router.navigate([], { queryParams: { employee: row.id } });
  }

  /** Saved: back at step 1 with an empty form, where the history shows the new items. */
  protected afterGive(): void {
    const e = this.employee();
    this.snackBar.open(e ? `PPE saved for ${e.full_name}` : 'PPE saved', 'OK', { duration: 5000 });
    if (e) this.loadStatus(e.id);
  }

  protected workerLine(e: Employee): string {
    return [
      e.position?.title,
      CONTRACT_LABELS[e.contract_type],
      e.project ? `${e.project.code} ${e.project.name}` : null,
    ]
      .filter(Boolean)
      .join(' · ');
  }

  protected loadStatus(id: string): void {
    this.ppe
      .workerStatus(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (rows) => this.status.set(rows),
        error: (err: unknown) => this.error.set(apiErrorMessage(err, 'Could not load the PPE.')),
      });
  }

  private open(id: string): void {
    this.loading.set(true);
    this.error.set(null);
    // Another worker: nothing of the last one stays on the page.
    this.employee.set(null);
    this.status.set([]);
    this.employees
      .get(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (e) => {
          this.employee.set(e);
          this.loading.set(false);
          this.loadStatus(e.id);
        },
        error: (err: unknown) => {
          this.employee.set(null);
          this.loading.set(false);
          this.error.set(apiErrorMessage(err, 'Could not open this worker.'));
        },
      });
  }
}
