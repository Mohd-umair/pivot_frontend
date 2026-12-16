import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterLink, RouterLinkActive } from '@angular/router';

import { AuthService } from '../core/auth/auth.service';
import { NAVIGATION } from './navigation';

@Component({
  selector: 'app-sidebar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatListModule, MatIconModule, MatTooltipModule, RouterLink, RouterLinkActive],
  template: `
    <nav aria-label="Main navigation" class="flex flex-col gap-1 py-3">
      @for (section of sections(); track $index) {
        @if (section.title && !collapsed()) {
          <div class="nav-section-title">{{ section.title }}</div>
        }
        <mat-nav-list class="!py-0">
          @for (item of section.items; track item.route) {
            <a
              mat-list-item
              [routerLink]="item.route"
              routerLinkActive="nav-active"
              [attr.aria-label]="item.label"
              [matTooltip]="collapsed() ? item.label : ''"
              matTooltipPosition="right"
            >
              <mat-icon matListItemIcon fontSet="material-symbols-rounded">{{
                item.icon
              }}</mat-icon>
              @if (!collapsed()) {
                <span matListItemTitle>{{ item.label }}</span>
              }
            </a>
          }
        </mat-nav-list>
      }
    </nav>
  `,
  styles: `
    .nav-section-title {
      padding: 12px 24px 4px;
      font: 600 11px/16px var(--app-font);
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--mat-sys-on-surface-variant);
    }
    .nav-active {
      background: var(--mat-sys-secondary-container);
      --mat-list-list-item-label-text-color: var(--mat-sys-on-secondary-container);
      --mat-list-list-item-leading-icon-color: var(--mat-sys-on-secondary-container);
    }
  `,
})
export class Sidebar {
  private readonly auth = inject(AuthService);
  readonly collapsed = input(false);

  /** Hide items (and empty sections) the user has no permission for. */
  protected readonly sections = computed(() => {
    this.auth.user(); // re-evaluate on login/logout
    return NAVIGATION.map((section) => ({
      ...section,
      items: section.items.filter(
        (i) =>
          i.permissions.length === 0 ||
          (i.companyWide
            ? i.permissions.some((p) => this.auth.canCompanyWide(p))
            : this.auth.canAny(i.permissions)),
      ),
    })).filter((section) => section.items.length > 0);
  });
}
