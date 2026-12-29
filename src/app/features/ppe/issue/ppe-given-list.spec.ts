import { TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../core/auth/auth.service';
import { PpeGateway } from '../ppe.gateway';
import { PpeBulkIssueResult, PpeRegisterLine } from '../ppe.models';
import { PpeGivenList, givenItemText } from './ppe-given-list';

const line = (no: string, extra: Partial<PpeRegisterLine> = {}) =>
  ({
    issue_id: `issue-${no}`,
    issued_on: '2026-12-24',
    employee: { id: no, employee_no: no, full_name: `Worker ${no}`, position: null },
    item: { id: 'i', name: 'Coverall', deleted: false },
    variant: null,
    erp_item_code: null,
    size: 'XL',
    qty: 1,
    expires_on: '2027-06-22',
    reason: { id: 'r', name: 'First issue' },
    ...extra,
  }) as PpeRegisterLine;

describe('PPE just issued', () => {
  const downloadGiven = vi.fn();
  const open = vi.fn();
  const can = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    can.mockReturnValue(true);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { can } },
        { provide: PpeGateway, useValue: { downloadGiven } },
        { provide: MatSnackBar, useValue: { open } },
      ],
    });
  });

  async function show(result: PpeBulkIssueResult) {
    const fixture = TestBed.createComponent(PpeGivenList);
    fixture.componentRef.setInput('result', result);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const button = (text: string) =>
      [...el.querySelectorAll('button')].find((b) =>
        b.textContent?.includes(text),
      ) as HTMLButtonElement;
    return { fixture, el, button };
  }

  const result: PpeBulkIssueResult = {
    workers: 2,
    skipped: 1,
    given: [line('101'), line('101', { qty: 2 }), line('102', { expires_on: null })],
    not_given: [
      {
        employee_no: '103',
        full_name: 'Sam',
        items: [{ name: 'Coverall', valid_until: '2027-01-10' }],
      },
    ],
  };

  it('lists who got what and who was skipped', async () => {
    const { el, fixture, button } = await show(result);
    const text = (el.textContent ?? '').replace(/\s+/g, ' ');
    expect(text).toContain('2 workers · 4 pieces · issued on 24-Dec-2026 · First issue');
    expect(el.querySelectorAll('table')[0].querySelectorAll('tbody tr')).toHaveLength(3);
    expect(text).toContain('No expiry');
    expect(text).toContain('Not given, still valid');
    expect(text).toContain('Coverall valid until 10-Jan-2027');

    const again = vi.fn();
    fixture.componentInstance.again.subscribe(again);
    button('Issue more PPE').click();
    expect(again).toHaveBeenCalledOnce();
  });

  it('exports each issue once, and says when the export fails', async () => {
    const { button } = await show(result);
    downloadGiven.mockReturnValue(throwError(() => new Error('x')));
    button('Export to Excel').click();
    expect(downloadGiven).toHaveBeenCalledWith(['issue-101', 'issue-102']);
    expect(open.mock.calls[0][2].panelClass).toBe('app-toast--error');

    URL.createObjectURL = () => 'blob:x';
    URL.revokeObjectURL = () => undefined;
    downloadGiven.mockReturnValue(of({ blob: new Blob(), fileName: 'ppe-issued.xlsx' }));
    button('Export to Excel').click();
    expect(open.mock.calls[1][0]).toBe('Downloaded ppe-issued.xlsx');
  });

  it('hides Export to Excel without the export permission', async () => {
    can.mockImplementation((p: string) => p !== 'ppe.given.export');
    const { button } = await show(result);
    expect(button('Export to Excel')).toBeUndefined();
    expect(button('Issue more PPE')).toBeDefined();
  });

  it('names the item with its colour and code', () => {
    expect(givenItemText(line('1'))).toBe('Coverall');
    expect(givenItemText(line('1', { variant: 'Standard', erp_item_code: '0106' }))).toBe(
      'Coverall (0106)',
    );
    expect(givenItemText(line('1', { variant: 'Blue, XL', erp_item_code: '0106' }))).toBe(
      'Coverall · Blue, XL (0106)',
    );
  });
});
