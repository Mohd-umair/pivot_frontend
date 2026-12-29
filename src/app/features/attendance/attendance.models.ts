import { Project } from '../../core/project/project.models';
import { EmployeeSummary } from '../../shared/employee/employee-details';

/** Mirrors backend App\Http\Resources\Attendance\* and AttendanceSyncRunner::status(). */

/** The last copy of the punches from the attendance system. */
export interface AttendanceSyncStatus {
  readonly running: boolean;
  readonly failed_message: string | null;
  readonly last_success_at: string | null;
  /** The punches are in, but missing times could not be read from the ERP. */
  readonly erp_failed: boolean;
  /** Employee numbers that punched but are not in this app. */
  readonly unknown_people: number;
  readonly scheduled: boolean;
  readonly every_minutes: number;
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

/** One person's working day, worked out from the punches. */
export interface WorkDayRow {
  readonly id: string;
  readonly punch_no: string;
  /** null: not an employee (a supplier worker, or not known). */
  readonly employee: {
    readonly id: string;
    readonly full_name: string;
    readonly position: string | null;
    readonly contract_type: string;
    readonly can_open: boolean;
  } | null;
  /** Set when the punch number is a worker of a labour supplier. */
  readonly supplier_worker: {
    readonly name: string;
    readonly supplier: string;
    readonly trade: string | null;
  } | null;
  /** Where they worked; null when a shared gate does not tell. */
  readonly project: Project | null;
  /** Set only when it is another project than the one they worked on. */
  readonly own_project: Project | null;
  readonly work_date: string;
  readonly shift: 'day' | 'night';
  readonly in_at: string;
  readonly out_at: string | null;
  readonly minutes: number | null;
  readonly punches: number;
  readonly in_device: string | null;
  readonly out_device: string | null;
  /** The time that comes from the timekeeper's ERP record. */
  readonly from_erp: 'in' | 'out' | null;
  /** The out that does not count, when the last punch and the ERP out are over an hour apart. */
  readonly other_out: {
    readonly from: 'punch' | 'erp';
    readonly out_at: string;
    readonly minutes: number;
  } | null;
  /** The timekeeper entered the times by hand. */
  readonly correction: { readonly reason: string; readonly by: string | null } | null;
  /** The shift is over and in or out is still missing. */
  readonly incomplete: boolean;
  /** Incomplete, but the ERP record can still arrive. */
  readonly waiting_for_erp: boolean;
}

export interface DailyAttendanceQuery {
  readonly date: string;
  readonly project: string | null;
  readonly who: 'labour' | 'staff' | 'supplier' | 'unknown' | null;
  readonly show: 'incomplete' | 'erp' | 'out_differs' | 'night' | 'corrected' | null;
  readonly search: string;
}

export interface DailyAttendancePage {
  readonly data: readonly WorkDayRow[];
  readonly meta: { readonly total: number };
  readonly totals: {
    readonly present: number;
    readonly labour: number;
    readonly staff: number;
    readonly supplier: number;
    readonly unknown: number;
    readonly night: number;
    readonly incomplete: number;
    readonly out_differs: number;
  };
  /** The first day there is attendance for. */
  readonly first_day: string | null;
  readonly sync: AttendanceSyncStatus;
}

/** 635 minutes => "10 h 35 min". */
export function workedHours(minutes: number | null): string {
  return minutes === null ? '—' : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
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
