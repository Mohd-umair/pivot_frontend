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
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import { debounceTime, distinctUntilChanged } from 'rxjs';

import { HasPermissionDirective } from '../../core/auth/has-permission.directive';
import { AuthService } from '../../core/auth/auth.service';
import { ProjectContextService } from '../../core/project/project-context.service';
import { Project } from '../../core/project/project.models';
import { saveBlob } from '../../shared/files/file-viewer';
import { apiErrorMessage } from '../../shared/http/api-error';
import { PageHeader } from '../../shared/ui/page-header';
import { Pill } from '../../shared/ui/pill';
import { displayDate, displayDateTime } from '../../shared/util/dates';
import { projectLabel, projectShort } from '../../shared/util/project-label';
import { AttendanceGateway } from './attendance.gateway';
import { OtherSitePage as Answer, OtherSiteQuery, OtherSiteRow } from './attendance.models';

/** "Away for" choices, in days in a row. */
const DAY_CHOICES = [1, 2, 3, 5, 7] as const;

/**
 * At another site (/attendance/other-site, attendance.other-site.view): workers whose
 * latest punches are at another site than their current project. View only.
 */
@Component({
  selector: 'app-other-site-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    HasPermissionDirective,
    DecimalPipe,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatPaginatorModule,
    MatProgressBarModule,
    MatSelectModule,
    MatTooltipModule,
    PageHeader,
    Pill,
  ],
  template: `
    <app-page-header title="At another site" [subtitle]="subtitle()">
      <button
        *appHasPermission="'attendance.other-site.export'"
        mat-flat-button
        type="button"
        [disabled]="downloading() || total() === 0"
        (click)="download()"
      >
        <mat-icon>download</mat-icon>
        {{ downloading() ? 'Preparing…' : 'Download Excel' }}
      </button>
    </app-page-header>

    <div class="register-filters">
      <div class="register-filters__group">
        <mat-form-field class="register-select" subscriptSizing="dynamic">
          <mat-label>Away for</mat-label>
          <mat-select [value]="minDays()" (valueChange)="minDays.set($event)">
            @for (d of dayChoices; track d) {
              <mat-option [value]="d">{{ d }} {{ d === 1 ? 'day' : 'days' }} or more</mat-option>
            }
          </mat-select>
        </mat-form-field>
      </div>
      <mat-form-field class="register-search" subscriptSizing="dynamic">
        <mat-icon matPrefix aria-hidden="true">search</mat-icon>
        <mat-label>Search name or employee no</mat-label>
        <input
          matInput
          maxlength="100"
          [value]="searchText()"
          (input)="searchText.set($any($event.target).value)"
        />
      </mat-form-field>
    </div>

    @if (error() ?? answer()?.sync?.failed_message; as message) {
      <div class="error-banner" role="alert">
        <mat-icon aria-hidden="true">error</mat-icon>
        {{ message }}
      </div>
    }

    @if (answer(); as a) {
      <div class="summary" aria-live="polite">
        <p class="stat">
          <strong>{{ a.totals.away | number }}</strong>
          <span>
            {{ a.totals.away === 1 ? 'worker' : 'workers' }} last punched at a project that is not
            their own.
          </span>
        </p>
        <p class="stat">
          <strong>{{ a.totals.request | number }}</strong>
          <span>
            of them did this for {{ a.request_days }} {{ a.request_days === 1 ? 'day' : 'days' }} or
            more in a row. Only these get a transfer request.
            @if (canApprove()) {
              <a class="row-link" routerLink="/attendance/transfers">Open Transfer requests</a>
            }
          </span>
        </p>
        @if (a.sync.last_success_at; as at) {
          <p class="read muted">
            The app last read the punch machines on {{ dateTime(at) }}. Later punches are not
            counted yet.
          </p>
        }
      </div>
      @if (a.devices_without_project > 0) {
        <p class="hint">
          {{ a.devices_without_project }}
          {{ a.devices_without_project === 1 ? 'punch device has' : 'punch devices have' }} no
          project yet, so punches there are not used.
          @if (canSetDevices()) {
            <a class="row-link" routerLink="/admin/punch-devices">Set the projects</a>
          }
        </p>
      }
    }

    <section class="panel panel--flush">
      @if (loading()) {
        <mat-progress-bar mode="indeterminate" aria-label="Loading workers at another site" />
      } @else {
        <div class="progress-spacer"></div>
      }
      @if (!loading() && rows().length === 0) {
        <p class="empty">
          {{
            answer()?.sync?.last_success_at
              ? 'No worker matches. Everyone who punched was at their own project.'
              : 'No punches have been brought in yet.'
          }}
        </p>
      } @else {
        <div class="table-wrap">
          <table class="data-table">
            <caption class="sr-only">
              Workers at another site
            </caption>
            <thead>
              <tr>
                <th scope="col">Worker</th>
                <th scope="col">Trade / position</th>
                <th scope="col">Current project</th>
                <th scope="col">Punched at</th>
                <th scope="col">Days in a row</th>
                <th scope="col">Since</th>
                <th scope="col">Last punch</th>
              </tr>
            </thead>
            <tbody>
              @for (r of rows(); track r.employee.id) {
                <tr>
                  <td class="wrap name">
                    <a class="row-link" [routerLink]="['/employees', r.employee.id]">{{
                      r.employee.full_name
                    }}</a>
                    <div class="mono muted small">{{ r.employee.employee_no }}</div>
                  </td>
                  <td class="wrap">{{ r.employee.position ?? '—' }}</td>
                  <td class="wrap">
                    @if (r.project; as p) {
                      <span [matTooltip]="p.name">{{ short(p) }}</span>
                    } @else {
                      <span class="muted">No project</span>
                    }
                  </td>
                  <td class="wrap site">
                    <div>{{ sites(r) }}</div>
                    <div class="muted small">{{ r.site.device }}</div>
                  </td>
                  <td>
                    <app-pill
                      [tone]="r.days >= (answer()?.request_days ?? 2) ? 'warning' : 'neutral'"
                      >{{ r.days }} {{ r.days === 1 ? 'day' : 'days' }}</app-pill
                    >
                  </td>
                  <td class="nowrap">{{ date(r.since) }}</td>
                  <td class="nowrap">{{ dateTime(r.last_punch_at) }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
      @if (total() > 0) {
        <mat-paginator
          [length]="total()"
          [pageIndex]="page()"
          [pageSize]="perPage()"
          [pageSizeOptions]="[25, 50, 100]"
          (page)="onPage($event)"
          aria-label="Pages of workers at another site"
        />
      }
    </section>
  `,
  styleUrls: ['../admin/admin.scss', '../hse/ui/register.scss', './attendance-table.scss'],
  styles: `
    .summary {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
      margin: 0 0 16px;
      font-size: 14px;
    }
    .stat {
      display: flex;
      align-items: center;
      gap: 14px;
      margin: 0;
      padding: 12px 16px;
      border: 1px solid var(--app-card-border);
      border-radius: var(--app-card-radius);
      background: var(--app-card-bg);
    }
    .stat strong {
      font-size: 26px;
      line-height: 1.2;
      font-variant-numeric: tabular-nums;
    }
    @media (max-width: 800px) {
      .summary {
        grid-template-columns: minmax(0, 1fr);
      }
    }
    .read {
      grid-column: 1 / -1;
      margin: 0;
      font-size: 13px;
    }
    .hint {
      margin: 0 0 12px;
      font-size: 13px;
    }
    .muted {
      color: var(--mat-sys-on-surface-variant);
    }
  `,
})
export class OtherSitePage {
  private readonly gateway = inject(AttendanceGateway);
  private readonly snackBar = inject(MatSnackBar);
  private readonly auth = inject(AuthService);
  private readonly projectContext = inject(ProjectContextService);

