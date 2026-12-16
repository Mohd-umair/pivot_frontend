import { EmployeeRow } from '../employees/employees.models';

export type TagState = 'none' | 'unprinted' | 'printed';

/** Employee row on the QR page: the list endpoint adds the active tag with `with_tag=1`. */
export interface QrRow extends EmployeeRow {
  readonly helmet_tag: {
    readonly issued_at: string | null;
    readonly printed_at: string | null;
  } | null;
}

export interface QrQuery {
  readonly search: string;
  readonly project: string | null;
  readonly tag: TagState | null;
  readonly page: number;
  readonly per_page: number;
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

/** Anyone without qr.scan on the worker's project (or not signed in). */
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
