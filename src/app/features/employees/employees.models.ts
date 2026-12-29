import { ContractType, EmployeeStatus } from '../../shared/employee/employee-status';
import { StoredFileMeta } from '../../shared/files/files.models';
import { HelmetTag } from '../qr/qr.models';
import { ComplianceStatus } from '../../shared/ui/status-pill';

export { CONTRACT_LABELS, STATUS_LABELS } from '../../shared/employee/employee-status';
export type { ContractType, EmployeeStatus } from '../../shared/employee/employee-status';

/** Shapes mirror backend app/Http/Resources/Employees/*. All ids are ULIDs. */

export type DocumentType = 'passport' | 'residence_visa' | 'emirates_id' | 'medical_insurance';

export const DOCUMENT_LABELS: Record<DocumentType, string> = {
  passport: 'Passport',
  residence_visa: 'Residence visa',
  emirates_id: 'Emirates ID',
  medical_insurance: 'Medical insurance',
};
/** Documents scanned on both sides: the form asks for a front and a back copy. */
export const TWO_SIDED_DOCUMENTS: readonly DocumentType[] = ['passport'];
export function isTwoSided(type: DocumentType): boolean {
  return TWO_SIDED_DOCUMENTS.includes(type);
}
export const COMPLIANCE_LABELS: Record<ComplianceStatus, string> = {
  valid: 'Valid',
  due_soon: 'Due soon',
  overdue: 'Overdue',
  missing: 'Missing',
};

export interface ProjectRef {
  readonly id: string;
  readonly code: string;
  readonly name: string;
}

export interface ComplianceSummary {
  readonly induction_status: ComplianceStatus;
  readonly last_induction_on: string | null;
  readonly next_refresher_due: string | null;
  readonly certificate_status: ComplianceStatus | null;
  readonly nearest_certificate_expiry: string | null;
  readonly id_status: ComplianceStatus;
  readonly nearest_id_expiry: string | null;
  readonly missing_hr: boolean;
  readonly missing_hse: boolean;
  readonly missing_medical: boolean;
}

export interface EmployeeRow {
  readonly id: string;
  readonly employee_no: string;
  readonly full_name: string;
  readonly contract_type: ContractType;
  readonly status: EmployeeStatus;
  readonly blood_group: string | null;
  readonly joining_date: string | null;
  readonly position: { readonly id: string; readonly title: string } | null;
  readonly project: ProjectRef | null;
  /** null when the employee is not active (no compliance tracking). */
  readonly compliance: ComplianceSummary | null;
  /** Row action buttons the signed-in user may use (decided per project by the API). */
  readonly abilities: { readonly update: boolean; readonly delete: boolean };
}

export interface Employee extends EmployeeRow {
  readonly date_of_birth: string | null;
  readonly nationality: { readonly code: string; readonly name: string } | null;
  readonly department: { readonly id: string; readonly name: string } | null;
  readonly previous_engagement_note: string | null;
  readonly other_info: string | null;
  /** Small JPEG as a data: URI (files never have a public URL). */
  readonly photo: string | null;
  readonly helmet_tag: HelmetTag | null;
  readonly primary_contact: {
    readonly contact_name: string;
    readonly relationship: string | null;
    readonly phone: string;
  } | null;
  readonly counts: { readonly documents: number | null; readonly contacts: number | null };
  readonly created_at: string | null;
  readonly updated_at: string | null;
  readonly abilities: {
    readonly update: boolean;
    readonly delete: boolean;
    readonly view_sensitive: boolean;
    /** See inductions, certificates, violations and incidents (hse.view; hse.edit includes it). */
    readonly hse_view: boolean;
    /** Record inductions, certificates and violations (hse.edit on the worker's project). */
    readonly hse_edit: boolean;
    /** See the PPE given to the worker (ppe.view or hse.view). */
    readonly ppe_view: boolean;
    /** Give PPE to the worker (ppe.issue only). */
    readonly ppe_issue: boolean;
    /** Helmet QR tag: issue or new code, revoke, print the sticker (qr.tags.* on the worker's project). */
    readonly qr_add: boolean;
    readonly qr_delete: boolean;
    readonly qr_print: boolean;
    /** Screenings, diseases and health register (medical.view; every read is logged). */
    readonly medical_view: boolean;
    readonly medical_edit: boolean;
    /** Fitness results only (medical.summary or medical.view). */
    readonly medical_summary: boolean;
  };
}

