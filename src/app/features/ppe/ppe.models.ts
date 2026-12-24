import { EmployeeRow, PageMeta } from '../employees/employees.models';
import { PpeIssue } from '../hse/hse.models';

/** Mirrors the backend's PpeItemResource / PpeItemVariantResource (snake_case, ULID ids). */

export type PpeUnit = 'NOS' | 'PAIR' | 'CTN' | 'BOX';
export type PpeCategory = 'labour' | 'staff' | 'engineer';

export const PPE_UNITS: readonly { value: PpeUnit; label: string }[] = [
  { value: 'NOS', label: 'Pieces' },
  { value: 'PAIR', label: 'Pairs' },
  { value: 'CTN', label: 'Cartons' },
  { value: 'BOX', label: 'Boxes' },
];

export const PPE_CATEGORIES: readonly { value: PpeCategory; label: string }[] = [
  { value: 'labour', label: 'Labour' },
  { value: 'staff', label: 'Staff' },
  { value: 'engineer', label: 'Engineer' },
];

export interface PpeItemVariant {
  readonly id: string;
  readonly colour: string | null;
  readonly size: string | null;
  readonly category: PpeCategory | null;
  readonly label: string;
  readonly erp_item_code: string | null;
  readonly is_active: boolean;
}

export interface PpeItem {
  readonly id: string;
  readonly name: string;
  /** null = never expires */
  readonly validity_days: number | null;
  readonly unit: PpeUnit;
  readonly sort_order: number;
  readonly is_active: boolean;
  readonly variants: readonly PpeItemVariant[];
}

export interface PpeItemPayload {
  readonly name: string;
  readonly validity_days: number | null;
  readonly unit: PpeUnit;
  readonly is_active: boolean;
}

/** A change to an item; PPE already given keeps its expiry date unless apply_to_given. */
export interface PpeItemChange extends Partial<PpeItemPayload> {
  readonly apply_to_given?: boolean;
}

export interface SavedPpeItem extends PpeItem {
  /** PPE already given whose expiry date changed. */
  readonly given_updated: number;
}

export interface PpeVariantPayload {
  readonly colour: string | null;
  readonly size: string | null;
  readonly category: PpeCategory | null;
  readonly erp_item_code: string | null;
  readonly is_active: boolean;
}
/* Excel import of items and ERP codes (backend PpeImportController / PpeItemImportService). */

export type PpeImportField =
  'item' | 'erp_item_code' | 'unit' | 'validity_days' | 'colour' | 'size' | 'category';

/** field -> column index in the header row (null = Not in file). */
export type PpeImportMapping = Readonly<Partial<Record<PpeImportField, number | null>>>;

export interface PpeImportCounts {
  readonly new_items: number;
  readonly updated_items: number;
  readonly new_variants: number;
  readonly updated_variants: number;
}

export interface PpeImportPreviewRow {
  readonly row: number;
  readonly item: string;
  readonly erp_item_code: string | null;
  readonly unit: PpeUnit | null;
  readonly validity_days: number | null;
  readonly colour: string | null;
  readonly size: string | null;
  readonly category: PpeCategory | null;
}

export interface PpeImportSummary {
  readonly sheets: readonly string[];
  readonly sheet: string;
  readonly header_row: number;
  readonly headers: readonly { readonly index: number; readonly name: string }[];
  readonly mapping: PpeImportMapping;
  readonly fields: readonly {
    readonly key: PpeImportField;
    readonly label: string;
    readonly required: boolean;
  }[];
  readonly parse_description: boolean;
  /** null when Item name is not matched to a column yet. */
  readonly counts?: PpeImportCounts | null;
  readonly preview?: readonly PpeImportPreviewRow[];
  readonly errors?: readonly { readonly row: number; readonly message: string }[];
  readonly ready?: boolean;
}

export interface PpeImport {
  readonly id: string;
  readonly status: 'uploaded' | 'previewed' | 'processing' | 'completed' | 'failed';
  readonly file_name: string | null;
  readonly total_rows: number;
  readonly ok_rows: number;
  readonly failed_rows: number;
  readonly summary: PpeImportSummary | null;
}

export interface PpeImportOptions {
  readonly sheet: string;
  readonly header_row: number;
  /** Leave out to get a fresh suggestion (after changing the sheet or header row). */
  readonly mapping?: PpeImportMapping;
  readonly parse_description: boolean;
}

