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
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import { Observable, debounceTime, distinctUntilChanged, filter, switchMap } from 'rxjs';

import { AuthService } from '../../core/auth/auth.service';
import { ProjectContextService } from '../../core/project/project-context.service';
import { apiErrorMessage } from '../../shared/http/api-error';
import { confirmAction } from '../../shared/ui/confirm.dialog';
import { PageHeader } from '../../shared/ui/page-header';
import { displayDate } from '../../shared/util/dates';
import { projectLabel } from '../../shared/util/project-label';
import { PageMeta } from '../employees/employees.models';
import { StatusFilter, StatusFilterOption } from '../hse/ui/status-filter';
import { QrGateway } from './qr.gateway';
import { OldTagState, QrRow, StickerMode, TagState } from './qr.models';

/** Same cap as the API (10 A4 pages of 18). */
export const MAX_STICKERS = 180;

const TAG_FILTERS: readonly StatusFilterOption[] = [
  { value: null, label: 'All', icon: 'list', tone: 'neutral', count: null },
  { value: 'unprinted', label: 'Not printed', icon: 'print_disabled', tone: 'due', count: null },
  { value: 'printed', label: 'Printed', icon: 'check_circle', tone: 'valid', count: null },
  { value: 'none', label: 'No tag', icon: 'help', tone: 'missing', count: null },
];

/** QR & stickers: choose workers -> preview the A4 sheet -> download the PDF; reissue or revoke tags. */
@Component({
  selector: 'app-qr-stickers-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatMenuModule,
    MatPaginatorModule,
    MatProgressBarModule,
    MatTooltipModule,
    PageHeader,
    StatusFilter,
  ],
  template: `
    <app-page-header title="QR & stickers" [subtitle]="subtitle()">
      <a mat-stroked-button routerLink="/scan">
        <mat-icon aria-hidden="true">qr_code_scanner</mat-icon>
        Scan a helmet
      </a>
    </app-page-header>

    <div class="register-filters">
      <app-status-filter
        label="Tag state"
        [options]="tagFilters"
        [value]="tag()"
        (valueChange)="tag.set($any($event))"
      />
      <div class="register-filters__group">
        <mat-form-field class="register-search" subscriptSizing="dynamic">
          <mat-icon matPrefix aria-hidden="true">search</mat-icon>
          <mat-label>Search name, employee no or tag code</mat-label>
          <input
            matInput
            [value]="searchText()"
            (input)="searchText.set($any($event.target).value)"
            maxlength="100"
          />
        </mat-form-field>
      </div>
    </div>

    <div class="selection-bar" [class.selection-bar--active]="selectedCount() > 0">
      <span class="selection-bar__count" aria-live="polite">
        @if (selectedCount() > 0) {
          <strong>{{ selectedCount() }}</strong> selected
          @if (selectedCount() > max) {
            <span class="selection-bar__warn"> · at most {{ max }} per sheet</span>
          }
        } @else {
          Select workers to print their helmet stickers.
        }
      </span>
      <span class="selection-bar__actions">
        @if (selectedCount() > 0) {
          <button mat-button type="button" (click)="clearSelection()">Clear</button>
        }
        <button
          mat-stroked-button
          type="button"
          [disabled]="!canPrint() || busy()"
          (click)="preview()"
        >
          <mat-icon aria-hidden="true">open_in_new</mat-icon>
          Preview sheet
        </button>
        <button
          mat-flat-button
          type="button"
          [disabled]="!canPrint() || busy()"
          (click)="download()"
        >
          <mat-icon aria-hidden="true">download</mat-icon>
          Download PDF
        </button>
      </span>
    </div>

    @if (error(); as message) {
      <div class="error-banner" role="alert">
        <mat-icon aria-hidden="true">error</mat-icon>
        {{ message }}
      </div>
    }

    <section class="panel panel--flush">
      @if (loading() || busy()) {
        <mat-progress-bar mode="indeterminate" aria-label="Working" />
      } @else {
        <div class="progress-spacer"></div>
      }
      @if (!loading() && rows().length === 0) {
        <p class="empty">No workers match these filters.</p>
      } @else {
        <div class="table-wrap">
          <table class="data-table">
            <caption class="sr-only">
              Workers and their helmet tags
            </caption>
            <thead>
              <tr>
                <th scope="col" class="check">
                  <mat-checkbox
                    [checked]="pageState() === 'all'"
                    [indeterminate]="pageState() === 'some'"
                    (change)="togglePage($event.checked)"
                    aria-label="Select all workers on this page"
                  />
                </th>
                <th scope="col">Employee no</th>
                <th scope="col">Name</th>
                <th scope="col">Project</th>
                <th scope="col">Blood</th>
                <th scope="col">Tag</th>
                <th scope="col">Issued</th>
                <th scope="col"><span class="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              @for (r of rows(); track r.id) {
                <tr [class.selected]="selected().has(r.id)">
                  <td class="check">
                    <mat-checkbox
                      [checked]="selected().has(r.id)"
                      (change)="toggle(r, $event.checked)"
                      [attr.aria-label]="'Select ' + r.full_name"
                    />
                  </td>
                  <td class="mono">{{ r.employee_no }}</td>
                  <td>
                    <a class="row-link" [routerLink]="['/employees', r.id]">{{ r.full_name }}</a>
                  </td>
                  <td>
                    @if (r.project; as p) {
                      <span [matTooltip]="p.name">{{ p.code }}</span>
                    } @else {
                      —
                    }
                  </td>
                  <td>{{ r.blood_group ?? '—' }}</td>
                  <td>
                    @if (r.helmet_tag; as t) {
                      @if (t.printed_at) {
                        <span class="tag" data-tone="valid"
                          ><mat-icon aria-hidden="true">check_circle</mat-icon>Printed
                          {{ date(t.printed_at) }}</span
                        >
                      } @else {
                        <span class="tag" data-tone="due"
                          ><mat-icon aria-hidden="true">print_disabled</mat-icon>Not printed</span
                        >
                      }
                    } @else {
                      <span class="tag" data-tone="missing"
                        ><mat-icon aria-hidden="true">help</mat-icon>No tag</span
                      >
                    }
                  </td>
                  <td>{{ date(r.helmet_tag?.issued_at) || '—' }}</td>
                  <td class="actions-col">
                    @if (canManage(r)) {
                      <button
                        mat-icon-button
                        type="button"
                        [matMenuTriggerFor]="menu"
                        [attr.aria-label]="'Tag actions for ' + r.full_name"
                      >
                        <mat-icon>more_vert</mat-icon>
                      </button>
                      <mat-menu #menu="matMenu" xPosition="before">
                        @if (r.helmet_tag) {
                          <button mat-menu-item type="button" (click)="reissue(r, 'lost')">
                            <mat-icon aria-hidden="true">autorenew</mat-icon>
                            New code (helmet lost)
                          </button>
                          <button mat-menu-item type="button" (click)="reissue(r, 'revoked')">
                            <mat-icon aria-hidden="true">sync_lock</mat-icon>
                            New code (revoke old)
                          </button>
                          <button mat-menu-item type="button" (click)="revoke(r)">
                            <mat-icon aria-hidden="true">block</mat-icon>
                            Revoke tag
                          </button>
                        } @else {
                          <button mat-menu-item type="button" (click)="reissue(r)">
                            <mat-icon aria-hidden="true">qr_code_2</mat-icon>
                            Issue tag
                          </button>
                        }
                      </mat-menu>
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
      @if (meta(); as m) {
        <mat-paginator
          [length]="m.total"
          [pageIndex]="page()"
          [pageSize]="perPage()"
          [pageSizeOptions]="[25, 50, 100]"
          (page)="onPage($event)"
          aria-label="Worker pages"
        />
      }
    </section>
  `,
  styleUrls: ['../admin/admin.scss', '../hse/ui/register.scss', './qr-stickers.page.scss'],
})
export class QrStickersPage {
  private readonly gateway = inject(QrGateway);
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  protected readonly projectContext = inject(ProjectContextService);

