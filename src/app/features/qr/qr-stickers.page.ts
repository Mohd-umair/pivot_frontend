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
import { HasPermissionDirective } from '../../core/auth/has-permission.directive';
import { ProjectContextService } from '../../core/project/project-context.service';
import { apiErrorMessage } from '../../shared/http/api-error';
import { AlertBanner } from '../../shared/ui/alert-banner';
import { Card } from '../../shared/ui/card';
import { Chip } from '../../shared/ui/chip';
import { confirmAction } from '../../shared/ui/confirm.dialog';
import { PageHeader } from '../../shared/ui/page-header';
import { Pill } from '../../shared/ui/pill';
import { displayDate } from '../../shared/util/dates';
import { projectLabel } from '../../shared/util/project-label';
import { PageMeta } from '../employees/employees.models';
import { StatusFilter, StatusFilterOption } from '../hse/ui/status-filter';
import { QrGateway } from './qr.gateway';
import { OldTagState, QrFilters, QrRow, QrSummary, StickerMode, TagState } from './qr.models';

/** Same cap as the API (10 A4 pages of 18). */
export const MAX_STICKERS = 180;
export const STICKERS_PER_SHEET = 18;

const TAG_FILTERS: readonly Omit<StatusFilterOption, 'count'>[] = [
  { value: null, label: 'All', icon: 'list', tone: 'neutral' },
  { value: 'none', label: 'No tag', icon: 'help', tone: 'missing' },
  { value: 'unprinted', label: 'Not printed', icon: 'print_disabled', tone: 'due' },
  { value: 'printed', label: 'Printed', icon: 'check_circle', tone: 'valid' },
];

/** Label of the "select all that match" button. */
export function selectAllLabel(total: number, max = MAX_STICKERS): string {
  return total <= max
    ? `Select all ${total.toLocaleString()}`
    : `Select first ${max} of ${total.toLocaleString()}`;
}

/**
 * QR & stickers: counts per tag state, pick workers (one by one or all that
 * match) -> preview the A4 sheet -> download the PDF; issue, reissue or revoke
 * tags. The API lists only workers whose tags the user may manage.
 */
@Component({
  selector: 'app-qr-stickers-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    HasPermissionDirective,
    DecimalPipe,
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
    AlertBanner,
    Card,
    Chip,
    PageHeader,
    Pill,
    StatusFilter,
  ],
  templateUrl: './qr-stickers.page.html',
  styleUrls: ['../hse/ui/register.scss', './qr-stickers.page.scss'],
})
export class QrStickersPage {
  private readonly auth = inject(AuthService);
  private readonly gateway = inject(QrGateway);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  protected readonly projectContext = inject(ProjectContextService);

  protected readonly date = displayDate;
  protected readonly max = MAX_STICKERS;

  protected readonly tag = signal<TagState | null>(null);
  protected readonly includeLeft = signal(false);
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
  protected readonly summary = signal<QrSummary | null>(null);
  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  private readonly filters = computed<QrFilters>(() => ({
    search: this.search(),
    project: this.projectContext.selectedId(),
    tag: this.tag(),
    includeLeft: this.includeLeft(),
  }));

  /** Worker ids, kept across pages and filters, in the order picked (= order on the sheet). */
  protected readonly selected = signal<ReadonlySet<string>>(new Set());
  protected readonly selectedCount = computed(() => this.selected().size);
  protected readonly sheets = computed(() => Math.ceil(this.selectedCount() / STICKERS_PER_SHEET));
  protected readonly canPrint = computed(
    () => this.selectedCount() > 0 && this.selectedCount() <= MAX_STICKERS,
  );
  /** Ticking workers is only for printing: without it the page is a plain list. */
  protected readonly mayPrint = computed(() => this.auth.can('qr.tags.print'));
  private readonly printable = computed(() => this.rows().filter((r) => r.abilities.qr_print));
  protected readonly pageState = computed<'none' | 'some' | 'all'>(() => {
    const rows = this.printable();
    const n = rows.filter((r) => this.selected().has(r.id)).length;
    return n === 0 ? 'none' : n === rows.length ? 'all' : 'some';
  });
  protected readonly selectAllLabel = computed(() => selectAllLabel(this.meta()?.total ?? 0));

  protected readonly tagFilters = computed<readonly StatusFilterOption[]>(() => {
    const s = this.summary();
    return TAG_FILTERS.map((o) => ({
      ...o,
      count: s === null ? null : o.value === null ? s.total : s[o.value as TagState],
    }));
  });

  protected readonly subtitle = computed(() => {
    const p = this.projectContext.selected();
    return `Helmet QR tags and A4 sticker sheets · ${p ? projectLabel(p) : 'all your projects'}`;
  });

  constructor() {
    effect((onCleanup) => {
      this.reload();
      const query = { ...this.filters(), page: this.page() + 1, per_page: this.perPage() };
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

    // Counts per tag state: not refetched when only the tag tab or the page changes.
    effect((onCleanup) => {
      this.reload();
      const filters: QrFilters = {
        search: this.search(),
        project: this.projectContext.selectedId(),
        includeLeft: this.includeLeft(),
        tag: null,
      };
      const sub = this.gateway
        .summary(filters)
        .subscribe({ next: (s) => this.summary.set(s), error: () => this.summary.set(null) });
      onCleanup(() => sub.unsubscribe());
    });

    effect(() => {
      this.filters();
      untracked(() => this.page.set(0));
    });
  }

  protected toggle(id: string, on: boolean): void {
    this.selected.update((current) => {
      const next = new Set(current);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  protected togglePage(on: boolean): void {
    for (const row of this.printable()) this.toggle(row.id, on);
  }

  protected clearSelection(): void {
    this.selected.set(new Set());
  }

  /** Adds every worker that matches the filters (up to one download) to the selection. */
  protected selectAllMatching(): void {
    this.busy.set(true);
    this.gateway.selectable(this.filters()).subscribe({
      next: (r) => {
        this.busy.set(false);
        this.selected.update((current) => new Set([...current, ...r.ids]));
        if (r.total > r.limit) {
          this.snackBar.open(
            `Selected the first ${r.limit} of ${r.total}. Download them, then select the rest.`,
            'OK',
            { duration: 6000 },
          );
        }
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.error.set(apiErrorMessage(err, 'Could not select the workers.'));
      },
    });
  }

  protected onPage(e: PageEvent): void {
    this.page.set(e.pageIndex);
    this.perPage.set(e.pageSize);
  }

  /** Opens the sheet in a new tab (the browser's PDF viewer). Nothing is marked as printed. */
  protected preview(): void {
    const ids = [...this.selected()];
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
    const ids = [...this.selected()];
    this.sheet(ids, 'print').subscribe((pdf) => {
      saveBlob(pdf, `helmet-stickers-${new Date().toISOString().slice(0, 10)}.pdf`);
      this.snackBar.open(`${ids.length} sticker${ids.length === 1 ? '' : 's'} downloaded.`, 'OK', {
        duration: 4000,
      });
      this.clearSelection();
      this.reload.update((n) => n + 1); // printed dates, new tags and counts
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
          this.toggle(row.id, false);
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
              'Could not create the sticker sheet. Check that you may print QR tags on every selected project.',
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
