import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { Subscription } from 'rxjs';

import { Project } from '../../core/project/project.models';
import { FieldError } from '../../shared/forms/field-error';
import { applyServerErrors } from '../../shared/forms/server-errors';
import { apiErrorMessage, apiFieldErrors } from '../../shared/http/api-error';
import { projectLabel } from '../../shared/util/project-label';
import { ManpowerGateway } from './manpower.gateway';
import { Zone, ZonePayload, ZonePlaces } from './manpower.models';

export interface ZoneDialogData {
  /** The work area to change; null to add one. */
  readonly zone: Zone | null;
  readonly projects: readonly Project[];
  /** Project picked in the top bar, used for a new work area. */
  readonly project: string | null;
}

/** Add a work area to a project, or change it. */
@Component({
  selector: 'app-zone-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FieldError,
    ReactiveFormsModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
  ],
  template: `
    <h2 mat-dialog-title>{{ data.zone ? 'Edit work area' : 'Add work area' }}</h2>
    <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
      <mat-dialog-content>
        <div class="dialog-fields">
          @if (error(); as message) {
            <p class="dialog-error" role="alert">{{ message }}</p>
          }
          <p class="dialog-note">
            A work area is a place on site where a foreman&apos;s team works, for example Basement 2
            or Podium. The foreman chooses it for the team each day.
          </p>
          <mat-form-field>
            <mat-label>Project</mat-label>
            <mat-select formControlName="project" (selectionChange)="loadPlaces($event.value)">
              @for (p of projects; track p.id) {
                <mat-option [value]="p.id">{{ label(p) }}</mat-option>
              }
            </mat-select>
            <mat-error appFieldError="Choose the project." />
          </mat-form-field>
          <mat-form-field>
            <mat-label>Work area name</mat-label>
            <input matInput formControlName="name" maxlength="100" autocomplete="off" />
            <mat-hint>As the site calls it, for example Basement 2.</mat-hint>
            <mat-error appFieldError [messages]="{ required: 'Type the name of the work area.' }" />
          </mat-form-field>
          @if (towers().length > 0) {
            <mat-form-field>
              <mat-label>Tower</mat-label>
              <mat-select formControlName="tower" (selectionChange)="setTower($event.value)">
                <mat-option value="">No tower</mat-option>
                @for (t of towers(); track t.id) {
                  <mat-option [value]="t.id">{{ t.name }}</mat-option>
                }
              </mat-select>
              <mat-hint
                >The tower this area is in. Leave No tower for an area outside the towers.</mat-hint
              >
            </mat-form-field>
          }
          @if (packages().length > 0) {
            <mat-form-field>
              <mat-label>Package</mat-label>
              <mat-select formControlName="package">
                <mat-option value="">No package</mat-option>
                @for (p of packages(); track p.id) {
                  <mat-option [value]="p.id">{{ p.name }}</mat-option>
                }
              </mat-select>
              <mat-hint>{{
                form.controls.tower.value
                  ? 'The package of the tower chosen above.'
                  : 'The Daily Manpower Report adds up the labour of each package.'
              }}</mat-hint>
            </mat-form-field>
          }
          @if (data.zone) {
            <mat-form-field>
              <mat-label>Status</mat-label>
              <mat-select formControlName="is_active">
                <mat-option [value]="true">In use</mat-option>
                <mat-option [value]="false">Not in use</mat-option>
              </mat-select>
            </mat-form-field>
          }
        </div>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close [disabled]="saving()">Cancel</button>
        <button mat-flat-button type="submit" [disabled]="saving()">
          {{ saving() ? 'Saving…' : data.zone ? 'Save' : 'Add work area' }}
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `
    .dialog-note {
      margin: 0 0 4px;
      color: var(--app-label);
      font-size: 13px;
      line-height: 19px;
    }
  `,
})
export class ZoneDialog {
  protected readonly data = inject<ZoneDialogData>(MAT_DIALOG_DATA);
  private readonly gateway = inject(ManpowerGateway);
  private readonly ref = inject<MatDialogRef<ZoneDialog, Zone>>(MatDialogRef);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly label = projectLabel;

  // A work area stays in its project, so that is all its box offers.
  protected readonly projects = this.data.zone ? [this.data.zone.project] : this.data.projects;
  protected readonly form = inject(NonNullableFormBuilder).group({
    project: [
      {
        value: startProject(this.data.zone, this.projects, this.data.project),
        disabled: !!this.data.zone,
      },
      Validators.required,
    ],
    name: [this.data.zone?.name ?? '', [Validators.required, Validators.pattern(/\S/)]],
    tower: [this.data.zone?.tower?.id ?? ''],
    package: [this.data.zone?.package?.id ?? ''],
    is_active: [this.data.zone?.is_active ?? true],
  });
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  /** null until the packages and towers of the chosen project are read: then they are not sent either. */
  private readonly places = signal<ZonePlaces | null>(null);
  private reading?: Subscription;
  // What the work area has now stays in the list, also when it is not in use any more.
  protected readonly towers = computed(() => {
    const towers = this.places()?.towers ?? [];
    const now = this.data.zone?.tower;
    return now && !towers.some((t) => t.id === now.id)
      ? [...towers, { ...now, package: this.data.zone?.package?.id ?? null }]
      : towers;
  });
  protected readonly packages = computed(() => {
    const packages = this.places()?.packages ?? [];
    const now = this.data.zone?.package;
    return now && this.places() && !packages.some((p) => p.id === now.id)
      ? [...packages, now]
      : packages;
  });

  constructor() {
    this.loadPlaces(this.form.controls.project.value);
    this.destroyRef.onDestroy(() => this.reading?.unsubscribe());
  }

  protected loadPlaces(project: string): void {
    this.reading?.unsubscribe();
    this.places.set(null);
    if (!project) return;
    this.reading = this.gateway.zonePlaces(project).subscribe({
      next: (places) => {
        this.places.set(places);
        // Another project was chosen: what was picked for the first one does not exist there.
        if (!this.towers().some((t) => t.id === this.form.controls.tower.value)) {
          this.form.controls.tower.setValue('');
        }
        if (!this.packages().some((p) => p.id === this.form.controls.package.value)) {
          this.form.controls.package.setValue('');
        }
        this.setTower(this.form.controls.tower.value);
      },
      // Without the lists the work area is saved as before, with its name only.
      error: () => this.places.set(null),
    });
  }

  /** An area in a tower is in the package of that tower. */
  protected setTower(id: string): void {
    const pack = this.form.controls.package;
    const tower = this.towers().find((t) => t.id === id);
    if (!tower) {
      pack.enable();
      return;
    }
    pack.setValue(tower.package ?? '');
    pack.disable();
  }

  protected submit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.saving()) return;
    const v = this.form.getRawValue();
    const payload: ZonePayload = {
      name: v.name.trim(),
      is_active: v.is_active,
      ...(this.places() ? { tower: v.tower || null, package: v.package || null } : {}),
    };
    this.saving.set(true);
    this.error.set(null);
    const request = this.data.zone
      ? this.gateway.updateZone(this.data.zone.id, payload)
      : this.gateway.createZone({ ...payload, project: v.project });
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (saved) => this.ref.close(saved),
      error: (err: unknown) => {
        this.saving.set(false);
        const fields = apiFieldErrors(err);
        const left = applyServerErrors(this.form, fields);
        if (left.length > 0) this.error.set(left.join(' '));
        else if (Object.keys(fields).length === 0) {
          this.error.set(apiErrorMessage(err, 'Could not save the work area.'));
        }
      },
    });
  }
}

/** The record's project, else the picked one, else the only one there is. */
export function startProject(
  record: { readonly project: Project } | null,
  projects: readonly Project[],
  picked: string | null,
): string {
  if (record) return record.project.id;
  if (projects.some((p) => p.id === picked)) return picked ?? '';
  return projects.length === 1 ? projects[0].id : '';
}
