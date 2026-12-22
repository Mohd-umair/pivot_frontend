import { ChangeDetectionStrategy, Component, input, signal } from '@angular/core';
import { ICellRendererAngularComp } from 'ag-grid-angular';
import { ICellRendererParams } from 'ag-grid-community';

import { EmployeeStatus, EmployeeStatusChip } from '../../../shared/employee/employee-status';
import { Pill } from '../../../shared/ui/pill';
import { ComplianceStatus, StatusPill } from '../../../shared/ui/status-pill';

export { EmployeeStatusChip };

/** "Not tracked" when there is no status (employees who are not active). */
@Component({
  selector: 'app-compliance',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Pill, StatusPill],
  template: `
    @if (status(); as s) {
      <app-status-pill [status]="s" />
    } @else {
      <app-pill tone="neutral">Not tracked</app-pill>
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
