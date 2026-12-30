import { Need, RequirementRow } from './org-chart.models';

/** What was typed in the Needed column, by the id of the designation. null = the box is empty or no whole number. */
export type Typed = Readonly<Record<string, number | null>>;

/** The number in the Needed box of a row: what was typed, else the posts the chart has. */
export function needOf(row: RequirementRow, typed: Typed): number | null {
  return row.id in typed ? typed[row.id] : row.posts;
}

/** Why the number of a row cannot be saved, in words for the user; null when it can. */
export function problemOf(row: RequirementRow, typed: Typed, most: number): string | null {
  const need = needOf(row, typed);
  if (need === null || !Number.isInteger(need) || need < 0) return 'Type a whole number.';
  if (need > most) return `${most} at most.`;
  // A post with a person in it is never taken off the chart.
  if (need < row.filled) return `${row.filled} ${row.filled === 1 ? 'is' : 'are'} filled.`;
  return null;
}

/** The rows whose number is not the number of posts any more: only these are saved. */
export function changesOf(rows: readonly RequirementRow[], typed: Typed): Need[] {
  return rows.flatMap((row) => {
    const need = needOf(row, typed);
    return need === null || need === row.posts ? [] : [{ position: row.id, count: need }];
  });
}

export interface RequirementSum {
  /** Posts the project needs in all, as typed. */
  readonly needed: number;
  /** Vacant posts a save adds, and vacant posts it takes off. */
  readonly add: number;
  readonly takeOff: number;
}

export function sumOf(rows: readonly RequirementRow[], typed: Typed): RequirementSum {
  let needed = 0;
  let add = 0;
  let takeOff = 0;
  for (const row of rows) {
    const need = needOf(row, typed) ?? row.posts;
    needed += need;
    add += Math.max(0, need - row.posts);
    takeOff += Math.max(0, row.posts - need);
  }
  return { needed, add, takeOff };
}

/** "3 posts", "1 post". */
export function posts(n: number, word = 'post'): string {
  return `${n} ${n === 1 ? word : `${word}s`}`;
}
