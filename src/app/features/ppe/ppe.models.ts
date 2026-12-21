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

export interface PpeVariantPayload {
  readonly colour: string | null;
  readonly size: string | null;
  readonly category: PpeCategory | null;
  readonly erp_item_code: string | null;
  readonly is_active: boolean;
}