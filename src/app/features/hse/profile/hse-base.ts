import { ComponentType } from '@angular/cdk/portal';
import {
  DestroyRef,
  Directive,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormGroup } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { Observable, catchError, of } from 'rxjs';

import { EmployeeSummary } from '../../../shared/employee/employee-details';
import { applyServerErrors } from '../../../shared/forms/server-errors';
import { apiErrorMessage, apiFieldErrors } from '../../../shared/http/api-error';
import { confirmAction } from '../../../shared/ui/confirm.dialog';
import { displayDate } from '../../../shared/util/dates';
import { Employee } from '../../employees/employees.models';
import { EmployeeRecordKinds, HseGateway, RecordKind } from '../hse.gateway';
import { EMPTY_HSE_OPTIONS } from '../hse.models';

export type RecordAction = 'add' | 'edit' | 'delete';

export interface HseDialogData<K extends RecordKind> {
  readonly employeeId: string;
  readonly employee: EmployeeSummary;
  readonly record?: EmployeeRecordKinds[K]['row'];
}

/**
 * One HSE list on the profile (inductions, certificates, PPE, violations):
 * loads the worker's records, deletes after a confirmation and opens the
 * add/edit dialog. Each button follows its own permission on the
 * worker's project (`allowed`); the API checks it again on every write.
 */
@Directive({
  // An empty list is one line: title, "Nothing recorded yet" pill and the Add button.
  host: { '[class.is-empty]': 'isEmpty()' },
})
export abstract class HseSection<K extends RecordKind> {
  protected readonly gateway = inject(HseGateway);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);

  readonly employee = input.required<Employee>();
  /** Emitted after a save or delete, so the profile refreshes its compliance badges. */
  readonly changed = output();

  protected abstract readonly kind: K;
  protected abstract readonly editor: ComponentType<unknown>;
  /** "induction", "certificate"... for confirmations and labels. */
  protected abstract readonly noun: string;

  protected readonly rows = signal<readonly EmployeeRecordKinds[K]['row'][]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  /** May the user do this to this kind of record, for this worker? */
  protected abstract allowed(action: RecordAction): boolean;
  protected readonly canAdd = computed(() => this.allowed('add'));
  protected readonly canEdit = computed(() => this.allowed('edit'));
  protected readonly canDelete = computed(() => this.allowed('delete'));
  /** Loaded and nothing recorded: the part shows one line with a "Nothing recorded yet" pill. */
  protected readonly isEmpty = computed(
    () => !this.loading() && !this.error() && this.rows().length === 0,
  );
  protected readonly date = displayDate;
  protected readonly options = toSignal(
    this.gateway.options().pipe(catchError(() => of(EMPTY_HSE_OPTIONS))),
    { initialValue: EMPTY_HSE_OPTIONS },
  );

  constructor() {
    // Reload only when the worker changes, not when the parent refreshes the same record.
    const employeeId = computed(() => this.employee().id);
    effect(() => this.load(employeeId()));
  }

  protected load(id: string = this.employee().id): void {
    this.loading.set(true);
    this.gateway.records(id, this.kind).subscribe({
      next: (rows) => {
        this.rows.set(rows);
        this.loading.set(false);
      },
      error: (err: unknown) => {
        this.error.set(apiErrorMessage(err, `Could not load ${this.noun} records.`));
        this.loading.set(false);
      },
    });
  }

  protected add(): void {
    this.open({ employeeId: this.employee().id, employee: this.employee() });
  }

  protected edit(record: EmployeeRecordKinds[K]['row']): void {
    this.open({ employeeId: this.employee().id, employee: this.employee(), record });
  }

  protected remove(record: EmployeeRecordKinds[K]['row'], what: string): void {
    confirmAction(this.dialog, {
      title: `Delete this ${this.noun}?`,
      message: `${what} will be removed from this worker's record. It is kept in the audit log.`,
      confirmLabel: 'Delete',
      destructive: true,
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((ok) => {
        if (!ok) return;
        this.gateway.removeRecord(this.employee().id, this.kind, record.id).subscribe({
          next: () => this.afterChange(),
          error: (err: unknown) => this.error.set(apiErrorMessage(err)),
        });
      });
  }

  private open(data: HseDialogData<K>): void {
    this.dialog
      .open(this.editor, { data })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((saved) => {
        if (saved) this.afterChange();
      });
  }

  private afterChange(): void {
    this.error.set(null);
    this.load();
    this.changed.emit();
  }
}

/** Add/edit dialog for one record kind: save, map 422s onto the form, close with the saved row. */
@Directive()
export abstract class HseRecordDialog<K extends RecordKind> {
  protected readonly data = inject<HseDialogData<K>>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<unknown, EmployeeRecordKinds[K]['row']>>(MatDialogRef);
  protected readonly gateway = inject(HseGateway);

  protected abstract readonly kind: K;

  protected readonly options = toSignal(
    this.gateway.options().pipe(catchError(() => of(EMPTY_HSE_OPTIONS))),
    { initialValue: EMPTY_HSE_OPTIONS },
  );
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  /** Set when the record was saved but its attachment failed: Save then only retries the upload. */
  protected readonly savedRecord = signal<EmployeeRecordKinds[K]['row'] | null>(null);

  /**
   * Runs after the record is saved, e.g. to upload a chosen attachment onto it.
   * Override in a dialog that has one; null = nothing to do.
   */
  protected afterSave(saved: EmployeeRecordKinds[K]['row']): Observable<unknown> | null {
    void saved;
    return null;
  }

  protected save(
    form: FormGroup,
    payload: EmployeeRecordKinds[K]['payload'],
    aliases: Readonly<Record<string, string>> = {},
  ): void {
    const already = this.savedRecord();
    if (already) {
      this.saving.set(true);
      this.error.set(null);
      this.finish(already);
      return;
    }
    const record = this.data.record;
    const request = record
      ? this.gateway.updateRecord(this.data.employeeId, this.kind, record.id, payload)
      : this.gateway.addRecord(this.data.employeeId, this.kind, payload);
    this.saving.set(true);
    this.error.set(null);
    request.subscribe({
      next: (saved) => this.finish(saved),
      error: (err: unknown) => {
        const fields = apiFieldErrors(err);
        const unmatched = applyServerErrors(form, fields, aliases);
        this.error.set(unmatched[0] ?? (Object.keys(fields).length ? null : apiErrorMessage(err)));
        this.saving.set(false);
      },
    });
  }

  /** Closes with the saved record once its follow-up (attachment upload) is done. */
  private finish(saved: EmployeeRecordKinds[K]['row']): void {
    const followUp = this.afterSave(saved);
    if (!followUp) {
      this.ref.close(saved);
      return;
    }
    followUp.subscribe({
      complete: () => this.ref.close(saved),
      error: (err: unknown) => {
        this.savedRecord.set(saved);
        this.error.set(
          `Saved, but the attachment could not be uploaded: ${apiErrorMessage(err)} ` +
            'Press Save to try again, or remove the file.',
        );
        this.saving.set(false);
      },
    });
  }

  /** Cancel after a saved record whose attachment failed still reports the record. */
  protected close(): void {
    this.ref.close(this.savedRecord() ?? undefined);
  }
}

/** Trimmed text or null (the API stores empty optional text as NULL). */
export function textOrNull(value: string | null | undefined): string | null {
  const t = (value ?? '').trim();
  return t === '' ? null : t;
}
