import { FormBuilder } from '@angular/forms';
import { describe, expect, it } from 'vitest';

import { applyServerErrors } from '../../shared/forms/server-errors';
import { businessToday, displayDate } from '../../shared/util/dates';
import { employeeQueryParams } from './employees.gateway';
import { NO_FILTERS } from './employees.models';
import {
  SERVER_FIELD_PATHS,
  buildEmployeeForm,
  cleanName,
  contactGroup,
  documentCopies,
  documentGroup,
  enterEditMode,
  hrPayload,
  newEmployeePayload,
} from './form/employee-form';
import { SavedViewsStore, activeFilterCount, blockToPage, toApiSort } from './list/employee-grid';
import { fieldLabel } from './profile/history-tab';

class MemoryStorage {
  private data = new Map<string, string>();
  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
}

describe('employee list query', () => {
  it('sends arrays as key[] and leaves out empty values', () => {
    const params = employeeQueryParams({
      ...NO_FILTERS,
      search: '',
      project: ['01A', '01B'],
      status: ['active'],
      compliance: null,
      page: 2,
      per_page: 50,
      sort: 'full_name',
      direction: 'desc',
    });
    expect(params.getAll('project[]')).toEqual(['01A', '01B']);
    expect(params.getAll('status[]')).toEqual(['active']);
    expect(params.has('search')).toBe(false);
    expect(params.has('compliance')).toBe(false);
    expect(params.has('position[]')).toBe(false);
    expect(params.get('page')).toBe('2');
    expect(params.get('sort')).toBe('full_name');
  });

  it('maps the grid sort to the single API sort, ignoring unsortable columns', () => {
    expect(toApiSort([])).toEqual({ sort: null, direction: null });
    expect(toApiSort([{ colId: 'induction', sort: 'asc' }])).toEqual({
      sort: null,
      direction: null,
    });
    expect(
      toApiSort([
        { colId: 'induction', sort: 'asc' },
        { colId: 'project', sort: 'desc' },
      ]),
    ).toEqual({ sort: 'project', direction: 'desc' });
  });

  it('turns infinite-model blocks into API pages', () => {
    expect(blockToPage(0, 50)).toBe(1);
    expect(blockToPage(50, 50)).toBe(2);
    expect(blockToPage(450, 50)).toBe(10);
  });

  it('counts active filters without the search box', () => {
    expect(activeFilterCount({ ...NO_FILTERS, search: 'ali' })).toBe(0);
    expect(activeFilterCount({ ...NO_FILTERS, project: ['a', 'b'], compliance: 'overdue' })).toBe(
      3,
    );
  });
});

describe('saved views', () => {
  const view = {
    name: 'Overdue labour',
    filters: { ...NO_FILTERS, contract_type: ['LABOUR' as const], compliance: 'overdue' as const },
    hiddenColumns: ['blood_group'],
    sort: { colId: 'full_name', sort: 'asc' as const },
  };

  it('saves, replaces by name and removes, per user', () => {
    const storage = new MemoryStorage();
    const store = new SavedViewsStore(storage, 'user-1');
    expect(store.list()).toEqual([]);
    store.save(view);
    store.save({ ...view, name: 'overdue LABOUR', hiddenColumns: [] });
    expect(store.list()).toHaveLength(1);
    expect(store.list()[0].hiddenColumns).toEqual([]);
    expect(new SavedViewsStore(storage, 'user-2').list()).toEqual([]);
    expect(store.remove('overdue LABOUR')).toEqual([]);
  });

  it('drops tampered or invalid entries instead of failing', () => {
    const storage = new MemoryStorage();
    storage.setItem(
      'ir.employeeViews.u',
      JSON.stringify([
        {
          name: 'ok',
          filters: { status: ['active', 'hacked'], compliance: 'nope' },
          sort: { colId: 'x', sort: 'asc' },
        },
        { name: '' },
        'junk',
      ]),
    );
    const views = new SavedViewsStore(storage, 'u').list();
    expect(views).toHaveLength(1);
    expect(views[0].filters.status).toEqual(['active']);
    expect(views[0].filters.compliance).toBeNull();
    expect(views[0].sort).toBeNull();

    storage.setItem('ir.employeeViews.u', '{not json');
    expect(new SavedViewsStore(storage, 'u').list()).toEqual([]);
  });

  it('never stores the search text', () => {
    const storage = new MemoryStorage();
    new SavedViewsStore(storage, 'u').save({
      ...view,
      filters: { ...view.filters, search: 'Ahmed' } as typeof view.filters,
    });
    expect(storage.getItem('ir.employeeViews.u')).not.toContain('Ahmed');
  });
});

