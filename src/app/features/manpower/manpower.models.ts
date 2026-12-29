import { Project } from '../../core/project/project.models';

/** Mirrors backend App\Http\Resources\Manpower\*. */

/** A part of a project where people work. */
export interface Zone {
  readonly id: string; // ULID
  readonly project: Project;
  readonly name: string;
  readonly is_active: boolean;
}

export interface ZonePayload {
  /** Only when adding: a zone stays in its project. */
  readonly project?: string;
  readonly name: string;
  readonly is_active: boolean;
}

/** A worker of a labour supplier, known by the number they punch with. */
export interface SupplierWorker {
  readonly id: string; // ULID
  readonly punch_no: string;
  readonly name: string;
  readonly supplier: { readonly id: string; readonly name: string };
  readonly trade: string | null;
  readonly project: Project;
  /** false = left. */
  readonly is_active: boolean;
}

export interface SupplierWorkerPayload {
  readonly project: string;
  readonly punch_no: string;
  readonly name: string;
  readonly supplier: string;
  readonly trade: string | null;
  readonly is_active: boolean;
}

export interface SupplierWorkerQuery {
  readonly project: string | null;
  readonly supplier: string | null;
  readonly status: 'active' | 'left' | null;
  readonly search: string;
}

export interface SupplierWorkerPage {
  readonly data: readonly SupplierWorker[];
  readonly meta: { readonly total: number };
  readonly totals: { readonly active: number; readonly left: number; readonly suppliers: number };
}

/** What the forms offer. */
export interface ManpowerOptions {
  /** Projects the user may set up. */
  readonly projects: readonly Project[];
  readonly suppliers: readonly { readonly id: string; readonly name: string }[];
  readonly trades: readonly string[];
}

export const EMPTY_MANPOWER_OPTIONS: ManpowerOptions = { projects: [], suppliers: [], trades: [] };

/** Answer to checking (saved = false) or saving an Excel list. */
export interface SupplierWorkerImport {
  readonly saved: boolean;
  readonly new: number;
  readonly changed: number;
  readonly same: number;
  /** The first 200 rows that are left out. */
  readonly problems: readonly { readonly row: number; readonly message: string }[];
  readonly problem_count: number;
}
