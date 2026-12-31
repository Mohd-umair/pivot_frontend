import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDividerModule } from '@angular/material/divider';
import { MatIconModule } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { filter, map } from 'rxjs';

import { MenuService } from '../core/menu/menu.service';
import { MenuNode, containsUrl, railNodes, groupPath } from '../core/menu/menu.models';

/**
 * Sidebar drawn from the database menu (GET /me/menu), any depth:
 * sections = headings, groups = expandable, links = Angular route or external URL.
 * Adding a page to the menu is a menu_items row, not a code change here.
 */
@Component({
  selector: 'app-sidebar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet,
    MatButtonModule,
    MatDividerModule,
    MatListModule,
    MatIconModule,
    MatProgressBarModule,
    MatTooltipModule,
    RouterLink,
    RouterLinkActive,
  ],
  template: `
    <nav aria-label="Main navigation" class="flex flex-col gap-1 py-3">
      @switch (menu.status()) {
        @case ('loading') {
          <mat-progress-bar mode="indeterminate" aria-label="Loading menu" />
        }
        @case ('error') {
          <div class="flex flex-col items-start gap-2 px-6 py-3 text-sm" role="alert">
            @if (!collapsed()) {
              <span>Menu could not be loaded.</span>
            }
            <button mat-stroked-button type="button" (click)="menu.reload()">
              <mat-icon fontSet="material-symbols-rounded">refresh</mat-icon>
              @if (!collapsed()) {
                Retry
              }
            </button>
          </div>
        }
      }
      <ng-container
        [ngTemplateOutlet]="list"
        [ngTemplateOutletContext]="{ $implicit: nodes(), depth: 0 }"
      />
    </nav>

    <ng-template #list let-nodes let-depth="depth">
      <mat-nav-list class="!py-0" [class.nav-nested]="depth > 0">
        @for (node of asNodes(nodes); track node.id; let first = $first) {
          @switch (node.type) {
            @case ('section') {
              @if (!collapsed()) {
                <div class="nav-section-title">{{ node.label }}</div>
              } @else if (!first || depth > 0) {
                <mat-divider class="!my-2" />
              }
              <ng-container
                [ngTemplateOutlet]="list"
                [ngTemplateOutletContext]="{ $implicit: node.children, depth: depth }"
              />
            }
            @case ('group') {
              <a
                mat-list-item
                role="button"
                tabindex="0"
                (click)="toggle(node)"
                (keydown.enter)="toggle(node)"
                (keydown.space)="$event.preventDefault(); toggle(node)"
                [attr.aria-expanded]="isOpen(node)"
                [class.nav-group-active]="hasActiveChild(node)"
              >
                <mat-icon matListItemIcon fontSet="material-symbols-rounded">{{
                  node.icon ?? 'folder'
                }}</mat-icon>
                <span matListItemTitle>{{ node.label }}</span>
                <mat-icon
                  matListItemMeta
                  fontSet="material-symbols-rounded"
                  class="nav-meta-icon nav-chevron"
                  [class.nav-chevron--open]="isOpen(node)"
                  >expand_more</mat-icon
                >
              </a>
              <!-- Always drawn, so closing can animate too; inert keeps closed links out of reach. -->
              <div
                class="nav-children"
                [class.nav-children--open]="isOpen(node)"
                [inert]="!isOpen(node)"
              >
                <div class="nav-children__inner">
                  <ng-container
                    [ngTemplateOutlet]="list"
                    [ngTemplateOutletContext]="{ $implicit: node.children, depth: depth + 1 }"
                  />
                </div>
              </div>
            }
            @default {
              @if (node.route) {
                <a
                  mat-list-item
                  [routerLink]="node.route"
                  routerLinkActive="nav-active"
                  [attr.aria-label]="node.label"
                  [matTooltip]="collapsed() ? node.label : ''"
                  matTooltipPosition="right"
                >
                  <mat-icon matListItemIcon fontSet="material-symbols-rounded">{{
                    node.icon ?? 'chevron_right'
                  }}</mat-icon>
                  @if (!collapsed()) {
                    <span matListItemTitle>{{ node.label }}</span>
                  }
                </a>
              } @else if (node.external_url) {
                <a
                  mat-list-item
                  [href]="node.external_url"
                  [attr.target]="node.open_in_new_tab ? '_blank' : null"
                  [attr.rel]="node.open_in_new_tab ? 'noopener noreferrer' : null"
                  [attr.aria-label]="node.label"
                  [matTooltip]="collapsed() ? node.label : ''"
                  matTooltipPosition="right"
                >
                  <mat-icon matListItemIcon fontSet="material-symbols-rounded">{{
                    node.icon ?? 'chevron_right'
                  }}</mat-icon>
                  @if (!collapsed()) {
                    <span matListItemTitle>{{ node.label }}</span>
                  }
                  @if (!collapsed() && node.open_in_new_tab) {
                    <mat-icon
                      matListItemMeta
                      fontSet="material-symbols-rounded"
                      class="nav-meta-icon"
                      >open_in_new</mat-icon
                    >
                  }
                </a>
              }
            }
          }
        }
      </mat-nav-list>
    </ng-template>
  `,
  styles: `
    /* Light text on the navy sidebar (shell). */
    :host {
      display: block;
      --mat-list-list-item-label-text-color: var(--app-nav-fg);
      --mat-list-list-item-leading-icon-color: var(--app-nav-fg);
      --mat-list-list-item-trailing-icon-color: var(--app-nav-fg);
      --mat-list-list-item-hover-label-text-color: #fff;
      --mat-list-list-item-hover-leading-icon-color: #fff;
      --mat-list-list-item-focus-label-text-color: #fff;
      --mat-list-list-item-hover-state-layer-color: #fff;
      --mat-list-list-item-focus-state-layer-color: #fff;
      --mat-list-list-item-label-text-weight: 500;
      --mat-divider-color: var(--app-nav-divider);
    }
    mat-nav-list a[mat-list-item] {
      margin: 0 12px;
      width: auto;
      padding-inline-end: 8px; /* room for the longest labels inside a group */
      border-radius: 8px;
    }
    /* A long label goes on two lines; it is never cut off with dots. */
    mat-nav-list a[mat-list-item] [matListItemTitle] {
      white-space: normal;
      line-height: 18px;
    }
    .nav-section-title {
      padding: 16px 24px 6px;
      font: 600 11px/16px var(--app-font);
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--app-nav-muted);
    }
    .nav-nested {
      padding-inline-start: 16px;
    }
    /* Opening and closing a group: the row grows from 0 to the height of its links. */
    .nav-children {
      display: grid;
      grid-template-rows: 0fr;
      opacity: 0;
      visibility: hidden;
      transition:
        grid-template-rows 220ms ease,
        opacity 220ms ease,
        visibility 220ms;
    }
    .nav-children--open {
      grid-template-rows: 1fr;
      opacity: 1;
      visibility: visible;
    }
    .nav-children__inner {
      min-height: 0;
      overflow: hidden;
    }
    .nav-chevron {
      transition: transform 220ms ease;
    }
    .nav-chevron--open {
      transform: rotate(180deg);
    }
    @media (prefers-reduced-motion: reduce) {
      .nav-children,
      .nav-chevron {
        transition: none;
      }
    }
    /* The list's trailing slot sets a text font; keep the icon font there. */
    .nav-meta-icon {
      color: var(--app-nav-fg) !important;
      font-family: 'Material Symbols Rounded' !important;
      font-size: 20px !important;
      width: 20px;
      height: 20px;
    }
    .nav-active {
      background: var(--app-nav-active-bg);
      --mat-list-list-item-label-text-color: #fff;
      --mat-list-list-item-leading-icon-color: #fff;
      --mat-list-list-item-label-text-weight: 600;
    }
    .nav-group-active {
      --mat-list-list-item-label-text-color: #fff;
      --mat-list-list-item-leading-icon-color: #fff;
    }
  `,
})
export class Sidebar {
  protected readonly menu = inject(MenuService);
  private readonly router = inject(Router);
  readonly collapsed = input(false);

