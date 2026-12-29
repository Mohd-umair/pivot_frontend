import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ComponentType } from '@angular/cdk/portal';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { forkJoin, of } from 'rxjs';

import { Permission } from '../../../core/auth/auth.models';
import { FileCell } from '../../../shared/files/file-cell';
import { apiErrorMessage } from '../../../shared/http/api-error';
import { Card } from '../../../shared/ui/card';
import { confirmAction } from '../../../shared/ui/confirm.dialog';
import { Pill } from '../../../shared/ui/pill';
import { displayDate } from '../../../shared/util/dates';
import { Employee, allows } from '../../employees/employees.models';
import { MedicalGateway, MedicalKind } from '../medical.gateway';
import {
  DISEASE_CATEGORY_LABELS,
  Disease,
  HealthRegister,
  MedicalSummary,
  SCREENING_TYPES,
  SCREENING_TYPE_LABELS,
  Screening,
} from '../medical.models';
import { HEALTH_VIEW } from '../../employees/profile/profile-sections';
import { ScreeningResultPill } from '../ui/screening-result';
import { DiseaseDialog, HealthRegisterDialog, ScreeningDialog } from './medical-dialogs';

/**
 * The health part of the profile: screenings, diseases and the health register,
 * each with its own view permission (each read is logged by the API). With only
 * medical.summary.view: the latest fitness result per screening type, nothing more.
 * Each button follows its own permission; the API checks it again.
 */
@Component({
  selector: 'app-medical-tab',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Card,
    Pill,
    MatButtonModule,
    MatIconModule,
    MatProgressBarModule,
    MatTooltipModule,
    FileCell,
    ScreeningResultPill,
  ],
  templateUrl: './medical-tab.html',
  styleUrls: ['../../admin/admin.scss', '../../hse/profile/hse-section.scss', './medical-tab.scss'],
})
export class MedicalTab {
  private readonly gateway = inject(MedicalGateway);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);

  readonly employee = input.required<Employee>();
  /** After a change, so the profile refreshes its compliance badges. */
  readonly changed = output();

  protected readonly date = displayDate;
  protected readonly typeLabels = SCREENING_TYPE_LABELS;
  protected readonly types = SCREENING_TYPES;
  protected readonly categories = DISEASE_CATEGORY_LABELS;

  /** Sees any of the confidential records, not only the fitness results. */
  protected readonly full = computed(() => this.can(...HEALTH_VIEW));
  protected readonly readOnly = computed(() => !this.can(...CHANGES));

  protected readonly screenings = signal<readonly Screening[]>([]);
  protected readonly diseases = signal<readonly Disease[]>([]);
  protected readonly register = signal<HealthRegister | null>(null);
  private readonly summaryOnly = signal<MedicalSummary | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);

  /** Latest screening per type: from the full list, or the summary endpoint. */
  protected readonly latest = computed<MedicalSummary>(() => {
    if (!this.can('medical.screenings.view')) return this.summaryOnly() ?? EMPTY_SUMMARY;
    const out: Record<string, Screening | null> = {};
    for (const t of SCREENING_TYPES) {
      out[t] = this.screenings().find((s) => s.screening_type === t) ?? null; // newest first
    }
    return out as MedicalSummary;
  });

  constructor() {
    // Reload only when the worker changes, not when the parent refreshes the same record.
    const employeeId = computed(() => this.employee().id);
    effect(() => {
      const id = employeeId();
      untracked(() => this.load(id));
    });
  }

  protected can(...keys: Permission[]): boolean {
    return allows(this.employee(), ...keys);
  }

  protected load(id: string = this.employee().id): void {
    this.loading.set(true);
    // Only what the user may see: each read of a confidential record is logged.
    const screenings = this.can('medical.screenings.view');
    forkJoin({
      summary:
        !screenings && this.can('medical.summary.view') ? this.gateway.summary(id) : of(null),
      screenings: screenings ? this.gateway.records(id, 'screenings') : of([]),
      diseases: this.can('medical.diseases.view') ? this.gateway.records(id, 'diseases') : of([]),
      register: this.can('medical.register.view') ? this.gateway.healthRegister(id) : of(null),
    }).subscribe({
      next: (r) =>
        this.done(() => {
          this.summaryOnly.set(r.summary);
          this.screenings.set(r.screenings);
          this.diseases.set(r.diseases);
          this.register.set(r.register);
        }),
      error: (err: unknown) => this.failed(err),
    });
  }

  /** The employee, for a popup's data. */
  private who() {
    return { employeeId: this.employee().id, employee: this.employee() };
  }

  protected addScreening(): void {
    this.open(ScreeningDialog, this.who());
  }
  protected editScreening(record: Screening): void {
    this.open(ScreeningDialog, { ...this.who(), record });
  }
  protected addDisease(): void {
    this.open(DiseaseDialog, this.who());
  }
  protected editDisease(record: Disease): void {
    this.open(DiseaseDialog, { ...this.who(), record });
  }
  protected editRegister(): void {
    this.open(HealthRegisterDialog, { ...this.who(), record: this.register() });
  }

  protected remove(kind: MedicalKind, id: string, what: string): void {
    confirmAction(this.dialog, {
      title: `Delete this ${kind === 'screenings' ? 'screening' : 'disease'}?`,
      message: `${what} will be removed from this worker's medical record. It is kept in the audit log.`,
      confirmLabel: 'Delete',
      destructive: true,
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((ok) => {
        if (!ok) return;
        this.gateway.removeRecord(this.employee().id, kind, id).subscribe({
          next: () => this.afterChange(),
          error: (err: unknown) => this.error.set(apiErrorMessage(err)),
        });
      });
  }

  protected afterChange(): void {
    this.error.set(null);
    this.load();
    this.changed.emit();
  }

  private open<D>(component: ComponentType<unknown>, data: D): void {
    this.dialog
      .open(component, { data })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((saved) => {
        if (saved) this.afterChange();
      });
  }

  private done(apply: () => void): void {
    apply();
    this.error.set(null);
    this.loading.set(false);
  }

  private failed(err: unknown): void {
    this.error.set(apiErrorMessage(err, 'Could not load the medical record.'));
    this.loading.set(false);
  }
}

/** Any of these gives at least one button in this part. */
const CHANGES: readonly Permission[] = [
  'medical.screenings.add',
  'medical.screenings.edit',
  'medical.screenings.delete',
  'medical.diseases.add',
  'medical.diseases.edit',
  'medical.diseases.delete',
  'medical.register.edit',
];

const EMPTY_SUMMARY: MedicalSummary = {
  pre_employment: null,
  post_induction: null,
  site_surveillance: null,
};
