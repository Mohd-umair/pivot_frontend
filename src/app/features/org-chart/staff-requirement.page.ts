import { HttpErrorResponse } from '@angular/common/http';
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
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Router } from '@angular/router';
import { Subscription, filter, of, switchMap } from 'rxjs';

import { AuthService } from '../../core/auth/auth.service';
import { ProjectContextService } from '../../core/project/project-context.service';
import { apiErrorMessage } from '../../shared/http/api-error';
import { Card } from '../../shared/ui/card';
import { confirmAction } from '../../shared/ui/confirm.dialog';
import { PageHeader } from '../../shared/ui/page-header';
import { matchesSearch } from '../../shared/ui/select-search.directive';
import { Toast } from '../../shared/ui/toast';
import { projectLabel } from '../../shared/util/project-label';
import { OrgChartGateway } from './org-chart.gateway';
import { RequirementRow, StaffRequirement } from './org-chart.models';
import { Typed, changesOf, needOf, posts, problemOf, sumOf } from './staff-requirement';

/**
 * How many posts of each designation a project needs (/staff-requirement,
 * org-chart.requirement.view). Saving the numbers makes the chart: a vacant post
 * for each one, placed by the standard structure.
 */
@Component({
  selector: 'app-staff-requirement-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Card,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressBarModule,
    MatSlideToggleModule,
    MatTooltipModule,
    PageHeader,
  ],
  templateUrl: './staff-requirement.page.html',
  styles: `
    .muted {
      color: var(--text-muted);
    }
    .legend {
      margin: 0;
      padding: 0 16px 12px;
      font-size: 13px;
      line-height: 19px;
      color: var(--app-label);
    }
    .legend strong {
      color: var(--mat-sys-on-surface);
    }
    td.need {
      white-space: nowrap;
    }
    td.need input {
      width: 84px;
      height: 34px;
      padding: 0 8px;
      border: 1px solid var(--mat-sys-outline);
      border-radius: 6px;
      background: var(--mat-sys-surface);
      color: inherit;
      font: inherit;
      text-align: right;
    }
    td.need input:focus-visible {
      outline: 2px solid var(--mat-sys-primary);
      outline-offset: 1px;
    }
    td.need input.bad {
      border-color: var(--mat-sys-error);
    }
    .bad-note {
      display: block;
      margin-top: 2px;
      color: var(--mat-sys-error);
      font-size: 12px;
    }
    tr.changed td.need input {
      border-color: var(--mat-sys-primary);
      border-width: 2px;
    }
    td.short {
      color: var(--tone-warning);
      font-weight: 600;
    }
    .foot {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 16px;
      border-top: 1px solid var(--mat-sys-outline-variant);
      /* The list is long: the sum and the button stay in sight. */
      position: sticky;
      bottom: 0;
      border-radius: 0 0 var(--app-card-radius) var(--app-card-radius);
      background: var(--app-card-bg);
    }
    .sum {
      margin: 0;
    }
  `,
})
export class StaffRequirementPage {
  private readonly gateway = inject(OrgChartGateway);
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(Toast);
  private readonly router = inject(Router);
  private readonly context = inject(ProjectContextService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly projectId = this.context.selectedId;
  protected readonly subtitle = computed(() => {
    const p = this.context.selected();
    return `How many posts the project needs${p ? ` · ${projectLabel(p)}` : ''}`;
  });
  protected readonly requirement = signal<StaffRequirement | null>(null);
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  private request?: Subscription;

  protected readonly search = signal('');
  protected readonly onlyNumbers = signal(false);
  /** The numbers typed and not saved yet. */
  protected readonly typed = signal<Typed>({});

  protected readonly rows = computed(() =>
    (this.requirement()?.rows ?? []).filter(
      (row) =>
        matchesSearch(row.title, this.search()) &&
        // A row that was just typed in stays, also when its number is 0 now.
        (!this.onlyNumbers() || row.posts > 0 || row.id in this.typed()),
    ),
  );
  protected readonly changes = computed(() =>
    changesOf(this.requirement()?.rows ?? [], this.typed()),
  );
  protected readonly sum = computed(() => sumOf(this.requirement()?.rows ?? [], this.typed()));
  protected readonly invalid = computed(() => {
    const r = this.requirement();
    return !!r && r.rows.some((row) => problemOf(row, this.typed(), r.most) !== null);
  });

  constructor() {
    toObservable(this.projectId)
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        this.requirement.set(null);
        this.typed.set({});
        this.load();
      });
    this.destroyRef.onDestroy(() => this.request?.unsubscribe());
  }

  protected need(row: RequirementRow): number | null {
    return needOf(row, this.typed());
  }

  protected problem(row: RequirementRow): string | null {
    return problemOf(row, this.typed(), this.requirement()?.most ?? 0);
  }

  /** Vacant posts of the row once the typed number is saved. */
  protected vacant(row: RequirementRow): number {
    return Math.max(0, (this.need(row) ?? row.posts) - row.filled);
  }

  protected type(row: RequirementRow, text: string): void {
    const value = text.trim() === '' ? null : Number(text);
    this.typed.update((typed) => ({
      ...typed,
      [row.id]: value !== null && Number.isFinite(value) ? value : null,
    }));
  }

  protected save(): void {
    const project = this.projectId();
    const needs = this.changes();
    if (!project || needs.length === 0 || this.invalid() || this.saving()) return;
    const takeOff = this.sum().takeOff;
    const sure =
      takeOff === 0
        ? of(true)
        : confirmAction(this.dialog, {
            title: `Take ${posts(takeOff, 'vacant post')} off the chart?`,
            message:
              'Whoever stands under such a post moves to another post of the same designation, or up to the post above it. Posts with a person in them stay.',
            confirmLabel: 'Take off',
            destructive: true,
          });
    sure
      .pipe(
        filter(Boolean),
        switchMap(() => {
          this.saving.set(true);
          this.error.set(null);
          return this.gateway.saveRequirement(project, needs);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: ({ added, removed }) => {
          this.saving.set(false);
          this.typed.set({});
          this.toast.success(
            [
              added > 0 ? `${posts(added)} added to the chart.` : '',
              removed > 0 ? `${posts(removed, 'vacant post')} taken off the chart.` : '',
            ]
              .filter(Boolean)
              .join(' ') || 'Saved.',
          );
          // New posts are best seen on the chart: that is where they get their people.
          if (added > 0 && this.auth.can('org-chart.chart.view', project)) {
            void this.router.navigateByUrl('/org-chart');
          } else {
            this.load();
          }
        },
        error: (err: unknown) => {
          this.saving.set(false);
          this.error.set(saveError(err));
        },
      });
  }

  private load(): void {
    this.request?.unsubscribe();
    this.error.set(null);
    const project = this.projectId();
    this.loading.set(!!project);
    if (!project) return;
    this.request = this.gateway.requirement(project).subscribe({
      next: (requirement) => {
        this.requirement.set(requirement);
        this.loading.set(false);
      },
      error: (err: unknown) => {
        this.error.set(apiErrorMessage(err, 'Could not load the staff requirement.'));
        this.loading.set(false);
      },
    });
  }
}

/** Every designation that could not be saved, not only the first one. */
function saveError(err: unknown): string {
  const needs =
    err instanceof HttpErrorResponse && err.status === 422
      ? (err.error as { errors?: { needs?: unknown } } | null)?.errors?.needs
      : null;
  const all = Array.isArray(needs) ? needs.filter((m): m is string => typeof m === 'string') : [];
  return all.length > 0 ? all.join(' ') : apiErrorMessage(err, 'Could not save the numbers.');
}
