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
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { catchError, debounceTime, distinctUntilChanged, map, of, switchMap } from 'rxjs';

import { apiErrorMessage } from '../../../shared/http/api-error';
import { Card } from '../../../shared/ui/card';
import { PageHeader } from '../../../shared/ui/page-header';
import { Pill } from '../../../shared/ui/pill';
import { displayDate } from '../../../shared/util/dates';
import { EmployeesGateway } from '../../employees/employees.gateway';
import { Employee, EmployeeRow, NO_FILTERS } from '../../employees/employees.models';
import { PpeSection } from '../../hse/profile/ppe.section';
import { PpeGateway } from '../ppe.gateway';
import { PpeStatus, PpeWorkerItem } from '../ppe.models';
import { PpeGiveForm } from './ppe-give-form';

/** What they have = status and history; give = the form for several items. */
type View = 'status' | 'give';

const STATUS: Record<
  PpeStatus,
  { label: string; tone: 'success' | 'warning' | 'danger' | 'neutral' }
> = {
  valid: { label: 'Valid', tone: 'success' },
  due_soon: { label: 'Due soon', tone: 'warning' },
  overdue: { label: 'Expired', tone: 'danger' },
  missing: { label: 'Never given', tone: 'neutral' },
};

/**
 * Issue PPE (/ppe/issue, ppe.issue or hse.edit): find a worker by name or
 * number, see what PPE they hold and when it expires, then give PPE with the
 * same Issue PPE box as the profile, or several items at once in the Give items
 * view. ?employee=<id> opens a worker directly, ?view=give the second view.
 */