/* Import of old site PPE registers (backend PpeRegisterImportController / PpeRegisterImportService). */

export type PpeRegisterImportField =
  | 'employee_no'
  | 'name'
  | 'issued_on'
  | 'item'
  | 'qty'
  | 'size'
  | 'deduction'
  | 'reason'
  | 'remarks';

/** field -> column index in the header row (null = Not in file). */
export type PpeRegisterImportMapping = Readonly<
  Partial<Record<PpeRegisterImportField, number | null>>
>;

/** A PPE description written in the file, and the item and colour it means. */
export interface PpeRegisterImportDescription {
  /** The text as sent back in the options. */
  readonly key: string;
  readonly text: string;
  readonly rows: number;
  readonly item: { readonly id: string; readonly name: string } | null;
  readonly colour: string | null;
  /** The matched item's colours. */
  readonly colours: readonly string[];
}

/** A reason written in the file, and our reason it means. */
export interface PpeRegisterImportReasonText {
  readonly key: string;
  readonly text: string;
  readonly rows: number;
  readonly reason: { readonly id: string; readonly name: string } | null;
}

export interface PpeRegisterImportCounts {
  /** Rows that will be imported. */
  readonly rows: number;
  readonly issues: number;
  readonly workers: number;
  readonly pieces: number;
  readonly deductions: number;
  /** Same worker, item and date already in the app: skipped. */
  readonly already_in_app: number;
  readonly errors: number;
  /** After Import: lines saved. */
  readonly lines?: number;
}

export interface PpeRegisterImportPreviewRow {
  readonly row: number;
  readonly employee_no: string;
  readonly name: string;
  readonly issued_on: string;
  readonly item: string | null;
  readonly variant: string | null;
  readonly size: string | null;
  readonly qty: number;
  readonly reason: string | null;
  readonly deduction: number | null;
}

export interface PpeRegisterImportSummary {
  readonly sheets: readonly string[];
  readonly sheet: string;
  readonly header_row: number;
  readonly headers: readonly { readonly index: number; readonly name: string }[];
  readonly mapping: PpeRegisterImportMapping;
  readonly fields: readonly {
    readonly key: PpeRegisterImportField;
    readonly label: string;
    readonly required: boolean;
  }[];
  /** From the first preview on. */
  readonly project?: { readonly id: string; readonly code: string; readonly name: string };
  /** Labels of needed columns that are not matched yet. */
  readonly missing?: readonly string[];
  readonly descriptions?: readonly PpeRegisterImportDescription[];
  readonly reason_texts?: readonly PpeRegisterImportReasonText[];
  readonly first_reason?: { readonly id: string; readonly name: string } | null;
  readonly again_reason?: { readonly id: string; readonly name: string } | null;
  readonly default_deduction?: number | null;
  readonly counts?: PpeRegisterImportCounts;
  readonly preview?: readonly PpeRegisterImportPreviewRow[];
  /** The first problems; the full list is in the error report. */
  readonly errors?: readonly { readonly row: number; readonly message: string }[];
  readonly ready?: boolean;
}

export interface PpeRegisterImport {
  readonly id: string;
  readonly status: 'uploaded' | 'previewed' | 'processing' | 'completed' | 'failed';
  readonly file_name: string | null;
  readonly total_rows: number;
  readonly ok_rows: number;
  readonly failed_rows: number;
  readonly summary: PpeRegisterImportSummary | null;
}

export interface PpeRegisterImportOptions {
  /** The project the PPE was given on. */
  readonly project: string;
  readonly sheet: string;
  readonly header_row: number;
  /** Leave out to get a fresh suggestion (after changing the sheet or header row). */
  readonly mapping?: PpeRegisterImportMapping;
  readonly items?: readonly {
    readonly key: string;
    readonly item: string | null;
    readonly colour: string | null;
  }[];
  readonly reasons?: readonly { readonly key: string; readonly reason: string | null }[];
  readonly first_reason?: string | null;
  readonly again_reason?: string | null;
  readonly default_deduction?: number | null;
}

/** Why PPE is given; mirrors PpeReasonResource. */
export interface PpeReason {
  readonly id: string;
  readonly name: string;
  /** The worker pays for it. */
  readonly deducts: boolean;
  /** AED; null = typed each time PPE is given. Always null when deducts is off. */
  readonly deduction_amount: number | null;
  readonly sort_order: number;
  readonly is_active: boolean;
}

