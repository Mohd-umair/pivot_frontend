import { ChartMember, OrgChart, StructureBox } from './org-chart.models';

/** The standard structure in the shape of a chart, so that the page draws it like one. */
export interface StructureChart {
  readonly chart: Pick<OrgChart, 'members' | 'sections' | 'towers'>;
  /** Designations with no line to another one: they have no place on the drawing. */
  readonly loose: readonly StructureBox[];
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
    tower: null,
    section: null,
    shift: 'day',
    is_shared: false,
    designation: sample
      ? { line: b.people > 0 ? `${many(b.people, 'person', 'people')} here` : null, tags: [] }
      : {
          line: b.people > 0 ? many(b.people, 'person', 'people') : 'Nobody now',
          tags:
            b.posts === 0
              ? ['No posts']
              : [
                  many(b.posts, 'post', 'posts'),
                  b.vacant > 0 ? `${b.vacant} vacant` : 'All filled',
                ],
        },
  }));
  return {
    chart: { members, sections: [], towers: [] },
    loose: boxes.filter((b) => !drawn.includes(b)),
  };
}
