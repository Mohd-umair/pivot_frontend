import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { catchError, debounceTime, distinctUntilChanged, map, of, switchMap, tap } from 'rxjs';

import { apiErrorMessage } from '../../shared/http/api-error';
import { projectLabel } from '../../shared/util/project-label';
import { OrgChartGateway } from './org-chart.gateway';
import { ChartPerson } from './org-chart.models';

/** Finds somebody of another project who works on this one too. Closes with that person. */
@Component({
  selector: 'app-find-person-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressBarModule,
  ],
  template: `
    <h2 mat-dialog-title>Add somebody from another project</h2>
    <mat-dialog-content>
      <div class="dialog-fields">
        <p class="m-0 mb-4">
          For a post that several projects share. The person stays on their own project; only this
          chart shows them too.
        </p>
        <mat-form-field>
          <mat-label>Name or employee number</mat-label>
          <mat-icon matPrefix aria-hidden="true">search</mat-icon>
          <input
            matInput
            type="search"
            autocomplete="off"
            cdkFocusInitial
            [value]="search()"
            (input)="search.set($any($event.target).value)"
          />
        </mat-form-field>
        @if (busy()) {
          <mat-progress-bar mode="indeterminate" aria-label="Searching" />
        }
        @if (error(); as message) {
          <p class="dialog-error" role="alert">{{ message }}</p>
        }
        @if (people(); as list) {
          <ul class="people">
            @for (p of list; track p.id) {
              <li>
                <button type="button" [mat-dialog-close]="p">
                  <strong>{{ p.full_name }}</strong>
                  <span class="muted">
                    {{ p.employee_no }} · {{ p.position?.title }} · {{ label(p.project) }}
                  </span>
                </button>
              </li>
            } @empty {
              <li class="empty">Nobody found on the other projects you can see.</li>
            }
          </ul>
        }
      </div>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>Cancel</button>
    </mat-dialog-actions>
  `,
  styles: `
    .people {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .people button {
      display: grid;
      width: 100%;
      padding: 10px 12px;
      border: 0;
      border-bottom: 1px solid var(--app-rule);
      background: none;
      color: inherit;
      font: inherit;
      text-align: left;
      cursor: pointer;
    }
    .people button:hover {
      background: var(--mat-sys-surface-container);
    }
  `,
})
export class FindPersonDialog {
  private readonly project = inject<string>(MAT_DIALOG_DATA);
  private readonly gateway = inject(OrgChartGateway);
  protected readonly label = projectLabel;

  protected readonly search = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  /** null = nothing searched yet. */
  protected readonly people = signal<readonly ChartPerson[] | null>(null);

  constructor() {
    toObservable(this.search)
      .pipe(
        map((s) => s.trim()),
        debounceTime(300),
        distinctUntilChanged(),
        tap((s) => {
          this.busy.set(s.length > 1);
          this.error.set(null);
        }),
        switchMap((s) =>
          s.length < 2
            ? of(null)
            : this.gateway.findPeople(this.project, s).pipe(
                catchError((err: unknown) => {
                  this.error.set(apiErrorMessage(err, 'Could not search.'));
                  return of(null);
                }),
              ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((people) => {
        this.busy.set(false);
        this.people.set(people);
      });
  }
}
