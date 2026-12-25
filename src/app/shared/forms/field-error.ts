import {
  AfterContentInit,
  ChangeDetectionStrategy,
  Component,
  InjectionToken,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl } from '@angular/forms';
import { MatFormField } from '@angular/material/form-field';
import { of, startWith, switchMap } from 'rxjs';

import { displayDate } from '../util/dates';

/** A message for one validator key: fixed text, or built from the error's value. */
export type FieldErrorMessage = string | ((error: unknown) => string);

/** Validator key (required, minlength, pattern, ...) -> message. */
export type FieldErrorMessages = Readonly<Record<string, FieldErrorMessage>>;

/** Shown when nothing else matches the control's error. */
export const GENERIC_FIELD_ERROR = 'This value is not valid.';

const num = (error: unknown, key: string) => (error as Record<string, unknown> | null)?.[key];

/** A date limit as people read it: 25-Dec-2026, with the time when it has one. */
const dateLimit = (value: unknown) =>
  `${displayDate(String(value))} ${String(value).slice(11)}`.trim();

/** The app-wide default message per validator. */
export const DEFAULT_FIELD_ERROR_MESSAGES: FieldErrorMessages = {
  required: 'This field is required.',
  requiredTrue: 'This field is required.',
  email: 'Enter a valid email address.',
  minlength: (e) => `Enter at least ${num(e, 'requiredLength')} characters.`,
  maxlength: (e) => `Enter no more than ${num(e, 'requiredLength')} characters.`,
  min: (e) => `Enter ${num(e, 'min')} or more.`,
  max: (e) => `Enter ${num(e, 'max')} or less.`,
  pattern: 'This format is not valid.',
  dateIncomplete: 'Enter the full date, or clear it.',
  dateMin: (e) => `Enter ${dateLimit(num(e, 'min'))} or later.`,
  dateMax: (e) => `Enter ${dateLimit(num(e, 'max'))} or earlier.`,
  matDatepickerParse: 'Enter a valid date.',
  matDatepickerMin: 'This date is too early.',
  matDatepickerMax: 'This date is too late.',
};

/**
 * Default messages used by every `<mat-error appFieldError>`. Override it in
 * app.config (e.g. for translations) with `{ provide: FIELD_ERROR_MESSAGES, useValue: {...} }`.
 */
export const FIELD_ERROR_MESSAGES = new InjectionToken<FieldErrorMessages>('FIELD_ERROR_MESSAGES', {
  providedIn: 'root',
  factory: () => DEFAULT_FIELD_ERROR_MESSAGES,
});

/**
 * Picks the message to show for a control's errors, in this order:
 * 1. the server's 422 message (`server` key, put there by applyServerErrors),
 * 2. the field's own message for that validator (`messages`),
 * 3. the field's catch-all message (`fallback`),
 * 4. the app-wide default for that validator,
 * 5. GENERIC_FIELD_ERROR.
 * Returns null when the control has no errors.
 */
export function fieldErrorMessage(
  errors: Readonly<Record<string, unknown>> | null | undefined,
  messages: FieldErrorMessages = {},
  fallback = '',
  defaults: FieldErrorMessages = DEFAULT_FIELD_ERROR_MESSAGES,
): string | null {
  if (!errors) return null;
  const keys = Object.keys(errors);
  if (keys.length === 0) return null;

  const server = errors['server'];
  if (typeof server === 'string' && server) return server;
  if (Array.isArray(server) && typeof server[0] === 'string') return server[0];

  const key = keys.find((k) => k !== 'server');
  if (key === undefined) return fallback || GENERIC_FIELD_ERROR;
  const resolve = (m: FieldErrorMessage | undefined) =>
    typeof m === 'function' ? m(errors[key]) : m;

  return resolve(messages[key]) || fallback || resolve(defaults[key]) || GENERIC_FIELD_ERROR;
}

/**
 * The one way to show a field's error. Put it inside a mat-form-field; it finds
 * the field's control by itself and shows the server message, the field's own
 * message or a default. No `@if` is needed: mat-error only shows when the
 * control is invalid and touched.
 *
 *   <mat-error appFieldError="Enter the contact’s name." />
 *   <mat-error appFieldError [messages]="{ pattern: 'Digits only.' }" />
 *   <mat-error appFieldError [control]="form.controls.x" />   (outside a form field)
 */
@Component({
  // eslint-disable-next-line @angular-eslint/component-selector -- must stay a <mat-error> so mat-form-field projects and styles it
  selector: 'mat-error[appFieldError]',
  template: '{{ message() }}',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FieldError implements AfterContentInit {
  /** Catch-all message for this field's client-side errors. */
  readonly appFieldError = input('');
  /** Per-validator messages for this field, e.g. `{ pattern: '...' }`. */
  readonly messages = input<FieldErrorMessages>({});
  /** The control to read; defaults to the surrounding mat-form-field's control. */
  readonly control = input<AbstractControl | null | undefined>(undefined);

  private readonly formField = inject(MatFormField, { optional: true });
  private readonly defaults = inject(FIELD_ERROR_MESSAGES);
  private readonly fieldControl = signal<AbstractControl | null>(null);

  private readonly target = computed(() => this.control() ?? this.fieldControl());

  /** Bumps on every value / status / touched change of the target control. */
  private readonly changes = toSignal(
    toObservable(this.target).pipe(
      switchMap((c) => (c ? c.events.pipe(startWith(null)) : of(null))),
    ),
  );

  protected readonly message = computed(() => {
    this.changes();
    return (
      fieldErrorMessage(
        this.target()?.errors,
        this.messages(),
        this.appFieldError(),
        this.defaults,
      ) ?? ''
    );
  });

  ngAfterContentInit(): void {
    // The form field's control is known only once its content is initialised.
    this.fieldControl.set(this.formField?._control?.ngControl?.control ?? null);
  }
}
