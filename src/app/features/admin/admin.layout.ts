import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatTabsModule } from '@angular/material/tabs';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

import { AuthService } from '../../core/auth/auth.service';
import { MenuService } from '../../core/menu/menu.service';
import { sectionsInMenu } from './admin.sections';

/** Administration area: one tab per section the user may open. */
@Component({
  selector: 'app-admin-layout',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatTabsModule, RouterLink, RouterLinkActive, RouterOutlet],
  template: `
    <nav mat-tab-nav-bar [tabPanel]="panel" aria-label="Administration sections" class="mb-6">
      @for (s of sections(); track s.path) {
        <a
          mat-tab-link
          [routerLink]="s.path"
          routerLinkActive
          [routerLinkActiveOptions]="{ exact: s.exact ?? false }"
          #rla="routerLinkActive"
          [active]="rla.isActive"
          >{{ s.label }}</a
        >
      }
    </nav>
    <mat-tab-nav-panel #panel>
      <router-outlet />
    </mat-tab-nav-panel>
  `,
})
export class AdminLayout {
  private readonly auth = inject(AuthService);
  private readonly menu = inject(MenuService);
  // auth.can() reads session signals, so this recomputes when the session changes.
  protected readonly sections = computed(() =>
    sectionsInMenu(this.menu.items()).filter((s) => this.auth.canAny(s.permissions)),
  );
}