  protected readonly date = displayDate;
  protected readonly tagFilters = TAG_FILTERS;
  protected readonly max = MAX_STICKERS;

  protected readonly tag = signal<TagState | null>(null);
  protected readonly searchText = signal('');
  private readonly search = toSignal(
    toObservable(this.searchText).pipe(debounceTime(300), distinctUntilChanged()),
    { initialValue: '' },
  );
  protected readonly page = signal(0);
  protected readonly perPage = signal(50);
  private readonly reload = signal(0);

  protected readonly rows = signal<readonly QrRow[]>([]);
  protected readonly meta = signal<PageMeta | null>(null);
  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  /** Kept across pages and filters, in the order picked (= order on the sheet). */
  protected readonly selected = signal<ReadonlyMap<string, QrRow>>(new Map());
  protected readonly selectedCount = computed(() => this.selected().size);
  protected readonly canPrint = computed(
    () => this.selectedCount() > 0 && this.selectedCount() <= MAX_STICKERS,
  );
  protected readonly pageState = computed<'none' | 'some' | 'all'>(() => {
    const rows = this.rows();
    const n = rows.filter((r) => this.selected().has(r.id)).length;
    return n === 0 ? 'none' : n === rows.length ? 'all' : 'some';
  });

  protected readonly subtitle = computed(() => {
    const p = this.projectContext.selected();
    return `Helmet QR tags and A4 sticker sheets · ${p ? projectLabel(p) : 'all your projects'}`;
  });

