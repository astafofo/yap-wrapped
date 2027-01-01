/** Locale-stable formatting helpers. The app renders in en-US style digits in every locale. */

const INT = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const DEC1 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1, minimumFractionDigits: 0 });
const DEC2 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 0 });

export function formatInt(n: number): string {
  if (!Number.isFinite(n)) return '—';
  return INT.format(Math.round(n));
}

/** Compact counts for chart axes: 1.2k, 12k, 1.1M. */
export function formatCompact(n: number): string {
  if (!Number.isFinite(n)) return '—';
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `${trimZero((n / 1_000_000).toFixed(1))}M`;
  if (abs >= 10_000) return `${trimZero((n / 1_000).toFixed(0))}k`;
  if (abs >= 1_000) return `${trimZero((n / 1_000).toFixed(1))}k`;
  return String(Math.round(n));
}

function trimZero(text: string): string {
  return text.replace(/\.0$/, '');
}

export function formatDecimal(n: number, digits: 1 | 2 = 1): string {
  if (!Number.isFinite(n)) return '—';
  return (digits === 1 ? DEC1 : DEC2).format(n);
}

/** "42%" or "42.5%" — callers choose precision. */
export function formatPercent(value: number, digits: 0 | 1 = 0): string {
  if (!Number.isFinite(value)) return '—';
  return `${digits === 1 ? DEC1.format(value) : INT.format(Math.round(value))}%`;
}

/** Share of a whole, guarding against 0. `percent(1, 3)` → 33.3 (%). */
export function percentOf(part: number, whole: number): number {
  if (!whole) return 0;
  return (part / whole) * 100;
}

/**
 * Human duration from milliseconds. Compact by design: "45s", "12m", "3h 05m", "2d 4h".
 * Under a minute but positive is rounded to seconds.
 */
export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '—';
  const totalSeconds = Math.round(ms / 1000);
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const totalMinutes = Math.round(totalSeconds / 60);
  if (totalMinutes < 60) return `${totalMinutes}m`;
  const totalHours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (totalHours < 24) return minutes > 0 ? `${totalHours}h ${String(minutes).padStart(2, '0')}m` : `${totalHours}h`;
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
}

/** Rounder duration for headlines: "about 3 hours", "2 days". */
export function formatDurationRough(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '—';
  const minutes = ms / 60_000;
  if (minutes < 1) return `${Math.max(1, Math.round(ms / 1000))} seconds`;
  if (minutes < 60) return `${Math.round(minutes)} minute${Math.round(minutes) === 1 ? '' : 's'}`;
  const hours = minutes / 60;
  if (hours < 48) {
    const rounded = Math.round(hours * 10) / 10;
    return `${trimZero(rounded.toFixed(1))} hour${rounded === 1 ? '' : 's'}`;
  }
  const days = Math.round(hours / 24);
  return `${formatInt(days)} day${days === 1 ? '' : 's'}`;
}

/** Ultra-compact rounded duration for tight chart axes: "45s", "58m", "2.2h", "3d". */
export function formatDurationAxis(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '—';
  const minutes = ms / 60_000;
  if (minutes < 1) return `${Math.max(1, Math.round(ms / 1000))}s`;
  if (minutes < 60) return `${Math.round(minutes)}m`;
  const hours = minutes / 60;
  if (hours < 48) {
    const rounded = Math.round(hours * 10) / 10;
    return `${trimZero(rounded.toFixed(1))}h`;
  }
  return `${formatInt(Math.round(hours / 24))}d`;
}

/** "3 hours 12 minutes" style from minutes, for the typing-time estimate. */
export function formatMinutesRough(totalMinutes: number): string {
  if (!Number.isFinite(totalMinutes) || totalMinutes < 0) return '—';
  if (totalMinutes < 1) return 'under a minute';
  const rounded = Math.round(totalMinutes);
  if (rounded < 60) return `${rounded} minute${rounded === 1 ? '' : 's'}`;
  const hours = Math.floor(rounded / 60);
  const minutes = rounded % 60;
  const hPart = `${formatInt(hours)} hour${hours === 1 ? '' : 's'}`;
  return minutes > 0 ? `${hPart} ${minutes} minute${minutes === 1 ? '' : 's'}` : hPart;
}

