import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  afterRenderEffect,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import { EMPTY, Subscription, catchError, concatMap, filter, from, of } from 'rxjs';

import { AuthService } from '../../core/auth/auth.service';
import { HasPermissionDirective } from '../../core/auth/has-permission.directive';
import { ProjectContextService } from '../../core/project/project-context.service';
import { Project } from '../../core/project/project.models';
import {
  CONTRACT_LABELS,
  ContractType,
  EmployeeStatus,
  STATUS_LABELS,
} from '../../shared/employee/employee-status';
import { apiErrorMessage } from '../../shared/http/api-error';
import { HelpButton } from '../../shared/ui/help/help-button';
import { SelectSearch, matchesSearch } from '../../shared/ui/select-search.directive';
import { Toast } from '../../shared/ui/toast';
import { projectLabel } from '../../shared/util/project-label';
import { ChartImportDialog } from './chart-import.dialog';
import { ChartNodeBox } from './chart-node';
import {
  ChartFilters,
  NO_CHART_FILTERS,
  buildTree,
  countPeople,
  hasChartFilters,
  linkEnds,
  linkPath,
  matchesFilters,
  pathTo,
  teamHeads,
  teamOf,
} from './chart-tree';
import { ChartView, boxId } from './chart-view';
import { FindPersonDialog } from './find-person.dialog';
import { OrgChartGateway, PHOTOS_AT_ONCE } from './org-chart.gateway';
import {
  ChartImport,
  ChartMember,
  ChartPerson,
  OrgChart,
  StructureBox,
  WaitingPerson,
  boxName,
} from './org-chart.models';
import { structureChart } from './structure-chart';
import { worksInOffice } from '../../shared/employee/default-photo';
import { PersonPhoto } from '../../shared/employee/person-photo';
import { PlaceDialog, PlaceDialogData, PlaceResult } from './place.dialog';
import { PostsDialog, PostsDialogData } from './posts.dialog';

const MIN_ZOOM = 0.3;
const MAX_ZOOM = 1.5;
/** A new drawing starts no smaller than this, so that the names can be read. */
const READABLE = 0.6;
const SIDE_SPACE = 64;
/**
 * The standard structure opens no smaller than OUTLINE_ZOOM: as many of its parts stand side
 * by side as the canvas has room for at that size. PART_WIDTH is one part, a list four deep.
 */
const OUTLINE_ZOOM = 0.85;
const PART_WIDTH = 320;
const PARTS_PER_ROW = { least: 2, most: 8, unknown: 4 };

/** How many parts of the standard structure fit side by side on a canvas this wide. */
export function partsPerRow(room: number): number {
  if (room <= 0) return PARTS_PER_ROW.unknown;
  const fit = Math.floor((room / OUTLINE_ZOOM - SIDE_SPACE) / PART_WIDTH);
  return Math.min(PARTS_PER_ROW.most, Math.max(PARTS_PER_ROW.least, fit));
}

/** Width of the ruler in the drawing, in the drawing's own pixels (as in the stylesheet). */
const RULER = 100;
/** The mouse must move this far with the button down before a box counts as dragged. */
const DRAG_START = 6;
/** Near the edge of the chart a drag moves the chart along. */
const DRAG_EDGE = 48;

type Placing = Pick<PlaceDialogData, 'people' | 'member' | 'post' | 'before'>;

/** What the user holds with the mouse: a box of the chart, or people from Not placed yet. */
interface Drag {
  readonly what: Placing;
  readonly label: string;
  /** Boxes it cannot be dropped on: itself, its own team, and where it stands already. */
  readonly banned: ReadonlySet<string>;
}

/** A dashed line on the drawing: from a second manager to the one who coordinates with them. */
interface ChartLink {
  readonly id: string;
  readonly d: string;
  /** The middle of the dot at the second manager. */
  readonly dot: { readonly x: number; readonly y: number };
  /** The corners of the arrow at the box of the person. */
  readonly arrow: string;
}

