import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { EmployeeDetails, EmployeeSummary } from './employee-details';

const worker: EmployeeSummary = {
  full_name: 'Test Worker',
  employee_no: '10017',
  contract_type: 'LABOUR',
  position: { title: 'Foreman' },
  status: 'on_leave',
  project: { code: 'P172C', name: 'Saadiyat Villas' },
};

async function fields(employee: EmployeeSummary): Promise<Record<string, string>> {
  TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
  const fixture = TestBed.createComponent(EmployeeDetails);
  fixture.componentRef.setInput('employee', employee);
  await fixture.whenStable();
  const host = fixture.nativeElement as HTMLElement;
  const text = (el: Element, css: string) => el.querySelector(css)?.textContent?.trim() ?? '';
  return Object.fromEntries(
    [...host.querySelectorAll('app-field')].map((f) => [text(f, '.label'), text(f, '.value')]),
  );
}

describe('EmployeeDetails', () => {
  it('shows the six details in words', async () => {
    expect(await fields(worker)).toEqual({
      'Full name': 'Test Worker',
      'Employee no.': '10017',
      Contract: 'Labour',
      Position: 'Foreman',
      Status: 'On leave',
      'Current project': 'P172C · Saadiyat Villas',
    });
  });

  it('says so when there is no position or project', async () => {
    const shown = await fields({ ...worker, position: null, project: null });
    expect(shown['Position']).toBe('Not added');
    expect(shown['Current project']).toBe('No project');
  });
});
