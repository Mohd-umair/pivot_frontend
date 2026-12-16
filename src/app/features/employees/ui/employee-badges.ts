import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { ICellRendererAngularComp } from 'ag-grid-angular';
import { ICellRendererParams } from 'ag-grid-community';

import { ComplianceStatus, StatusPill } from '../../../shared/ui/status-pill';
import { EmployeeStatus, STATUS_LABELS } from '../employees.models';

const STATUS_ICONS: Record<EmployeeStatus, string> = {
  active: 'person_check',
  on_leave: 'beach_access',
  left: 'person_off',
};

/** Employment status: icon + label (never colour alone). */
@Component({
  selector: 'app-employee-status',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule],
  template: `
    <span class="chip" [attr.data-status]="status()">
      <mat-icon aria-hidden="true">{{ icon() }}</mat-icon>{{ label() }}
    </span>
  `,
  styles: `
    :host {
      display: inline-flex;
      vertical-align: middle;
    }
    .chip {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font: 500 12px/20px var(--app-font);
      color: var(--mat-sys-on-surface-variant);
    }
    .chip[data-status='active'] {
      color: var(--mat-sys-primary);
    }
    mat-icon {
      width: 16px;
      height: 16px;
      font-size: 16px;
    }
  `,
})
export class EmployeeStatusChip {
  readonly status = input.required<EmployeeStatus>();
  protected readonly icon = computed(() => STATUS_ICONS[this.status()]);
  protected readonly label = computed(() => STATUS_LABELS[this.status()]);
}

/** "Not tracked" when there is no status (employees who are not active). */
@Component({
  selector: 'app-compliance',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [StatusPill],
  template: `
    @if (status(); as s) {
      <app-status-pill [status]="s" />
    } @else {
      <span class="muted">Not tracked</span>
    }
  `,
  styles: `
    .muted {
      font-size: 12px;
      color: var(--mat-sys-on-surface-variant);
    }
  `,
})
export class ComplianceBadge {
  readonly status = input<ComplianceStatus | null | undefined>(null);
}

/* AG Grid cell renderers (Angular components, so cell text is never injected as HTML). */

@Component({
  selector: 'app-compliance-cell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ComplianceBadge],
  template: `<app-compliance [status]="value()" />`,
})
export class ComplianceCell implements ICellRendererAngularComp {
  protected readonly value = signal<ComplianceStatus | null>(null);
  agInit(params: ICellRendererParams<unknown, ComplianceStatus | null>): void {
    this.value.set(params.value ?? null);
  }
  refresh(params: ICellRendererParams<unknown, ComplianceStatus | null>): boolean {
    this.value.set(params.value ?? null);
    return true;
  }
}

@Component({
  selector: 'app-employee-status-cell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [EmployeeStatusChip],
  template: `
    @if (value(); as s) {
      <app-employee-status [status]="s" />
    }
  `,
})
export class EmployeeStatusCell implements ICellRendererAngularComp {
  protected readonly value = signal<EmployeeStatus | null>(null);
  agInit(params: ICellRendererParams<unknown, EmployeeStatus | null>): void {
    this.value.set(params.value ?? null);
  }
  refresh(params: ICellRendererParams<unknown, EmployeeStatus | null>): boolean {
    this.value.set(params.value ?? null);
    return true;
  }
}
