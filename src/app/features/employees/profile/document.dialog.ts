import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { SelectSearch } from '../../../shared/ui/select-search.directive';
import { Observable, concatMap, from, last, of, switchMap } from 'rxjs';

import { FileUpload } from '../../../shared/files/file-upload';
import { FilesGateway } from '../../../shared/files/files.gateway';
import { FileSide } from '../../../shared/files/files.models';

import { apiErrorMessage, apiFieldErrors } from '../../../shared/http/api-error';
import { EmployeeDetails, EmployeeSummary } from '../../../shared/employee/employee-details';
import { applyServerErrors } from '../../../shared/forms/server-errors';
import { EmployeesGateway } from '../employees.gateway';
import {
  DOCUMENT_LABELS,
  DocumentPayload,
  DocumentType,
  IdentityDocument,
  isTwoSided,
} from '../employees.models';
import { FieldError, FieldErrorMessages } from '../../../shared/forms/field-error';
import { businessToday } from '../../../shared/util/dates';
import { DateInput } from '../../../shared/forms/date-input';

export interface DocumentDialogData {
  readonly employeeId: string;
  readonly employee: EmployeeSummary;
  /** Types the employee does not have yet (for a new document). */
  readonly availableTypes: readonly DocumentType[];
  readonly document?: IdentityDocument;
}

export const DOC_NUMBER_PATTERN = /^[A-Za-z0-9 \-/.]+$/;

/** Field messages for a document number (see FieldError). */
export const DOC_NUMBER_ERRORS: FieldErrorMessages = {
  pattern: 'Letters, digits, spaces, "-", "/" or "." only.',
};