/** People who left are never on the chart. */
const STATUSES: readonly EmployeeStatus[] = ['active', 'on_leave'];
const CONTRACTS: readonly ContractType[] = ['LABOUR', 'STAFF'];

/** The organisation chart of the project picked in the top bar (/org-chart, org-chart.chart.view). */
@Component({
  selector: 'app-org-chart-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(window:resize)': 'windowResized()' },
  imports: [
    ChartNodeBox,
    HasPermissionDirective,
    HelpButton,
    MatAutocompleteModule,
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressBarModule,
    MatSelectModule,
    MatTooltipModule,
    PersonPhoto,
    RouterLink,
    SelectSearch,
  ],
  providers: [ChartView],
  templateUrl: './org-chart.page.html',
  styleUrl: './org-chart.page.scss',
})
export class OrgChartPage {
  private readonly gateway = inject(OrgChartGateway);
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(Toast);
  private readonly context = inject(ProjectContextService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  protected readonly view = inject(ChartView);

  protected readonly label = projectLabel;
  protected readonly projectId = this.context.selectedId;
  protected readonly projects = toSignal(
    this.gateway.projects().pipe(catchError(() => of<readonly Project[]>([]))),
  );

  protected readonly chart = signal<OrgChart | null>(null);
  /** The standard structure, asked for when there is no chart of posts to draw. */
  private readonly structure = signal<readonly StructureBox[] | null>(null);
  /**
   * What stands in place of a chart: 'company' = no project is chosen, so the standard structure
   * of the company; 'sample' = the project has no post yet, so the same structure as a sample.
   */
  protected readonly sketch = computed<'company' | 'sample' | null>(() =>
    !this.projectId() ? 'company' : this.chart()?.members.length === 0 ? 'sample' : null,
  );
  protected readonly outline = computed(() => {
    const boxes = this.structure();
    const sketch = this.sketch();
    return boxes && sketch ? structureChart(boxes, sketch === 'sample') : null;
  });
  /** Designations of this project's own people that the structure has no place for. */
  protected readonly unplaced = computed(() =>
    this.sketch() === 'sample' ? (this.outline()?.loose ?? []).filter((b) => b.people > 0) : [],
  );
  /** Without a project the designations that have no line yet are listed beside the drawing. */
  protected readonly looseListed = computed(
    () => this.sketch() === 'company' && (this.outline()?.loose.length ?? 0) > 0,
  );
  protected readonly seesStructure = computed(() =>
    this.auth.canCompanyWide('org-chart.designations.view'),
  );
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  private request?: Subscription;
  private photoRequest?: Subscription;

  /** The package chosen above the chart; null = all packages. */
  protected readonly pack = signal<string | null>(null);
  protected readonly tower = signal<string | null>(null);
  protected readonly zoom = signal(1);
  protected readonly percent = computed(() => Math.round(this.zoom() * 100));
  protected readonly search = signal('');
  protected readonly selected = signal<ReadonlySet<string>>(new Set());

  /** The list of people without a place; hidden, the chart gets its width. */
  protected readonly listOpen = signal(true);
  protected readonly canEdit = computed(() => {
    const id = this.projectId();
    return !!id && this.auth.can('org-chart.chart.edit', id);
  });

  // The filters count for the chart and for the list of people without a place.
  protected readonly filters = signal(NO_CHART_FILTERS);
  protected readonly filtering = computed(() => hasChartFilters(this.filters()));
  protected readonly statuses = STATUSES;
  protected readonly statusLabels = STATUS_LABELS;
  protected readonly contracts = CONTRACTS;
  protected readonly contractLabels = CONTRACT_LABELS;
  /** Only positions that somebody here has. */
  protected readonly positions = computed(() => {
    const chart = this.chart();
    const titles = [...(chart?.members ?? []), ...(chart?.waiting ?? [])].map(
      (x) => x.person?.position?.title,
    );
    return [...new Set(titles.filter((t) => t !== undefined))].sort((a, b) => a.localeCompare(b));
  });

  protected readonly tree = computed(() => {
    const outline = this.outline();
    if (outline)
      return buildTree(outline.chart, null, NO_CHART_FILTERS, {
        perRow: partsPerRow(this.room()),
      });
    const chart = this.chart();
    return chart
      ? buildTree(chart, { package: this.pack(), tower: this.tower() }, this.filters())
      : [];
  });
  private readonly filtered = computed(() =>
    (this.chart()?.members ?? []).filter((m) => matchesFilters(m.person, this.filters())),
  );
  /** The boxes of the package that is chosen; of all of them when none is. */
  private readonly inPackage = computed(() => {
    const pack = this.pack();
    return (this.chart()?.members ?? []).filter((m) => !pack || m.package === pack);
  });
  private readonly everybody = computed(() => countPeople(this.inPackage()));
  private readonly counts = computed(() =>
    countPeople(this.inPackage().filter((m) => matchesFilters(m.person, this.filters()))),
  );
  /**
   * The buttons of the packages, above those of the towers: all packages, then each package with
   * posts or still in use. Empty for a project without packages.
   */
  protected readonly packages = computed(() => {
    const none = { people: 0, onLeave: 0, vacant: 0 };
    const counts = countPeople(this.filtered(), 'package');
    const used = countPeople(this.chart()?.members ?? [], 'package');
    const packages = (this.chart()?.packages ?? [])
      .map((p) => ({ ...p, ...(counts.get(p.id) ?? none) }))
      .filter((p) => p.is_active || used.has(p.id));
    if (packages.length === 0) return [];
    return [{ id: null, name: 'All packages', ...(counts.get(null) ?? none) }, ...packages];
  });
  /** There are people here, but the filters hide all of them. */
  protected readonly allHidden = computed(
    () => this.tree().length === 0 && this.everybody().has(this.tower()),
  );
  /**
   * The buttons above the chart: the whole project, then each tower with people or still in use.
   * With a package chosen: the whole package, then its towers.
   */
  protected readonly towers = computed(() => {
    const none = { people: 0, onLeave: 0, vacant: 0 };
    const pack = this.pack();
    const towers = (this.chart()?.towers ?? [])
      .filter((t) => !pack || t.package === pack)
      .map((t) => ({ ...t, ...(this.counts().get(t.id) ?? none) }))
      .filter((t) => t.is_active || this.everybody().has(t.id));
    const whole = pack ? 'Whole package' : 'Whole project';
    const all = { id: null, name: towers.length > 0 ? 'All towers' : whole };
    return [{ ...all, ...(this.counts().get(null) ?? none) }, ...towers];
  });
  protected readonly matches = computed(() => {
    const text = this.search().trim();
    if (text.length < 2) return [];
    return (this.chart()?.members ?? [])
      .filter((m) =>
        matchesSearch(
          m.person ? `${m.person.full_name} ${m.person.employee_no}` : (m.post ?? ''),
          text,
        ),
      )
      .slice(0, 20);
  });
  protected readonly waiting = computed(() =>
    (this.chart()?.waiting ?? []).filter((w) => matchesFilters(w.person, this.filters())),
  );
  /** "99", or "12 of 99" with filters. */
  protected readonly waitingCount = computed(() => {
    const all = this.chart()?.waiting.length ?? 0;
    return this.filtering() ? `${this.waiting().length} of ${all}` : `${all}`;
  });

  private readonly canvas = viewChild<ElementRef<HTMLElement>>('canvas');
  private readonly drawing = viewChild<ElementRef<HTMLElement>>('drawing');
  private readonly ruler = viewChild<ElementRef<HTMLElement>>('ruler');

  protected readonly name = boxName;
  protected readonly office = worksInOffice;
  /** What follows the mouse while something is dragged. */
  protected readonly ghost = signal<{ label: string; x: number; y: number } | null>(null);
  private exactZoom = 1;
  /** The dashed lines, measured on the drawing after it is on the screen. */
  protected readonly links = signal<readonly ChartLink[]>([], {
    equal: (a, b) => a.length === b.length && a.every((l, i) => l.d === b[i].d),
  });
  private readonly resized = signal(0);
  /** The width of the canvas: the standard structure is laid out to fit it. */
  private readonly room = signal(0);

  constructor() {
    afterRenderEffect({
      read: () => {
        // Whatever moves a box moves its lines.
        this.tree();
        this.view.closed();
        this.listOpen();
        this.resized();
        this.links.set(this.measureLinks(this.zoom()));
      },
    });
    // The chart stands in the middle of its space, so its boxes move whenever that space
    // changes: the window, the list beside it, a scrollbar, a font that arrives late.
    effect((done) => {
      const watched = [this.canvas(), this.drawing()].flatMap((e) => e?.nativeElement ?? []);
      if (watched.length === 0 || typeof ResizeObserver === 'undefined') return;
      const watcher = new ResizeObserver(() => this.resized.update((n) => n + 1));
      watched.forEach((element) => watcher.observe(element));
      done(() => watcher.disconnect());
    });
    toObservable(this.projectId)
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        this.chart.set(null);
        this.structure.set(null);
        this.pack.set(null);
        this.tower.set(null);
        this.filters.set(NO_CHART_FILTERS);
        this.search.set('');
        this.selected.set(new Set());
        this.view.closed.set(new Set());
        this.view.photos.set({});
        this.load(true);
      });
    this.view.clicked.pipe(takeUntilDestroyed()).subscribe((m) => this.openMember(m));
    this.destroyRef.onDestroy(() => {
      this.request?.unsubscribe();
      this.photoRequest?.unsubscribe();
    });
  }

  protected pickProject(id: string): void {
    this.context.select(id);
  }

  /** The towers shown are those of the package, so the tower that was chosen goes. */
  protected pickPackage(id: string | null): void {
    this.pack.set(id);
    this.tower.set(null);
    this.afterDrawing(() => this.fit(READABLE));
  }

  protected pickTower(id: string | null): void {
    this.tower.set(id);
    this.afterDrawing(() => this.fit(READABLE));
  }

  protected setFilters(change: Partial<ChartFilters>): void {
    this.filters.update((f) => ({ ...f, ...change }));
    // Nobody who is hidden now may be placed with the others.
    const listed = new Set(this.waiting().map((w) => w.person?.id));
    this.selected.update((ids) => new Set([...ids].filter((id) => listed.has(id))));
    // A closed team would hide people who match.
    this.view.closed.set(new Set());
    this.afterDrawing(() => this.fit(READABLE));
  }

  protected clearFilters(): void {
    this.setFilters(NO_CHART_FILTERS);
  }

  // --- moving around ---

  protected zoomBy(step: number): void {
    this.setZoom(this.zoom() + step);
  }

  /** The whole width on the screen, but not smaller than `smallest`: then the user scrolls. */
  protected fit(smallest = MIN_ZOOM): void {
    const canvas = this.canvas()?.nativeElement;
    const drawing = this.drawing()?.nativeElement;
    if (!canvas || !drawing) return;
    // The drawing is never narrower than the canvas, so measure the boxes in it.
    const edges = Array.from(drawing.querySelectorAll(':scope > app-chart-node'), (c) =>
      c.getBoundingClientRect(),
    );
    const width =
      (Math.max(...edges.map((e) => e.right)) - Math.min(...edges.map((e) => e.left))) /
        this.zoom() +
      SIDE_SPACE;
    this.setZoom(width > 0 ? Math.max(smallest, Math.min(1, canvas.clientWidth / width)) : 1);
    this.afterDrawing(() => {
      canvas.scrollLeft = (canvas.scrollWidth - canvas.clientWidth) / 2;
      canvas.scrollTop = 0;
    });
  }

  private setZoom(value: number): void {
    this.zoom.set(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.floor(value * 100) / 100)));
  }

  /** The wheel makes the chart bigger or smaller; the spot under the mouse stays where it is. */
  protected wheel(e: WheelEvent): void {
    const canvas = this.canvas()?.nativeElement;
    if (!canvas || e.deltaY === 0) return;
    e.preventDefault(); // the page must not scroll or zoom itself
    const before = this.zoom();
    // The zoom is kept in whole percent; a touchpad sends many small steps, which must add up.
    if (Math.abs(this.exactZoom - before) > 0.011) this.exactZoom = before;
    const turn = Math.max(-240, Math.min(240, e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY));
    this.exactZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, this.exactZoom * Math.exp(-turn / 700)));
    const after = Math.round(this.exactZoom * 100) / 100;
    if (after === before) return;
    // A small chart stands in the middle of the page, so measure from the chart, not the page.
    const chart = this.drawing()?.nativeElement.querySelector(':scope > app-chart-node');
    const from = chart?.getBoundingClientRect();
    this.zoom.set(after);
    if (!chart || !from) return;
    const grown = after / before;
    this.afterDrawing(() => {
      const now = chart.getBoundingClientRect();
      canvas.scrollLeft += now.left + (e.clientX - from.left) * grown - e.clientX;
      canvas.scrollTop += now.top + (e.clientY - from.top) * grown - e.clientY;
    });
  }

  /** On the chart: a box is taken along to another box, the empty space is pulled. */
  protected press(start: PointerEvent): void {
    // A designation of the standard structure is no post: nothing can be taken along.
    const box =
      !this.sketch() && (start.target as Element).closest('.box .person')?.closest('.box');
    const member = box && this.chart()?.members.find((m) => boxId(m.id) === box.id);
    if (member) this.grabBox(start, member);
    else this.pull(start);
  }

  private grabBox(start: PointerEvent, member: ChartMember): void {
    const chart = this.chart();
    if (!chart) return;
    const banned = new Set(teamOf(chart.members, member.id));
    if (member.reports_to) banned.add(member.reports_to);
    this.grab(start, {
      what: { people: member.person ? [member.person] : [], member },
      label: boxName(member),
      banned,
    });
  }

  /** From Not placed yet: the one under the mouse, or everybody ticked when they are one of them. */
  protected grabWaiting(start: PointerEvent, waiting: WaitingPerson): void {
    const ticked = this.waiting().filter((w) => w.person && this.selected().has(w.person.id));
    const many = ticked.length > 1 && ticked.includes(waiting);
    this.grab(start, {
      what: many
        ? { people: ticked.flatMap((w) => w.person ?? []), member: null }
        : this.placing(waiting),
      label: many ? `${ticked.length} people` : boxName(waiting),
      banned: new Set(),
    });
  }

  /**
   * Follows the mouse with what is held, marks the box under it, and on release
   * opens the popup with that box as the manager: nothing is saved by the drop alone.
   */
  private grab(start: PointerEvent, drag: Drag): void {
    if (!this.canEdit() || start.pointerType === 'touch' || start.button !== 0) return;
    const boxUnder = (e: PointerEvent): ChartMember | null => {
      const id = document.elementFromPoint(e.clientX, e.clientY)?.closest('.box')?.id;
      const member = id ? this.chart()?.members.find((m) => boxId(m.id) === id) : undefined;
      return member && !drag.banned.has(member.id) ? member : null;
    };
    let moved = false;
    let last: PointerEvent | null = null;
    // Held still near an edge, the chart keeps moving, and the box under the mouse changes.
    const along = setInterval(() => {
      if (last && this.moveAlong(last)) this.view.dropAt.set(boxUnder(last)?.id ?? null);
    }, 40);
    const move = (e: PointerEvent) => {
      const far = Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) >= DRAG_START;
      if (!moved && !far) return;
      if (!moved) {
        moved = true;
        document.body.classList.add('chart-dragging');
        this.view.dragged.set(drag.what.member?.id ?? null);
      }
      last = e;
      this.ghost.set({ label: drag.label, x: e.clientX, y: e.clientY });
      this.view.dropAt.set(boxUnder(e)?.id ?? null);
    };
    const end = (target: ChartMember | null) => {
      clearInterval(along);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', drop);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', key);
      if (!moved) return; // a plain click: the popup of the box opens as always
      document.body.classList.remove('chart-dragging');
      this.ghost.set(null);
      this.view.dragged.set(null);
      this.view.dropAt.set(null);
      // The click that ends a drag must not open the popup of the box under the mouse.
      const swallow = (click: Event) => {
        click.stopPropagation();
        click.preventDefault();
      };
      window.addEventListener('click', swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener('click', swallow, { capture: true }));
      if (target) this.openPlace({ ...drag.what, under: target.id });
    };
    const drop = (e: PointerEvent) => end(moved ? boxUnder(e) : null);
    const cancel = () => end(null);
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') end(null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', drop);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', key);
  }

  /** Held near an edge of the chart, the drag scrolls it that way. Says whether it moved. */
  private moveAlong(e: PointerEvent): boolean {
    const canvas = this.canvas()?.nativeElement;
    if (!canvas) return false;
    const box = canvas.getBoundingClientRect();
    const inside =
      e.clientX > box.left &&
      e.clientX < box.right &&
      e.clientY > box.top &&
      e.clientY < box.bottom;
    if (!inside) return false;
    const from = { x: canvas.scrollLeft, y: canvas.scrollTop };
    if (e.clientX < box.left + DRAG_EDGE) canvas.scrollLeft -= 16;
    if (e.clientX > box.right - DRAG_EDGE) canvas.scrollLeft += 16;
    if (e.clientY < box.top + DRAG_EDGE) canvas.scrollTop -= 16;
    if (e.clientY > box.bottom - DRAG_EDGE) canvas.scrollTop += 16;
    return canvas.scrollLeft !== from.x || canvas.scrollTop !== from.y;
  }

  /** Pull the empty space to move the chart. Touch screens scroll by themselves. */
  private pull(start: PointerEvent): void {
    const canvas = this.canvas()?.nativeElement;
    if (!canvas || start.pointerType !== 'mouse' || start.button !== 0) return;
    if ((start.target as Element).closest('button')) return;
    const from = { x: canvas.scrollLeft + start.clientX, y: canvas.scrollTop + start.clientY };
    const move = (e: PointerEvent) => {
      canvas.scrollLeft = from.x - e.clientX;
      canvas.scrollTop = from.y - e.clientY;
    };
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
      canvas.classList.remove('pulled');
    };
    canvas.classList.add('pulled');
    start.preventDefault(); // no text gets selected on the way
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
  }

  protected closeAll(): void {
    this.view.closed.set(new Set(teamHeads(this.tree())));
    this.afterDrawing(() => this.fit(READABLE));
  }

  protected windowResized(): void {
    this.resized.update((n) => n + 1);
    this.measureRoom();
  }

  private measureRoom(): void {
    this.room.set(this.canvas()?.nativeElement.clientWidth ?? 0);
  }

  /** Where the dashed lines run: only between boxes that are on the screen. */
  private measureLinks(zoom: number): readonly ChartLink[] {
    const drawing = this.drawing()?.nativeElement;
    if (!drawing) return [];
    const wanted = (this.chart()?.members ?? []).filter((m) => m.coordinates_with);
    if (wanted.length === 0) return [];
    // The drawing is zoomed as a whole and its lines are drawn in its own size. How much a
    // browser has scaled what it reports is read off the ruler, not taken from the zoom:
    // browsers differ in what they report for a zoomed part of the page.
    const origin = (this.ruler()?.nativeElement ?? drawing).getBoundingClientRect();
    const scale = this.ruler() && origin.width > 0 ? origin.width / RULER : zoom;
    const boxes = new Map(
      Array.from(drawing.querySelectorAll('.box'), (box) => {
        const r = box.getBoundingClientRect();
        const edges = {
          left: (r.left - origin.left) / scale,
          right: (r.right - origin.left) / scale,
          top: (r.top - origin.top) / scale,
          bottom: (r.bottom - origin.top) / scale,
        };
        return [box.id, edges] as const;
      }),
    );
    return wanted.flatMap((m) => {
      const from = boxes.get(boxId(m.coordinates_with ?? ''));
      const to = boxes.get(boxId(m.id));
      if (!from || !to) return [];
      const others = [...boxes.values()].filter((b) => b !== from && b !== to);
      const d = linkPath(from, to, others);
      const ends = linkEnds(d);
      return ends ? [{ id: m.id, d, ...ends }] : [];
    });
  }

  protected openAll(): void {
    this.view.closed.set(new Set());
    this.afterDrawing(() => this.fit(READABLE));
  }

  /** Opens the parts around the box, scrolls to it and marks it. */
  protected show(member: ChartMember): void {
    if (!this.chart()) return;
    this.search.set('');
    if (this.pack() && this.pack() !== member.package) this.pack.set(null);
    if (this.tower() && this.tower() !== member.tower) this.tower.set(null);
    if (!matchesFilters(member.person, this.filters())) this.filters.set(NO_CHART_FILTERS);
    const above = pathTo(this.tree(), member.id) ?? [];
    this.view.closed.update((ids) => new Set([...ids].filter((id) => !above.includes(id))));
    if (this.zoom() < 0.8) this.zoom.set(0.8);
    this.view.found.set(member.id);
    this.afterDrawing(() =>
      document
        .getElementById(boxId(member.id))
        ?.scrollIntoView({ block: 'center', inline: 'center' }),
    );
  }

  // --- changing the chart ---

  protected openMember(member: ChartMember): void {
    if (member.designation) return;
    this.openPlace({ people: member.person ? [member.person] : [], member });
  }

  protected addPost(): void {
    this.openPlace({
      people: [],
      member: null,
      post: { id: null, post: null, post_name: null, position: null, was: null },
    });
  }

  protected toggle(id: string): void {
    this.selected.update((ids) => {
      const next = new Set(ids);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  protected placeOne(waiting: WaitingPerson): void {
    this.openPlace(this.placing(waiting));
  }

  /** Somebody without a place, or a vacant post whose manager left. */
  private placing(waiting: WaitingPerson): Placing {
    return {
      people: waiting.person ? [waiting.person] : [],
      member: null,
      ...(waiting.person ? {} : { post: waiting }),
      ...(waiting.was_under ? { before: waiting } : {}),
    };
  }

  protected placeSelected(): void {
    const chosen = this.waiting().filter((w) => w.person && this.selected().has(w.person.id));
    if (chosen.length === 1) this.placeOne(chosen[0]);
    else if (chosen.length > 1)
      this.openPlace({ people: chosen.flatMap((w) => w.person ?? []), member: null });
  }

  protected addFromElsewhere(): void {
    this.dialog
      .open<FindPersonDialog, string, ChartPerson>(FindPersonDialog, { data: this.projectId() })
      .afterClosed()
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe((person) => this.openPlace({ people: [person], member: null }));
  }

  /** How many posts each position has, filled and vacant. */
  protected openPosts(): void {
    const chart = this.chart();
    if (!chart) return;
    this.dialog.open<PostsDialog, PostsDialogData>(PostsDialog, {
      data: { chart, package: this.pack(), tower: this.tower(), canEdit: this.canEdit() },
    });
  }

  protected upload(): void {
    const chart = this.chart();
    if (!chart) return;
    this.dialog
      .open<ChartImportDialog, Project, ChartImport>(ChartImportDialog, { data: chart.project })
      .afterClosed()
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe((r) => {
        this.toast.success(`Chart saved: ${r.new} new, ${r.changed} changed.`);
        this.load(true);
      });
  }

  private openPlace(what: Placing & Pick<PlaceDialogData, 'under'>): void {
    const chart = this.chart();
    if (!chart) return;
    const names =
      what.people.length === 1
        ? what.people[0].full_name
        : what.people.length === 0
          ? 'Vacant post'
          : `${what.people.length} people`;
    this.dialog
      .open<PlaceDialog, PlaceDialogData, PlaceResult>(PlaceDialog, {
        data: { chart, canEdit: this.canEdit(), ...what },
      })
      .afterClosed()
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe((done) => {
        this.toast.success(
          done === 'saved'
            ? `${names} saved.`
            : done === 'filled'
              ? 'The post is not vacant any more.'
              : done === 'emptied'
                ? `${names} is out of the post. The post is vacant now.`
                : what.people.length === 0
                  ? 'The vacant post is removed from the chart.'
                  : `The post of ${names} is removed from the chart.`,
        );
        this.selected.set(new Set());
        this.load();
      });
  }

  // --- loading ---

  /** `fit`: a new drawing. After a small change the user stays where they are. */
  private load(fit = false): void {
    this.request?.unsubscribe();
    this.error.set(null);
    const project = this.projectId();
    this.loading.set(true);
    if (!project) {
      this.loadStructure(null);
      return;
    }
    this.request = this.gateway.chart(project).subscribe({
      next: (chart) => {
        this.chart.set(chart);
        this.loadPhotos(chart);
        if (chart.members.length === 0 && !this.structure()) {
          this.loadStructure(project);
          return;
        }
        this.loading.set(false);
        if (fit) this.afterDrawing(() => this.fit(READABLE));
      },
      error: (err: unknown) => {
        this.error.set(apiErrorMessage(err, 'Could not load the chart.'));
        this.loading.set(false);
      },
    });
  }

  /** The standard structure: for the whole company, or as a sample for a project without posts. */
  private loadStructure(project: string | null): void {
    this.request = this.gateway.structure(project).subscribe({
      next: (boxes) => {
        this.structure.set(boxes);
        this.loading.set(false);
        // The canvas is on the screen now: lay the structure out for its width, then show it.
        this.afterDrawing(() => {
          this.measureRoom();
          this.afterDrawing(() => this.fit(READABLE));
        });
      },
      error: (err: unknown) => {
        // A project still has its own page without the sample.
        if (!project)
          this.error.set(apiErrorMessage(err, 'Could not load the standard structure.'));
        this.loading.set(false);
      },
    });
  }

  /** After the chart, a few at a time: hundreds of photos must not hold it up. */
  private loadPhotos(chart: OrgChart): void {
    this.photoRequest?.unsubscribe();
    const have = this.view.photos();
    const ids = [...chart.members, ...chart.waiting]
      .flatMap((x) => x.person ?? [])
      .filter((p) => p.has_photo && !have[p.id])
      .map((p) => p.id);
    const parts: string[][] = [];
    for (let i = 0; i < ids.length; i += PHOTOS_AT_ONCE)
      parts.push(ids.slice(i, i + PHOTOS_AT_ONCE));
    this.photoRequest = from(parts)
      .pipe(
        // Without a photo the default drawing stays, so a failure needs no message.
        concatMap((part) =>
          this.gateway.photos(chart.project.id, part).pipe(catchError(() => EMPTY)),
        ),
      )
      .subscribe((photos) => this.view.photos.update((all) => ({ ...all, ...photos })));
  }

  private afterDrawing(then: () => void): void {
    afterNextRender({ read: then }, { injector: this.injector });
  }
}
