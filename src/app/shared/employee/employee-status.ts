import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { Pill, Tone } from '../ui/pill';

export type ContractType = 'LABOUR' | 'STAFF';
export type EmployeeStatus = 'active' | 'on_leave' | 'left';

export const CONTRACT_LABELS: Record<ContractType, string> = { LABOUR: 'Labour', STAFF: 'Staff' };
export const STATUS_LABELS: Record<EmployeeStatus, string> = {
  active: 'Active',
  on_leave: 'On leave',
  left: 'Left',
};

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
