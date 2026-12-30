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
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';
import { filter, switchMap, tap } from 'rxjs';

import { AuthService } from '../../core/auth/auth.service';
import { EmployeeDetails } from '../../shared/employee/employee-details';
import { apiErrorMessage, apiFieldErrors } from '../../shared/http/api-error';
import { confirmAction } from '../../shared/ui/confirm.dialog';
import { Field, FieldGrid } from '../../shared/ui/field';
import { SelectSearch } from '../../shared/ui/select-search.directive';
import { teamOf } from './chart-tree';
import { OrgChartGateway } from './org-chart.gateway';
import {
  ChartMember,
  ChartPerson,
  OrgChart,
  PlaceLines,
  Shift,
  boxLabel,
  boxName,
} from './org-chart.models';

export interface PlaceDialogData {
  readonly chart: OrgChart;
  /** One person, or several who get the same manager. Nobody for a vacant post. */
  readonly people: readonly ChartPerson[];
  /** Their box on the chart now; null for people without one and for a new post. */
  readonly member: ChartMember | null;
  /** A vacant post that has no place: a new one (id null), or one whose manager left. */
  readonly post?: { readonly id: string | null; readonly title: string };
  /** The box they were dropped on: offered as the manager. */
  readonly under?: string;
  /** Where they stood before their manager left. */
  readonly before?: { tower: string | null; section: string | null; shift: Shift };
  /** False = only look. */
  readonly canEdit: boolean;
}

/** What happened, for the message on the page. `filled`: somebody took a vacant post. */
export type PlaceResult = 'saved' | 'removed' | 'filled';

const TOP = 'top';

/**
 * Where a box of the chart stands: who it works under, who it leads together
 * with, who it also coordinates with, its tower, section and shift. For one or
 * more people, or for a vacant post. Also shows one box to those who may only look.
 */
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
    MatInputModule,
    MatSelectModule,
    RouterLink,
    SelectSearch,
  ],
  template: `
    <h2 mat-dialog-title>{{ title }}</h2>
    <mat-dialog-content>
      <div class="dialog-fields">
        @if (one; as person) {
          <app-employee-details [employee]="person" />
        } @else if (!vacant) {
          <p class="names">{{ names }}</p>
        } @else if (!data.canEdit) {
          <p class="names">{{ postTitle() }} · Vacant post: nobody holds it yet.</p>
        }
        @if (error(); as message) {
          <p class="dialog-error" role="alert">{{ message }}</p>
        }
        @if (data.canEdit) {
          @if (vacant) {
            <mat-form-field>
              <mat-label>Name of the post</mat-label>
              <input
                matInput
                maxlength="120"
                required
                autocomplete="off"
                [value]="postTitle()"
                (input)="postTitle.set($any($event.target).value)"
              />
              <mat-hint
                >For example Site Engineer. The box shows it until somebody takes it.</mat-hint
              >
            </mat-form-field>
            @if (postId && candidates.length > 0) {
              <mat-form-field>
                <mat-label>Give the post to</mat-label>
                <mat-select [value]="holder()" (valueChange)="holder.set($event)">
                  <mat-option value="">Nobody yet (the post stays vacant)</mat-option>
                  @for (p of candidates; track p.id) {
                    <mat-option [value]="p.id">{{ personLabel(p) }}</mat-option>
                  }
                </mat-select>
                <mat-hint>People from Not placed yet.</mat-hint>
              </mat-form-field>
            }
          }
          <mat-form-field>
            <mat-label>Works under</mat-label>
            <mat-select [value]="manager()" (valueChange)="setManager($event)" required>
              <mat-option [value]="top">Top of the chart (head of the project)</mat-option>
              @for (m of managers; track m.id) {
                <mat-option [value]="m.id">{{ label(m) }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
          @if (beside().length > 0) {
            <mat-form-field>
              <mat-label>Leads together with</mat-label>
              <mat-select [value]="leadsWith()" (valueChange)="leadsWith.set($event)">
                <mat-option value="">Nobody</mat-option>
                @for (m of beside(); track m.id) {
                  <mat-option [value]="m.id">{{ label(m) }}</mat-option>
                }
              </mat-select>
              <mat-hint>They stand side by side, and one team is under all of them.</mat-hint>
            </mat-form-field>
          }
          @if (others.length > 0) {
            <mat-form-field>
              <mat-label>Also coordinates with</mat-label>
              <mat-select [value]="coordinatesWith()" (valueChange)="coordinatesWith.set($event)">
                <mat-option value="">Nobody</mat-option>
                @for (m of others; track m.id) {
                  <mat-option [value]="m.id">{{ label(m) }}</mat-option>
                }
              </mat-select>
              <mat-hint>A second manager: the chart shows a red dashed line.</mat-hint>
            </mat-form-field>
          }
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
              Also for everybody under {{ vacant ? 'it' : 'them' }} ({{ below }}): the same tower,
              section and shift
            </mat-checkbox>
          }
        } @else {
          <app-field-grid>
            <app-field
              label="Works under"
              [value]="nameOf(manager())"
              emptyText="Top of the chart"
            />
            <app-field label="People under them" [value]="below.toString()" />
            @if (leadsWith()) {
              <app-field label="Leads together with" [value]="nameOf(leadsWith())" />
            }
            @if (coordinatesWith()) {
              <app-field label="Also coordinates with" [value]="nameOf(coordinatesWith())" />
            }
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
      @if (data.canEdit && data.member && !vacant) {
        <button mat-button type="button" (click)="remove()" [disabled]="saving()">
          <mat-icon>person_remove</mat-icon>
          Take off the chart
        </button>
      }
      @if (data.canEdit && vacant && postId) {
        <button mat-button type="button" (click)="remove()" [disabled]="saving()">
          <mat-icon>delete</mat-icon>
          Remove the post
        </button>
      }
      <span class="flex-1"></span>
      <button mat-button type="button" mat-dialog-close [disabled]="saving()">
        {{ data.canEdit ? 'Cancel' : 'Close' }}
      </button>
      @if (data.canEdit) {
        <button mat-flat-button type="button" (click)="save()" [disabled]="saving() || !ready()">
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
    /* A hint must not touch the label of the next field. */
    mat-form-field:has(mat-hint) {
      margin-bottom: 10px;
    }
  `,
})
export class PlaceDialog {
  protected readonly data = inject<PlaceDialogData>(MAT_DIALOG_DATA);
  private readonly gateway = inject(OrgChartGateway);
  private readonly dialog = inject(MatDialog);
  private readonly ref = inject<MatDialogRef<PlaceDialog, PlaceResult>>(MatDialogRef);
  private readonly members = this.data.chart.members;

