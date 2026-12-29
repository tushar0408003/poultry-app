/**
 * Calendar dates travel as "YYYY-MM-DD" strings (same as the API). Conversions
 * to/from Date use the phone's local calendar, so "today" is the shop's today.
 */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const pad = (n: number) => n.toString().padStart(2, '0');

export function toDateString(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Local Date at noon (avoids DST edge cases) for a "YYYY-MM-DD" string. */
export function fromDateString(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}

export const todayString = () => toDateString(new Date());

export function addDaysString(s: string, days: number): string {
  const d = fromDateString(s);
  d.setDate(d.getDate() + days);
  return toDateString(d);
}

export function addMonthsString(s: string, months: number): string {
  const d = fromDateString(s);
  d.setDate(1);
  d.setMonth(d.getMonth() + months);
  return toDateString(d);
}

/** Days of the month containing `s`, led by nulls so the 1st falls under its weekday (weeks start on Sunday). */
export function monthGrid(s: string): (string | null)[] {
  const [y, m] = s.split('-').map(Number);
  const blanks = new Date(y, m - 1, 1, 12).getDay();
  const days = new Date(y, m, 0, 12).getDate();
  return [...Array<null>(blanks).fill(null), ...Array.from({ length: days }, (_, i) => `${y}-${pad(m)}-${pad(i + 1)}`)];
}

/** "3 Nov 2026" */
export function formatDate(s: string): string {
  const d = fromDateString(s);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** "Tue, 3 Nov" */
export function formatDateShort(s: string): string {
  const d = fromDateString(s);
  return `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

/** "3 Nov" */
export function formatDayMonth(s: string): string {
  const d = fromDateString(s);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

/** "Nov 2026" from "YYYY-MM" or "YYYY-MM-DD" */
export function formatMonth(s: string): string {
  const [y, m] = s.split('-').map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}

export function friendlyDate(s: string): string {
  const today = todayString();
  if (s === today) return 'Today';
  if (s === addDaysString(today, -1)) return 'Yesterday';
  return formatDate(s);
}

/** "today", "yesterday", "12 days ago" */
export function daysAgo(s: string, today = todayString()): string {
  // Both at local noon, so rounding absorbs a DST hour.
  const days = Math.round((fromDateString(today).getTime() - fromDateString(s).getTime()) / 86_400_000);
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
}
