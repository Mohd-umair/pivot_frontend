import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';
import { filter, switchMap, tap } from 'rxjs';

import { AuthService } from '../../core/auth/auth.service';
import { EmployeeDetails } from '../../shared/employee/employee-details';
import { apiErrorMessage, apiFieldErrors } from '../../shared/http/api-error';
import { confirmAction } from '../../shared/ui/confirm.dialog';
import { Field, FieldGrid } from '../../shared/ui/field';
import { teamOf } from './chart-tree';
import { OrgChartGateway } from './org-chart.gateway';
import { ChartMember, ChartPerson, OrgChart, Shift } from './org-chart.models';

export interface PlaceDialogData {
  readonly chart: OrgChart;
  /** One person, or several who get the same manager. */
  readonly people: readonly ChartPerson[];
  /** Their place on the chart now; null for people without one. */
  readonly member: ChartMember | null;
  /** Where they stood before their manager left. */
  readonly before?: { tower: string | null; section: string | null; shift: Shift };
  /** False = only look. */
  readonly canEdit: boolean;
}

/** What happened, for the message on the page. */
export type PlaceResult = 'saved' | 'removed';

const TOP = 'top';

/** Who somebody works under, their tower, section and shift. Also shows one person to those who may only look. */
@Component({
  selector: 'app-place-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    EmployeeDetails,
    Field,
    FieldGrid,
    MatButtonModule,
    MatCheckboxModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatSelectModule,
    RouterLink,
  ],
  template: `
    <h2 mat-dialog-title>{{ title }}</h2>
    <mat-dialog-content>
      <div class="dialog-fields">
        @if (one; as person) {
          <app-employee-details [employee]="person" />
        } @else {
          <p class="names">{{ names }}</p>
        }
        @if (error(); as message) {
          <p class="dialog-error" role="alert">{{ message }}</p>
        }
        @if (data.canEdit) {
          <mat-form-field>
            <mat-label>Works under</mat-label>
            <mat-select [value]="manager()" (valueChange)="setManager($event)" required>
              <mat-option [value]="top">Top of the chart (head of the project)</mat-option>
              @for (m of managers; track m.id) {
                <mat-option [value]="m.id">{{ label(m) }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
          @if (towers.length > 0) {
            <mat-form-field>
              <mat-label>Tower</mat-label>
              <mat-select [value]="tower()" (valueChange)="tower.set($event); touched = true">
                <mat-option value="">Whole project</mat-option>
                @for (t of towers; track t.id) {
                  <mat-option [value]="t.id">{{ t.name }}</mat-option>
                }
              </mat-select>
            </mat-form-field>
          }
          @if (data.chart.sections.length > 0) {
            <mat-form-field>
              <mat-label>Section</mat-label>
              <mat-select [value]="section()" (valueChange)="section.set($event); touched = true">
                <mat-option value="">No section</mat-option>
                @for (s of data.chart.sections; track s.id) {
                  <mat-option [value]="s.id">{{ s.name }}</mat-option>
                }
              </mat-select>
            </mat-form-field>
          }
          <mat-form-field>
            <mat-label>Shift</mat-label>
            <mat-select [value]="shift()" (valueChange)="shift.set($event); touched = true">
              <mat-option value="day">Day</mat-option>
              <mat-option value="night">Night</mat-option>
            </mat-select>
          </mat-form-field>
          @if (below > 0) {
            <mat-checkbox [checked]="withTeam()" (change)="withTeam.set($event.checked)">
              Also for everybody under them ({{ below }}): the same tower, section and shift
            </mat-checkbox>
          }
        } @else {
          <app-field-grid>
            <app-field label="Works under" [value]="managerNow()" emptyText="Top of the chart" />
            <app-field label="People under them" [value]="below.toString()" />
            <app-field label="Tower" [value]="towerNow()" emptyText="Whole project" />
            <app-field label="Section" [value]="sectionNow()" emptyText="No section" />
            <app-field label="Shift" [value]="shift() === 'night' ? 'Night' : 'Day'" />
          </app-field-grid>
        }
      </div>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      @if (one && canOpenProfile) {
        <a mat-button mat-dialog-close [routerLink]="['/employees', one.id]">
          <mat-icon>badge</mat-icon>
          Open profile
        </a>
      }
      @if (data.canEdit && data.member) {
        <button mat-button type="button" (click)="remove()" [disabled]="saving()">
          <mat-icon>person_remove</mat-icon>
          Take off the chart
        </button>
      }
      <span class="flex-1"></span>
      <button mat-button type="button" mat-dialog-close [disabled]="saving()">
        {{ data.canEdit ? 'Cancel' : 'Close' }}
      </button>
      @if (data.canEdit) {
        <button mat-flat-button type="button" (click)="save()" [disabled]="saving() || !manager()">
          {{ saving() ? 'Saving…' : 'Save' }}
        </button>
      }
    </mat-dialog-actions>
  `,
  styles: `
    .names {
      margin: 0 0 16px;
      padding: 12px 16px;
      border: 1px solid var(--app-card-border);
      border-radius: 8px;
      background: var(--app-card-head-bg);
    }
  `,
})
export class PlaceDialog {
  protected readonly data = inject<PlaceDialogData>(MAT_DIALOG_DATA);
  private readonly gateway = inject(OrgChartGateway);
  private readonly dialog = inject(MatDialog);
  private readonly ref = inject<MatDialogRef<PlaceDialog, PlaceResult>>(MatDialogRef);

