import { formatDate } from '@angular/common';

/** Business time zone (AGENTS.md): every "today" is the Dubai calendar day. */
export const BUSINESS_TIME_ZONE = 'Asia/Dubai';

/** Today's date in Dubai as YYYY-MM-DD (what DATE columns and the API expect). */
export function businessToday(now: Date = new Date()): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: BUSINESS_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/**
 * A DATE value (YYYY-MM-DD) for display as dd-MMM-yyyy. Date-only strings
 * are formatted as calendar dates, never shifted by the browser's time zone.
 */
export function displayDate(value: string | null | undefined): string {
  if (!value) return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return value;
  const [, y, m, d] = match;
  return formatDate(new Date(Number(y), Number(m) - 1, Number(d)), 'dd-MMM-yyyy', 'en-US');
}

/** An ISO timestamp for display in Dubai time as dd-MMM-yyyy HH:mm. */
export function displayDateTime(value: string | null | undefined): string {
  if (!value) return '';
  return formatDate(value, 'dd-MMM-yyyy HH:mm', 'en-US', '+0400');
}

/** The time of an ISO timestamp in Dubai as HH:mm. */
export function displayTime(value: string | null | undefined): string {
  return value ? formatDate(value, 'HH:mm', 'en-US', '+0400') : '';
}

/**
 * YYYY-MM-DD plus whole months, clamped to the month's last day (31-Aug + 6
 * = 28-Feb), the same rule as the API (Carbon addMonthsNoOverflow). Used only
 * to preview server-computed dates.
 */
export function addMonthsNoOverflow(value: string, months: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return '';
  const [y, m, d] = [Number(match[1]), Number(match[2]) - 1, Number(match[3])];
  const target = new Date(Date.UTC(y, m + months, 1));
  const lastDay = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(d, lastDay));
  return target.toISOString().slice(0, 10);
}
