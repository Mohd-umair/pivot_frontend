import { TestBed } from '@angular/core/testing';

import { worklistParams } from './medical.gateway';
import { SCREENING_RESULT_LABELS, SCREENING_TYPE_LABELS } from './medical.models';
import { ScreeningResultPill } from './ui/screening-result';

describe('worklistParams', () => {
  it('sends the list type and paging, leaving out an empty project and search', () => {
    expect(
      worklistParams({
        type: 'pre_employment',
        project: null,
        search: '  ',
        page: 1,
        per_page: 25,
      }),
    ).toEqual({ type: 'pre_employment', page: '1', per_page: '25' });
  });

  it('sends the project and trimmed search when set', () => {
    expect(
      worklistParams({
        type: 'post_induction',
        project: '01PROJECT',
        search: ' ravi ',
        page: 3,
        per_page: 50,
      }),
    ).toEqual({
      type: 'post_induction',
      project: '01PROJECT',
      search: 'ravi',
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
  it('shows an icon and a label, never colour alone', async () => {
    const fixture = TestBed.createComponent(ScreeningResultPill);
    fixture.componentRef.setInput('result', 'unfit');
    await fixture.whenStable();

    const pill = (fixture.nativeElement as HTMLElement).querySelector('.pill');
    expect(pill?.getAttribute('data-tone')).toBe('overdue');
    expect(pill?.textContent).toContain('Unfit');
    expect(pill?.querySelector('mat-icon')?.textContent?.trim()).toBe('block');
  });
});
