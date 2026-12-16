import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { SelectSearch } from '../../../shared/ui/select-search.directive';
import { Observable, last, of, switchMap } from 'rxjs';

import { AttachmentPicker } from '../../../shared/files/attachment-picker';
import { FilesGateway } from '../../../shared/files/files.gateway';

import { apiErrorMessage, apiFieldErrors } from '../../../shared/http/api-error';
import { applyServerErrors } from '../../../shared/forms/server-errors';
import { EmployeesGateway } from '../employees.gateway';
import {
  DOCUMENT_LABELS,
  DocumentPayload,
  DocumentType,
  IdentityDocument,
} from '../employees.models';

export interface DocumentDialogData {
  readonly employeeId: string;
  /** Types the employee does not have yet (for a new document). */
  readonly availableTypes: readonly DocumentType[];
  readonly document?: IdentityDocument;
}

export const DOC_NUMBER_PATTERN = /^[A-Za-z0-9 \-/.]+$/;

/** Add or edit an identity document. The number is never pre-filled (it stays masked). */
@Component({
  selector: 'app-document-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    SelectSearch,
    AttachmentPicker,
  ],
  template: `
    <h2 mat-dialog-title>
      {{ data.document ? 'Edit ' + labels[data.document.doc_type] : 'Add document' }}
    </h2>
    <form [formGroup]="form" (ngSubmit)="submit()">
      <mat-dialog-content
        ><div class="dialog-fields">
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
            @if (form.controls.doc_number.hasError('server')) {
              <mat-error>{{ form.controls.doc_number.getError('server') }}</mat-error>
            } @else if (form.controls.doc_number.hasError('pattern')) {
              <mat-error>Letters, digits, spaces, "-", "/" or "." only.</mat-error>
            } @else if (form.controls.doc_number.invalid) {
              <mat-error>Enter 3 to 40 characters.</mat-error>
            }
          </mat-form-field>
          <mat-form-field>
            <mat-label>Issuer / provider (optional)</mat-label>
            <input matInput formControlName="provider" maxlength="150" />
          </mat-form-field>
          <div class="dialog-fields__row">
            <mat-form-field>
              <mat-label>Issue date</mat-label>
              <input matInput type="date" formControlName="issue_date" />
              @if (form.controls.issue_date.hasError('server')) {
                <mat-error>{{ form.controls.issue_date.getError('server') }}</mat-error>
              }
            </mat-form-field>
            <mat-form-field>
              <mat-label>Expiry date</mat-label>
              <input matInput type="date" formControlName="expiry_date" />
              @if (form.controls.expiry_date.hasError('server')) {
                <mat-error>{{ form.controls.expiry_date.getError('server') }}</mat-error>
              }
            </mat-form-field>
          </div>
          <app-attachment-picker
            [file]="copy()"
            [required]="!data.document"
            [showError]="copyMissing()"
            [disabled]="saving()"
            [label]="
              data.document
                ? data.document.has_file
                  ? 'Replace the copy (optional)'
                  : 'Copy (optional)'
                : 'Copy of the document (PDF, JPG or PNG)'
            "
            (picked)="copy.set($event); copyMissing.set(false)"
            (cleared)="copy.set(null)"
          /></div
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
  protected readonly data = inject<DocumentDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<DocumentDialog, IdentityDocument>>(MatDialogRef);
  private readonly gateway = inject(EmployeesGateway);
  private readonly files = inject(FilesGateway);

  /** Chosen scan; uploaded after the document itself is saved. */
  protected readonly copy = signal<File | null>(null);
  protected readonly copyMissing = signal(false);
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

  protected submit(): void {
    this.form.markAllAsTouched();
    const needsCopy = !this.data.document && !this.copy();
    this.copyMissing.set(needsCopy);
    if (this.form.invalid || needsCopy) return;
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

  /** Sends the chosen copy (if any) onto the saved document, then closes. */
  private uploadCopy(doc: IdentityDocument): void {
    const file = this.copy();
    this.uploading.set(file !== null);
    const upload$: Observable<unknown> = file
      ? this.files
          .upload(file, {
            category: 'identity_document',
            employee: this.data.employeeId,
            record: doc.id,
          })
          .pipe(last())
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
