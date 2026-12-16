import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

export type ComplianceStatus = 'valid' | 'due_soon' | 'overdue' | 'missing';

const META: Record<ComplianceStatus, { label: string; icon: string }> = {
  valid: { label: 'Valid', icon: 'check_circle' },
  due_soon: { label: 'Due soon', icon: 'schedule' },
  overdue: { label: 'Overdue', icon: 'error' },
  missing: { label: 'Missing', icon: 'help' },
};

/** Compliance status: ALWAYS icon + label, never colour alone (accessibility). */
@Component({
  selector: 'app-status-pill',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule],
  template: `
    <span class="pill" [attr.data-status]="status()">
      <mat-icon fontSet="material-symbols-rounded" aria-hidden="true">{{ meta().icon }}</mat-icon>
      {{ meta().label }}
    </span>
  `,
  styles: `
    :host {
      display: inline-flex;
      vertical-align: middle;
    }
    .pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 10px 2px 6px;
      border-radius: 999px;
      font: 500 12px/20px var(--app-font);
      color: var(--c);
      background: color-mix(in srgb, var(--c) 12%, transparent);
    }
    mat-icon {
      width: 16px;
      height: 16px;
      font-size: 16px;
    }
    [data-status='valid'] {
      --c: var(--status-valid);
    }
    [data-status='due_soon'] {
      --c: var(--status-due);
    }
    [data-status='overdue'] {
      --c: var(--status-overdue);
    }
    [data-status='missing'] {
      --c: var(--status-missing);
    }
  `,
})
export class StatusPill {
  readonly status = input.required<ComplianceStatus>();
  protected readonly meta = computed(() => META[this.status()]);
}
