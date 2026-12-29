import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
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
import { Observable, startWith } from 'rxjs';

import { FileCell } from '../../../shared/files/file-cell';
import { FileUpload } from '../../../shared/files/file-upload';
import { FilesGateway } from '../../../shared/files/files.gateway';
import { StatusPill } from '../../../shared/ui/status-pill';
import { addMonthsNoOverflow, businessToday, displayDate } from '../../../shared/util/dates';
import { Certificate } from '../hse.models';
import { Card } from '../../../shared/ui/card';
import { Pill } from '../../../shared/ui/pill';
import { EmployeeDetails } from '../../../shared/employee/employee-details';
import { allows } from '../../employees/employees.models';
import { HseRecordDialog, HseSection, textOrNull, RecordAction } from './hse-base';
import { FieldError } from '../../../shared/forms/field-error';
import { DateInput } from '../../../shared/forms/date-input';

@Component({
  selector: 'app-certificate-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DateInput,
    EmployeeDetails,
    FieldError,
    ReactiveFormsModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    SelectSearch,
    FileUpload,
  ],
  template: `
    <h2 mat-dialog-title>{{ data.record ? 'Edit certificate' : 'Add certificate' }}</h2>
    <form [formGroup]="form" (ngSubmit)="submit()">
      <mat-dialog-content>
        <div class="dialog-fields">
          <app-employee-details [employee]="data.employee" />
          @if (error(); as message) {
            <p class="dialog-error" role="alert">{{ message }}</p>
          }
          <mat-form-field>
            <mat-label>Certificate / training</mat-label>
            <mat-select formControlName="certificate_type">
              @for (t of types(); track t.id) {
                <mat-option [value]="t.id">{{ t.name }}</mat-option>
              }
            </mat-select>
            <mat-error appFieldError="Choose the certificate type." />
          </mat-form-field>
          <div class="dialog-fields__row">
            <mat-form-field>
              <mat-label>Certificate no (optional)</mat-label>
              <input matInput formControlName="certificate_no" maxlength="100" />
            </mat-form-field>
            <mat-form-field>
              <mat-label>Provider (optional)</mat-label>
              <input matInput formControlName="provider" maxlength="150" />
            </mat-form-field>
          </div>
          <div class="dialog-fields__row">
            <mat-form-field>
              <mat-label>Issued on</mat-label>
              <input matInput type="date" formControlName="issued_on" [max]="today" />
              <mat-error appFieldError />
            </mat-form-field>
            <mat-form-field>
              <mat-label>Expires on</mat-label>
              <input
                matInput
                type="date"
                formControlName="expires_on"
                [min]="form.controls.issued_on.value"
              />
              <mat-hint>{{ expiryHint() }}</mat-hint>
              <mat-error appFieldError />
            </mat-form-field>
          </div>
          <app-file-upload
            category="certificate"
            [file]="attachment()"
            [progress]="uploadPercent()"
            [disabled]="saving()"
            [label]="attachmentLabel"
            placeholder="Drop the certificate here or click to choose"
            status="uploaded when you save"
            (picked)="attachment.set($event)"
            (cleared)="attachment.set(null)"
          />
        </div>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" (click)="close()" [disabled]="saving()">Cancel</button>
        <button mat-flat-button type="submit" [disabled]="saving()">
          {{ uploadPercent() !== null ? 'Uploading…' : saving() ? 'Saving…' : 'Save' }}
        </button>
      </mat-dialog-actions>
    </form>
  `,
})
export class CertificateDialog extends HseRecordDialog<'certificates'> {
  protected readonly kind = 'certificates';
  protected readonly today = businessToday();
  private readonly record = this.data.record;
  private readonly files = inject(FilesGateway);

  /** Optional scan of the certificate; uploaded once the certificate is saved. */
  protected readonly attachment = signal<File | null>(null);
  protected readonly uploadPercent = signal<number | null>(null);
  protected readonly attachmentLabel = this.record?.has_file
    ? 'Replace the attachment (optional)'
    : 'Certificate attachment (optional)';

  protected readonly form = inject(FormBuilder).nonNullable.group({
    certificate_type: [this.record?.certificate_type.id ?? '', Validators.required],
    certificate_no: [this.record?.certificate_no ?? ''],
    provider: [this.record?.provider ?? ''],
    issued_on: [this.record?.issued_on ?? ''],
    expires_on: [this.record?.expires_on ?? ''],
  });

  /** Active types, plus the record's own type even if it was retired since. */
  protected readonly types = computed(() => {
    const active = this.options().certificate_types;
    const own = this.record?.certificate_type;
    return own && !active.some((t) => t.id === own.id)
      ? [...active, { id: own.id, name: `${own.name} (retired)`, validity_months: null }]
      : active;
  });

  private readonly values = toSignal(
    this.form.valueChanges.pipe(startWith(this.form.getRawValue())),
    { requireSync: true },
  );

