import { EmployeeRow } from '../employees/employees.models';

export type TagState = 'none' | 'unprinted' | 'printed';

/** Employee row on the QR page (GET /helmet-tags): each row carries the active tag. */
export interface QrRow extends EmployeeRow {
  readonly helmet_tag: {
    readonly issued_at: string | null;
    readonly printed_at: string | null;
  } | null;
  /** What the user may do with this worker's tag (decided per project by the API). */
  readonly abilities: EmployeeRow['abilities'] & {
    readonly qr_add: boolean;
    readonly qr_delete: boolean;
    readonly qr_print: boolean;
  };
}

/** Filters of the QR page; the counts and "select all" use the same ones. */
export interface QrFilters {
  readonly search: string;
  readonly project: string | null;
  readonly tag: TagState | null;
  /** false = active and on-leave workers only (the default). */
  readonly includeLeft: boolean;
}

export interface QrQuery extends QrFilters {
  readonly page: number;
  readonly per_page: number;
}

/** How many workers match the filters, per tag state (the tag filter itself is ignored). */
export interface QrSummary {
  readonly total: number;
  readonly none: number;
  readonly unprinted: number;
  readonly printed: number;
}

/** "Select all": the first `limit` matching worker ids, and how many match in all. */
export interface QrSelectable {
  readonly ids: readonly string[];
  readonly total: number;
  readonly limit: number;
}

export interface HelmetTag {
  readonly code: string;
  readonly status: 'active' | 'lost' | 'revoked';
  readonly scan_url: string;
  readonly issued_at: string | null;
  readonly printed_at: string | null;
  readonly revoked_at: string | null;
}

/** What the old tag becomes on reissue. */
export type OldTagState = 'lost' | 'revoked';

export type StickerMode = 'preview' | 'print';

/* ---- scan ---- */

export interface ScanProject {
  readonly code: string;
  readonly name: string;
}

/** Anyone without qr.tags.scan on the worker's project (or not signed in). */
export interface LimitedScan {
  readonly access: 'limited';
  readonly employee: {
    readonly full_name: string;
    readonly photo: string | null;
    readonly project: ScanProject | null;
  };
  readonly message: string;
}

export interface EmergencyCard {
  readonly access: 'full';
  readonly employee: {
    readonly id: string;
    readonly full_name: string;
    readonly employee_no: string;
    readonly status: string;
    readonly photo: string | null;
    readonly project: ScanProject | null;
    readonly position: string | null;
    readonly blood_group: string | null;
    readonly primary_contact: {
      readonly contact_name: string;
      readonly relationship: string | null;
      readonly phone: string;
      readonly alt_phone: string | null;
    } | null;
    readonly induction: {
      readonly status: string | null;
      readonly last_on: string | null;
      readonly next_due: string | null;
    };
    readonly certificates: readonly {
      readonly type: string;
      readonly expires_on: string | null;
      readonly status: string | null;
    }[];
    /** null = the scanner may not see medical data; never the diagnosis itself. */
    readonly medical_alert: boolean | null;
  };
}

export type ScanResult = LimitedScan | EmergencyCard | { readonly access: 'invalid' };
