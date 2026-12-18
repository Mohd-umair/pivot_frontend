import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { catchError, map, of, startWith } from 'rxjs';

import { HelpGateway } from '../../../core/help/help.gateway';
import { PageHelp } from '../../../core/help/help.models';
import { ProjectContextService } from '../../../core/project/project-context.service';
import { apiErrorMessage } from '../../http/api-error';
import { GlobalHelpDialog } from './global-help.dialog';
import { HelpActions, HelpRoles } from './help-parts';

export interface PageHelpData {
  readonly key: string;
}

type State =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly help: PageHelp }
  | { readonly status: 'error'; readonly message: string };

/** What the signed-in user can do on ONE page (for the project picked in the top bar). */
@Component({
  selector: 'app-page-help-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatDialogModule, MatButtonModule, MatProgressBarModule, HelpActions, HelpRoles],
  template: `
    @switch (state().status) {
      @case ('loading') {
        <h2 mat-dialog-title>Help</h2>
        <mat-dialog-content>
          <mat-progress-bar mode="indeterminate" aria-label="Loading help" />
        </mat-dialog-content>
      }
      @case ('error') {
        <h2 mat-dialog-title>Help</h2>
        <mat-dialog-content>
          <p role="alert">{{ errorMessage() }}</p>
        </mat-dialog-content>
      }
      @case ('ready') {
        @if (help(); as h) {
          <h2 mat-dialog-title>{{ h.page.title }}: what you can do</h2>
          <mat-dialog-content>
            <p class="intro">{{ h.page.intro }}</p>
            @if (project(); as p) {
              <p class="note">Showing project {{ p.code }} (from the top bar).</p>
            }
            <h3>You can <span class="tip">· click a line to see how</span></h3>
            <app-help-actions [actions]="h.page.actions" />
            <hr />
            <app-help-roles [roles]="h.roles" />
          </mat-dialog-content>
        }
      }
    }
    <mat-dialog-actions align="end">
      <button mat-button type="button" (click)="openGlobal()">Everything I can do</button>
      <button mat-flat-button type="button" mat-dialog-close>Close</button>
    </mat-dialog-actions>
  `,
  styles: `
    .intro {
      margin-top: 0;
    }
    .note {
      font: var(--mat-sys-body-small);
      color: var(--mat-sys-on-surface-variant);
    }
    h3 {
      margin: 16px 0 8px;
      font: var(--mat-sys-title-small);
    }
    .tip {
      font: var(--mat-sys-body-small);
      color: var(--mat-sys-on-surface-variant);
    }
    hr {
      margin: 20px 0 16px;
      border: 0;
      border-top: 1px solid var(--mat-sys-outline-variant);
    }
  `,
})
export class PageHelpDialog {
  private readonly data = inject<PageHelpData>(MAT_DIALOG_DATA);
  private readonly dialog = inject(MatDialog);
  private readonly projects = inject(ProjectContextService);

  protected readonly project = this.projects.selected;

  protected readonly state = toSignal(
    inject(HelpGateway)
      .page(this.data.key, this.projects.selectedId())
      .pipe(
        map((help): State => ({ status: 'ready', help })),
        catchError((err: unknown) =>
          of<State>({ status: 'error', message: apiErrorMessage(err, 'Could not load help.') }),
        ),
        startWith<State>({ status: 'loading' }),
      ),
    { requireSync: true },
  );

  protected help(): PageHelp | null {
    const s = this.state();
    return s.status === 'ready' ? s.help : null;
  }

  protected errorMessage(): string {
    const s = this.state();
    return s.status === 'error' ? s.message : '';
  }

  protected openGlobal(): void {
    this.dialog.closeAll();
    GlobalHelpDialog.open(this.dialog);
  }

  static open(dialog: MatDialog, key: string): void {
    dialog.open<PageHelpDialog, PageHelpData>(PageHelpDialog, {
      data: { key },
      width: '640px',
      maxWidth: '95vw',
      autoFocus: 'dialog',
    });
  }
}
