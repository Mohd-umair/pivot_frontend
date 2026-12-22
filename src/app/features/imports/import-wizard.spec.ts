import { describe, expect, it } from 'vitest';

import { EMPTY_OPTIONS } from '../employees/employees.models';
import {
  choicesChanged,
  choicesOf,
  groupValues,
  isInFlight,
  mappingChanged,
  matchOptions,
  stepFor,
  uploadProblem,
  valueKey,
} from './import-wizard';
import { ImportBatch } from './imports.gateway';

const batch = (over: Partial<ImportBatch>): ImportBatch => ({
  id: '01IMPORT',
  status: 'previewed',
  file_name: 'hr.xlsx',
  total_rows: 20,
  ok_rows: 0,
  failed_rows: 0,
  progress: 0,
  summary: { ready: true },
  created_by: 'Admin',
  created_at: null,
  started_at: null,
  finished_at: null,
  ...over,
});

describe('import wizard', () => {
  it('polls only while the server is working', () => {
    expect(isInFlight('analysing')).toBe(true);
    expect(isInFlight('processing')).toBe(true);
    expect(isInFlight('previewed')).toBe(false);
    expect(isInFlight('completed')).toBe(false);
  });

  it('shows the screen that matches the batch', () => {
    expect(stepFor(null, false)).toBe('upload');
    expect(stepFor(batch({ status: 'analysing' }), false)).toBe('review');
    expect(stepFor(batch({}), false)).toBe('review');
    expect(stepFor(batch({}), true)).toBe('confirm');
    // Not ready (e.g. a required column is not mapped): cannot reach confirm.
    expect(stepFor(batch({ summary: { ready: false } }), true)).toBe('review');
    expect(stepFor(batch({ status: 'processing' }), false)).toBe('run');
    expect(stepFor(batch({ status: 'completed' }), false)).toBe('run');
    // Failed while analysing -> back to review; failed while running -> result.
    expect(stepFor(batch({ status: 'failed' }), false)).toBe('review');
    expect(stepFor(batch({ status: 'failed', started_at: '2026-12-15T08:00:00Z' }), false)).toBe(
      'run',
    );
  });

  it('detects mapping edits', () => {
    const analysed = { employee_no: 0, full_name: 1, position: null };
    expect(mappingChanged({ ...analysed }, analysed)).toBe(false);
    expect(mappingChanged({ ...analysed, position: 4 }, analysed)).toBe(true);
    expect(mappingChanged({ employee_no: 0, full_name: 1 }, analysed)).toBe(false);
    expect(mappingChanged({ employee_no: 2 }, undefined)).toBe(false);
  });

  it('checks the file before uploading', () => {
    expect(uploadProblem({ name: 'HR List.XLSX', size: 1000 })).toBeNull();
    expect(uploadProblem({ name: 'list.csv', size: 1000 })).toContain('.xlsx');
    expect(uploadProblem({ name: 'list.xlsx', size: 0 })).toContain('empty');
    expect(uploadProblem({ name: 'list.xlsx', size: 21 * 1024 * 1024 })).toContain('20 MB');
  });

  it('reads the choices of the last preview and notices edits', () => {
    const analysed = choicesOf({ choices: { nationality: { cam: 'CM', zzz: null } } });
    const key = valueKey('nationality', ' CAM ');
    expect(analysed[key].value).toBe('CM');
    expect(
      choicesChanged(analysed, choicesOf({ choices: { nationality: { cam: 'CM', zzz: null } } })),
    ).toBe(false);
    expect(
      choicesChanged(
        { ...analysed, [key]: { field: 'nationality', text: 'CAM', value: 'KH' } },
        analysed,
      ),
    ).toBe(true);
    // "Leave empty" is a choice, not the same as nothing chosen.
    expect(choicesChanged({ [key]: analysed[key] }, analysed)).toBe(true);
    expect(choicesOf({})).toEqual({});
  });

  it('groups unknown values and offers the records of that field', () => {
    const groups = groupValues([
      { field: 'nationality', text: 'CAM', rows: 2 },
      { field: 'project', text: 'Bali', rows: 9 },
    ]);
    expect(groups.map((g) => g.label)).toEqual(['Projects', 'Nationalities']);
    const options = { ...EMPTY_OPTIONS, nationalities: [{ code: 'CM', name: 'Cameroon' }] };
    expect(matchOptions('nationality', options)).toEqual([{ value: 'CM', label: 'Cameroon' }]);
  });
});
