import { ContractType } from '../../shared/employee/employee-status';
import { StoredFileMeta } from '../../shared/files/files.models';

export type ScreeningType = 'pre_employment' | 'post_induction' | 'site_surveillance';
export type ScreeningResult = 'fit' | 'fit_with_restrictions' | 'unfit';
export type DiseaseCategory = 'chronic' | 'occupational';
/** The two lists on the nurse worklist. */
export type PendingScreening = Exclude<ScreeningType, 'site_surveillance'>;

export const SCREENING_TYPE_LABELS: Readonly<Record<ScreeningType, string>> = {
  pre_employment: 'Pre-employment',
  post_induction: 'Post-induction',
  site_surveillance: 'Site surveillance',
};
export const SCREENING_TYPES = Object.keys(SCREENING_TYPE_LABELS) as ScreeningType[];

export const SCREENING_RESULT_LABELS: Readonly<Record<ScreeningResult, string>> = {
  fit: 'Fit',
  fit_with_restrictions: 'Fit with restrictions',
  unfit: 'Unfit',
};
export const SCREENING_RESULTS = Object.keys(SCREENING_RESULT_LABELS) as ScreeningResult[];

export const DISEASE_CATEGORY_LABELS: Readonly<Record<DiseaseCategory, string>> = {
  chronic: 'Chronic',
  occupational: 'Occupational',
};

interface ProjectRef {
  readonly id: string;
  readonly code: string;
  readonly name: string;
}

/** Observations are decrypted by the API for medical.screenings.view holders only. */
export interface Screening {
  readonly id: string;
  readonly screening_type: ScreeningType;
  readonly screened_on: string;
  readonly result: ScreeningResult;
  readonly observations: string | null;
  readonly screened_by: string | null;
  readonly project?: ProjectRef | null;
  readonly updated_at: string | null;
}

export interface ScreeningPayload {
  readonly screening_type: ScreeningType;
  readonly screened_on: string;
  readonly result: ScreeningResult;
  readonly observations: string | null;
  readonly screened_by: string | null;
}

export interface DiseaseTypeRef {
  readonly id: string;
  readonly name: string;
  readonly category: DiseaseCategory;
}

export interface Disease {
  readonly id: string;
  readonly disease_type: DiseaseTypeRef;
  readonly diagnosed_on: string | null;
  readonly is_active: boolean;
  readonly notes: string | null;
  readonly updated_at: string | null;
}

export interface DiseasePayload {
  readonly disease_type: string;
  readonly diagnosed_on: string | null;
  readonly is_active: boolean;
  readonly notes: string | null;
}

export interface HealthRegister {
  readonly id: string;
  readonly opened_on: string;
  readonly kept_by: string | null;
  readonly file: StoredFileMeta | null;
  readonly updated_at: string | null;
}

export interface HealthRegisterPayload {
  readonly opened_on: string;
  readonly kept_by: string | null;
}

/** "Summary only": the latest result per type, no notes. */
export type MedicalSummary = Readonly<
  Record<
    ScreeningType,
    {
      readonly screening_type: ScreeningType;
      readonly screened_on: string;
      readonly result: ScreeningResult;
    } | null
  >
>;

export interface MedicalOptions {
  readonly disease_types: readonly DiseaseTypeRef[];
}
export const EMPTY_MEDICAL_OPTIONS: MedicalOptions = { disease_types: [] };

export interface WorklistRow {
  readonly id: string;
  readonly employee_no: string;
  readonly full_name: string;
  readonly contract_type: ContractType;
  readonly project: ProjectRef | null;
  readonly position: string | null;
  readonly joining_date: string | null;
  readonly last_induction_on: string | null;
}

export interface WorklistQuery {
  readonly type: PendingScreening;
  readonly project: string | null;
  readonly employee_no: string;
  readonly name: string;
  readonly position: readonly string[];
  readonly page: number;
  readonly per_page: number;
}

export interface WorklistPage {
  readonly data: readonly WorklistRow[];
  readonly meta: {
    readonly current_page: number;
    readonly last_page: number;
    readonly per_page: number;
    readonly total: number;
    readonly counts: Readonly<Record<PendingScreening, number>>;
  };
}
