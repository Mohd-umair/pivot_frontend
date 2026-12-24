import { StoredFileMeta } from '../../shared/files/files.models';
import { ComplianceStatus } from '../../shared/ui/status-pill';

/** Mirrors the backend's HSE resources (app/Http/Resources/Hse). */

export interface ProjectRef {
  readonly id: string;
  readonly code: string;
  readonly name: string;
}

/** A lookup value as stored on a record; `deleted` = removed from the admin list since. */
export interface LookupRef {
  readonly id: string;
  readonly name: string;
  readonly deleted: boolean;
}

export interface EmployeeRef {
  readonly id: string;
  readonly employee_no: string;
  readonly full_name: string;
}

export type InductionType = 'initial' | 'transfer' | 'refresher';
export const INDUCTION_TYPE_LABELS: Record<InductionType, string> = {
  initial: 'Initial',
  transfer: 'Transfer',
  refresher: 'Refresher',
};

export type PpeIssueType = 'new' | 'transferred';
export const PPE_ISSUE_LABELS: Record<PpeIssueType, string> = {
  new: 'New issue',
  transferred: 'Transferred',
};

export type WarningLevel = 'verbal' | 'written' | 'final';
export const WARNING_LABELS: Record<WarningLevel, string> = {
  verbal: 'Verbal',
  written: 'Written',
  final: 'Final',
};

export interface Induction {
  readonly id: string;
  readonly induction_type: InductionType;
  readonly conducted_on: string;
  readonly conducted_by: string | null;
  readonly next_refresher_due: string | null;
  readonly project: ProjectRef | null;
}

export interface InductionPayload {
  readonly induction_type: InductionType;
  readonly conducted_on: string;
  readonly conducted_by: string | null;
}

export interface Certificate {
  readonly id: string;
  readonly certificate_type: LookupRef;
  readonly certificate_no: string | null;
  readonly provider: string | null;
  readonly issued_on: string | null;
  readonly expires_on: string | null;
  /** null = the certificate never expires. */
  readonly status: ComplianceStatus | null;
  /** false = an older certificate of the same type (kept as history). */
  readonly is_current: boolean;
  readonly has_file: boolean;
  /** Scanned copy (only on the employee's own list). */
  readonly file?: StoredFileMeta | null;
  readonly employee?: EmployeeRef & { readonly project: ProjectRef | null };
}

export interface CertificatePayload {
  readonly certificate_type: string;
  readonly certificate_no: string | null;
  readonly provider: string | null;
  readonly issued_on: string | null;
  /** Empty = derived from the type's validity on the server. */
  readonly expires_on: string | null;
}

export interface PpeLine {
  readonly item: LookupRef;
  /** Colour / size / labour-staff choice of the item, when it has them. */
  readonly variant: {
    readonly id: string;
    readonly label: string;
    readonly erp_item_code: string | null;
  } | null;
  readonly qty: number;
  readonly size: string | null;
  /** Issue date + the item's validity; null = never expires. */
  readonly expires_on: string | null;
  readonly returned_on: string | null;
}

export interface PpeIssue {
  readonly id: string;
  readonly issue_type: PpeIssueType;
  readonly issued_on: string;
  readonly project: ProjectRef | null;
  /** Why it was given (PPE reasons). */
  readonly reason: LookupRef | null;
  /** AED the worker pays; null = nothing. */
  readonly deduction_amount: number | null;
  readonly remarks: string | null;
  readonly items: readonly PpeLine[];
}

export interface PpeIssuePayload {
  readonly issue_type: PpeIssueType;
  readonly issued_on: string;
  /** Required for new PPE. */
  readonly reason?: string;
  readonly deduction_amount?: number | null;
  readonly remarks?: string | null;
  /** Give items the worker still holds (the API warns about them otherwise). */
  readonly give_anyway?: boolean;
  readonly items: readonly {
    item: string;
    variant: string | null;
    qty: number;
    size: string | null;
  }[];
}

export interface PpeItemOption extends HseOption {
  readonly validity_days: number | null;
  readonly variants: readonly {
    readonly id: string;
    readonly label: string;
    readonly colour: string | null;
    readonly size: string | null;
    readonly erp_item_code: string | null;
  }[];
}

