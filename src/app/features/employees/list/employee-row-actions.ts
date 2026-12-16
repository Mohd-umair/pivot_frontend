import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import { ICellRendererAngularComp } from 'ag-grid-angular';
import { ICellRendererParams } from 'ag-grid-community';

import { EmployeeRow } from '../employees.models';

/** Extra cellRendererParams: the page decides what Delete does (confirm, API, refresh). */
export interface RowActionsParams {
  readonly onDelete: (row: EmployeeRow) => void;
}

/**
 * View / Edit / Delete buttons of one grid row. Edit and Delete appear only
 * when the API says the user may do that on this employee's project
 * (row.abilities), so a project-level viewer just sees View.
 * View and Edit are real links: middle-click opens a new tab.
 */
@Component({
  selector: 'app-employee-row-actions',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatIconModule, MatTooltipModule, RouterLink],
  template: `
    @if (row(); as r) {
      <div class="row-actions">
        <a
          mat-icon-button
          [routerLink]="['/employees', r.id]"
          matTooltip="View"
          [attr.aria-label]="'View ' + r.full_name"
        >
          <mat-icon>visibility</mat-icon>
        </a>
        @if (r.abilities.update) {
          <a
            mat-icon-button
            [routerLink]="['/employees', r.id, 'edit']"
            matTooltip="Edit"
            [attr.aria-label]="'Edit ' + r.full_name"
          >
            <mat-icon>edit</mat-icon>
          </a>
        }
        @if (r.abilities.delete) {
          <button
            mat-icon-button
            type="button"
            class="danger"
            matTooltip="Delete"
            [attr.aria-label]="'Delete ' + r.full_name"
            (click)="remove(r)"
          >
            <mat-icon>delete</mat-icon>
          </button>
        }
      </div>
    }
  `,
  styles: `
    .row-actions {
      display: flex;
      align-items: center;
      gap: 2px;
      height: 100%;
      /* The grid cell sets line-height to the row height; links would sit low. */
      line-height: normal;
    }
    .row-actions .mat-mdc-icon-button {
      --mat-icon-button-state-layer-size: 32px;
      --mat-icon-button-icon-size: 20px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 32px;
      height: 32px;
      padding: 0;
      color: var(--mat-sys-on-surface-variant);
    }
    .row-actions .mat-mdc-icon-button:hover {
      color: var(--mat-sys-primary);
    }
    .row-actions .mat-mdc-icon-button.danger:hover {
      color: var(--mat-sys-error);
    }
    .row-actions mat-icon {
      font-size: 20px;
      width: 20px;
      height: 20px;
    }
  `,
})
export class EmployeeRowActions implements ICellRendererAngularComp {
  protected readonly row = signal<EmployeeRow | null>(null);
  private onDelete: RowActionsParams['onDelete'] = () => undefined;

  agInit(params: ICellRendererParams<EmployeeRow> & RowActionsParams): void {
    this.row.set(params.data ?? null);
    this.onDelete = params.onDelete;
  }

  refresh(params: ICellRendererParams<EmployeeRow> & RowActionsParams): boolean {
    this.row.set(params.data ?? null);
    return true;
  }

  protected remove(row: EmployeeRow): void {
    this.onDelete(row);
  }
}
