import { TestBed } from '@angular/core/testing';

import { worklistParams } from './medical.gateway';
import { SCREENING_RESULT_LABELS, SCREENING_TYPE_LABELS } from './medical.models';
import { ScreeningResultPill } from './ui/screening-result';

describe('worklistParams', () => {
  it('sends the list type and paging, leaving out an empty filters', () => {
    expect(
      worklistParams({
        type: 'pre_employment',
        project: null,
        employee_no: '',
        name: '  ',
        position: [],
        page: 1,
        per_page: 25,
      }),
    ).toEqual({ type: 'pre_employment', page: '1', per_page: '25' });
  });

  it('sends the project, trimmed text and positions when set', () => {
    expect(
      worklistParams({
        type: 'post_induction',
        project: '01PROJECT',
        employee_no: ' 10017 ',
        name: ' ravi ',
        position: ['01A', '01B'],
        page: 3,
        per_page: 50,
      }),
    ).toEqual({
      type: 'post_induction',
      project: '01PROJECT',
      employee_no: '10017',
      name: 'ravi',
      'position[]': ['01A', '01B'],
      page: '3',
      per_page: '50',
    });
  });
});

describe('medical labels', () => {
  it('labels every screening type and result', () => {
    expect(Object.values(SCREENING_TYPE_LABELS)).toEqual([
      'Pre-employment',
      'Post-induction',
      'Site surveillance',
    ]);
    expect(SCREENING_RESULT_LABELS.fit_with_restrictions).toBe('Fit with restrictions');
  });
});

describe('ScreeningResultPill', () => {
  it('shows the result in words, with the danger tone for unfit', async () => {
    const fixture = TestBed.createComponent(ScreeningResultPill);
    fixture.componentRef.setInput('result', 'unfit');
    await fixture.whenStable();

    const pill = (fixture.nativeElement as HTMLElement).querySelector('app-pill');
    expect(pill?.getAttribute('data-tone')).toBe('danger');
    expect(pill?.textContent).toContain('Unfit');
  });
});