  protected readonly top = TOP;
  protected readonly one = this.data.people.length === 1 ? this.data.people[0] : null;
  protected readonly names = this.data.people.map((p) => p.full_name).join(', ');
  protected readonly title = this.one
    ? this.data.member
      ? 'Place on the chart'
      : 'Put on the chart'
    : `Put ${this.data.people.length} people on the chart`;
  protected readonly canOpenProfile =
    !!this.one?.project &&
    inject(AuthService).can('employees.list.view', this.data.chart.project.id);

  private readonly start = this.data.member ?? this.data.before;
  private readonly team = this.data.member
    ? teamOf(this.data.chart.members, this.data.member.id)
    : new Set<string>();
  protected readonly below = Math.max(0, this.team.size - 1);
  /** Everybody but the person and their own team. */
  protected readonly managers = this.data.chart.members
    .filter((m) => !this.team.has(m.id))
    .sort((a, b) => a.person.full_name.localeCompare(b.person.full_name));
  /** A tower that is not in use stays only for those who are in it. */
  protected readonly towers = this.data.chart.towers.filter(
    (t) => t.is_active || t.id === this.start?.tower,
  );

  protected readonly manager = signal<string | null>(
    this.data.member ? (this.data.member.reports_to ?? TOP) : null,
  );
  /** '' = the whole project; the same for no section. */
  protected readonly tower = signal(this.start?.tower ?? '');
  protected readonly section = signal(this.start?.section ?? '');
  protected readonly shift = signal<Shift>(this.start?.shift ?? 'day');
  protected readonly withTeam = signal(false);
  /** The user chose a tower, section or shift, so a new manager does not change them. */
  protected touched = !!this.start;

  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly managerNow = computed(
    () => this.data.chart.members.find((m) => m.id === this.manager())?.person.full_name,
  );
  protected readonly towerNow = computed(
    () => this.data.chart.towers.find((t) => t.id === this.tower())?.name,
  );
  protected readonly sectionNow = computed(
    () => this.data.chart.sections.find((s) => s.id === this.section())?.name,
  );

  protected label(m: ChartMember): string {
    return [m.person.full_name, m.person.position?.title, m.person.employee_no]
      .filter(Boolean)
      .join(' · ');
  }

  protected setManager(id: string): void {
    this.manager.set(id);
    const manager = this.data.chart.members.find((m) => m.id === id);
    if (this.touched || !manager) return;
    // Most people work where their manager does.
    this.tower.set(this.towers.some((t) => t.id === manager.tower) ? (manager.tower ?? '') : '');
    this.section.set(manager.section ?? '');
    this.shift.set(manager.shift);
  }

  protected save(): void {
    const manager = this.manager();
    if (!manager || this.saving()) return;
    this.saving.set(true);
    this.error.set(null);
    this.gateway
      .place({
        project: this.data.chart.project.id,
        people: this.data.people.map((p) => p.id),
        reports_to: this.data.chart.members.find((m) => m.id === manager)?.person.id ?? null,
        tower: this.tower() || null,
        section: this.section() || null,
        shift: this.shift(),
        with_team: this.withTeam(),
      })
      .subscribe({
        next: () => this.ref.close('saved'),
        error: (err: unknown) => this.failed(err, 'Could not save the place.'),
      });
  }

  protected remove(): void {
    const member = this.data.member;
    if (!member) return;
    confirmAction(this.dialog, {
      title: 'Take off the chart?',
      message:
        this.below > 0
          ? `${member.person.full_name} and the ${this.below} people under them go back to Not placed yet, until somebody gives them a place again.`
          : `${member.person.full_name} goes back to Not placed yet.`,
      confirmLabel: 'Take off the chart',
      destructive: true,
    })
      .pipe(
        filter(Boolean),
        tap(() => this.saving.set(true)),
        switchMap(() => this.gateway.remove(member.id)),
      )
      .subscribe({
        next: () => this.ref.close('removed'),
        error: (err: unknown) => this.failed(err, 'Could not take them off the chart.'),
      });
  }

  private failed(err: unknown, fallback: string): void {
    this.saving.set(false);
    const fields = Object.values(apiFieldErrors(err));
    this.error.set(fields.length > 0 ? fields.join(' ') : apiErrorMessage(err, fallback));
  }
}
