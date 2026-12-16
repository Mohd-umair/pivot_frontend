import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatRadioModule } from '@angular/material/radio';
import { MatSelectModule } from '@angular/material/select';
import { Observable, catchError, of } from 'rxjs';

import { applyServerErrors } from '../../../shared/forms/server-errors';
import { apiErrorMessage, apiFieldErrors } from '../../../shared/http/api-error';
import { SelectSearch } from '../../../shared/ui/select-search.directive';
import { businessToday } from '../../../shared/util/dates';
import { textOrNull } from '../../hse/profile/hse-base';
import { MedicalGateway } from '../medical.gateway';
import {
  DISEASE_CATEGORY_LABELS,
  Disease,
  EMPTY_MEDICAL_OPTIONS,
  HealthRegister,
  SCREENING_RESULTS,
  SCREENING_RESULT_LABELS,
  SCREENING_TYPES,
  SCREENING_TYPE_LABELS,
  Screening,
  ScreeningType,
} from '../medical.models';

/** Save, map 422s onto the form, close with the saved record. */
abstract class MedicalDialog<T> {
  private readonly ref = inject<MatDialogRef<unknown, T>>(MatDialogRef);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected send(form: FormGroup, request: Observable<T>): void {
    this.saving.set(true);
    this.error.set(null);
    request.subscribe({
      next: (saved) => this.ref.close(saved),
      error: (err: unknown) => {
        const fields = apiFieldErrors(err);
        const unmatched = applyServerErrors(form, fields);
        this.error.set(unmatched[0] ?? (Object.keys(fields).length ? null : apiErrorMessage(err)));
        this.saving.set(false);
      },
    });
  }
}

export interface ScreeningDialogData {
  readonly employeeId: string;
  /** Shown in the title when opened from the worklist. */
  readonly employeeName?: string;
  readonly record?: Screening;
  readonly type?: ScreeningType;
}

const RESULT_ICONS = { fit: 'check_circle', fit_with_restrictions: 'warning', unfit: 'block' };

