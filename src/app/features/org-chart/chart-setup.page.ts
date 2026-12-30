import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Subscription, filter, switchMap } from 'rxjs';

import { AuthService } from '../../core/auth/auth.service';
import { HasPermissionDirective } from '../../core/auth/has-permission.directive';
import { ProjectContextService } from '../../core/project/project-context.service';
import { apiErrorMessage } from '../../shared/http/api-error';
import { Card } from '../../shared/ui/card';
import { confirmAction } from '../../shared/ui/confirm.dialog';
import { PageHeader } from '../../shared/ui/page-header';
import { Pill } from '../../shared/ui/pill';
import { matchesSearch } from '../../shared/ui/select-search.directive';
import { Toast } from '../../shared/ui/toast';
import { projectLabel } from '../../shared/util/project-label';
import { ChartPartDialog, ChartPartDialogData } from './chart-part.dialog';
import { OrgChartGateway, PartKind } from './org-chart.gateway';
import { WorksUnderDialog, WorksUnderDialogData } from './works-under.dialog';
import {
  ChartSetup,
  Counted,
  Designation,
  SECTION_COLOURS,
  SECTION_ROWS,
  Section,
  Tower,
} from './org-chart.models';

/** More rows than this are not drawn: the search box finds the rest. */
const MAX_ROWS = 50;

type Show = 'auto' | 'always' | 'never';