/** A standard kit: fills the Issue PPE items in one click. variant null = chosen when giving. */
export interface PpeKitOption extends HseOption {
  readonly items: readonly {
    readonly item: string;
    readonly variant: string | null;
    readonly qty: number;
  }[];
}

export interface PpeReasonOption extends HseOption {
  readonly deducts: boolean;
  /** Usual AED amount; null = typed each time. */
  readonly deduction_amount: number | null;
}

export interface Violation {
  readonly id: string;
  readonly violation_type: LookupRef;
  readonly occurred_on: string;
  readonly warning_level: WarningLevel;
  readonly description: string | null;
  readonly action_taken: string | null;
  readonly reported_by: string | null;
  readonly project: ProjectRef | null;
}

export interface ViolationPayload {
  readonly violation_type: string;
  readonly occurred_on: string;
  /** null = the type's default level. */
  readonly warning_level: WarningLevel | null;
  readonly description: string | null;
  readonly action_taken: string | null;
  readonly reported_by: string | null;
}

export interface IncidentWorker extends EmployeeRef {
  readonly injury_type: LookupRef | null;
  readonly lost_days: number | null;
}

export interface Incident {
  readonly id: string;
  readonly report_no: string;
  /** ISO timestamp (UTC); shown in Dubai time. */
  readonly occurred_at: string;
  readonly incident_type: LookupRef;
  readonly description: string | null;
  readonly project: ProjectRef | null;
  readonly workers_count: number;
  readonly lost_days: number;
  /** Only the workers the user may see. */
  readonly employees: readonly IncidentWorker[];
  readonly abilities: { readonly update: boolean; readonly delete: boolean };
}

export interface IncidentPayload {
  readonly project?: string;
  readonly incident_type: string;
  /** Dubai local time, YYYY-MM-DDTHH:mm. */
  readonly occurred_at: string;
  readonly report_no: string | null;
  readonly description: string | null;
  readonly employees: readonly {
    employee: string;
    injury_type: string | null;
    lost_days: number | null;
  }[];
}

export interface HseOption {
  readonly id: string;
  readonly name: string;
}

export interface HseOptions {
  readonly certificate_types: readonly (HseOption & { readonly validity_months: number | null })[];
  readonly violation_types: readonly (HseOption & { readonly default_severity: WarningLevel })[];
  readonly incident_types: readonly HseOption[];
  readonly injury_types: readonly HseOption[];
  readonly ppe_items: readonly PpeItemOption[];
  readonly ppe_reasons: readonly PpeReasonOption[];
  /** Active standard kits; lines whose item can no longer be given are left out. */
  readonly ppe_kits: readonly PpeKitOption[];
  readonly refresher_months: number;
  readonly due_soon_days: number;
}

export const EMPTY_HSE_OPTIONS: HseOptions = {
  certificate_types: [],
  violation_types: [],
  incident_types: [],
  injury_types: [],
  ppe_items: [],
  ppe_reasons: [],
  ppe_kits: [],
  refresher_months: 6,
  due_soon_days: 30,
};

export interface RegisterRow {
  readonly employee: EmployeeRef & {
    readonly contract_type: 'LABOUR' | 'STAFF';
    readonly position: string | null;
  };
  readonly project: ProjectRef | null;
  readonly last_induction_on: string | null;
  readonly next_refresher_due: string | null;
  readonly status: ComplianceStatus;
}

export interface ListMeta<C extends string> {
  readonly current_page: number;
  readonly last_page: number;
  readonly per_page: number;
  readonly total: number;
  readonly counts: Readonly<Record<C, number>>;
}

export interface Listing<T, C extends string> {
  readonly data: readonly T[];
  readonly meta: ListMeta<C>;
}

export type CertificateStatusFilter = ComplianceStatus | 'no_expiry';

export interface HseQuery {
  readonly project: string | null;
  readonly status: string | null;
  readonly type: string | null;
  readonly search: string;
  readonly from: string | null;
  readonly to: string | null;
  readonly page: number;
  readonly per_page: number;
}

/** Induction register: the shared query plus the worker filters. */
export interface RegisterQuery extends HseQuery {
  readonly employee_no: string;
  readonly name: string;
  readonly position: readonly string[];
}

export interface IncidentPage {
  readonly data: readonly Incident[];
  readonly meta: {
    readonly current_page: number;
    readonly per_page: number;
    readonly total: number;
  };
}
