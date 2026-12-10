// Dates are stored as local 'YYYY-MM-DD' strings throughout the app.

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

// 'YYYY-MM' for the month a date falls in.
export function monthKeyOf(dateStr: string): string {
  return dateStr.slice(0, 7);
}

export function addMonths(monthKey: string, months: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  return toDateStr(new Date(y, m - 1 + months, 1)).slice(0, 7);
}

export function longDate(dateStr: string): string {
  return parseLocalDate(dateStr).toLocaleDateString('en-US', {
    weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
  });
}
