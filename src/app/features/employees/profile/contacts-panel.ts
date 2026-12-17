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

import { apiErrorMessage } from '../../../shared/http/api-error';
import { confirmAction } from '../../../shared/ui/confirm.dialog';
import { EmployeesGateway } from '../employees.gateway';
import { EmergencyContact, Employee } from '../employees.models';
import { ContactDialog, ContactDialogData } from './contact.dialog';

const MAX_CONTACTS = 5;

/** Emergency contacts; exactly one is primary (the API keeps that rule). */
@Component({
  selector: 'app-contacts-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatIconModule, MatProgressBarModule],
  template: `
    <section class="panel">
      <div class="panel__header">
        <div>
          <h2 class="panel__title">Emergency contacts</h2>
          <p class="panel__subtitle">
            The primary contact appears on the helmet QR emergency card.
          </p>
        </div>
        @if (employee().abilities.update && contacts().length < max) {
          <button mat-stroked-button type="button" (click)="open()">
            <mat-icon>add</mat-icon>
            Add contact
          </button>
        }
      </div>
      @if (error(); as message) {
        <div class="error-banner" role="alert">
          <mat-icon aria-hidden="true">error</mat-icon>
          {{ message }}
        </div>
      }
      @if (loading()) {
        <mat-progress-bar mode="indeterminate" aria-label="Loading contacts" />
      } @else if (contacts().length === 0) {
        <p class="empty">No emergency contacts recorded.</p>
      } @else {
        <div class="table-wrap">
          <table class="data-table">
            <caption class="sr-only">
              Emergency contacts
            </caption>
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Relationship</th>
                <th scope="col">Phone</th>
                <th scope="col">Other phone</th>
                <th scope="col" class="actions"><span class="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              @for (c of contacts(); track c.id) {
                <tr>
                  <td>
                    {{ c.contact_name }}
                    @if (c.is_primary) {
                      <span class="primary"
                        ><mat-icon aria-hidden="true">star</mat-icon>Primary</span
                      >
                    }
                  </td>
                  <td>{{ c.relationship ?? '—' }}</td>
                  <td>
                    <a [href]="'tel:' + c.phone">{{ c.phone }}</a>
                  </td>
                  <td>{{ c.alt_phone ?? '—' }}</td>
                  <td class="actions">
                    @if (employee().abilities.update) {
                      <button
                        mat-icon-button
                        type="button"
                        (click)="open(c)"
                        [attr.aria-label]="'Edit ' + c.contact_name"
                      >
                        <mat-icon>edit</mat-icon>
                      </button>
                      <button
                        mat-icon-button
                        type="button"
                        (click)="remove(c)"
                        [attr.aria-label]="'Delete ' + c.contact_name"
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
    </section>
  `,
  styleUrl: '../../admin/admin.scss',
  styles: `
    .panel__header {
      flex-wrap: wrap;
    }
    .panel__header > button {
      flex: none;
      white-space: nowrap;
    }
    .primary {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      margin-left: 8px;
      font-size: 12px;
      font-weight: 500;
      color: var(--mat-sys-primary);
    }
    .primary mat-icon {
      width: 16px;
      height: 16px;
      font-size: 16px;
    }
  `,
})
export class ContactsPanel {
  private readonly gateway = inject(EmployeesGateway);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);

  readonly employee = input.required<Employee>();
  readonly changed = output();

  protected readonly max = MAX_CONTACTS;
  protected readonly contacts = signal<readonly EmergencyContact[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);

  constructor() {
    // Reload only when the employee changes, not when the parent refreshes the same record.
    const employeeId = computed(() => this.employee().id);
    effect(() => this.load(employeeId()));
  }

  private load(id: string): void {
    this.loading.set(true);
    this.gateway.contacts(id).subscribe({
      next: (contacts) => {
        this.contacts.set(contacts);
        this.loading.set(false);
      },
      error: (err: unknown) => {
        this.error.set(apiErrorMessage(err, 'Could not load contacts.'));
        this.loading.set(false);
      },
    });
  }

  protected open(contact?: EmergencyContact): void {
    this.dialog
      .open<ContactDialog, ContactDialogData, EmergencyContact>(ContactDialog, {
        width: '520px',
        data: { employeeId: this.employee().id, contact },
      })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((saved) => {
        if (saved) this.afterChange();
      });
  }

  protected remove(contact: EmergencyContact): void {
    confirmAction(this.dialog, {
      title: 'Delete emergency contact?',
      message: `${contact.contact_name} will be removed.${contact.is_primary ? ' The oldest remaining contact becomes primary.' : ''}`,
      confirmLabel: 'Delete',
      destructive: true,
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((ok) => {
        if (!ok) return;
        this.gateway.removeContact(this.employee().id, contact.id).subscribe({
          next: () => this.afterChange(),
          error: (err: unknown) => this.error.set(apiErrorMessage(err)),
        });
      });
  }

  private afterChange(): void {
    this.error.set(null);
    this.load(this.employee().id);
    this.changed.emit();
  }
}
