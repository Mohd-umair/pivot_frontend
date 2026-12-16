import { ChangeDetectionStrategy, Component, effect, inject, input, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';

import { apiErrorMessage } from '../../../shared/http/api-error';
import { displayDate } from '../../../shared/util/dates';
import { EmployeesGateway } from '../employees.gateway';
import { Assignment } from '../employees.models';
import { ProjectLabelPipe } from '../../../shared/util/project-label';

/** Project assignment history (newest first). `version` reloads it after a transfer. */
@Component({
  selector: 'app-assignments-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ProjectLabelPipe, MatIconModule, MatProgressBarModule],
  template: `
    <section class="panel">
      <div class="panel__header">
        <div>
          <h2 class="panel__title">Project assignments</h2>
          <p class="panel__subtitle">
            A transfer ends the current assignment and starts a new one.
          </p>
        </div>
      </div>
      @if (error(); as message) {
        <div class="error-banner" role="alert">{{ message }}</div>
      }
      @if (loading()) {
        <mat-progress-bar mode="indeterminate" aria-label="Loading assignments" />
      } @else if (assignments().length === 0) {
        <p class="empty">No project assignments.</p>
      } @else {
        <div class="table-wrap">
          <table class="data-table">
            <caption class="sr-only">
              Project assignments
            </caption>
            <thead>
              <tr>
                <th scope="col">Project</th>
                <th scope="col">From</th>
                <th scope="col">To</th>
                <th scope="col">Reason</th>
              </tr>
            </thead>
            <tbody>
              @for (a of assignments(); track a.id) {
                <tr>
                  <td>
                    {{ a.project ? (a.project | projectLabel) : '—' }}
                    @if (a.is_current) {
                      <span class="current"
                        ><mat-icon aria-hidden="true">location_on</mat-icon>Current</span
                      >
                    }
                  </td>
                  <td>{{ date(a.start_date) }}</td>
                  <td>{{ a.end_date ? date(a.end_date) : '—' }}</td>
                  <td class="muted">{{ a.transfer_reason ?? '' }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </section>
  `,
  styleUrl: '../../admin/admin.scss',
  styles: `
    .current {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      margin-left: 8px;
      font-size: 12px;
      font-weight: 500;
      color: var(--mat-sys-primary);
    }
    .current mat-icon {
      width: 16px;
      height: 16px;
      font-size: 16px;
    }
  `,
})
export class AssignmentsPanel {
  private readonly gateway = inject(EmployeesGateway);

  readonly employeeId = input.required<string>();
  /** Bump to reload (e.g. after a transfer). */
  readonly version = input(0);

  protected readonly date = displayDate;
  protected readonly assignments = signal<readonly Assignment[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);

  constructor() {
    effect((onCleanup) => {
      this.version();
      this.loading.set(true);
      const sub = this.gateway.assignments(this.employeeId()).subscribe({
        next: (list) => {
          this.assignments.set(list);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.error.set(apiErrorMessage(err, 'Could not load assignments.'));
          this.loading.set(false);
        },
      });
      onCleanup(() => sub.unsubscribe());
    });
  }
}
