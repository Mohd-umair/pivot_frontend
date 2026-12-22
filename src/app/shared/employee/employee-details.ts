import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { Field, FieldGrid } from '../ui/field';
import { ProjectLabelPipe, ProjectLike } from '../util/project-label';
import {
  CONTRACT_LABELS,
  ContractType,
  EmployeeStatus,
  EmployeeStatusChip,
} from './employee-status';

/** What the block shows. A full `Employee` or a list row can be passed as it is. */
export interface EmployeeSummary {
  readonly full_name: string;
  readonly employee_no: string;
  readonly contract_type: ContractType;
  readonly position: { readonly title: string } | null;
  readonly status: EmployeeStatus;
  readonly project: ProjectLike | null;
}

/**
 * Who a popup is about. Every popup that adds or edits something for one
 * employee starts with this block, first inside its `dialog-fields`:
 *
 *   <app-employee-details [employee]="data.employee" />
 */
@Component({
  selector: 'app-employee-details',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [EmployeeStatusChip, Field, FieldGrid, ProjectLabelPipe],
  host: { role: 'group', 'aria-label': 'Employee details' },
  template: `
    @let e = employee();
    <app-field-grid>
      <app-field class="name" label="Full name" [value]="e.full_name" />
      <app-field label="Employee no." [value]="e.employee_no" mono />
      <app-field label="Contract" [value]="contractLabels[e.contract_type]" />
      <app-field label="Position" [value]="e.position?.title" />
      <app-field label="Status"><app-employee-status [status]="e.status" /></app-field>
      <app-field
        wide
        label="Current project"
        [value]="e.project | projectLabel"
        emptyText="No project"
      />
    </app-field-grid>
  `,
  styles: `
    :host {
      display: block;
      margin-bottom: 16px;
      padding: 14px 16px;
      border: 1px solid var(--app-card-border);
      border-radius: 8px;
      background: var(--app-card-head-bg);
    }
    /* Long names stay on one line: two of the three columns (8 of 12). */
    .name {
      grid-column: span 2;
    }
  `,
})
export class EmployeeDetails {
  readonly employee = input.required<EmployeeSummary>();
  protected readonly contractLabels = CONTRACT_LABELS;
}
