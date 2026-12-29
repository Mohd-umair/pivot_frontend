import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { ActivatedRoute, Router } from '@angular/router';

import { apiErrorMessage } from '../../../shared/http/api-error';
import { PageHeader } from '../../../shared/ui/page-header';
import { Toast } from '../../../shared/ui/toast';
import { EmployeesGateway } from '../../employees/employees.gateway';
import { Employee, allows } from '../../employees/employees.models';
import { PpeSection } from '../../hse/profile/ppe.section';
import { PpeGateway } from '../ppe.gateway';
import { PpeBulkIssueResult, PpeHeldCount, PpeWorkerItem } from '../ppe.models';
import { PpeGiveForm, STEP } from './ppe-give-form';
import { PpeGivenList } from './ppe-given-list';
import { PpeWorkerPicker } from './ppe-worker-picker';

/** "PPE saved for 18 workers. 2 were skipped: ..." */
export function savedText(
  result: Pick<PpeBulkIssueResult, 'workers' | 'skipped'>,
  name?: string,
): string {
  const { workers, skipped } = result;
  const who = workers === 1 ? (name ?? '1 worker') : `${workers} workers`;
  if (skipped === 0) return `PPE saved for ${who}.`;
  return `PPE saved for ${who}. ${skipped} ${skipped === 1 ? 'was' : 'were'} skipped: still valid.`;
}

/**
 * Issue PPE (/ppe/issue, ppe.given.add): a wizard with three steps,
 * 1 tick one or many workers, 2 tick the items to give, 3 reason and Save. The
 * wizard is PpeGiveForm; this page keeps the ticked workers and loads what they
 * already have. With exactly one worker ticked, their PPE history is below
 * step 1. ?employee=<id> opens step 2 for that worker. After a save the wizard
 * gives way to the list of what was given to whom, until Issue more PPE.
 */
@Component({
  selector: 'app-ppe-issue-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule, PageHeader, PpeGiveForm, PpeGivenList, PpeSection, PpeWorkerPicker],
  template: `
    <app-page-header title="Issue PPE" subtitle="Tick the workers, tick the items, then save." />

    @if (error(); as message) {
      <div class="error-banner" role="alert">
        <mat-icon aria-hidden="true">error</mat-icon>
        {{ message }}
      </div>
    }

    @if (result(); as given) {
      <app-ppe-given-list [result]="given" (again)="result.set(null)" />
    }

    <!-- Hidden, not removed: the worker filters stay for the next issue. -->
    <app-ppe-give-form
      [hidden]="result() !== null"
      [workers]="workers()"
      [employee]="employee()"
      [status]="status()"
      [counts]="counts()"
      [(step)]="step"
      (saved)="afterGive($event)"
    >
      <app-ppe-worker-picker [(selected)]="selected" [employee]="employee()" />
    </app-ppe-give-form>

    @if (step() === 0 && !result()) {
      @if (employee(); as e) {
        <app-ppe-section class="part" [employee]="e" (changed)="loadStatus(e.id)" />
      }
    }
  `,
  styles: `
    [hidden] {
      display: none;
    }
    .part {
      display: block;
      margin-top: 16px;
    }
  `,
})
export class PpeIssuePage {
  private readonly employees = inject(EmployeesGateway);
  private readonly ppe = inject(PpeGateway);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly toast = inject(Toast);

  /** A link with a worker in it (Expiring PPE > Give PPE) starts at the items. */
  private readonly linked = this.route.snapshot.queryParamMap.get('employee');
  protected readonly step = signal<number>(this.linked ? STEP.items : STEP.worker);
  protected readonly selected = signal<ReadonlySet<string>>(
    new Set(this.linked ? [this.linked] : []),
  );
  protected readonly workers = computed(() => [...this.selected()]);
  private readonly only = computed(() => (this.workers().length === 1 ? this.workers()[0] : null));

  protected readonly employee = signal<Employee | null>(null);
  protected readonly status = signal<readonly PpeWorkerItem[]>([]);
  protected readonly counts = signal<readonly PpeHeldCount[]>([]);
  protected readonly error = signal<string | null>(null);
  /** The last save, shown until Issue more PPE. */
  protected readonly result = signal<PpeBulkIssueResult | null>(null);

  constructor() {
    // Exactly one worker: their details and what they have, item by item.
    effect((onCleanup) => {
      const id = this.only();
      untracked(() => {
        this.employee.set(null);
        this.status.set([]);
        if (id) this.error.set(null); // a worker taken off the list keeps the reason on screen
      });
      if (!id) return;
      const sub = this.employees.get(id).subscribe({
        next: (e) => {
          if (!allows(e, 'ppe.given.add')) {
            this.selected.set(new Set());
            this.step.set(STEP.worker);
            this.error.set(`You cannot give PPE to ${e.full_name}.`);
            return;
          }
          this.employee.set(e);
          this.loadStatus(e.id);
        },
        error: (err: unknown) => this.fail(err, 'Could not open this worker.'),
      });
      onCleanup(() => sub.unsubscribe());
    });

    // Several workers: how many have each item, loaded when the items open.
    const choosing = computed(() => this.step() === STEP.worker);
    effect((onCleanup) => {
      const ids = this.workers();
      untracked(() => this.counts.set([]));
      if (choosing() || ids.length < 2) return;
      const sub = this.ppe.held(ids).subscribe({
        next: (rows) => this.counts.set(rows),
        error: (err: unknown) => this.fail(err, 'Could not load what the workers have.'),
      });
      onCleanup(() => sub.unsubscribe());
    });
  }

  /** Saved: who got what is shown; behind it step 1 is ready with nothing ticked. */
  protected afterGive(result: PpeBulkIssueResult): void {
    this.toast.success(savedText(result, this.employee()?.full_name));
    this.result.set(result);
    this.selected.set(new Set());
    if (this.linked) void this.router.navigate([], { replaceUrl: true }); // a reload starts empty too
  }

  protected loadStatus(id: string): void {
    this.ppe.workerStatus(id).subscribe({
      next: (rows) => {
        if (this.only() === id) this.status.set(rows);
      },
      error: (err: unknown) => this.fail(err, 'Could not load the PPE.'),
    });
  }

  private fail(err: unknown, fallback: string): void {
    this.error.set(apiErrorMessage(err, fallback));
  }
}
