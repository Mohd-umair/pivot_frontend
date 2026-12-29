import { Project } from '../../core/project/project.models';
import { TeamPerson } from './team.models';

/** Mirrors backend TeamApprovalController and AttendanceProblemController. */

export type TeamDayStatus = 'sent' | 'approved' | 'returned';

export interface TeamRow {
  /** null: not sent yet, so there is nothing to open. */
  readonly id: string | null;
  readonly project: string;
  readonly foreman: string;
  readonly people: number;
  readonly no_punch: number;
  readonly status: TeamDayStatus | null;
  readonly sent_at: string | null;
  readonly reviewed_at: string | null;
  readonly reviewed_by: string | null;
  readonly note: string | null;
}

export interface TeamsOfDay {
  readonly teams: readonly TeamRow[];
  readonly waiting: readonly { readonly date: string; readonly teams: number }[];
}

export interface TeamDetail {
  readonly id: string;
  readonly project: Project;
  readonly foreman: string;
  readonly date: string;
  readonly status: TeamDayStatus;
  /** The signed-in user is the foreman: nobody approves their own team. */
  readonly own: boolean;
  readonly people: readonly (TeamPerson & {
    readonly zone: string | null;
    readonly category: string;
    /** null: no punch at the project. */
    readonly in_at: string | null;
    readonly out_at: string | null;
    readonly minutes: number | null;
    readonly missing_out: boolean;
    readonly correction: { readonly reason: string; readonly by: string | null } | null;
  })[];
  readonly steps: readonly {
    readonly step: TeamDayStatus;
    readonly by: string;
    readonly at: string;
    readonly people: number;
    readonly note: string | null;
  }[];
}

export type ProblemKind = 'missing_out' | 'no_punch' | 'no_foreman';
export type CorrectionKind = 'times' | 'absent' | 'no_team';

export interface Problem extends TeamPerson {
  readonly problem: ProblemKind;
  readonly in_at: string | null;
  readonly foreman: string | null;
  /** The timekeeper's ERP record can still bring the missing time. */
  readonly waiting_for_erp: boolean;
  /** Project where they punched instead. */
  readonly elsewhere: string | null;
}

export interface Correction extends TeamPerson {
  readonly id: string;
  readonly kind: CorrectionKind;
  readonly in_at: string | null;
  readonly out_at: string | null;
  readonly reason: string;
  readonly by: string | null;
  readonly at: string;
}

export interface ProblemsOfDay {
  readonly open: readonly Problem[];
  readonly settled: readonly Correction[];
  readonly unknown: number;
}

export interface NewCorrection {
  readonly project: string;
  readonly date: string;
  readonly punch_no: string;
  readonly kind: CorrectionKind;
  /** HH:mm, only for times. */
  readonly in: string | null;
  readonly out: string | null;
  readonly reason: string;
}

/** The project picked on the page, else the top bar's, else the only one. */
export function chosenProject(
  projects: readonly Project[],
  picked: string | null,
  topBar: string | null,
): string | null {
  const id = [picked, topBar].find((x) => projects.some((p) => p.id === x));
  return id ?? (projects.length === 1 ? projects[0].id : null);
}
