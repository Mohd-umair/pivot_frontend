import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { Subject, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { FilesGateway } from '../../../shared/files/files.gateway';
import { UploadState, UploadTarget } from '../../../shared/files/files.models';
import { HseGateway } from '../hse.gateway';
import { EMPTY_HSE_OPTIONS } from '../hse.models';
import { CertificateDialog } from './certificates.section';

const saved = { id: '01CERT', certificate_type: { id: '01TYPE', name: 'Rigger' } };

function setup(upload: (file: File, target: UploadTarget) => ReturnType<FilesGateway['upload']>) {
  const close = vi.fn();
  const addRecord = vi.fn(() => of(saved));
  const uploadSpy = vi.fn(upload);
  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      { provide: MAT_DIALOG_DATA, useValue: { employeeId: '01EMP' } },
      { provide: MatDialogRef, useValue: { close } },
      {
        provide: HseGateway,
        useValue: { options: () => of({ ...EMPTY_HSE_OPTIONS }), addRecord },
      },
      { provide: FilesGateway, useValue: { upload: uploadSpy } },
    ],
  });
  URL.createObjectURL = () => 'blob:test';
  URL.revokeObjectURL = () => undefined;
  const fixture = TestBed.createComponent(CertificateDialog);
  // Reach the protected members the template uses.
  const dialog = fixture.componentInstance as unknown as {
    form: { patchValue(v: object): void };
    attachment: { set(f: File | null): void };
    error: () => string | null;
    submit(): void;
  };
  dialog.form.patchValue({ certificate_type: '01TYPE' });
  return { dialog, close, addRecord, uploadSpy };
}

describe('CertificateDialog attachment', () => {
  it('saves without an attachment (it is optional)', () => {
    const { dialog, close, uploadSpy } = setup(() => of());
    dialog.submit();
    expect(uploadSpy).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledWith(saved);
  });

  it('uploads the chosen file onto the saved certificate, then closes', () => {
    const done = new Subject<UploadState>();
    const { dialog, close, uploadSpy } = setup(() => done);
    const file = new File(['x'], 'rigger.pdf', { type: 'application/pdf' });
    dialog.attachment.set(file);
    dialog.submit();

    expect(uploadSpy).toHaveBeenCalledWith(file, {
      category: 'certificate',
      employee: '01EMP',
      record: '01CERT',
    });
    expect(close).not.toHaveBeenCalled();
    done.next({ kind: 'progress', percent: 100 });
    done.complete();
    expect(close).toHaveBeenCalledWith(saved);
  });

  it('keeps the dialog open when the upload fails, and Save retries only the upload', () => {
    let calls = 0;
    const { dialog, close, addRecord } = setup(() =>
      ++calls === 1 ? throwError(() => new Error('offline')) : of(),
    );
    dialog.attachment.set(new File(['x'], 'rigger.jpg', { type: 'image/jpeg' }));
    dialog.submit();
    expect(close).not.toHaveBeenCalled();
    expect(dialog.error()).toContain('attachment could not be uploaded');

    dialog.submit();
    expect(addRecord).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledWith(saved);
  });
});