export interface PpeReasonPayload {
  readonly name: string;
  readonly deducts: boolean;
  readonly deduction_amount: number | null;
  readonly is_active: boolean;
}

/** A standard kit (PPE > Standard kits); mirrors PpeKitResource. */
export interface PpeKit {
  readonly id: string;
  readonly name: string;
  readonly sort_order: number;
  readonly is_active: boolean;
  readonly items: readonly {
    readonly item: { readonly id: string; readonly name: string } | null;
    /** null = the colour / size is chosen when giving the PPE. */
    readonly variant: { readonly id: string; readonly label: string } | null;
    readonly qty: number;
  }[];
}

export interface PpeKitPayload {
  readonly name: string;
  readonly is_active: boolean;
  readonly items: readonly {
    readonly item: string;
    readonly variant: string | null;
    readonly qty: number;
  }[];
}

/** One PPE item for one worker; mirrors PpeWorkerStatusResource. */
export type PpeStatus = 'valid' | 'due_soon' | 'overdue' | 'missing';

/** One page of the workers the user may give PPE to. */
export interface PpeWorkerPage {
  readonly data: readonly EmployeeRow[];
  readonly meta: PageMeta;
}

/** "Select all": the first `limit` matching worker ids, and how many match in all. */
export interface PpeWorkerIds {
  readonly ids: readonly string[];
  readonly total: number;
  readonly limit: number;
}

/** How many of the chosen workers hold an item; the others were never given it. */
export interface PpeHeldCount {
  readonly item: string;
  readonly valid: number;
  readonly due_soon: number;
  readonly overdue: number;
}

/** A chosen worker and what they got last of one item; null = never. */
export interface PpeWorkerLastSize {
  readonly id: string;
  readonly employee_no: string;
  readonly full_name: string;
  readonly last: {
    readonly variant: string | null;
    readonly label: string | null;
    readonly size: string | null;
    readonly issued_on: string;
    readonly status: 'valid' | 'due_soon' | 'overdue';
    /** 0 = expires today, negative = expired; null = never expires. */
    readonly days_left: number | null;
  } | null;
}

/** The same new PPE for one or more workers. */
export interface PpeBulkIssuePayload {
  readonly employees: readonly string[];
  readonly issued_on: string;
  readonly reason: string;
  readonly deduction_amount: number | null;
  readonly remarks: string | null;
  /** For workers who still hold a valid item; null = the API asks (422 with `still_valid`). */
  readonly still_valid: 'skip' | 'give' | null;
  readonly items: readonly {
    readonly item: string;
    readonly variant: string | null;
    readonly qty: number;
    readonly size: string | null;
    /** Workers with their own colour / size and quantity instead of the line's. */
    readonly workers?: readonly {
      readonly employee: string;
      readonly variant: string | null;
      readonly size: string | null;
      readonly qty: number;
    }[];
  }[];
}

export interface PpeBulkIssueResult {
  readonly workers: number;
  /** Workers who got nothing because they still hold all of it. */
  readonly skipped: number;
  /** What was given to whom, one line per item. */
  readonly given: readonly PpeRegisterLine[];
  /** Items skipped because the worker still holds a valid one. */
  readonly not_given: readonly PpeStillValid[];
}

/** A chosen worker who still holds something, from the 422 answer or a save that skipped them. */
export interface PpeStillValid {
  readonly employee_no: string;
  readonly full_name: string;
  readonly items: readonly { readonly name: string; readonly valid_until: string | null }[];
}

export interface PpeWorkerItem {
  readonly item: {
    readonly id: string;
    readonly name: string;
    readonly validity_days: number | null;
    readonly unit: PpeUnit;
  };
  readonly status: PpeStatus;
  readonly times_given: number;
  /** The latest time it was given (not returned); null = never. */
  readonly last: {
    readonly issue_id: string;
    readonly issued_on: string;
    readonly project: { readonly id: string; readonly code: string; readonly name: string } | null;
    readonly reason: { readonly id: string; readonly name: string } | null;
    readonly variant: string | null;
    readonly size: string | null;
    readonly qty: number;
    readonly expires_on: string | null;
  } | null;
}

