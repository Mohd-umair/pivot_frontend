import { DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { timer } from 'rxjs';

import { Project } from '../../core/project/project.models';
import { apiErrorMessage } from '../../shared/http/api-error';
import { confirmAction } from '../../shared/ui/confirm.dialog';
import { PageHeader } from '../../shared/ui/page-header';
import { Pill, Tone } from '../../shared/ui/pill';
import { matchesSearch } from '../../shared/ui/select-search.directive';
import { displayDateTime } from '../../shared/util/dates';
import { projectShort } from '../../shared/util/project-label';
import { AttendanceGateway } from './attendance.gateway';
import {
  AttendanceSyncStatus,
  DeviceState,
  PunchDevice,
  deviceState,
  movedQuestion,
  suggestible,
} from './attendance.models';
import { PunchDeviceDialog, PunchDeviceDialogData } from './punch-device.dialog';

/** How often the page asks again while an update runs. */
const POLL_MS = 3000;

const STATE: Record<DeviceState, { label: string; tone: Tone }> = {
  ready: { label: 'Ready', tone: 'success' },
  needs_project: { label: 'Needs a project', tone: 'warning' },
  not_counted: { label: 'Not counted', tone: 'neutral' },
};

/**
 * Admin > Punch devices (attendance.devices): every face / finger device and
 * the project it stands on, so a punch says at which site a worker was.
 */
@Component({
  selector: 'app-punch-devices-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DecimalPipe,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressBarModule,
    MatSelectModule,
    MatTooltipModule,
    PageHeader,
    Pill,
  ],
  template: `
    <app-page-header
      title="Punch devices"
      subtitle="The project each device stands on, so a punch says at which site a worker was."
    >
      <button
        mat-stroked-button
        type="button"
        [disabled]="saving() || suggestions() === 0"
        (click)="useSuggestions()"
      >
        <mat-icon aria-hidden="true">auto_fix_high</mat-icon> Use suggestions
      </button>
      <button mat-flat-button type="button" [disabled]="saving() || running()" (click)="update()">
        <mat-icon aria-hidden="true">sync</mat-icon> Update now
      </button>
    </app-page-header>

    <p class="status" aria-live="polite">
      @if (running()) {
        Bringing in the latest punches…
      } @else if (sync()?.last_success_at; as at) {
        Punches last updated {{ when(at) }}.
      } @else if (sync()) {
        No punches yet. Click Update now to bring them in.
      }
      @if (sync()?.scheduled) {
        Runs by itself every {{ sync()?.every_minutes }} minutes.
      }
    </p>

    @if (error() ?? sync()?.failed_message; as message) {
      <div class="error-banner" role="alert">
        <mat-icon aria-hidden="true">error</mat-icon>
        {{ message }}
      </div>
    }

    <div class="register-filters">
      <div class="register-filters__group">
        <mat-form-field class="register-select" subscriptSizing="dynamic">
          <mat-label>Show</mat-label>
          <mat-select [value]="state()" (valueChange)="state.set($event)">
            <mat-option [value]="null">All devices ({{ devices().length }})</mat-option>
            <mat-option value="needs_project">Needs a project ({{ waiting() }})</mat-option>
            <mat-option value="maybe_moved">Maybe moved ({{ movedCount() }})</mat-option>
            <mat-option value="ready">Ready</mat-option>
            <mat-option value="not_counted">Not counted</mat-option>
          </mat-select>
        </mat-form-field>
      </div>
      <mat-form-field class="register-search" subscriptSizing="dynamic">
        <mat-icon matPrefix aria-hidden="true">search</mat-icon>
        <mat-label>Search</mat-label>
        <input
          matInput
          maxlength="100"
          placeholder="Device name, serial or project"
          [value]="search()"
          (input)="search.set($any($event.target).value)"
        />
      </mat-form-field>
    </div>

    <section class="panel panel--flush" aria-label="Devices">
      <div style="min-height: 4px">
        @if (loading() || running()) {
          <mat-progress-bar mode="indeterminate" aria-label="Loading the devices" />
        }
      </div>
      @if (!loading() && shown().length === 0) {
        <p class="empty">
          {{ devices().length === 0 ? 'No devices yet.' : 'No device matches.' }}
        </p>
      } @else {
        <div class="table-wrap">
          <table class="data-table">
            <caption class="sr-only">
              Punch devices
            </caption>
            <thead>
              <tr>
                <th scope="col">Device</th>
                <th scope="col">Area</th>
                <th scope="col">Projects</th>
                <th scope="col">Status</th>
                <th scope="col">Last punch</th>
                <th scope="col" class="actions"><span class="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              @for (d of shown(); track d.id) {
                <tr>
                  <td class="wrap name">
                    <div>{{ d.name ?? 'No name' }}</div>
                    <div class="mono muted small">{{ d.serial }}</div>
                  </td>
                  <td>{{ d.area ?? '—' }}</td>
                  <td class="wrap projects">
                    @if (d.projects.length > 0) {
                      <span [matTooltip]="names(d.projects)">{{ codes(d.projects) }}</span>
                    } @else if (d.counted && d.suggested?.length) {
                      <span class="muted">Suggested: {{ codes(suggestedOf(d)) }}</span>
                    } @else {
                      —
                    }
                    @if (d.maybe_moved; as hint) {
                      <div class="moved small">
                        <mat-icon aria-hidden="true">help</mat-icon>
                        <span>{{ question(hint) }}</span>
                      </div>
                    }
                  </td>
                  <td>
                    <span class="pills">
                      <app-pill [tone]="stateOf(d).tone">{{ stateOf(d).label }}</app-pill>
                      @if (d.name_changed) {
                        <app-pill
                          tone="warning"
                          matTooltip="The device got a new name after its project was set. Check the project, then save it again."
                          >Renamed</app-pill
                        >
                      }
                      @if (d.clock_wrong) {
                        <app-pill
                          tone="danger"
                          matTooltip="The device sent punches dated in the future. They are ignored. Ask IT to set its clock."
                          >Wrong clock</app-pill
                        >
                      }
                    </span>
                  </td>
                  <td class="nowrap">{{ when(d.last_punch_at) || '—' }}</td>
                  <td class="actions">
                    <button
                      mat-stroked-button
                      type="button"
                      [attr.aria-label]="'Edit ' + (d.name ?? d.serial)"
                      (click)="edit(d)"
                    >
                      Edit
                    </button>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </section>

    @if (sync()?.unknown_people; as n) {
      <p class="note">
        {{ n | number }} employee numbers punched in the last update but are not in this app, so
        they are left out.
      </p>
    }
  `,
  styleUrls: ['../admin/admin.scss', '../hse/ui/register.scss', './attendance-table.scss'],
  styles: `
    .status {
      margin: -8px 0 16px;
      font-size: 14px;
      color: var(--mat-sys-on-surface-variant);
    }
    .note {
      margin: 12px 0 0;
      font-size: 13px;
      color: var(--mat-sys-on-surface-variant);
    }
    .moved {
      display: flex;
      gap: 6px;
      margin-top: 4px;
      color: var(--tone-warning);
    }
    .moved mat-icon {
      flex: none;
      width: 16px;
      height: 16px;
      font-size: 16px;
    }
    .data-table td.projects {
      min-width: 200px;
      max-width: 320px;
    }
    .pills {
      display: inline-flex;
      flex-wrap: wrap;
      gap: 6px;
    }
  `,
})
export class PunchDevicesPage {
  private readonly gateway = inject(AttendanceGateway);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly devices = signal<readonly PunchDevice[]>([]);
  protected readonly projects = signal<readonly Project[]>([]);
  protected readonly sync = signal<AttendanceSyncStatus | null>(null);
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly search = signal('');
  protected readonly state = signal<DeviceState | 'maybe_moved' | null>(null);

