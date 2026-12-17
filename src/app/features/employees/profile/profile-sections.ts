import { ComplianceStatus } from '../../../shared/ui/status-pill';
import { displayDate } from '../../../shared/util/dates';
import { Employee } from '../employees.models';

/** The profile's sections, top to bottom. Each is an element id on the page. */
export const PROFILE_SECTIONS = [
  'summary',
  'personal',
  'training',
  'health',
  'documents',
  'history',
] as const;
export type ProfileSection = (typeof PROFILE_SECTIONS)[number];

/** Sections that fold; Summary is always open. */
export type FoldingSection = Exclude<ProfileSection, 'summary'>;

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

export function personalStatus(e: Employee): SectionStatus {
  const parts = [
    e.nationality?.name,
    e.date_of_birth ? `Born ${displayDate(e.date_of_birth)}` : null,
    e.primary_contact
      ? `Emergency contact: ${e.primary_contact.contact_name}`
      : 'No emergency contact',
  ];
  return {
    text: parts.filter(Boolean).join(' · '),
    warn: !e.primary_contact || !!e.compliance?.missing_hr,
  };
}

export function trainingStatus(e: Employee): SectionStatus {
  const c = e.compliance;
  if (!c) return { text: 'Tracked for active employees only', warn: false };
  const parts = [statusWords(c.induction_status, 'Induction', c.next_refresher_due)];
  parts.push(
    c.certificate_status
      ? statusWords(c.certificate_status, 'Certificates', c.nearest_certificate_expiry)
      : 'No certificates',
  );
  const certWarn = c.certificate_status === 'overdue' || c.certificate_status === 'due_soon';
  return { text: parts.join(' · '), warn: needsWork(c.induction_status) || certWarn };
}

export function healthStatus(e: Employee): SectionStatus {
  const missing = !!e.compliance?.missing_medical;
  const scope = e.abilities.medical_view ? 'Confidential' : 'Fitness results only';
  return { text: `${missing ? 'Not recorded yet' : 'Recorded'} · ${scope}`, warn: missing };
}

export function documentsStatus(e: Employee): SectionStatus {
  const c = e.compliance;
  const n = e.counts.documents;
  const parts = [
    n === null ? null : n === 0 ? 'No documents' : n === 1 ? '1 document' : `${n} documents`,
  ];
  if (c) parts.push(statusWords(c.id_status, 'ID', c.nearest_id_expiry));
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
  const a = e.abilities;
  const out: FoldingSection[] = [];
  if (a.update && personalStatus(e).warn) out.push('personal');
  if (a.hse_edit && trainingStatus(e).warn) out.push('training');
  if (a.medical_edit && healthStatus(e).warn) out.push('health');
  if (a.update && documentsStatus(e).warn) out.push('documents');
  return out;
}

/**
 * Plain names of the parts of the record still to fill in, or 'None'. Parts
 * the user cannot see (`visible`) are left out.
 */
export function missingPartsLabel(
  c: NonNullable<Employee['compliance']>,
  visible: { readonly training: boolean; readonly health: boolean } = {
    training: true,
    health: true,
  },
): string {
  const parts = [
    c.missing_hr && 'Personal details',
    visible.training && c.missing_hse && 'Induction & training',
    visible.health && c.missing_medical && 'Health',
  ];
  return parts.filter((p): p is string => !!p).join(', ') || 'None';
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
      return Array.isArray(raw)
        ? raw.filter((s): s is FoldingSection => PROFILE_SECTIONS.includes(s) && s !== 'summary')
        : [];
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
