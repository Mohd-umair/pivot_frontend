import { DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { SelectSearch } from '../../../shared/ui/select-search.directive';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import { catchError, debounceTime, distinctUntilChanged, of } from 'rxjs';

import { AuthService } from '../../../core/auth/auth.service';
import { ProjectContextService } from '../../../core/project/project-context.service';
import { apiErrorMessage } from '../../../shared/http/api-error';
import { CountCard, CountCards } from '../../../shared/ui/count-cards';
import { PageHeader } from '../../../shared/ui/page-header';
import { businessToday, displayDateTime } from '../../../shared/util/dates';
import { projectLabel } from '../../../shared/util/project-label';
import { HseGateway } from '../hse.gateway';
import { EMPTY_HSE_OPTIONS, Incident } from '../hse.models';

/** Incident log for the user's projects, newest first. */
@Component({
  selector: 'app-incidents-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DecimalPipe,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatPaginatorModule,
    MatProgressBarModule,
    MatSelectModule,
    SelectSearch,
    MatTooltipModule,
    CountCards,
    PageHeader,
  ],
  template: `
    <app-page-header title="Incidents" [subtitle]="subtitle()">
      @if (canReport()) {
        <a mat-flat-button routerLink="/incidents/new">
          <mat-icon>add</mat-icon>
          Report incident
        </a>
      }
    </app-page-header>

    <app-count-cards [cards]="cards()" />

    <div class="register-filters">
      <div class="register-filters__group">
        <mat-form-field class="register-select" subscriptSizing="dynamic">
          <mat-label>Incident type</mat-label>
          <mat-select [value]="type()" (valueChange)="type.set($event)">
            <mat-option [value]="null">All types</mat-option>
            @for (t of options().incident_types; track t.id) {
              <mat-option [value]="t.id">{{ t.name }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
        <mat-form-field class="register-date" subscriptSizing="dynamic">
          <mat-label>From</mat-label>
          <input
            matInput
            type="date"
            [max]="to() || today"
            [value]="from()"
            (change)="from.set($any($event.target).value)"
          />
        </mat-form-field>
        <mat-form-field class="register-date" subscriptSizing="dynamic">
          <mat-label>To</mat-label>
          <input
            matInput
            type="date"
            [min]="from()"
            [value]="to()"
            (change)="to.set($any($event.target).value)"
          />
        </mat-form-field>
      </div>
      <mat-form-field class="register-search" subscriptSizing="dynamic">
        <mat-icon matPrefix aria-hidden="true">search</mat-icon>
        <mat-label>Report no, description or worker</mat-label>
        <input
          matInput
          [value]="searchText()"
          (input)="searchText.set($any($event.target).value)"
          maxlength="100"
        />
      </mat-form-field>
    </div>

    @if (error(); as message) {
      <div class="error-banner" role="alert">
        <mat-icon aria-hidden="true">error</mat-icon>
        {{ message }}
      </div>
    }

    <section class="panel panel--flush">
      @if (loading()) {
        <mat-progress-bar mode="indeterminate" aria-label="Loading incidents" />
      } @else {
        <div class="progress-spacer"></div>
      }
      @if (!loading() && rows().length === 0) {
        <p class="empty">No incidents match these filters.</p>
      } @else {
        <div class="table-wrap">
          <table class="data-table">
            <caption class="sr-only">
              Incidents
            </caption>
            <thead>
              <tr>
                <th scope="col">Report no</th>
                <th scope="col">Date and time</th>
                <th scope="col">Type</th>
                <th scope="col">Project</th>
                <th scope="col" class="num">Workers</th>
                <th scope="col" class="num">Lost days</th>
                <th scope="col">Description</th>
              </tr>
            </thead>
            <tbody>
              @for (i of rows(); track i.id) {
                <tr>
                  <td>
                    <a class="row-link mono" [routerLink]="['/incidents', i.id]">{{
                      i.report_no
                    }}</a>
                  </td>
                  <td class="nowrap">{{ dateTime(i.occurred_at) }}</td>
                  <td>{{ i.incident_type.name }}</td>
                  <td>
                    @if (i.project; as p) {
                      <span [matTooltip]="p.name">{{ p.code }}</span>
                    }
                  </td>
                  <td class="num">{{ i.workers_count | number }}</td>
                  <td class="num">{{ i.lost_days | number }}</td>
                  <td class="wrap">
                    <span class="clamp">{{ i.description ?? '—' }}</span>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
      @if (total() !== null) {
        <mat-paginator
          [length]="total()"
          [pageIndex]="page()"
          [pageSize]="perPage()"
          [pageSizeOptions]="[25, 50, 100]"
          (page)="onPage($event)"
          aria-label="Incident pages"
        />
      }
    </section>
  `,
  styleUrls: ['../../admin/admin.scss', '../ui/register.scss'],
  styles: `
    .clamp {
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
  `,
})
export class IncidentsPage {
  private readonly gateway = inject(HseGateway);
  private readonly auth = inject(AuthService);
  protected readonly projectContext = inject(ProjectContextService);

  protected readonly dateTime = displayDateTime;
  protected readonly today = businessToday();
  protected readonly options = toSignal(
    this.gateway.options().pipe(catchError(() => of(EMPTY_HSE_OPTIONS))),
    { initialValue: EMPTY_HSE_OPTIONS },
  );

  protected readonly type = signal<string | null>(null);
  protected readonly from = signal('');
  protected readonly to = signal('');
  protected readonly searchText = signal('');
  private readonly search = toSignal(
    toObservable(this.searchText).pipe(debounceTime(300), distinctUntilChanged()),
    { initialValue: '' },
  );
  protected readonly page = signal(0);
  protected readonly perPage = signal(25);

  protected readonly rows = signal<readonly Incident[]>([]);
  protected readonly total = signal<number | null>(null);
  protected readonly cards = computed<CountCard[]>(() => [
    { label: 'Incidents', value: this.total(), icon: 'warning' },
  ]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);

  protected readonly subtitle = computed(() => {
    const p = this.projectContext.selected();
    return p ? projectLabel(p) : 'All projects you have access to';
  });
  protected readonly canReport = computed(() =>
    this.projectContext.projects().some((p) => this.auth.can('safety.incidents.add', p.id)),
  );

  constructor() {
    effect((onCleanup) => {
      const query = {
        project: this.projectContext.selectedId(),
        status: null,
        type: this.type(),
        search: this.search(),
        from: this.from() || null,
        to: this.to() || null,
        page: this.page() + 1,
        per_page: this.perPage(),
      };
      untracked(() => this.loading.set(true));
      const sub = this.gateway.incidents(query).subscribe({
        next: (r) => {
          this.rows.set(r.data);
          this.total.set(r.meta.total);
          this.error.set(null);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.error.set(apiErrorMessage(err, 'Could not load incidents.'));
          this.loading.set(false);
        },
      });
      onCleanup(() => sub.unsubscribe());
    });

    effect(() => {
      this.projectContext.selectedId();
      this.type();
      this.from();
      this.to();
      this.search();
      untracked(() => this.page.set(0));
    });
  }

  protected onPage(e: PageEvent): void {
    this.page.set(e.pageIndex);
    this.perPage.set(e.pageSize);
  }
}
