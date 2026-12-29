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
import { PpeGateway } from '../ppe.gateway';
import { PpeKit } from '../ppe.models';
import { PpeKitDialog } from './ppe-kit.dialog';

/**
 * Standard kits (/ppe/kits, needs ppe.settings company-wide): ready-made
 * lists of PPE that fill the Issue PPE form in one click.
 */
@Component({
  selector: 'app-ppe-kits-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Card,
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatProgressBarModule,
    MatSlideToggleModule,
    PageHeader,
  ],
  template: `
    <app-page-header
      title="Standard kits"
      subtitle="Ready-made lists of PPE. Choosing a kit when giving PPE fills in all its items."
    >
      @if (canAdd()) {
        <button mat-flat-button type="button" (click)="edit()">
          <mat-icon>add</mat-icon>
          New kit
        </button>
      }
    </app-page-header>

    <div style="min-height: 4px">
      @if (loading()) {
        <mat-progress-bar mode="indeterminate" aria-label="Loading standard kits" />
      }
    </div>
    @if (error(); as message) {
      <div class="error-banner" role="alert">
        <mat-icon aria-hidden="true">error</mat-icon>
        {{ message }}
      </div>
    }

    <app-card title="Kits" flush>
      @if (!loading() && kits().length === 0 && !error()) {
        <p class="empty">
          No kits yet.{{ canAdd() ? ' Click New kit to add the first one.' : '' }}
        </p>
      } @else {
        <div class="table-wrap">
          <table class="data-table">
            <caption class="sr-only">
              Standard kits
            </caption>
            <thead>
              <tr>
                <th scope="col">Kit</th>
                <th scope="col">Items</th>
                <th scope="col">Active</th>
                <th scope="col" class="actions"><span class="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              @for (k of kits(); track k.id) {
                <tr>
                  <td class="kit-name">{{ k.name }}</td>
                  <td>
                    <span class="chips">
                      @for (l of k.items; track $index) {
                        <span class="tag">{{ lineLabel(l) }}</span>
                      }
                    </span>
                  </td>
                  <td>
                    <mat-slide-toggle
                      [checked]="k.is_active"
                      [disabled]="!canEdit()"
                      (change)="setActive(k, $event.checked)"
                      [attr.aria-label]="'Active: ' + k.name"
                    />
                  </td>
                  <td class="actions">
                    @if (canEdit() || canDelete()) {
                      <button
                        mat-icon-button
                        type="button"
                        [matMenuTriggerFor]="menu"
                        [attr.aria-label]="'Actions for ' + k.name"
                      >
                        <mat-icon>more_vert</mat-icon>
                      </button>
                      <mat-menu #menu="matMenu" xPosition="before">
                        @if (canEdit()) {
                          <button mat-menu-item type="button" (click)="edit(k)">
                            <mat-icon>edit</mat-icon>
                            Edit
                          </button>
                        }
                        @if (canDelete()) {
                          <button mat-menu-item type="button" (click)="remove(k)">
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
  styles: `
    .kit-name {
      font-weight: 600;
      white-space: nowrap;
    }
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .tag {
      padding: 2px 10px;
      border-radius: 999px;
      background: var(--mat-sys-surface-container-high);
      font: 500 12px/20px var(--app-font);
      white-space: nowrap;
    }
  `,
})
export class PpeKitsPage {
  private readonly gateway = inject(PpeGateway);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);
  private readonly auth = inject(AuthService);

  protected readonly canAdd = computed(() => this.auth.canCompanyWide('ppe.kits.add'));
  protected readonly canEdit = computed(() => this.auth.canCompanyWide('ppe.kits.edit'));
  protected readonly canDelete = computed(() => this.auth.canCompanyWide('ppe.kits.delete'));

  protected readonly kits = signal<readonly PpeKit[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);

  constructor() {
    this.load();
  }

  /** "2 × Safety helmet (Yellow, Labour)"; the quantity only when more than one. */
  protected lineLabel(l: PpeKit['items'][number]): string {
    const name = l.item?.name ?? 'Deleted item';
    const qty = l.qty > 1 ? `${l.qty} × ` : '';
    return `${qty}${name}${l.variant ? ` (${l.variant.label})` : ''}`;
  }

  protected edit(kit?: PpeKit): void {
    this.dialog
      .open<PpeKitDialog, PpeKit | null, PpeKit>(PpeKitDialog, {
        data: kit ?? null,
      })
      .afterClosed()
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.toast(kit ? 'Kit saved' : 'Kit added');
        this.load();
      });
  }

  protected setActive(kit: PpeKit, active: boolean): void {
    this.run(
      this.gateway.updateKit(kit.id, { is_active: active }),
      active ? 'Kit active' : 'Kit turned off',
    );
  }

  protected remove(kit: PpeKit): void {
    confirmAction(this.dialog, {
      title: `Delete "${kit.name}"?`,
      message:
        'It will no longer be offered when giving PPE. PPE already given does not change. Turning it off (Active) keeps it for later.',
      confirmLabel: 'Delete kit',
      destructive: true,
    })
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.run(this.gateway.removeKit(kit.id), 'Kit deleted'));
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
      .kits()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (kits) => {
          this.kits.set(kits);
          this.error.set(null);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.error.set(apiErrorMessage(err, 'Could not load the standard kits.'));
          this.loading.set(false);
        },
      });
  }

  private toast(message: string): void {
    this.snackBar.open(message, 'Dismiss', { duration: 5000 });
  }
}
