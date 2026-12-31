import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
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
import { Observable, catchError, filter, of, switchMap, tap } from 'rxjs';

import { AuthService } from '../../core/auth/auth.service';
import { EmployeeDetails } from '../../shared/employee/employee-details';
import { apiErrorMessage, apiFieldErrors } from '../../shared/http/api-error';
import { confirmAction } from '../../shared/ui/confirm.dialog';
import { projectLabel } from '../../shared/util/project-label';
import { CandidatesDialog, CandidatesDialogData } from './candidates.dialog';
import { Field, FieldGrid } from '../../shared/ui/field';
import { SelectSearch } from '../../shared/ui/select-search.directive';
import { teamOf } from './chart-tree';
import { OrgChartGateway } from './org-chart.gateway';
import {
  Candidate,
  ChartMember,
  ChartPerson,
  ChartPosition,
  ChartPost,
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
  readonly post?: ChartPost & { readonly id: string | null };
  /** The box they were dropped on: offered as the manager. */
  readonly under?: string;
  /** Where they stood before their manager left. */
  readonly before?: {
    package: string | null;
    tower: string | null;
    section: string | null;
    shift: Shift;
  };
  /** False = only look. */
  readonly canEdit: boolean;
}

/**
 * What happened, for the message on the page. `filled`: somebody took a vacant
 * post. `emptied`: the person left the post, which stays. `removed`: the post is gone.
 */
export type PlaceResult = 'saved' | 'removed' | 'filled' | 'emptied';

/** No more posts than this are added at once. */
export const POSTS_AT_ONCE = 50;

const TOP = 'top';