@Component({
  selector: 'app-ppe-issue-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Card,
    MatAutocompleteModule,
    MatButtonModule,
    MatButtonToggleModule,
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
    <app-page-header
      title="Issue PPE"
      subtitle="Find the worker, check what they already have, then give PPE."
    />

    <mat-form-field class="finder" subscriptSizing="dynamic">
      <mat-icon matPrefix aria-hidden="true">search</mat-icon>
      <mat-label>Find worker</mat-label>
      <input
        matInput
        [value]="searchText()"
        (input)="searchText.set($any($event.target).value)"
        [matAutocomplete]="auto"
        autocomplete="off"
      />
      <mat-autocomplete #auto="matAutocomplete" (optionSelected)="pick($event)">
        @for (e of matches(); track e.id) {
          <mat-option [value]="e">
            <span class="mono">{{ e.employee_no }}</span> {{ e.full_name }}
            <span class="muted">· {{ e.project?.code ?? 'No project' }}</span>
          </mat-option>
        }
      </mat-autocomplete>
      <mat-hint>Type at least 2 letters of the name, or the employee number</mat-hint>
    </mat-form-field>

    <div class="bar">
      @if (loading()) {
        <mat-progress-bar mode="indeterminate" aria-label="Loading the worker" />
      }
    </div>
    @if (error(); as message) {
      <div class="error-banner" role="alert">
        <mat-icon aria-hidden="true">error</mat-icon>
        {{ message }}
      </div>
    }

    @if (employee(); as e) {
      @if (e.abilities.ppe_issue) {
        <mat-button-toggle-group
          class="views"
          hideSingleSelectionIndicator
          aria-label="View"
          [value]="view()"
          (change)="show($event.value)"
        >
          <mat-button-toggle value="status">What they have</mat-button-toggle>
          <mat-button-toggle value="give">Give items</mat-button-toggle>
        </mat-button-toggle-group>
      }
      @if (view() === 'give' && e.abilities.ppe_issue) {
        <app-ppe-give-form [employee]="e" [status]="status()" (saved)="afterGive(e.id)" />
      } @else {
        <app-card [title]="e.full_name" [subtitle]="workerLine(e)">
          <a cardActions mat-stroked-button [routerLink]="['/employees', e.id]">
            <mat-icon>person</mat-icon>
            Open profile
          </a>
          <ng-container ngProjectAs="[cardStatus]">
            @if (counts(); as c) {
              @if (c.overdue > 0) {
                <app-pill tone="danger">{{ c.overdue }} expired</app-pill>
              }
              @if (c.due_soon > 0) {
                <app-pill tone="warning">{{ c.due_soon }} due soon</app-pill>
              }
            }
          </ng-container>

          @if (status().length === 0 && !loading()) {
            <p class="empty">No PPE items are set up yet.</p>
          } @else {
            <div class="table-wrap">
              <table class="data-table">
                <caption class="sr-only">
                  PPE of
                  {{
                    e.full_name
                  }}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Item</th>
                    <th scope="col">Status</th>
                    <th scope="col">Last given</th>
                    <th scope="col">Colour / size</th>
                    <th scope="col">Valid until</th>
                    <th scope="col" class="num">Times given</th>
                  </tr>
                </thead>
                <tbody>
                  @for (s of status(); track s.item.id) {
                    <tr>
                      <td>{{ s.item.name }}</td>
                      <td>
                        <app-pill [tone]="statusOf(s).tone">{{ statusOf(s).label }}</app-pill>
                      </td>
                      <td>
                        @if (s.last; as l) {
                          {{ date(l.issued_on) }}
                          <span class="muted">· {{ l.project?.code ?? '' }}</span>
                        } @else {
                          –
                        }
                      </td>
                      <td>{{ s.last?.variant ?? s.last?.size ?? '–' }}</td>
                      <td>
                        @if (!s.last) {
                          –
                        } @else if (s.last.expires_on) {
                          {{ date(s.last.expires_on) }}
                        } @else {
                          <span class="muted">No expiry</span>
                        }
                      </td>
                      <td class="num">{{ s.times_given }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </app-card>

        <app-ppe-section class="history" [employee]="e" (changed)="loadStatus(e.id)" />
      }
    } @else if (!loading()) {
      <p class="empty">Find a worker to see their PPE and give new PPE.</p>
    }
  `,
  styles: `
    .finder {
      width: min(560px, 100%);
    }
    .bar {
      min-height: 4px;
      margin: 8px 0;
    }
    .views {
      margin-bottom: 16px;
    }
    .history {
      display: block;
      margin-top: 16px;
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

  protected readonly date = displayDate;
  protected readonly searchText = signal('');
  protected readonly employee = signal<Employee | null>(null);
  protected readonly status = signal<readonly PpeWorkerItem[]>([]);
  protected readonly view = signal<View>('status');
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
    toObservable(computed(() => this.searchText().trim())).pipe(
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
      .subscribe((id) => (id ? this.open(id) : this.employee.set(null)));
    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((q) => this.view.set(q.get('view') === 'give' ? 'give' : 'status'));
  }

  protected pick(event: MatAutocompleteSelectedEvent): void {
    const row = event.option.value as EmployeeRow;
    this.searchText.set('');
    // The URL keeps the worker, so a reload or a shared link opens them again.
    void this.router.navigate([], {
      queryParams: { employee: row.id },
      queryParamsHandling: 'merge', // stay on the open view
    });
  }

  protected show(view: View): void {
    void this.router.navigate([], {
      queryParams: { view: view === 'give' ? 'give' : null },
      queryParamsHandling: 'merge',
    });
  }

  /** Saved: back to the first view, where the new items show as Valid. */
  protected afterGive(employeeId: string): void {
    this.snackBar.open('PPE saved', 'OK', { duration: 4000 });
    this.loadStatus(employeeId);
    this.show('status');
  }

  protected statusOf(s: PpeWorkerItem): (typeof STATUS)[PpeStatus] {
    return STATUS[s.status];
  }

  protected workerLine(e: Employee): string {
    return [
      e.employee_no,
      e.position?.title,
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
    // Another worker: nothing of the last one stays on the page (a half-filled form included).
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
