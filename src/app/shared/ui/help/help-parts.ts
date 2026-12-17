import { ChangeDetectionStrategy, Component, input } from '@angular/core';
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

/** "You can": one line per action, with the roles that give it. */
@Component({
  selector: 'app-help-actions',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RoleChip, MatIconModule],
  template: `
    @if (actions().length) {
      <ul>
        @for (a of actions(); track a.text) {
          <li>
            <mat-icon aria-hidden="true">check_circle</mat-icon>
            <div>
              <div>{{ a.text }}</div>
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
      gap: 12px;
    }
    li {
      display: flex;
      gap: 10px;
      align-items: flex-start;
      font: var(--mat-sys-body-medium);
    }
    mat-icon {
      flex: none;
      color: var(--mat-sys-primary);
      font-size: 20px;
      width: 20px;
      height: 20px;
    }
    .meta {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      margin-top: 4px;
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
  protected readonly scope = scopeLabel;
}
