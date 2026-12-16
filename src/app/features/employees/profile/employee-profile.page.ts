import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTabsModule } from '@angular/material/tabs';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { catchError, map, of } from 'rxjs';

import { apiErrorMessage } from '../../../shared/http/api-error';
import { confirmAction } from '../../../shared/ui/confirm.dialog';
import { displayDate, displayDateTime } from '../../../shared/util/dates';
import { EmployeesGateway } from '../employees.gateway';
import { CONTRACT_LABELS, ComplianceSummary, EMPTY_OPTIONS, Employee } from '../employees.models';
import { ComplianceBadge, EmployeeStatusChip } from '../ui/employee-badges';
import { TransferDialog, TransferDialogData, TransferDialogResult } from '../ui/transfer.dialog';
import { AssignmentsPanel } from './assignments-panel';
import { ContactsPanel } from './contacts-panel';
import { DocumentsTab } from './documents-tab';
import { HistoryTab } from './history-tab';
import { HseTab } from '../../hse/profile/hse-tab';
import { HelmetTagField } from '../../qr/helmet-tag-field';
import { MedicalTab } from '../../medical/profile/medical-tab';
import { ProjectLabelPipe } from '../../../shared/util/project-label';

export const PROFILE_TABS = ['overview', 'hr', 'hse', 'medical', 'documents', 'history'] as const;
export type ProfileTab = (typeof PROFILE_TABS)[number];

/** Employee profile: header card + tabs. Buttons follow the API's `abilities`. */
@Component({
  selector: 'app-employee-profile-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ProjectLabelPipe,
    RouterLink,
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatProgressBarModule,
    MatTabsModule,
    AssignmentsPanel,
    ComplianceBadge,
    ContactsPanel,
    DocumentsTab,
    EmployeeStatusChip,
    HistoryTab,
    HseTab,
    HelmetTagField,
    MedicalTab,
  ],
  templateUrl: './employee-profile.page.html',
  styleUrls: ['../../admin/admin.scss', './employee-profile.page.scss'],
})
export class EmployeeProfilePage {
  private readonly gateway = inject(EmployeesGateway);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  /** Route param (ULID). */
  readonly id = input.required<string>();

  protected readonly employee = signal<Employee | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly assignmentsVersion = signal(0);

  protected readonly contractLabels = CONTRACT_LABELS;
  protected readonly date = displayDate;
  protected readonly dateTime = displayDateTime;

  /** Full medical part, or fitness results only (decided by the API per project). */
  protected readonly canMedical = computed(() => {
    const a = this.employee()?.abilities;
    return !!a && (a.medical_view || a.medical_summary);
  });
  protected readonly tabs = computed<ProfileTab[]>(() =>
    PROFILE_TABS.filter((t) => t !== 'medical' || this.canMedical()),
  );

  private readonly tabParam = toSignal(
    this.route.queryParamMap.pipe(map((q) => q.get('tab') as ProfileTab | null)),
    { initialValue: null },
  );
  protected readonly tabIndex = computed(() =>
    Math.max(0, this.tabs().indexOf(this.tabParam() ?? 'overview')),
  );

  private readonly options = toSignal(
    this.gateway.options().pipe(catchError(() => of(EMPTY_OPTIONS))),
    { initialValue: EMPTY_OPTIONS },
  );
  protected readonly canTransfer = computed(() => {
    const e = this.employee();
    return !!e && e.abilities.update && this.options().projects.some((p) => p.can_edit);
  });

  constructor() {
    effect(() => this.load(this.id()));
  }

  protected load(id: string = this.id()): void {
    this.loading.set(true);
    this.gateway.get(id).subscribe({
      next: (e) => {
        this.employee.set(e);
        this.error.set(null);
        this.loading.set(false);
      },
      error: (err: unknown) => {
        this.error.set(apiErrorMessage(err, 'Could not load this employee.'));
        this.loading.set(false);
      },
    });
  }

  protected missingParts(c: ComplianceSummary): string {
    const parts = [c.missing_hr && 'HR', c.missing_hse && 'HSE', c.missing_medical && 'Medical'];
    return parts.filter((p): p is string => !!p).join(', ') || 'None';
  }

  protected selectTab(index: number): void {
    const tab = this.tabs()[index] ?? 'overview';
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab: tab === 'overview' ? null : tab },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected transfer(): void {
    const e = this.employee();
    if (!e) return;
    this.dialog
      .open<TransferDialog, TransferDialogData, TransferDialogResult>(TransferDialog, {
        width: '480px',
        data: {
          options: this.options(),
          employees: [{ id: e.id, label: e.full_name, projectId: e.project?.id ?? null }],
        },
      })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((result) => {
        if (!result) return;
        this.snackBar.open('Transfer saved', undefined, { duration: 3000 });
        this.assignmentsVersion.update((v) => v + 1);
        this.load();
      });
  }

  protected remove(): void {
    const e = this.employee();
    if (!e) return;
    confirmAction(this.dialog, {
      title: 'Delete employee?',
      message: `${e.full_name} (${e.employee_no}) will be removed from lists. The record is kept for audit and can be restored by a re-import.`,
      confirmLabel: 'Delete',
      destructive: true,
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((ok) => {
        if (!ok) return;
        this.gateway.remove(e.id).subscribe({
          next: () => {
            this.snackBar.open(`${e.full_name} deleted`, undefined, { duration: 3000 });
            void this.router.navigate(['/employees']);
          },
          error: (err: unknown) => this.error.set(apiErrorMessage(err)),
        });
      });
  }
}
