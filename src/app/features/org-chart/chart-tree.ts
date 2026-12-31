import { ContractType, EmployeeStatus } from '../../shared/employee/employee-status';
import {
  ChartMember,
  ChartPerson,
  OrgChart,
  SectionColour,
  WaitingPerson,
  boxName,
} from './org-chart.models';

/** What the user picked above the chart; an empty list = everybody. */
export interface ChartFilters {
  /** Titles, as the boxes show them. */
  readonly position: readonly string[];
  readonly status: readonly EmployeeStatus[];
  readonly contract: readonly ContractType[];
}

export const NO_CHART_FILTERS: ChartFilters = { position: [], status: [], contract: [] };

export function hasChartFilters(f: ChartFilters): boolean {
  return f.position.length + f.status.length + f.contract.length > 0;
}

/** A vacant post matches only while nothing is filtered. */
export function matchesFilters(p: ChartPerson | null, f: ChartFilters): boolean {
  if (!p) return !hasChartFilters(f);
  return (
    (!f.position.length || f.position.includes(p.position?.title ?? '')) &&
    (!f.status.length || f.status.includes(p.status)) &&
    (!f.contract.length || f.contract.includes(p.contract_type))
  );
}

/** A box with the team under it, ready to draw. */
export interface ChartNode {
  readonly member: ChartMember;
  /** Those who lead the team together with the member: they stand beside them. */
  readonly partners: readonly { readonly member: ChartMember; readonly aside: boolean }[];
  readonly children: readonly ChartNode[];
  /** Does not match the filters: here only because somebody below does. */
  readonly aside: boolean;
  /** How many boxes are under this one, however deep; with filters only those that match. */
  readonly below: number;
  /** Levels below: 0 for somebody without a team. */
  readonly depth: number;
  /** The team in one column under the box; otherwise the parts below stand side by side. */
  readonly column: boolean;
  readonly parts: readonly ChartPart[];
  /**
   * The parts in rows from top to bottom: people without a block, sections above
   * the towers, towers, sections below them, night shift. More than one row is
   * drawn as bands under each other.
   */
  readonly rows: readonly (readonly ChartPart[])[];
}

/** A part of a team that stands together: columns of people, in a coloured block when it has a title. */
export interface ChartPart {
  readonly key: string;
  readonly title: string | null;
  readonly tone: SectionColour | 'night' | 'tower' | null;
  /** The row it stands in, 0 at the top. */
  readonly row: number;
  readonly people: number;
  /** People without a team share one column, so that a big team does not get endlessly wide. */
  readonly columns: readonly (readonly ChartNode[])[];
}

/** A foreman's team, and that of the engineer above, reads best as a list. */
const COLUMN_DEPTH = 2;

/**
 * How the standard structure is drawn. A company has many departments side by side, far more
 * than a screen is wide, so its drawing is an outline: the designations at the top stand in
 * the middle, the parts under them stand in rows of at most `perRow`, and every part is one
 * list from top to bottom. The drawing is then as wide as the screen and grows downwards.
 */
export interface OutlineShape {
  readonly perRow: number;
}

/** The part of the project the chart shows: one package, one tower, or (both null) all of it. */
export interface ChartScope {
  readonly package: string | null;
  readonly tower: string | null;
}

/**
 * The chart as trees, one for each person at the top. With a package, a tower or
 * filters: only those people, and the managers above them so that the lines stay whole.
 *
 * @param where the id of a tower, a package and a tower together, or null for the whole project
 */
