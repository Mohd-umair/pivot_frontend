import {
  ContractType,
  EmployeeFilters,
  EmployeeStatus,
  NO_FILTERS,
  SortKey,
} from '../employees.models';
import { ComplianceStatus } from '../../../shared/ui/status-pill';

/** Grid column id -> API sort key. Columns not listed cannot be sorted on the server. */
export const SORTABLE_COLUMNS: Readonly<Record<string, SortKey>> = {
  employee_no: 'employee_no',
  full_name: 'full_name',
  contract_type: 'contract_type',
  status: 'status',
  joining_date: 'joining_date',
  position: 'position',
  project: 'project',
};

export interface GridSort {
  readonly colId: string;
  readonly sort: 'asc' | 'desc' | null | undefined;
}

/** AG Grid's sort model -> the API's single sort (first sortable column wins). */
export function toApiSort(model: readonly GridSort[]): {
  sort: SortKey | null;
  direction: 'asc' | 'desc' | null;
} {
  for (const s of model) {
    const key = SORTABLE_COLUMNS[s.colId];
    if (key && s.sort) return { sort: key, direction: s.sort };
  }
  return { sort: null, direction: null };
}

/** AG Grid infinite-model block -> API page (blocks are exactly one page). */
export function blockToPage(startRow: number, blockSize: number): number {
  return Math.floor(startRow / blockSize) + 1;
}

/** Filters that differ from "nothing selected" (search excluded: it has its own box). */
export function activeFilterCount(filters: EmployeeFilters): number {
  return (
    filters.project.length +
    filters.position.length +
    filters.contract_type.length +
    filters.status.length +
    (filters.compliance ? 1 : 0)
  );
}

/* ---------------------------------------------------------------- views */

export interface SavedView {
  readonly name: string;
  /** Search text is NOT saved: it may contain a person's name (personal data). */
  readonly filters: Omit<EmployeeFilters, 'search'>;
  readonly hiddenColumns: readonly string[];
  readonly sort: GridSort | null;
}

const MAX_VIEWS = 20;
const CONTRACTS: readonly ContractType[] = ['LABOUR', 'STAFF'];
const STATUSES: readonly EmployeeStatus[] = ['active', 'on_leave', 'left'];
const COMPLIANCE: readonly ComplianceStatus[] = ['valid', 'due_soon', 'overdue', 'missing'];

/**
 * Saved grid views in localStorage, one list per signed-in user. Stored
 * data is re-validated on read (it is user-editable), so a tampered entry
 * is dropped instead of breaking the page.
 */
export class SavedViewsStore {
  constructor(
    private readonly storage: Pick<Storage, 'getItem' | 'setItem'>,
    private readonly userId: string,
  ) {}

  private get key(): string {
    return `ir.employeeViews.${this.userId}`;
  }

  list(): SavedView[] {
    let raw: unknown;
    try {
      raw = JSON.parse(this.storage.getItem(this.key) ?? '[]');
    } catch {
      return [];
    }
    return Array.isArray(raw) ? raw.map(parseView).filter((v): v is SavedView => v !== null) : [];
  }

  /** Saves (or replaces, by name, case-insensitively) and returns the new list. */
  save(view: SavedView): SavedView[] {
    // Same sanitising as on read: drops unknown keys such as a search text.
    const clean = parseView(view);
    if (!clean) return this.list();
    const name = clean.name;
    const others = this.list().filter((v) => v.name.toLowerCase() !== name.toLowerCase());
    const views = [...others, clean]
      .sort((a, b) => a.name.localeCompare(b.name))
      .slice(0, MAX_VIEWS);
    this.storage.setItem(this.key, JSON.stringify(views));
    return views;
  }

  remove(name: string): SavedView[] {
    const views = this.list().filter((v) => v.name !== name);
    this.storage.setItem(this.key, JSON.stringify(views));
    return views;
  }
}

function strings(value: unknown, allowed?: readonly string[]): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((v): v is string => typeof v === 'string' && v.length <= 30)
    .filter((v) => !allowed || allowed.includes(v))
    .slice(0, 50);
}

function parseView(value: unknown): SavedView | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;
  if (typeof v['name'] !== 'string' || !v['name'].trim()) return null;
  const f = (
    typeof v['filters'] === 'object' && v['filters'] !== null ? v['filters'] : {}
  ) as Record<string, unknown>;
  const sort = v['sort'] as Record<string, unknown> | null | undefined;
  const compliance = f['compliance'];
  return {
    name: v['name'].trim().slice(0, 60),
    filters: {
      project: strings(f['project']),
      position: strings(f['position']),
      contract_type: strings(f['contract_type'], CONTRACTS) as ContractType[],
      status: strings(f['status'], STATUSES) as EmployeeStatus[],
      compliance: COMPLIANCE.includes(compliance as ComplianceStatus)
        ? (compliance as ComplianceStatus)
        : NO_FILTERS.compliance,
    },
    hiddenColumns: strings(v['hiddenColumns']),
    sort:
      sort &&
      typeof sort['colId'] === 'string' &&
      SORTABLE_COLUMNS[sort['colId']] &&
      (sort['sort'] === 'asc' || sort['sort'] === 'desc')
        ? { colId: sort['colId'], sort: sort['sort'] }
        : null,
  };
}
