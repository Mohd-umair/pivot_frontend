import { displayDate } from '../../shared/util/dates';
import { DashboardAlerts, WorkItem, WorkList } from './dashboard.models';

export interface WorkRow {
  readonly name: string;
  /** Project and item, e.g. "P165 · Safety shoes". */
  readonly what: string;
  /** e.g. "expired 09-Nov-2026"; empty without a date. */
  readonly when: string;
  readonly action: { readonly label: string; readonly link: string[]; readonly query: Query };
}

type Query = Readonly<Record<string, string>>;

/** One list on a work card: a heading with its count, the first workers, and "View all". */
export interface WorkGroup {
  readonly key: string;
  readonly title: string;
  readonly tone: 'due' | 'overdue';
  readonly total: number;
  readonly rows: readonly WorkRow[];
  readonly empty: string;
  readonly link: string;
  readonly query: Query;
}

/** Workers waiting for a screening; null when the user may not see the medical worklist. */
export function screeningGroups(alerts: DashboardAlerts | null): WorkGroup[] | null {
  const pre = alerts?.screening_pre_employment;
  const post = alerts?.screening_post_induction;
  if (!pre || !post) return null;

  const group = (key: string, title: string, list: WorkList, word: string): WorkGroup => ({
    key,
    title,
    tone: 'due',
    total: list.total,
    rows: rows(list, word, (id) => review(id, 'health')),
    empty: 'Nobody is waiting.',
    link: '/medical',
    query: { type: key },
  });
  return [
    group('pre_employment', 'Pre-employment', pre, 'joined'),
    group('post_induction', 'Post-induction', post, 'inducted'),
  ];
}

/** PPE workers hold that needs replacing; null when the user may not see PPE. */
export function ppeGroups(
  alerts: DashboardAlerts | null,
  canGive: (projectId: string | null) => boolean,
): WorkGroup[] | null {
  const expired = alerts?.ppe_expired;
  const dueSoon = alerts?.ppe_due_soon;
  if (!expired || !dueSoon) return null;

  const action = (id: string, item: WorkItem): WorkRow['action'] =>
    canGive(item.project?.id ?? null)
      ? { label: 'Give PPE', link: ['/ppe/issue'], query: { employee: id } }
      : review(id, 'ppe');
  return [
    {
      key: 'expired',
      title: 'Expired',
      tone: 'overdue',
      total: expired.total,
      rows: rows(expired, 'expired', action),
      empty: 'No expired PPE.',
      link: '/ppe/expiring',
      query: { status: 'expired' },
    },
    {
      key: 'due_soon',
      title: 'Due soon',
      tone: 'due',
      total: dueSoon.total,
      rows: rows(dueSoon, 'expires', action),
      empty: 'Nothing expires soon.',
      link: '/ppe/expiring',
      query: { status: 'due_soon' },
    },
  ];
}

function review(employeeId: string, section: string): WorkRow['action'] {
  return { label: 'Review', link: ['/employees', employeeId], query: { section } };
}

function rows(
  list: WorkList,
  dateWord: string,
  action: (employeeId: string, item: WorkItem) => WorkRow['action'],
): WorkRow[] {
  return list.items.flatMap((item) => {
    const e = item.employee;
    if (!e) return [];
    const date = displayDate(item.date);
    return [
      {
        name: e.full_name,
        what: [item.project?.code ?? e.employee_no, item.label].filter(Boolean).join(' · '),
        when: date ? `${dateWord} ${date}` : '',
        action: action(e.id, item),
      },
    ];
  });
}
