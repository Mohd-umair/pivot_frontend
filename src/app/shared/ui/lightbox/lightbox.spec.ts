import { Component, provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';

import { FileUpload, acceptProblem } from '../../files/file-upload';
import { Lightbox, clampIndex } from './lightbox';
import { LightboxScope } from './lightbox-scope';

@Component({
  imports: [FileUpload, LightboxScope, ReactiveFormsModule],
  template: `
    <div appLightboxScope>
      <app-file-upload label="Passport front" category="identity_document" [formControl]="front" />
      <app-file-upload label="Emirates ID" category="identity_document" [(file)]="eid" />
      <app-file-upload label="Passport back" category="identity_document" [(file)]="back" />
    </div>
  `,
})
class Host {
  readonly front = new FormControl<File | null>(null, Validators.required);
  readonly eid = signal<File | null>(null);
  readonly back = signal<File | null>(null);
}

function file(name: string, type: string, bytes = 10): File {
  return new File([new Uint8Array(bytes)], name, { type });
}

describe('clampIndex', () => {
  it('keeps the start index inside the list', () => {
    expect(clampIndex(-1, 3)).toBe(0);
    expect(clampIndex(5, 3)).toBe(2);
    expect(clampIndex(1, 3)).toBe(1);
    expect(clampIndex(0, 0)).toBe(0);
  });
});

describe('acceptProblem', () => {
  it('checks extension, MIME type and size', () => {
    expect(acceptProblem(file('hr.xlsx', ''), '.xlsx', 100)).toBeNull();
    expect(acceptProblem(file('hr.csv', 'text/csv'), '.xlsx', 100)).toBe('Choose a XLSX file.');
    expect(acceptProblem(file('a.png', 'image/png'), 'image/*', 100)).toBeNull();
    expect(acceptProblem(file('big.xlsx', '', 200), '.xlsx', 100)).toBe(
      'The file is larger than 100 B.',
    );
  });
});

describe('FileUpload in a LightboxScope', () => {
  let opened: { items: { title: string }[]; start: number } | null;

  beforeEach(() => {
    opened = null;
    let n = 0;
    URL.createObjectURL = () => `blob:test/${++n}`;
    URL.revokeObjectURL = () => undefined;
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        {
          provide: Lightbox,
          useValue: {
            open: (items: { title: string }[], start = 0) => (opened = { items, start }),
          },
        },
        { provide: MatDialog, useValue: {} },
      ],
    });
  });

  it('shows the chosen file inside the box and walks all images of the page', async () => {
    const fixture = TestBed.createComponent(Host);
    const host = fixture.componentInstance;
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('.empty').length).toBe(3);

    host.front.setValue(file('front.jpg', 'image/jpeg'));
    host.eid.set(file('eid.pdf', 'application/pdf'));
    host.back.set(file('back.png', 'image/png'));
    await fixture.whenStable();

    expect(el.querySelectorAll('.empty').length).toBe(0);
    expect(el.querySelectorAll('.box--filled').length).toBe(3);
    expect(el.querySelectorAll('.preview img').length).toBe(2);
    expect(el.querySelector('.preview--icon')?.textContent).toContain('Open PDF');

    el.querySelectorAll<HTMLButtonElement>('button.preview:not(.preview--icon)')[1].click();
    expect(opened?.items.map((i) => i.title)).toEqual(['Passport front', 'Passport back']);
    expect(opened?.start).toBe(1);
  });

  it('works as a form control: Remove clears the value and shows the required error', async () => {
    const fixture = TestBed.createComponent(Host);
    const host = fixture.componentInstance;
    host.front.setValue(file('front.jpg', 'image/jpeg'));
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;

    el.querySelector<HTMLButtonElement>('button[aria-label="Remove front.jpg"]')?.click();
    await fixture.whenStable();

    expect(host.front.value).toBeNull();
    expect(host.front.touched).toBe(true);
    expect(el.querySelector('.error')?.textContent).toContain('Attach a scan');
  });
});
