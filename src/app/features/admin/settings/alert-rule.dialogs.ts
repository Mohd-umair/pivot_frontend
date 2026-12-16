import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { catchError, map, of, startWith } from 'rxjs';

import { apiErrorMessage, apiFieldErrors } from '../../../shared/http/api-error';
import { SelectSearch } from '../../../shared/ui/select-search.directive';
import { SettingsGateway } from './settings.gateways';
import {
  AlertEventKey,
  AlertPreview,
  AlertRule,
  AlertRuleOptions,
  AlertRulePayload,
} from './settings.models';

export interface AlertRuleDialogData {
  readonly options: AlertRuleOptions;
  /** Absent = new rule. */
  readonly rule?: AlertRule;
}

/**
 * Create or edit an alert rule: what to watch, how many days ahead, and
 * which ROLES receive it. People holding a role on one project get that
 * project's digest; people holding it on all projects get one digest for all.
 */
@Component({
  selector: 'app-alert-rule-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatSlideToggleModule,
    SelectSearch,
  ],
  template: `
    <h2 mat-dialog-title>{{ data.rule ? 'Edit alert rule' : 'New alert rule' }}</h2>
    <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
      <mat-dialog-content class="grid gap-1">
        @if (error()) {
          <p role="alert" class="m-0 mb-3 text-sm" style="color: var(--mat-sys-error)">
            {{ error() }}
          </p>
        }
        <mat-form-field class="w-full">
          <mat-label>Alert</mat-label>
          <mat-select formControlName="event" required>
            @for (e of data.options.events; track e.value) {
              <mat-option [value]="e.value">{{ e.label }}</mat-option>
            }
          </mat-select>
        </mat-form-field>

        @if (usesDays()) {
          <mat-form-field class="w-full" subscriptSizing="dynamic">
            <mat-label>Days ahead</mat-label>
            <input
              matInput
              type="number"
              min="0"
              max="365"
              formControlName="days_before"
              required
            />
            <mat-hint
              >List items due within this many days from the day the email goes out.</mat-hint
            >
            @if (form.controls.days_before.hasError('server')) {
              <mat-error>{{ form.controls.days_before.getError('server') }}</mat-error>
            } @else if (form.controls.days_before.invalid) {
              <mat-error>Enter a number from 0 to 365.</mat-error>
            }
          </mat-form-field>
        } @else {
          <p class="m-0 mb-3 text-sm" style="color: var(--mat-sys-on-surface-variant)">
            Lists every refresher already past its date, however long ago.
          </p>
        }

        <mat-form-field class="w-full mt-2" subscriptSizing="dynamic">
          <mat-label>Send to roles</mat-label>
          <mat-select formControlName="recipient_roles" multiple required>
            @for (r of data.options.roles; track r.id) {
              <mat-option [value]="r.id"
                >{{ r.name }}{{ r.is_active ? '' : ' (inactive)' }}</mat-option
              >
            }
          </mat-select>
          <mat-hint
            >Role on one project = that project's digest. Role on all projects = one digest for
            every project.</mat-hint
          >
          @if (form.controls.recipient_roles.hasError('server')) {
            <mat-error>{{ form.controls.recipient_roles.getError('server') }}</mat-error>
          } @else if (form.controls.recipient_roles.invalid) {
            <mat-error>Choose at least one role.</mat-error>
          }
        </mat-form-field>

        <mat-form-field class="w-full mt-3">
          <mat-label>Channel</mat-label>
          <mat-select formControlName="channel" required>
            @for (c of data.options.channels; track c.value) {
              <mat-option [value]="c.value">{{ c.label }}</mat-option>
            }
          </mat-select>
        </mat-form-field>

        <mat-slide-toggle formControlName="is_active">Active</mat-slide-toggle>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>Cancel</button>
        <button mat-flat-button type="submit" [disabled]="saving()">
          {{ data.rule ? 'Save' : 'Add rule' }}
        </button>
      </mat-dialog-actions>
    </form>
  `,
})
export class AlertRuleDialog {
  protected readonly data = inject<AlertRuleDialogData>(MAT_DIALOG_DATA);
  private readonly gateway = inject(SettingsGateway);
  private readonly ref = inject<MatDialogRef<AlertRuleDialog, AlertRule>>(MatDialogRef);

  protected readonly form = inject(NonNullableFormBuilder).group({
    event: [this.data.rule?.event ?? ('refresher_due' as AlertEventKey), [Validators.required]],
    days_before: [
      this.data.rule?.days_before ?? 30,
      [Validators.required, Validators.min(0), Validators.max(365)],
    ],
    channel: [this.data.rule?.channel ?? this.data.options.channels[0]?.value ?? 'mail'],
    recipient_roles: [
      this.data.rule?.recipients.map((r) => r.id) ?? ([] as string[]),
      [Validators.required],
    ],
    is_active: [this.data.rule?.is_active ?? true],
  });

