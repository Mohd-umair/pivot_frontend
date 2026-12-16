import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';

import { APP_CONFIG } from '../core/config/app-config';

/** DEV (purple) / STAGING (amber) ribbon so nobody mistakes a test system for production. */
@Component({
  selector: 'app-env-ribbon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (label()) {
      <div
        class="env-ribbon"
        [class.env-ribbon--dev]="label() === 'DEV'"
        [class.env-ribbon--staging]="label() === 'STAGING'"
        role="status"
      >
        {{ label() }} environment · test data only
      </div>
    }
  `,
  styles: `
    .env-ribbon {
      font: 600 11px/20px var(--app-font);
      letter-spacing: 0.08em;
      text-align: center;
      color: #fff;
      text-transform: uppercase;
    }
    .env-ribbon--dev {
      background: #6a1b9a;
    }
    .env-ribbon--staging {
      background: #b26a00;
    }
  `,
})
export class EnvRibbon {
  private readonly env = inject(APP_CONFIG).envName;
  protected readonly label = computed(() =>
    this.env === 'development' ? 'DEV' : this.env === 'staging' ? 'STAGING' : null,
  );
}
