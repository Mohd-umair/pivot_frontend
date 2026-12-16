import { Component, provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';

import { FilePreviewGallery, PreviewEntry } from '../../files/file-preview-gallery';
import { Lightbox, clampIndex } from './lightbox';
import { LightboxScope } from './lightbox-scope';

@Component({
  imports: [FilePreviewGallery, LightboxScope],
  template: `
    <div appLightboxScope>
      <app-file-preview-gallery [entries]="first()" />
      <app-file-preview-gallery [entries]="second()" />
    </div>
  `,
})
class Host {
  readonly first = signal<PreviewEntry[]>([]);
  readonly second = signal<PreviewEntry[]>([]);
}

function file(name: string, type: string): File {
  return new File([new Uint8Array(10)], name, { type });
}

describe('clampIndex', () => {
  it('keeps the start index inside the list', () => {
    expect(clampIndex(-1, 3)).toBe(0);
    expect(clampIndex(5, 3)).toBe(2);
    expect(clampIndex(1, 3)).toBe(1);
    expect(clampIndex(0, 0)).toBe(0);
  });
});

describe('FilePreviewGallery in a LightboxScope', () => {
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

  it('shows large cards, skips empty slots and walks all images of the page', async () => {
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.first.set([
      { label: 'Passport front', file: file('front.jpg', 'image/jpeg') },
      { label: 'Passport back', file: null },
    ]);
    fixture.componentInstance.second.set([
      { label: 'Emirates ID', file: file('eid.pdf', 'application/pdf') },
      { label: 'Visa', file: file('visa.png', 'image/png') },
    ]);
    await fixture.whenStable();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('.card').length).toBe(3);
    expect(el.querySelector('a.card__media--pdf')?.getAttribute('target')).toBe('_blank');

    const imageButtons = el.querySelectorAll<HTMLButtonElement>('button.card__media');
    expect(imageButtons.length).toBe(2);
    imageButtons[1].click();

    expect(opened?.items.map((i) => i.title)).toEqual(['Passport front', 'Visa']);
    expect(opened?.start).toBe(1);
  });
});