  protected readonly running = computed(() => this.sync()?.running ?? false);
  protected readonly suggestions = computed(() => suggestible(this.devices()));
  protected readonly waiting = computed(
    () => this.devices().filter((d) => deviceState(d) === 'needs_project').length,
  );
  protected readonly movedCount = computed(
    () => this.devices().filter((d) => d.maybe_moved).length,
  );
  protected readonly shown = computed(() =>
    this.devices().filter(
      (d) =>
        this.matchesState(d) &&
        matchesSearch(`${d.name ?? ''} ${d.serial} ${this.names(d.projects)}`, this.search()),
    ),
  );

  constructor() {
    this.load();
  }

  protected readonly when = displayDateTime;
  protected readonly question = movedQuestion;

  private matchesState(d: PunchDevice): boolean {
    const state = this.state();
    if (state === 'maybe_moved') return !!d.maybe_moved;
    return state === null || deviceState(d) === state;
  }

  protected stateOf(d: PunchDevice): { label: string; tone: Tone } {
    return STATE[deviceState(d)];
  }

  protected codes(projects: readonly Project[]): string {
    return projects.map(projectShort).join(', ');
  }

  protected names(projects: readonly Project[]): string {
    return projects.map((p) => `${p.code} ${p.name}`).join(', ');
  }

  protected suggestedOf(d: PunchDevice): readonly Project[] {
    return this.projects().filter((p) => d.suggested?.includes(p.id));
  }

  protected edit(device: PunchDevice): void {
    this.dialog
      .open<PunchDeviceDialog, PunchDeviceDialogData, boolean>(PunchDeviceDialog, {
        data: { device, projects: this.projects() },
      })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((saved) => {
        if (saved) this.load();
      });
  }

  protected useSuggestions(): void {
    const n = this.suggestions();
    confirmAction(this.dialog, {
      title: 'Use the suggested projects?',
      message: `${n} ${n === 1 ? 'device gets' : 'devices get'} the project named in the device name. You can change each one afterwards.`,
      confirmLabel: 'Use suggestions',
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((ok) => {
        if (!ok) return;
        this.saving.set(true);
        this.gateway
          .useSuggestions()
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: (set) => {
              this.saving.set(false);
              this.snackBar.open(
                `Project set on ${set} ${set === 1 ? 'device' : 'devices'}`,
                'Dismiss',
                { duration: 4000 },
              );
              this.load();
            },
            error: (e: unknown) => this.fail(e),
          });
      });
  }

  protected update(): void {
    this.saving.set(true);
    this.error.set(null);
    this.gateway
      .sync()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (status) => {
          this.saving.set(false);
          this.sync.set(status);
          this.load();
        },
        error: (e: unknown) => this.fail(e),
      });
  }

  private fail(e: unknown): void {
    this.saving.set(false);
    this.error.set(apiErrorMessage(e));
  }

  private load(): void {
    this.gateway
      .devices()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (r) => {
          this.devices.set(r.data);
          this.projects.set(r.projects);
          this.sync.set(r.sync);
          this.loading.set(false);
          this.error.set(null);
          if (r.sync.running) {
            timer(POLL_MS)
              .pipe(takeUntilDestroyed(this.destroyRef))
              .subscribe(() => this.load());
          }
        },
        error: (e: unknown) => {
          this.loading.set(false);
          this.error.set(apiErrorMessage(e, 'Could not load the devices.'));
        },
      });
  }
}
