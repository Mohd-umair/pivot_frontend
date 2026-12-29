import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatTooltipModule } from '@angular/material/tooltip';

import { Permission } from '../../../core/auth/auth.models';
import { CatalogPermission, PermissionModule } from '../admin.models';
import { GridRow, gridOf } from './permission-grid';

export interface PermissionToggle {
  readonly keys: readonly Permission[];
  readonly on: boolean;
}

/** Which rows show: all, only what the role holds, or only what it does not. */
export type GrantFilter = 'all' | 'granted' | 'missing';

type Mark = 'added' | 'removed' | 'changed' | null;

/**
 * One module of the role editor as a table: a row per feature with what it is,
 * a column per action, and each action that only some features have (Print,
 * Approve, ...) on its own line under the feature, ticked in the Other column.
 * Rows come from the server catalog, so a new permission shows by itself.
 * A row that differs from the saved role is tinted and says Added or Removed.
 */
@Component({
  selector: 'app-permission-table',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatCheckboxModule, MatTooltipModule],
  template: `
    @let g = grid();
    <div class="scroll">
      <table>
        <caption class="sr-only">
          {{
            module().label
          }}
          permissions
        </caption>
        <thead>
          <tr>
            <th scope="col">Feature</th>
            @for (c of g.columns; track c.action) {
              <th scope="col" class="tick">{{ c.label }}</th>
            }
            <th scope="col" class="tick">Other</th>
          </tr>
        </thead>
        <tbody>
          @for (r of g.rows; track r.feature) {
            @if (shown(r.permissions)) {
              @let mark = markOf(mainCells(r));
              <tr [class]="mark ? 'row--' + mark : ''">
                <th scope="row">
                  <span class="name">
                    {{ r.label }}
                    @if (mark) {
                      <span class="mark" [attr.data-mark]="mark">{{ markLabel(mark) }}</span>
                    }
                  </span>
                  <span class="what">{{ r.description }}</span>
                </th>
                @for (p of r.cells; track $index) {
                  <td class="tick">
                    @if (p) {
                      <mat-checkbox
                        [checked]="selected().has(p.key)"
                        [disabled]="locked(p)"
                        [aria-label]="p.label"
                        [matTooltip]="hint(p)"
                        matTooltipPosition="above"
                        (change)="emit(p, $event.checked)"
                      />
                    } @else {
                      <span class="none" aria-hidden="true">—</span>
                      <span class="sr-only">Not available</span>
                    }
                  </td>
                }
                <td class="tick">
                  <span class="none" aria-hidden="true">—</span>
                </td>
              </tr>
            }
            @for (p of r.others; track p.key) {
              @if (shown([p])) {
                @let mark = markOf([p]);
                <tr class="sub" [class]="mark ? 'sub row--' + mark : 'sub'">
                  <th scope="row" [attr.colspan]="g.columns.length + 1">
                    <span class="name">
                      <span class="hook" aria-hidden="true">↳</span>
                      {{ p.action_label }}
                      @if (p.sensitive) {
                        <span class="sensitive">Sensitive</span>
                      }
                      @if (p.company_wide_only && !module().company_wide_only) {
                        <span class="wide">All projects only</span>
                      }
                      @if (mark) {
                        <span class="mark" [attr.data-mark]="mark">{{ markLabel(mark) }}</span>
                      }
                    </span>
                    <span class="what what--sub">{{ p.description }}</span>
                  </th>
                  <td class="tick">
                    <mat-checkbox
                      [checked]="selected().has(p.key)"
                      [disabled]="locked(p)"
                      [aria-label]="p.label"
                      [matTooltip]="lockReason()(p)"
                      matTooltipPosition="above"
                      (change)="emit(p, $event.checked)"
                    />
                  </td>
                </tr>
              }
            }
          }
        </tbody>
      </table>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .scroll {
      overflow-x: auto;
    }
    table {
      width: 100%;
      min-width: 720px;
      border-collapse: collapse;
    }
    th,
    td {
      padding: 10px 8px;
      border-top: 1px solid var(--app-rule);
      text-align: left;
      font-weight: 400;
      vertical-align: middle;
    }
    thead th {
      padding: 10px 8px;
      font: 600 11px/16px var(--app-font);
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--app-label);
    }
    th:first-child {
      padding-left: var(--app-card-pad-x);
    }
    td:last-child,
    thead th:last-child {
      padding-right: 12px;
    }
    .tick {
      width: 76px;
      text-align: center;
    }
    .name {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px 8px;
      font: 600 14px/20px var(--app-font);
      color: var(--mat-sys-on-surface);
    }
    .what {
      display: block;
      margin-top: 2px;
      font-size: 12px;
      line-height: 16px;
      color: var(--app-label);
    }
    .sub th:first-child {
      padding-left: calc(var(--app-card-pad-x) + 22px);
    }
    .what--sub {
      padding-left: 20px;
    }
    .hook {
      width: 12px;
      color: var(--app-label);
    }
    .none {
      color: var(--mat-sys-outline);
    }
    .sensitive,
    .wide,
    .mark {
      padding: 1px 6px;
      border-radius: 4px;
      font: 600 11px/16px var(--app-font);
      white-space: nowrap;
    }
    .sensitive {
      color: var(--app-banner-warning-ink);
      background: var(--app-banner-warning-bg);
    }
    .wide {
      color: var(--app-label);
      background: color-mix(in srgb, var(--tone-neutral) 13%, transparent);
    }
    .mark[data-mark='added'],
    .mark[data-mark='changed'] {
      color: var(--app-banner-info-ink);
      background: color-mix(in srgb, var(--tone-info) 16%, transparent);
    }
    .mark[data-mark='removed'] {
      color: var(--app-banner-danger-ink);
      background: color-mix(in srgb, var(--tone-danger) 14%, transparent);
    }
    .row--added,
    .row--changed {
      background: var(--app-banner-info-bg);
      box-shadow: inset 3px 0 0 var(--tone-info);
    }
    .row--removed {
      background: var(--app-banner-danger-bg);
      box-shadow: inset 3px 0 0 var(--tone-danger);
    }
  `,
})
export class PermissionTable {
  readonly module = input.required<PermissionModule>();
  readonly selected = input.required<ReadonlySet<Permission>>();
  /** The saved role, to mark what changed. */
  readonly original = input.required<ReadonlySet<Permission>>();
  /** Why a box cannot be ticked, or '' when it can (the page owns that rule). */
  readonly lockReason = input.required<(p: CatalogPermission) => string>();
  readonly readOnly = input(false);
  readonly show = input<GrantFilter>('all');
  readonly toggled = output<PermissionToggle>();

