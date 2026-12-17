import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Injector,
  afterNextRender,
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

/** The profile's sections, top to bottom. Each is an element id on the page. */
export const PROFILE_SECTIONS = [
  'summary',
  'personal',
  'training',
  'health',
  'documents',
  'history',
] as const;
export type ProfileSection = (typeof PROFILE_SECTIONS)[number];

/** Old `?tab=` values (from when the profile had tabs), so saved links still work. */
const LEGACY_TABS: Readonly<Record<string, ProfileSection>> = {
  overview: 'summary',
  hr: 'personal',
  hse: 'training',
  medical: 'health',
  documents: 'documents',
  history: 'history',
};

/** Reads `?section=` (or a legacy `?tab=`) into a known section, else null. */
export function sectionFromQuery(
  section: string | null,
  tab: string | null,
): ProfileSection | null {
  if (section && (PROFILE_SECTIONS as readonly string[]).includes(section)) {
    return section as ProfileSection;
  }
  return (tab && LEGACY_TABS[tab]) || null;
}

/**
 * Employee profile: header card, then every section on one page (no tabs, no
 * department names). Buttons follow the API's `abilities`.
 */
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
  private readonly injector = inject(Injector);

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
  /** Change history loads only when opened. */
  protected readonly showHistory = signal(false);

  /** Section asked for in the link (`?section=` or a legacy `?tab=`), scrolled to once. */
  private readonly target = toSignal(
    this.route.queryParamMap.pipe(map((q) => sectionFromQuery(q.get('section'), q.get('tab')))),
    { initialValue: null },
  );
  private scrolledFor: string | null = null;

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
        this.scrollToTarget(id);
      },
      error: (err: unknown) => {
        this.error.set(apiErrorMessage(err, 'Could not load this employee.'));
        this.loading.set(false);
      },
    });
  }

  protected missingParts(c: ComplianceSummary): string {
    return missingPartsLabel(c);
  }

  /** On the first load of an employee, jump to the section the link named. */
  private scrollToTarget(id: string): void {
    const section = this.target();
    if (!section || this.scrolledFor === id) return;
    this.scrolledFor = id;
    if (section === 'history') this.showHistory.set(true);
    afterNextRender(() => document.getElementById(section)?.scrollIntoView({ block: 'start' }), {
      injector: this.injector,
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

/** Plain names of the parts of the record still to fill in, or 'None'. */
export function missingPartsLabel(c: ComplianceSummary): string {
  const parts = [
    c.missing_hr && 'Personal details',
    c.missing_hse && 'Induction & training',
    c.missing_medical && 'Health',
  ];
  return parts.filter((p): p is string => !!p).join(', ') || 'None';
}
