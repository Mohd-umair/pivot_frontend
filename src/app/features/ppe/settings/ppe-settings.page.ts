import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Observable, filter } from 'rxjs';

import { apiErrorMessage } from '../../../shared/http/api-error';
import { Card } from '../../../shared/ui/card';
import { confirmAction } from '../../../shared/ui/confirm.dialog';
import { PageHeader } from '../../../shared/ui/page-header';
import { Pill } from '../../../shared/ui/pill';
import { PpeGateway } from '../ppe.gateway';
import { PPE_CATEGORIES, PPE_UNITS, PpeImportCounts, PpeItem, PpeItemVariant } from '../ppe.models';
import { PpeImportDialog } from './ppe-import.dialog';
import { PpeItemDialog, PpeVariantDialog, PpeVariantDialogData } from './ppe-settings.dialogs';

/**
 * PPE settings (/ppe/settings, needs ppe.settings company-wide): every PPE item
 * with its validity, and its variants (colour, size, labour/staff) with ERP codes.
 * One card per item; click a card to open it.
 */
@Component({
  selector: 'app-ppe-settings-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Card,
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
      title="PPE items"
      subtitle="What can be given to workers, how long each item lasts, and its ERP item codes."
    >
      <button mat-stroked-button type="button" (click)="importExcel()">
        <mat-icon>upload_file</mat-icon>
        Import
      </button>
      <button mat-flat-button type="button" (click)="editItem()">
        <mat-icon>add</mat-icon>
        New item
      </button>
    </app-page-header>

    <div style="min-height: 4px">
      @if (loading()) {
        <mat-progress-bar mode="indeterminate" aria-label="Loading PPE items" />
      }
    </div>
    @if (error(); as message) {
      <div class="error-banner" role="alert">
        <mat-icon aria-hidden="true">error</mat-icon>
        {{ message }}
      </div>
    }
    @if (!loading() && items().length === 0 && !error()) {
      <p class="empty">No PPE items yet. Click New item to add the first one.</p>
    }

    <div class="items">
      @for (item of items(); track item.id) {
        <app-card
          [title]="item.name"
          collapsible
          [open]="openId() === item.id"
          (toggled)="toggle(item.id)"
        >
          <ng-container ngProjectAs="[cardStatus]">
            <app-pill [tone]="item.validity_days ? 'info' : 'neutral'">{{
              validity(item)
            }}</app-pill>
            @if (!item.is_active) {
              <app-pill tone="warning">Inactive</app-pill>
            }
          </ng-container>

          @if (openId() === item.id) {
            <div class="item-bar">
              <span class="muted">
                Unit: {{ unitLabel(item) }} · {{ item.variants.length }} variant(s)
              </span>
              <span class="item-actions">
                <mat-slide-toggle
                  [checked]="item.is_active"
                  (change)="setItemActive(item, $event.checked)"
                  >Active</mat-slide-toggle
                >
                <button mat-stroked-button type="button" (click)="editItem(item)">
                  <mat-icon>edit</mat-icon>
                  Edit
                </button>
                <button mat-stroked-button type="button" (click)="editVariant(item)">
                  <mat-icon>add</mat-icon>
                  Add variant
                </button>
                <button
                  mat-icon-button
                  type="button"
                  [matMenuTriggerFor]="itemMenu"
                  [attr.aria-label]="'More actions for ' + item.name"
                >
                  <mat-icon>more_vert</mat-icon>
                </button>
                <mat-menu #itemMenu="matMenu" xPosition="before">
                  <button mat-menu-item type="button" (click)="removeItem(item)">
                    <mat-icon>delete</mat-icon>
                    Delete
                  </button>
                </mat-menu>
              </span>
            </div>

            @if (item.variants.length === 0) {
              <p class="empty">No variants. Click Add variant for colours, sizes or ERP codes.</p>
            } @else {
              <div class="table-wrap">
                <table class="data-table">
                  <caption class="sr-only">
                    Variants of
                    {{
                      item.name
                    }}
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Colour</th>
                      <th scope="col">Size</th>
                      <th scope="col">For</th>
                      <th scope="col">ERP item code</th>
                      <th scope="col">Active</th>
                      <th scope="col" class="actions"><span class="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (v of item.variants; track v.id) {
                      <tr>
                        <td>{{ v.colour ?? '–' }}</td>
                        <td>{{ v.size ?? '–' }}</td>
                        <td>{{ categoryLabel(v) }}</td>
                        <td>{{ v.erp_item_code ?? '–' }}</td>
                        <td>
                          <mat-slide-toggle
                            [checked]="v.is_active"
                            (change)="setVariantActive(item, v, $event.checked)"
                            [attr.aria-label]="'Active: ' + v.label"
                          />
                        </td>
                        <td class="actions">
                          <button
                            mat-icon-button
                            type="button"
                            [matMenuTriggerFor]="variantMenu"
                            [attr.aria-label]="'Actions for ' + v.label"
                          >
                            <mat-icon>more_vert</mat-icon>
                          </button>
                          <mat-menu #variantMenu="matMenu" xPosition="before">
                            <button mat-menu-item type="button" (click)="editVariant(item, v)">
                              <mat-icon>edit</mat-icon>
                              Edit
                            </button>
                            <button mat-menu-item type="button" (click)="removeVariant(item, v)">
                              <mat-icon>delete</mat-icon>
                              Delete
                            </button>
                          </mat-menu>
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            }
          }
        </app-card>
      }
    </div>
  `,
  styles: `
    .items {
      display: grid;
      gap: 12px;
    }
    .item-bar {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 12px;
    }
    .item-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
    }
  `,
})
export class PpeSettingsPage {
  private readonly gateway = inject(PpeGateway);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly items = signal<readonly PpeItem[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  /** The one open card (null = all folded). */
  protected readonly openId = signal<string | null>(null);

  constructor() {
    this.load();
  }

  protected toggle(id: string): void {
    this.openId.update((open) => (open === id ? null : id));
  }

  protected validity(item: PpeItem): string {
    const d = item.validity_days;
    if (!d) return 'No expiry';
    return d % 30 === 0 ? `${d / 30} months` : `${d} days`;
  }

  protected unitLabel(item: PpeItem): string {
    return PPE_UNITS.find((u) => u.value === item.unit)?.label ?? item.unit;
  }

  protected categoryLabel(v: PpeItemVariant): string {
    return PPE_CATEGORIES.find((c) => c.value === v.category)?.label ?? 'Anyone';
  }

  protected editItem(item?: PpeItem): void {
    this.dialog
      .open<PpeItemDialog, PpeItem | null, PpeItem>(PpeItemDialog, {
        width: '480px',
        data: item ?? null,
      })
      .afterClosed()
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe((saved) => {
        this.toast(item ? 'Item saved' : 'Item added');
        this.openId.set(saved.id);
        this.load();
      });
  }

  protected importExcel(): void {
    this.dialog
      .open<PpeImportDialog, null, PpeImportCounts>(PpeImportDialog, {
        width: '1000px',
        maxWidth: '95vw',
      })
      .afterClosed()
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe((c) => {
        this.toast(
          `Imported: ${c.new_items} new item(s), ${c.new_variants} new variant(s), ` +
            `${c.updated_items + c.updated_variants} updated.`,
        );
        this.load();
      });
  }

  protected editVariant(item: PpeItem, variant?: PpeItemVariant): void {
    this.dialog
      .open<PpeVariantDialog, PpeVariantDialogData, PpeItemVariant>(PpeVariantDialog, {
        width: '480px',
        data: { item, variant },
      })
      .afterClosed()
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.toast(variant ? 'Variant saved' : 'Variant added');
        this.load();
      });
  }

  protected setItemActive(item: PpeItem, active: boolean): void {
    this.run(
      this.gateway.updateItem(item.id, { is_active: active }),
      active ? 'Item active' : 'Item turned off',
    );
  }

  protected setVariantActive(item: PpeItem, v: PpeItemVariant, active: boolean): void {
    this.run(
      this.gateway.updateVariant(item.id, v.id, { is_active: active }),
      active ? 'Variant active' : 'Variant turned off',
    );
  }

  protected removeItem(item: PpeItem): void {
    confirmAction(this.dialog, {
      title: `Delete ${item.name}?`,
      message:
        'It will no longer be offered when giving PPE. Workers\u2019 past records still show it. Turning it off (Active) keeps it for later.',
      confirmLabel: 'Delete item',
      destructive: true,
    })
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.run(this.gateway.removeItem(item.id), 'Item deleted'));
  }

  protected removeVariant(item: PpeItem, v: PpeItemVariant): void {
    confirmAction(this.dialog, {
      title: `Delete ${item.name} (${v.label})?`,
      message: 'It will no longer be offered when giving PPE. Past records still show it.',
      confirmLabel: 'Delete variant',
      destructive: true,
    })
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.run(this.gateway.removeVariant(item.id, v.id), 'Variant deleted'));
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
      .items()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (items) => {
          this.items.set(items);
          this.error.set(null);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.error.set(apiErrorMessage(err, 'Could not load the PPE items.'));
          this.loading.set(false);
        },
      });
  }

  private toast(message: string): void {
    this.snackBar.open(message, 'Dismiss', { duration: 5000 });
  }
}
