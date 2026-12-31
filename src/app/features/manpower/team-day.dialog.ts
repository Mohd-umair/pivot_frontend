import { AuthService } from '../../core/auth/auth.service';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';

import { FieldError } from '../../shared/forms/field-error';
import { apiErrorMessage } from '../../shared/http/api-error';
import { Pill } from '../../shared/ui/pill';
import { displayDate, displayDateTime, displayTime } from '../../shared/util/dates';
import { projectLabel } from '../../shared/util/project-label';
import { workedHours } from '../attendance/attendance.models';
import { ReviewGateway } from './review.gateway';
import { TeamDayStatus, TeamDetail } from './review.models';

const STEP_NAMES: Record<TeamDayStatus, string> = {
  sent: 'Sent to the engineer',
  approved: 'Approved',
  returned: 'Sent back',
};

/** One foreman's day: the people with their hours, then Approve or Send back. Closes with the saved day. */
@Component({
  selector: 'app-team-day-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FieldError,
    ReactiveFormsModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressBarModule,
    Pill,
  ],
  template: `
    <h2 mat-dialog-title>
      {{ day() ? 'Team of ' + day()?.foreman : 'Team' }}
    </h2>
    <mat-dialog-content>
      @if (error(); as message) {
        <p class="dialog-error" role="alert">{{ message }}</p>
      }
      @if (day(); as d) {
        <p class="about">
          {{ label(d.project) }} · {{ date(d.date) }} · {{ d.people.length }}
          {{ d.people.length === 1 ? 'worker' : 'workers' }}
        </p>
        <div class="table-wrap">
          <table class="data-table stack">
            <caption class="sr-only">
              Workers in the team
            </caption>
            <thead>
              <tr>
                <th scope="col">Worker</th>
                <th scope="col">Work area</th>
                <th scope="col">Category</th>
                <th scope="col">In</th>
                <th scope="col">Out</th>
                <th scope="col">Hours</th>
              </tr>
            </thead>
            <tbody>
              @for (p of d.people; track p.punch_no) {
                <tr>
                  <td class="wrap">
                    {{ p.name }}
                    <div class="muted">{{ p.punch_no }}{{ p.trade ? ' · ' + p.trade : '' }}</div>
                    @if (p.supplier) {
                      <div class="muted">Supplier: {{ p.supplier }}</div>
                    }
                  </td>
                  <td data-label="Work area">{{ p.zone ?? '—' }}</td>
                  <td class="wrap">{{ p.category }}</td>
                  @if (p.in_at) {
                    <td data-label="In">{{ time(p.in_at) }}</td>
                    <td data-label="Out">
                      @if (p.out_at) {
                        {{ time(p.out_at) }}
                      } @else if (p.missing_out) {
                        <app-pill tone="warning">Missing</app-pill>
                      } @else {
                        <span class="muted">Still in</span>
                      }
                    </td>
                    <td class="wrap" data-label="Hours">
                      {{ hours(p.minutes) }}
                      @if (p.correction; as c) {
                        <div class="muted">Entered by hand: {{ c.reason }} ({{ c.by }})</div>
                      }
                    </td>
                  } @else {
                    <td colspan="3"><app-pill tone="danger">No punch here</app-pill></td>
                  }
                </tr>
              }
            </tbody>
          </table>
        </div>

        <h3>History</h3>
        <ul class="steps">
          @for (s of d.steps; track $index) {
            <li>
              <strong>{{ stepNames[s.step] }}</strong>: {{ s.by }}, {{ dateTime(s.at) }},
              {{ s.people }}
              {{ s.people === 1 ? 'worker' : 'workers' }}
              @if (s.note) {
                <div>{{ s.note }}</div>
              }
            </li>
          }
        </ul>
        @if (d.own) {
          <p class="about">This is your own team, so another engineer must approve it.</p>
        }
        @if (returning()) {
          <mat-form-field class="note">
            <mat-label>What must be changed?</mat-label>
            <textarea matInput [formControl]="note" rows="2" maxlength="500"></textarea>
            <mat-error appFieldError="Write what must be changed." />
          </mat-form-field>
        }
      } @else if (!error()) {
        <mat-progress-bar mode="indeterminate" aria-label="Loading the team" />
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close [disabled]="saving()">Close</button>
      @if (day(); as d) {
        @if (canDecide(d)) {
          @if (returning()) {
            <button mat-flat-button type="button" [disabled]="saving()" (click)="decide('return')">
              {{ saving() ? 'Saving…' : 'Send back' }}
            </button>
          } @else {
            <button mat-stroked-button type="button" (click)="returning.set(true)">
              Send back
            </button>
            @if (d.status === 'sent') {
              <button
                mat-flat-button
                type="button"
                [disabled]="saving()"
                (click)="decide('approve')"
              >
                {{ saving() ? 'Saving…' : 'Approve' }}
              </button>
            }
          }
        }
      }
    </mat-dialog-actions>
  `,
  styleUrl: './stack-table.scss',
  styles: `
    .about {
      margin: 0 0 12px;
    }
    .muted {
      font-size: 12px;
      color: var(--mat-sys-on-surface-variant);
    }
    td.wrap {
      min-width: 110px;
      max-width: 240px;
      overflow-wrap: break-word;
    }
    h3 {
      margin: 16px 0 4px;
      font: var(--mat-sys-title-small);
    }
    .steps {
      margin: 0 0 12px;
      padding: 0;
      list-style: none;
      font-size: 13px;
    }
    .steps li {
      padding: 4px 0;
    }
    .note {
      width: 100%;
    }
  `,
})
export class TeamDayDialog {
  private readonly id = inject<string>(MAT_DIALOG_DATA);
  private readonly gateway = inject(ReviewGateway);
  private readonly auth = inject(AuthService);
  private readonly ref = inject<MatDialogRef<TeamDayDialog, TeamDetail>>(MatDialogRef);

  protected readonly label = projectLabel;
  protected readonly date = displayDate;
  protected readonly dateTime = displayDateTime;
  protected readonly time = displayTime;
  protected readonly hours = workedHours;
  protected readonly stepNames = STEP_NAMES;

  protected readonly day = signal<TeamDetail | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly returning = signal(false);
  protected readonly note = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.pattern(/\S/)],
  });

  constructor() {
    this.gateway.team(this.id).subscribe({
      next: (d) => this.day.set(d),
      error: (err: unknown) => this.error.set(apiErrorMessage(err, 'Could not load the team.')),
    });
  }

  protected canDecide(d: TeamDetail): boolean {
    return (
      !d.own && d.status !== 'returned' && this.auth.can('manpower.approvals.approve', d.project.id)
    );
  }

  protected decide(decision: 'approve' | 'return'): void {
    this.note.markAsTouched();
    if (this.saving() || (decision === 'return' && this.note.invalid)) return;
    this.saving.set(true);
    this.error.set(null);
    this.gateway
      .decide(this.id, decision, decision === 'return' ? this.note.value.trim() : null)
      .subscribe({
        next: (d) => this.ref.close(d),
        error: (err: unknown) => {
          this.saving.set(false);
          this.error.set(apiErrorMessage(err, 'Could not save your decision.'));
        },
      });
  }
}
