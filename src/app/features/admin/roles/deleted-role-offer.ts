import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';

import { apiErrorMessage } from '../../../shared/http/api-error';
import { AlertBanner } from '../../../shared/ui/alert-banner';
import { displayDate } from '../../../shared/util/dates';
import { RolesGateway } from '../admin.gateways';
import { DeletedRole, Role } from '../admin.models';

/** The deleted role that owns the refused name, sent with the 422; null for any other error. */
export function deletedRoleFrom(err: unknown): DeletedRole | null {
  if (!(err instanceof HttpErrorResponse) || err.status !== 422) return null;
  return (err.error as { deleted_role?: DeletedRole } | null)?.deleted_role ?? null;
}

/** "This name belongs to a deleted role", with the button that brings that role back. */
@Component({
  selector: 'app-deleted-role-offer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, AlertBanner],
  template: `
    <app-alert-banner tone="info" icon="restore_from_trash" [message]="message()">
      <button mat-flat-button type="button" [disabled]="restoring()" (click)="restore()">
        Restore deleted role
      </button>
    </app-alert-banner>
    @if (error(); as text) {
      <p role="alert" class="mt-2 mb-0 text-sm" style="color: var(--mat-sys-error)">{{ text }}</p>
    }
  `,
  styles: `
    :host {
      display: block;
      margin-bottom: 16px;
    }
  `,
})
export class DeletedRoleOffer {
  readonly role = input.required<DeletedRole>();
  readonly restored = output<Role>();

  private readonly gateway = inject(RolesGateway);

  protected readonly restoring = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly message = computed(() => {
    const { name, permissions_count: n, deleted_at } = this.role();
    const when = deleted_at ? ` on ${displayDate(deleted_at)}` : '';
    const had = `${n} ${n === 1 ? 'permission' : 'permissions'}`;
    return `${name} was deleted${when}. Bring it back with its ${had}?`;
  });

  constructor() {
    // The save button sits below a long permission list, so bring the offer into view.
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    afterNextRender(() => host.scrollIntoView?.({ block: 'center' }));
  }

  protected restore(): void {
    if (this.restoring()) return;
    this.restoring.set(true);
    this.error.set(null);
    this.gateway.restore(this.role().id).subscribe({
      next: (role) => this.restored.emit(role),
      error: (err: unknown) => {
        this.restoring.set(false);
        this.error.set(apiErrorMessage(err, 'Could not restore the role.'));
      },
    });
  }
}
