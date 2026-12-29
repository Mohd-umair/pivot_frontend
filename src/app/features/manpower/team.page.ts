import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute } from '@angular/router';
import { filter, fromEvent, switchMap } from 'rxjs';

import { AuthService } from '../../core/auth/auth.service';
import { ProjectContextService } from '../../core/project/project-context.service';
import { apiErrorMessage } from '../../shared/http/api-error';
import { confirmAction } from '../../shared/ui/confirm.dialog';
import { PageHeader } from '../../shared/ui/page-header';
import { Toast } from '../../shared/ui/toast';
import { businessToday, displayDate, displayDateTime, displayTime } from '../../shared/util/dates';
import { projectLabel } from '../../shared/util/project-label';
import { chosenProject } from './review.models';
import { TeamChoiceData, TeamChoiceDialog, addDays } from './team-choice.dialog';
import { TeamRemoveData, TeamRemoveDialog } from './team-remove.dialog';
import { TeamGateway } from './team.gateway';
import {
  SiteWorker,
  TeamDay,
  TeamMember,
  TeamOptions,
  TeamPerson,
  TeamResult,
} from './team.models';

/** Rows shown at first, and added by "Show more": a big site has over a thousand. */
const STEP = 50;

/**
 * My team (/manpower/team, manpower.team.view): a foreman picks, on the phone, who
 * works with them today, with zone and category, for a day or a period.
 */