export interface IdentityDocument {
  readonly id: string;
  readonly doc_type: DocumentType;
  /** Always masked by the API; the full number needs an explicit, logged reveal. */
  readonly number_masked: string;
  readonly provider: string | null;
  readonly issue_date: string | null;
  readonly expiry_date: string | null;
  readonly expiry_status: ComplianceStatus | null;
  readonly has_file: boolean;
  /** The front side (or only copy) is on file. Older APIs leave it out. */
  readonly has_front_file?: boolean;
  /** Scanned copy; opening it needs sensitive.view (logged). */
  readonly file?: StoredFileMeta | null;
  /** Back side of a two-sided document (passport); `file` is then the front. Both are mandatory. */
  readonly has_back_file?: boolean;
  readonly back_file?: StoredFileMeta | null;
  readonly updated_at: string | null;
}

export interface EmergencyContact {
  readonly id: string;
  readonly contact_name: string;
  readonly relationship: string | null;
  readonly phone: string;
  readonly alt_phone: string | null;
  readonly is_primary: boolean;
}

export interface Assignment {
  readonly id: string;
  readonly project: ProjectRef | null;
  readonly start_date: string;
  readonly end_date: string | null;
  readonly is_current: boolean;
  readonly transfer_reason: string | null;
}

export type HistoryValue = string | number | boolean | null;

export interface HistoryChange {
  readonly field: string;
  readonly old: HistoryValue;
  readonly new: HistoryValue;
}

export interface HistoryEntry {
  readonly id: number;
  readonly at: string | null;
  readonly event: string | null;
  readonly subject: string;
  readonly by: string | null;
  readonly changes: readonly HistoryChange[];
}

export interface EmployeeOptions {
  readonly contract_types: readonly ContractType[];
  readonly statuses: readonly EmployeeStatus[];
  readonly blood_groups: readonly string[];
  readonly document_types: readonly DocumentType[];
  readonly projects: readonly (ProjectRef & { readonly can_edit: boolean })[];
  readonly positions: readonly { readonly id: string; readonly title: string }[];
  readonly departments: readonly { readonly id: string; readonly name: string }[];
  readonly nationalities: readonly { readonly code: string; readonly name: string }[];
}

export const EMPTY_OPTIONS: EmployeeOptions = {
  contract_types: ['LABOUR', 'STAFF'],
  statuses: ['active', 'on_leave', 'left'],
  blood_groups: [],
  document_types: ['passport', 'residence_visa', 'emirates_id', 'medical_insurance'],
  projects: [],
  positions: [],
  departments: [],
  nationalities: [],
};

export type SortKey =
  | 'employee_no'
  | 'full_name'
  | 'contract_type'
  | 'status'
  | 'joining_date'
  | 'position'
  | 'project';

export interface EmployeeFilters {
  readonly search: string;
  readonly project: readonly string[];
  readonly position: readonly string[];
  readonly contract_type: readonly ContractType[];
  readonly status: readonly EmployeeStatus[];
  readonly compliance: ComplianceStatus | null;
}

export const NO_FILTERS: EmployeeFilters = {
  search: '',
  project: [],
  position: [],
  contract_type: [],
  status: [],
  compliance: null,
};

export interface EmployeeQuery extends EmployeeFilters {
  readonly page: number;
  readonly per_page: number;
  readonly sort: SortKey | null;
  readonly direction: 'asc' | 'desc' | null;
}

/** Numbers for the cards above the list (GET /employees/summary). */
export interface EmployeeSummary {
  readonly total: number;
  readonly active: number;
  readonly id_missing: number;
  /** null when the user may not see inductions. */
  readonly induction_missing: number | null;
  readonly induction_overdue: number | null;
}

export interface PageMeta {
  readonly current_page: number;
  readonly per_page: number;
  readonly total: number;
}

export interface Paged<T> {
  readonly data: readonly T[];
  readonly meta: PageMeta;
}

/** HR part of the record (PATCH /employees/{id}/hr and the create form). */
export interface EmployeeHrPayload {
  readonly full_name: string;
  readonly contract_type: ContractType;
  readonly status?: EmployeeStatus;
  readonly date_of_birth: string | null;
  readonly joining_date: string | null;
  readonly nationality: string | null;
  readonly department: string | null;
  readonly position: string | null;
  readonly blood_group: string | null;
  readonly previous_engagement_note: string | null;
  readonly other_info: string | null;
}

export interface DocumentPayload {
  readonly doc_type: DocumentType;
  readonly doc_number: string;
  readonly provider: string | null;
  readonly issue_date: string | null;
  readonly expiry_date: string | null;
}

export interface ContactPayload {
  readonly contact_name: string;
  readonly relationship: string | null;
  readonly phone: string;
  readonly alt_phone: string | null;
  readonly is_primary?: boolean;
}

export interface NewEmployee extends EmployeeHrPayload {
  readonly employee_no: string;
  readonly project: string;
  readonly start_date: string | null;
  readonly documents: readonly DocumentPayload[];
  readonly contacts: readonly ContactPayload[];
}

export interface TransferPayload {
  readonly project: string;
  readonly date: string;
  readonly reason: string | null;
}
