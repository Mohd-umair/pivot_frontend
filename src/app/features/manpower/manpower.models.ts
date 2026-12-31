import { Project } from '../../core/project/project.models';

/** Mirrors backend App\Http\Resources\Manpower\*. */

/**
 * A work area (the code and the API say zone): a place of a project where a
 * foreman's team works. It can be part of a package and of a tower.
 */
export interface Zone {
  readonly id: string; // ULID
  readonly project: Project;
  readonly name: string;
  /** null = in no package / in no tower. */
  readonly package: ZonePlace | null;
  readonly tower: ZonePlace | null;
  readonly is_active: boolean;
}

export interface ZonePlace {
  readonly id: string;
  readonly name: string;
}

/** The packages and towers a work area of one project can be part of. */
export interface ZonePlaces {
  readonly packages: readonly ZonePlace[];
  /** `package`: the package the tower is part of. */
  readonly towers: readonly (ZonePlace & { readonly package: string | null })[];
}

export interface ZonePayload {
  /** Only when adding: a work area stays in its project. */
  readonly project?: string;
  readonly name: string;
  /** Left out = as it is. In a tower, the package is the tower's. */
  readonly package?: string | null;
  readonly tower?: string | null;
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
