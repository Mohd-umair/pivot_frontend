import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import {
  catchError,
  combineLatest,
  debounceTime,
  distinctUntilChanged,
  map,
  of,
  switchMap,
  tap,
} from 'rxjs';

import { Project } from '../../core/project/project.models';
import { EmployeeStatusChip } from '../../shared/employee/employee-status';
import { worksInOffice } from '../../shared/employee/default-photo';
import { PersonPhoto } from '../../shared/employee/person-photo';
import { apiErrorMessage } from '../../shared/http/api-error';
import { Pill } from '../../shared/ui/pill';
import { projectLabel } from '../../shared/util/project-label';
import { OrgChartGateway } from './org-chart.gateway';
import { Candidate, Candidates } from './org-chart.models';

export interface CandidatesDialogData {
  readonly project: Project;
  /** The vacant post, and what its box says. */
  readonly post: string;
  readonly label: string;
  /** The designation of the post; null when it has only a name of its own. */
  readonly position: string | null;
}

/**
 * Who could take a vacant post: the people of the whole company with its
 * designation, with the project each one is on now and the post they hold on a
 * chart. The app does not say who is free; the user looks and chooses. Closes
 * with the person chosen.
 */
@Component({
  selector: 'app-candidates-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    EmployeeStatusChip,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressBarModule,
    MatSlideToggleModule,
    PersonPhoto,
    Pill,
  ],
  template: `
    <h2 mat-dialog-title>People for the post {{ data.label }}</h2>
    <mat-dialog-content>
      <p class="intro">
        @if (data.position; as position) {
          Everybody in the company with the position {{ position }}.
        } @else {
          Everybody in the company whose designation the charts show.
        }
        First the people of {{ data.project.code }} who wait for a post, then the people who are on
        no chart yet, then the others. Check where each one is now, and choose.
      </p>
      <div class="filters">
        <mat-form-field subscriptSizing="dynamic">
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
        @if (data.position) {
          <mat-slide-toggle [checked]="others()" (change)="others.set($event.checked)">
            Other positions too
          </mat-slide-toggle>
        }
      </div>
      @if (busy()) {
        <mat-progress-bar mode="indeterminate" aria-label="Loading the people" />
      }
      @if (error(); as message) {
        <p class="dialog-error" role="alert">{{ message }}</p>
      }
      @if (found(); as f) {
        <div class="table-wrap">
          <table class="data-table">
            <caption class="sr-only">
              People who could take the post
            </caption>
            <thead>
              <tr>
                <th scope="col">Person</th>
                <th scope="col">Project now</th>
                <th scope="col">Status</th>
                <th scope="col">Post now</th>
                <th scope="col" class="actions"><span class="sr-only">Choose</span></th>
              </tr>
            </thead>
            <tbody>
              @for (p of f.people; track p.id) {
                <tr>
                  <td>
                    <span class="person">
                      <app-person-photo
                        [contract]="p.contract_type"
                        [office]="office(p)"
                        [photo]="photos()[p.id]"
                        [away]="p.status === 'on_leave'"
                      />
                      <span class="who">
                        <strong>{{ p.full_name }}</strong>
                        <span class="muted">{{ p.employee_no }} · {{ p.position?.title }}</span>
                      </span>
                    </span>
                  </td>
                  <td>{{ p.project ? label(p.project) : 'No project' }}</td>
                  <td><app-employee-status [status]="p.status" /></td>
                  <td>
                    @for (h of p.holds; track $index) {
                      <span class="held"
                        >{{ h.project }}{{ h.package ? ' · ' + h.package : '' }} ·
                        {{ h.post }}</span
                      >
                    } @empty {
                      @if (p.group === 'here') {
                        <app-pill tone="info">Waits for a post here</app-pill>
                      } @else {
                        <app-pill tone="success">Not on any chart</app-pill>
                      }
                    }
                  </td>
                  <td class="actions">
                    <button
                      mat-stroked-button
                      type="button"
                      [mat-dialog-close]="p"
                      [aria-label]="'Choose ' + p.full_name"
                    >
                      Choose
                    </button>
                  </td>
                </tr>
              } @empty {
                <tr>
                  <td colspan="5" class="empty">
                    {{
                      search().trim()
                        ? 'Nobody with this name or number.'
                        : 'Nobody in the company has this position and is free to choose.'
                    }}
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
        @if (f.total > f.people.length) {
          <p class="muted more">
            The first {{ f.people.length }} of {{ f.total }}. Type a name or a number to find the
            others.
          </p>
        }
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>Cancel</button>
    </mat-dialog-actions>
  `,
  styles: `
    .intro {
      margin: 0 0 12px;
    }
    .filters {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 16px;
      margin-bottom: 12px;
    }
    .filters mat-form-field {
      flex: 1 1 280px;
      max-width: 420px;
    }
    .person {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .person app-person-photo {
      flex: none;
      width: 40px;
      height: 40px;
    }
    .who {
      display: grid;
    }
    .muted {
      color: var(--text-muted);
    }
    .held {
      display: block;
    }
    .more {
      margin: 12px 0 0;
    }
  `,
})
export class CandidatesDialog {
  protected readonly data = inject<CandidatesDialogData>(MAT_DIALOG_DATA);
  private readonly gateway = inject(OrgChartGateway);
  protected readonly label = projectLabel;
  protected readonly office = worksInOffice;

  protected readonly search = signal('');
  protected readonly others = signal(false);
  protected readonly busy = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly found = signal<Candidates | null>(null);
  /** Small photos by employee id; the drawing stays for those without one. */
  protected readonly photos = signal<Readonly<Record<string, string>>>({});

  constructor() {
    const typed = toObservable(this.search).pipe(
      map((s) => s.trim()),
      debounceTime(300),
      distinctUntilChanged(),
    );
    combineLatest([typed, toObservable(this.others)])
      .pipe(
        tap(() => {
          this.busy.set(true);
          this.error.set(null);
        }),
        switchMap(([search, others]) =>
          this.gateway.candidates(this.data.project.id, this.data.post, search, others).pipe(
            catchError((err: unknown) => {
              this.error.set(apiErrorMessage(err, 'Could not load the people.'));
              return of(null);
            }),
          ),
        ),
        tap((found) => {
          this.busy.set(false);
          this.found.set(found);
        }),
        switchMap((found) => this.photosOf(found?.people ?? [])),
        takeUntilDestroyed(),
      )
      .subscribe((photos) => this.photos.update((all) => ({ ...all, ...photos })));
  }

  /** The list is never longer than one call of photos takes. */
  private photosOf(people: readonly Candidate[]) {
    const ids = people.filter((p) => p.has_photo && !this.photos()[p.id]).map((p) => p.id);
    return ids.length === 0
      ? of({})
      : this.gateway.photos(this.data.project.id, ids).pipe(catchError(() => of({})));
  }
}
