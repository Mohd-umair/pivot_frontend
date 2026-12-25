import { DestroyRef, Directive, ElementRef, inject, input, OnChanges } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, NG_VALIDATORS, ValidationErrors, Validator } from '@angular/forms';
import { fromEvent, merge } from 'rxjs';

/**
 * Makes the limits of a date box real. Browsers only grey out days beyond
 * `min` / `max` in the calendar; a typed date still goes through, and a half
 * typed one reads as empty. With this directive in a component's `imports`,
 * every `<input type="date">` or `datetime-local` bound to a form control reports:
 *
 * - `dateMin` / `dateMax`: outside `[min]` / `[max]` (YYYY-MM-DD, or with THH:mm);
 * - `dateIncomplete`: something is typed but it is not a full, real date.
 *
 * The messages are in DEFAULT_FIELD_ERROR_MESSAGES. Give a field its own text
 * with `[messages]="{ required: '...' }"`, not with the catch-all, which would hide them.
 */
@Directive({
  selector:
    'input[type=date][formControlName], input[type=date][formControl], ' +
    'input[type=datetime-local][formControlName], input[type=datetime-local][formControl]',
  providers: [{ provide: NG_VALIDATORS, useExisting: DateInput, multi: true }],
  host: { '[attr.min]': 'min() || null', '[attr.max]': 'max() || null' },
})
export class DateInput implements Validator, OnChanges {
  readonly min = input<string | null>();
  readonly max = input<string | null>();

  private readonly element = inject<ElementRef<HTMLInputElement>>(ElementRef).nativeElement;
  private revalidate: () => void = () => undefined;
  private incomplete = false;

  constructor() {
    // The browser sends no "input" event while the date is still incomplete.
    merge(fromEvent(this.element, 'keyup'), fromEvent(this.element, 'blur'))
      .pipe(takeUntilDestroyed(inject(DestroyRef)))
      .subscribe(() => {
        if (this.isIncomplete() !== this.incomplete) this.revalidate();
      });
  }

  ngOnChanges(): void {
    this.revalidate();
  }

  registerOnValidatorChange(fn: () => void): void {
    this.revalidate = fn;
  }

  validate(control: AbstractControl): ValidationErrors | null {
    this.incomplete = this.isIncomplete();
    if (this.incomplete) return { dateIncomplete: true };

    const value = control.value as string | null;
    if (!value) return null;
    // Same-format ISO dates compare correctly as text.
    const min = this.min();
    const max = this.max();
    if (min && value < min) return { dateMin: { min, actual: value } };
    if (max && value > max) return { dateMax: { max, actual: value } };
    return null;
  }

  private isIncomplete(): boolean {
    return this.element.validity?.badInput ?? false;
  }
}
