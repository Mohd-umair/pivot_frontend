import { Component, provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { describe, expect, it } from 'vitest';

import { DateInput } from './date-input';
import { fieldErrorMessage } from './field-error';

@Component({
  imports: [DateInput, ReactiveFormsModule],
  template: `
    <form [formGroup]="form">
      <input type="date" formControlName="on" [min]="min()" [max]="max()" />
    </form>
  `,
})
class Host {
  readonly form = new FormGroup({ on: new FormControl('') });
  readonly min = signal<string | null>(null);
  readonly max = signal<string | null>(null);
}

async function setup() {
  TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const host = fixture.componentInstance;
  const box = (fixture.nativeElement as HTMLElement).querySelector('input') as HTMLInputElement;
  return { fixture, host, box, on: host.form.controls.on };
}

describe('DateInput', () => {
  it('refuses a date after the maximum and says which date is the limit', async () => {
    const { fixture, host, on } = await setup();
    host.max.set('2026-12-25');
    await fixture.whenStable();

    on.setValue('2026-12-26');
    expect(fieldErrorMessage(on.errors)).toBe('Enter 25-Dec-2026 or earlier.');
    on.setValue('2026-12-25');
    expect(on.valid).toBe(true);
  });

  it('checks again when the limit moves, as the end date does when the start changes', async () => {
    const { fixture, host, on } = await setup();
    on.setValue('2027-01-31');
    host.min.set('2027-02-01');
    await fixture.whenStable();
    expect(fieldErrorMessage(on.errors)).toBe('Enter 01-Feb-2027 or later.');

    host.min.set('2027-01-01');
    await fixture.whenStable();
    expect(on.valid).toBe(true);
  });

  it('refuses a half typed date instead of saving it as empty', async () => {
    const { box, on } = await setup();
    let badInput = true;
    Object.defineProperty(box, 'validity', { get: () => ({ badInput }) });

    box.dispatchEvent(new Event('blur'));
    expect(fieldErrorMessage(on.errors)).toBe('Enter the full date, or clear it.');

    badInput = false;
    box.dispatchEvent(new Event('blur'));
    expect(on.valid).toBe(true);
  });

  it('an empty date is fine, and a limit with a time shows the time', async () => {
    const { host, fixture, on } = await setup();
    host.max.set('2026-12-25');
    await fixture.whenStable();
    expect(on.valid).toBe(true);
    expect(fieldErrorMessage({ dateMax: { max: '2026-12-25T09:30' } })).toBe(
      'Enter 25-Dec-2026 09:30 or earlier.',
    );
  });
});
