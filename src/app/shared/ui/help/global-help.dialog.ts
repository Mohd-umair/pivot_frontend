import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { Router } from '@angular/router';
import { catchError, map, of, startWith } from 'rxjs';

import { HelpGateway } from '../../../core/help/help.gateway';
import { GlobalHelp, filterHelp } from '../../../core/help/help.models';
import { apiErrorMessage } from '../../http/api-error';
import { HelpActions, HelpRoles } from './help-parts';

type State =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly help: GlobalHelp }
  | { readonly status: 'error'; readonly message: string };

/** Everything the signed-in user can do in the app, page by page (all their roles merged). */
@Component({
  selector: 'app-global-help-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatIconModule,
    MatProgressBarModule,
    HelpActions,
    HelpRoles,
  ],
  template: `
    <h2 mat-dialog-title>What you can do</h2>
    <mat-dialog-content>
      @switch (state().status) {
        @case ('loading') {
          <mat-progress-bar mode="indeterminate" aria-label="Loading help" />
        }
        @case ('error') {
          <p role="alert">{{ errorMessage() }}</p>
        }
        @case ('ready') {
          @if (help(); as h) {
            <app-help-roles [roles]="h.roles" />

            <mat-form-field appearance="outline" subscriptSizing="dynamic" class="search">
              <mat-icon matPrefix aria-hidden="true">search</mat-icon>
              <input
                matInput
                type="search"
                placeholder="Search, e.g. passport, certificate, export"
                aria-label="Search help"
                maxlength="60"
                [value]="query()"
                (input)="query.set($any($event.target).value)"
              />
            </mat-form-field>
            <p class="tip">Click a line to see the steps.</p>

            @for (p of pages(); track p.key) {
              <section class="page" [attr.aria-label]="p.title">
                <div class="page-head">
                  <h3>{{ p.title }}</h3>
                  @if (p.route && !p.route.includes(':')) {
                    <button mat-button type="button" (click)="go(p.route)">Open</button>
                  }
                </div>
                <p class="intro">{{ p.intro }}</p>
                <app-help-actions [actions]="p.actions" [expanded]="query().trim() !== ''" />
              </section>
            } @empty {
              <p class="empty">Nothing matches "{{ query() }}".</p>
            }
          }
        }
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-flat-button type="button" mat-dialog-close>Close</button>
    </mat-dialog-actions>
  `,
  styles: `
    .search {
      width: 100%;
      margin: 20px 0 8px;
    }
    .page {
      padding: 16px 0;
      border-top: 1px solid var(--mat-sys-outline-variant);
    }
    .page-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    h3 {
      margin: 0;
      font: var(--mat-sys-title-medium);
    }
    .tip {
      margin: 4px 0 0;
      font: var(--mat-sys-body-small);
      color: var(--mat-sys-on-surface-variant);
    }
    .intro,
    .empty {
      margin: 4px 0 12px;
      font: var(--mat-sys-body-small);
      color: var(--mat-sys-on-surface-variant);
    }
  `,
})
export class GlobalHelpDialog {
  private readonly router = inject(Router);
  private readonly ref = inject(MatDialogRef<GlobalHelpDialog>);

  protected readonly query = signal('');

  protected readonly state = toSignal(
    inject(HelpGateway)
      .everything()
      .pipe(
        map((help): State => ({ status: 'ready', help })),
        catchError((err: unknown) =>
          of<State>({ status: 'error', message: apiErrorMessage(err, 'Could not load help.') }),
        ),
        startWith<State>({ status: 'loading' }),
      ),
    { requireSync: true },
  );

  protected readonly help = computed(() => {
    const s = this.state();
    return s.status === 'ready' ? s.help : null;
  });

  protected readonly pages = computed(() => filterHelp(this.help()?.pages ?? [], this.query()));

  protected errorMessage(): string {
    const s = this.state();
    return s.status === 'error' ? s.message : '';
  }

  protected go(route: string): void {
    this.ref.close();
    void this.router.navigateByUrl(route);
  }

  static open(dialog: MatDialog): void {
    dialog.open(GlobalHelpDialog, { width: '760px', maxWidth: '95vw', autoFocus: 'dialog' });
  }
}