export function buildTree(
  chart: Pick<OrgChart, 'members' | 'sections' | 'towers'>,
  where: string | null | ChartScope,
  filters: ChartFilters = NO_CHART_FILTERS,
  outline?: OutlineShape,
): readonly ChartNode[] {
  const scope =
    typeof where === 'string' || where === null ? { package: null, tower: where } : where;
  const tower = scope.tower;
  const byId = new Map(chart.members.map((m) => [m.id, m]));
  const wanted = chart.members.filter(
    (m) =>
      (!tower || m.tower === tower) &&
      (!scope.package || m.package === scope.package) &&
      matchesFilters(m.person, filters),
  );
  const shown = withManagers(wanted, byId);

  // Who stands beside whom: both are shown and work under the same person.
  const beside = new Map<string, ChartMember[]>();
  const partners = new Set<string>();
  for (const m of chart.members) {
    const main = byId.get(m.leads_with ?? '');
    if (!main || main.id === m.id || main.leads_with || main.reports_to !== m.reports_to) continue;
    if (!shown.has(m.id) || !shown.has(main.id)) continue;
    beside.set(main.id, [...(beside.get(main.id) ?? []), m]);
    partners.add(m.id);
  }

  const teams = new Map<string | null, ChartMember[]>();
  for (const m of chart.members) {
    if (!shown.has(m.id) || partners.has(m.id)) continue;
    teams.set(m.reports_to, [...(teams.get(m.reports_to) ?? []), m]);
  }

  /** `trunk`, in an outline: at the top of the drawing, above the place where it splits. */
  const build = (member: ChartMember, trunk = false): ChartNode => {
    const heads = [member, ...(beside.get(member.id) ?? [])];
    // The team of all of them hangs under the group.
    const team = heads.flatMap((h) => teams.get(h.id) ?? []);
    // The trunk goes on down while there is only one below; where there are more, the parts start.
    const children = team.map((m) => build(m, trunk && team.length === 1)).sort(order);
    const depth = children.length ? 1 + Math.max(...children.map((c) => c.depth)) : 0;
    const split = !!outline && trunk && children.length > 1;
    const column = outline ? !trunk : heads.length === 1 && depth <= COLUMN_DEPTH;
    const parts = split
      ? inRows(children, outline.perRow)
      : partsOf(member, children, column, chart, tower !== null);
    return {
      member,
      partners: heads
        .slice(1)
        .map((p) => ({ member: p, aside: !matchesFilters(p.person, filters) }))
        .sort((a, b) => boxName(a.member).localeCompare(boxName(b.member))),
      children,
      aside: !matchesFilters(member.person, filters),
      below: countOf(children),
      depth,
      column,
      parts,
      rows: split
        ? parts.map((p) => [p])
        : column
          ? [parts]
          : [0, 1, 2, 3, 4]
              .map((row) => parts.filter((p) => p.row === row))
              .filter((r) => r.length),
    };
  };
  return (teams.get(null) ?? []).map((m) => build(m, !!outline)).sort(order);
}

export interface ChartCount {
  readonly people: number;
  readonly onLeave: number;
  /** Posts nobody holds; they are not people. */
  readonly vacant: number;
}

/**
 * People in each tower (or each package), how many of them are on leave, and the vacant posts;
 * key null = all of the members given.
 */
export function countPeople(
  members: readonly ChartMember[],
  by: 'tower' | 'package' = 'tower',
): ReadonlyMap<string | null, ChartCount> {
  const counts = new Map<string | null, { people: number; onLeave: number; vacant: number }>();
  for (const m of members) {
    for (const key of m[by] ? [null, m[by]] : [null]) {
      const c = counts.get(key) ?? { people: 0, onLeave: 0, vacant: 0 };
      if (!m.person) c.vacant++;
      else c.people++;
      if (m.person?.status === 'on_leave') c.onLeave++;
      counts.set(key, c);
    }
  }
  return counts;
}

/** One position, and how its posts stand. */
export interface PostCount {
  readonly title: string;
  /** Posts of this position on the chart. */
  readonly posts: number;
  readonly filled: number;
  readonly vacant: number;
  /** People of the project with this position who have no post yet. */
  readonly waiting: number;
  /** Vacant posts that nobody who waits here can take. */
  readonly toFind: number;
}

/** A post without a position and without a name of its own. */
export const NO_POSITION = 'No position';

/** The position a box counts under: that of the post, whoever is in it. */
export function positionOf(
  box: Pick<ChartMember, 'person' | 'post' | 'post_name' | 'position'>,
): string {
  return (
    box.position?.title ?? box.post_name ?? box.person?.position?.title ?? box.post ?? NO_POSITION
  );
}

/**
 * The posts of a chart by position: how many there are, how many are filled
 * and vacant, and how many people of the project with that position still wait
 * for a post. The positions with the most vacant posts come first.
 */
export function countPosts(
  members: readonly ChartMember[],
  waiting: readonly Pick<WaitingPerson, 'person'>[],
): readonly PostCount[] {
  const counts = new Map<string, { posts: number; filled: number; waiting: number }>();
  const at = (title: string) => {
    const c = counts.get(title) ?? { posts: 0, filled: 0, waiting: 0 };
    counts.set(title, c);
    return c;
  };
  for (const m of members) {
    const c = at(positionOf(m));
    c.posts++;
    if (m.person) c.filled++;
  }
  for (const w of waiting) {
    if (w.person) at(w.person.position?.title ?? NO_POSITION).waiting++;
  }
  return [...counts]
    .map(([title, c]) => {
      const vacant = c.posts - c.filled;
      return { title, ...c, vacant, toFind: Math.max(0, vacant - c.waiting) };
    })
    .sort((a, b) => b.vacant - a.vacant || a.title.localeCompare(b.title));
}

