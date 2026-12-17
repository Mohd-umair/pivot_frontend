import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { Pill, Tone as PillTone } from '../../../shared/ui/pill';
import { projectLabel } from '../../../shared/util/project-label';

import { AdminUser, RoleAssignment } from '../admin.models';

type Tone = 'valid' | 'due' | 'overdue' | 'missing';

const PILL_TONES: Record<Tone, PillTone> = {
  valid: 'success',
  due: 'warning',
  overdue: 'danger',
  missing: 'neutral',
};

/** Small status label, drawn as the shared <app-pill> (the words say it). */
@Component({
  selector: 'app-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Pill],
  template: `<app-pill [tone]="pillTone()" [attr.data-tone]="tone()">{{ label() }}</app-pill>`,
  styles: `
    :host {
      display: inline-flex;
      vertical-align: middle;
    }
  `,
})
export class Badge {
  readonly label = input.required<string>();
  /** Kept for callers; pills show words only. */
  readonly icon = input<string>('');
  readonly tone = input<Tone>('missing');
  protected readonly pillTone = computed(() => PILL_TONES[this.tone()]);
}

/** Account status, in priority order: Inactive > Locked > Active. */
@Component({
  selector: 'app-user-status',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Badge],
  template: `
    <span class="inline-flex flex-wrap gap-1">
      <app-badge [label]="main().label" [icon]="main().icon" [tone]="main().tone" />
      @if (user().must_change_password && user().is_active) {
        <app-badge label="Password change pending" icon="key" tone="due" />
      }
    </span>
  `,
})
export class UserStatus {
  readonly user =
    input.required<Pick<AdminUser, 'is_active' | 'is_locked' | 'must_change_password'>>();

  protected readonly main = computed((): { label: string; icon: string; tone: Tone } => {
    const u = this.user();
    if (!u.is_active) return { label: 'Inactive', icon: 'block', tone: 'missing' };
    if (u.is_locked) return { label: 'Locked', icon: 'lock', tone: 'overdue' };
    return { label: 'Active', icon: 'check_circle', tone: 'valid' };
  });
}

/** "HSE Admin · P172C" with the role's identity dot; dimmed when not in force. */
@Component({
  selector: 'app-role-chip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span
      class="chip"
      [class.chip--off]="!assignment().is_current"
      [title]="assignment().is_current ? scopeLong() : scopeLong() + ' (not in force)'"
    >
      <span class="dot" [style.background]="assignment().role.colour" aria-hidden="true"></span>
      {{ assignment().role.name }}
      <span class="scope">· {{ scopeShort() }}</span>
      @if (!assignment().is_current) {
        <span class="sr-only">(not in force)</span>
      }
    </span>
  `,
  styles: `
    .chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 1px 8px;
      border-radius: 6px;
      border: 1px solid var(--mat-sys-outline-variant);
      font-size: 12px;
      line-height: 20px;
      white-space: nowrap;
    }
    .chip--off {
      opacity: 0.6;
      border-style: dashed;
    }
    .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      flex: none;
    }
    .scope {
      color: var(--mat-sys-on-surface-variant);
    }
    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip: rect(0 0 0 0);
    }
  `,
})
export class RoleChip {
  readonly assignment = input.required<RoleAssignment>();
  protected readonly scopeShort = computed(() => this.assignment().project?.code ?? 'All projects');
  protected readonly scopeLong = computed(() => {
    const p = this.assignment().project;
    return p ? projectLabel(p) : 'All projects';
  });
}
