import { Project } from '../../core/project/project.models';

/** Mirrors backend SupplierTimesheetController (SupplierTimesheets). */

/** Days and hours of a month. */
export interface MonthSide {
  readonly days: number;
  readonly minutes: number;
}

export type DifferenceKind = 'no_punch' | 'not_in_timesheet' | 'no_out' | 'more_hours';

export const DIFFERENCES: Readonly<Record<DifferenceKind, string>> = {
  no_punch: 'No punch',
  not_in_timesheet: 'Not in the timesheet',
  no_out: 'Out punch missing',
  more_hours: 'More hours than the punches',
};

export interface Difference {
  /** Day of the month. */
  readonly day: number;
  readonly kind: DifferenceKind;
  readonly theirs: number | null;
  readonly ours: number | null;
  /** No punch here, but at this project. */
  readonly elsewhere: string | null;
}

export interface TimesheetWorker {
  readonly punch_no: string;
  readonly name: string;
  readonly trade: string | null;
  /** Something odd about the number, such as one we do not know. */
  readonly note: string | null;
  readonly theirs: MonthSide;
  readonly ours: MonthSide;
  readonly differences: readonly Difference[];
  readonly settled: {
    readonly reason: string;
    readonly by: string | null;
    readonly at: string;
  } | null;
}

export interface SupplierSummary {
  readonly id: string;
  readonly supplier: string;
  readonly timesheet: {
    readonly file: string;
    readonly by: string | null;
    readonly at: string;
  } | null;
  readonly workers: number;
  readonly theirs: MonthSide;
  readonly ours: MonthSide;
  /** Workers with a difference nobody settled. */
  readonly open: number;
  readonly settled: number;
}

export interface SupplierMonth extends SupplierSummary {
  readonly people: readonly TimesheetWorker[];
}

export interface TimesheetMonth {
  /** The month is confirmed: nothing can be changed. */
  readonly closed: boolean;
  readonly suppliers: readonly SupplierMonth[];
}

export interface TimesheetImport {
  readonly saved: boolean;
  readonly workers: number;
  readonly man_days: number;
  readonly minutes: number;
  readonly differences: number;
  /** There is a timesheet for this supplier and month already. */
  readonly replaces: boolean;
  readonly problems: readonly { readonly row: number; readonly message: string }[];
  readonly problem_count: number;
}

export interface Supplier {
  readonly id: string;
  readonly name: string;
}

export interface TimesheetOptions {
  readonly projects: readonly Project[];
  /** Ids of the projects where the user may upload and settle. */
  readonly change: readonly string[];
  readonly suppliers: readonly Supplier[];
}
