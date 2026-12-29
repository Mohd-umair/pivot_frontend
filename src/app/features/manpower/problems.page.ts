import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { filter, switchMap } from 'rxjs';

import { HasPermissionDirective } from '../../core/auth/has-permission.directive';
import { AuthService } from '../../core/auth/auth.service';
import { Project } from '../../core/project/project.models';
import { ProjectContextService } from '../../core/project/project-context.service';
import { DateInput } from '../../shared/forms/date-input';
import { FieldError } from '../../shared/forms/field-error';
import { apiErrorMessage } from '../../shared/http/api-error';
import { confirmAction } from '../../shared/ui/confirm.dialog';
import { PageHeader } from '../../shared/ui/page-header';
import { Pill } from '../../shared/ui/pill';
import { Toast } from '../../shared/ui/toast';
import { businessToday, displayDateTime, displayTime } from '../../shared/util/dates';
import { projectLabel } from '../../shared/util/project-label';
import { goodDate } from './approvals.page';
import { CORRECTION_NAMES, ProblemDialog, ProblemDialogData } from './problem.dialog';
import { ReviewGateway } from './review.gateway';
import {
  Correction,
  CorrectionKind,
  Problem,
  ProblemKind,
  ProblemsOfDay,
  chosenProject,
} from './review.models';
import { addDays } from './team-choice.dialog';

const PARTS: readonly { kind: ProblemKind; title: string; actions: readonly CorrectionKind[] }[] = [
  { kind: 'missing_out', title: 'Missing out punch', actions: ['times'] },
  { kind: 'no_punch', title: 'In a team, but no punch', actions: ['times', 'absent'] },
  { kind: 'no_foreman', title: 'Worked, but in no team', actions: ['no_team'] },
];

/** Rows shown at first per part, and added by "Show more". */
const STEP = 50;