  protected readonly top = TOP;
  /** The popup is about a post nobody holds. */
  protected readonly vacant = !!this.data.post || (!!this.data.member && !this.data.member.person);
  /** The post as the server knows it; null for a new one. */
  protected readonly postId = this.vacant
    ? (this.data.member?.id ?? this.data.post?.id ?? null)
    : null;
  protected readonly one = this.data.people.length === 1 ? this.data.people[0] : null;
  protected readonly names = this.data.people.map((p) => p.full_name).join(', ');
  protected readonly title = this.vacant
    ? this.postId
      ? 'Vacant post'
      : 'Add a vacant post'
    : this.one
      ? this.data.member
        ? 'Place on the chart'
        : 'Put on the chart'
      : `Put ${this.data.people.length} people on the chart`;
  protected readonly canOpenProfile =
    !!this.one?.project &&
    inject(AuthService).can('employees.list.view', this.data.chart.project.id);

  private readonly start = this.data.member ?? this.data.before;
  private readonly team = this.data.member
    ? teamOf(this.members, this.data.member.id)
    : new Set<string>();
  protected readonly below = Math.max(0, this.team.size - 1);
  /** Every box but this one. */
  protected readonly others = this.members
    .filter((m) => m.id !== this.data.member?.id)
    .sort((a, b) => boxName(a).localeCompare(boxName(b)));
  /** Every box but this one and its own team. */
  protected readonly managers = this.others.filter((m) => !this.team.has(m.id));
  /** A tower that is not in use stays only for those who are in it. */
  protected readonly towers = this.data.chart.towers.filter(
    (t) => t.is_active || t.id === this.start?.tower,
  );
  /** Who can take the vacant post: those who wait for a place. */
  protected readonly candidates = this.data.chart.waiting
    .map((w) => w.person)
    .filter((p) => p !== null)
    .sort((a, b) => a.full_name.localeCompare(b.full_name));

