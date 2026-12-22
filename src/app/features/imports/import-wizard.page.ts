import { DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { SelectSearch } from '../../shared/ui/select-search.directive';
import { RouterLink } from '@angular/router';
import { Subscription, switchMap, takeWhile, timer } from 'rxjs';

import { apiErrorMessage } from '../../shared/http/api-error';
import { PageHeader } from '../../shared/ui/page-header';
import { FileUpload } from '../../shared/files/file-upload';
import { displayDateTime } from '../../shared/util/dates';
import { EmployeesGateway } from '../employees/employees.gateway';
import { EMPTY_OPTIONS, EmployeeOptions } from '../employees/employees.models';
import {
  AnalyseOptions,
  ImportBatch,
  ImportsGateway,
  MatchableField,
  UnknownValue,
} from './imports.gateway';
import {
  Choices,
  MAX_UPLOAD_MB,
  WizardStep,
  choicesChanged,
  choicesOf,
  groupValues,
  isInFlight,
  mappingChanged,
  matchOptions,
  stepFor,
  uploadProblem,
  valueKey,
} from './import-wizard';

const POLL_MS = 2000;

/**
 * HR Excel import: 1. upload → 2. map columns and preview (dry run) →
 * 3. confirm and run (queued, chunked). Nothing is written until step 3.
 */
@Component({
  selector: 'app-import-wizard-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DecimalPipe,
    RouterLink,
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatIconModule,
    MatProgressBarModule,
    MatSelectModule,
    SelectSearch,
    PageHeader,
    FileUpload,
  ],
  templateUrl: './import-wizard.page.html',
  styleUrls: ['../admin/admin.scss', './import-wizard.page.scss'],
})
export class ImportWizardPage {
  private readonly gateway = inject(ImportsGateway);
  private readonly employees = inject(EmployeesGateway);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly maxMb = MAX_UPLOAD_MB;
  protected readonly when = displayDateTime;

  protected readonly batch = signal<ImportBatch | null>(null);
  protected readonly confirming = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  /** The workbook being uploaded, shown inside the upload box. */
  protected readonly chosen = signal<File | null>(null);
  protected readonly recent = signal<readonly ImportBatch[]>([]);

  protected readonly mapping = signal<Record<string, number | null>>({});
  protected readonly choices = signal<Choices>({});
  /** The one value being matched now (its list is long, so only one is open). */
  protected readonly editing = signal<string | null>(null);
  /** Groups shown in full instead of the first rows. */
  protected readonly expanded = signal<ReadonlySet<string>>(new Set());
  protected readonly options = signal<EmployeeOptions>(EMPTY_OPTIONS);
  protected readonly createProjects = signal(true);
  protected readonly createPositions = signal(true);
  protected readonly createDepartments = signal(true);

  protected readonly step = computed<WizardStep>(() => stepFor(this.batch(), this.confirming()));
  protected readonly stepIndex = computed(
    () => ({ upload: 0, review: 1, confirm: 2, run: 2 })[this.step()],
  );
  protected readonly summary = computed(() => this.batch()?.summary ?? null);
  protected readonly analysing = computed(() => this.batch()?.status === 'analysing');
  protected readonly dirtyMapping = computed(() =>
    mappingChanged(this.mapping(), this.summary()?.mapping),
  );
  protected readonly dirty = computed(
    () => this.dirtyMapping() || choicesChanged(this.choices(), choicesOf(this.summary())),
  );
  protected readonly valueGroups = computed(() =>
    groupValues(this.summary()?.unknown_values ?? []),
  );
  /** Rows 1-20, plus the current one when it is further down. */
  protected readonly headerRows = computed(() => {
    const current = this.summary()?.header_row ?? 1;
    const rows = Array.from({ length: 20 }, (_, i) => i + 1);
    return current > 20 ? [...rows, current] : rows;
  });
  protected readonly newProjects = computed(() =>
    Object.values(this.summary()?.new_projects ?? {}),
  );
  protected readonly newProjectCodes = computed(() => {
    const codes = this.newProjects().map((p) => p.code);
    return codes.slice(0, 5).join(', ') + (codes.length > 5 ? ', …' : '');
  });
  protected readonly newPositions = computed(() =>
    Object.values(this.summary()?.new_positions ?? {}),
  );
  protected readonly newDepartments = computed(() => this.summary()?.new_departments ?? []);
  protected readonly canContinue = computed(
    () => this.batch()?.status === 'previewed' && !!this.summary()?.ready && !this.dirty(),
  );

  private poll: Subscription | null = null;

  constructor() {
    this.loadRecent();
    this.employees
      .options()
      .subscribe({ next: (o) => this.options.set(o), error: () => undefined });
    this.destroyRef.onDestroy(() => this.poll?.unsubscribe());
  }

  private loadRecent(): void {
    this.gateway
      .list()
      .subscribe({ next: (list) => this.recent.set(list), error: () => undefined });
  }

  // ---------------------------------------------------------------- step 1
  /** Checked in the upload box before anything is sent. */
  protected readonly xlsxCheck = uploadProblem;

