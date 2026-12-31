import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { Subscription, filter, switchMap } from 'rxjs';

import { HasPermissionDirective } from '../../core/auth/has-permission.directive';
import { Project } from '../../core/project/project.models';
import { apiErrorMessage } from '../../shared/http/api-error';
import { Card } from '../../shared/ui/card';
import { confirmAction } from '../../shared/ui/confirm.dialog';
import { Pill } from '../../shared/ui/pill';
import { Toast } from '../../shared/ui/toast';
import { ManpowerGateway } from './manpower.gateway';
import { Zone } from './manpower.models';
import { ZoneDialog, ZoneDialogData } from './zone.dialog';

/**
 * The work areas of one project, as a card of the Project setup page. The same
 * list as the page Work areas (Attendance), with the same popup and permissions.
 */
@Component({
  selector: 'app-work-areas-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Card, HasPermissionDirective, MatButtonModule, MatIconModule, Pill],
  template: `
    <app-card
      title="Work areas"
      subtitle="A work area is a place on site where a foreman's team works, for example Basement 2 or Podium. The foreman chooses it for the team each day, and the Daily Manpower Report counts by it. The same list is under Attendance, then Work areas."
      flush
    >
      <button
        *appHasPermission="'manpower.zones.add'; project: project().id"
        cardActions
        mat-flat-button
        type="button"
        (click)="edit()"
      >
        <mat-icon>add</mat-icon>
        Add work area
      </button>
      @if (error(); as message) {
        <p class="empty" role="alert">{{ message }}</p>
      } @else if (rows().length > 0) {
        <div class="table-wrap">
          <table class="data-table">
            <caption class="sr-only">
              Work areas
            </caption>
            <thead>
              <tr>
                <th scope="col">Work area</th>
                <th scope="col">Package</th>
                <th scope="col">Tower</th>
                <th scope="col">Status</th>
                <th scope="col" class="actions"><span class="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              @for (z of rows(); track z.id) {
                <tr>
                  <td>{{ z.name }}</td>
                  <td>{{ z.package?.name ?? '—' }}</td>
                  <td>{{ z.tower?.name ?? '—' }}</td>
                  <td>
                    <app-pill [tone]="z.is_active ? 'success' : 'neutral'" dot>{{
                      z.is_active ? 'In use' : 'Not in use'
                    }}</app-pill>
                  </td>
                  <td class="actions">
                    <button
                      *appHasPermission="'manpower.zones.edit'; project: project().id"
                      mat-icon-button
                      type="button"
                      (click)="edit(z)"
                      [attr.aria-label]="'Edit ' + z.name"
                    >
                      <mat-icon>edit</mat-icon>
                    </button>
                    <button
                      *appHasPermission="'manpower.zones.delete'; project: project().id"
                      mat-icon-button
                      type="button"
                      (click)="remove(z)"
                      [attr.aria-label]="'Delete ' + z.name"
                    >
                      <mat-icon>delete</mat-icon>
                    </button>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      } @else if (zones()) {
        <p class="empty">No work areas. Add one for each place where a team works.</p>
      }
    </app-card>
  `,
  styles: `
    :host {
      display: block;
    }
  `,
})
export class WorkAreasCard {
  /** The project of the page. */
  readonly project = input.required<Project>();

  private readonly gateway = inject(ManpowerGateway);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(Toast);
  private readonly destroyRef = inject(DestroyRef);

  /** null until they are read. */
  protected readonly zones = signal<readonly Zone[] | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly rows = computed(() =>
    (this.zones() ?? []).filter((z) => z.project.id === this.project().id),
  );
  private request?: Subscription;

  constructor() {
    toObservable(this.project)
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.load());
    this.destroyRef.onDestroy(() => this.request?.unsubscribe());
  }

  protected edit(zone: Zone | null = null): void {
    const project = this.project();
    this.dialog
      .open<ZoneDialog, ZoneDialogData, Zone>(ZoneDialog, {
        data: { zone, projects: [project], project: project.id },
      })
      .afterClosed()
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe((saved) => {
        this.toast.success(zone ? `${saved.name} saved.` : `${saved.name} added.`);
        this.load();
      });
  }

  protected remove(zone: Zone): void {
    confirmAction(this.dialog, {
      title: 'Delete this work area?',
      message: `${zone.name} is removed from the list. If the work there is finished, edit it and choose Not in use instead.`,
      confirmLabel: 'Delete',
      destructive: true,
    })
      .pipe(
        filter(Boolean),
        switchMap(() => this.gateway.deleteZone(zone.id)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.toast.success(`${zone.name} deleted.`);
          this.load();
        },
        error: (err: unknown) =>
          this.toast.error(apiErrorMessage(err, 'Could not delete the work area.')),
      });
  }

  private load(): void {
    this.request?.unsubscribe();
    this.request = this.gateway.zones().subscribe({
      next: (zones) => {
        this.zones.set(zones);
        this.error.set(null);
      },
      error: (err: unknown) =>
        this.error.set(apiErrorMessage(err, 'Could not load the work areas.')),
    });
  }
}
