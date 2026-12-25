import { ComplianceStatus } from '../../shared/ui/status-pill';

export type InductionCounts = Readonly<Record<ComplianceStatus, number>>;

export interface ProjectHeadcount {
  readonly project_public_id: string;
  readonly code: string;
  readonly name: string;
  readonly employees: number;
  /** null: this user may not see inductions on this project. */
  readonly induction: InductionCounts | null;
}

/** Mirrors backend DashboardSummaryResource. */
export interface DashboardSummary {
  readonly active_employees: number;
  readonly labour: number;
  readonly staff: number;
  readonly projects: number;
  readonly by_project: readonly ProjectHeadcount[];
  /** A part the user may not see is null: its cards are left out. */
  readonly compliance: {
    readonly induction: InductionCounts | null;
    /** Valid + due soon, as a share of active employees; null with no employees. */
    readonly induction_valid_percent: number | null;
    readonly refresher_due_soon: number | null;
    readonly refresher_overdue: number | null;
    readonly induction_missing: number | null;
    readonly certificates_expiring: number | null;
    readonly certificates_expired: number | null;
    readonly ids_expiring: number | null;
    readonly ids_expired: number | null;
  };
}

export interface AlertItem {
  readonly kind: string;
  readonly label: string;
  readonly due_on: string | null;
  readonly status: ComplianceStatus;
  readonly employee: {
    readonly id: string;
    readonly employee_no: string;
    readonly full_name: string;
  } | null;
}

export interface AlertGroup {
  readonly total: number;
  readonly items: readonly AlertItem[];
}

/** One worker on the Medical worklist or Expiring PPE card. */
export interface WorkItem {
  /** The PPE item; null for a screening. */
  readonly label: string | null;
  /** Joined / inducted on (screenings), expires on (PPE). */
  readonly date: string | null;
  readonly employee: AlertItem['employee'];
  readonly project: { readonly id: string; readonly code: string; readonly name: string } | null;
}

export interface WorkList {
  readonly total: number;
  readonly items: readonly WorkItem[];
}

/** GET /dashboard/alerts: what needs doing. A list the user may not see is null. */
export interface DashboardAlerts {
  readonly refresher_overdue: AlertGroup | null;
  readonly refresher_due_soon: AlertGroup | null;
  readonly certificates: AlertGroup | null;
  readonly ids: AlertGroup | null;
  readonly screening_pre_employment: WorkList | null;
  readonly screening_post_induction: WorkList | null;
  readonly ppe_expired: WorkList | null;
  readonly ppe_due_soon: WorkList | null;
}
