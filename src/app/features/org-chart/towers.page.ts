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
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { Subscription, filter, switchMap } from 'rxjs';

import { HasPermissionDirective } from '../../core/auth/has-permission.directive';
import { ProjectContextService } from '../../core/project/project-context.service';
import { apiErrorMessage } from '../../shared/http/api-error';
import { Card } from '../../shared/ui/card';
import { confirmAction } from '../../shared/ui/confirm.dialog';
import { PageHeader } from '../../shared/ui/page-header';
import { Pill } from '../../shared/ui/pill';
import { Toast } from '../../shared/ui/toast';
import { projectLabel } from '../../shared/util/project-label';
import { WorkAreasCard } from '../manpower/work-areas.card';
import { ChartPartDialog, ChartPartDialogData } from './chart-part.dialog';
import { OrgChartGateway, PartKind } from './org-chart.gateway';
import {
  ChartSetup,
  Counted,
  Package,
  SECTION_COLOURS,
  SECTION_ROWS,
  Section,
  Tower,
} from './org-chart.models';

const WORDS: Readonly<Record<PartKind, string>> = {
  packages: 'package',
  towers: 'tower',
  sections: 'department',
};

/** Packages, towers, departments and work areas of a project (/towers, org-chart.towers.view). */
@Component({
  selector: 'app-towers-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Card,
    HasPermissionDirective,
    MatButtonModule,
    MatIconModule,
    MatProgressBarModule,
    PageHeader,
    Pill,
    WorkAreasCard,
  ],
  templateUrl: './towers.page.html',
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
  `,
})
export class TowersPage {
  private readonly gateway = inject(OrgChartGateway);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(Toast);
  private readonly context = inject(ProjectContextService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly projectId = this.context.selectedId;
  protected readonly project = this.context.selected;
  protected readonly subtitle = computed(() => {
    const p = this.context.selected();
    return `The packages, towers, departments and work areas of a project${p ? ` · ${projectLabel(p)}` : ''}`;
  });
  protected readonly setup = signal<ChartSetup | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  private request?: Subscription;

  constructor() {
    toObservable(this.projectId)
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        this.setup.set(null);
        this.load();
      });
    this.destroyRef.onDestroy(() => this.request?.unsubscribe());
  }

  protected colour(section: Section): string {
    return SECTION_COLOURS.find((c) => c.value === section.colour)?.label ?? section.colour;
  }

  protected row(section: Section): string {
    return SECTION_ROWS.find((r) => r.value === section.row)?.label ?? section.row;
  }

  /** The names of the towers that are part of the package. */
  protected towersOf(id: string): string {
    return (this.setup()?.towers ?? [])
      .filter((t) => t.package === id)
      .map((t) => t.name)
      .join(', ');
  }

  protected packageOf(tower: Tower): string | undefined {
    return this.setup()?.packages.find((p) => p.id === tower.package)?.name;
  }

  protected edit(kind: PartKind, part: Package | Tower | Section | null = null): void {
    const project = this.projectId();
    const setup = this.setup();
    if (!project || !setup) return;
    this.dialog
      .open<ChartPartDialog, ChartPartDialogData, string>(ChartPartDialog, {
        data: { kind, project, part, packages: setup.packages, towers: setup.towers },
      })
      .afterClosed()
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe((name) => {
        this.toast.success(`${name} ${part ? 'saved' : 'added'}.`);
        this.load();
      });
  }

  protected remove(kind: PartKind, part: Counted<Package | Tower | Section>): void {
    const word = WORDS[kind];
    confirmAction(this.dialog, {
      title: `Delete this ${word}?`,
      message: `${part.name} is removed from this project.`,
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
        this.error.set(apiErrorMessage(err, 'Could not load the project setup.'));
        this.loading.set(false);
      },
    });
  }
}
