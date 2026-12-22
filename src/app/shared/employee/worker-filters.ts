import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  model,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { debounceTime } from 'rxjs';

import { ProjectLabelPipe } from '../util/project-label';

/** What the filter row holds; the API does the filtering, over every page. */
export interface WorkerFilterValue {
  readonly employee_no: string;
  readonly name: string;
  /** Position ids; empty = every position. */
  readonly position: readonly string[];
  /** Project id; null = every project the user can see. */
  readonly project: string | null;
}

export const NO_WORKER_FILTERS: WorkerFilterValue = {
  employee_no: '',
  name: '',
  position: [],
  project: null,
};

/** The dropdown choices, as the API returns them for the signed-in user. */
export interface WorkerFilterOptions {
  readonly projects: readonly {
    readonly id: string;
    readonly code: string;
    readonly name: string;
  }[];
  readonly positions: readonly { readonly id: string; readonly title: string }[];
}

export const EMPTY_WORKER_FILTER_OPTIONS: WorkerFilterOptions = { projects: [], positions: [] };

export function hasWorkerFilters(f: WorkerFilterValue): boolean {
  return !!f.employee_no.trim() || !!f.name.trim() || f.position.length > 0 || !!f.project;
}

/**
 * Filter row for lists of workers: employee no, name, position and project.
 * Typed text is passed on after a short pause; the dropdowns at once.
 */
@Component({
  selector: 'app-worker-filters',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    ProjectLabelPipe,
  ],
  host: { role: 'search', 'aria-label': 'Filter workers' },
  template: `
    <mat-form-field subscriptSizing="dynamic">
      <mat-label>Employee no</mat-label>
      <input
        matInput
        autocomplete="off"
        maxlength="50"
        [value]="employeeNo()"
        (input)="employeeNo.set($any($event.target).value)"
      />
    </mat-form-field>
    <mat-form-field class="wide" subscriptSizing="dynamic">
      <mat-label>Name</mat-label>
      <input
        matInput
        autocomplete="off"
        maxlength="100"
        [value]="name()"
        (input)="name.set($any($event.target).value)"
      />
    </mat-form-field>
    <mat-form-field class="wide" subscriptSizing="dynamic">
      <mat-label>Position</mat-label>
      <mat-select
        multiple
        [value]="value().position"
        (selectionChange)="patch({ position: $event.value })"
      >
        @for (p of options().positions; track p.id) {
          <mat-option [value]="p.id">{{ p.title }}</mat-option>
        }
      </mat-select>
    </mat-form-field>
    <mat-form-field class="wide" subscriptSizing="dynamic">
      <mat-label>Project</mat-label>
      <mat-select [value]="value().project" (selectionChange)="patch({ project: $event.value })">
        <mat-option [value]="null">All projects</mat-option>
        @for (p of options().projects; track p.id) {
          <mat-option [value]="p.id">{{ p | projectLabel }}</mat-option>
        }
      </mat-select>
    </mat-form-field>
    @if (active()) {
      <button mat-button type="button" (click)="clear()">
        <mat-icon>filter_alt_off</mat-icon>
        Clear filters
      </button>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 12px;
      margin-bottom: 16px;
    }
    mat-form-field {
      flex: 0 1 160px;
      min-width: 140px;
      --mat-form-field-container-height: 40px;
      --mat-form-field-container-vertical-padding: 8px;
    }
    mat-form-field.wide {
      flex: 0 1 240px;
      min-width: 200px;
    }
    @media (max-width: 600px) {
      mat-form-field,
      mat-form-field.wide {
        flex: 1 1 100%;
      }
    }
  `,
})
export class WorkerFilters {
  readonly options = input<WorkerFilterOptions>(EMPTY_WORKER_FILTER_OPTIONS);
  readonly value = model<WorkerFilterValue>(NO_WORKER_FILTERS);

  // Text as typed. It follows `value` only when that text itself changes there.
  private readonly savedNo = computed(() => this.value().employee_no);
  private readonly savedName = computed(() => this.value().name);
  protected readonly employeeNo = linkedSignal(() => this.savedNo());
  protected readonly name = linkedSignal(() => this.savedName());
  private readonly typed = computed(() => ({ employee_no: this.employeeNo(), name: this.name() }));

  protected readonly active = computed(() =>
    hasWorkerFilters({ ...this.value(), ...this.typed() }),
  );

  constructor() {
    toObservable(this.typed)
      .pipe(debounceTime(300), takeUntilDestroyed())
      .subscribe(() => {
        const { employee_no, name } = this.typed();
        const now = this.value();
        if (employee_no !== now.employee_no || name !== now.name) this.patch({});
      });
  }

  /** Any change also takes the text typed so far, so nothing loads twice. */
  protected patch(change: Partial<WorkerFilterValue>): void {
    this.value.set({ ...this.value(), ...this.typed(), ...change });
  }

  protected clear(): void {
    this.employeeNo.set('');
    this.name.set('');
    this.value.set(NO_WORKER_FILTERS);
  }
}
