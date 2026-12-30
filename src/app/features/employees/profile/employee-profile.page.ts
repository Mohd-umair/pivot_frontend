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

import { defaultPhoto, worksInOffice } from '../../../shared/employee/default-photo';
import { apiErrorMessage } from '../../../shared/http/api-error';
import { displayDate, displayDateTime } from '../../../shared/util/dates';
import { EmployeesGateway } from '../employees.gateway';
import { CONTRACT_LABELS, EMPTY_OPTIONS, Employee, allows } from '../employees.models';
import { Permission } from '../../../core/auth/auth.models';
import { AuthService } from '../../../core/auth/auth.service';
import { ComplianceBadge, EmployeeStatusChip } from '../ui/employee-badges';
import { DeleteEmployeeDialog, DeleteEmployeeDialogData } from '../ui/delete-employee.dialog';
import { TransferDialog, TransferDialogData, TransferDialogResult } from '../ui/transfer.dialog';
import { AssignmentsPanel } from './assignments-panel';
import { ContactsPanel } from './contacts-panel';
import { DocumentsTab } from './documents-tab';
import { HistoryTab } from './history-tab';
import { HseTab } from '../../hse/profile/hse-tab';
import { PpeSection } from '../../hse/profile/ppe.section';
import { HelmetTagCard } from '../../qr/helmet-tag-card';
import { MedicalTab } from '../../medical/profile/medical-tab';
import { ProjectLabelPipe } from '../../../shared/util/project-label';
import {
  FoldingSection,
  HEALTH_VIEW,
  OpenSectionsStore,
  ProfileSection,
  TRAINING_VIEW,
  ageInYears,
  documentsStatus,
  healthStatus,
  isFolding,
  missingParts,
  overallCompliance,
  sectionFromQuery,
  sectionsNeedingAction,
  trainingStatus,
} from './profile-sections';
import { AlertBanner } from '../../../shared/ui/alert-banner';
import { Breadcrumb, Crumb } from '../../../shared/ui/breadcrumb';
import { Card } from '../../../shared/ui/card';
import { Chip } from '../../../shared/ui/chip';
import { EntityHeader, HeaderStat } from '../../../shared/ui/entity-header';
import { Field, FieldGrid } from '../../../shared/ui/field';
import { HelpButton } from '../../../shared/ui/help/help-button';
import { Pill } from '../../../shared/ui/pill';

/**
 * Employee profile, built from the shared UI pieces: header card with a stat
 * strip, a "still to fill in" strip, then the record (left) and at-a-glance
 * cards (right). No tabs, no department names. The lower sections fold and
 * open when this user has something to do there, when the link names them,
 * or when the user opened them before. Parts and buttons follow the API's
 * `permissions` and `abilities` for this worker's project.
 */
@Component({
  selector: 'app-employee-profile-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AlertBanner,
    AssignmentsPanel,
    Breadcrumb,
    Card,
    Chip,
    ComplianceBadge,
    ContactsPanel,
    DocumentsTab,
    EmployeeStatusChip,
    EntityHeader,
    Field,
    FieldGrid,
    HeaderStat,
    HelmetTagCard,
    HelpButton,
    HistoryTab,
    HseTab,
    PpeSection,
    MedicalTab,
    Pill,
    ProjectLabelPipe,
    RouterLink,
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatProgressBarModule,
  ],

  templateUrl: './employee-profile.page.html',
  styleUrl: './employee-profile.page.scss',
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
  protected readonly defaultPhoto = defaultPhoto;
  protected readonly office = worksInOffice;
  protected readonly date = displayDate;
  protected readonly dateTime = displayDateTime;

  /** Any of these permissions on the worker's project. */
  protected can(...keys: Permission[]): boolean {
    const e = this.employee();
    return !!e && allows(e, ...keys);
  }
  protected readonly canTraining = computed(() => this.can(...TRAINING_VIEW));
  /** Full health part, or fitness results only. */
  protected readonly canMedical = computed(() => this.can(...HEALTH_VIEW, 'medical.summary.view'));
  protected readonly canCompliance = computed(() =>
    this.can('safety.inductions.view', 'safety.certificates.view', 'employees.documents.view'),
  );
  private readonly auth = inject(AuthService);
  private readonly remembered = new OpenSectionsStore(
    localStorage,
    this.auth.user()?.id ?? 'anonymous',
  );

  /** Open sections. A folded section renders (and loads) nothing. */
  private readonly openSections = signal<ReadonlySet<FoldingSection>>(new Set());
  /** The employee the open set was worked out for; a reload after a save keeps it. */
  private openFor: string | null = null;

  protected readonly crumbs = computed<Crumb[]>(() => [
    { label: 'Employees', link: '/employees' },
    { label: this.employee()?.full_name ?? 'Employee' },
  ]);
  protected readonly age = computed(() => ageInYears(this.employee()?.date_of_birth ?? null));
  /** Parts still to fill in that this user can see, with the section that holds each. */
  protected readonly missing = computed(() => {
    const c = this.employee()?.compliance;
    return c ? missingParts(c) : [];
  });
  protected readonly overall = computed(() => {
    const c = this.employee()?.compliance;
    return c ? overallCompliance(c) : null;
  });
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
    return (
      this.can('employees.transfers.add') && this.options().projects.some((p) => p.can_transfer_to)
    );
  });
  /** The header's ⋮ menu shows only when it has something in it. */
  protected readonly hasMoreActions = computed(() => {
    const e = this.employee();
    return (
      !!e && (this.canTransfer() || e.abilities.delete || (e.abilities.qr_print && !!e.helmet_tag))
    );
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

  /** From the "still to fill in" strip: open that section and scroll to it. */
  protected goTo(section: ProfileSection): void {
    if (isFolding(section) && !this.isOpen(section)) this.toggle(section);
    afterNextRender(
      () =>
        document.getElementById(section)?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
      { injector: this.injector },
    );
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
    if (target && isFolding(target)) open.add(target);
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
        data: {
          options: this.options(),
          employees: [{ id: e.id, project: e.project ?? null, details: e }],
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
    this.dialog
      .open<DeleteEmployeeDialog, DeleteEmployeeDialogData, boolean>(DeleteEmployeeDialog, {
        data: { employee: e },
      })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((deleted) => {
        if (!deleted) return;
        this.snackBar.open(`${e.full_name} deleted`, undefined, { duration: 3000 });
        void this.router.navigate(['/employees']);
      });
  }
}