@Component({
  selector: 'app-team-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatButtonModule,
    MatButtonToggleModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressBarModule,
    MatSelectModule,
    PageHeader,
  ],
  template: `
    <app-page-header title="My team" subtitle="Choose the workers who work with you" />

    <div class="top">
      @if (projects().length > 1) {
        <mat-form-field class="project" subscriptSizing="dynamic">
          <mat-label>Project</mat-label>
          <mat-select [value]="project()" (valueChange)="picked.set($event)">
            @for (p of projects(); track p.id) {
              <mat-option [value]="p.id">{{ label(p) }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
      } @else if (projects().length === 1) {
        <p class="m-0 font-semibold">{{ label(projects()[0]) }}</p>
      }
      <mat-button-toggle-group
        aria-label="Day"
        hideSingleSelectionIndicator
        [value]="date()"
        (valueChange)="date.set($event)"
      >
        <mat-button-toggle [value]="yesterday()">Yesterday</mat-button-toggle>
        <mat-button-toggle [value]="today()">Today</mat-button-toggle>
      </mat-button-toggle-group>
      <span>{{ showDate(date()) }}</span>
    </div>

    @if (error(); as message) {
      <div class="error-banner" role="alert">
        <mat-icon aria-hidden="true">error</mat-icon>
        {{ message }}
      </div>
    }

    @if (options() && !project()) {
      <p class="empty">
        {{
          projects().length === 0 ? 'You have no project with a team yet.' : 'Choose your project.'
        }}
      </p>
    }

    @if (taken().length > 0) {
      <div class="note" role="status">
        <strong>Not added, because they are in another team:</strong>
        <ul>
          @for (t of taken(); track t.punch_no) {
            <li>
              {{ t.name }}: {{ t.foreman }}, {{ t.project }} ({{ t.days }}
              {{ t.days === 1 ? 'day' : 'days' }})
            </li>
          }
        </ul>
        <button mat-button type="button" (click)="taken.set([])">OK</button>
      </div>
    }

    @if (day(); as d) {
      @for (r of d.returned; track r) {
        @if (r !== d.date) {
          <div class="note note--due">
            <span>The engineer sent back {{ showDate(r) }}.</span>
            <button mat-button type="button" (click)="date.set(r)">Open {{ showDate(r) }}</button>
          </div>
        }
      }
      @if (d.sent; as s) {
        <div class="note" [class.note--due]="s.status === 'returned'" role="status">
          @switch (s.status) {
            @case ('sent') {
              <strong>With the engineer</strong> since {{ dateTime(s.at) }}
            }
            @case ('approved') {
              <strong>Approved</strong> by {{ s.by }}, {{ dateTime(s.at) }}
            }
            @case ('returned') {
              <strong>Sent back</strong> by {{ s.by }}: {{ s.note }}
            }
          }
        </div>
      }
      <mat-button-toggle-group
        class="lists"
        aria-label="List"
        hideSingleSelectionIndicator
        [value]="list()"
        (valueChange)="show($event)"
      >
        <mat-button-toggle value="team">My team ({{ d.team.length }})</mat-button-toggle>
        <mat-button-toggle value="others"
          >Workers on site ({{ d.others.length }})</mat-button-toggle
        >
      </mat-button-toggle-group>

      <mat-form-field class="search" subscriptSizing="dynamic">
        <mat-icon matPrefix aria-hidden="true">search</mat-icon>
        <mat-label>Search name, number or trade</mat-label>
        <input
          matInput
          type="search"
          maxlength="100"
          autocomplete="off"
          [value]="search()"
          (input)="search.set($any($event.target).value)"
        />
      </mat-form-field>
    }
    <div class="bar">
      @if (loading()) {
        <mat-progress-bar mode="indeterminate" aria-label="Loading the workers" />
      }
    </div>

    @if (day(); as d) {
      <ul class="people">
        @if (list() === 'team') {
          @for (p of team().slice(0, limit()); track p.punch_no) {
            <li class="person">
              <mat-checkbox
                [checked]="chosen().has(p.punch_no)"
                [disabled]="!canEdit()"
                (change)="toggle(p.punch_no)"
              >
                <span class="person__name">{{ p.name }}</span>
                <span class="person__line">{{ about(p) }}</span>
                <span class="person__line"
                  >{{ p.zone ? p.zone.name + ' · ' : '' }}{{ categoryName(p.category) }}
                  @if (p.until > d.date) {
                    · until {{ showDate(p.until) }}
                  }
                </span>
                @if (!p.in_at) {
                  <span class="person__line person__line--due">No punch here</span>
                }
              </mat-checkbox>
            </li>
          }
        } @else {
          @for (p of others().slice(0, limit()); track p.punch_no) {
            <li class="person">
              <mat-checkbox
                [checked]="chosen().has(p.punch_no)"
                [disabled]="!canEdit() || p.foreman !== null"
                (change)="toggle(p.punch_no)"
              >
                <span class="person__name">{{ p.name }}</span>
                <span class="person__line">{{ about(p) }}</span>
                <span class="person__line">
                  @if (p.foreman; as f) {
                    With {{ f.name }}, {{ f.project }}
                  } @else {
                    In at {{ time(p.in_at) }}
                  }
                </span>
              </mat-checkbox>
            </li>
          }
        }
      </ul>
      @if (shown() === 0 && !loading()) {
        <p class="empty">{{ emptyText() }}</p>
      }
      @if (shown() > limit()) {
        <button mat-stroked-button type="button" class="more" (click)="more()">
          Show more ({{ shown() - limit() }})
        </button>
      }
      @if (list() === 'others' && d.unknown > 0) {
        <p class="unknown">
          {{ d.unknown }}
          {{ d.unknown === 1 ? 'person who punched has' : 'people who punched have' }} no name in
          the app, so they are not in this list. Tell the timekeeper.
        </p>
      }
    }

    @if (canSend()) {
      <div class="actions" role="region" aria-label="Send the day">
        <span class="actions__count">{{ day()?.team?.length }} in your team</span>
        <button mat-flat-button type="button" (click)="send()">Send to engineer</button>
      </div>
    }
    @if (chosen().size > 0) {
      <div class="actions" role="region" aria-label="Chosen workers">
        <span class="actions__count">{{ chosen().size }} chosen</span>
        @if (list() === 'team') {
          <button mat-stroked-button type="button" (click)="remove()">Remove</button>
          <button mat-flat-button type="button" (click)="choose()">Change</button>
        } @else {
          <button mat-flat-button type="button" (click)="choose()">Add to my team</button>
        }
      </div>
    }
  `,
  styles: `
    :host {
      display: block;
      max-width: 720px;
    }
    .top {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 12px;
      margin-bottom: 16px;
    }
    .project {
      flex: 1 1 260px;
    }
    .lists {
      display: flex;
      margin-bottom: 12px;
    }
    .lists mat-button-toggle {
      flex: 1;
    }
    .search {
      width: 100%;
    }
    .bar {
      height: 4px;
      margin: 8px 0;
    }
    .note {
      margin-bottom: 16px;
      padding: 12px 16px;
      border-radius: 8px;
      background: var(--mat-sys-surface-container);
    }
    .note ul {
      margin: 4px 0;
      padding-left: 20px;
      list-style: disc;
    }
    .note--due {
      border-left: 4px solid var(--mat-sys-error);
    }
    .people {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .person {
      border-bottom: 1px solid var(--mat-sys-outline-variant);
    }
    /* The whole row is the tap area. */
    .person mat-checkbox {
      display: block;
      --mat-checkbox-label-text-size: 15px;
    }
    .person ::ng-deep .mdc-form-field {
      display: flex;
      width: 100%;
    }
    .person ::ng-deep .mdc-label {
      flex: 1;
      padding: 10px 0;
      cursor: pointer;
    }
    .person__name {
      display: block;
      font-weight: 600;
    }
    .person__line {
      display: block;
      font-size: 13px;
      line-height: 18px;
      color: var(--mat-sys-on-surface-variant);
    }
    .person__line--due {
      font-weight: 600;
      color: var(--mat-sys-error);
    }
    .more {
      width: 100%;
      margin-top: 12px;
    }
    .unknown {
      margin: 16px 0;
      font-size: 13px;
      color: var(--mat-sys-on-surface-variant);
    }
    .actions {
      position: sticky;
      bottom: 0;
      z-index: 2;
      display: flex;
      align-items: center;
      gap: 8px;
      margin-top: 12px;
      padding: 12px 16px;
      border-radius: 12px 12px 0 0;
      background: var(--mat-sys-secondary-container);
      color: var(--mat-sys-on-secondary-container);
    }
    .actions__count {
      flex: 1;
      font-weight: 600;
    }
  `,
})
export class TeamPage {
  private readonly gateway = inject(TeamGateway);
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(Toast);
  private readonly context = inject(ProjectContextService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly label = projectLabel;
  protected readonly time = displayTime;
  protected readonly showDate = displayDate;
  protected readonly dateTime = displayDateTime;
  protected readonly today = signal(businessToday());
  protected readonly yesterday = computed(() => addDays(this.today(), -1));

  protected readonly options = signal<TeamOptions | null>(null);
  protected readonly projects = computed(() => this.options()?.projects ?? []);
  // An alert about a day that was sent back opens that project and day.
  private readonly link = inject(ActivatedRoute).snapshot.queryParamMap;
  protected readonly picked = signal<string | null>(this.link.get('project'));
  /** Picked here, else the top bar's project, else the only one. */
  protected readonly project = computed(() =>
    chosenProject(this.projects(), this.picked(), this.context.selectedId()),
  );
  protected readonly date = signal(this.link.get('date') ?? this.today());

  protected readonly day = signal<TeamDay | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly taken = signal<TeamResult['taken']>([]);
  private readonly version = signal(0); // +1 loads the day again

  protected readonly list = signal<'team' | 'others'>('team');
  protected readonly search = signal('');
  protected readonly limit = signal(STEP);
  protected readonly chosen = signal<ReadonlySet<string>>(new Set());

  protected readonly team = computed(() => this.matching<TeamMember>(this.day()?.team ?? []));
  protected readonly others = computed(() => this.matching<SiteWorker>(this.day()?.others ?? []));
  protected readonly shown = computed(() =>
    this.list() === 'team' ? this.team().length : this.others().length,
  );
  protected readonly canEdit = computed(
    () => !!this.day()?.can_change && this.auth.can('manpower.team.edit', this.project()),
  );
  protected readonly canSend = computed(() => {
    const day = this.day();
    return (
      !!day?.can_change &&
      this.auth.can('manpower.team.send', this.project()) &&
      day.team.length > 0 &&
      this.chosen().size === 0 &&
      !this.loading()
    );
  });
  protected readonly emptyText = computed(() => {
    if (this.search().trim()) return 'Nobody matches.';
    if (this.list() === 'others') return 'No other worker has punched here on this day yet.';
    const nobody = 'Nobody in your team on this day yet.';
    return this.canEdit() ? `${nobody} Open Workers on site and choose your workers.` : nobody;
  });

  constructor() {
    // A phone keeps the page open for days: back on screen, "Today" is today again
    // and the latest punches are read.
    fromEvent(document, 'visibilitychange')
      .pipe(
        filter(() => !document.hidden),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        const today = businessToday();
        if (today !== this.today()) {
          this.today.set(today);
          this.date.set(today);
        } else {
          this.version.update((v) => v + 1);
        }
      });

    this.gateway
      .options()
      .pipe(takeUntilDestroyed())
      .subscribe({
        next: (o) => this.options.set(o),
        error: (err: unknown) =>
          this.error.set(apiErrorMessage(err, 'Could not load your projects.')),
      });

    // Another project or day: nothing of the old one stays on screen.
    effect(() => {
      this.project();
      this.date();
      untracked(() => {
        this.day.set(null);
        this.taken.set([]);
        this.search.set('');
        this.show('team');
      });
    });

    effect((onCleanup) => {
      const project = this.project();
      const date = this.date();
      this.version();
      if (!project) return;
      untracked(() => this.loading.set(true));
      const sub = this.gateway.day(project, date).subscribe({
        next: (d) => {
          this.day.set(d);
          this.error.set(null);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.error.set(apiErrorMessage(err, 'Could not load the workers.'));
          this.loading.set(false);
        },
      });
      onCleanup(() => sub.unsubscribe());
    });
  }