/** Add or edit an identity document. The number is never pre-filled (it stays masked). */
@Component({
  selector: 'app-document-dialog',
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
    <h2 mat-dialog-title>
      {{ data.document ? 'Edit ' + labels[data.document.doc_type] : 'Add document' }}
    </h2>
    <form [formGroup]="form" (ngSubmit)="submit()">
      <mat-dialog-content
        ><div class="dialog-fields">
          <app-employee-details [employee]="data.employee" />
          @if (error(); as message) {
            <p class="dialog-error" role="alert">{{ message }}</p>
          }
          <mat-form-field>
            <mat-label>Document type</mat-label>
            <mat-select formControlName="doc_type">
              @for (t of types; track t) {
                <mat-option [value]="t">{{ labels[t] }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
          <mat-form-field>
            <mat-label>{{
              data.document
                ? 'New number (leave blank to keep ' + data.document.number_masked + ')'
                : 'Number'
            }}</mat-label>
            <input matInput formControlName="doc_number" maxlength="40" autocomplete="off" />
            <mat-error appFieldError="Enter 3 to 40 characters." [messages]="docNumberErrors" />
          </mat-form-field>
          <mat-form-field>
            <mat-label>Issuer / provider (optional)</mat-label>
            <input matInput formControlName="provider" maxlength="150" />
          </mat-form-field>
          <div class="dialog-fields__row">
            <mat-form-field>
              <mat-label>Issue date</mat-label>
              <input matInput type="date" formControlName="issue_date" [max]="today" />
              <mat-error appFieldError />
            </mat-form-field>
            <mat-form-field>
              <mat-label>Expiry date</mat-label>
              <input
                matInput
                type="date"
                formControlName="expiry_date"
                [min]="form.controls.issue_date.value"
              />
              <mat-error appFieldError />
            </mat-form-field>
          </div>
          @let sided = twoSided();
          <app-file-upload
            category="identity_document"
            [imagesOnly]="sided"
            [file]="copy()"
            [required]="needsSide(sided ? 'front' : null)"
            [showError]="copyMissing()"
            [disabled]="saving()"
            [label]="copyLabel(sided ? 'front' : null)"
            [placeholder]="
              sided
                ? 'Drop the front side here or click to choose'
                : 'Drop the scan here or click to choose'
            "
            status="uploaded when you save"
            (picked)="copy.set($event); copyMissing.set(false)"
            (cleared)="copy.set(null)"
          />
          @if (sided) {
            <app-file-upload
              class="back"
              category="identity_document"
              [imagesOnly]="true"
              [file]="backCopy()"
              [required]="needsSide('back')"
              [showError]="backMissing()"
              [disabled]="saving()"
              [label]="copyLabel('back')"
              placeholder="Drop the back side here or click to choose"
              status="uploaded when you save"
              (picked)="backCopy.set($event); backMissing.set(false)"
              (cleared)="backCopy.set(null)"
            />
          }</div
      ></mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" (click)="cancel()" [disabled]="saving()">Cancel</button>
        <button mat-flat-button type="submit" [disabled]="saving()">
          {{ saving() ? (uploading() ? 'Uploading copy…' : 'Saving…') : 'Save' }}
        </button>
      </mat-dialog-actions>
    </form>
  `,
})
export class DocumentDialog {
  protected readonly docNumberErrors = DOC_NUMBER_ERRORS;
  protected readonly today = businessToday();
  protected readonly data = inject<DocumentDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<DocumentDialog, IdentityDocument>>(MatDialogRef);
  private readonly gateway = inject(EmployeesGateway);
  private readonly files = inject(FilesGateway);

  /** Chosen scan; uploaded after the document itself is saved. */
  protected readonly copy = signal<File | null>(null);
  protected readonly copyMissing = signal(false);
  /** Back side, for two-sided documents (passport). */
  protected readonly backCopy = signal<File | null>(null);
  protected readonly backMissing = signal(false);
  protected readonly uploading = signal(false);
  /** Set once the document is saved, so a retry only re-sends the copy. */
  private readonly savedDoc = signal<IdentityDocument | null>(null);

  protected readonly labels = DOCUMENT_LABELS;
  protected readonly types: readonly DocumentType[] = this.data.document
    ? [this.data.document.doc_type]
    : this.data.availableTypes;
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly form = inject(FormBuilder).nonNullable.group({
    doc_type: [
      {
        value: this.data.document?.doc_type ?? this.types[0] ?? 'passport',
        disabled: !!this.data.document,
      },
      Validators.required,
    ],
    doc_number: [
      '',
      [
        ...(this.data.document ? [] : [Validators.required]),
        Validators.minLength(3),
        Validators.maxLength(40),
        Validators.pattern(DOC_NUMBER_PATTERN),
      ],
    ],
    provider: [this.data.document?.provider ?? ''],
    issue_date: [this.data.document?.issue_date ?? ''],
    expiry_date: [this.data.document?.expiry_date ?? ''],
  });

  protected twoSided(): boolean {
    return isTwoSided(this.form.controls.doc_type.value);
  }

  /** Whether this side is already stored on the document being edited. */
  private hasSide(side: FileSide | null): boolean {
    const doc = this.data.document;
    if (!doc) return false;
    if (side === 'back') return !!doc.has_back_file;
    if (side === 'front') return doc.has_front_file ?? !!doc.file;
    return doc.has_file;
  }

  /**
   * A new document always needs its copy. Passport front and back are mandatory:
   * when editing, a side that is not on file yet must be chosen too.
   */
  protected needsSide(side: FileSide | null): boolean {
    if (!this.data.document) return true;
    return side !== null && !this.hasSide(side);
  }

  protected copyLabel(side: FileSide | null): string {
    const what = side ? `${side[0].toUpperCase()}${side.slice(1)} side` : 'Copy';
    if (!this.data.document) return what;
    if (this.hasSide(side)) {
      // Passport sides stay mandatory: they can be replaced, never left out.
      return side ? `Replace ${what.toLowerCase()}` : `Replace ${what.toLowerCase()} (optional)`;
    }
    return side ? what : `${what} (optional)`;
  }

  protected submit(): void {
    this.form.markAllAsTouched();
    const sided = this.twoSided();
    const needsCopy = this.needsSide(sided ? 'front' : null) && !this.copy();
    const needsBack = sided && this.needsSide('back') && !this.backCopy();
    this.copyMissing.set(needsCopy);
    this.backMissing.set(needsBack);
    if (this.form.invalid || needsCopy || needsBack) return;
    const already = this.savedDoc();
    if (already) {
      this.saving.set(true);
      this.error.set(null);
      this.uploadCopy(already);
      return;
    }
    const v = this.form.getRawValue();
    const payload: Partial<DocumentPayload> = {
      provider: v.provider.trim() || null,
      issue_date: v.issue_date || null,
      expiry_date: v.expiry_date || null,
      ...(v.doc_number.trim() ? { doc_number: v.doc_number.trim() } : {}),
    };
    const doc = this.data.document;
    const request: Observable<IdentityDocument> = doc
      ? this.gateway.updateDocument(this.data.employeeId, doc.id, payload)
      : this.gateway.addDocument(this.data.employeeId, {
          ...(payload as DocumentPayload),
          doc_type: v.doc_type,
        });
    this.saving.set(true);
    this.error.set(null);
    request.subscribe({
      next: (saved) => {
        this.savedDoc.set(saved);
        this.form.disable(); // saved: a retry only re-sends the copy
        this.uploadCopy(saved);
      },
      error: (err: unknown) => {
        const unmatched = applyServerErrors(this.form, apiFieldErrors(err));
        this.error.set(
          unmatched[0] ?? (Object.keys(apiFieldErrors(err)).length ? null : apiErrorMessage(err)),
        );
        this.saving.set(false);
      },
    });
  }

  /** Closes; reports the document if it was saved before its copy failed. */
  protected cancel(): void {
    this.ref.close(this.savedDoc() ?? undefined);
  }

  /** Sends the chosen copies (front, then back) onto the saved document, then closes. */
  private uploadCopy(doc: IdentityDocument): void {
    const sided = this.twoSided();
    const copies: { file: File; side?: FileSide }[] = [];
    const front = this.copy();
    const back = sided ? this.backCopy() : null;
    if (front) copies.push(sided ? { file: front, side: 'front' } : { file: front });
    if (back) copies.push({ file: back, side: 'back' });
    this.uploading.set(copies.length > 0);
    const upload$: Observable<unknown> = copies.length
      ? from(copies).pipe(
          concatMap((c) =>
            this.files
              .upload(c.file, {
                category: 'identity_document',
                employee: this.data.employeeId,
                record: doc.id,
                ...(c.side ? { side: c.side } : {}),
              })
              .pipe(last()),
          ),
          last(),
        )
      : of(null);
    upload$.pipe(switchMap(() => of(doc))).subscribe({
      next: (saved) => this.ref.close(saved),
      error: (err: unknown) => {
        this.saving.set(false);
        this.uploading.set(false);
        this.error.set(
          `The document was saved, but the copy could not be uploaded: ${apiErrorMessage(err)} ` +
            'Press Save to try again, or choose another file.',
        );
      },
    });
  }
}
