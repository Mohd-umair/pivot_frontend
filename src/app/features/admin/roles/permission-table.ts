import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';

import { Permission } from '../../../core/auth/auth.models';
import { CatalogPermission, PermissionModule } from '../admin.models';
import { gridOf } from './permission-grid';

export interface PermissionToggle {
  readonly keys: readonly Permission[];
  readonly on: boolean;
}

/**
 * One module of the role editor as a table: a row per feature, a column per
 * action, and the actions that only some features have on a line under the feature. Rows and
 * columns come from the server catalog, so a new permission shows by itself.
 */
@Component({
  selector: 'app-permission-table',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatCheckboxModule, MatIconModule, MatTooltipModule],
  template: `
    @if (grid(); as g) {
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
              @for (c of g.columns; track c.action; let i = $index) {
                <th scope="col" class="tick">
                  @if (g.rows.length > 1) {
                    <mat-checkbox
                      labelPosition="before"
                      [checked]="state(column(i)) === 'all'"
                      [indeterminate]="state(column(i)) === 'some'"
                      [disabled]="allLocked(column(i))"
                      (change)="emit(column(i), $event.checked)"
                      >{{ c.label }}</mat-checkbox
                    >
                  } @else {
                    {{ c.label }}
                  }
                </th>
              }
            </tr>
          </thead>
          <tbody>
            @for (r of g.rows; track r.feature) {
              <tr>
                <th scope="row">
                  <mat-checkbox
                    [checked]="state(r.permissions) === 'all'"
                    [indeterminate]="state(r.permissions) === 'some'"
                    [disabled]="allLocked(r.permissions)"
                    (change)="emit(r.permissions, $event.checked)"
                    >{{ r.label }}</mat-checkbox
                  >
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
                        (change)="emit([p], $event.checked)"
                      />
                    } @else {
                      <span class="none" aria-hidden="true">–</span>
                      <span class="sr-only">Not available</span>
                    }
                  </td>
                }
              </tr>
              @if (r.others.length > 0) {
                <tr class="more">
                  <td [attr.colspan]="g.columns.length + 1">
                    <div class="others">
                      @for (p of r.others; track p.key) {
                        <mat-checkbox
                          [checked]="selected().has(p.key)"
                          [disabled]="locked(p)"
                          [matTooltip]="hint(p)"
                          matTooltipPosition="above"
                          (change)="emit([p], $event.checked)"
                          >{{ p.action_label }}</mat-checkbox
                        >
                      }
                    </div>
                  </td>
                </tr>
              }
            }
          </tbody>
        </table>
      </div>
      <details [open]="explain()">
        <summary>What each permission does</summary>
        <dl>
          @for (p of module().permissions; track p.key) {
            <div>
              <dt>
                {{ p.label }}
                @if (p.company_wide_only && !module().company_wide_only) {
                  <span class="wide">
                    <mat-icon fontSet="material-symbols-rounded" aria-hidden="true"
                      >public</mat-icon
                    >
                    all projects only
                  </span>
                }
              </dt>
              <dd>
                {{ p.description }} <span class="mono">{{ p.key }}</span>
              </dd>
            </div>
          }
        </dl>
      </details>
    }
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
      border-collapse: collapse;
    }
    th,
    td {
      padding: 2px 8px;
      border-top: 1px solid var(--mat-sys-outline-variant);
      text-align: left;
      font-weight: 400;
      vertical-align: middle;
    }
    thead th {
      border-top: 0;
      font-size: 12px;
      font-weight: 600;
      color: var(--mat-sys-on-surface-variant);
    }
    th:first-child {
      padding-left: 0;
      min-width: 150px;
    }
    .tick {
      width: 84px;
      text-align: center;
    }
    .none {
      color: var(--mat-sys-outline);
    }
    /* Under its feature, not in a last column that could scroll out of sight. */
    .more td {
      padding-left: 40px;
      border-top: 0;
    }
    .others {
      display: flex;
      flex-wrap: wrap;
      gap: 0 12px;
    }
    details {
      margin-top: 8px;
      font-size: 12px;
      line-height: 18px;
      color: var(--mat-sys-on-surface-variant);
    }
    summary {
      cursor: pointer;
      width: fit-content;
      font-weight: 500;
    }
    dl {
      margin: 8px 0 0;
      display: grid;
      gap: 8px 24px;
      grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
    }
    dt {
      font-weight: 600;
      color: var(--mat-sys-on-surface);
    }
    dd {
      margin: 0;
    }
    dd .mono {
      font-size: 11px;
      opacity: 0.8;
    }
    .wide {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      margin-left: 6px;
      font-weight: 400;
      color: var(--mat-sys-on-surface-variant);
    }
    .wide mat-icon {
      width: 14px;
      height: 14px;
      font-size: 14px;
    }
  `,
})
export class PermissionTable {
  readonly module = input.required<PermissionModule>();
  readonly selected = input.required<ReadonlySet<Permission>>();
  /** Why a box cannot be ticked, or '' when it can (the page owns that rule). */
  readonly lockReason = input.required<(p: CatalogPermission) => string>();
  readonly readOnly = input(false);
  /** Opens the explanations, e.g. while searching. */
  readonly explain = input(false);
  readonly toggled = output<PermissionToggle>();

  protected readonly grid = computed(() => gridOf(this.module()));

  protected column(index: number): readonly CatalogPermission[] {
    return (this.grid()?.rows ?? []).flatMap((r) => r.cells[index] ?? []);
  }

  protected locked(p: CatalogPermission): boolean {
    return this.readOnly() || this.lockReason()(p) !== '';
  }

  protected allLocked(list: readonly CatalogPermission[]): boolean {
    return list.every((p) => this.locked(p));
  }

  protected hint(p: CatalogPermission): string {
    return this.lockReason()(p) || p.description;
  }

  protected state(list: readonly CatalogPermission[]): 'all' | 'some' | 'none' {
    const n = list.filter((p) => this.selected().has(p.key)).length;
    return n === 0 ? 'none' : n === list.length ? 'all' : 'some';
  }

  protected emit(list: readonly CatalogPermission[], on: boolean): void {
    this.toggled.emit({ keys: list.map((p) => p.key), on });
  }
}
