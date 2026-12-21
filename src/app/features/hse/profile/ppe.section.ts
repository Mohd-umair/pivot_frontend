import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { SelectSearch } from '../../../shared/ui/select-search.directive';
import { MatTooltipModule } from '@angular/material/tooltip';

import { businessToday, displayDate } from '../../../shared/util/dates';
import { PPE_ISSUE_LABELS, PpeIssue, PpeIssueType, PpeLine } from '../hse.models';
import { Card } from '../../../shared/ui/card';
import { Pill } from '../../../shared/ui/pill';
import { HseRecordDialog, HseSection, textOrNull } from './hse-base';
import { FieldError } from '../../../shared/forms/field-error';

const MAX_LINES = 30;

@Component({
  selector: 'app-ppe-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FieldError,
    ReactiveFormsModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    SelectSearch,
  ],
  template: `
    <h2 mat-dialog-title>{{ data.record ? 'Edit PPE issue' : 'Issue PPE' }}</h2>
    <form [formGroup]="form" (ngSubmit)="submit()">
      <mat-dialog-content>
        <div class="dialog-fields">
          @if (error(); as message) {
            <p class="dialog-error" role="alert">{{ message }}</p>
          }
          <div class="dialog-fields__row">
            <mat-form-field>
              <mat-label>Issue type</mat-label>
              <mat-select formControlName="issue_type">
                @for (t of issueTypes; track t) {
                  <mat-option [value]="t">{{ issueLabels[t] }}</mat-option>
                }
              </mat-select>
            </mat-form-field>
            <mat-form-field>
              <mat-label>Issued on</mat-label>
              <input matInput type="date" formControlName="issued_on" [max]="today" />
              <mat-error appFieldError="Enter the issue date." />
            </mat-form-field>
          </div>

          <p class="lines-title">Items</p>
          <div formArrayName="items" class="lines">
            @for (line of form.controls.items.controls; track line; let i = $index) {
              <div class="line" [formGroupName]="i">
                <mat-form-field class="line__item">
                  <mat-label>Item</mat-label>
                  <mat-select formControlName="item">
                    @for (p of items(); track p.id) {
                      <mat-option [value]="p.id">{{ p.name }}</mat-option>
                    }
                  </mat-select>
                  <mat-error appFieldError />
                </mat-form-field>
                <mat-form-field class="line__qty">
                  <mat-label>Qty</mat-label>
                  <input matInput type="number" min="1" max="50" formControlName="qty" />
                </mat-form-field>
                <mat-form-field class="line__size">
                  <mat-label>Size</mat-label>
                  <input matInput formControlName="size" maxlength="20" />
                </mat-form-field>
                <button
                  mat-icon-button
                  type="button"
                  class="line__remove"
                  (click)="removeLine(i)"
                  [disabled]="form.controls.items.length === 1"
                  [attr.aria-label]="'Remove item ' + (i + 1)"
                >
                  <mat-icon>close</mat-icon>
                </button>
              </div>
            }
          </div>
          @if (form.controls.items.length < maxLines) {
            <button mat-button type="button" class="self-start" (click)="addLine()">
              <mat-icon>add</mat-icon>
              Add item
            </button>
          }
        </div>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close [disabled]="saving()">Cancel</button>
        <button mat-flat-button type="submit" [disabled]="saving()">
          {{ saving() ? 'Saving…' : 'Save' }}
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `
    .lines-title {
      margin: 4px 0 8px;
      font: 600 13px/20px var(--app-font);
    }
    .lines {
      display: flex;
      flex-direction: column;
    }
    .line {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 76px 88px 40px;
      gap: 8px;
      align-items: start;
    }
    .line__remove {
      margin-top: 8px;
    }
  `,
})
export class PpeDialog extends HseRecordDialog<'ppe-issues'> {
  protected readonly kind = 'ppe-issues';
  protected readonly issueLabels = PPE_ISSUE_LABELS;
  protected readonly issueTypes = Object.keys(PPE_ISSUE_LABELS) as PpeIssueType[];
  protected readonly today = businessToday();
  protected readonly maxLines = MAX_LINES;
  private readonly fb = inject(FormBuilder).nonNullable;

  protected readonly form = this.fb.group({
    issue_type: [this.data.record?.issue_type ?? ('new' as PpeIssueType), Validators.required],
    issued_on: [this.data.record?.issued_on ?? this.today, Validators.required],
    items: this.fb.array(
      (this.data.record?.items.length ? this.data.record.items : [null]).map((l) => this.line(l)),
    ),
  });

  protected readonly items = computed(() => this.options().ppe_items);

  private line(l: PpeLine | null) {
    return this.fb.group({
      item: [l?.item.id ?? '', Validators.required],
      qty: [l?.qty ?? 1, [Validators.required, Validators.min(1), Validators.max(50)]],
      size: [l?.size ?? ''],
    });
  }

  protected addLine(): void {
    this.form.controls.items.push(this.line(null));
  }

  protected removeLine(index: number): void {
    this.form.controls.items.removeAt(index);
  }

  protected submit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const v = this.form.getRawValue();
    this.save(this.form, {
      issue_type: v.issue_type,
      issued_on: v.issued_on,
      items: v.items.map((l) => ({ item: l.item, qty: Number(l.qty), size: textOrNull(l.size) })),
    });
  }
}

/** PPE handed to the worker, newest first. */
@Component({
  selector: 'app-ppe-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Card, Pill, MatButtonModule, MatIconModule, MatProgressBarModule, MatTooltipModule],
  template: `
    <app-card
      nested
      title="PPE issued"
      [subtitle]="isEmpty() ? null : 'Personal protective equipment handed to this worker.'"
    >
      @if (isEmpty()) {
        <app-pill cardStatus>Nothing recorded yet</app-pill>
      }
      @if (canEdit()) {
        <button cardActions mat-stroked-button type="button" (click)="add()">
          <mat-icon>add</mat-icon>
          Issue PPE
        </button>
      }

      @if (error(); as message) {
        <div class="error-banner" role="alert">
          <mat-icon aria-hidden="true">error</mat-icon>{{ message }}
        </div>
      }
      @if (loading()) {
        <mat-progress-bar mode="indeterminate" aria-label="Loading PPE" />
      } @else if (rows().length > 0) {
        <div class="table-wrap">
          <table class="data-table">
            <caption class="sr-only">
              PPE issues
            </caption>
            <thead>
              <tr>
                <th scope="col">Issued on</th>
                <th scope="col">Type</th>
                <th scope="col">Items</th>
                <th scope="col">Project</th>
                <th scope="col" class="actions"><span class="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              @for (p of rows(); track p.id) {
                <tr>
                  <td>{{ date(p.issued_on) }}</td>
                  <td>{{ issueLabels[p.issue_type] }}</td>
                  <td>
                    <span class="chips">
                      @for (l of p.items; track l.item.id + (l.size ?? '')) {
                        <span class="tag">{{ lineLabel(l) }}</span>
                      }
                    </span>
                  </td>
                  <td>{{ p.project?.code ?? '—' }}</td>
                  <td class="actions">
                    @if (canEdit()) {
                      <button
                        mat-icon-button
                        type="button"
                        (click)="edit(p)"
                        aria-label="Edit PPE issue"
                        matTooltip="Edit"
                      >
                        <mat-icon>edit</mat-icon>
                      </button>
                      <button
                        mat-icon-button
                        type="button"
                        (click)="remove(p, describe(p))"
                        aria-label="Delete PPE issue"
                        matTooltip="Delete"
                      >
                        <mat-icon>delete</mat-icon>
                      </button>
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </app-card>
  `,
  styleUrls: ['../../admin/admin.scss', './hse-section.scss'],
})
export class PpeSection extends HseSection<'ppe-issues'> {
  protected readonly kind = 'ppe-issues';
  protected readonly editor = PpeDialog;
  protected readonly noun = 'PPE issue';
  /** The PPE role (ppe.issue) gives PPE without the rest of the HSE part. */
  protected override readonly canEdit = computed(() => this.employee().abilities.ppe_issue);
  protected readonly issueLabels = PPE_ISSUE_LABELS;

  protected lineLabel(l: PpeLine): string {
    return `${l.item.name} × ${l.qty}${l.size ? ' (' + l.size + ')' : ''}`;
  }

  protected describe(p: PpeIssue): string {
    return `The PPE issue of ${displayDate(p.issued_on)}`;
  }
}
