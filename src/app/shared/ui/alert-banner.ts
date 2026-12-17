import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

export type BannerTone = 'warning' | 'danger' | 'info';

const ICONS: Record<BannerTone, string> = {
  warning: 'warning',
  danger: 'error',
  info: 'info',
};

/**
 * Full-width strip above a page's cards: icon, a bold message, and optional
 * chips or buttons after it (projected).
 *
 *   <app-alert-banner tone="warning" message="Profile incomplete. Still to fill in:">
 *     <button appChip type="button">Health</button>
 *   </app-alert-banner>
 */
@Component({
  selector: 'app-alert-banner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule],
  host: { role: 'status', '[attr.data-tone]': 'tone()' },
  template: `
    <mat-icon class="icon" aria-hidden="true">{{ iconName() }}</mat-icon>
    <span class="message">{{ message() }}</span>
    <span class="extra"><ng-content /></span>
  `,
  styles: `
    :host {
      --bg: var(--app-banner-warning-bg);
      --border: var(--app-banner-warning-border);
      --ink: var(--app-banner-warning-ink);
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 12px;
      padding: 14px var(--app-card-pad-x);
      border: 1px solid var(--border);
      border-radius: var(--app-card-radius);
      background: var(--bg);
      color: var(--ink);
    }
    :host([data-tone='danger']) {
      --bg: var(--app-banner-danger-bg);
      --border: var(--app-banner-danger-border);
      --ink: var(--app-banner-danger-ink);
    }
    :host([data-tone='info']) {
      --bg: var(--app-banner-info-bg);
      --border: var(--app-banner-info-border);
      --ink: var(--app-banner-info-ink);
    }
    .icon {
      width: 20px;
      height: 20px;
      font-size: 20px;
    }
    .message {
      font-weight: 600;
    }
    .extra {
      display: inline-flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .extra:empty {
      display: none;
    }
  `,
})
export class AlertBanner {
  readonly tone = input<BannerTone>('warning');
  readonly message = input.required<string>();
  readonly icon = input<string | null>(null);
  protected readonly iconName = computed(() => this.icon() ?? ICONS[this.tone()]);
}
