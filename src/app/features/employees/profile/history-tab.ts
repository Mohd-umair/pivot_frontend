import { ChangeDetectionStrategy, Component, effect, inject, input, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';

import { apiErrorMessage } from '../../../shared/http/api-error';
import { displayDate, displayDateTime } from '../../../shared/util/dates';
import { EmployeesGateway } from '../employees.gateway';
import {
  CONTRACT_LABELS,
  DOCUMENT_LABELS,
  HistoryEntry,
  HistoryValue,
  STATUS_LABELS,
} from '../employees.models';

const EVENT_ICONS: Record<string, string> = {
  created: 'add_circle',
  updated: 'edit',
  deleted: 'delete',
  restored: 'restore',
};

/** "full_name" -> "Full name". */
export function fieldLabel(field: string): string {
  const text = field.replace(/_/g, ' ').trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const VALUE_LABELS: Record<string, Readonly<Record<string, string>>> = {
  status: STATUS_LABELS,
  contract_type: CONTRACT_LABELS,
  doc_type: DOCUMENT_LABELS,
};

/** A logged value for display: dates as dd-MMM-yyyy, enum values as their labels. */
export function historyValue(field: string, value: HistoryValue): string {
  if (value === null || value === '') return '—';
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return displayDate(value);
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return VALUE_LABELS[field]?.[String(value)] ?? String(value);
}

/** Audit trail of the record and its documents, contacts and assignments. */
@Component({
  selector: 'app-history-tab',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatIconModule, MatProgressBarModule],
  template: `
    <h2 class="panel__title history-title">Change history</h2>
    @if (error(); as message) {
      <div class="error-banner" role="alert">{{ message }}</div>
    }
    @if (entries().length === 0 && !loading()) {
      <p class="empty">No changes recorded yet.</p>
    }
    <ol class="timeline">
      @for (e of entries(); track e.id) {
        <li>
          <mat-icon aria-hidden="true">{{ icon(e.event) }}</mat-icon>
          <div class="flex-1">
            <div>
              <strong>{{ e.by ?? 'System' }}</strong>
              {{ e.event ?? 'changed' }} {{ e.subject }}
              <span class="muted"> · {{ when(e.at) }}</span>
            </div>
            @if (e.changes.length > 0) {
              <table class="changes">
                <caption class="sr-only">
                  Changed fields
                </caption>
                <tbody>
                  @for (c of e.changes; track c.field) {
                    <tr>
                      <th scope="row">{{ label(c.field) }}</th>
                      @if (e.event === 'created') {
                        <td colspan="3">{{ show(c.field, c.new) }}</td>
                      } @else {
                        <td class="muted">{{ show(c.field, c.old) }}</td>
                        <td aria-hidden="true">→</td>
                        <td>{{ show(c.field, c.new) }}</td>
                      }
                    </tr>
                  }
                </tbody>
              </table>
            }
          </div>
        </li>
      }
    </ol>
    @if (loading()) {
      <mat-progress-bar mode="indeterminate" aria-label="Loading history" />
    } @else if (hasMore()) {
      <button mat-button type="button" (click)="more()">Show older changes</button>
    }
  `,
  styleUrl: '../../admin/admin.scss',
  styles: `
    .panel__title.history-title {
      margin-bottom: 16px;
    }
    .timeline {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .timeline li {
      display: flex;
      gap: 12px;
      padding: 12px 0;
      border-bottom: 1px solid var(--mat-sys-outline-variant);
      font-size: 13px;
    }
    .timeline mat-icon {
      flex: none;
      color: var(--mat-sys-on-surface-variant);
    }
    .changes {
      margin-top: 6px;
      border-collapse: collapse;
    }
    .changes th,
    .changes td {
      padding: 2px 12px 2px 0;
      text-align: left;
      vertical-align: top;
      font-weight: 400;
    }
    .changes th {
      color: var(--mat-sys-on-surface-variant);
      white-space: nowrap;
    }
  `,
})
export class HistoryTab {
  private readonly gateway = inject(EmployeesGateway);

  readonly employeeId = input.required<string>();

  protected readonly entries = signal<readonly HistoryEntry[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly hasMore = signal(false);
  private page = 0;

  protected readonly label = fieldLabel;
  protected readonly show = historyValue;
  protected readonly when = displayDateTime;

  constructor() {
    effect(() => {
      this.employeeId();
      this.entries.set([]);
      this.page = 0;
      this.more();
    });
  }

  protected icon(event: string | null): string {
    return EVENT_ICONS[event ?? ''] ?? 'history';
  }

  protected more(): void {
    this.loading.set(true);
    this.page++;
    this.gateway.history(this.employeeId(), this.page).subscribe({
      next: (page) => {
        this.entries.update((list) => [...list, ...page.data]);
        this.hasMore.set(page.meta.current_page * page.meta.per_page < page.meta.total);
        this.loading.set(false);
      },
      error: (err: unknown) => {
        this.error.set(apiErrorMessage(err, 'Could not load the history.'));
        this.loading.set(false);
      },
    });
  }
}
