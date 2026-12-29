import { ContractType, EmployeeStatus } from '../../shared/employee/employee-status';
import { ChartMember, ChartPerson, OrgChart, SectionColour } from './org-chart.models';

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

export function matchesFilters(p: ChartPerson, f: ChartFilters): boolean {
  return (
    (!f.position.length || f.position.includes(p.position?.title ?? '')) &&
    (!f.status.length || f.status.includes(p.status)) &&
    (!f.contract.length || f.contract.includes(p.contract_type))
  );
}

/** A person with the team under them, ready to draw. */
export interface ChartNode {
  readonly member: ChartMember;
  readonly children: readonly ChartNode[];
  /** Does not match the filters: here only because somebody below does. */
  readonly aside: boolean;
  /** How many people are under this one, however deep; with filters only those who match. */
  readonly below: number;
  /** Levels below: 0 for somebody without a team. */
  readonly depth: number;
  /** The team in one column under the box; otherwise the parts below stand side by side. */
  readonly column: boolean;
  readonly parts: readonly ChartPart[];
}

/** A part of a team that stands together: columns of people, in a coloured block when it has a title. */
export interface ChartPart {
  readonly key: string;
  readonly title: string | null;
  readonly tone: SectionColour | 'night' | 'tower' | null;
  readonly people: number;
  /** People without a team share one column, so that a big team does not get endlessly wide. */
  readonly columns: readonly (readonly ChartNode[])[];
}

/** A foreman's team, and that of the engineer above, reads best as a list. */
const COLUMN_DEPTH = 2;

/**
 * The chart as trees, one for each person at the top. With a tower or filters:
 * only those people, and the managers above them so that the lines stay whole.
 */
export function buildTree(
  chart: OrgChart,
  tower: string | null,
  filters: ChartFilters = NO_CHART_FILTERS,
): readonly ChartNode[] {
  const byId = new Map(chart.members.map((m) => [m.id, m]));
  const wanted = chart.members.filter(
    (m) => (!tower || m.tower === tower) && matchesFilters(m.person, filters),
  );
  const shown = withManagers(wanted, byId);

  const teams = new Map<string | null, ChartMember[]>();
  for (const m of chart.members) {
    if (!shown.has(m.id)) continue;
    teams.set(m.reports_to, [...(teams.get(m.reports_to) ?? []), m]);
  }

  const build = (member: ChartMember): ChartNode => {
    const children = (teams.get(member.id) ?? []).map(build).sort(order);
    const depth = children.length ? 1 + Math.max(...children.map((c) => c.depth)) : 0;
    const column = depth <= COLUMN_DEPTH;
    return {
      member,
      children,
      aside: !matchesFilters(member.person, filters),
      below: countOf(children),
      depth,
      column,
      parts: partsOf(member, children, column, chart, tower !== null),
    };
  };
  return (teams.get(null) ?? []).map(build).sort(order);
}

/** People in each tower and how many of them are on leave; key null = everybody on the chart. */
export function countPeople(
  members: readonly ChartMember[],
): ReadonlyMap<string | null, { readonly people: number; readonly onLeave: number }> {
  const counts = new Map<string | null, { people: number; onLeave: number }>();
  for (const m of members) {
    for (const key of m.tower ? [null, m.tower] : [null]) {
      const c = counts.get(key) ?? { people: 0, onLeave: 0 };
      c.people++;
      if (m.person.status === 'on_leave') c.onLeave++;
      counts.set(key, c);
    }
  }
  return counts;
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

/** These people and everybody under them, without those who do not match the filters. */
function countOf(nodes: readonly ChartNode[]): number {
  return nodes.reduce((sum, n) => sum + (n.aside ? 0 : 1) + n.below, 0);
}

/** Big teams first, then by name. */
function order(a: ChartNode, b: ChartNode): number {
  return b.depth - a.depth || a.member.person.full_name.localeCompare(b.member.person.full_name);
}

/**
 * Splits a team into the blocks of the drawing. A block starts where the
 * night shift, a section or a tower starts: where it differs from the manager.
 */
function partsOf(
  manager: ChartMember,
  children: readonly ChartNode[],
  column: boolean,
  chart: OrgChart,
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
        people: countOf(nodes),
        columns: column ? [nodes] : [...teams.map((n) => [n]), ...(alone.length ? [alone] : [])],
      },
    ];
  };

  return [
    ...part('', null, null),
    ...chart.sections.flatMap((s) => part(`s:${s.id}`, s.name, s.colour)),
    ...chart.towers.flatMap((t) => part(`t:${t.id}`, t.name, 'tower')),
    ...part('night', 'Night shift', 'night'),
  ];
}
