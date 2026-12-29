import { describe, expect, it } from 'vitest';

import { ComplianceSummary, Employee } from '../employees.models';
import { initialsOf } from '../../../shared/ui/entity-header';
import {
  OpenSectionsStore,
  ageInYears,
  documentsStatus,
  missingParts,
  missingPartsLabel,
  overallCompliance,
  personalStatus,
  sectionFromQuery,
  sectionsNeedingAction,
  trainingStatus,
} from './profile-sections';

const compliance = (over: Partial<ComplianceSummary> = {}): ComplianceSummary => ({
  induction_status: 'valid',
  last_induction_on: '2026-12-01',
  next_refresher_due: '2027-12-01',
  certificate_status: null,
  nearest_certificate_expiry: null,
  id_status: 'valid',
  nearest_id_expiry: null,
  missing_hr: false,
  missing_hse: false,
  missing_medical: false,
  ...over,
});

const NONE = {
  update: false,
  delete: false,
  view_sensitive: false,
  hse_view: false,
  hse_edit: false,
  ppe_view: false,
  ppe_issue: false,
  qr_add: false,
  qr_delete: false,
  qr_print: false,
  medical_view: false,
  medical_edit: false,
  medical_summary: false,
};

const employee = (over: Partial<Employee> = {}): Employee =>
  ({
    id: '01J',
    employee_no: '10017',
    full_name: 'Test Worker',
    contract_type: 'LABOUR',
    status: 'active',
    blood_group: null,
    joining_date: null,
    position: null,
    project: null,
    compliance: compliance(),
    date_of_birth: null,
    nationality: null,
    department: null,
    previous_engagement_note: null,
    other_info: null,
    photo: null,
    helmet_tag: null,
    primary_contact: { contact_name: 'Ram', relationship: null, phone: '050' },
    counts: { documents: 2, contacts: 1 },
    created_at: null,
    updated_at: null,
    abilities: NONE,
    ...over,
  }) as Employee;

describe('sectionFromQuery', () => {
  it('reads ?section= first', () => {
    expect(sectionFromQuery('health', 'hse')).toBe('health');
  });

  it('maps old ?tab= links to the new sections', () => {
    expect(sectionFromQuery(null, 'hse')).toBe('training');
    expect(sectionFromQuery(null, 'hr')).toBe('personal');
    expect(sectionFromQuery(null, 'medical')).toBe('health');
    expect(sectionFromQuery(null, 'documents')).toBe('documents');
  });

  it('ignores unknown values', () => {
    expect(sectionFromQuery('nope', 'nope')).toBeNull();
    expect(sectionFromQuery(null, null)).toBeNull();
  });
});

describe('section status lines', () => {
  it('never uses department names', () => {
    const c = compliance({ missing_hr: true, missing_hse: true, missing_medical: true });
    const e = employee({ compliance: c });
    for (const text of [
      missingPartsLabel(c),
      personalStatus(e).text,
      trainingStatus(e).text,
      documentsStatus(e).text,
    ]) {
      expect(text).not.toMatch(/\bHR\b|\bHSE\b|Medical/);
    }
    expect(missingPartsLabel(c)).toBe('Personal details, Induction & training, Health');
  });

  it('flags a missing induction and no emergency contact', () => {
    const e = employee({
      primary_contact: null,
      compliance: compliance({ induction_status: 'missing' }),
    });
    expect(trainingStatus(e)).toEqual({
      text: 'Induction missing · No certificates',
      warn: true,
    });
    expect(personalStatus(e).text).toContain('No emergency contact');
    expect(personalStatus(e).warn).toBe(true);
  });

  it('leaves out parts the user cannot see in "still to fill in"', () => {
    const c = compliance({ missing_hr: true, missing_hse: true, missing_medical: true });
    expect(missingPartsLabel(c, { training: false, health: true })).toBe(
      'Personal details, Health',
    );
    expect(
      missingPartsLabel(compliance({ missing_hse: true }), { training: false, health: true }),
    ).toBe('None');
  });

  it('is calm when everything is in date', () => {
    const e = employee();
    expect(trainingStatus(e).warn).toBe(false);
    expect(documentsStatus(e)).toEqual({ text: '2 documents · ID in date', warn: false });
  });
});

describe('sectionsNeedingAction', () => {
  const pending = employee({
    primary_contact: null,
    compliance: compliance({ induction_status: 'missing', missing_medical: true }),
  });

  it('opens only sections this user can act on', () => {
    expect(sectionsNeedingAction(pending)).toEqual([]);
    expect(sectionsNeedingAction({ ...pending, abilities: { ...NONE, hse_edit: true } })).toEqual([
      'training',
    ]);
    expect(
      sectionsNeedingAction({ ...pending, abilities: { ...NONE, medical_edit: true } }),
    ).toEqual(['health']);
  });

  it('opens nothing when nothing is pending', () => {
    const all = { ...NONE, update: true, hse_edit: true, medical_edit: true };
    expect(sectionsNeedingAction(employee({ abilities: all }))).toEqual([]);
  });
});

describe('OpenSectionsStore', () => {
  const memory = () => {
    const data = new Map<string, string>();
    return {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
    };
  };

  it('remembers per user and drops unknown values', () => {
    const storage = memory();
    new OpenSectionsStore(storage, 'u1').write(['training', 'history']);
    expect(new OpenSectionsStore(storage, 'u1').read()).toEqual(['training', 'history']);
    expect(new OpenSectionsStore(storage, 'u2').read()).toEqual([]);
    storage.setItem('ir.profile.open.u3', '["summary","nope","health"]');
    expect(new OpenSectionsStore(storage, 'u3').read()).toEqual(['health']);
  });

  it('survives broken storage', () => {
    const storage = memory();
    storage.setItem('ir.profile.open.u1', '{not json');
    expect(new OpenSectionsStore(storage, 'u1').read()).toEqual([]);
  });
});

describe('missingParts', () => {
  it('names each part with the section that holds it, only parts the user can see', () => {
    const c = compliance({ missing_hr: true, missing_hse: true, missing_medical: true });
    expect(missingParts(c)).toEqual([
      { section: 'personal', label: 'Personal details' },
      { section: 'training', label: 'Induction & training' },
      { section: 'health', label: 'Health' },
    ]);
    expect(missingParts(c, { training: false, health: false })).toEqual([
      { section: 'personal', label: 'Personal details' },
    ]);
    expect(missingParts(compliance())).toEqual([]);
  });
});

describe('overallCompliance', () => {
  it('is not compliant when anything visible is missing or overdue', () => {
    expect(overallCompliance(compliance({ induction_status: 'missing' }), true)).toEqual({
      label: 'Not compliant',
      tone: 'danger',
    });
    // The medical team does not see training, so a missing induction does not count for them.
    expect(overallCompliance(compliance({ induction_status: 'missing' }), false).label).toBe(
      'Compliant',
    );
    expect(overallCompliance(compliance({ id_status: 'due_soon' }), false).label).toBe('Due soon');
  });
});

describe('ageInYears', () => {
  const today = new Date(2026, 11, 17);
  it('counts whole years and handles birthdays later in the year', () => {
    expect(ageInYears('1962-12-14', today)).toBe(64);
    expect(ageInYears('1962-12-18', today)).toBe(63);
    expect(ageInYears(null, today)).toBeNull();
    expect(ageInYears('nonsense', today)).toBeNull();
  });
});

describe('initialsOf', () => {
  it('takes the first and last word', () => {
    expect(initialsOf('Mukh Lal Ram Singh')).toBe('MS');
    expect(initialsOf('admin')).toBe('AD');
    expect(initialsOf('  ')).toBe('?');
  });
});