/**
 * Where a box of the chart stands: who it works under, who it leads together
 * with, who it also coordinates with, its package, tower, department and shift. For one or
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
          <p class="names">{{ postLabel() }} · Vacant post: nobody holds it yet.</p>
        }
        @if (heldAs; as post) {
          <p class="names">Holds the post {{ post }}.</p>
        }
        @if (was; as name) {
          <p class="names">
            {{ name }} was in this post and is not on this project any more. If they come back
            before somebody else gets the post, it is theirs again.
          </p>
        }
        @if (error(); as message) {
          <p class="dialog-error" role="alert">{{ message }}</p>
        }
        @if (data.canEdit) {
          @if (vacant) {
            <mat-form-field>
              <mat-label>Position</mat-label>
              <mat-select [value]="position()" (valueChange)="position.set($event)">
                <mat-option value="">Not in the list (type a name below)</mat-option>
                @for (p of positions(); track p.id) {
                  <mat-option [value]="p.id">{{ p.title }}</mat-option>
                }
              </mat-select>
              <mat-hint>The designation the post needs, from the list of positions.</mat-hint>
            </mat-form-field>
            <mat-form-field>
              <mat-label>Name of the post</mat-label>
              <input
                matInput
                maxlength="120"
                autocomplete="off"
                [required]="!position()"
                [value]="postName()"
                (input)="postName.set($any($event.target).value)"
              />
              <mat-hint
                >Only when the post has a name of its own, for example Foreman Tower A. Empty = the
                box shows the position.</mat-hint
              >
            </mat-form-field>
            @if (!postId) {
              <mat-form-field>
                <mat-label>How many posts</mat-label>
                <input
                  matInput
                  type="number"
                  min="1"
                  [max]="most"
                  step="1"
                  required
                  [value]="count()"
                  (input)="count.set($any($event.target).valueAsNumber)"
                />
                <mat-hint
                  >For ten foremen type 10: the chart gets ten boxes of this post, all under the
                  same manager.</mat-hint
                >
              </mat-form-field>
            }
            @if (postId && seesEverybody) {
              <div class="give">
                <span class="give__label">Give the post to</span>
                @if (chosen(); as p) {
                  <span class="give__who">
                    <strong>{{ p.full_name }}</strong>
                    <span>
                      {{ p.employee_no }} · {{ p.position?.title }} ·
                      {{ p.project ? projectLabel(p.project) : 'No project' }}
                    </span>
                  </span>
                  <button mat-button type="button" (click)="choose(null)">Nobody yet</button>
                } @else {
                  <span class="give__who">Nobody yet (the post stays vacant)</span>
                }
                <button mat-stroked-button type="button" (click)="openCandidates()">
                  <mat-icon>person_search</mat-icon>
                  Choose a person
                </button>
              </div>
              @if (chosen(); as p) {
                @if (elsewhere(p); as note) {
                  <p class="names">{{ note }}</p>
                }
              }
            } @else if (postId && candidates().length > 0) {
              <mat-form-field>
                <mat-label>Give the post to</mat-label>
                <mat-select [value]="holder()" (valueChange)="holder.set($event)">
                  <mat-option value="">Nobody yet (the post stays vacant)</mat-option>
                  @for (p of candidates(); track p.id) {
                    <mat-option [value]="p.id">{{ personLabel(p) }}</mat-option>
                  }
                </mat-select>
                <mat-hint
                  >People from Not placed yet. Those with the position of the post come
                  first.</mat-hint
                >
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
          @if (packages.length > 0) {
            <mat-form-field>
              <mat-label>Package</mat-label>
              <mat-select
                [value]="pack()"
                (valueChange)="pack.set($event); touched = true"
                [disabled]="!!tower()"
              >
                <mat-option value="">No package</mat-option>
                @for (p of packages; track p.id) {
                  <mat-option [value]="p.id">{{ p.name }}</mat-option>
                }
              </mat-select>
              @if (tower()) {
                <mat-hint>The package of the tower chosen below.</mat-hint>
              } @else {
                <mat-hint>Choose it here for a post without a tower.</mat-hint>
              }
            </mat-form-field>
          }
          @if (towers.length > 0) {
            <mat-form-field>
              <mat-label>Tower</mat-label>
              <mat-select [value]="tower()" (valueChange)="setTower($event); touched = true">
                <mat-option value="">Whole project</mat-option>
                @for (t of towers; track t.id) {
                  <mat-option [value]="t.id">{{ t.name }}</mat-option>
                }
              </mat-select>
            </mat-form-field>
          }
          @if (data.chart.sections.length > 0) {
            <mat-form-field>
              <mat-label>Department</mat-label>
              <mat-select [value]="section()" (valueChange)="section.set($event); touched = true">
                <mat-option value="">No department</mat-option>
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
              Also for everybody under {{ vacant ? 'it' : 'them' }} ({{ below }}): the same
              {{ packages.length > 0 ? 'package, tower' : 'tower' }}, department and shift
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
            @if (data.chart.packages.length > 0) {
              <app-field label="Package" [value]="packageNow()" emptyText="No package" />
            }
            <app-field label="Tower" [value]="towerNow()" emptyText="Whole project" />
            <app-field label="Department" [value]="sectionNow()" emptyText="No department" />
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
        <button mat-button type="button" (click)="empty()" [disabled]="saving()">
          <mat-icon>person_remove</mat-icon>
          Empty the post
        </button>
      }
      @if (data.canEdit && (data.member || postId)) {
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
    .give {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 12px;
      margin-bottom: 16px;
    }
    .give__label {
      flex: 0 0 100%;
      color: var(--app-label);
      font-size: 13px;
    }
    .give__who {
      display: grid;
      flex: 1 1 240px;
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
      : 'Add posts'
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
  /** The same for a package. */
  protected readonly packages = this.data.chart.packages.filter(
    (p) => p.is_active || p.id === this.start?.package,
  );
  /** The post as it is now: of the box, or of a vacant post without a place. */
  private readonly post: ChartPost | undefined = this.data.member ?? this.data.post;
  protected readonly most = POSTS_AT_ONCE;
  /** The post of somebody whose own designation is another one. */
  protected readonly heldAs =
    this.one && this.post?.position && this.post.position.title !== this.one.position?.title
      ? this.post.position.title
      : null;
  /** Who left the post, when that is why it is vacant. */
  protected readonly was = this.vacant ? (this.post?.was ?? null) : null;

  /** '' = not in the list: the post has only a name of its own. */
  protected readonly position = signal(this.post?.position?.id ?? '');
  protected readonly postName = signal(this.post?.post_name ?? '');
  protected readonly count = signal(1);
  /** The list of positions; the one the post has stays in it, even when it is not offered any more. */
  private readonly offered = toSignal(this.positionList(), { initialValue: [] });
  protected readonly positions = computed<readonly ChartPosition[]>(() => {
    const now = this.post?.position;
    const list = this.offered();
    return now && !list.some((p) => p.id === now.id) ? [now, ...list] : list;
  });
  /** What the box shows. */
  protected readonly postLabel = computed(
    () =>
      this.postName().trim() ||
      (this.positions().find((p) => p.id === this.position())?.title ?? this.post?.post ?? ''),
  );
  /** Who can take the vacant post: those who wait for a place, the ones of its position first. */
  protected readonly candidates = computed(() => {
    const wanted = this.positions().find((p) => p.id === this.position())?.title;
    const fits = (p: ChartPerson): number => (wanted && p.position?.title === wanted ? 0 : 1);
    return this.data.chart.waiting
      .map((w) => w.person)
      .filter((p) => p !== null)
      .sort((a, b) => fits(a) - fits(b) || a.full_name.localeCompare(b.full_name));
  });

  /** Employee id of the one who takes the vacant post; '' = nobody yet. */
  protected readonly holder = signal('');
  /** May choose from the people of the whole company, not only from Not placed yet. */
  protected readonly seesEverybody = inject(AuthService).can(
    'org-chart.candidates.view',
    this.data.chart.project.id,
  );
  /** The one chosen from the whole company. */
  protected readonly chosen = signal<Candidate | null>(null);
  protected readonly projectLabel = projectLabel;
  protected readonly manager = signal<string | null>(
    this.data.member ? (this.data.member.reports_to ?? TOP) : null,
  );
  /** '' = nobody; the same for the whole project and for no section. */
  protected readonly leadsWith = signal(this.data.member?.leads_with ?? '');
  protected readonly coordinatesWith = signal(this.data.member?.coordinates_with ?? '');
  /** '' = no package. With a tower it is the package of that tower. */
  protected readonly pack = signal(this.start?.package ?? '');
  protected readonly tower = signal(this.start?.tower ?? '');
  protected readonly section = signal(this.start?.section ?? '');
  protected readonly shift = signal<Shift>(this.start?.shift ?? 'day');
  protected readonly withTeam = signal(false);
  /** The user chose a package, tower, department or shift, so a new manager does not change them. */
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
    () =>
      !!this.manager() &&
      (!this.vacant ||
        ((this.position() !== '' || this.postName().trim() !== '') &&
          Number.isInteger(this.count()) &&
          this.count() >= 1 &&
          this.count() <= POSTS_AT_ONCE)),
  );
  protected readonly packageNow = computed(
    () => this.data.chart.packages.find((p) => p.id === this.pack())?.name,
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
      if (this.towers.some((t) => t.id === under.tower)) this.setTower(under.tower ?? '');
      else if (!this.tower() && this.packages.some((p) => p.id === under.package)) {
        this.pack.set(under.package ?? '');
      }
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
    this.pack.set(
      this.packages.some((p) => p.id === manager.package) ? (manager.package ?? '') : '',
    );
    this.setTower(this.towers.some((t) => t.id === manager.tower) ? (manager.tower ?? '') : '');
    this.section.set(manager.section ?? '');
    this.shift.set(manager.shift);
  }

  /** A box in a tower is in the package of that tower. Out of a tower, it keeps the package. */
  protected setTower(id: string): void {
    this.tower.set(id);
    const tower = this.data.chart.towers.find((t) => t.id === id);
    if (tower) this.pack.set(tower.package ?? '');
  }

  protected openCandidates(): void {
    if (!this.postId) return;
    this.dialog
      .open<CandidatesDialog, CandidatesDialogData, Candidate>(CandidatesDialog, {
        data: {
          project: this.data.chart.project,
          post: this.postId,
          label: this.postLabel(),
          position: this.post?.position?.title ?? null,
        },
      })
      .afterClosed()
      .subscribe((person) => {
        if (person) this.choose(person);
      });
  }

  protected choose(person: Candidate | null): void {
    this.chosen.set(person);
    this.holder.set(person?.id ?? '');
  }

  /** What the user should know about somebody who is not simply waiting on this project. */
  protected elsewhere(person: Candidate): string | null {
    const here = this.data.chart.project;
    const held = person.holds
      .map((h) => `${h.post} on the chart of ${h.project}${h.package ? ` (${h.package})` : ''}`)
      .join(', ');
    const own =
      person.project && person.project.code !== here.code
        ? `Their project stays ${person.project.code} until the transfer is made in the ERP; the box shows that code.`
        : '';
    return (
      [held ? `Holds the post ${held}, and stays in it.` : '', own].filter(Boolean).join(' ') ||
      null
    );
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
      package: this.pack() || null,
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
        : this.gateway.savePost(this.postId, {
            ...lines,
            position: this.position() || null,
            title: this.postName().trim() || null,
            ...(this.postId ? {} : { count: this.count() }),
          });
    request.subscribe({
      next: () => this.ref.close(this.vacant && holder ? 'filled' : 'saved'),
      error: (err: unknown) => this.failed(err, 'Could not save the place.'),
    });
  }

  /** The person leaves the post; the post stays on the chart. */
  protected empty(): void {
    const id = this.data.member?.id;
    if (!id) return;
    const stays =
      this.below > 0
        ? `The post stays on the chart as a vacant post, and the ${this.below} under it stay where they are.`
        : 'The post stays on the chart as a vacant post.';
    this.confirmed(
      {
        title: 'Empty the post?',
        message: `${this.names} goes back to Not placed yet. ${stays}`,
        confirmLabel: 'Empty the post',
      },
      this.gateway.vacate(id),
      'emptied',
      'Could not empty the post.',
    );
  }

  /** The post goes off the chart, with whoever is in it. */
  protected remove(): void {
    const id = this.data.member?.id ?? this.postId;
    if (!id) return;
    const what = this.vacant
      ? `The vacant post ${this.postLabel()} is removed from the chart.`
      : `The post of ${this.names} is removed from the chart, and ${this.names} goes back to Not placed yet.`;
    const team =
      this.below > 0
        ? ` The ${this.below} under ${this.vacant ? 'it' : 'them'} wait in Not placed yet, until somebody gives them a place again.`
        : '';
    this.confirmed(
      {
        title: this.vacant ? 'Remove the vacant post?' : 'Remove the post?',
        message: what + team,
        confirmLabel: 'Remove the post',
      },
      this.gateway.remove(id),
      'removed',
      'Could not remove the post.',
    );
  }

  private confirmed(
    ask: { title: string; message: string; confirmLabel: string },
    request: Observable<void>,
    done: PlaceResult,
    fallback: string,
  ): void {
    confirmAction(this.dialog, { ...ask, destructive: true })
      .pipe(
        filter(Boolean),
        tap(() => this.saving.set(true)),
        switchMap(() => request),
      )
      .subscribe({
        next: () => this.ref.close(done),
        error: (err: unknown) => this.failed(err, fallback),
      });
  }

  /** Only a vacant post that can be changed needs the list. */
  private positionList(): Observable<readonly ChartPosition[]> {
    return this.vacant && this.data.canEdit
      ? this.gateway.positions().pipe(catchError(() => of([])))
      : of([]);
  }

  private failed(err: unknown, fallback: string): void {
    this.saving.set(false);
    const fields = Object.values(apiFieldErrors(err));
    this.error.set(fields.length > 0 ? fields.join(' ') : apiErrorMessage(err, fallback));
  }
}
