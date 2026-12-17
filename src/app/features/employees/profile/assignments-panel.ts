import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';

import { apiErrorMessage } from '../../../shared/http/api-error';
import { Card } from '../../../shared/ui/card';
import { Pill } from '../../../shared/ui/pill';
import { displayDate } from '../../../shared/util/dates';
import { EmployeesGateway } from '../employees.gateway';
import { Assignment } from '../employees.models';
import { ProjectLabelPipe } from '../../../shared/util/project-label';

/** Project assignment history (newest first), with Transfer. `version` reloads it after a transfer. */
@Component({
  selector: 'app-assignments-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Card, Pill, ProjectLabelPipe, MatButtonModule, MatIconModule, MatProgressBarModule],
  template: `
    <app-card
      title="Project assignments"
      subtitle="A transfer ends the current assignment and starts a new one."
      flush
    >
      @if (canTransfer()) {
        <button cardActions mat-stroked-button type="button" (click)="transfer.emit()">
          <mat-icon>swap_horiz</mat-icon>
          Transfer
        </button>
      }
      @if (error(); as message) {
        <div class="error-banner inset" role="alert">{{ message }}</div>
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
                    <div>{{ a.project ? (a.project | projectLabel) : '—' }}</div>
                    @if (a.is_current) {
                      <app-pill tone="success" class="current">Current</app-pill>
                    }
                  </td>
                  <td class="nowrap">{{ date(a.start_date) }}</td>
                  <td class="nowrap">{{ a.end_date ? date(a.end_date) : '—' }}</td>
                  <td class="muted">{{ a.transfer_reason ?? '—' }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </app-card>
  `,
  styleUrl: '../../admin/admin.scss',
  styles: `
    .current {
      margin-top: 6px;
    }
    .nowrap {
      white-space: nowrap;
    }
    .inset {
      margin: 0 var(--app-card-pad-x) 12px;
    }
  `,
})
export class AssignmentsPanel {
  private readonly gateway = inject(EmployeesGateway);

  readonly employeeId = input.required<string>();
  /** Bump to reload (e.g. after a transfer). */
  readonly version = input(0);
  /** Show the Transfer button (the page decides who may transfer). */
  readonly canTransfer = input(false);
  readonly transfer = output();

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