/** Record (or correct) one screening. Observations are encrypted by the API. */
@Component({
  selector: 'app-screening-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatRadioModule,
    MatSelectModule,
    SelectSearch,
  ],
  template: `
    <h2 mat-dialog-title>
      {{ data.record ? 'Edit screening' : 'Record screening' }}
      @if (data.employeeName) {
        <span class="who">{{ data.employeeName }}</span>
      }
    </h2>
    <form [formGroup]="form" (ngSubmit)="submit()">
      <mat-dialog-content>
        <div class="dialog-fields">
          @if (error(); as message) {
            <p class="dialog-error" role="alert">{{ message }}</p>
          }
          <div class="dialog-fields__row">
            <mat-form-field>
              <mat-label>Screening</mat-label>
              <mat-select formControlName="screening_type">
                @for (t of types; track t) {
                  <mat-option [value]="t">{{ typeLabels[t] }}</mat-option>
                }
              </mat-select>
              @if (form.controls.screening_type.hasError('server')) {
                <mat-error>{{ form.controls.screening_type.getError('server') }}</mat-error>
              }
            </mat-form-field>
            <mat-form-field>
              <mat-label>Screened on</mat-label>
              <input matInput type="date" formControlName="screened_on" [max]="today" />
              @if (form.controls.screened_on.hasError('server')) {
                <mat-error>{{ form.controls.screened_on.getError('server') }}</mat-error>
              } @else if (form.controls.screened_on.invalid) {
                <mat-error>Enter the screening date.</mat-error>
              }
            </mat-form-field>
          </div>
          <div class="result" role="group" aria-labelledby="result-label">
            <span id="result-label" class="result__label">Result</span>
            <mat-radio-group formControlName="result" aria-labelledby="result-label">
              @for (r of results; track r) {
                <mat-radio-button [value]="r" [attr.data-tone]="r">
                  <mat-icon aria-hidden="true">{{ resultIcons[r] }}</mat-icon>
                  {{ resultLabels[r] }}
                </mat-radio-button>
              }
            </mat-radio-group>
            @if (form.controls.result.touched && form.controls.result.invalid) {
              <span class="result__error" role="alert">{{
                form.controls.result.getError('server') ?? 'Choose the result.'
              }}</span>
            }
          </div>
          <mat-form-field>
            <mat-label>Screened by (optional)</mat-label>
            <input matInput formControlName="screened_by" maxlength="150" />
          </mat-form-field>
          <mat-form-field>
            <mat-label>Observations (optional)</mat-label>
            <textarea matInput formControlName="observations" rows="4" maxlength="5000"></textarea>
            <mat-hint
              ><mat-icon class="hint-icon" aria-hidden="true">lock</mat-icon>Encrypted. Only medical
              staff can read it.</mat-hint
            >
          </mat-form-field>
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
  styleUrl: './medical-dialogs.scss',
})
export class ScreeningDialog extends MedicalDialog<Screening> {
  protected readonly data = inject<ScreeningDialogData>(MAT_DIALOG_DATA);
  private readonly gateway = inject(MedicalGateway);

  protected readonly today = businessToday();
  protected readonly types = SCREENING_TYPES;
  protected readonly typeLabels = SCREENING_TYPE_LABELS;
  protected readonly results = SCREENING_RESULTS;
  protected readonly resultLabels = SCREENING_RESULT_LABELS;
  protected readonly resultIcons = RESULT_ICONS;

  private readonly record = this.data.record;
  protected readonly form = inject(FormBuilder).nonNullable.group({
    screening_type: [
      this.record?.screening_type ?? this.data.type ?? 'pre_employment',
      Validators.required,
    ],
    screened_on: [this.record?.screened_on ?? this.today, Validators.required],
    result: [this.record?.result ?? '', Validators.required],
    screened_by: [this.record?.screened_by ?? ''],
    observations: [this.record?.observations ?? ''],
  });

  protected submit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const v = this.form.getRawValue();
    const payload = {
      screening_type: v.screening_type,
      screened_on: v.screened_on,
      result: v.result as Screening['result'],
      screened_by: textOrNull(v.screened_by),
      observations: textOrNull(v.observations),
    };
    const id = this.data.employeeId;
    this.send(
      this.form,
      this.record
        ? this.gateway.updateRecord(id, 'screenings', this.record.id, payload)
        : this.gateway.addRecord(id, 'screenings', payload),
    );
  }
}

export interface DiseaseDialogData {
  readonly employeeId: string;
  readonly record?: Disease;
}

/** Record (or update) a chronic or occupational disease. Notes are encrypted. */
@Component({
  selector: 'app-disease-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatCheckboxModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    SelectSearch,
  ],
  template: `
    <h2 mat-dialog-title>{{ data.record ? 'Edit disease' : 'Add disease' }}</h2>
    <form [formGroup]="form" (ngSubmit)="submit()">
      <mat-dialog-content>
        <div class="dialog-fields">
          @if (error(); as message) {
            <p class="dialog-error" role="alert">{{ message }}</p>
          }
          <mat-form-field>
            <mat-label>Disease</mat-label>
            <mat-select formControlName="disease_type">
              @for (t of types(); track t.id) {
                <mat-option [value]="t.id">{{ t.name }} · {{ categories[t.category] }}</mat-option>
              }
            </mat-select>
            @if (form.controls.disease_type.hasError('server')) {
              <mat-error>{{ form.controls.disease_type.getError('server') }}</mat-error>
            } @else if (form.controls.disease_type.invalid) {
              <mat-error>Choose the disease.</mat-error>
            }
          </mat-form-field>
          <div class="dialog-fields__row">
            <mat-form-field>
              <mat-label>Diagnosed on (optional)</mat-label>
              <input matInput type="date" formControlName="diagnosed_on" [max]="today" />
              @if (form.controls.diagnosed_on.hasError('server')) {
                <mat-error>{{ form.controls.diagnosed_on.getError('server') }}</mat-error>
              }
            </mat-form-field>
            <mat-checkbox formControlName="is_active">Still active</mat-checkbox>
          </div>
          <mat-form-field>
            <mat-label>Notes (optional)</mat-label>
            <textarea matInput formControlName="notes" rows="4" maxlength="5000"></textarea>
            <mat-hint
              ><mat-icon class="hint-icon" aria-hidden="true">lock</mat-icon>Encrypted. Only medical
              staff can read it.</mat-hint
            >
          </mat-form-field>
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
  styleUrl: './medical-dialogs.scss',
})
export class DiseaseDialog extends MedicalDialog<Disease> {
  protected readonly data = inject<DiseaseDialogData>(MAT_DIALOG_DATA);
  private readonly gateway = inject(MedicalGateway);

