import { Permission } from '../../../core/auth/auth.models';
import { ComplianceStatus } from '../../../shared/ui/status-pill';
import { displayDate } from '../../../shared/util/dates';
import { ComplianceSummary, Employee, allows } from '../employees.models';

/** The profile's sections, top to bottom. Each is an element id on the page. */
export const PROFILE_SECTIONS = [
  'summary',
  'personal',
  'training',
  'ppe',
  'health',
  'documents',
  'history',
] as const;
export type ProfileSection = (typeof PROFILE_SECTIONS)[number];

/** Sections that fold; Summary (employment) and Personal details are always open. */
export type FoldingSection = Exclude<ProfileSection, 'summary' | 'personal'>;
const FOLDING: readonly FoldingSection[] = ['training', 'ppe', 'health', 'documents', 'history'];
export const isFolding = (s: ProfileSection): s is FoldingSection =>
  (FOLDING as readonly string[]).includes(s);

/** Any of these opens the Induction & training section. */
export const TRAINING_VIEW: readonly Permission[] = [
  'safety.inductions.view',
  'safety.certificates.view',
  'safety.violations.view',
  'safety.incidents.view',
];
/** What can clear a training warning (induction or certificate missing or out of date). */
const TRAINING_CHANGE: readonly Permission[] = [
  'safety.inductions.add',
  'safety.inductions.edit',
  'safety.certificates.add',
  'safety.certificates.edit',
];
/** The confidential health records; `medical.summary.view` gives only the fitness results. */
export const HEALTH_VIEW: readonly Permission[] = [
  'medical.screenings.view',
  'medical.diseases.view',
  'medical.register.view',
];

/** Old `?tab=` values (from when the profile had tabs), so saved links still work. */
const LEGACY_TABS: Readonly<Record<string, ProfileSection>> = {
  overview: 'summary',
  hr: 'personal',
  hse: 'training',
  medical: 'health',
  documents: 'documents',
  history: 'history',
};

/** Reads `?section=` (or a legacy `?tab=`) into a known section, else null. */
export function sectionFromQuery(
  section: string | null,
  tab: string | null,
): ProfileSection | null {
  if (section && (PROFILE_SECTIONS as readonly string[]).includes(section)) {
    return section as ProfileSection;
  }
  return (tab && LEGACY_TABS[tab]) || null;
}

/** One-line status shown on a folded section's header. `warn` = something needs doing. */
export interface SectionStatus {
  readonly text: string;
  readonly warn: boolean;
}

const NEEDS_WORK: readonly ComplianceStatus[] = ['missing', 'overdue', 'due_soon'];
const needsWork = (s: ComplianceStatus | null | undefined): boolean =>
  !!s && NEEDS_WORK.includes(s);

function statusWords(s: ComplianceStatus, what: string, due: string | null): string {
  const on = due ? ` ${displayDate(due)}` : '';
  switch (s) {
    case 'valid':
      return `${what} in date`;
    case 'due_soon':
      return `${what} due${on}`;
    case 'overdue':
      return `${what} overdue${on ? ` since${on}` : ''}`;
    case 'missing':
      return `${what} missing`;
  }
}

/** Null when the user sees neither inductions nor certificates (only violations or incidents). */
export function trainingStatus(e: Employee): SectionStatus | null {
  const c = e.compliance;
  if (!c) return { text: 'Tracked for active employees only', warn: false };
  const parts: string[] = [];
  if (c.induction_status) {
    parts.push(statusWords(c.induction_status, 'Induction', c.next_refresher_due));
  }
  if (allows(e, 'safety.certificates.view')) {
    parts.push(
      c.certificate_status
        ? statusWords(c.certificate_status, 'Certificates', c.nearest_certificate_expiry)
        : 'No certificates',
    );
  }
  if (parts.length === 0) return null;
  const certWarn = c.certificate_status === 'overdue' || c.certificate_status === 'due_soon';
  return { text: parts.join(' · '), warn: needsWork(c.induction_status) || certWarn };
}

export function healthStatus(e: Employee): SectionStatus {
  const missing = e.compliance?.missing_medical ?? null;
  const scope = allows(e, ...HEALTH_VIEW) ? 'Confidential' : 'Fitness results only';
  // null = the user sees no screenings, or the worker is not active (nothing is tracked).
  const recorded = missing === null ? null : missing ? 'Not recorded yet' : 'Recorded';
  return { text: [recorded, scope].filter(Boolean).join(' · '), warn: missing === true };
}

