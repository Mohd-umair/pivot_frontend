import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { catchError, filter, of, switchMap } from 'rxjs';

import { HasPermissionDirective } from '../../core/auth/has-permission.directive';
import { AuthService } from '../../core/auth/auth.service';
import { ProjectContextService } from '../../core/project/project-context.service';
import { apiErrorMessage } from '../../shared/http/api-error';
import { confirmAction } from '../../shared/ui/confirm.dialog';
import { CountCard, CountCards } from '../../shared/ui/count-cards';
import { PageHeader } from '../../shared/ui/page-header';
import { Pill } from '../../shared/ui/pill';
import { Toast } from '../../shared/ui/toast';
import { projectLabel } from '../../shared/util/project-label';
import { ManpowerGateway } from './manpower.gateway';
import { EMPTY_MANPOWER_OPTIONS, Zone } from './manpower.models';
import { ZoneDialog, ZoneDialogData } from './zone.dialog';

/** Project zones (/manpower/zones, manpower.zones.view). All zones are loaded once; the top bar's project filters them here. */
@Component({
  selector: 'app-zones-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    HasPermissionDirective,
    MatButtonModule,
    MatIconModule,
    MatProgressBarModule,
    CountCards,
    PageHeader,
    Pill,
  ],
  template: `
    <app-page-header title="Project zones" [subtitle]="subtitle()">
      <button
        *appHasPermission="'manpower.zones.add'"
        mat-flat-button
        type="button"
        (click)="edit()"
      >
        <mat-icon>add</mat-icon>
        Add zone
      </button>
    </app-page-header>

    <app-count-cards [cards]="cards()" />

    @if (error(); as message) {
      <div class="error-banner" role="alert">
        <mat-icon aria-hidden="true">error</mat-icon>
        {{ message }}
      </div>
    }

    <section class="panel panel--flush" aria-label="Project zones">
      @if (loading()) {
        <mat-progress-bar mode="indeterminate" aria-label="Loading zones" />
      } @else if (rows().length === 0) {
        <p class="empty">{{ emptyText() }}</p>
      }
      @if (rows().length > 0) {
        <div class="table-wrap">
          <table class="data-table">
            <caption class="sr-only">
              Project zones
            </caption>
            <thead>
              <tr>
                <th scope="col">Zone</th>
                <th scope="col">Project</th>
                <th scope="col">Status</th>
                <th scope="col" class="actions"><span class="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              @for (z of rows(); track z.id) {
                <tr>
                  <td>{{ z.name }}</td>
                  <td>{{ label(z.project) }}</td>
                  <td>
                    <app-pill [tone]="z.is_active ? 'success' : 'neutral'" dot>{{
                      z.is_active ? 'In use' : 'Not in use'
                    }}</app-pill>
                  </td>
                  <td class="actions">
                    <button
                      *appHasPermission="'manpower.zones.edit'; project: z.project.id"
                      mat-icon-button
                      type="button"
                      (click)="edit(z)"
                      [attr.aria-label]="'Edit ' + z.name"
                    >
                      <mat-icon>edit</mat-icon>
                    </button>
                    <button
                      *appHasPermission="'manpower.zones.delete'; project: z.project.id"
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
      }
    </section>
  `,
  styleUrl: '../admin/admin.scss',
})
export class ZonesPage {
  private readonly gateway = inject(ManpowerGateway);
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(Toast);
  private readonly context = inject(ProjectContextService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly label = projectLabel;
  private readonly options = toSignal(
    this.gateway.options().pipe(catchError(() => of(EMPTY_MANPOWER_OPTIONS))),
    { initialValue: EMPTY_MANPOWER_OPTIONS },
  );
  private readonly zones = signal<readonly Zone[] | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);

  protected readonly rows = computed(() => {
    const project = this.context.selectedId();
    return (this.zones() ?? []).filter((z) => !project || z.project.id === project);
  });
  protected readonly cards = computed<readonly CountCard[]>(() => {
    const rows = this.zones() ? this.rows() : null;
    return [
      {
        label: 'Zones in use',
        value: rows?.filter((z) => z.is_active).length ?? null,
        icon: 'grid_view',
      },
      {
        label: 'Projects',
        value: rows ? new Set(rows.map((z) => z.project.id)).size : null,
        icon: 'apartment',
      },
    ];
  });
  protected readonly subtitle = computed(() => {
    const p = this.context.selected();
    return `The parts of a site where people work · ${p ? projectLabel(p) : 'all your projects'}`;
  });

  protected readonly emptyText = computed(() =>
    this.auth.can('manpower.zones.add')
      ? 'No zones yet. Click Add zone to add the first one.'
      : 'No zones yet.',
  );

  constructor() {
    this.load();
  }

  protected edit(zone: Zone | null = null): void {
    const permission = zone ? 'manpower.zones.edit' : 'manpower.zones.add';
    const projects = this.options().projects.filter((p) => this.auth.can(permission, p.id));
    this.dialog
      .open<ZoneDialog, ZoneDialogData, Zone>(ZoneDialog, {
        data: { zone, projects, project: this.context.selectedId() },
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
      title: 'Delete this zone?',
      message: `${zone.name} of ${projectLabel(zone.project)} is removed from the list. If the work there is finished, edit it and choose Not in use instead.`,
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
          this.toast.error(apiErrorMessage(err, 'Could not delete the zone.')),
      });
  }

  private load(): void {
    this.loading.set(true);
    this.gateway
      .zones()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (zones) => {
          this.zones.set(zones);
          this.error.set(null);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.error.set(apiErrorMessage(err, 'Could not load the zones.'));
          this.loading.set(false);
        },
      });
  }
}
