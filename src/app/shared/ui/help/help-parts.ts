import { ChangeDetectionStrategy, Component, input, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

import { HelpAction, HelpRole, HelpRoleRef, scopeLabel } from '../../../core/help/help.models';

/** Small pill with the role's colour. */
@Component({
  selector: 'app-role-chip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="dot" [style.background]="role().colour" aria-hidden="true"></span
    >{{ role().name }}`,
  host: { class: 'role-chip' },
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 2px 10px;
      border-radius: 999px;
      border: 1px solid var(--mat-sys-outline-variant);
      background: var(--mat-sys-surface-container);
      font: var(--mat-sys-label-small);
      white-space: nowrap;
    }
    .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
    }
  `,
})
export class RoleChip {
  readonly role = input.required<HelpRoleRef>();
}

/** "Your roles": each role with its description and where it applies. */
@Component({
  selector: 'app-help-roles',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RoleChip],
  template: `
    <section class="roles" aria-labelledby="help-roles-title">
      <h3 id="help-roles-title">Your roles</h3>
      @if (roles().length) {
        <ul>
          @for (r of roles(); track r.id) {
            <li>
              <app-role-chip [role]="r" />
              <span class="scope">{{ scope(r) }}</span>
              @if (r.description) {
                <p>{{ r.description }}</p>
              }
            </li>
          }
        </ul>
      } @else {
        <p class="empty">You have no role here yet. Ask your administrator for access.</p>
      }
    </section>
  `,
  styles: `
    h3 {
      margin: 0 0 8px;
      font: var(--mat-sys-title-small);
    }
    ul {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: 8px;
    }
    .scope,
    p,
    .empty {
      font: var(--mat-sys-body-small);
      color: var(--mat-sys-on-surface-variant);
    }
    .scope {
      margin-left: 8px;
    }
    p {
      margin: 4px 0 0;
    }
  `,
})
export class HelpRoles {
  readonly roles = input.required<readonly HelpRole[]>();
  protected readonly scope = scopeLabel;
}

/** Unique ids for aria-controls when several lists are on screen. */
let nextId = 0;

/**
 * "You can": one line per action, with the roles that give it. Click a line
 * to open its numbered steps and what happens; `expanded` opens them all
 * (the global help does that while searching, so the matching steps show).
 */
@Component({
  selector: 'app-help-actions',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RoleChip, MatIconModule],
  template: `
    @if (actions().length) {
      <ul>
        @for (a of actions(); track a.text; let i = $index) {
          @let open = expanded() || opened().has(a.text);
          <li [class.open]="open">
            <button
              type="button"
              class="head"
              [attr.aria-expanded]="open"
              [attr.aria-controls]="id + '-' + i"
              (click)="toggle(a.text)"
            >
              <mat-icon class="tick" aria-hidden="true">check_circle</mat-icon>
              <span class="text">{{ a.text }}</span>
              @if (a.steps.length) {
                <span class="hint">{{ open ? 'Hide steps' : 'How?' }}</span>
                <mat-icon class="chevron" aria-hidden="true">expand_more</mat-icon>
              }
            </button>
            <div class="body">
              @if (open && a.steps.length) {
                <div class="how" [id]="id + '-' + i">
                  <ol>
                    @for (s of a.steps; track $index) {
                      <li>{{ s }}</li>
                    }
                  </ol>
                  @if (a.result) {
                    <p class="result">
                      <mat-icon aria-hidden="true">east</mat-icon>
                      <span><strong>What happens:</strong> {{ a.result }}</span>
                    </p>
                  }
                </div>
              }
              <div class="meta">
                @if (a.everyone) {
                  <span>Everyone who can sign in</span>
                } @else {
                  @for (r of a.roles; track r.id) {
                    <app-role-chip [role]="r" />
                  }
                  @if (!a.all_projects) {
                    <span>{{ scope(a) }}</span>
                  }
                }
              </div>
            </div>
          </li>
        }
      </ul>
    } @else {
      <p class="empty">Your roles do not give you anything to do on this page.</p>
    }
  `,
  styles: `
    ul {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: 6px;
    }
    li {
      border-radius: 12px;
      font: var(--mat-sys-body-medium);
    }
    li.open {
      background: var(--mat-sys-surface-container-low);
      outline: 1px solid var(--mat-sys-outline-variant);
    }
    .head {
      all: unset;
      box-sizing: border-box;
      display: flex;
      align-items: center;
      gap: 10px;
      width: 100%;
      padding: 6px 8px;
      border-radius: 12px;
      cursor: pointer;
      color: var(--mat-sys-on-surface);
    }
    .head:hover {
      background: var(--mat-sys-surface-container);
    }
    .head:focus-visible {
      outline: 2px solid var(--mat-sys-primary);
    }
    .text {
      flex: 1;
    }
    .tick {
      flex: none;
      color: var(--mat-sys-primary);
      font-size: 20px;
      width: 20px;
      height: 20px;
    }
    .hint {
      font: var(--mat-sys-label-medium);
      color: var(--mat-sys-primary);
      white-space: nowrap;
    }
    .chevron {
      flex: none;
      color: var(--mat-sys-on-surface-variant);
      transition: transform 150ms;
    }
    li.open .chevron {
      transform: rotate(180deg);
    }
    .body {
      padding: 0 8px 6px 38px;
    }
    .how ol {
      margin: 4px 0 8px;
      padding-left: 20px;
      display: grid;
      gap: 4px;
    }
    .how ol li {
      padding-left: 4px;
    }
    .result {
      display: flex;
      gap: 6px;
      align-items: flex-start;
      margin: 0 0 8px;
      padding: 8px 10px;
      border-radius: 8px;
      background: var(--mat-sys-primary-container);
      color: var(--mat-sys-on-primary-container);
    }
    .result mat-icon {
      flex: none;
      font-size: 18px;
      width: 18px;
      height: 18px;
      margin-top: 2px;
    }
    .meta {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      font: var(--mat-sys-body-small);
      color: var(--mat-sys-on-surface-variant);
    }
    .empty {
      color: var(--mat-sys-on-surface-variant);
    }
  `,
})
export class HelpActions {
  readonly actions = input.required<readonly HelpAction[]>();
  /** Open every line's steps (e.g. while searching). */
  readonly expanded = input(false);
  protected readonly scope = scopeLabel;
  protected readonly id = `help-steps-${nextId++}`;
  protected readonly opened = signal<ReadonlySet<string>>(new Set());

  protected toggle(text: string): void {
    if (this.expanded()) return;
    this.opened.update((set) => {
      const next = new Set(set);
      if (!next.delete(text)) next.add(text);
      return next;
    });
  }
}
