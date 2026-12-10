// Dates are stored as local 'YYYY-MM-DD' strings and times as local 'HH:mm' strings.

export function toDateStr(date: Date): string {
  return date.toLocaleDateString('en-CA');
}

export function todayStr(): string {
  return toDateStr(new Date());
}

// new Date('YYYY-MM-DD') parses as UTC, which is the previous day west of UTC.
export function parseLocalDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(dateStr: string, days: number): string {
  const date = parseLocalDate(dateStr);
  date.setDate(date.getDate() + days);
  return toDateStr(date);
}

/** Whole days from a to b (b - a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((parseLocalDate(b).getTime() - parseLocalDate(a).getTime()) / 86_400_000);
}

// 'YYYY-MM' for the month a date falls in.
export function monthKeyOf(dateStr: string): string {
  return dateStr.slice(0, 7);
}

export function addMonths(monthKey: string, months: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  return toDateStr(new Date(y, m - 1 + months, 1)).slice(0, 7);
}

/** 0 = Sunday … 6 = Saturday. */
export function weekdayOf(dateStr: string): number {
  return parseLocalDate(dateStr).getDay();
}

export function dayOfMonth(dateStr: string): number {
  return Number(dateStr.slice(8, 10));
}

/** The Sunday that starts the week a date is in. */
export function startOfWeek(dateStr: string): string {
  return addDays(dateStr, -weekdayOf(dateStr));
}

export function longDate(dateStr: string): string {
  return parseLocalDate(dateStr).toLocaleDateString('en-US', {
    weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
  });
}

/** 'Thu, Dec 10' */
export function shortDate(dateStr: string): string {
  return parseLocalDate(dateStr).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

/** 'Thursday, Dec 10' */
export function dayTitle(dateStr: string): string {
  return parseLocalDate(dateStr).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
}

export function monthTitle(monthKey: string): string {
  return parseLocalDate(`${monthKey}-01`).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

export function minutesOf(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function hhmmOf(minutes: number): string {
  const m = Math.max(0, Math.min(23 * 60 + 59, Math.round(minutes)));
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

export function hhmmFromDate(d: Date): string {
  return hhmmOf(d.getHours() * 60 + d.getMinutes());
}

/** '14:05' → '2:05 PM' */
export function fmtTime(hhmm: string | null | undefined): string {
  if (!hhmm) return '';
  const [h, m] = hhmm.split(':').map(Number);
  const suffix = h < 12 ? 'AM' : 'PM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

/** 67 → '1h 07m', 25 → '25 min' */
export function fmtDuration(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
}

/** Milliseconds → '14:32' (or '1:02:03'). */
export function fmtClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = h ? String(m).padStart(2, '0') : String(m);
  return `${h ? h + ':' : ''}${mm}:${String(s).padStart(2, '0')}`;
}

export function newId(): string {
  const c = globalThis.crypto as Crypto | undefined;
  return c?.randomUUID ? c.randomUUID().replace(/-/g, '').slice(0, 20) : Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
}