  protected readonly grid = computed(() => gridOf(this.module()));

  protected mainCells(row: GridRow): readonly CatalogPermission[] {
    return row.cells.filter((p): p is CatalogPermission => p !== null);
  }

  /** With a filter on, a row stays while any of its boxes fits. */
  protected shown(list: readonly CatalogPermission[]): boolean {
    const show = this.show();
    if (show === 'all') return true;
    return list.some((p) => this.selected().has(p.key) === (show === 'granted'));
  }

  protected markOf(list: readonly CatalogPermission[]): Mark {
    const added = list.some((p) => this.selected().has(p.key) && !this.original().has(p.key));
    const removed = list.some((p) => !this.selected().has(p.key) && this.original().has(p.key));
    return added && removed ? 'changed' : added ? 'added' : removed ? 'removed' : null;
  }

  protected markLabel(mark: Exclude<Mark, null>): string {
    return { added: '+ Added', removed: '− Removed', changed: 'Changed' }[mark];
  }

  protected locked(p: CatalogPermission): boolean {
    return this.readOnly() || this.lockReason()(p) !== '';
  }

  protected hint(p: CatalogPermission): string {
    return this.lockReason()(p) || p.description;
  }

  protected emit(p: CatalogPermission, on: boolean): void {
    this.toggled.emit({ keys: [p.key], on });
  }
}