describe('employee form', () => {
  it('requires both passport images and the Emirates ID copy, while keeping files out of JSON', () => {
    const fb = new FormBuilder();
    const form = buildEmployeeForm(fb);
    form.controls.documents.push(documentGroup(fb, 'passport'));
    form.controls.documents.push(documentGroup(fb, 'emirates_id'));
    form.controls.documents.at(0).patchValue({ doc_number: 'AB123456' });
    form.controls.documents.at(1).patchValue({ doc_number: '784-1990-1234567-1' });

    const passport = form.controls.documents.at(0);
    const emiratesId = form.controls.documents.at(1);
    expect(passport.controls['front_copy'].hasError('required')).toBe(true);
    expect(passport.controls['back_copy'].hasError('required')).toBe(true);
    expect(emiratesId.controls['front_copy'].hasError('required')).toBe(true);
    expect(form.controls.documents.valid).toBe(false);

    const file = new File(['x'], 'passport.pdf', { type: 'application/pdf' });
    passport.controls['front_copy'].setValue(file);
    form.controls.documents
      .at(1)
      .controls['copy'].setValue(new File(['y'], 'eid.png', { type: 'image/png' }));
    // The passport also needs its back side; the Emirates ID has one copy.
    const back = form.controls.documents.at(0).controls['back_copy'];
    expect(back.hasError('required')).toBe(true);
    expect(form.controls.documents.at(1).controls['back_copy'].valid).toBe(true);
    expect(form.controls.documents.valid).toBe(false);
    back.setValue(new File(['z'], 'passport-back.jpg', { type: 'image/jpeg' }));
    expect(form.controls.documents.valid).toBe(true);
    expect(documentCopies(form).map((c) => [c.doc_type, c.file.name, c.side])).toEqual([
      ['passport', 'passport.pdf', 'front'],
      ['passport', 'passport-back.jpg', 'back'],
      ['emirates_id', 'eid.png', undefined],
    ]);
    form.controls.assignment.patchValue({ project: '01PROJ' });
    const sent = Object.keys(newEmployeePayload(form).documents[0]);
    expect(sent).not.toContain('copy');
    expect(sent).not.toContain('back_copy');
  });
  const fb = new FormBuilder();

  it('builds the create payload with trimmed values and nulls for blanks', () => {
    const form = buildEmployeeForm(fb);
    form.controls.personal.patchValue({
      employee_no: ' 63828 ',
      full_name: '  Ali   Khan ',
      contract_type: 'STAFF',
      nationality: 'PK',
    });
    form.controls.documents.push(documentGroup(fb, 'passport'));
    form.controls.documents.at(0).patchValue({ doc_number: ' ab123456 ' });
    form.controls.contacts.push(contactGroup(fb, true));
    form.controls.contacts
      .at(0)
      .patchValue({ contact_name: 'Sara  Khan', phone: '+971 50 123 4567' });
    form.controls.assignment.patchValue({ project: '01PROJ' });

    const payload = newEmployeePayload(form);
    expect(payload.employee_no).toBe('63828');
    expect(payload.full_name).toBe('Ali Khan');
    expect(payload.date_of_birth).toBeNull();
    expect(payload.nationality).toBe('PK');
    expect(payload.project).toBe('01PROJ');
    expect(payload.start_date).toBeNull();
    expect(payload).not.toHaveProperty('status');
    expect(payload.documents).toEqual([
      {
        doc_type: 'passport',
        doc_number: 'ab123456',
        provider: null,
        issue_date: null,
        expiry_date: null,
      },
    ]);
    expect(payload.contacts[0]).toMatchObject({ contact_name: 'Sara Khan', is_primary: true });
  });

  it('edit mode locks employee no and project and sends the status', () => {
    const form = buildEmployeeForm(fb);
    enterEditMode(form);
    expect(form.controls.personal.controls.employee_no.disabled).toBe(true);
    expect(form.controls.assignment.controls.project.disabled).toBe(true);
    form.controls.personal.patchValue({ full_name: 'Ali', status: 'on_leave' });
    expect(hrPayload(form, 'edit').status).toBe('on_leave');
  });

  it('puts 422 messages on the matching controls', () => {
    const form = buildEmployeeForm(fb);
    form.controls.documents.push(documentGroup(fb, 'emirates_id'));
    const unmatched = applyServerErrors(
      form,
      {
        employee_no: 'Already exists.',
        'documents.0.doc_number': 'Already used.',
        'contacts.3.phone': 'No such row.',
      },
      SERVER_FIELD_PATHS,
    );
    expect(form.controls.personal.controls.employee_no.getError('server')).toBe('Already exists.');
    expect(form.controls.documents.at(0).get('doc_number')?.getError('server')).toBe(
      'Already used.',
    );
    expect(unmatched).toEqual(['No such row.']);
  });

  it('collapses whitespace in names', () => {
    expect(cleanName('  Mohammed \t Abdul   Rahman ')).toBe('Mohammed Abdul Rahman');
  });
});

describe('dates and labels', () => {
  it('uses the Dubai calendar day for today', () => {
    // 21:30 UTC on 14 Dec is already 15 Dec in Dubai (UTC+4).
    expect(businessToday(new Date('2026-12-14T21:30:00Z'))).toBe('2026-12-15');
    expect(businessToday(new Date('2026-12-14T19:30:00Z'))).toBe('2026-12-14');
  });

  it('displays DATE values as dd-MMM-yyyy without time-zone shifts', () => {
    expect(displayDate('2026-01-05')).toBe('05-Jan-2026');
    expect(displayDate(null)).toBe('');
  });

  it('labels history fields', () => {
    expect(fieldLabel('full_name')).toBe('Full name');
    expect(fieldLabel('project')).toBe('Project');
  });
});