  /** Icon-only rail cannot expand groups, so their links are shown inline there. */
  protected readonly nodes = computed(() =>
    this.collapsed() ? railNodes(this.menu.items()) : this.menu.items(),
  );

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  /** The groups around the current page, as a string so it only changes with the group. */
  private readonly pageGroups = computed(() =>
    groupPath(this.menu.items(), (g) => this.hasActiveChild(g)).join(','),
  );

  /**
   * Open groups: one group and the groups around it, so opening one closes the others.
   * Going to a page in another group opens that group; a page in no group changes nothing.
   */
  private readonly openGroups = linkedSignal<string, readonly number[]>({
    source: this.pageGroups,
    computation: (page, previous) =>
      page === '' ? (previous?.value ?? []) : page.split(',').map(Number),
  });

  protected isOpen(node: MenuNode): boolean {
    return this.openGroups().includes(node.id);
  }

  protected hasActiveChild(node: MenuNode): boolean {
    return containsUrl(node, this.url());
  }

  protected toggle(node: MenuNode): void {
    const path = groupPath(this.menu.items(), (g) => g.id === node.id);
    this.openGroups.set(this.isOpen(node) ? path.filter((id) => id !== node.id) : path);
  }

  /** Types the template variable (ng-template context is untyped). */
  protected asNodes(nodes: readonly MenuNode[]): readonly MenuNode[] {
    return nodes;
  }
}
