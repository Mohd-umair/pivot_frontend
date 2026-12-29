import { formatDate } from '@angular/common';

import { Project } from '../../core/project/project.models';
import { OwnAndSupplier } from './report.models';
import { SupplierSummary } from './timesheet.models';

/** Mirrors backend ManpowerMonthController (MonthRecord). */

export interface MonthOpen {
  readonly teams_sent: number;
  readonly teams_returned: number;
  readonly teams_not_sent: number;
  readonly no_hours: number;
  readonly no_team: number;
  /** Names of suppliers without a timesheet. */
  readonly no_timesheet: readonly string[];
  /** Workers who differ from a timesheet; these must be settled before the month is confirmed. */
  readonly differences: number;
}

export interface MonthRecord extends OwnAndSupplier {
  readonly days: readonly (OwnAndSupplier & { readonly date: string })[];
  readonly suppliers: readonly SupplierSummary[];
  readonly open: MonthOpen;
  /** The month has ended. */
  readonly over: boolean;
  /** null: open. Otherwise the numbers are those that were confirmed. */
  readonly confirmation: {
    readonly by: string | null;
    readonly at: string;
    readonly note: string | null;
    /** The numbers of today when they are not the confirmed ones any more. */
    readonly now: OwnAndSupplier | null;
  } | null;
  readonly reopened: readonly {
    readonly confirmed_by: string | null;
    readonly confirmed_at: string;
    readonly by: string | null;
    readonly at: string;
    readonly reason: string;
  }[];
}

export interface MonthOptions {
  readonly projects: readonly Project[];
  /** Ids of the projects whose months the user may confirm. */
  readonly confirm: readonly string[];
}

/** "2026-12" = "December 2026". */
export function monthName(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return formatDate(new Date(y, m - 1, 1), 'MMMM yyyy', 'en-US');
}

/** This month and the 12 before it, newest first, as YYYY-MM. */
export function lastMonths(today: string): readonly string[] {
  const [y, m] = today.split('-').map(Number);
  return Array.from({ length: 13 }, (_, i) =>
    new Date(Date.UTC(y, m - 1 - i, 1)).toISOString().slice(0, 7),
  );
}
