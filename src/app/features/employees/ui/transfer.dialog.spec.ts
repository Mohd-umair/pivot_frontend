import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { describe, expect, it, vi } from 'vitest';

import { EmployeeSummary } from '../../../shared/employee/employee-details';
import { EmployeesGateway } from '../employees.gateway';
import { EMPTY_OPTIONS, ProjectRef } from '../employees.models';
import { TransferDialog, TransferDialogData } from './transfer.dialog';

const p = (id: string, code: string, name: string): ProjectRef => ({ id, code, name });
const A = p('01A', 'P172D', 'Bali Cluster 02');
const B = p('01B', 'P200', 'Fiji Cluster 01');
const C = p('01C', 'P300', 'Marina Tower');
const D = p('01D', 'P400', 'Yas Villas');

const worker: EmployeeSummary = {
  full_name: 'Test Worker',
  employee_no: '10017',
  contract_type: 'LABOUR',
  position: null,
  status: 'active',
  project: null,
};

function setup(employees: TransferDialogData['employees']) {
  const data: TransferDialogData = {
    options: {
      ...EMPTY_OPTIONS,
      projects: [A, B, C, D].map((x) => ({ ...x, can_add: true, can_transfer_to: x.id !== '01D' })),
    },
    employees,
  };
  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      { provide: MAT_DIALOG_DATA, useValue: data },
      { provide: MatDialogRef, useValue: { close: vi.fn() } },
      { provide: EmployeesGateway, useValue: {} },
    ],
  });
  return TestBed.createComponent(TransferDialog).componentInstance as unknown as {
    from: () => { label: string; hint: string | null };
    projects: () => readonly ProjectRef[];
  };
}

const emp = (id: string, project: ProjectRef | null) => ({ id, project, details: worker });

describe('TransferDialog "From project"', () => {
  it('shows the current project and leaves it out of New project', () => {
    const dialog = setup([emp('e1', A)]);
    expect(dialog.from()).toEqual({ label: 'P172D · Bali Cluster 02', hint: null });
    expect(dialog.projects().map((x) => x.id)).toEqual(['01B', '01C']);
  });

  it('says "No project" when the employee has none', () => {
    const dialog = setup([emp('e1', null)]);
    expect(dialog.from().label).toBe('No project');
    expect(dialog.projects()).toHaveLength(3);
  });

  it('bulk with mixed projects shows a count and a short list', () => {
    const dialog = setup([emp('e1', A), emp('e2', B), emp('e3', A), emp('e4', C), emp('e5', null)]);
    expect(dialog.from()).toEqual({
      label: 'Multiple projects (4)',
      hint: 'P172D, P200, P300 and 1 more',
    });
    expect(dialog.projects()).toHaveLength(3);
  });

  it('bulk on one project leaves that project out', () => {
    const dialog = setup([emp('e1', B), emp('e2', B)]);
    expect(dialog.from().label).toBe('P200 · Fiji Cluster 01');
    expect(dialog.projects().map((x) => x.id)).toEqual(['01A', '01C']);
  });
});
