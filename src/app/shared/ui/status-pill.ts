import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { Pill, Tone } from './pill';

export type ComplianceStatus = 'valid' | 'due_soon' | 'overdue' | 'missing';

const META: Record<ComplianceStatus, { label: string; tone: Tone }> = {
  valid: { label: 'Valid', tone: 'success' },
  due_soon: { label: 'Due soon', tone: 'warning' },
  overdue: { label: 'Overdue', tone: 'danger' },
  missing: { label: 'Missing', tone: 'danger' },
};

/** Compliance status as an <app-pill>: the label says it, colour only helps. */
@Component({
  selector: 'app-status-pill',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Pill],
  template: `<app-pill [tone]="meta().tone" [attr.data-status]="status()">{{
    meta().label
  }}</app-pill>`,
  styles: `
    :host {
      display: inline-flex;
      vertical-align: middle;
    }
  `,
})
export class StatusPill {
  readonly status = input.required<ComplianceStatus>();
  protected readonly meta = computed(() => META[this.status()]);
}
