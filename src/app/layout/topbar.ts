import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatBadgeModule } from '@angular/material/badge';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatDividerModule } from '@angular/material/divider';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatSelectModule } from '@angular/material/select';
import { SelectSearch } from '../shared/ui/select-search.directive';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Router } from '@angular/router';

import { AuthService } from '../core/auth/auth.service';
import { ProjectContextService } from '../core/project/project-context.service';
import { ThemeService } from '../core/theme/theme.service';
import { NotificationCenter } from '../core/notifications/notification-center.service';
import { GlobalHelpDialog } from '../shared/ui/help/global-help.dialog';
import { AlertsDialog } from '../shared/ui/notifications/alerts.dialog';
import { ProjectLabelPipe } from '../shared/util/project-label';

@Component({
  selector: 'app-topbar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ProjectLabelPipe,
    MatToolbarModule,
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatSelectModule,
    SelectSearch,
    MatFormFieldModule,
    MatInputModule,
    MatBadgeModule,
    MatTooltipModule,
    MatDividerModule,
  ],
  template: `
    <mat-toolbar class="topbar">
      @if (showMenuButton()) {
        <button
          mat-icon-button
          type="button"
          (click)="toggleMenu.emit()"
          aria-label="Toggle navigation"
        >
          <mat-icon fontSet="material-symbols-rounded">menu</mat-icon>
        </button>
      }

      @if (showLogo()) {
        <img
          src="brand/pivot-logo.png"
          alt="Pivot Engineering & General Contracting"
          class="h-7 ml-2 mr-6 hidden sm:block"
        />
      } @else {
        <span class="w-2"></span>
      }

      @if (auth.can('employees.list.view')) {
        <form class="search hidden md:flex" role="search" (submit)="search($event, query)">
          <mat-icon fontSet="material-symbols-rounded" aria-hidden="true">search</mat-icon>
          <input
            #query
            id="global-search"
            type="search"
            placeholder="Employee no, name or tag code"
            aria-label="Search employees"
            autocomplete="off"
            maxlength="100"
          />
        </form>
      }

      <span class="flex-1"></span>

      <mat-form-field class="project-switcher" subscriptSizing="dynamic" appearance="outline">
        <mat-select
          aria-label="Project"
          [value]="projects.selectedId()"
          (valueChange)="projects.select($event)"
          placeholder="All my projects"
        >
          <mat-option [value]="null">All my projects</mat-option>
          @for (g of projects.groups(); track g.label) {
            <mat-optgroup [label]="g.label">
              @for (p of g.items; track p.id) {
                <mat-option [value]="p.id">{{ p | projectLabel }}</mat-option>
              }
            </mat-optgroup>
          }
        </mat-select>
      </mat-form-field>

      <button
        mat-icon-button
        type="button"
        (click)="openHelp()"
        aria-label="Help: everything I can do"
        matTooltip="Everything I can do"
      >
        <mat-icon fontSet="material-symbols-rounded">contact_support</mat-icon>
      </button>

      <button
        mat-icon-button
        type="button"
        (click)="openAlerts()"
        [attr.aria-label]="bell.unread() ? 'Alerts, ' + bell.unread() + ' new' : 'Alerts'"
        matTooltip="Alerts"
      >
        <mat-icon
          fontSet="material-symbols-rounded"
          [matBadge]="bell.unread() > 99 ? '99+' : bell.unread()"
          [matBadgeHidden]="bell.unread() === 0"
          matBadgeColor="warn"
          matBadgeSize="medium"
          aria-hidden="false"
          >notifications</mat-icon
        >
      </button>

      <button
        mat-icon-button
        type="button"
        (click)="theme.toggle()"
        [attr.aria-label]="theme.isDark() ? 'Light mode' : 'Dark mode'"
      >
        <mat-icon fontSet="material-symbols-rounded">{{
          theme.isDark() ? 'light_mode' : 'dark_mode'
        }}</mat-icon>
      </button>

      <button
        mat-button
        type="button"
        [matMenuTriggerFor]="userMenu"
        class="!ml-1"
        aria-label="User menu"
      >
        <span class="avatar" aria-hidden="true">{{ initials() }}</span>
        <span class="hidden lg:inline ml-2">{{ auth.user()?.name }}</span>
      </button>
      <mat-menu #userMenu="matMenu" xPosition="before">
        <div class="px-4 py-2 text-sm">
          <div class="font-semibold">{{ auth.user()?.name }}</div>
          <div class="opacity-70">{{ auth.user()?.email }}</div>
        </div>
        <mat-divider />
        <button mat-menu-item type="button" (click)="changePassword()">
          <mat-icon fontSet="material-symbols-rounded">key</mat-icon>
          <span>Change password</span>
        </button>
        <button mat-menu-item type="button" (click)="logout()">
          <mat-icon fontSet="material-symbols-rounded">logout</mat-icon>
          <span>Sign out</span>
        </button>
      </mat-menu>
    </mat-toolbar>
  `,
  styles: `
    .topbar {
      position: sticky;
      top: 0;
      z-index: 10;
      height: 64px;
      gap: 4px;
      background: var(--mat-sys-surface);
      border-bottom: 1px solid var(--mat-sys-outline-variant);
    }
    .search {
      align-items: center;
      gap: 8px;
      width: min(420px, 40vw);
      height: 40px;
      padding: 0 12px;
      border-radius: 8px;
      background: var(--mat-sys-surface-container-high);
      color: var(--mat-sys-on-surface-variant);
    }
    .search input {
      flex: 1;
      border: 0;
      outline: 0;
      background: transparent;
      font: inherit;
      font-size: 14px;
      color: var(--mat-sys-on-surface);
    }
    .project-switcher {
      width: 240px;
      --mat-form-field-container-height: 40px;
      --mat-form-field-container-vertical-padding: 8px;
      font-size: 14px;
    }
    .avatar {
      display: inline-grid;
      place-items: center;
      width: 32px;
      height: 32px;
      border-radius: 50%;
      background: var(--mat-sys-primary);
      color: var(--mat-sys-on-primary);
      font-size: 13px;
      font-weight: 600;
    }
  `,
})
export class Topbar {
  protected readonly auth = inject(AuthService);
  protected readonly projects = inject(ProjectContextService);
  protected readonly theme = inject(ThemeService);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  protected readonly bell = inject(NotificationCenter);

