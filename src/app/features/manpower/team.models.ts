import { Project } from '../../core/project/project.models';

/** Mirrors backend TeamController ("My team", manpower.team). */

export interface TeamOptions {
  readonly projects: readonly Project[];
  readonly categories: readonly { readonly id: string; readonly name: string }[];
}

export interface TeamPerson {
  readonly punch_no: string;
  readonly name: string;
  readonly trade: string | null;
  /** Set for a worker of a labour supplier. */
  readonly supplier: string | null;
}

export interface TeamMember extends TeamPerson {
  /** null: chosen for this day, but no punch at the project. */
  readonly in_at: string | null;
  readonly zone: { readonly id: string; readonly name: string } | null;
  readonly category: string;
  /** Last day chosen (yyyy-mm-dd). */
  readonly until: string;
}

export interface SiteWorker extends TeamPerson {
  readonly in_at: string;
  /** Set when they are in another team on this day. */
  readonly foreman: { readonly name: string; readonly project: string } | null;
}

export interface TeamDay {
  readonly date: string;
  readonly can_change: boolean;
  /** null: not sent to the engineer yet. */
  readonly sent: {
    readonly status: 'sent' | 'approved' | 'returned';
    readonly at: string | null;
    readonly by: string | null;
    readonly note: string | null;
  } | null;
  /** Days the engineer sent back, newest first. */
  readonly returned: readonly string[];
  readonly team: readonly TeamMember[];
  /** Labour who punched at the project and are not in the team. */
  readonly others: readonly SiteWorker[];
  /** Punch numbers here that nobody knows the name of. */
  readonly unknown: number;
  readonly zones: readonly { readonly id: string; readonly name: string }[];
}

export interface TeamChoice {
  readonly project: string;
  readonly date: string;
  readonly until: string;
  readonly people: readonly string[];
  readonly zone: string | null;
  readonly category: string;
}

export interface TeamResult {
  readonly saved: number;
  /** People who are with another foreman on some or all of the days. */
  readonly taken: readonly {
    readonly punch_no: string;
    readonly name: string;
    readonly foreman: string;
    readonly project: string;
    readonly days: number;
  }[];
}
