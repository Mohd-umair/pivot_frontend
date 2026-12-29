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
import { Card } from '../../../shared/ui/card';
import { confirmAction } from '../../../shared/ui/confirm.dialog';
import { Pill } from '../../../shared/ui/pill';
import { EmployeesGateway } from '../employees.gateway';
import { EmergencyContact, Employee, allows } from '../employees.models';
import { ContactDialog, ContactDialogData } from './contact.dialog';

const MAX_CONTACTS = 5;

/** Emergency contacts; exactly one is primary (the API keeps that rule). */
@Component({
  selector: 'app-contacts-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Card, Pill, MatButtonModule, MatIconModule, MatProgressBarModule],
  template: `
    <app-card
      title="Emergency contacts"
      subtitle="The primary contact appears on the helmet QR emergency card."
      flush
    >
      @if (can('add') && contacts().length < max) {
        <button cardActions mat-stroked-button type="button" (click)="open()">
          <mat-icon>add</mat-icon>
          Add contact
        </button>
      }
      @if (error(); as message) {
        <div class="error-banner inset" role="alert">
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
                @if (can('edit') || can('delete')) {
                  <th scope="col" class="actions">Actions</th>
                }
              </tr>
            </thead>
            <tbody>
              @for (c of contacts(); track c.id) {
                <tr>
                  <td>
                    <span class="name">{{ c.contact_name }}</span>
                    @if (c.is_primary) {
                      <app-pill tone="info">Primary</app-pill>
                    }
                  </td>
                  <td>{{ c.relationship ?? '—' }}</td>
                  <td>
                    <a [href]="'tel:' + c.phone">{{ c.phone }}</a>
                  </td>
                  <td>
                    @if (c.alt_phone) {
                      <a [href]="'tel:' + c.alt_phone">{{ c.alt_phone }}</a>
                    } @else {
                      —
                    }
                  </td>
                  @if (can('edit') || can('delete')) {
                    <td class="actions">
                      @if (can('edit')) {
                        <button
                          mat-icon-button
                          type="button"
                          (click)="open(c)"
                          [attr.aria-label]="'Edit ' + c.contact_name"
                        >
                          <mat-icon>edit</mat-icon>
                        </button>
                      }
                      @if (can('delete')) {
                        <button
                          mat-icon-button
                          type="button"
                          class="delete"
                          (click)="remove(c)"
                          [attr.aria-label]="'Delete ' + c.contact_name"
                        >
                          <mat-icon>delete</mat-icon>
                        </button>
                      }
                    </td>
                  }
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </app-card>
  `,
  styleUrl: '../../admin/admin.scss',
  styles: `
    .name {
      margin-right: 8px;
    }
    .delete {
      color: var(--tone-danger);
    }
    .inset {
      margin: 0 var(--app-card-pad-x) 12px;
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

  protected can(action: 'add' | 'edit' | 'delete'): boolean {
    return allows(this.employee(), `employees.contacts.${action}`);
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
        data: { employeeId: this.employee().id, employee: this.employee(), contact },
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