  protected readonly postTitle = signal(this.data.member?.post ?? this.data.post?.title ?? '');
  /** Employee id of the one who takes the vacant post; '' = nobody yet. */
  protected readonly holder = signal('');
  protected readonly manager = signal<string | null>(
    this.data.member ? (this.data.member.reports_to ?? TOP) : null,
  );
  /** '' = nobody; the same for the whole project and for no section. */
  protected readonly leadsWith = signal(this.data.member?.leads_with ?? '');
  protected readonly coordinatesWith = signal(this.data.member?.coordinates_with ?? '');
  protected readonly tower = signal(this.start?.tower ?? '');
  protected readonly section = signal(this.start?.section ?? '');
  protected readonly shift = signal<Shift>(this.start?.shift ?? 'day');
  protected readonly withTeam = signal(false);
  /** The user chose a tower, section or shift, so a new manager does not change them. */
  protected touched = !!this.start;

  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  /** Who they can lead together with: the others under the same manager. */
  protected readonly beside = computed(() => {
    const manager = this.manager();
    const under = manager === TOP ? null : manager;
    return manager ? this.managers.filter((m) => m.reports_to === under) : [];
  });
  protected readonly ready = computed(
    () => !!this.manager() && (!this.vacant || this.postTitle().trim() !== ''),
  );
  protected readonly towerNow = computed(
    () => this.data.chart.towers.find((t) => t.id === this.tower())?.name,
  );
  protected readonly sectionNow = computed(
    () => this.data.chart.sections.find((s) => s.id === this.section())?.name,
  );

  constructor() {
    const under = this.members.find((m) => m.id === this.data.under);
    if (!under || !this.managers.includes(under)) return;
    if (this.start) {
      // Somebody who has a place keeps what the new manager does not say.
      if (this.towers.some((t) => t.id === under.tower)) this.tower.set(under.tower ?? '');
      if (under.section) this.section.set(under.section);
    }
    this.setManager(under.id);
  }

  protected readonly label = boxLabel;
  protected readonly personLabel = (person: ChartPerson): string =>
    boxLabel({ person, post: null });

  protected nameOf(id: string | null): string | undefined {
    const box = this.members.find((m) => m.id === id);
    return box && boxName(box);
  }

  protected setManager(id: string): void {
    this.manager.set(id);
    // Leading together is only for people under the same manager.
    if (!this.beside().some((m) => m.id === this.leadsWith())) this.leadsWith.set('');
    const manager = this.members.find((m) => m.id === id);
    if (this.touched || !manager) return;
    // Most people work where their manager does.
    this.tower.set(this.towers.some((t) => t.id === manager.tower) ? (manager.tower ?? '') : '');
    this.section.set(manager.section ?? '');
    this.shift.set(manager.shift);
  }

  protected save(): void {
    const manager = this.manager();
    if (!manager || !this.ready() || this.saving()) return;
    this.saving.set(true);
    this.error.set(null);
    const lines: PlaceLines = {
      project: this.data.chart.project.id,
      reports_to: manager === TOP ? null : manager,
      leads_with: this.leadsWith() || null,
      coordinates_with: this.coordinatesWith() || null,
      tower: this.tower() || null,
      section: this.section() || null,
      shift: this.shift(),
      with_team: this.withTeam(),
    };
    const holder = this.holder();
    const request = !this.vacant
      ? this.gateway.place({ ...lines, people: this.data.people.map((p) => p.id) })
      : holder && this.postId
        ? this.gateway.place({ ...lines, people: [holder], post: this.postId })
        : this.gateway.savePost(this.postId, { ...lines, title: this.postTitle().trim() });
    request.subscribe({
      next: () => this.ref.close(this.vacant && holder ? 'filled' : 'saved'),
      error: (err: unknown) => this.failed(err, 'Could not save the place.'),
    });
  }

  protected remove(): void {
    const id = this.data.member?.id ?? this.postId;
    if (!id) return;
    const name = this.vacant ? `The vacant post ${this.postTitle().trim()}` : this.names;
    const goes = this.vacant ? 'is removed from the chart' : 'goes back to Not placed yet';
    confirmAction(this.dialog, {
      title: this.vacant ? 'Remove the vacant post?' : 'Take off the chart?',
      message:
        this.below > 0
          ? `${name} ${goes}. The ${this.below} under ${this.vacant ? 'it' : 'them'} wait in Not placed yet, until somebody gives them a place again.`
          : `${name} ${goes}.`,
      confirmLabel: this.vacant ? 'Remove the post' : 'Take off the chart',
      destructive: true,
    })
      .pipe(
        filter(Boolean),
        tap(() => this.saving.set(true)),
        switchMap(() => this.gateway.remove(id)),
      )
      .subscribe({
        next: () => this.ref.close('removed'),
        error: (err: unknown) =>
          this.failed(
            err,
            this.vacant ? 'Could not remove the post.' : 'Could not take them off the chart.',
          ),
      });
  }

  private failed(err: unknown, fallback: string): void {
    this.saving.set(false);
    const fields = Object.values(apiFieldErrors(err));
    this.error.set(fields.length > 0 ? fields.join(' ') : apiErrorMessage(err, fallback));
  }
}