/** Where a box stands on the drawing. */
export interface BoxEdges {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

/** Room between a dashed line and the boxes it passes. */
const LINK_ROOM = 8;

/**
 * The dashed line from the box of a second manager to the box of the one who
 * coordinates with them: out of the side of the first box, up or down between
 * the boxes, and into the side of the second. Of all the ways between the
 * boxes it takes the one that crosses the fewest boxes, then the shortest;
 * it leaves and arrives on the right where it can, because the solid lines
 * of a list run on the left.
 */
export function linkPath(from: BoxEdges, to: BoxEdges, others: readonly BoxEdges[]): string {
  const [y1, y2] = [(from.top + from.bottom) / 2, (to.top + to.bottom) / 2];
  const hits = (b: BoxEdges, xa: number, xb: number, ya: number, yb: number): boolean =>
    b.left - 2 < Math.max(xa, xb) &&
    b.right + 2 > Math.min(xa, xb) &&
    b.top - 2 < Math.max(ya, yb) &&
    b.bottom + 2 > Math.min(ya, yb);
  const over = (x: number, b: BoxEdges): boolean => x > b.left - 2 && x < b.right + 2;

  let best = { cost: Infinity, d: '' };
  for (const b of [from, to, ...others]) {
    for (const x of [b.right + LINK_ROOM, b.left - 2 * LINK_ROOM]) {
      if (over(x, from) || over(x, to)) continue;
      const out = x > from.right ? from.right : from.left;
      const into = x > to.right ? to.right : to.left;
      const crossed =
        others.filter(
          (o) => hits(o, out, x, y1, y1) || hits(o, x, x, y1, y2) || hits(o, x, into, y2, y2),
        ).length +
        (hits(to, out, x, y1, y1) ? 1 : 0) +
        (hits(from, x, into, y2, y2) ? 1 : 0);
      const cost =
        crossed * 100_000 +
        Math.abs(x - out) +
        Math.abs(y2 - y1) +
        Math.abs(x - into) +
        (out === from.left ? 40 : 0) +
        (into === to.left ? 40 : 0);
      if (cost < best.cost) best = { cost, d: `M${out} ${y1}H${x}V${y2}H${into}` };
    }
  }
  return best.d;
}

/** Length and half the width of the arrow at the end of a dashed line. */
const ARROW = { long: 12, short: 8, half: 6 };

/**
 * The two ends of a line of linkPath: the middle of the dot where it starts, and the
 * corners of the arrow where it arrives (its point touches the box). They are drawn as
 * shapes of their own, in the same numbers as the line: an SVG marker is placed by the
 * browser, and some browsers place it wrongly on a zoomed drawing.
 */
export function linkEnds(d: string): { dot: { x: number; y: number }; arrow: string } | null {
  const numbers = (d.match(/-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/gi) ?? []).map(Number);
  if (numbers.length !== 5) return null;
  const [out, y1, x, y2, into] = numbers;
  // No longer than the last piece of the line, so that it does not stand out behind the bend.
  const long = Math.max(ARROW.short, Math.min(ARROW.long, Math.abs(into - x)));
  const back = into > x ? into - long : into + long;
  return {
    dot: { x: out, y: y1 },
    arrow: `${into},${y2} ${back},${y2 - ARROW.half} ${back},${y2 + ARROW.half}`,
  };
}

/** Everybody above a member, the closest first. */
export function managersOf(members: readonly ChartMember[], id: string): readonly ChartMember[] {
  const byId = new Map(members.map((m) => [m.id, m]));
  const found: ChartMember[] = [];
  let up = byId.get(byId.get(id)?.reports_to ?? '');
  while (up && !found.includes(up)) {
    found.push(up);
    up = byId.get(up.reports_to ?? '');
  }
  return found;
}

/**
 * The boxes whose team must be open for this one to be seen, from the top down.
 * Somebody who leads together with another stands in the box group of that one.
 */
export function pathTo(nodes: readonly ChartNode[], id: string): readonly string[] | null {
  for (const n of nodes) {
    if (n.member.id === id || n.partners.some((p) => p.member.id === id)) return [];
    const below = pathTo(n.children, id);
    if (below) return [n.member.id, ...below];
  }
  return null;
}

/** Every box with a team under it, but not those at the top: what "Close all" closes. */
export function teamHeads(nodes: readonly ChartNode[], top = true): readonly string[] {
  return nodes.flatMap((n) => [
    ...(top || n.children.length === 0 ? [] : [n.member.id]),
    ...teamHeads(n.children, false),
  ]);
}

/** Ids of the member and everybody under them: nobody of these can be their manager. */
export function teamOf(members: readonly ChartMember[], id: string): ReadonlySet<string> {
  const team = new Set([id]);
  // Members are not in any order, so go round until nobody is added.
  for (let before = 0; before !== team.size;) {
    before = team.size;
    for (const m of members) if (m.reports_to && team.has(m.reports_to)) team.add(m.id);
  }
  return team;
}

function withManagers(
  wanted: readonly ChartMember[],
  byId: ReadonlyMap<string, ChartMember>,
): ReadonlySet<string> {
  const shown = new Set<string>();
  for (const m of wanted) {
    let up: ChartMember | undefined = m;
    while (up && !shown.has(up.id)) {
      shown.add(up.id);
      up = byId.get(up.reports_to ?? '');
    }
  }
  return shown;
}

/** These boxes and everything under them, without those that do not match the filters. */
function countOf(nodes: readonly ChartNode[]): number {
  const beside = (n: ChartNode) => n.partners.filter((p) => !p.aside).length;
  return nodes.reduce((sum, n) => sum + (n.aside ? 0 : 1) + beside(n) + n.below, 0);
}

/** Big teams first, then by name. */
function order(a: ChartNode, b: ChartNode): number {
  return b.depth - a.depth || boxName(a.member).localeCompare(boxName(b.member));
}

/**
 * The parts of an outline in rows of about the same length, as few rows as `perRow` allows:
 * eleven parts with room for five become 4 + 4 + 3. Those without anybody under them
 * share one list, the last part.
 */
function inRows(children: readonly ChartNode[], perRow: number): readonly ChartPart[] {
  const alone = children.filter((n) => n.depth === 0);
  const columns = [
    ...children.filter((n) => n.depth > 0).map((n) => [n]),
    ...(alone.length ? [alone] : []),
  ];
  const rows = Math.ceil(columns.length / Math.max(1, perRow));
  const each = Math.floor(columns.length / rows);
  const longer = columns.length % rows; // the first rows have one more
  return Array.from({ length: rows }, (_, row) => {
    const from = row * each + Math.min(row, longer);
    const mine = columns.slice(from, from + each + (row < longer ? 1 : 0));
    return {
      key: `row:${row}`,
      title: null,
      tone: null,
      row,
      people: countOf(mine.flat()),
      columns: mine,
    };
  });
}

/**
 * Splits a team into the blocks of the drawing. A block starts where the
 * night shift, a section or a tower starts: where it differs from the manager.
 */
function partsOf(
  manager: ChartMember,
  children: readonly ChartNode[],
  column: boolean,
  chart: Pick<OrgChart, 'members' | 'sections' | 'towers'>,
  oneTower: boolean,
): readonly ChartPart[] {
  const groups = new Map<string, ChartNode[]>();
  for (const child of children) {
    const m = child.member;
    let key = '';
    if (m.shift === 'night' && manager.shift !== 'night') key = 'night';
    else if (m.section && m.section !== manager.section) key = `s:${m.section}`;
    else if (!oneTower && m.tower && m.tower !== manager.tower) key = `t:${m.tower}`;
    groups.set(key, [...(groups.get(key) ?? []), child]);
  }

  const part = (
    key: string,
    title: string | null,
    tone: ChartPart['tone'],
    row: number,
  ): readonly ChartPart[] => {
    const nodes = groups.get(key);
    if (!nodes) return [];
    const alone = nodes.filter((n) => n.depth === 0);
    const teams = nodes.filter((n) => n.depth > 0);
    return [
      {
        key,
        title,
        tone,
        row,
        people: countOf(nodes),
        columns: column ? [nodes] : [...teams.map((n) => [n]), ...(alone.length ? [alone] : [])],
      },
    ];
  };

  return [
    ...part('', null, null, 0),
    ...chart.sections.flatMap((s) =>
      part(`s:${s.id}`, s.name, s.colour, s.row === 'below' ? 3 : 1),
    ),
    ...chart.towers.flatMap((t) => part(`t:${t.id}`, t.name, 'tower', 2)),
    ...part('night', 'Night shift', 'night', 4),
  ];
}
