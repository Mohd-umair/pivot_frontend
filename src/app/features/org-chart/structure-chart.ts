import { ChartMember, OrgChart, StructureBox } from './org-chart.models';

/** The standard structure in the shape of a chart, so that the page draws it like one. */
export interface StructureChart {
  readonly chart: Pick<OrgChart, 'members' | 'sections' | 'towers'>;
  /** Designations with no line to another one: they have no place on the drawing. */
  readonly loose: readonly StructureBox[];
}

/**
 * The colours of the parts of the structure, in the order they are given out. Neighbours differ;
 * with more parts than colours the list starts again.
 */
export const STRUCTURE_TONES = [
  'blue',
  'amber',
  'teal',
  'rose',
  'purple',
  'night',
  'slate',
] as const;
export type StructureTone = (typeof STRUCTURE_TONES)[number];

/**
 * A part of the structure is a designation that has others under it, right under the place
 * where the structure first splits, with everything below it: a department. The split is the
 * top designation, or the one further down when each one above has only one under it (a chief
 * executive above the director). Each part gets a colour of its own, by itself. The
 * designations above the split, and those under it that stand alone, keep the plain colour.
 *
 * @returns id of the designation => its colour
 */
function tonesOf(
  drawn: readonly StructureBox[],
  above: (b: StructureBox) => string | null,
): ReadonlyMap<string, StructureTone> {
  const under = new Map<string | null, StructureBox[]>();
  for (const b of drawn) under.set(above(b), [...(under.get(above(b)) ?? []), b]);
  const tones = new Map<string, StructureTone>();
  const paint = (b: StructureBox, tone: StructureTone): void => {
    if (tones.has(b.id)) return; // a circle should not exist; it must not hang the page
    tones.set(b.id, tone);
    for (const child of under.get(b.id) ?? []) paint(child, tone);
  };
  // The colours go out in the order of the drawing (the deepest part first, then by name),
  // so that two parts side by side never have the same one.
  const depth = (b: StructureBox, seen: ReadonlySet<string> = new Set()): number =>
    seen.has(b.id)
      ? 0
      : Math.max(0, ...(under.get(b.id) ?? []).map((c) => 1 + depth(c, new Set([...seen, b.id]))));
  const asDrawn = (list: readonly StructureBox[]): StructureBox[] =>
    [...list].sort((a, b) => depth(b) - depth(a) || a.title.localeCompare(b.title));
  // Down from the top while there is only one below: the same rule as the drawing's trunk.
  const split = (top: StructureBox): StructureBox => {
    const seen = new Set([top.id]);
    let at = top;
    for (;;) {
      const below = under.get(at.id) ?? [];
      if (below.length !== 1 || seen.has(below[0].id)) return at;
      at = below[0];
      seen.add(at.id);
    }
  };
  let next = 0;
  for (const top of asDrawn(under.get(null) ?? []))
    for (const head of asDrawn(under.get(split(top).id) ?? []))
      if (under.has(head.id)) paint(head, STRUCTURE_TONES[next++ % STRUCTURE_TONES.length]);
  return tones;
}

const many = (n: number, one: string, more: string): string => `${n} ${n === 1 ? one : more}`;

/**
 * Every designation with a line becomes a box under the designation it normally
 * works under. `sample`: for a project without posts, where only its own people count.
 */
export function structureChart(boxes: readonly StructureBox[], sample: boolean): StructureChart {
  const ids = new Set(boxes.map((b) => b.id));
  const above = (b: StructureBox): string | null => (b.under && ids.has(b.under) ? b.under : null);
  const heads = new Set(boxes.flatMap((b) => above(b) ?? []));
  const drawn = boxes.filter((b) => above(b) !== null || heads.has(b.id));
  const tones = tonesOf(drawn, above);
  const members = drawn.map((b): ChartMember => ({
    id: b.id,
    person: null,
    post: b.title,
    post_name: null,
    position: { id: b.id, title: b.title },
    was: null,
    reports_to: above(b),
    leads_with: null,
    coordinates_with: null,
    package: null,
    tower: null,
    section: null,
    shift: 'day',
    is_shared: false,
    designation: sample
      ? {
          line: b.people > 0 ? `${many(b.people, 'person', 'people')} here` : null,
          tags: [],
          tone: tones.get(b.id) ?? null,
        }
      : {
          line: b.people > 0 ? many(b.people, 'person', 'people') : 'Nobody now',
          tags:
            b.posts === 0
              ? ['No posts']
              : [
                  many(b.posts, 'post', 'posts'),
                  b.vacant > 0 ? `${b.vacant} vacant` : 'All filled',
                ],
          tone: tones.get(b.id) ?? null,
        },
  }));
  return {
    chart: { members, sections: [], towers: [] },
    loose: boxes.filter((b) => !drawn.includes(b)),
  };
}
