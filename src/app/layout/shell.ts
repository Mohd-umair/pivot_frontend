import { BreakpointObserver } from '@angular/cdk/layout';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Injector,
  OnInit,
  afterNextRender,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatSidenavContainer, MatSidenavModule } from '@angular/material/sidenav';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';

import { AuthService } from '../core/auth/auth.service';
import { IdleTimeoutService } from '../core/auth/idle-timeout.service';
import { ProjectContextService } from '../core/project/project-context.service';
import { Sidebar } from './sidebar';
import { Topbar } from './topbar';

/**
 * Authenticated app frame: full-height navy sidebar (brand + menu) beside
 * the top bar and content.
 * Under 1024 px the sidebar becomes an overlay drawer.
 * No sidebar while the user must set a new password: no page is open to them yet.
 */
@Component({
  selector: 'app-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatSidenavModule, RouterLink, RouterOutlet, Sidebar, Topbar],
  template: `
    <mat-sidenav-container class="shell-container">
      @if (auth.canUseApp()) {
        <mat-sidenav
          [mode]="isMobile() ? 'over' : 'side'"
          [opened]="isMobile() ? mobileOpen() : true"
          (closedStart)="mobileOpen.set(false)"
          [class.collapsed]="!isMobile() && collapsed()"
          class="shell-sidenav"
          (transitionend)="fitContent()"
        >
          <a
            routerLink="/dashboard"
            class="brand"
            [class.brand--collapsed]="!isMobile() && collapsed()"
          >
            <span class="brand__name">{{ !isMobile() && collapsed() ? 'P' : 'PIVOT' }}</span>
            @if (isMobile() || !collapsed()) {
              <span class="brand__tagline">Engineering &amp; General Contracting</span>
            }
          </a>
          <app-sidebar [collapsed]="!isMobile() && collapsed()" />
        </mat-sidenav>
      }
      <mat-sidenav-content>
        <app-topbar
          [showLogo]="isMobile() || !auth.canUseApp()"
          [showMenuButton]="auth.canUseApp()"
          (toggleMenu)="toggle()"
        />
        <main id="main-content" class="mx-auto max-w-[1600px] p-4 md:p-6">
          <router-outlet />
        </main>
      </mat-sidenav-content>
    </mat-sidenav-container>
  `,
  styles: `
    /* Fills the rest of the viewport below the env ribbon; min-height: 0 lets the
       sidenav container (not the page) own the scrolling. */
    :host {
      display: flex;
      flex-direction: column;
      flex: 1 1 auto;
      min-height: 0;
    }
    .shell-container {
      flex: 1 1 auto;
      min-height: 0;
      background: var(--mat-sys-surface-container-low);
    }
    /* Dark navy sidebar in both themes; the brand sits on top of it. */
    .shell-sidenav {
      width: 248px;
      border-right: 0;
      border-radius: 0;
      background: var(--app-nav-bg);
      color: var(--app-nav-fg);
      transition: width 150ms ease;
    }
    .brand {
      display: flex;
      flex-direction: column;
      gap: 4px;
      margin: 0 16px;
      padding: 24px 8px 16px;
      border-bottom: 1px solid var(--app-nav-divider);
      color: #fff;
      text-decoration: none;
    }
    .brand--collapsed {
      align-items: center;
      margin: 0 8px;
      padding-inline: 0;
    }
    .brand__name {
      font: 700 26px/1 var(--app-font);
      letter-spacing: 0.18em;
    }
    .brand--collapsed .brand__name {
      letter-spacing: 0;
    }
    .brand__tagline {
      font: 600 10px/14px var(--app-font);
      letter-spacing: 0.1em;
      text-transform: uppercase;
      color: var(--app-nav-muted);
    }
    .shell-sidenav.collapsed {
      width: 72px;
    }
  `,
})
export class Shell implements OnInit {
  protected readonly auth = inject(AuthService);
  private readonly projects = inject(ProjectContextService);
  private readonly idle = inject(IdleTimeoutService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly container = viewChild.required(MatSidenavContainer);

  protected readonly isMobile = toSignal(
    inject(BreakpointObserver)
      .observe('(max-width: 1023.98px)')
      .pipe(map((s) => s.matches)),
    { initialValue: false },
  );
  protected readonly collapsed = signal(false);
  protected readonly mobileOpen = signal(false);

  constructor() {
    // On sign-in, or right after a forced password change.
    effect(() => {
      if (this.auth.canUseApp()) untracked(() => this.projects.load());
    });
    // Close the mobile drawer after navigating.
    this.router.events
      .pipe(
        filter((e) => e instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.mobileOpen.set(false));
  }

  ngOnInit(): void {
    this.idle.start(this.destroyRef);
  }

  protected toggle(): void {
    if (this.isMobile()) this.mobileOpen.update((o) => !o);
    else {
      this.collapsed.update((c) => !c);
      afterNextRender(() => this.fitContent(), { injector: this.injector });
    }
  }

  /**
   * The sidenav container sets the content's left margin from the sidebar's
   * width only when it opens or closes, so after collapsing or expanding
   * (and again when the width animation ends) it is told to measure again;
   * otherwise a gap stays where the wide sidebar was.
   */
  protected fitContent(): void {
    this.container().updateContentMargins();
  }
}
