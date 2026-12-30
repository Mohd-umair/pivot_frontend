import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatTooltipModule } from '@angular/material/tooltip';
import { filter } from 'rxjs';

import { AuthService } from '../../core/auth/auth.service';
import { apiErrorMessage } from '../../shared/http/api-error';
import { Card } from '../../shared/ui/card';
import { PageHeader } from '../../shared/ui/page-header';
import { Pill } from '../../shared/ui/pill';
import { matchesSearch } from '../../shared/ui/select-search.directive';
import { Toast } from '../../shared/ui/toast';
import { OrgChartGateway } from './org-chart.gateway';
import { Designation } from './org-chart.models';
import { WorksUnderDialog, WorksUnderDialogData } from './works-under.dialog';

/** More rows than this are not drawn: the search box finds the rest. */
const MAX_ROWS = 50;

type Show = 'auto' | 'always' | 'never';

/**
 * The same for the charts of all projects: which designations they show, and under
 * which designation each one normally works (/standard-structure, org-chart.designations.view).
 */
@Component({
  selector: 'app-standard-structure-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Card,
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
  templateUrl: './standard-structure.page.html',
  styles: `
    app-card {
      overflow: hidden; /* the last row keeps to the round corners */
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
export class StandardStructurePage {
  private readonly gateway = inject(OrgChartGateway);
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(Toast);
  private readonly destroyRef = inject(DestroyRef);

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
    this.loadDesignations();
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
