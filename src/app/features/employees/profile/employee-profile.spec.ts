import { describe, expect, it } from 'vitest';

import { ComplianceSummary } from '../employees.models';
import { missingPartsLabel, sectionFromQuery } from './employee-profile.page';

const compliance = (missing: Partial<ComplianceSummary>): ComplianceSummary => ({
  induction_status: 'missing',
  last_induction_on: null,
  next_refresher_due: null,
  certificate_status: null,
  nearest_certificate_expiry: null,
  id_status: 'missing',
  nearest_id_expiry: null,
  missing_hr: false,
  missing_hse: false,
  missing_medical: false,
  ...missing,
});

describe('profile sections', () => {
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

describe('missingPartsLabel', () => {
  it('uses plain names, never department names', () => {
    const label = missingPartsLabel(
      compliance({ missing_hr: true, missing_hse: true, missing_medical: true }),
    );
    expect(label).toBe('Personal details, Induction & training, Health');
    expect(label).not.toMatch(/\bHR\b|\bHSE\b|Medical/);
  });

  it('says None when nothing is missing', () => {
    expect(missingPartsLabel(compliance({}))).toBe('None');
  });
});
