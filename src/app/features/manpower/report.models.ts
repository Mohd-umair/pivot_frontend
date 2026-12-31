import { Project } from '../../core/project/project.models';
import { TeamPerson } from './team.models';

/** Mirrors backend ManpowerReportController (ManpowerReport, AbsentList). */

/** People, and the hours of all of them together. */
export interface Sum {
  readonly people: number;
  readonly minutes: number;
}

export type Trade = 'carpenter' | 'steel_fixer' | 'scaffolder' | 'mason' | 'helper' | 'other';

/** The trade columns of the site form CC-LPR-TPL-003, in its order. */
export const TRADES: readonly { readonly key: Trade; readonly label: string }[] = [
  { key: 'carpenter', label: 'Carpenter' },
  { key: 'steel_fixer', label: 'Steel Fixer' },
  { key: 'scaffolder', label: 'Scaffolder' },
  { key: 'mason', label: 'Mason' },
  { key: 'helper', label: 'Helper' },
  { key: 'other', label: 'Other' },
];

export type TeamState = 'approved' | 'sent' | 'returned' | 'not_sent';

export interface ReportRow {
  /** null: people who are in no team. */
  readonly foreman: string | null;
  readonly status: TeamState | null;
  /** null: our own people. */
  readonly supplier: string | null;
  readonly zone: string | null;
  readonly category: string | null;
  readonly trades: Readonly<Record<Trade, Sum>>;
  readonly total: Sum;
}

export interface OwnAndSupplier {
  readonly own: Sum;
  readonly supplier: Sum;
}

export interface ManpowerReport extends OwnAndSupplier {
  readonly rows: readonly ReportRow[];
  readonly categories: readonly (OwnAndSupplier & { readonly category: string | null })[];
  /** Empty when no work area of the project is part of a package. null: an area in no package, or no team. */
  readonly packages?: readonly (OwnAndSupplier & { readonly package: string | null })[];
  readonly trades: Readonly<Record<Trade, Sum>>;
  readonly teams: Readonly<Record<TeamState, number>>;
  /** Who is not in the numbers. */
  readonly left_out: {
    readonly staff: number;
    readonly unknown: number;
    readonly no_punch: number;
    readonly no_project: number;
  };
  /** Counted without hours: the out punch is missing. */
  readonly no_hours: number;
  /** Days of the month up to the chosen one. */
  readonly month: readonly (OwnAndSupplier & { readonly date: string })[];
}

export interface AbsentList {
  readonly people: readonly (TeamPerson & { readonly reason: string | null })[];
  readonly on_leave: number;
  /** Worked at another project. */
  readonly elsewhere: number;
  /** Everyone with attendance here; 0 when nothing arrived from the machines. */
  readonly present: number;
  readonly confirmation: {
    readonly by: string | null;
    readonly at: string;
    readonly people: number;
    readonly added: readonly string[];
    readonly removed: readonly string[];
  } | null;
}

export interface ReportOptions {
  readonly projects: readonly Project[];
}

export function addSums(sums: readonly Sum[]): Sum {
  return sums.reduce((a, b) => ({ people: a.people + b.people, minutes: a.minutes + b.minutes }), {
    people: 0,
    minutes: 0,
  });
}

/** 1290 minutes = "21.5 h". */
export function hoursText(minutes: number): string {
  return `${(minutes / 60).toLocaleString('en', { maximumFractionDigits: 1 })} h`;
}