  protected readonly today = businessToday();
  protected readonly categories = DISEASE_CATEGORY_LABELS;
  private readonly options = toSignal(
    this.gateway.options().pipe(catchError(() => of(EMPTY_MEDICAL_OPTIONS))),
    { initialValue: EMPTY_MEDICAL_OPTIONS },
  );

  private readonly record = this.data.record;
  protected readonly form = inject(FormBuilder).nonNullable.group({
    disease_type: [this.record?.disease_type.id ?? '', Validators.required],
    diagnosed_on: [this.record?.diagnosed_on ?? ''],
    is_active: [this.record?.is_active ?? true],
    notes: [this.record?.notes ?? ''],
  });

  /** Active types, plus the record's own type even if it was retired since. */
  protected readonly types = computed(() => {
    const active = this.options().disease_types;
    const own = this.record?.disease_type;
    return own && !active.some((t) => t.id === own.id)
      ? [...active, { ...own, name: `${own.name} (retired)` }]
      : active;
  });

  protected submit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const v = this.form.getRawValue();
    const payload = {
      disease_type: v.disease_type,
      diagnosed_on: v.diagnosed_on || null,
      is_active: v.is_active,
      notes: textOrNull(v.notes),
    };
    const id = this.data.employeeId;
    this.send(
      this.form,
      this.record
        ? this.gateway.updateRecord(id, 'diseases', this.record.id, payload)
        : this.gateway.addRecord(id, 'diseases', payload),
    );
  }
}

export interface HealthRegisterDialogData {
  readonly employeeId: string;
  readonly record: HealthRegister | null;
}

/** Open or change the health register (one per employee). */
@Component({
  selector: 'app-health-register-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
  ],
  template: `
    <h2 mat-dialog-title>{{ data.record ? 'Edit health register' : 'Open health register' }}</h2>
    <form [formGroup]="form" (ngSubmit)="submit()">
      <mat-dialog-content>
        <div class="dialog-fields">
          @if (error(); as message) {
            <p class="dialog-error" role="alert">{{ message }}</p>
          }
          <mat-form-field>
            <mat-label>Opened on</mat-label>
            <input matInput type="date" formControlName="opened_on" [max]="today" />
            @if (form.controls.opened_on.hasError('server')) {
              <mat-error>{{ form.controls.opened_on.getError('server') }}</mat-error>
            } @else if (form.controls.opened_on.invalid) {
              <mat-error>Enter the date it was opened.</mat-error>
            }
          </mat-form-field>
          <mat-form-field>
            <mat-label>Kept by (optional)</mat-label>
            <input matInput formControlName="kept_by" maxlength="150" />
            <mat-hint>Who holds the paper copy, e.g. the site male nurse.</mat-hint>
          </mat-form-field>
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
})
export class HealthRegisterDialog extends MedicalDialog<HealthRegister> {
  protected readonly data = inject<HealthRegisterDialogData>(MAT_DIALOG_DATA);
  private readonly gateway = inject(MedicalGateway);
  protected readonly today = businessToday();

  protected readonly form = inject(FormBuilder).nonNullable.group({
    opened_on: [this.data.record?.opened_on ?? this.today, Validators.required],
    kept_by: [this.data.record?.kept_by ?? ''],
  });

  protected submit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const v = this.form.getRawValue();
    this.send(
      this.form,
      this.gateway.saveHealthRegister(this.data.employeeId, {
        opened_on: v.opened_on,
        kept_by: textOrNull(v.kept_by),
      }),
    );
  }
}
