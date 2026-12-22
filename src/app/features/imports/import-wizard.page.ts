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
import { ImportBatch, ImportsGateway } from './imports.gateway';
import {
  MAX_UPLOAD_MB,
  WizardStep,
  isInFlight,
  mappingChanged,
  stepFor,
  uploadProblem,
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
    () => this.batch()?.status === 'previewed' && !!this.summary()?.ready && !this.dirtyMapping(),
  );

  private poll: Subscription | null = null;

  constructor() {
    this.loadRecent();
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

  protected reanalyse(): void {
    const batch = this.batch();
    if (!batch) return;
    this.busy.set(true);
    this.error.set(null);
    this.gateway.analyse(batch.id, this.mapping()).subscribe({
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
    }
    if (batch.status !== 'previewed') this.confirming.set(false);
    if (before?.status !== batch.status && !isInFlight(batch.status)) this.loadRecent();
  }
}
