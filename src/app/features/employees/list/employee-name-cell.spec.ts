import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { EmployeeNameCell } from './employee-name-cell';

describe('EmployeeNameCell', () => {
  it('shows the default drawing until the photo is there', async () => {
    const photos = signal<Readonly<Record<string, string>>>({});
    const fixture = TestBed.createComponent(EmployeeNameCell);
    const data = { id: 'e1', full_name: 'Test Person', contract_type: 'STAFF' };
    fixture.componentInstance.agInit({ data, photos } as unknown as Parameters<
      EmployeeNameCell['agInit']
    >[0]);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const src = () => el.querySelector('img')?.getAttribute('src');
    expect(el.textContent).toContain('Test Person');
    expect(src()).toBe('people/default-staff.svg');

    photos.set({ e1: 'data:image/png;base64,AA==' });
    await fixture.whenStable();
    expect(src()).toBe('data:image/png;base64,AA==');
  });

  it('draws staff of a department in a suit and tie', async () => {
    const fixture = TestBed.createComponent(EmployeeNameCell);
    const data = {
      id: 'e1',
      full_name: 'Test Person',
      contract_type: 'STAFF',
      project: { id: 'p', code: 'HO', name: 'Head Office', group: 'department' },
    };
    fixture.componentInstance.agInit({ data, photos: signal({}) } as unknown as Parameters<
      EmployeeNameCell['agInit']
    >[0]);
    await fixture.whenStable();
    const src = (fixture.nativeElement as HTMLElement).querySelector('img')?.getAttribute('src');
    expect(src).toBe('people/default-office.svg');
  });

  it('is empty while the row is still loading', async () => {
    const fixture = TestBed.createComponent(EmployeeNameCell);
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).querySelector('img')).toBeNull();
  });
});
