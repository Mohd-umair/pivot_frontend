import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';

import { EnvRibbon } from './layout/env-ribbon';
import { ThemeService } from './core/theme/theme.service';

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, EnvRibbon],
  template: `
    <a class="skip-link" href="#main-content">Skip to content</a>
    <app-env-ribbon />
    <router-outlet />
  `,
  styles: `
    /* Exactly one viewport tall, so the app shell can fill it (full-height sidebar,
       content scrolls inside). Pages taller than the screen (login on a phone) scroll here. */
    :host {
      display: flex;
      flex-direction: column;
      height: 100vh;
      height: 100dvh;
      overflow-y: auto;
    }
    .skip-link {
      position: absolute;
      left: -9999px;
    }
    .skip-link:focus {
      left: 8px;
      top: 8px;
      z-index: 100;
      padding: 8px 12px;
      background: var(--mat-sys-surface);
    }
  `,
})
export class App {
  // Instantiated at start so the saved light/dark choice applies immediately.
  protected readonly theme = inject(ThemeService);
}