/** One row of the PPE register (one item given to one worker); mirrors PpeRegisterLineResource. */
export interface PpeRegisterLine {
  readonly issue_id: string;
  readonly issued_on: string;
  readonly project: { readonly id: string; readonly code: string; readonly name: string } | null;
  readonly employee: {
    readonly id: string;
    readonly employee_no: string;
    readonly full_name: string;
    readonly position: string | null;
  } | null;
  /** A subcontractor worker (then employee is null). */
  readonly subcontractor: {
    readonly name: string;
    readonly worker_name: string | null;
    readonly worker_id_no: string | null;
  } | null;
  readonly item: { readonly id: string; readonly name: string; readonly deleted: boolean } | null;
  readonly variant: string | null;
  readonly erp_item_code: string | null;
  readonly size: string | null;
  readonly qty: number;
  readonly expires_on: string | null;
  readonly returned_on: string | null;
  readonly reason: { readonly id: string; readonly name: string } | null;
  /** AED, on the issue's first line only (one deduction per issue). */
  readonly deduction_amount: number | null;
  readonly remarks: string | null;
}

/** Filters of the register and its Excel file. */
export interface PpeRegisterQuery {
  readonly project: string | null;
  readonly item: string | null;
  readonly reason: string | null;
  readonly from: string | null;
  readonly to: string | null;
  readonly search: string;
  readonly deductions_only: boolean;
  /** Only our employees, or only subcontractor workers; null = both. */
  readonly workers: 'employees' | 'subcontractors' | null;
}

export interface PpeRegisterTotals {
  readonly lines: number;
  readonly qty: number;
  /** AED */
  readonly deductions: number;
}

export interface PpeRegisterPage {
  readonly data: readonly PpeRegisterLine[];
  readonly meta: {
    readonly current_page: number;
    readonly per_page: number;
    readonly total: number;
  };
  readonly totals: PpeRegisterTotals;
}

/** One row of Expiring PPE: an item a worker holds; mirrors PpeExpiringLineResource. */
export interface PpeExpiringLine {
  readonly employee: {
    readonly id: string;
    readonly employee_no: string;
    readonly full_name: string;
    readonly position: string | null;
  } | null;
  /** The worker's current project. */
  readonly project: { readonly id: string; readonly code: string; readonly name: string } | null;
  readonly item: { readonly id: string; readonly name: string; readonly deleted: boolean } | null;
  readonly variant: string | null;
  readonly size: string | null;
  readonly qty: number;
  readonly issued_on: string;
  readonly issued_project: {
    readonly id: string;
    readonly code: string;
    readonly name: string;
  } | null;
  readonly expires_on: string;
  /** Negative once expired. */
  readonly days_left: number;
  readonly status: 'expired' | 'due_soon';
}

/** Filters of Expiring PPE and its Excel file. */
export interface PpeExpiringQuery {
  readonly project: string | null;
  readonly item: string | null;
  /** null = both. */
  readonly status: 'expired' | 'due_soon' | null;
  /** Expires within this many days; null = the app's due-soon window. */
  readonly days: number | null;
  readonly search: string;
}

export interface PpeExpiringTotals {
  readonly expired: number;
  readonly due_soon: number;
}

export interface PpeExpiringPage {
  readonly data: readonly PpeExpiringLine[];
  readonly meta: {
    readonly current_page: number;
    readonly per_page: number;
    readonly total: number;
    /** The "expires within" days used. */
    readonly days: number;
  };
  readonly totals: PpeExpiringTotals;
}

/** Month, project and workers of the monthly PPE report and its Excel file. */
export interface PpeMonthlyQuery {
  /** "2026-12"; null = this month. */
  readonly month: string | null;
  readonly project: string | null;
  /** Only our employees, or only subcontractor workers; null = both. */
  readonly workers: 'employees' | 'subcontractors' | null;
}

/** The monthly PPE report; mirrors PpeMonthlyResource. PPE brought from another project is not counted. */
export interface PpeMonthlySummary {
  readonly month: string;
  readonly from: string;
  readonly to: string;
  readonly totals: {
    /** Times PPE was given. */
    readonly issues: number;
    readonly workers: number;
    /** Pieces given. */
    readonly qty: number;
    /** AED */
    readonly deductions: number;
    readonly deduction_count: number;
  };
  /** Pieces per item and colour / size. */
  readonly items: readonly {
    readonly item: { readonly id: string; readonly name: string; readonly deleted: boolean } | null;
    readonly variant: string | null;
    readonly erp_item_code: string | null;
    readonly employees: number;
    readonly subcontractors: number;
    readonly total: number;
  }[];
  readonly reasons: readonly PpeMonthlyGroup<{
    readonly reason: {
      readonly id: string;
      readonly name: string;
      readonly deleted: boolean;
    } | null;
  }>[];
  readonly projects: readonly PpeMonthlyGroup<{
    readonly project: { readonly id: string; readonly code: string; readonly name: string } | null;
  }>[];
}