/** Null when the user may not see ID documents (the section then holds only the photo). */
export function documentsStatus(e: Employee): SectionStatus | null {
  if (!allows(e, 'employees.documents.view')) return null;
  const c = e.compliance;
  const n = e.counts.documents;
  const parts = [
    n === null ? null : n === 0 ? 'No documents' : n === 1 ? '1 document' : `${n} documents`,
  ];
  if (c?.id_status) parts.push(statusWords(c.id_status, 'ID', c.nearest_id_expiry));
  return {
    text: parts.filter(Boolean).join(' · ') || 'Identity documents',
    warn: needsWork(c?.id_status),
  };
}

/**
 * Sections where something needs doing AND this user can do it, top to
 * bottom. The profile opens only the first, so a new worker's page (where
 * everything is still missing) is not one long list again.
 */
export function sectionsNeedingAction(e: Employee): FoldingSection[] {
  const out: FoldingSection[] = [];
  if (allows(e, ...TRAINING_CHANGE) && trainingStatus(e)?.warn) out.push('training');
  if (allows(e, 'medical.screenings.add', 'medical.screenings.edit') && healthStatus(e).warn) {
    out.push('health');
  }
  if (
    allows(e, 'employees.documents.add', 'employees.documents.edit') &&
    documentsStatus(e)?.warn
  ) {
    out.push('documents');
  }
  return out;
}

export interface MissingPart {
  readonly section: ProfileSection;
  readonly label: string;
}

/**
 * Parts of the record still to fill in, top to bottom, each with the section
 * that holds it. The API sends null for a part the user may not see, so it is left out.
 */
export function missingParts(c: ComplianceSummary): MissingPart[] {
  const out: MissingPart[] = [];
  if (c.missing_hr) out.push({ section: 'personal', label: 'Personal details' });
  if (c.missing_hse) out.push({ section: 'training', label: 'Induction & training' });
  if (c.missing_medical) out.push({ section: 'health', label: 'Health' });
  return out;
}

export interface OverallCompliance {
  readonly label: string;
  readonly tone: 'success' | 'warning' | 'danger';
}

/**
 * One word for the Compliance card: anything missing or overdue makes the
 * worker not compliant; something due soon needs attention. Only the parts
 * this user may see count (the rest is null); null when there is none.
 */
export function overallCompliance(c: ComplianceSummary): OverallCompliance | null {
  const statuses = [c.id_status, c.induction_status, c.certificate_status].filter(
    (s) => s !== null,
  );
  if (statuses.length === 0) return null;
  if (statuses.some((s) => s === 'missing' || s === 'overdue')) {
    return { label: 'Not compliant', tone: 'danger' };
  }
  if (statuses.includes('due_soon')) return { label: 'Due soon', tone: 'warning' };
  return { label: 'Compliant', tone: 'success' };
}

/** Whole years between a date of birth and today; null when unknown. */
export function ageInYears(dateOfBirth: string | null, today: Date = new Date()): number | null {
  if (!dateOfBirth) return null;
  const [y, m, d] = dateOfBirth.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return null;
  let age = today.getFullYear() - y;
  const beforeBirthday =
    today.getMonth() + 1 < m || (today.getMonth() + 1 === m && today.getDate() < d);
  if (beforeBirthday) age -= 1;
  return age >= 0 ? age : null;
}

/**
 * Sections this user opened by hand, remembered in the browser per user so
 * the profile opens the way they like it. Bad or missing storage = none.
 */
export class OpenSectionsStore {
  constructor(
    private readonly storage: Pick<Storage, 'getItem' | 'setItem'>,
    private readonly userId: string,
  ) {}

  private get key(): string {
    return `ir.profile.open.${this.userId}`;
  }

  read(): FoldingSection[] {
    try {
      const raw: unknown = JSON.parse(this.storage.getItem(this.key) ?? '[]');
      return Array.isArray(raw) ? raw.filter((s): s is FoldingSection => FOLDING.includes(s)) : [];
    } catch {
      return [];
    }
  }

  write(open: readonly FoldingSection[]): void {
    try {
      this.storage.setItem(this.key, JSON.stringify(open));
    } catch {
      // Storage full or blocked: the choice just isn't remembered.
    }
  }
}