  constructor() {
    effect((onCleanup) => {
      this.reload();
      const query = {
        search: this.search(),
        project: this.projectContext.selectedId(),
        tag: this.tag(),
        page: this.page() + 1,
        per_page: this.perPage(),
      };
      untracked(() => this.loading.set(true));
      const sub = this.gateway.list(query).subscribe({
        next: (r) => {
          this.rows.set(r.data);
          this.meta.set(r.meta);
          this.error.set(null);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.error.set(apiErrorMessage(err, 'Could not load workers.'));
          this.loading.set(false);
        },
      });
      onCleanup(() => sub.unsubscribe());
    });

    effect(() => {
      this.projectContext.selectedId();
      this.tag();
      this.search();
      untracked(() => this.page.set(0));
    });
  }

  protected canManage(row: QrRow): boolean {
    return this.auth.can('qr.manage', row.project?.id ?? null);
  }

  protected toggle(row: QrRow, on: boolean): void {
    this.selected.update((current) => {
      const next = new Map(current);
      if (on) next.set(row.id, row);
      else next.delete(row.id);
      return next;
    });
  }

  protected togglePage(on: boolean): void {
    for (const row of this.rows()) this.toggle(row, on);
  }

  protected clearSelection(): void {
    this.selected.set(new Map());
  }

  protected onPage(e: PageEvent): void {
    this.page.set(e.pageIndex);
    this.perPage.set(e.pageSize);
  }

  /** Opens the sheet in a new tab (the browser's PDF viewer). Nothing is marked as printed. */
  protected preview(): void {
    const ids = [...this.selected().keys()];
    // Opened inside the click so pop-up blockers allow it; filled when the PDF arrives.
    const tab = window.open('', '_blank');
    if (tab) tab.opener = null;
    let shown = false;
    this.sheet(ids, 'preview').subscribe({
      next: (pdf) => {
        shown = true;
        const url = URL.createObjectURL(pdf);
        if (tab) tab.location.href = url;
        else saveBlob(pdf, 'helmet-stickers-preview.pdf');
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      },
      complete: () => {
        if (!shown) tab?.close();
      },
    });
  }
  protected download(): void {
    const ids = [...this.selected().keys()];
    this.sheet(ids, 'print').subscribe((pdf) => {
      saveBlob(pdf, `helmet-stickers-${new Date().toISOString().slice(0, 10)}.pdf`);
      this.snackBar.open(`${ids.length} sticker${ids.length === 1 ? '' : 's'} downloaded.`, 'OK', {
        duration: 4000,
      });
      this.clearSelection();
      this.reload.update((n) => n + 1); // printed dates and new tags
    });
  }

  protected reissue(row: QrRow, oldTag?: OldTagState): void {
    const isNew = !row.helmet_tag;
    const message = isNew
      ? `Issue a helmet QR tag for ${row.full_name}?`
      : `${row.full_name} gets a new QR code. The current sticker stops working immediately` +
        (oldTag === 'lost' ? ' (marked as lost).' : ' (marked as revoked).') +
        ' Print and stick the new one.';
    confirmAction(this.dialog, {
      title: isNew ? 'Issue tag' : 'New QR code',
      message,
      confirmLabel: isNew ? 'Issue' : 'Replace code',
      destructive: !isNew,
    })
      .pipe(
        filter(Boolean),
        switchMap(() => this.gateway.issue(row.id, oldTag)),
      )
      .subscribe({
        next: () => {
          this.snackBar.open(
            isNew ? 'Tag issued.' : 'New code issued. Print a new sticker.',
            'OK',
            {
              duration: 4000,
            },
          );
          this.reload.update((n) => n + 1);
        },
        error: (err: unknown) => this.error.set(apiErrorMessage(err, 'Could not issue the tag.')),
      });
  }

  protected revoke(row: QrRow): void {
    confirmAction(this.dialog, {
      title: 'Revoke tag',
      message: `The QR sticker on ${row.full_name}'s helmet will show "invalid tag" from now on. No new code is issued.`,
      confirmLabel: 'Revoke',
      destructive: true,
    })
      .pipe(
        filter(Boolean),
        switchMap(() => this.gateway.revoke(row.id)),
      )
      .subscribe({
        next: () => {
          this.snackBar.open('Tag revoked.', 'OK', { duration: 4000 });
          this.toggle(row, false);
          this.reload.update((n) => n + 1);
        },
        error: (err: unknown) => this.error.set(apiErrorMessage(err, 'Could not revoke the tag.')),
      });
  }

  private sheet(ids: readonly string[], mode: StickerMode): Observable<Blob> {
    this.busy.set(true);
    this.error.set(null);
    return new Observable<Blob>((subscriber) =>
      this.gateway.stickers(ids, mode).subscribe({
        next: (pdf) => {
          this.busy.set(false);
          subscriber.next(pdf);
          subscriber.complete();
        },
        error: (err: unknown) => {
          this.busy.set(false);
          // The body of a failed blob request is a Blob, not JSON: give a plain message.
          this.error.set(
            apiErrorMessage(
              err,
              'Could not create the sticker sheet. Check that you may manage QR tags on every selected project.',
            ),
          );
          subscriber.complete();
        },
      }),
    );
  }
}

/** Saves a Blob as a file through a temporary object URL. */
function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
