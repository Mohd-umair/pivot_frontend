import { ImportBatch, ImportStatus } from './imports.gateway';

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