/** Attendance issues (/manpower/problems, manpower.issues.view): only what the timekeeper must look at. */
@Component({
  selector: 'app-attendance-problems-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    HasPermissionDirective,
    DateInput,
    FieldError,
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressBarModule,
    MatSelectModule,
    PageHeader,
    Pill,
  ],
  template: `
    <app-page-header title="Attendance issues" subtitle="Only the people whose day needs a look" />

    <div class="register-filters">
      <div class="register-filters__group">
        @if (projects().length > 1) {
          <mat-form-field class="register-select" subscriptSizing="dynamic">
            <mat-label>Project</mat-label>
            <mat-select [value]="project()" (valueChange)="picked.set($event)">
              @for (p of projects(); track p.id) {
                <mat-option [value]="p.id">{{ label(p) }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
        }
        <mat-form-field class="register-date" subscriptSizing="dynamic">
          <mat-label>Date</mat-label>
          <input matInput type="date" [formControl]="dateBox" [min]="null" [max]="today" />
          <mat-error appFieldError="Choose a day" />
        </mat-form-field>
      </div>
      <mat-form-field class="register-search" subscriptSizing="dynamic">
        <mat-icon matPrefix aria-hidden="true">search</mat-icon>
        <mat-label>Search name or number</mat-label>
        <input
          matInput
          maxlength="100"
          [value]="search()"
          (input)="search.set($any($event.target).value)"
        />
      </mat-form-field>
    </div>

    @if (error(); as message) {
      <div class="error-banner" role="alert">
        <mat-icon aria-hidden="true">error</mat-icon>
        {{ message }}
      </div>
    }
    @if (options() && !project()) {
      <p class="empty">{{ projects().length ? 'Choose your project.' : 'You have no project.' }}</p>
    }
    @if (loading()) {
      <mat-progress-bar mode="indeterminate" aria-label="Loading problems" />
    } @else {
      <div class="progress-spacer"></div>
    }

    @if (answer(); as a) {
      @if (a.unknown > 0) {
        <p class="muted">
          {{ a.unknown }}
          {{ a.unknown === 1 ? 'person who punched has' : 'people who punched have' }} no name in
          the app. See them in Daily attendance, under People, Not in the employee list.
        </p>
      }
      @for (part of parts(); track part.kind) {
        <section class="panel panel--flush part" [attr.aria-label]="part.title">
          <h2>{{ part.title }} ({{ part.rows.length }})</h2>
          @if (part.rows.length === 0) {
            <p class="empty">{{ search() ? 'Nobody matches.' : 'Nothing to do here.' }}</p>
          } @else {
            <div class="table-wrap">
              <table class="data-table stack">
                <caption class="sr-only">
                  {{
                    part.title
                  }}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Worker</th>
                    <th scope="col">Foreman</th>
                    <th scope="col">Punch</th>
                    <th scope="col" class="actions"><span class="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  @for (p of part.rows.slice(0, limit()); track p.punch_no) {
                    <tr>
                      <td class="wrap">
                        {{ p.name }}
                        <div class="muted small">
                          {{ p.punch_no }}{{ p.trade ? ' · ' + p.trade : '' }}
                        </div>
                        @if (p.supplier) {
                          <div class="muted small">Supplier: {{ p.supplier }}</div>
                        }
                      </td>
                      <td class="wrap" data-label="Foreman">{{ p.foreman ?? '—' }}</td>
                      <td data-label="Punch">
                        @if (p.in_at) {
                          {{ time(p.in_at) }}
                        } @else if (p.elsewhere) {
                          Punched at {{ p.elsewhere }}
                        } @else {
                          <span class="muted">None</span>
                        }
                        @if (p.waiting_for_erp) {
                          <div><app-pill tone="neutral">Waiting for ERP</app-pill></div>
                        }
                      </td>
                      <td class="actions">
                        @for (k of part.actions; track k) {
                          @if (canSettle() && (k !== 'times' || !p.elsewhere)) {
                            <button mat-stroked-button type="button" (click)="settle(p, k)">
                              {{ names[k] }}
                            </button>
                          }
                        }
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
            @if (part.rows.length > limit()) {
              <button mat-button type="button" (click)="more()">
                Show more ({{ part.rows.length - limit() }})
              </button>
            }
          }
        </section>
      }

      @if (a.settled.length > 0) {
        <section class="panel panel--flush part" aria-label="Settled">
          <h2>Settled ({{ a.settled.length }})</h2>
          <div class="table-wrap">
            <table class="data-table stack">
              <caption class="sr-only">
                Settled
              </caption>
              <thead>
                <tr>
                  <th scope="col">Worker</th>
                  <th scope="col">Settled as</th>
                  <th scope="col">Reason</th>
                  <th scope="col">By</th>
                  <th scope="col" class="actions"><span class="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                @for (c of a.settled; track c.id) {
                  <tr>
                    <td class="wrap">
                      {{ c.name }}
                      <div class="muted small">{{ c.punch_no }}</div>
                    </td>
                    <td>
                      {{
                        c.kind === 'times' ? time(c.in_at) + ' to ' + time(c.out_at) : names[c.kind]
                      }}
                    </td>
                    <td class="wrap">{{ c.reason }}</td>
                    <td class="wrap">
                      {{ c.by }}
                      <div class="muted small">{{ dateTime(c.at) }}</div>
                    </td>
                    <td class="actions">
                      <button
                        *appHasPermission="'manpower.issues.delete'; project: project()"
                        mat-button
                        type="button"
                        (click)="takeBack(c)"
                      >
                        Take back
                      </button>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      }
    }
  `,
  styleUrls: ['../admin/admin.scss', '../hse/ui/register.scss', './stack-table.scss'],
  styles: `
    .part {
      margin-bottom: 16px;
    }
    .part h2 {
      margin: 0;
      padding: 12px 16px;
      font: var(--mat-sys-title-medium);
    }
    .actions button + button {
      margin-left: 8px;
    }
    .muted {
      color: var(--mat-sys-on-surface-variant);
    }
    .small {
      font-size: 12px;
    }
    td.wrap {
      max-width: 280px;
      overflow-wrap: break-word;
    }
  `,
})
export class AttendanceProblemsPage {
  private readonly gateway = inject(ReviewGateway);
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(Toast);
  private readonly context = inject(ProjectContextService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly label = projectLabel;
  protected readonly time = displayTime;
  protected readonly dateTime = displayDateTime;
  protected readonly names = CORRECTION_NAMES;
  protected readonly today = businessToday();

  // Yesterday: a missing out punch is known only when the day is over.
  protected readonly dateBox = new FormControl(addDays(this.today, -1), { nonNullable: true });
  private readonly date = toSignal(goodDate(this.dateBox), { initialValue: this.dateBox.value });
  protected readonly options = signal<readonly Project[] | null>(null);
  protected readonly projects = computed(() => this.options() ?? []);
  protected readonly picked = signal<string | null>(null);
  protected readonly project = computed(() =>
    chosenProject(this.projects(), this.picked(), this.context.selectedId()),
  );
  protected readonly canSettle = computed(() =>
    this.auth.can('manpower.issues.add', this.project()),
  );
  protected readonly search = signal('');
  protected readonly limit = signal(STEP);

  protected readonly answer = signal<ProblemsOfDay | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  private readonly version = signal(0); // +1 loads again

  protected readonly parts = computed(() => {
    const words = this.search().toLowerCase().split(/\s+/).filter(Boolean);
    const rows = (this.answer()?.open ?? []).filter((p) => {
      const text = `${p.name} ${p.punch_no} ${p.foreman ?? ''} ${p.supplier ?? ''}`.toLowerCase();
      return words.every((w) => text.includes(w));
    });
    return PARTS.map((part) => ({ ...part, rows: rows.filter((p) => p.problem === part.kind) }));
  });

  constructor() {
    this.gateway
      .problemProjects()
      .pipe(takeUntilDestroyed())
      .subscribe({
        next: (p) => this.options.set(p),
        error: (err: unknown) =>
          this.error.set(apiErrorMessage(err, 'Could not load your projects.')),
      });

    effect((onCleanup) => {
      const project = this.project();
      const date = this.date();
      this.version();
      if (!project) return;
      untracked(() => this.loading.set(true));
      const sub = this.gateway.problems(project, date).subscribe({
        next: (a) => {
          this.answer.set(a);
          this.error.set(null);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.answer.set(null);
          this.error.set(apiErrorMessage(err, 'Could not load the problems.'));
          this.loading.set(false);
        },
      });
      onCleanup(() => sub.unsubscribe());
    });
  }

  protected more(): void {
    this.limit.update((n) => n + STEP);
  }

  protected settle(problem: Problem, kind: CorrectionKind): void {
    const project = this.project();
    if (!project) return;
    this.dialog
      .open<ProblemDialog, ProblemDialogData, boolean>(ProblemDialog, {
        data: { project, date: this.date(), problem, kind },
      })
      .afterClosed()
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.toast.success(`${problem.name} settled.`);
        this.version.update((v) => v + 1);
      });
  }

  protected takeBack(c: Correction): void {
    confirmAction(this.dialog, {
      title: 'Take back this correction?',
      message: `The problem of ${c.name} opens again. The old correction stays on record.`,
      confirmLabel: 'Take back',
    })
      .pipe(
        filter(Boolean),
        switchMap(() => this.gateway.takeBack(c.id)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.toast.success('Taken back.');
          this.version.update((v) => v + 1);
        },
        error: (err: unknown) => this.toast.error(apiErrorMessage(err, 'Could not take it back.')),
      });
  }
}
