/** Mirrors backend App\Http\Resources\Erp\* (admin/erp-sync). */

export type ErpSyncStatus = 'queued' | 'running' | 'completed' | 'failed';
export type ErpSyncTrigger = 'schedule' | 'manual' | 'console';

export interface ErpSyncCounts {
  readonly read: number;
  readonly created: number;
  readonly updated: number;
  readonly unchanged: number;
  readonly transferred: number;
  readonly left: number;
  readonly not_added_left: number;
  readonly failed: number;
  readonly incomplete: number;
}

export interface ErpSyncRun {
  readonly id: string; // ULID
  readonly trigger: ErpSyncTrigger;
  readonly status: ErpSyncStatus;
  readonly dry_run: boolean;
  readonly counts: ErpSyncCounts | null;
  readonly errors_count?: number;
  readonly message: string | null;
  readonly started_by: string | null;
  readonly created_at: string | null;
  readonly started_at: string | null;
  readonly finished_at: string | null;
}

export interface ErpSyncError {
  readonly employee_no: string | null;
  readonly field: string | null;
  readonly message: string;
  readonly row_skipped: boolean;
}

export interface ErpSyncMeta {
  readonly current_page: number;
  readonly per_page: number;
  readonly total: number;
  readonly scheduled?: boolean;
  readonly every_minutes?: number;
  readonly last_success_at?: string | null;
}

export interface ErpSyncPage<T> {
  readonly data: readonly T[];
  readonly meta: ErpSyncMeta;
}
