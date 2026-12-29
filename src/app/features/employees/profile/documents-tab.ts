import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTooltipModule } from '@angular/material/tooltip';

import { apiErrorMessage } from '../../../shared/http/api-error';
import { Card } from '../../../shared/ui/card';
import { confirmAction } from '../../../shared/ui/confirm.dialog';
import { Pill } from '../../../shared/ui/pill';
import { displayDate } from '../../../shared/util/dates';
import { EmployeesGateway } from '../employees.gateway';
import {
  DOCUMENT_LABELS,
  DocumentType,
  Employee,
  IdentityDocument,
  allows,
  isTwoSided,
} from '../employees.models';
import { FileCell } from '../../../shared/files/file-cell';
import { ComplianceBadge } from '../ui/employee-badges';
import { PhotoPanel } from './photo-panel';
import { DocumentDialog, DocumentDialogData } from './document.dialog';

const REVEAL_SECONDS = 30;

/**
 * Photo and identity documents with their scanned copies (drag-and-drop upload,
 * preview; opening a copy needs employees.documents.reveal and is logged). Numbers are always masked; "Show" fetches the full
 * number from a logged endpoint (needs employees.documents.reveal) and hides it again
 * after 30 seconds.
 */
@Component({
  selector: 'app-documents-tab',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Card,
    Pill,
    MatButtonModule,
    MatIconModule,
    MatProgressBarModule,
    MatTooltipModule,
    ComplianceBadge,
    FileCell,
    PhotoPanel,
  ],
  template: `
    <app-photo-panel [employee]="employee()" (changed)="changed.emit()" />

    @if (can('view')) {
      <app-card nested title="Identity documents" [subtitle]="subtitle()">
        @if (!loading() && !error() && documents().length === 0) {
          <app-pill cardStatus>Nothing recorded yet</app-pill>
        }
        @if (can('add') && availableTypes().length > 0) {
          <button cardActions mat-stroked-button type="button" (click)="add()">
            <mat-icon>add</mat-icon>
            Add document
          </button>
        }

        @if (error(); as message) {
          <div class="error-banner" role="alert">
            <mat-icon aria-hidden="true">error</mat-icon>
            {{ message }}
          </div>
        }
        @if (loading()) {
          <mat-progress-bar mode="indeterminate" aria-label="Loading documents" />
        } @else if (documents().length > 0) {
          <div class="table-wrap">
            <table class="data-table documents">
              <caption class="sr-only">
                Identity documents
              </caption>
              <thead>
                <tr>
                  <th scope="col">Document</th>
                  <th scope="col">Number</th>
                  <th scope="col">Expires</th>
                  <th scope="col">Status</th>
                  <th scope="col">Copy</th>
                  <th scope="col" class="actions"><span class="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                @for (d of documents(); track d.id) {
                  <tr>
                    <td>
                      <span class="line">{{ labels[d.doc_type] }}</span>
                      @if (d.provider) {
                        <span class="sub">{{ d.provider }}</span>
                      }
                    </td>
                    <td>
                      <span class="number">
                        <span class="mono">{{ revealed()[d.id] ?? d.number_masked }}</span>
                        @if (can('reveal')) {
                          @if (revealed()[d.id]) {
                            <button
                              mat-icon-button
                              type="button"
                              (click)="hide(d)"
                              aria-label="Hide number"
                              matTooltip="Hide"
                            >
                              <mat-icon>visibility_off</mat-icon>
                            </button>
                          } @else {
                            <button
                              mat-icon-button
                              type="button"
                              (click)="reveal(d)"
                              [disabled]="revealing() === d.id"
                              [attr.aria-label]="'Show full ' + labels[d.doc_type] + ' number'"
                              matTooltip="Show full number (logged)"
                            >
                              <mat-icon>visibility</mat-icon>
                            </button>
                          }
                        }
                      </span>
                    </td>
                    <td class="line">
                      {{ date(d.expiry_date) || '—' }}
                      @if (d.issue_date) {
                        <span class="sub">Issued {{ date(d.issue_date) }}</span>
                      }
                    </td>
                    <td class="line">
                      @if (d.expiry_status; as status) {
                        <app-compliance [status]="status" />
                      } @else {
                        <!-- The document is on file, only its expiry date was never entered. -->
                        <app-pill tone="warning">No expiry date</app-pill>
                      }
                    </td>
                    <td>
                      <div class="copies">
                        @if (twoSided(d.doc_type)) {
                          <span class="side" aria-hidden="true">Front</span>
                        }
                        <app-file-cell
                          [employee]="employee()"
                          [file]="d.file"
                          [target]="{
                            category: 'identity_document',
                            employee: employee().id,
                            record: d.id,
                          }"
                          [canView]="can('reveal')"
                          [canEdit]="can('edit') || (!d.file && can('add'))"
                          [removable]="!twoSided(d.doc_type)"
                          [what]="
                            labels[d.doc_type].toLowerCase() +
                            (twoSided(d.doc_type) ? ' front' : ' copy')
                          "
                          (changed)="afterChange()"
                        />
                        @if (twoSided(d.doc_type)) {
                          <span class="side" aria-hidden="true">Back</span>
                          <app-file-cell
                            [employee]="employee()"
                            [file]="d.back_file"
                            [target]="{
                              category: 'identity_document',
                              employee: employee().id,
                              record: d.id,
                              side: 'back',
                            }"
                            [canView]="can('reveal')"
                            [canEdit]="can('edit') || (!d.back_file && can('add'))"
                            [removable]="false"
                            [what]="labels[d.doc_type].toLowerCase() + ' back'"
                            (changed)="afterChange()"
                          />
                        }
                      </div>
                    </td>
                    <td class="actions">
                      @if (can('edit')) {
                        <button
                          mat-icon-button
                          type="button"
                          (click)="edit(d)"
                          [attr.aria-label]="'Edit ' + labels[d.doc_type]"
                        >
                          <mat-icon>edit</mat-icon>
                        </button>
                      }
                      @if (can('delete')) {
                        <button
                          mat-icon-button
                          type="button"
                          (click)="remove(d)"
                          [attr.aria-label]="'Delete ' + labels[d.doc_type]"
                        >
                          <mat-icon>delete</mat-icon>
                        </button>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </app-card>
    }
  `,
  styleUrl: '../../admin/admin.scss',
  styles: `
    .documents th,
    .documents td {
      padding-inline: 6px;
    }
    .documents td {
      height: 56px;
      padding-block: 4px;
    }
    .documents th:first-child,
    .documents td:first-child {
      padding-left: 16px;
    }
    .line {
      white-space: nowrap;
    }
    .number,
    .copies {
      display: flex;
      align-items: center;
      white-space: nowrap;
    }
    .sub {
      display: block;
      font-size: 12px;
      color: var(--app-label);
    }
    .side {
      font-size: 12px;
      color: var(--app-label);
    }
    app-file-cell + .side {
      margin-left: 4px;
    }
    /* Smaller icon buttons with a mouse, so the row fits; full size for touch. */
    @media (pointer: fine) {
      .documents {
        --mat-icon-button-state-layer-size: 28px;
        --mat-icon-button-icon-size: 20px;
      }
      .documents mat-icon {
        width: 20px;
        height: 20px;
        font-size: 20px;
      }
    }
  `,
})
export class DocumentsTab {
  private readonly gateway = inject(EmployeesGateway);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);

  readonly employee = input.required<Employee>();
  readonly changed = output();

  protected readonly labels = DOCUMENT_LABELS;
  protected readonly twoSided = isTwoSided;
  protected readonly date = displayDate;
  protected readonly documents = signal<readonly IdentityDocument[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly revealed = signal<Readonly<Record<string, string>>>({});
  protected readonly revealing = signal<string | null>(null);
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();

  protected readonly subtitle = computed(() =>
    this.can('reveal')
      ? 'Numbers are masked. Showing a full number is recorded in the access log.'
      : 'Numbers are masked.',
  );
  protected readonly availableTypes = computed<DocumentType[]>(() => {
    const taken = new Set(this.documents().map((d) => d.doc_type));
    return (Object.keys(DOCUMENT_LABELS) as DocumentType[]).filter((t) => !taken.has(t));
  });

  constructor() {
    // Reload only when the employee changes, not when the parent refreshes the same record.
    const employeeId = computed(() => this.employee().id);
    const visible = computed(() => this.can('view'));
    effect(() => {
      if (visible()) this.load(employeeId());
    });
    this.destroyRef.onDestroy(() => this.timers.forEach((t) => clearTimeout(t)));
  }

  protected can(action: 'view' | 'add' | 'edit' | 'delete' | 'reveal'): boolean {
    return allows(this.employee(), `employees.documents.${action}`);
  }

  private load(id: string): void {
    this.loading.set(true);
    this.gateway.documents(id).subscribe({
      next: (docs) => {
        this.documents.set(docs);
        this.loading.set(false);
      },
      error: (err: unknown) => {
        this.error.set(apiErrorMessage(err, 'Could not load documents.'));
        this.loading.set(false);
      },
    });
  }

  protected reveal(doc: IdentityDocument): void {
    this.revealing.set(doc.id);
    this.gateway.revealDocument(this.employee().id, doc.id).subscribe({
      next: (number) => {
        this.revealing.set(null);
        this.revealed.update((r) => ({ ...r, [doc.id]: number }));
        this.timers.set(
          doc.id,
          setTimeout(() => this.hide(doc), REVEAL_SECONDS * 1000),
        );
      },
      error: (err: unknown) => {
        this.revealing.set(null);
        this.error.set(apiErrorMessage(err, 'Could not show the number.'));
      },
    });
  }

  protected hide(doc: IdentityDocument): void {
    clearTimeout(this.timers.get(doc.id));
    this.timers.delete(doc.id);
    this.revealed.update((r) =>
      Object.fromEntries(Object.entries(r).filter(([id]) => id !== doc.id)),
    );
  }

  protected add(): void {
    this.openDialog({
      employeeId: this.employee().id,
      employee: this.employee(),
      availableTypes: this.availableTypes(),
    });
  }

  protected edit(doc: IdentityDocument): void {
    this.openDialog({
      employeeId: this.employee().id,
      employee: this.employee(),
      availableTypes: [],
      document: doc,
    });
  }

  protected remove(doc: IdentityDocument): void {
    confirmAction(this.dialog, {
      title: `Delete ${this.labels[doc.doc_type]}?`,
      message: `The ${this.labels[doc.doc_type].toLowerCase()} ${doc.number_masked} will be removed from this employee.`,
      confirmLabel: 'Delete',
      destructive: true,
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((ok) => {
        if (!ok) return;
        this.gateway.removeDocument(this.employee().id, doc.id).subscribe({
          next: () => this.afterChange(),
          error: (err: unknown) => this.error.set(apiErrorMessage(err)),
        });
      });
  }

  private openDialog(data: DocumentDialogData): void {
    this.dialog
      .open<DocumentDialog, DocumentDialogData, IdentityDocument>(DocumentDialog, {
        data,
      })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((saved) => {
        if (saved) {
          this.hide(saved);
          this.afterChange();
        }
      });
  }

  protected afterChange(): void {
    this.error.set(null);
    this.load(this.employee().id);
    this.changed.emit();
  }
}