  private readonly event = toSignal(
    this.form.controls.event.valueChanges.pipe(startWith(this.form.controls.event.value)),
    { requireSync: true },
  );
  protected readonly usesDays = computed(
    () => this.data.options.events.find((e) => e.value === this.event())?.uses_days_before ?? true,
  );
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected submit(): void {
    if (this.form.invalid || this.saving()) {
      this.form.markAllAsTouched();
      return;
    }
    const value = this.form.getRawValue();
    const payload: AlertRulePayload = {
      ...value,
      days_before: this.usesDays() ? Number(value.days_before) : 0,
    };
    this.saving.set(true);
    this.error.set(null);
    const request = this.data.rule
      ? this.gateway.updateRule(this.data.rule.id, payload)
      : this.gateway.createRule(payload);
    request.subscribe({
      next: (rule) => this.ref.close(rule),
      error: (err: unknown) => {
        this.saving.set(false);
        const fields = apiFieldErrors(err);
        let shown = false;
        for (const key of ['days_before', 'recipient_roles'] as const) {
          if (fields[key]) {
            this.form.controls[key].setErrors({ server: fields[key] });
            shown = true;
          }
        }
        if (!shown) this.error.set(apiErrorMessage(err, 'Could not save the alert rule.'));
      },
    });
  }
}

/** Who would receive which digest if the alerts ran now (counts only). */
@Component({
  selector: 'app-alert-preview-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatDialogModule, MatIconModule, MatProgressBarModule],
  template: `
    <h2 mat-dialog-title>Today's digests</h2>
    <mat-dialog-content>
      @switch (state().status) {
        @case ('loading') {
          <mat-progress-bar mode="indeterminate" aria-label="Loading preview" />
        }
        @case ('error') {
          <p role="alert" style="color: var(--mat-sys-error)">{{ state().message }}</p>
        }
        @default {
          @if (state().items.length === 0) {
            <p class="m-0">
              Nobody would get an email today: no active rule has items for the people holding its
              roles.
            </p>
          } @else {
            <p class="m-0 mb-3 text-sm" style="color: var(--mat-sys-on-surface-variant)">
              Sent every morning at 07:00 (Dubai). Counts are what today's emails would contain.
            </p>
            <table class="preview">
              <thead>
                <tr>
                  <th scope="col">Recipient</th>
                  <th scope="col">Digest</th>
                  <th scope="col">Items</th>
                </tr>
              </thead>
              <tbody>
                @for (p of state().items; track p.recipient.id + p.scope) {
                  <tr>
                    <td>
                      <strong>{{ p.recipient.name }}</strong>
                      <div class="muted">{{ p.recipient.email }}</div>
                    </td>
                    <td>{{ p.scope }}</td>
                    <td>
                      @for (c of countsOf(p); track c.label) {
                        <div>{{ c.label }}: {{ c.count }}</div>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          }
        }
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-flat-button type="button" mat-dialog-close>Close</button>
    </mat-dialog-actions>
  `,
  styles: `
    .preview {
      width: 100%;
      border-collapse: collapse;
      font-size: 13px;
    }
    .preview th,
    .preview td {
      text-align: left;
      vertical-align: top;
      padding: 8px;
      border-bottom: 1px solid var(--mat-sys-outline-variant);
    }
    .muted {
      color: var(--mat-sys-on-surface-variant);
    }
  `,
})
export class AlertPreviewDialog {
  private readonly options = inject<AlertRuleOptions>(MAT_DIALOG_DATA);

  protected readonly state = toSignal(
    inject(SettingsGateway)
      .preview()
      .pipe(
        map((items) => ({ status: 'ready' as const, items, message: '' })),
        catchError((err: unknown) =>
          of({
            status: 'error' as const,
            items: [] as readonly AlertPreview[],
            message: apiErrorMessage(err, 'Could not load the preview.'),
          }),
        ),
        startWith({
          status: 'loading' as const,
          items: [] as readonly AlertPreview[],
          message: '',
        }),
      ),
    { requireSync: true },
  );

  protected countsOf(p: AlertPreview): { label: string; count: number }[] {
    return this.options.events
      .filter((e) => p.counts[e.value] !== undefined)
      .map((e) => ({ label: e.label, count: p.counts[e.value] ?? 0 }));
  }
}
