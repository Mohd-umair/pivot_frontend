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
import { AuthService } from '../../../core/auth/auth.service';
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
import { ProfileSectionCard } from './profile-section';
import {
  FoldingSection,
  OpenSectionsStore,
  documentsStatus,
  healthStatus,
  missingPartsLabel,
  personalStatus,
  sectionFromQuery,
  sectionsNeedingAction,
  trainingStatus,
} from './profile-sections';
import { HelpButton } from '../../../shared/ui/help/help-button';

/**
 * Employee profile: header card, the summary cards, then foldable sections
 * with a one-line status each (no tabs, no department names). Sections open
 * when this user has something to do there, when the link names them, or
 * when the user opened them before. Buttons follow the API's `abilities`.
 */
@Component({
  selector: 'app-employee-profile-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    HelpButton,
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
    ProfileSectionCard,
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
  private readonly auth = inject(AuthService);
  private readonly remembered = new OpenSectionsStore(
    localStorage,
    this.auth.user()?.id ?? 'anonymous',
  );

  /** Open sections. A folded section renders (and loads) nothing. */
  private readonly openSections = signal<ReadonlySet<FoldingSection>>(new Set());
  /** The employee the open set was worked out for; a reload after a save keeps it. */
  private openFor: string | null = null;

  protected readonly personal = computed(() => this.withEmployee(personalStatus));
  protected readonly training = computed(() => this.withEmployee(trainingStatus));
  protected readonly health = computed(() => this.withEmployee(healthStatus));
  protected readonly documents = computed(() => this.withEmployee(documentsStatus));

  /** Section asked for in the link (`?section=` or a legacy `?tab=`), scrolled to once. */
  private readonly target = toSignal(
    this.route.queryParamMap.pipe(map((q) => sectionFromQuery(q.get('section'), q.get('tab')))),
    { initialValue: null },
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
        this.initSections(e);
      },
      error: (err: unknown) => {
        this.error.set(apiErrorMessage(err, 'Could not load this employee.'));
        this.loading.set(false);
      },
    });
  }

  /** Only the parts this user can see (the medical team never hears about training). */
  protected missingParts(c: ComplianceSummary, e: Employee): string {
    return missingPartsLabel(c, {
      training: e.abilities.hse_view,
      health: e.abilities.medical_view || e.abilities.medical_summary,
    });
  }

  protected isOpen(section: FoldingSection): boolean {
    return this.openSections().has(section);
  }

  /** Open or fold a section, and remember the choice for this user's next profiles. */
  protected toggle(section: FoldingSection): void {
    const next = new Set(this.openSections());
    if (next.has(section)) next.delete(section);
    else next.add(section);
    this.openSections.set(next);
    const kept = new Set(this.remembered.read());
    if (next.has(section)) kept.add(section);
    else kept.delete(section);
    this.remembered.write([...kept]);
  }

  private withEmployee<T>(fn: (e: Employee) => T): T | null {
    const e = this.employee();
    return e ? fn(e) : null;
  }

  /**
   * First load of an employee: open what the user opened before, the first
   * section that needs their action, and the section the link names (scrolled to).
   */
  private initSections(e: Employee): void {
    if (this.openFor === e.id) return;
    this.openFor = e.id;
    const target = this.target();
    const open = new Set<FoldingSection>(this.remembered.read());
    const first = sectionsNeedingAction(e)[0];
    if (first) open.add(first);
    if (target && target !== 'summary') open.add(target);
    this.openSections.set(open);
    if (!target) return;
    afterNextRender(() => document.getElementById(target)?.scrollIntoView({ block: 'start' }), {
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
