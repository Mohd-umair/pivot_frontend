import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { EmployeeSummary } from '../../../shared/employee/employee-details';
import { FilesGateway } from '../../../shared/files/files.gateway';
import { EmployeesGateway } from '../employees.gateway';
import { IdentityDocument } from '../employees.models';
import { DocumentDialog, DocumentDialogData } from './document.dialog';

const passport = (over: Partial<IdentityDocument> = {}): IdentityDocument => ({
  id: '01DOC',
  doc_type: 'passport',
  number_masked: '**34JG',
  provider: null,
  issue_date: null,
  expiry_date: null,
  expiry_status: null,
  has_file: true,
  has_front_file: true,
  has_back_file: false,
  updated_at: null,
  ...over,
});

const worker: EmployeeSummary = {
  full_name: 'Test Worker',
  employee_no: '10017',
  contract_type: 'LABOUR',
  position: null,
  status: 'active',
  project: null,
};

function setup(data: DocumentDialogData) {
  const updateDocument = vi.fn(() => of(data.document));
  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      { provide: MAT_DIALOG_DATA, useValue: data },
      { provide: MatDialogRef, useValue: { close: vi.fn() } },
      { provide: EmployeesGateway, useValue: { updateDocument, addDocument: vi.fn() } },
      { provide: FilesGateway, useValue: { upload: vi.fn() } },
    ],
  });
  const dialog = TestBed.createComponent(DocumentDialog).componentInstance as unknown as {
    copyLabel(side: 'front' | 'back' | null): string;
    needsSide(side: 'front' | 'back' | null): boolean;
    backMissing: () => boolean;
    submit(): void;
  };
  return { dialog, updateDocument };
}

describe('DocumentDialog passport images', () => {
  it('requires both sides on a new passport', () => {
    const { dialog } = setup({
      employeeId: '01EMP',
      employee: worker,
      availableTypes: ['passport'],
    });
    expect(dialog.needsSide('front')).toBe(true);
    expect(dialog.needsSide('back')).toBe(true);
    expect(dialog.copyLabel('back')).toBe('Back side');
  });

  it('on edit, a stored side can be replaced and a missing side is required', () => {
    const { dialog, updateDocument } = setup({
      employeeId: '01EMP',
      employee: worker,
      availableTypes: [],
      document: passport(),
    });
    expect(dialog.needsSide('front')).toBe(false);
    expect(dialog.copyLabel('front')).toBe('Replace front side');
    expect(dialog.needsSide('back')).toBe(true);
    expect(dialog.copyLabel('back')).toBe('Back side');

    dialog.submit();
    expect(dialog.backMissing()).toBe(true);
    expect(updateDocument).not.toHaveBeenCalled();
  });

  it('never calls a passport image optional', () => {
    const { dialog } = setup({
      employeeId: '01EMP',
      employee: worker,
      availableTypes: [],
      document: passport({ has_back_file: true }),
    });
    expect(dialog.copyLabel('front')).not.toContain('optional');
    expect(dialog.copyLabel('back')).not.toContain('optional');
  });
});