  protected upload(file: File): void {
    this.chosen.set(file);
    this.busy.set(true);
    this.error.set(null);
    this.gateway.upload(file).subscribe({
      next: (batch) => {
        this.busy.set(false);
        this.chosen.set(null);
        this.track(batch);
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.chosen.set(null);
        this.error.set(apiErrorMessage(err, 'The file could not be uploaded.'));
      },
    });
  }

  protected resume(batch: ImportBatch): void {
    this.error.set(null);
    this.track(batch);
  }

  // ---------------------------------------------------------------- step 2
  protected setMapping(field: string, column: number | null): void {
    this.mapping.update((m) => ({ ...m, [field]: column }));
  }

  protected choiceValue(v: UnknownValue): string | null | undefined {
    return this.choices()[valueKey(v.field, v.text)]?.value;
  }

  protected choiceLabel(v: UnknownValue, unmatched: string): string {
    const value = this.choiceValue(v);
    if (value === undefined) return unmatched;
    if (value === null) return 'Leave empty';
    return this.optionsFor(v.field).find((o) => o.value === value)?.label ?? unmatched;
  }

  protected optionsFor(field: MatchableField) {
    return matchOptions(field, this.options());
  }

  protected isEditing(v: UnknownValue): boolean {
    return this.editing() === valueKey(v.field, v.text);
  }

  protected edit(v: UnknownValue): void {
    this.editing.set(valueKey(v.field, v.text));
  }

  /** undefined = back to what happens by itself. */
  protected choose(v: UnknownValue, value: string | null | undefined): void {
    const key = valueKey(v.field, v.text);
    this.choices.update((all) => {
      const others = Object.entries(all).filter(([k]) => k !== key);
      if (value !== undefined) others.push([key, { field: v.field, text: v.text, value }]);
      return Object.fromEntries(others);
    });
    this.editing.set(null);
  }

  protected expand(field: string): void {
    this.expanded.update((set) => new Set([...set, field]));
  }

  /** Another sheet or heading row has other columns, so the server matches them again. */
  protected reread(change: { sheet?: string; header_row?: number }): void {
    const s = this.summary();
    if (change.sheet !== undefined) this.analyse({ sheet: change.sheet });
    else this.analyse({ sheet: s?.sheet, header_row: change.header_row });
  }

  protected reanalyse(): void {
    const s = this.summary();
    this.analyse({
      sheet: s?.sheet,
      header_row: s?.header_row,
      mapping: this.mapping(),
      choices: Object.values(this.choices()),
    });
  }

  private analyse(options: AnalyseOptions): void {
    const batch = this.batch();
    if (!batch) return;
    this.busy.set(true);
    this.error.set(null);
    this.gateway.analyse(batch.id, options).subscribe({
      next: (b) => {
        this.busy.set(false);
        this.track(b);
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.error.set(apiErrorMessage(err, 'The file could not be analysed.'));
      },
    });
  }

  protected toConfirm(): void {
    this.confirming.set(true);
  }

  protected backToReview(): void {
    this.confirming.set(false);
  }

  // ---------------------------------------------------------------- step 3
  protected start(): void {
    const batch = this.batch();
    if (!batch) return;
    this.busy.set(true);
    this.error.set(null);
    this.gateway
      .confirm(batch.id, {
        create_projects: this.createProjects(),
        create_positions: this.createPositions(),
        create_departments: this.createDepartments(),
      })
      .subscribe({
        next: (b) => {
          this.busy.set(false);
          this.track(b);
        },
        error: (err: unknown) => {
          this.busy.set(false);
          this.error.set(apiErrorMessage(err, 'The import could not be started.'));
        },
      });
  }

  protected downloadErrors(): void {
    const batch = this.batch();
    if (!batch) return;
    this.gateway.errorReport(batch.id).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `import-errors-${batch.id}.xlsx`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      },
      error: (err: unknown) =>
        this.error.set(apiErrorMessage(err, 'Could not download the report.')),
    });
  }

  protected restart(): void {
    this.poll?.unsubscribe();
    this.batch.set(null);
    this.confirming.set(false);
    this.mapping.set({});
    this.choices.set({});
    this.expanded.set(new Set());
    this.error.set(null);
    this.loadRecent();
  }

  // ---------------------------------------------------------------- polling
  private track(batch: ImportBatch): void {
    this.apply(batch);
    this.poll?.unsubscribe();
    if (!isInFlight(batch.status)) return;
    this.poll = timer(POLL_MS, POLL_MS)
      .pipe(
        switchMap(() => this.gateway.get(batch.id)),
        takeWhile((b) => isInFlight(b.status), true),
      )
      .subscribe({
        next: (b) => this.apply(b),
        error: (err: unknown) =>
          this.error.set(
            apiErrorMessage(err, 'Lost contact with the import. Refresh to check on it.'),
          ),
      });
  }

  private apply(batch: ImportBatch): void {
    const before = this.batch();
    this.batch.set(batch);
    if (batch.status === 'previewed' && batch.summary?.mapping) {
      this.mapping.set({ ...batch.summary.mapping });
      this.choices.set(choicesOf(batch.summary));
      this.editing.set(null);
    }
    if (batch.status !== 'previewed') this.confirming.set(false);
    if (before?.status !== batch.status && !isInFlight(batch.status)) this.loadRecent();
  }
}