  protected about(p: TeamPerson): string {
    return [p.punch_no, p.trade, p.supplier && `Supplier: ${p.supplier}`]
      .filter(Boolean)
      .join(' · ');
  }

  protected categoryName(id: string): string {
    return this.options()?.categories.find((c) => c.id === id)?.name ?? id;
  }

  protected show(list: 'team' | 'others'): void {
    this.list.set(list);
    this.limit.set(STEP);
    this.chosen.set(new Set());
  }

  protected more(): void {
    this.limit.update((n) => n + STEP);
  }

  protected toggle(punchNo: string): void {
    const next = new Set(this.chosen());
    if (!next.delete(punchNo)) next.add(punchNo);
    this.chosen.set(next);
  }

  /** Add the chosen workers, or change them when they are in the team already. */
  protected choose(): void {
    const day = this.day();
    const project = this.project();
    if (!day || !project) return;
    const members = day.team.filter((p) => this.chosen().has(p.punch_no));
    const same = <T>(values: readonly T[]): T | null =>
      values.every((v) => v === values[0]) ? values[0] : null;
    this.dialog
      .open<TeamChoiceDialog, TeamChoiceData, TeamResult>(TeamChoiceDialog, {
        data: {
          project,
          date: day.date,
          people: [...this.chosen()],
          zones: day.zones,
          categories: this.options()?.categories ?? [],
          change:
            this.list() === 'others'
              ? null
              : {
                  zone: same(members.map((m) => m.zone?.id ?? '')) ?? '',
                  category: same(members.map((m) => m.category)) ?? '',
                  until: day.date,
                },
        },
      })
      .afterClosed()
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe((r) => {
        if (r.saved > 0) {
          this.toast.success(`${r.saved} ${r.saved === 1 ? 'worker' : 'workers'} saved.`);
        }
        this.taken.set(r.taken);
        this.search.set('');
        this.show('team');
        this.version.update((v) => v + 1);
      });
  }

