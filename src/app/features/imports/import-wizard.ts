import { EmployeeOptions } from '../employees/employees.models';
import { projectLabel } from '../../shared/util/project-label';
import {
  ImportBatch,
  ImportStatus,
  ImportSummary,
  MatchableField,
  UnknownValue,
  ValueChoice,
} from './imports.gateway';

export type WizardStep = 'upload' | 'review' | 'confirm' | 'run';

/** Statuses that change on the server without user action (poll them). */
export function isInFlight(status: ImportStatus): boolean {
  return status === 'analysing' || status === 'processing';
}

/**
 * Which wizard screen a batch belongs on. A failed batch that never started
 * is back on review (fix the mapping or re-upload); one that started shows
 * its run result.
 */
export function stepFor(batch: ImportBatch | null, confirming: boolean): WizardStep {
  if (!batch) return 'upload';
  if (batch.status === 'processing' || batch.status === 'completed') return 'run';
  if (batch.status === 'failed' && batch.started_at) return 'run';
  if (batch.status === 'previewed' && confirming && batch.summary?.ready) return 'confirm';
  return 'review';
}

/** Mapping edits differ from what the server last analysed. */
export function mappingChanged(
  current: Readonly<Record<string, number | null>>,
  analysed: Readonly<Record<string, number | null>> | undefined,
): boolean {
  if (!analysed) return false;
  const keys = new Set([...Object.keys(current), ...Object.keys(analysed)]);
  return [...keys].some((k) => (current[k] ?? null) !== (analysed[k] ?? null));
}

export const MAX_UPLOAD_MB = 20;

/** Client-side check before uploading (the API validates again). */
export function uploadProblem(file: { name: string; size: number }): string | null {
  if (!/\.xlsx$/i.test(file.name)) return 'Choose the HR list as an Excel .xlsx file.';
  if (file.size === 0) return 'This file is empty.';
  if (file.size > MAX_UPLOAD_MB * 1024 * 1024)
    return `The file is larger than ${MAX_UPLOAD_MB} MB.`;
  return null;
}

/** Same text for the server: case and extra spaces do not count. */
export const valueKey = (field: string, text: string): string =>
  `${field}|${text.trim().replace(/\s+/g, ' ').toLowerCase()}`;

/** What was chosen so far, by valueKey. A missing entry = nothing chosen. */
export type Choices = Readonly<Record<string, ValueChoice>>;

/** The choices the server used for its last preview. */
export function choicesOf(summary: ImportSummary | null): Choices {
  const out: Record<string, ValueChoice> = {};
  for (const [field, texts] of Object.entries(summary?.choices ?? {})) {
    for (const [text, value] of Object.entries(texts)) {
      out[valueKey(field, text)] = { field: field as MatchableField, text, value };
    }
  }
  return out;
}

export function choicesChanged(current: Choices, analysed: Choices): boolean {
  const keys = new Set([...Object.keys(current), ...Object.keys(analysed)]);
  return [...keys].some((k) => current[k]?.value !== analysed[k]?.value);
}

export interface ValueOption {
  readonly value: string;
  readonly label: string;
}

const MATCH_LABELS: Record<MatchableField, string> = {
  contract_type: 'Contract types',
  project: 'Projects',
  position: 'Positions',
  department: 'Departments',
  nationality: 'Nationalities',
  blood_group: 'Blood groups',
};

/** What happens to a value nobody matched. */
const UNMATCHED: Record<MatchableField, string> = {
  contract_type: 'Not known: rows are skipped',
  project: 'Create as new',
  position: 'Create as new',
  department: 'Create as new',
  nationality: 'Not known: left empty',
  blood_group: 'Not known: left empty',
};

export interface ValueGroup {
  readonly field: MatchableField;
  readonly label: string;
  readonly unmatched: string;
  readonly values: readonly UnknownValue[];
}

export function groupValues(values: readonly UnknownValue[]): readonly ValueGroup[] {
  return (Object.keys(MATCH_LABELS) as MatchableField[])
    .map((field) => ({
      field,
      label: MATCH_LABELS[field],
      unmatched: UNMATCHED[field],
      values: values.filter((v) => v.field === field),
    }))
    .filter((g) => g.values.length > 0);
}

/** The records of the app a value can be matched to. */
export function matchOptions(field: MatchableField, o: EmployeeOptions): readonly ValueOption[] {
  switch (field) {
    case 'project':
      return o.projects.map((p) => ({ value: p.id, label: projectLabel(p) }));
    case 'position':
      return o.positions.map((p) => ({ value: p.id, label: p.title }));
    case 'department':
      return o.departments.map((d) => ({ value: d.id, label: d.name }));
    case 'nationality':
      return o.nationalities.map((n) => ({ value: n.code, label: n.name }));
    case 'contract_type':
      return o.contract_types.map((c) => ({ value: c, label: c === 'STAFF' ? 'Staff' : 'Labour' }));
    case 'blood_group':
      return o.blood_groups.map((b) => ({ value: b, label: b }));
  }
}