  readonly toggleMenu = output();

  constructor() {
    // The number on the bell: now, then every few minutes while signed in.
    this.bell.watch().pipe(takeUntilDestroyed()).subscribe();
  }
  /** The logo lives in the sidebar on desktop; on mobile the drawer is hidden, so show it here. */
  readonly showLogo = input(true);
  /** Off when there is no sidebar to open (a new password is still owed). */
  readonly showMenuButton = input(true);

  protected initials(): string {
    const name = this.auth.user()?.name ?? '';
    return name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('');
  }

  /** Opens the employee list filtered by the text (Enter in the top bar). */
  protected search(event: Event, input: HTMLInputElement): void {
    event.preventDefault();
    const text = input.value.trim().slice(0, 100);
    if (!text) return;
    input.value = '';
    void this.router.navigate(['/employees'], { queryParams: { search: text } });
  }

  /** Global help: everything this user can do in the app, all roles merged. */
  protected openHelp(): void {
    GlobalHelpDialog.open(this.dialog);
  }

  /** The bell: this morning's alerts and older ones. */
  protected openAlerts(): void {
    AlertsDialog.open(this.dialog);
  }

  protected changePassword(): void {
    void this.router.navigate(['/change-password']);
  }

  protected logout(): void {
    this.auth.logout().subscribe(() => {
      this.projects.reset();
      void this.router.navigate(['/login']);
    });
  }
}