/** Towers and sections of a project, and the designations on all charts (/chart-setup, org-chart.towers.view). */
@Component({
  selector: 'app-chart-setup-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Card,
    HasPermissionDirective,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressBarModule,
    MatSelectModule,
    MatSlideToggleModule,
    MatTooltipModule,
    PageHeader,
    Pill,
  ],
  templateUrl: './chart-setup.page.html',
  styles: `
    app-card {
      margin-bottom: 16px;
      overflow: hidden; /* the last row keeps to the round corners */
    }
    .swatch {
      display: inline-block;
      width: 12px;
      height: 12px;
      margin-right: 8px;
      border-radius: 4px;
      vertical-align: -1px;
    }
    .swatch[data-tone='blue'] {
      background: #1d4ed8;
    }
    .swatch[data-tone='teal'] {
      background: #0f766e;
    }
    .swatch[data-tone='amber'] {
      background: #b7791f;
    }
    .swatch[data-tone='purple'] {
      background: #6d28d9;
    }
    .swatch[data-tone='rose'] {
      background: #be185d;
    }
    .swatch[data-tone='slate'] {
      background: #475569;
    }
    .show {
      width: 180px;
    }
    .note {
      margin: 0;
      padding: 0 16px 12px;
      color: var(--text-muted);
    }
    .muted {
      color: var(--text-muted);
    }
    app-pill {
      margin-left: 6px;
    }
  `,
})
export class ChartSetupPage {
  private readonly gateway = inject(OrgChartGateway);
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(Toast);
  private readonly context = inject(ProjectContextService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly projectId = this.context.selectedId;
  protected readonly subtitle = computed(() => {
    const p = this.context.selected();
    return `Towers and sections of a project${p ? ` · ${projectLabel(p)}` : ''}`;
  });
  protected readonly setup = signal<ChartSetup | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  private request?: Subscription;

  protected readonly seesDesignations = this.auth.canCompanyWide('org-chart.designations.view');
  protected readonly editsDesignations = this.auth.canCompanyWide('org-chart.designations.edit');
  protected readonly designations = signal<readonly Designation[] | null>(null);
  protected readonly search = signal('');
  protected readonly draftsOnly = signal(false);
  protected readonly drafting = signal(false);
  /** How many lines of the structure the app filled in and nobody checked yet. */
  protected readonly drafts = computed(
    () => (this.designations() ?? []).filter((d) => d.works_under_source === 'draft').length,
  );
  private readonly matching = computed(() =>
    (this.designations() ?? []).filter(
      (d) =>
        matchesSearch(d.title, this.search()) &&
        (!this.draftsOnly() || d.works_under_source === 'draft'),
    ),
  );
  protected readonly rows = computed(() => this.matching().slice(0, MAX_ROWS));
  protected readonly more = computed(() => this.matching().length - this.rows().length);

  constructor() {
    toObservable(this.projectId)
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        this.setup.set(null);
        this.load();
      });
    this.destroyRef.onDestroy(() => this.request?.unsubscribe());
    if (this.seesDesignations) this.loadDesignations();
  }

  protected colour(section: Section): string {
    return SECTION_COLOURS.find((c) => c.value === section.colour)?.label ?? section.colour;
  }

  protected row(section: Section): string {
    return SECTION_ROWS.find((r) => r.value === section.row)?.label ?? section.row;
  }

  protected edit(kind: PartKind, part: Tower | Section | null = null): void {
    const project = this.projectId();
    if (!project) return;
    this.dialog
      .open<ChartPartDialog, ChartPartDialogData, string>(ChartPartDialog, {
        data: { kind, project, part },
      })
      .afterClosed()
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe((name) => {
        this.toast.success(`${name} ${part ? 'saved' : 'added'}.`);
        this.load();
      });
  }

  protected remove(kind: PartKind, part: Counted<Tower | Section>): void {
    const word = kind === 'towers' ? 'tower' : 'section';
    confirmAction(this.dialog, {
      title: `Delete this ${word}?`,
      message: `${part.name} is removed from the chart of this project.`,
      confirmLabel: 'Delete',
      destructive: true,
    })
      .pipe(
        filter(Boolean),
        switchMap(() => this.gateway.deletePart(kind, part.id)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.toast.success(`${part.name} deleted.`);
          this.load();
        },
        error: (err: unknown) =>
          this.toast.error(apiErrorMessage(err, `Could not delete the ${word}.`)),
      });
  }

  protected showValue(show: boolean | null): Show {
    return show === null ? 'auto' : show ? 'always' : 'never';
  }

  protected show(designation: Designation, show: Show): void {
    this.gateway
      .showDesignation(designation.id, show === 'auto' ? null : show === 'always')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.toast.success(`${designation.title} saved.`);
          this.loadDesignations(); // the numbers change with it
        },
        error: (err: unknown) => {
          this.toast.error(apiErrorMessage(err, 'Could not save the designation.'));
          this.loadDesignations();
        },
      });
  }

  /** Fills in the standard structure where nobody chose yet. */
  protected draft(): void {
    this.drafting.set(true);
    this.gateway
      .draftStructure()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (filled) => {
          this.drafting.set(false);
          this.toast.success(
            filled === 0
              ? 'Nothing new to fill in.'
              : `${filled} ${filled === 1 ? 'designation' : 'designations'} filled in as a draft. Check each one.`,
          );
          if (filled > 0) this.draftsOnly.set(true);
          this.loadDesignations();
        },
        error: (err: unknown) => {
          this.drafting.set(false);
          this.toast.error(apiErrorMessage(err, 'Could not fill in the draft.'));
        },
      });
  }

  /** The draft of this line is right. */
  protected confirm(designation: Designation): void {
    this.gateway
      .worksUnder(designation.id, designation.works_under?.id ?? null)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.loadDesignations(),
        error: (err: unknown) =>
          this.toast.error(apiErrorMessage(err, 'Could not save the designation.')),
      });
  }

  protected worksUnder(designation: Designation): void {
    this.dialog
      .open<WorksUnderDialog, WorksUnderDialogData, boolean>(WorksUnderDialog, {
        data: {
          designation,
          options: [...(this.designations() ?? [])].sort((a, b) => a.title.localeCompare(b.title)),
        },
      })
      .afterClosed()
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.toast.success(`${designation.title} saved.`);
        this.loadDesignations();
      });
  }

  private load(): void {
    this.request?.unsubscribe();
    this.error.set(null);
    const project = this.projectId();
    this.loading.set(!!project);
    if (!project) return;
    this.request = this.gateway.setup(project).subscribe({
      next: (setup) => {
        this.setup.set(setup);
        this.loading.set(false);
      },
      error: (err: unknown) => {
        this.error.set(apiErrorMessage(err, 'Could not load the towers.'));
        this.loading.set(false);
      },
    });
  }

  private loadDesignations(): void {
    this.gateway
      .designations()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (list) => this.designations.set(list),
        error: (err: unknown) =>
          this.toast.error(apiErrorMessage(err, 'Could not load the designations.')),
      });
  }
}
