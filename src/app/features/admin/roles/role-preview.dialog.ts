import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';

import { RolePreview } from './role-preview';

export interface RolePreviewData {
  readonly roleName: string;
  readonly preview: RolePreview;
}

/** Read-only "view as role": the menu, admin tabs and actions the selection gives. */
@Component({
  selector: 'app-role-preview-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatDialogModule, MatButtonModule, MatIconModule],
  styles: `
    .grid {
      display: grid;
      grid-template-columns: minmax(180px, 1fr) 2fr;
      gap: 24px;
    }
    @media (max-width: 640px) {
      .grid {
        grid-template-columns: 1fr;
      }
    }
    h3 {
      margin: 0 0 8px;
      font: var(--mat-sys-title-small);
    }
    .section-title {
      margin: 12px 0 4px;
      font: var(--mat-sys-label-small);
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--mat-sys-on-surface-variant);
    }
    ul {
      list-style: none;
      margin: 0;
      padding: 0;
    }
    .nav li {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 4px 0;
    }
    .caps li {
      padding: 4px 0;
    }
    .caps strong {
      display: block;
      font: var(--mat-sys-label-large);
    }
    .caps span,
    .empty,
    .note {
      color: var(--mat-sys-on-surface-variant);
      font: var(--mat-sys-body-small);
    }
    .note {
      display: flex;
      gap: 8px;
      align-items: flex-start;
      margin: 16px 0 0;
    }
  `,
  template: `
    <h2 mat-dialog-title>View as {{ data.roleName || 'this role' }}</h2>
    <mat-dialog-content>
      <p class="mt-0 text-sm" style="color: var(--mat-sys-on-surface-variant)">
        What a user holding only this role would see, based on the permissions currently ticked
        (including unsaved changes). Project-level roles see records of their projects only.
      </p>
      <div class="grid">
        <section aria-labelledby="pv-menu">
          <h3 id="pv-menu">Menu</h3>
          @for (s of data.preview.menu; track $index) {
            @if (s.title) {
              <p class="section-title">{{ s.title }}</p>
            }
            <ul class="nav">
              @for (i of s.items; track i.label) {
                <li>
                  <mat-icon fontSet="material-symbols-rounded" aria-hidden="true">{{
                    i.icon
                  }}</mat-icon>
                  {{ i.label }}
                </li>
              }
            </ul>
          } @empty {
            <p class="empty">No menu items. The user could sign in but see nothing.</p>
          }
          @if (data.preview.adminTabs.length) {
            <p class="section-title">Admin tabs</p>
            <ul class="nav">
              @for (t of data.preview.adminTabs; track t) {
                <li>{{ t }}</li>
              }
            </ul>
          }
        </section>
        <section aria-labelledby="pv-caps">
          <h3 id="pv-caps">Can do</h3>
          <ul class="caps">
            @for (c of data.preview.capabilities; track c.module) {
              <li>
                <strong>{{ c.module }}</strong>
                <span>{{ c.labels.join(' · ') }}</span>
              </li>
            } @empty {
              <li class="empty">Nothing yet. Tick some permissions.</li>
            }
          </ul>
        </section>
      </div>
      @if (data.preview.companyWideOnlyModules.length) {
        <p class="note">
          <mat-icon fontSet="material-symbols-rounded" aria-hidden="true">public</mat-icon>
          {{ data.preview.companyWideOnlyModules.join(', ') }} only work when the role is granted on
          all projects.
        </p>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-flat-button type="button" mat-dialog-close cdkFocusInitial>Close</button>
    </mat-dialog-actions>
  `,
})
export class RolePreviewDialog {
  protected readonly data = inject<RolePreviewData>(MAT_DIALOG_DATA);
}
