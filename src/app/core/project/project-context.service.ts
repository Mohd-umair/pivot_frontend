import { Injectable, computed, inject, signal } from '@angular/core';

import { ProjectGateway } from './project.gateway';
import { Project } from './project.models';

const STORAGE_KEY = 'ir.selectedProject';

/**
 * The project switcher's state. `selectedId` null = "All my projects".
 * Only the project's public id is remembered (sessionStorage, no personal data).
 */
@Injectable({ providedIn: 'root' })
export class ProjectContextService {
  private readonly gateway = inject(ProjectGateway);

  private readonly projectsState = signal<readonly Project[]>([]);
  private readonly selectedIdState = signal<string | null>(sessionStorage.getItem(STORAGE_KEY));
  readonly loading = signal(false);

  readonly projects = this.projectsState.asReadonly();
  /** The same list for the picker: departments first, then projects. Empty groups are left out. */
  readonly groups = computed(() =>
    [
      { label: 'Departments', items: this.projects().filter((p) => p.group === 'department') },
      { label: 'Projects', items: this.projects().filter((p) => p.group !== 'department') },
    ].filter((g) => g.items.length > 0),
  );
  readonly selectedId = computed(() => {
    const id = this.selectedIdState();
    return id && this.projectsState().some((p) => p.id === id) ? id : null;
  });
  readonly selected = computed(
    () => this.projectsState().find((p) => p.id === this.selectedId()) ?? null,
  );

  load(): void {
    this.loading.set(true);
    this.gateway.list().subscribe({
      next: (projects) => this.projectsState.set(projects),
      error: () => this.projectsState.set([]),
      complete: () => this.loading.set(false),
    });
  }

  select(projectId: string | null): void {
    this.selectedIdState.set(projectId);
    if (projectId) sessionStorage.setItem(STORAGE_KEY, projectId);
    else sessionStorage.removeItem(STORAGE_KEY);
  }

  reset(): void {
    this.projectsState.set([]);
    this.select(null);
  }
}
