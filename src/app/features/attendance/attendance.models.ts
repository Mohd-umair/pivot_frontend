import { Project } from '../../core/project/project.models';
import { EmployeeSummary } from '../../shared/employee/employee-details';
import { projectShort } from '../../shared/util/project-label';

/** Mirrors backend App\Http\Resources\Attendance\* and AttendanceSyncRunner::status(). */

/** The last copy of the punches from the attendance system. */
export interface AttendanceSyncStatus {
  readonly running: boolean;
  readonly failed_message: string | null;
  readonly last_success_at: string | null;
  /** Employee numbers that punched but are not in this app. */
  readonly unknown_people: number;
  readonly scheduled: boolean;
  readonly every_minutes: number;
}

export interface MovedHint {
  readonly workers: number;
  readonly others: number;
  /** Where most of the others belong, biggest first. */
  readonly projects: readonly Project[];
}

export interface PunchDevice {
  readonly id: string; // ULID
  readonly serial: string;
  readonly name: string | null;
  readonly area: string | null;
  /** false = its punches are left out. */
  readonly counted: boolean;
  readonly projects: readonly Project[];
  /** Project ids read from the device name; absent in the answer to a save. */
  readonly suggested?: readonly string[];
  /** Renamed after its projects were set. */
  readonly name_changed: boolean;
  readonly clock_wrong: boolean;
  /** Most workers there belong to other projects; absent in the answer to a save. */
  readonly maybe_moved?: MovedHint | null;
  readonly last_punch_at: string | null;
}

export interface PunchDevicesAnswer {
  readonly data: readonly PunchDevice[];
  readonly projects: readonly Project[];
  readonly sync: AttendanceSyncStatus;
}

export interface PunchDevicePayload {
  readonly counted: boolean;
  readonly projects: readonly string[];
}

/** A worker whose latest punches are at another site than their current project. */
export interface OtherSiteRow {
  readonly employee: {
    readonly id: string;
    readonly employee_no: string;
    readonly full_name: string;
    readonly position: string | null;
  };
  readonly project: Project | null;
  readonly site: { readonly device: string; readonly projects: readonly Project[] };
  readonly days: number;
  readonly since: string;
  readonly last_punch_at: string;
}

export interface OtherSiteQuery {
  readonly project: string | null;
  readonly min_days: number;
  readonly search: string;
}

export interface OtherSitePage {
  readonly data: readonly OtherSiteRow[];
  readonly meta: { readonly total: number };
  /** `request`: away long enough for a transfer request (`request_days` or more in a row). */
  readonly totals: { readonly away: number; readonly request: number };
  readonly request_days: number;
  readonly devices_without_project: number;
  readonly sync: AttendanceSyncStatus;
}

export type DeviceState = 'ready' | 'needs_project' | 'not_counted';

export function deviceState(d: PunchDevice): DeviceState {
  if (!d.counted) return 'not_counted';
  return d.projects.length > 0 ? 'ready' : 'needs_project';
}

/** "8 of 12 workers here belong to P172. Was this machine moved?" */
export function movedQuestion(h: MovedHint): string {
  return `${h.others} of ${h.workers} workers here belong to other projects, mostly ${h.projects.map(projectShort).join(', ')}. Was this machine moved?`;
}

/** Counted devices without a project whose name says which one: what "Use suggestions" would set. */
export function suggestible(devices: readonly PunchDevice[]): number {
  return devices.filter((d) => deviceState(d) === 'needs_project' && (d.suggested?.length ?? 0) > 0)
    .length;
}

export type TransferList = 'waiting' | 'decided' | 'erp';

/** Raised from punches; the worker moves only when someone presses OK. */
export interface TransferRequestRow {
  readonly id: string;
  readonly status: 'pending' | 'approved' | 'rejected' | 'withdrawn';
  readonly employee: EmployeeSummary & {
    readonly id: string;
    /** false: the worker is still on a project this user cannot see. */
    readonly can_open: boolean;
  };
  readonly from_project: Project | null;
  readonly to_project: Project | null;
  readonly site: { readonly device: string; readonly projects: readonly Project[] };
  /** Where this user may send the worker. */
  readonly choices: readonly Project[];
  readonly days: number;
  readonly since: string;
  readonly last_punch_at: string;
  readonly decided_at: string | null;
  readonly decided_by: string | null;
  readonly note: string | null;
}

export interface TransferRequestQuery {
  readonly list: TransferList;
  readonly project: string | null;
  readonly search: string;
}

export interface TransferRequestPage {
  readonly data: readonly TransferRequestRow[];
  readonly meta: { readonly total: number };
  readonly totals: { readonly waiting: number; readonly erp: number };
}
