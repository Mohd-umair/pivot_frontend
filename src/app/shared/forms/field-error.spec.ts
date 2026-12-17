import { ChangeDetectionStrategy, Component, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { describe, expect, it } from 'vitest';

import { applyServerErrors } from './server-errors';
import { FieldError, GENERIC_FIELD_ERROR, fieldErrorMessage } from './field-error';

describe('fieldErrorMessage', () => {
  it('is null without errors', () => {
    expect(fieldErrorMessage(null)).toBeNull();
    expect(fieldErrorMessage({})).toBeNull();
  });

  it('always shows the server message first', () => {
    expect(
      fieldErrorMessage({ required: true, server: 'Already taken.' }, { required: 'X' }, 'Y'),
    ).toBe('Already taken.');
    expect(fieldErrorMessage({ server: ['First.', 'Second.'] })).toBe('First.');
  });

  it("prefers the field's message for that validator", () => {
    expect(
      fieldErrorMessage({ pattern: { requiredPattern: 'x' } }, { pattern: 'Digits only.' }, 'Z'),
    ).toBe('Digits only.');
  });

  it("then the field's catch-all message", () => {
    expect(fieldErrorMessage({ required: true }, { pattern: 'Digits only.' }, 'Enter it.')).toBe(
      'Enter it.',
    );
  });

  it('then the default for the validator, with its values', () => {
    expect(fieldErrorMessage({ required: true })).toBe('This field is required.');
    expect(fieldErrorMessage({ minlength: { requiredLength: 3, actualLength: 1 } })).toBe(
      'Enter at least 3 characters.',
    );
    expect(fieldErrorMessage({ max: { max: 365, actual: 400 } })).toBe('Enter 365 or less.');
  });

  it('falls back to a generic message for unknown validators', () => {
    expect(fieldErrorMessage({ weird: true })).toBe(GENERIC_FIELD_ERROR);
  });

  it('accepts message functions in the field map', () => {
    expect(
      fieldErrorMessage(
        { maxlength: { requiredLength: 5 } },
        {
          maxlength: (e) => `Max ${(e as { requiredLength: number }).requiredLength}.`,
        },
      ),
    ).toBe('Max 5.');
  });
});

@Component({
  imports: [FieldError, MatFormFieldModule, MatInputModule, ReactiveFormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form [formGroup]="form">
      <mat-form-field>
        <mat-label>Code</mat-label>
        <input matInput formControlName="code" />
        <mat-error appFieldError="Enter the code." [messages]="{ pattern: 'Digits only.' }" />
      </mat-form-field>
    </form>
  `,
})
class Host {
  readonly form = new FormGroup({
    code: new FormControl('', [Validators.required, Validators.pattern(/^\d+$/)]),
  });
}

describe('FieldError', () => {
  const setup = async () => {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const host = fixture.componentInstance;
    const errorText = async () => {
      await fixture.whenStable();
      return (fixture.nativeElement as HTMLElement).querySelector('mat-error')?.textContent?.trim();
    };
    return { host, errorText };
  };

  it('shows nothing until the field is touched', async () => {
    const { errorText } = await setup();
    expect(await errorText()).toBeUndefined();
  });

  it("finds the form field's control and follows its errors", async () => {
    const { host, errorText } = await setup();
    const code = host.form.controls.code;
    code.markAsTouched();
    code.updateValueAndValidity();
    expect(await errorText()).toBe('Enter the code.');

    code.setValue('abc');
    expect(await errorText()).toBe('Digits only.');

    applyServerErrors(host.form, { code: 'This code is already used.' });
    expect(await errorText()).toBe('This code is already used.');

    code.setValue('123');
    expect(await errorText()).toBeUndefined();
  });
});
