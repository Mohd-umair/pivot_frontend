import {
  ChangeDetectionStrategy,
  Component,
  computed,
  contentChildren,
  input,
} from '@angular/core';

/** One box of the header's stat strip: a small label above its value. */
@Component({
  selector: 'app-header-stat',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="label">{{ label() }}</div>
    <div class="value"><ng-content /></div>
  `,
  styles: `
    :host {
      display: block;
      flex: 1 1 160px;
      min-width: 0;
      padding: 14px var(--app-card-pad-x);
      /* Lines on the left and top; the strip clips the outer ones, so they show
         only between boxes however the boxes wrap. */
      box-shadow:
        -1px 0 0 var(--app-rule),
        0 -1px 0 var(--app-rule);
    }
    .label {
      font-size: 12px;
      line-height: 16px;
      color: var(--app-label);
    }
    .value {
      margin-top: 6px;
      min-height: 22px;
      display: flex;
      align-items: center;
      overflow-wrap: anywhere;
    }
  `,
})
export class HeaderStat {
  readonly label = input.required<string>();
}

/**
 * Top card of a detail page: square avatar (photo or initials), title with
 * badges, a meta line, a second line, actions on the right, and an optional
 * strip of <app-header-stat>s along the bottom.
 *
 * Slots: [headerBadges] after the title, [headerMeta] (one or more items,
 * dot-separated), [headerSub] the line below, [headerActions] on the right.
 */
@Component({
  selector: 'app-entity-header',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="top">
      <div class="avatar" aria-hidden="true" [style.background]="color()">
        @if (photo(); as src) {
          <img [src]="src" alt="" />
        } @else {
          {{ shownInitials() }}
        }
      </div>
      <div class="main">
        <div class="title-row">
          <h1 class="title">{{ title() }}</h1>
          <ng-content select="[headerBadges]" />
        </div>
        <div class="meta"><ng-content select="[headerMeta]" /></div>
        <div class="sub"><ng-content select="[headerSub]" /></div>
      </div>
      <div class="actions"><ng-content select="[headerActions]" /></div>
    </div>
    @if (stats().length > 0) {
      <div class="stats"><ng-content select="app-header-stat" /></div>
    }
  `,
  styles: `
    :host {
      display: block;
      border-radius: var(--app-card-radius);
      background: var(--app-card-bg);
      border: 1px solid var(--app-card-border);
    }
    .top {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      gap: 16px 20px;
      padding: 22px var(--app-card-pad-x);
    }
    .avatar {
      display: grid;
      place-items: center;
      flex: none;
      width: 72px;
      height: 72px;
      overflow: hidden;
      border-radius: 12px;
      background: var(--app-nav-bg);
      color: #fff;
      font: 700 24px/1 var(--app-font);
      letter-spacing: 0.02em;
    }
    .avatar img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .main {
      flex: 1 1 280px;
      min-width: 0;
    }
    .title-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px 12px;
    }
    .title {
      margin: 0;
      font: 700 24px/32px var(--app-font);
      letter-spacing: -0.01em;
    }
    .meta,
    .sub {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px 0;
      font-size: 13px;
      color: var(--app-label);
    }
    .meta {
      margin-top: 6px;
    }
    .sub {
      margin-top: 6px;
    }
    .meta:empty,
    .sub:empty {
      display: none;
    }
    /* Meta items read "#10017 · Labour · Foreman". */
    .meta > ::ng-deep * + *::before {
      content: '·';
      margin: 0 8px;
      color: var(--app-empty);
    }
    .actions {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .stats {
      display: flex;
      flex-wrap: wrap;
      overflow: hidden;
      border-top: 1px solid var(--app-rule);
      border-radius: 0 0 var(--app-card-radius) var(--app-card-radius);
    }
  `,
})
export class EntityHeader {
  readonly title = input.required<string>();
  readonly photo = input<string | null>(null);
  /** Avatar background (e.g. a role's colour); navy by default. */
  readonly color = input<string | null>(null);
  /** Defaults to the first letters of the first and last words of the title. */
  readonly initials = input<string | null>(null);

  protected readonly stats = contentChildren(HeaderStat);
  protected readonly shownInitials = computed(() => this.initials() ?? initialsOf(this.title()));
}

/** "Mukh Lal Ram Singh" -> "MS"; one word -> its first two letters. */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[words.length - 1][0]).toUpperCase();
}
