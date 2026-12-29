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
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Observable, filter } from 'rxjs';

import { AuthService } from '../../../core/auth/auth.service';
import { apiErrorMessage } from '../../../shared/http/api-error';
import { Card } from '../../../shared/ui/card';
import { confirmAction } from '../../../shared/ui/confirm.dialog';
import { PageHeader } from '../../../shared/ui/page-header';
import { Pill } from '../../../shared/ui/pill';
import { PpeGateway } from '../ppe.gateway';
import { PpeReason } from '../ppe.models';
import { PpeReasonDialog } from './ppe-reason.dialog';

/**
 * PPE reasons (/ppe/reasons, needs ppe.settings company-wide): why PPE is
 * given (first issue, damaged, missing...) and whether the worker pays.
 */
@Component({
  selector: 'app-ppe-reasons-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Card,
    DecimalPipe,
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatProgressBarModule,
    MatSlideToggleModule,
    PageHeader,
    Pill,
  ],
  template: `
    <app-page-header
      title="PPE reasons"
      subtitle="Why PPE is given to a worker, and whether the worker pays for it."
    >
      @if (canAdd()) {
        <button mat-flat-button type="button" (click)="edit()">
          <mat-icon>add</mat-icon>
          New reason
        </button>
      }
    </app-page-header>

    <div style="min-height: 4px">
      @if (loading()) {
        <mat-progress-bar mode="indeterminate" aria-label="Loading PPE reasons" />
      }
    </div>
    @if (error(); as message) {
      <div class="error-banner" role="alert">
        <mat-icon aria-hidden="true">error</mat-icon>
        {{ message }}
      </div>
    }

    <app-card title="Reasons" flush>
      @if (!loading() && reasons().length === 0 && !error()) {
        <p class="empty">
          No reasons yet.{{ canAdd() ? ' Click New reason to add the first one.' : '' }}
        </p>
      } @else {
        <div class="table-wrap">
          <table class="data-table">
            <caption class="sr-only">
              PPE reasons
            </caption>
            <thead>
              <tr>
                <th scope="col">Reason</th>
                <th scope="col">Worker pays</th>
                <th scope="col">Deduction amount (AED)</th>
                <th scope="col">Active</th>
                <th scope="col" class="actions"><span class="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              @for (r of reasons(); track r.id) {
                <tr>
                  <td>{{ r.name }}</td>
                  <td>
                    @if (r.deducts) {
                      <app-pill tone="warning">Yes</app-pill>
                    } @else {
                      <app-pill tone="neutral">No</app-pill>
                    }
                  </td>
                  <td>
                    @if (!r.deducts) {
                      –
                    } @else if (r.deduction_amount === null) {
                      <span class="muted">Typed each time</span>
                    } @else {
                      {{ r.deduction_amount | number: '1.2-2' }}
                    }
                  </td>
                  <td>
                    <mat-slide-toggle
                      [checked]="r.is_active"
                      [disabled]="!canEdit()"
                      (change)="setActive(r, $event.checked)"
                      [attr.aria-label]="'Active: ' + r.name"
                    />
                  </td>
                  <td class="actions">
                    @if (canEdit() || canDelete()) {
                      <button
                        mat-icon-button
                        type="button"
                        [matMenuTriggerFor]="menu"
                        [attr.aria-label]="'Actions for ' + r.name"
                      >
                        <mat-icon>more_vert</mat-icon>
                      </button>
                      <mat-menu #menu="matMenu" xPosition="before">
                        @if (canEdit()) {
                          <button mat-menu-item type="button" (click)="edit(r)">
                            <mat-icon>edit</mat-icon>
                            Edit
                          </button>
                        }
                        @if (canDelete()) {
                          <button mat-menu-item type="button" (click)="remove(r)">
                            <mat-icon>delete</mat-icon>
                            Delete
                          </button>
                        }
                      </mat-menu>
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </app-card>
  `,
})
export class PpeReasonsPage {
  private readonly gateway = inject(PpeGateway);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);
  private readonly auth = inject(AuthService);

  protected readonly canAdd = computed(() => this.auth.canCompanyWide('ppe.reasons.add'));
  protected readonly canEdit = computed(() => this.auth.canCompanyWide('ppe.reasons.edit'));
  protected readonly canDelete = computed(() => this.auth.canCompanyWide('ppe.reasons.delete'));

  protected readonly reasons = signal<readonly PpeReason[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);

  constructor() {
    this.load();
  }

  protected edit(reason?: PpeReason): void {
    this.dialog
      .open<PpeReasonDialog, PpeReason | null, PpeReason>(PpeReasonDialog, {
        data: reason ?? null,
      })
      .afterClosed()
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.toast(reason ? 'Reason saved' : 'Reason added');
        this.load();
      });
  }

  protected setActive(reason: PpeReason, active: boolean): void {
    this.run(
      this.gateway.updateReason(reason.id, { is_active: active }),
      active ? 'Reason active' : 'Reason turned off',
    );
  }

  protected remove(reason: PpeReason): void {
    confirmAction(this.dialog, {
      title: `Delete "${reason.name}"?`,
      message:
        'It will no longer be offered when giving PPE. Past records still show it. Turning it off (Active) keeps it for later.',
      confirmLabel: 'Delete reason',
      destructive: true,
    })
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.run(this.gateway.removeReason(reason.id), 'Reason deleted'));
  }

  /** Run a change, then reload the list (or show why it failed). */
  private run(request: Observable<unknown>, done: string): void {
    request.subscribe({
      next: () => {
        this.toast(done);
        this.load();
      },
      error: (err: unknown) => {
        this.toast(apiErrorMessage(err));
        this.load();
      },
    });
  }

  private load(): void {
    this.loading.set(true);
    this.gateway
      .reasons()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (reasons) => {
          this.reasons.set(reasons);
          this.error.set(null);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.error.set(apiErrorMessage(err, 'Could not load the PPE reasons.'));
          this.loading.set(false);
        },
      });
  }

  private toast(message: string): void {
    this.snackBar.open(message, 'Dismiss', { duration: 5000 });
  }
}
