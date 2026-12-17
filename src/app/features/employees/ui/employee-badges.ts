import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { ICellRendererAngularComp } from 'ag-grid-angular';
import { ICellRendererParams } from 'ag-grid-community';

import { Pill, Tone } from '../../../shared/ui/pill';
import { ComplianceStatus, StatusPill } from '../../../shared/ui/status-pill';
import { EmployeeStatus, STATUS_LABELS } from '../employees.models';

const STATUS_TONES: Record<EmployeeStatus, Tone> = {
  active: 'success',
  on_leave: 'warning',
  left: 'neutral',
};

/** Employment status as a pill with a dot ("● Active"). */
@Component({
  selector: 'app-employee-status',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Pill],
  template: `<app-pill dot [tone]="tone()" [attr.data-status]="status()">{{ label() }}</app-pill>`,
  styles: `
    :host {
      display: inline-flex;
      vertical-align: middle;
    }
  `,
})
export class EmployeeStatusChip {
  readonly status = input.required<EmployeeStatus>();
  protected readonly tone = computed(() => STATUS_TONES[this.status()]);
  protected readonly label = computed(() => STATUS_LABELS[this.status()]);
}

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
