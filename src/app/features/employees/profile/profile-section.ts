import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

/**
 * A foldable profile section: a header row with the title and a one-line
 * status, and the body below when open. The parent decides what the body is
 * and wraps it in @if, so a folded section loads nothing.
 */
@Component({
  selector: 'app-profile-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule],
  template: `
    <h2 class="heading">
      <button
        type="button"
        class="toggle"
        [attr.aria-expanded]="open()"
        [attr.aria-controls]="sectionId() + '-body'"
        (click)="toggled.emit()"
      >
        <span class="title">{{ title() }}</span>
        @if (status(); as s) {
          <span class="status" [class.status--warn]="warn()">
            @if (warn()) {
              <mat-icon aria-hidden="true">warning</mat-icon>
            }
            {{ s }}
          </span>
        }
        <mat-icon class="chevron" aria-hidden="true">{{
          open() ? 'expand_less' : 'expand_more'
        }}</mat-icon>
      </button>
    </h2>
    @if (open()) {
      <div class="body" [id]="sectionId() + '-body'">
        <ng-content />
      </div>
    }
  `,
  styles: `
    :host {
      display: block;
      border-radius: 8px;
      background: var(--mat-sys-surface);
      border: 1px solid var(--mat-sys-outline-variant);
      scroll-margin-top: 16px;
    }
    .heading {
      margin: 0;
    }
    .toggle {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px 16px;
      width: 100%;
      padding: 14px 16px 14px 24px;
      border: 0;
      border-radius: 8px;
      background: none;
      color: inherit;
      text-align: left;
      cursor: pointer;
    }
    .toggle:hover {
      background: var(--mat-sys-surface-container-low);
    }
    .toggle:focus-visible {
      outline: 2px solid var(--mat-sys-primary);
      outline-offset: -2px;
    }
    .title {
      font: 600 15px/24px var(--app-font);
    }
    .status {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      flex: 1 1 240px;
      min-width: 0;
      font: 400 13px/20px var(--app-font);
      color: var(--mat-sys-on-surface-variant);
    }
    .status--warn mat-icon {
      color: var(--status-due);
    }
    .status mat-icon {
      flex: none;
      width: 16px;
      height: 16px;
      font-size: 16px;
    }
    .chevron {
      flex: none;
      margin-left: auto;
      color: var(--mat-sys-on-surface-variant);
    }
    .body {
      padding: 0 24px 24px;
    }
    @media (max-width: 600px) {
      .toggle {
        padding: 12px 8px 12px 16px;
      }
      .body {
        padding: 0 12px 16px;
      }
    }
  `,
})
export class ProfileSectionCard {
  readonly sectionId = input.required<string>();
  readonly title = input.required<string>();
  readonly status = input<string | null>(null);
  readonly warn = input(false);
  readonly open = input(false);
  readonly toggled = output();
}