  protected readonly expiryHint = computed(() => {
    const v = this.values();
    const months = this.types().find((t) => t.id === v.certificate_type)?.validity_months;
    if (v.expires_on) return '';
    if (!months) return 'Leave empty if it never expires.';
    const derived = v.issued_on ? addMonthsNoOverflow(v.issued_on, months) : '';
    return derived
      ? `Empty = ${displayDate(derived)} (valid ${months} months)`
      : `Empty = issue date + ${months} months`;
  });

  protected override afterSave(saved: Certificate): Observable<unknown> | null {
    const file = this.attachment();
    if (!file) return null;
    this.uploadPercent.set(0);
    return new Observable<unknown>((sub) =>
      this.files
        .upload(file, { category: 'certificate', employee: this.data.employeeId, record: saved.id })
        .subscribe({
          next: (s) => {
            if (s.kind === 'progress') this.uploadPercent.set(s.percent);
          },
          error: (err: unknown) => {
            this.uploadPercent.set(null);
            sub.error(err);
          },
          complete: () => {
            this.uploadPercent.set(null);
            sub.complete();
          },
        }),
    );
  }

  protected submit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const v = this.form.getRawValue();
    this.save(this.form, {
      certificate_type: v.certificate_type,
      certificate_no: textOrNull(v.certificate_no),
      provider: textOrNull(v.provider),
      issued_on: v.issued_on || null,
      expires_on: v.expires_on || null,
    });
  }
}

/** Training certificates: the latest per type counts, older ones are history. */
@Component({
  selector: 'app-certificates-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Card,
    Pill,
    MatButtonModule,
    MatIconModule,
    MatProgressBarModule,
    MatTooltipModule,
    FileCell,
    StatusPill,
  ],
  template: `
    <app-card
      nested
      title="Training and certificates"
      [subtitle]="
        isEmpty() ? null : 'Expiry comes from the certificate type’s validity unless typed in.'
      "
    >
      @if (isEmpty()) {
        <app-pill cardStatus>Nothing recorded yet</app-pill>
      }
      @if (canAdd()) {
        <button cardActions mat-stroked-button type="button" (click)="add()">
          <mat-icon>add</mat-icon>
          Add certificate
        </button>
      }

      @if (error(); as message) {
        <div class="error-banner" role="alert">
          <mat-icon aria-hidden="true">error</mat-icon>{{ message }}
        </div>
      }
      @if (loading()) {
        <mat-progress-bar mode="indeterminate" aria-label="Loading certificates" />
      } @else if (rows().length > 0) {
        <div class="table-wrap">
          <table class="data-table">
            <caption class="sr-only">
              Certificates
            </caption>
            <thead>
              <tr>
                <th scope="col">Certificate</th>
                <th scope="col">Number</th>
                <th scope="col">Provider</th>
                <th scope="col">Issued</th>
                <th scope="col">Expires</th>
                <th scope="col">Status</th>
                <th scope="col">Copy</th>
                <th scope="col" class="actions"><span class="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              @for (c of rows(); track c.id) {
                <tr [class.history-row]="!c.is_current">
                  <td>
                    {{ c.certificate_type.name }}
                    @if (!c.is_current) {
                      <span class="tag">Renewed</span>
                    }
                  </td>
                  <td class="mono">{{ c.certificate_no ?? '—' }}</td>
                  <td>{{ c.provider ?? '—' }}</td>
                  <td class="nowrap">{{ date(c.issued_on) || '—' }}</td>
                  <td class="nowrap">{{ date(c.expires_on) || 'Never' }}</td>
                  <td>
                    @if (!c.is_current) {
                      <span class="muted">History</span>
                    } @else if (c.status; as s) {
                      <app-status-pill [status]="s" />
                    } @else {
                      <span class="tag"
                        ><mat-icon aria-hidden="true">all_inclusive</mat-icon>No expiry</span
                      >
                    }
                  </td>
                  <td>
                    <app-file-cell
                      [employee]="employee()"
                      [file]="c.file"
                      [target]="{ category: 'certificate', employee: employee().id, record: c.id }"
                      [canView]="true"
                      [canEdit]="canEdit() || (!c.file && canAdd())"
                      [what]="c.certificate_type.name + ' certificate copy'"
                      (changed)="load()"
                    />
                  </td>
                  <td class="actions">
                    @if (canEdit()) {
                      <button
                        mat-icon-button
                        type="button"
                        (click)="edit(c)"
                        [attr.aria-label]="'Edit ' + c.certificate_type.name"
                        matTooltip="Edit"
                      >
                        <mat-icon>edit</mat-icon>
                      </button>
                    }
                    @if (canDelete()) {
                      <button
                        mat-icon-button
                        type="button"
                        (click)="remove(c, describe(c))"
                        [attr.aria-label]="'Delete ' + c.certificate_type.name"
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
export class CertificatesSection extends HseSection<'certificates'> {
  protected readonly kind = 'certificates';
  protected readonly editor = CertificateDialog;
  protected readonly noun = 'certificate';

  protected allowed(action: RecordAction): boolean {
    return allows(this.employee(), `safety.certificates.${action}`);
  }

  protected describe(c: Certificate): string {
    return `The ${c.certificate_type.name} certificate${c.certificate_no ? ' ' + c.certificate_no : ''}`;
  }
}
