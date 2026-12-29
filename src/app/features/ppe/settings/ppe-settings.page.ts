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
import { matchesSearch } from '../../../shared/ui/select-search.directive';
import { PpeGateway } from '../ppe.gateway';
import {
  PPE_CATEGORIES,
  PPE_UNITS,
  PpeImportCounts,
  PpeItem,
  PpeItemVariant,
  SavedPpeItem,
} from '../ppe.models';
import { PpeImportDialog } from './ppe-import.dialog';
import { PpeItemDialog, PpeVariantDialog, PpeVariantDialogData } from './ppe-settings.dialogs';

function categoryLabel(v: PpeItemVariant): string {
  return PPE_CATEGORIES.find((c) => c.value === v.category)?.label ?? 'Anyone';
}

/** After saving an item: says how many items already given got a new expiry date, if any did. */
export function itemSavedMessage(saved: PpeItem | SavedPpeItem): string {
  const n = 'given_updated' in saved ? saved.given_updated : 0;
  if (n === 0) return 'Item saved';
  return n === 1
    ? 'Item saved. Expiry date changed for 1 item already given.'
    : `Item saved. Expiry date changed for ${n} items already given.`;
}

/**
 * The variants of an item to show for a search, or null when the item does not
 * match. Every typed word must be found. When the item name has them all, the
 * whole item shows; otherwise only the variants whose colour, size, "For" or
 * ERP item code (together with the item name) have them.
 */
export function searchVariants(item: PpeItem, query: string): readonly PpeItemVariant[] | null {
  const words = query.split(/\s+/).filter(Boolean);
  const found = (text: string) => words.every((word) => matchesSearch(text, word));
  if (found(item.name)) return item.variants;
  const variants = item.variants.filter((v) =>
    found([item.name, v.colour, v.size, categoryLabel(v), v.erp_item_code].join(' ')),
  );
  return variants.length > 0 ? variants : null;
}

/**
 * PPE settings (/ppe/settings, needs ppe.items.view company-wide): every PPE item
 * with its validity, and its variants (colour, size, labour/staff) with ERP codes.
 * One card per item; click a card to open it. The search box filters the cards.
 */
@Component({
  selector: 'app-ppe-settings-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Card,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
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
      @if (canImport()) {
        <button mat-stroked-button type="button" (click)="importExcel()">
          <mat-icon>upload_file</mat-icon>
          Import
        </button>
      }
      @if (canAdd()) {
        <button mat-flat-button type="button" (click)="editItem()">
          <mat-icon>add</mat-icon>
          New item
        </button>
      }
    </app-page-header>

    <div class="register-filters">
      <mat-form-field class="register-search" subscriptSizing="dynamic">
        <mat-icon matPrefix aria-hidden="true">search</mat-icon>
        <mat-label>Search item, colour, size or ERP code</mat-label>
        <input
          matInput
          type="search"
          maxlength="100"
          autocomplete="off"
          [value]="search()"
          (input)="search.set($any($event.target).value)"
        />
      </mat-form-field>
    </div>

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
      <p class="empty">
        No PPE items yet.{{ canAdd() ? ' Click New item to add the first one.' : '' }}
      </p>
    }
    @if (items().length > 0 && shown().length === 0) {
      <p class="empty" role="status">No PPE items match your search.</p>
    }

    <div class="items">
      @for (row of shown(); track row.item.id) {
        @let item = row.item;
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
                Unit: {{ unitLabel(item) }} ·
                @if (row.variants.length < item.variants.length) {
                  {{ row.variants.length }} of {{ item.variants.length }} variant(s) match your
                  search
                } @else {
                  {{ item.variants.length }} variant(s)
                }
              </span>
              <span class="item-actions">
                <mat-slide-toggle
                  [checked]="item.is_active"
                  [disabled]="!canEdit()"
                  (change)="setItemActive(item, $event.checked)"
                  >Active</mat-slide-toggle
                >
                @if (canEdit()) {
                  <button mat-stroked-button type="button" (click)="editItem(item)">
                    <mat-icon>edit</mat-icon>
                    Edit
                  </button>
                }
                @if (canAdd()) {
                  <button mat-stroked-button type="button" (click)="editVariant(item)">
                    <mat-icon>add</mat-icon>
                    Add variant
                  </button>
                }
                @if (canDelete()) {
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
                }
              </span>
            </div>

            @if (item.variants.length === 0) {
              <p class="empty">
                No variants.{{
                  canAdd() ? ' Click Add variant for colours, sizes or ERP codes.' : ''
                }}
              </p>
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
                    @for (v of row.variants; track v.id) {
                      <tr>
                        <td>{{ v.colour ?? '–' }}</td>
                        <td>{{ v.size ?? '–' }}</td>
                        <td>{{ categoryLabel(v) }}</td>
                        <td>{{ v.erp_item_code ?? '–' }}</td>
                        <td>
                          <mat-slide-toggle
                            [checked]="v.is_active"
                            [disabled]="!canEdit()"
                            (change)="setVariantActive(item, v, $event.checked)"
                            [attr.aria-label]="'Active: ' + v.label"
                          />
                        </td>
                        <td class="actions">
                          @if (canEdit() || canDelete()) {
                            <button
                              mat-icon-button
                              type="button"
                              [matMenuTriggerFor]="variantMenu"
                              [attr.aria-label]="'Actions for ' + v.label"
                            >
                              <mat-icon>more_vert</mat-icon>
                            </button>
                            <mat-menu #variantMenu="matMenu" xPosition="before">
                              @if (canEdit()) {
                                <button mat-menu-item type="button" (click)="editVariant(item, v)">
                                  <mat-icon>edit</mat-icon>
                                  Edit
                                </button>
                              }
                              @if (canDelete()) {
                                <button
                                  mat-menu-item
                                  type="button"
                                  (click)="removeVariant(item, v)"
                                >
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
          }
        </app-card>
      }
    </div>
  `,
  styleUrl: '../../hse/ui/register.scss',
  styles: `
    .register-search {
      flex-basis: 380px;
    }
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
  private readonly auth = inject(AuthService);

  protected readonly canAdd = computed(() => this.auth.canCompanyWide('ppe.items.add'));
  protected readonly canEdit = computed(() => this.auth.canCompanyWide('ppe.items.edit'));
  protected readonly canDelete = computed(() => this.auth.canCompanyWide('ppe.items.delete'));
  protected readonly canImport = computed(() => this.auth.canCompanyWide('ppe.items.import'));

  protected readonly items = signal<readonly PpeItem[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly search = signal('');
  /** The items that match the search, each with its matching variants. */
  protected readonly shown = computed(() =>
    this.items().flatMap((item) => {
      const variants = searchVariants(item, this.search());
      return variants ? [{ item, variants }] : [];
    }),
  );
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

  protected readonly categoryLabel = categoryLabel;

  protected editItem(item?: PpeItem): void {
    this.dialog
      .open<PpeItemDialog, PpeItem | null, PpeItem | SavedPpeItem>(PpeItemDialog, {
        data: item ?? null,
      })
      .afterClosed()
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe((saved) => {
        this.toast(item ? itemSavedMessage(saved) : 'Item added');
        // A new item must be seen, even when it does not match the search.
        if (!item) this.search.set('');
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
        data: { item, variant },
      })
      .afterClosed()
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.toast(variant ? 'Variant saved' : 'Variant added');
        if (!variant) this.search.set('');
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