  protected send(): void {
    const day = this.day();
    const project = this.project();
    if (!day || !project) return;
    const missing = day.team.filter((p) => !p.in_at).length;
    confirmAction(this.dialog, {
      title: `Send ${displayDate(day.date)} to the engineer?`,
      message:
        `${day.team.length} in your team` +
        (missing > 0 ? `, ${missing} without a punch here.` : '.') +
        ' You cannot change this day after that, unless the engineer sends it back.',
      confirmLabel: 'Send',
    })
      .pipe(
        filter(Boolean),
        switchMap(() => this.gateway.send(project, day.date)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.toast.success('Sent to the engineer.');
          this.version.update((v) => v + 1);
        },
        error: (err: unknown) => this.toast.error(apiErrorMessage(err, 'Could not send the day.')),
      });
  }

  protected remove(): void {
    const day = this.day();
    const project = this.project();
    if (!day || !project) return;
    const people = [...this.chosen()];
    this.dialog
      .open<TeamRemoveDialog, TeamRemoveData, boolean>(TeamRemoveDialog, {
        data: {
          count: people.length,
          hasLater: day.team.some((p) => this.chosen().has(p.punch_no) && p.until > day.date),
        },
      })
      .afterClosed()
      .pipe(
        filter((later) => typeof later === 'boolean'),
        switchMap((later) => this.gateway.remove(project, day.date, people, later)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.toast.success(`${people.length} removed.`);
          this.show('team');
          this.version.update((v) => v + 1);
        },
        error: (err: unknown) =>
          this.toast.error(apiErrorMessage(err, 'Could not remove the workers.')),
      });
  }

  private matching<T extends TeamPerson>(people: readonly T[]): readonly T[] {
    const words = this.search().toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length === 0) return people;
    return people.filter((p) => {
      const text = `${p.name} ${this.about(p)}`.toLowerCase();
      return words.every((w) => text.includes(w));
    });
  }
}
