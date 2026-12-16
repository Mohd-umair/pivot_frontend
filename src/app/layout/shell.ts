import { BreakpointObserver } from '@angular/cdk/layout';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatSidenavModule } from '@angular/material/sidenav';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';

import { IdleTimeoutService } from '../core/auth/idle-timeout.service';
import { ProjectContextService } from '../core/project/project-context.service';
import { Sidebar } from './sidebar';
import { Topbar } from './topbar';

/**
 * Authenticated app frame: top bar + collapsible sidebar + content.
 * Under 1024 px the sidebar becomes an overlay drawer.
 */
@Component({
  selector: 'app-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatSidenavModule, RouterOutlet, Sidebar, Topbar],
  template: `
    <app-topbar (toggleMenu)="toggle()" />
    <mat-sidenav-container class="shell-container">
      <mat-sidenav
        [mode]="isMobile() ? 'over' : 'side'"
        [opened]="isMobile() ? mobileOpen() : true"
        (closedStart)="mobileOpen.set(false)"
        [class.collapsed]="!isMobile() && collapsed()"
        class="shell-sidenav"
      >
        <app-sidebar [collapsed]="!isMobile() && collapsed()" />
      </mat-sidenav>
      <mat-sidenav-content>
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
    .shell-sidenav {
      width: 248px;
      border-right: 1px solid var(--mat-sys-outline-variant);
      background: var(--mat-sys-surface);
      transition: width 150ms ease;
    }
    .shell-sidenav.collapsed {
      width: 72px;
    }
  `,
})
export class Shell implements OnInit {
  private readonly projects = inject(ProjectContextService);
  private readonly idle = inject(IdleTimeoutService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router);

  protected readonly isMobile = toSignal(
    inject(BreakpointObserver)
      .observe('(max-width: 1023.98px)')
      .pipe(map((s) => s.matches)),
    { initialValue: false },
  );
  protected readonly collapsed = signal(false);
  protected readonly mobileOpen = signal(false);

  constructor() {
    // Close the mobile drawer after navigating.
    this.router.events
      .pipe(
        filter((e) => e instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.mobileOpen.set(false));
  }

  ngOnInit(): void {
    this.projects.load();
    this.idle.start(this.destroyRef);
  }

  protected toggle(): void {
    if (this.isMobile()) this.mobileOpen.update((o) => !o);
    else this.collapsed.update((c) => !c);
  }
}
