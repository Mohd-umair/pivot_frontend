import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { Router } from '@angular/router';
import { filter } from 'rxjs';

import { HasPermissionDirective } from '../../../core/auth/has-permission.directive';
import { ProjectContextService } from '../../../core/project/project-context.service';
import { Project } from '../../../core/project/project.models';
import { apiErrorMessage } from '../../../shared/http/api-error';
import { CountCard, CountCards } from '../../../shared/ui/count-cards';
import { PageHeader } from '../../../shared/ui/page-header';
import { Pill, Tone } from '../../../shared/ui/pill';
import { Toast } from '../../../shared/ui/toast';
import { displayDate } from '../../../shared/util/dates';
import { isDerivedCode } from '../../../shared/util/project-label';
import { ProjectDialog } from './project.dialog';
import { ProjectsAdminGateway } from './projects-admin.gateway';
import { AdminProject, PROJECT_STATUS_LABEL, PROJECT_TYPE_LABEL } from './projects-admin.models';

const STATUS_TONE: Readonly<Record<Project['status'], Tone>> = {
  active: 'success',
  on_hold: 'warning',
  closed: 'neutral',
};

/**
 * Admin > Projects: every site and department, add one or edit one. The whole
 * list (under a hundred rows) is loaded once and filtered here.
 */
@Component({
  selector: 'app-projects-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    HasPermissionDirective,
    CountCards,
    DecimalPipe,
    FormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressBarModule,
    MatSelectModule,
    PageHeader,
    Pill,
  ],
  templateUrl: './projects.page.html',
  styleUrl: '../admin.scss',
})
export class ProjectsPage {
  private readonly gateway = inject(ProjectsAdminGateway);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(Toast);
  private readonly context = inject(ProjectContextService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly typeLabel = PROJECT_TYPE_LABEL;
  protected readonly statusLabel = PROJECT_STATUS_LABEL;
  protected readonly statusTone = STATUS_TONE;
  protected readonly displayDate = displayDate;
  protected readonly isDerivedCode = isDerivedCode;

  protected readonly projects = signal<readonly AdminProject[] | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);

  protected readonly search = signal('');
  protected readonly type = signal<Project['group'] | null>(null);
  protected readonly status = signal<Project['status'] | null>(null);
  protected readonly hasFilters = computed(() => !!(this.search() || this.type() || this.status()));

  protected readonly rows = computed(() => {
    const words = this.search().toLowerCase().split(/\s+/).filter(Boolean);
    return (this.projects() ?? []).filter((p) => {
      const text = `${p.code} ${p.name}`.toLowerCase();
      return (
        (!this.type() || p.group === this.type()) &&
        (!this.status() || p.status === this.status()) &&
        words.every((w) => text.includes(w))
      );
    });
  });

  protected readonly cards = computed<CountCard[]>(() => {
    const count = (group: Project['group']) =>
      this.projects() ? this.rows().filter((p) => p.group === group).length : null;
    return [
      { label: 'Projects', value: count('project'), icon: 'apartment' },
      { label: 'Departments', value: count('department'), icon: 'corporate_fare' },
    ];
  });

  constructor() {
    this.load();
  }

  protected clearFilters(): void {
    this.search.set('');
    this.type.set(null);
    this.status.set(null);
  }

  /** Only a project of the list at the top of the app can be chosen there. */
  protected inPicker(project: AdminProject): boolean {
    return this.context.projects().some((p) => p.id === project.id);
  }

  /** Opens Project setup (packages, towers, departments) for this project. */
  protected setUp(project: AdminProject): void {
    this.context.select(project.id);
    void this.router.navigate(['/towers']);
  }

  protected edit(project?: AdminProject): void {
    this.dialog
      .open<ProjectDialog, AdminProject | null, AdminProject>(ProjectDialog, {
        data: project ?? null,
      })
      .afterClosed()
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe((saved) => {
        this.toast.success(project ? `${saved.name} saved.` : `${saved.name} added.`);
        // A filter could hide the new row.
        if (!project) this.clearFilters();
        this.load();
        this.context.load(); // the project box in the top bar
      });
  }

  private load(): void {
    this.loading.set(true);
    this.gateway
      .list()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (projects) => {
          this.projects.set(projects);
          this.error.set(null);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.error.set(apiErrorMessage(err, 'Could not load the projects.'));
          this.loading.set(false);
        },
      });
  }
}