/** Times given, pieces and deductions (AED) for one reason or project. */
export type PpeMonthlyGroup<T> = T & {
  readonly issues: number;
  readonly qty: number;
  readonly deductions: number;
};

/** One deduction: PPE a worker or a subcontractor pays for; mirrors PpeDeductionResource. */
export interface PpeDeduction {
  readonly id: string;
  readonly issued_on: string;
  readonly project: { readonly id: string; readonly code: string; readonly name: string } | null;
  readonly employee: {
    readonly id: string;
    readonly employee_no: string;
    readonly full_name: string;
    readonly position: string | null;
  } | null;
  /** A subcontractor worker (then employee is null): the subcontractor is charged. */
  readonly subcontractor: {
    readonly name: string;
    readonly worker_name: string | null;
    readonly worker_id_no: string | null;
  } | null;
  readonly items: readonly {
    readonly description: string;
    readonly size: string | null;
    readonly qty: number;
  }[];
  /** "Safety shoes (44), Safety vest x2" */
  readonly items_text: string;
  readonly reason: { readonly id: string; readonly name: string } | null;
  /** AED */
  readonly amount: number;
  readonly remarks: string | null;
}

export interface PpeDeductionPage {
  readonly data: readonly PpeDeduction[];
  readonly meta: {
    readonly current_page: number;
    readonly per_page: number;
    readonly total: number;
  };
  readonly totals: { readonly count: number; readonly amount: number };
}

/** PPE the central store sent to a project on one day; mirrors PpeAllotmentResource. */
export interface PpeAllotment {
  readonly id: string;
  readonly project: { readonly id: string; readonly code: string; readonly name: string } | null;
  readonly allotted_on: string;
  readonly reference: string | null;
  readonly remarks: string | null;
  readonly total_qty: number;
  readonly items: readonly {
    readonly item: { readonly id: string; readonly name: string; readonly deleted: boolean } | null;
    readonly variant: {
      readonly id: string;
      readonly label: string;
      readonly erp_item_code: string | null;
    } | null;
    readonly qty: number;
  }[];
  readonly created_at: string | null;
}

export interface PpeAllotmentPayload {
  readonly project: string;
  readonly allotted_on: string;
  readonly reference: string | null;
  readonly remarks: string | null;
  readonly items: readonly {
    readonly item: string;
    readonly variant: string | null;
    readonly qty: number;
  }[];
}

export interface PpeAllotmentPage {
  readonly data: readonly PpeAllotment[];
  readonly meta: {
    readonly current_page: number;
    readonly per_page: number;
    readonly total: number;
  };
}

/** One item (and colour / size) of a project's stock: sent - given = left. */
export interface PpeStockRow {
  readonly item: {
    readonly id: string;
    readonly name: string;
    readonly deleted: boolean;
    readonly unit: PpeUnit;
  };
  readonly variant: {
    readonly id: string;
    readonly label: string;
    readonly erp_item_code: string | null;
  } | null;
  readonly allotted: number;
  readonly given: number;
  readonly balance: number;
}

/** PPE given to a subcontractor worker (not in the employee list); mirrors SubcontractorPpeIssueResource. */
export interface SubcontractorPpeIssue extends PpeIssue {
  readonly subcontractor: { readonly id: string; readonly name: string } | null;
  readonly worker_name: string | null;
  readonly worker_id_no: string | null;
}

export interface SubcontractorPpePayload {
  /** Only when adding: the project the PPE is given on. */
  readonly project?: string;
  /** Company name: an unknown name adds the company. */
  readonly subcontractor: string;
  readonly worker_name: string;
  readonly worker_id_no: string | null;
  readonly issued_on: string;
  readonly reason?: string;
  readonly deduction_amount: number | null;
  readonly remarks: string | null;
  readonly items: readonly {
    item: string;
    variant: string | null;
    qty: number;
    size: string | null;
  }[];
}

export interface SubcontractorPpePage {
  readonly data: readonly SubcontractorPpeIssue[];
  readonly meta: {
    readonly current_page: number;
    readonly per_page: number;
    readonly total: number;
  };
}

export interface SubcontractorRef {
  readonly id: string;
  readonly name: string;
}
