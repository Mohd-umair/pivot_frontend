import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';

import { initialsOf } from '../../../shared/ui/entity-header';
import { PermissionChange } from './role-changes';

/** A changed detail of the role, e.g. Name: "Viewer" to "Site viewer". */
export interface DetailChange {
  readonly label: string;
  readonly from: string;
  readonly to: string;
}

export interface ReviewChangesData {
  readonly roleName: string;
  readonly colour: string;
  readonly changes: readonly PermissionChange[];
  readonly details: readonly DetailChange[];
  /** Permissions the role holds once saved, of how many. */
  readonly after: number;
  readonly total: number;
  /** People holding the role now. */
  readonly users: number;
}

/** How the dialog closed: save with this reason, or throw the changes away. */
export type ReviewChangesResult =
  { readonly action: 'save'; readonly reason: string } | { readonly action: 'discard' };

/**
 * The last look before a role is saved: every permission that is granted or
 * removed by module, who it reaches, and why (kept in the audit log).
 */
@Component({
  selector: 'app-review-changes-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, MatDialogModule, MatButtonModule, MatIconModule],
  template: `
    <header class="head">
      <div class="avatar" aria-hidden="true" [style.background]="data.colour">{{ initials }}</div>
      <div class="head__text">
        <h2 class="title">Review changes to {{ data.roleName }}</h2>
        <p class="lead">
          {{ count }} {{ count === 1 ? 'change' : 'changes' }} · {{ data.after }} of
          {{ data.total }} permissions after saving
        </p>
      </div>
      <button type="button" class="close" mat-dialog-close aria-label="Back to editing">
        <mat-icon fontSet="material-symbols-rounded">close</mat-icon>
      </button>
    </header>

    <mat-dialog-content class="body">
      @if (data.details.length > 0) {
        <h3 class="group">Details</h3>
        <ul class="changes">
          @for (d of data.details; track d.label) {
            <li class="change" data-kind="edited">
              <span class="sign" aria-hidden="true">✎</span>
              <span class="what"
                ><strong>{{ d.label }}</strong> · {{ d.from || 'empty' }} →
                {{ d.to || 'empty' }}</span
              >
              <span class="state">Changed</span>
            </li>
          }
        </ul>
      }
      @for (g of groups(); track g.label) {
        <h3 class="group">{{ g.label }}</h3>
        <ul class="changes">
          @for (c of g.changes; track c.key) {
            <li class="change" [attr.data-kind]="c.kind">
              <span class="sign" aria-hidden="true">{{ c.kind === 'added' ? '+' : '−' }}</span>
              <span class="what"
                ><strong>{{ c.featureLabel }}</strong> · {{ c.actionLabel }}</span
              >
              <span class="state">{{ c.kind === 'added' ? 'Granted' : 'Removed' }}</span>
            </li>
          }
        </ul>
      }

      <p class="reach">
        <mat-icon fontSet="material-symbols-rounded" aria-hidden="true">person</mat-icon>
        <span>
          @if (data.users === 0) {
            <strong>No users affected right now.</strong> This role has 0 assignments, so the change
            applies to anyone you assign it to later.
          } @else {
            <strong
              >{{ data.users }} {{ data.users === 1 ? 'user is' : 'users are' }} affected.</strong
            >
            They get the change at once, on every project where they hold this role.
          }
        </span>
      </p>

      <label class="reason" for="role-change-reason">
        <span class="reason__label">Reason for change</span>
        <span class="reason__hint">Saved with the entry in the audit log</span>
      </label>
      <textarea
        id="role-change-reason"
        class="reason__box"
        rows="3"
        maxlength="500"
        [formControl]="reason"
        placeholder="e.g. QA team needs the compliance report, not PPE on profiles"
      ></textarea>
    </mat-dialog-content>

    <footer class="foot">
      <button type="button" class="back" mat-dialog-close>← Back to editing</button>
      <span class="flex-1"></span>
      <button mat-stroked-button type="button" (click)="ref.close({ action: 'discard' })">
        Discard changes
      </button>
      <button mat-flat-button type="button" cdkFocusInitial (click)="save()">
        Save {{ count }} {{ count === 1 ? 'change' : 'changes' }}
      </button>
    </footer>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      min-height: 0;
    }
    .head {
      display: flex;
      align-items: flex-start;
      gap: 14px;
      padding: 22px 24px 18px;
      border-bottom: 1px solid var(--app-rule);
    }
    .avatar {
      display: grid;
      place-items: center;
      flex: none;
      width: 44px;
      height: 44px;
      border-radius: 10px;
      color: #fff;
      font: 700 15px/1 var(--app-font);
    }
    .head__text {
      flex: 1 1 auto;
      min-width: 0;
    }
    .title {
      margin: 0;
      font: 700 20px/28px var(--app-font);
      overflow-wrap: anywhere;
    }
    .lead {
      margin: 2px 0 0;
      font-size: 14px;
      color: var(--app-label);
    }
    .close {
      display: grid;
      place-items: center;
      flex: none;
      width: 36px;
      height: 36px;
      padding: 0;
      border: 0;
      border-radius: 8px;
      background: color-mix(in srgb, var(--tone-neutral) 12%, transparent);
      color: var(--mat-sys-on-surface);
      cursor: pointer;
    }
    .body {
      padding: 4px 24px 20px !important;
    }
    .group {
      margin: 18px 0 8px;
      font: 600 11px/16px var(--app-font);
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--app-label);
    }
    .changes {
      list-style: none;
      margin: 0;
      padding: 0;
      overflow: hidden;
      border: 1px solid var(--app-rule);
      border-radius: 10px;
    }
    .change {
      --c: var(--tone-info);
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 10px 16px;
      background: var(--app-banner-info-bg);
      font-size: 14px;
      color: var(--mat-sys-on-surface);
    }
    .change + .change {
      border-top: 1px solid var(--app-rule);
    }
    .change[data-kind='removed'] {
      --c: var(--tone-danger);
      background: var(--app-banner-danger-bg);
    }
    .change[data-kind='edited'] {
      --c: var(--tone-neutral);
      background: none;
    }
    .sign {
      display: grid;
      place-items: center;
      flex: none;
      width: 24px;
      height: 24px;
      border-radius: 6px;
      background: var(--c);
      color: #fff;
      font: 700 15px/1 var(--app-font);
    }
    .what {
      flex: 1 1 auto;
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .state {
      flex: none;
      font: 600 12px/16px var(--app-font);
      color: var(--c);
    }
    .reach {
      display: flex;
      gap: 12px;
      margin: 18px 0 0;
      padding: 14px 16px;
      border-radius: 10px;
      background: color-mix(in srgb, var(--tone-neutral) 9%, transparent);
      font-size: 14px;
      line-height: 20px;
    }
    .reach mat-icon {
      flex: none;
      color: var(--app-label);
    }
    .reason {
      display: block;
      margin: 18px 0 8px;
    }
    .reason__label {
      display: block;
      font: 600 14px/20px var(--app-font);
    }
    .reason__hint {
      display: block;
      font-size: 13px;
      color: var(--app-label);
    }
    .reason__box {
      display: block;
      width: 100%;
      box-sizing: border-box;
      padding: 10px 12px;
      border: 1px solid var(--mat-sys-outline);
      border-radius: 8px;
      background: var(--mat-sys-surface);
      color: var(--mat-sys-on-surface);
      font: 400 14px/20px var(--app-font);
      resize: vertical;
    }
    .reason__box:focus-visible {
      outline: 2px solid var(--mat-sys-primary);
      outline-offset: 1px;
    }
    .foot {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      padding: 14px 24px;
      border-top: 1px solid var(--app-rule);
      background: color-mix(in srgb, var(--tone-neutral) 5%, transparent);
    }
    .back {
      padding: 6px 0;
      border: 0;
      background: none;
      color: var(--app-link);
      font: 500 14px/20px var(--app-font);
      cursor: pointer;
    }
  `,
})
export class ReviewChangesDialog {
  protected readonly data = inject<ReviewChangesData>(MAT_DIALOG_DATA);
  protected readonly ref =
    inject<MatDialogRef<ReviewChangesDialog, ReviewChangesResult>>(MatDialogRef);

  protected readonly reason = new FormControl('', {
    nonNullable: true,
    validators: Validators.maxLength(500),
  });
  protected readonly initials = initialsOf(this.data.roleName);
  protected readonly count = this.data.changes.length + this.data.details.length;

  /** Permission changes under their module, in the order of the page. */
  protected readonly groups = computed(() => {
    const groups = new Map<string, PermissionChange[]>();
    for (const c of this.data.changes) {
      groups.set(c.moduleLabel, [...(groups.get(c.moduleLabel) ?? []), c]);
    }
    return [...groups].map(([label, changes]) => ({ label, changes }));
  });

  protected save(): void {
    this.ref.close({ action: 'save', reason: this.reason.value.trim() });
  }
}
