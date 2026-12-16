import { ComplianceStatus } from '../../shared/ui/status-pill';

export type InductionCounts = Readonly<Record<ComplianceStatus, number>>;

export interface ProjectHeadcount {
  readonly project_public_id: string;
  readonly code: string;
  readonly name: string;
  readonly employees: number;
  readonly induction: InductionCounts;
}

/** Mirrors backend DashboardSummaryResource. */
export interface DashboardSummary {
  readonly active_employees: number;
  readonly labour: number;
  readonly staff: number;
  readonly projects: number;
  readonly by_project: readonly ProjectHeadcount[];
  readonly compliance: {
    readonly induction: InductionCounts;
    /** Valid + due soon, as a share of active employees; null with no employees. */
    readonly induction_valid_percent: number | null;
    readonly refresher_due_soon: number;
    readonly refresher_overdue: number;
    readonly induction_missing: number;
    readonly certificates_expiring: number;
    readonly certificates_expired: number;
    readonly ids_expiring: number;
    readonly ids_expired: number;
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

/** GET /dashboard/alerts: the "needs action" lists. */
export interface DashboardAlerts {
  readonly refresher_overdue: AlertGroup;
  readonly refresher_due_soon: AlertGroup;
  readonly certificates: AlertGroup;
  readonly ids: AlertGroup;
}
