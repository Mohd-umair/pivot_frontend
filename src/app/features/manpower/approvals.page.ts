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
import { catchError, debounceTime, distinctUntilChanged, filter, map, of } from 'rxjs';

import { Project } from '../../core/project/project.models';
import { ProjectContextService } from '../../core/project/project-context.service';
import { DateInput } from '../../shared/forms/date-input';
import { FieldError } from '../../shared/forms/field-error';
import { apiErrorMessage } from '../../shared/http/api-error';
import { PageHeader } from '../../shared/ui/page-header';
import { Pill, Tone } from '../../shared/ui/pill';
import { Toast } from '../../shared/ui/toast';
import { businessToday, displayDate, displayDateTime } from '../../shared/util/dates';
import { projectLabel } from '../../shared/util/project-label';
import { ReviewGateway } from './review.gateway';
import { TeamDayStatus, TeamDetail, TeamsOfDay, chosenProject } from './review.models';
import { TeamDayDialog } from './team-day.dialog';

const STATUS: Record<TeamDayStatus, { name: string; tone: Tone }> = {
  sent: { name: 'Waiting for you', tone: 'warning' },
  approved: { name: 'Approved', tone: 'success' },
  returned: { name: 'Sent back', tone: 'info' },
};

/** Team approvals (/manpower/approvals, manpower.approve): the engineer checks the foremen's days. */
@Component({
  selector: 'app-team-approvals-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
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
    <app-page-header title="Team approvals" subtitle="Check the teams your foremen sent" />

    <div class="register-filters">
      <div class="register-filters__group">
        @if (projects().length > 1) {
          <mat-form-field class="register-select" subscriptSizing="dynamic">
            <mat-label>Project</mat-label>
            <mat-select [value]="project()" (valueChange)="picked.set($event)">
              <mat-option [value]="null">All my projects</mat-option>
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
    </div>

    @if (answer()?.waiting?.length) {
      <p class="waiting">
        Waiting for you:
        @for (w of answer()?.waiting; track w.date) {
          <button mat-stroked-button type="button" (click)="dateBox.setValue(w.date)">
            {{ showDate(w.date) }} ({{ w.teams }})
          </button>
        }
      </p>
    }

    @if (error(); as message) {
      <div class="error-banner" role="alert">
        <mat-icon aria-hidden="true">error</mat-icon>
        {{ message }}
      </div>
    }

    <section class="panel panel--flush" aria-label="Teams of the day">
      @if (loading()) {
        <mat-progress-bar mode="indeterminate" aria-label="Loading teams" />
      } @else {
        <div class="progress-spacer"></div>
      }
      @if (answer(); as a) {
        @if (a.teams.length === 0) {
          <p class="empty">No foreman has a team on this day yet.</p>
        } @else {
          <div class="table-wrap">
            <table class="data-table stack">
              <caption class="sr-only">
                Teams of the day
              </caption>
              <thead>
                <tr>
                  <th scope="col">Foreman</th>
                  <th scope="col">Project</th>
                  <th scope="col">Workers</th>
                  <th scope="col">Status</th>
                  <th scope="col" class="actions"><span class="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                @for (t of a.teams; track t.project + t.foreman + (t.id ?? '')) {
                  <tr>
                    <td class="wrap">{{ t.foreman }}</td>
                    <td>{{ t.project }}</td>
                    <td data-label="Workers">
                      {{ t.people }}
                      @if (t.no_punch > 0) {
                        <div class="due">No punch: {{ t.no_punch }}</div>
                      }
                    </td>
                    <td class="wrap">
                      @if (t.status; as s) {
                        <app-pill [tone]="status[s].tone" dot>{{ status[s].name }}</app-pill>
                        <div class="muted">
                          {{
                            s === 'sent'
                              ? 'Sent ' + dateTime(t.sent_at)
                              : t.reviewed_by + ', ' + dateTime(t.reviewed_at)
                          }}
                        </div>
                        @if (t.note) {
                          <div class="muted">{{ t.note }}</div>
                        }
                      } @else {
                        <app-pill tone="neutral" dot>Not sent</app-pill>
                      }
                    </td>
                    <td class="actions">
                      @if (t.id; as id) {
                        <button
                          mat-stroked-button
                          type="button"
                          (click)="open(id)"
                          [attr.aria-label]="'Open the team of ' + t.foreman"
                        >
                          Open
                        </button>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      }
    </section>
  `,
  styleUrls: ['../admin/admin.scss', '../hse/ui/register.scss', './stack-table.scss'],
  styles: `
    .waiting {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      margin: 0 0 12px;
    }
    .muted,
    .due {
      font-size: 12px;
      color: var(--mat-sys-on-surface-variant);
    }
    .due {
      font-weight: 600;
      color: var(--mat-sys-error);
    }
    td.wrap {
      max-width: 320px;
      overflow-wrap: break-word;
    }
  `,
})
export class TeamApprovalsPage {
  private readonly gateway = inject(ReviewGateway);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(Toast);
  private readonly context = inject(ProjectContextService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly label = projectLabel;
  protected readonly showDate = displayDate;
  protected readonly dateTime = displayDateTime;
  protected readonly status = STATUS;
  protected readonly today = businessToday();

  protected readonly dateBox = new FormControl(this.today, { nonNullable: true });
  private readonly date = toSignal(goodDate(this.dateBox), { initialValue: this.today });
  protected readonly projects = toSignal(
    this.gateway.approvalProjects().pipe(catchError(() => of<readonly Project[]>([]))),
    { initialValue: [] as readonly Project[] },
  );
  /** undefined = nothing picked here yet, so the top bar's project is used. */
  protected readonly picked = signal<string | null | undefined>(undefined);
  protected readonly project = computed(() => {
    const picked = this.picked();
    return picked === undefined
      ? chosenProject(this.projects(), null, this.context.selectedId())
      : picked;
  });

  protected readonly answer = signal<TeamsOfDay | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  private readonly version = signal(0); // +1 loads again

  constructor() {
    effect((onCleanup) => {
      const date = this.date();
      const project = this.project();
      this.version();
      untracked(() => this.loading.set(true));
      const sub = this.gateway.teams(date, project).subscribe({
        next: (a) => {
          this.answer.set(a);
          this.error.set(null);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.error.set(apiErrorMessage(err, 'Could not load the teams.'));
          this.loading.set(false);
        },
      });
      onCleanup(() => sub.unsubscribe());
    });
  }

  protected open(id: string): void {
    this.dialog
      .open<TeamDayDialog, string, TeamDetail>(TeamDayDialog, { data: id })
      .afterClosed()
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe((d) => {
        this.toast.success(
          d.status === 'approved' ? `Team of ${d.foreman} approved.` : `Sent back to ${d.foreman}.`,
        );
        this.version.update((v) => v + 1);
      });
  }
}

/** The day of a date box; an empty or half-typed date keeps the last good one. */
export function goodDate(box: FormControl<string>) {
  return box.valueChanges.pipe(
    debounceTime(300),
    map(() => box.value),
    filter((v) => v !== '' && box.valid),
    distinctUntilChanged(),
  );
}
