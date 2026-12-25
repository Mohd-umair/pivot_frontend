import { Signal, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, map, of } from 'rxjs';

import { addMonthsNoOverflow, displayDate } from '../../shared/util/dates';
import { HseGateway } from './hse.gateway';

/**
 * Months between refreshers as set in Admin > Settings right now, null until
 * known. Always asked again: an admin may have changed it since the app was
 * opened, and the API works the due date out from the current value.
 * Call it where inject() works (a field initialiser).
 */
export function injectRefresherMonths(): Signal<number | null> {
  return toSignal(
    inject(HseGateway)
      .options(true)
      .pipe(
        map((o) => o.refresher_months),
        catchError(() => of(null)),
      ),
    { initialValue: null },
  );
}

/** "Next refresher due 25-Jun-2027 (every 6 months)", or empty while the date or interval is not known. */
export function refresherPreview(conductedOn: string, months: number | null): string {
  const due = months && conductedOn ? displayDate(addMonthsNoOverflow(conductedOn, months)) : '';
  return due ? `Next refresher due ${due} (every ${months} months)` : '';
}