/** 0–23 → "3 AM", "12 PM", "11 PM". */
export function formatHour(hour: number): string {
  const h = ((Math.round(hour) % 24) + 24) % 24;
  if (h === 0) return '12 AM';
  if (h === 12) return '12 PM';
  return h < 12 ? `${h} AM` : `${h - 12} PM`;
}

export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;
export const WEEKDAYS_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
export const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;
export const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

function parseDateParts(date: string): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return null;
  return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) };
}

/** "March 14, 2025" */
export function formatDateLong(date: string, opts: { year?: boolean } = {}): string {
  const p = parseDateParts(date);
  if (!p) return date;
  const includeYear = opts.year ?? true;
  return `${MONTHS[p.m - 1]} ${p.d}${includeYear ? `, ${p.y}` : ''}`;
}

/** "Mar 14" (adds year when asked) */
export function formatDateShort(date: string, opts: { year?: boolean } = {}): string {
  const p = parseDateParts(date);
  if (!p) return date;
  return `${MONTHS_SHORT[p.m - 1]} ${p.d}${opts.year ? `, ${p.y}` : ''}`;
}

/** "March 2025" from "2025-03". */
export function formatMonth(month: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(month);
  if (!m) return month;
  return `${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
}

/** "Mar '25" */
export function formatMonthShort(month: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(month);
  if (!m) return month;
  return `${MONTHS_SHORT[Number(m[2]) - 1]} ’${m[1]!.slice(2)}`;
}

/** Format a UTC ms timestamp as local date+time in an IANA zone, e.g. "Mar 14, 2025, 11:42 PM". */
export function formatTimestamp(timestamp: number, timeZone: string, opts: { date?: boolean; time?: boolean; year?: boolean } = {}): string {
  const { date = true, time = true, year = true } = opts;
  try {
    const fmt = new Intl.DateTimeFormat('en-US', {
      timeZone,
      ...(date ? { month: 'short', day: 'numeric', ...(year ? { year: 'numeric' } : {}) } : {}),
      ...(time ? { hour: 'numeric', minute: '2-digit', hour12: true } : {}),
    });
    return fmt.format(new Date(timestamp));
  } catch {
    return new Date(timestamp).toISOString();
  }
}

/** Date span label: "Jan 3 – Mar 9, 2025" or "Dec 20, 2024 – Jan 5, 2025". */
export function formatDateRange(from: string, to: string): string {
  const a = parseDateParts(from);
  const b = parseDateParts(to);
  if (!a || !b) return '';
  if (from === to) return formatDateLong(from);
  if (a.y === b.y) {
    if (a.m === b.m) return `${MONTHS[a.m - 1]} ${a.d} – ${b.d}, ${a.y}`;
    return `${MONTHS_SHORT[a.m - 1]} ${a.d} – ${MONTHS_SHORT[b.m - 1]} ${b.d}, ${a.y}`;
  }
  return `${MONTHS_SHORT[a.m - 1]} ${a.d}, ${a.y} – ${MONTHS_SHORT[b.m - 1]} ${b.d}, ${b.y}`;
}

/** Seconds → "0:42" / "12:07". */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

/** Pluralise a noun with a count, e.g. pluralise(1, 'message') → "1 message". */
export function pluralise(count: number, singular: string, plural?: string): string {
  return `${formatInt(count)} ${count === 1 ? singular : (plural ?? `${singular}s`)}`;
}

/** Anonymised participant labels: A, B, C … Z, AA, AB … */
export function anonymisedLabel(index: number): string {
  let n = index;
  let out = '';
  do {
    out = String.fromCharCode(65 + (n % 26)) + out;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return `Member ${out}`;
}

export function ordinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}