  protected readonly dayChoices = DAY_CHOICES;
  protected readonly date = displayDate;
  protected readonly dateTime = displayDateTime;
  protected readonly short = projectShort;

  protected readonly minDays = signal<number>(2);
  protected readonly searchText = signal('');
  private readonly search = toSignal(
    toObservable(this.searchText).pipe(debounceTime(300), distinctUntilChanged()),
    { initialValue: '' },
  );
  protected readonly page = signal(0);
  protected readonly perPage = signal(50);

  protected readonly answer = signal<Answer | null>(null);
  protected readonly rows = computed<readonly OtherSiteRow[]>(() => this.answer()?.data ?? []);
  protected readonly total = computed(() => this.answer()?.meta.total ?? 0);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly downloading = signal(false);
  protected readonly canApprove = computed(() =>
    this.auth.can('attendance.transfer-requests.view'),
  );
  protected readonly canSetDevices = computed(() => this.auth.can('attendance.devices.view'));

  private readonly query = computed<OtherSiteQuery>(() => ({
    project: this.projectContext.selectedId(),
    min_days: this.minDays(),
    search: this.search(),
  }));

  protected readonly subtitle = computed(() => {
    const p = this.projectContext.selected();
    return `Workers who punch at another site than their current project · ${p ? projectLabel(p) : 'all your projects'}`;
  });

  constructor() {
    // A new filter starts again at page 1.
    effect(() => {
      this.query();
      untracked(() => this.page.set(0));
    });

    effect((onCleanup) => {
      const query = this.query();
      const page = this.page() + 1;
      const perPage = this.perPage();
      untracked(() => this.loading.set(true));
      const sub = this.gateway.otherSite(query, page, perPage).subscribe({
        next: (a) => {
          this.answer.set(a);
          this.error.set(null);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.error.set(apiErrorMessage(err, 'Could not load the list.'));
          this.loading.set(false);
        },
      });
      onCleanup(() => sub.unsubscribe());
    });
  }

  protected sites(r: OtherSiteRow): string {
    return r.site.projects.map((p: Project) => projectShort(p)).join(' or ');
  }

  protected onPage(e: PageEvent): void {
    this.page.set(e.pageIndex);
    this.perPage.set(e.pageSize);
  }

  protected download(): void {
    if (this.downloading()) return;
    this.downloading.set(true);
    this.gateway.downloadOtherSite(this.query()).subscribe({
      next: ({ blob, fileName }) => {
        this.downloading.set(false);
        saveBlob(blob, fileName);
        this.snackBar.open(`Downloaded ${fileName}`, 'Dismiss', { duration: 4000 });
      },
      error: (err: unknown) => {
        this.downloading.set(false);
        this.snackBar.open(apiErrorMessage(err, 'Could not prepare the Excel file.'), 'Dismiss', {
          duration: 6000,
        });
      },
    });
  }
}
