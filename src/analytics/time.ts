/** Timezone-aware calendar helpers. All conversions use Intl — no server, no libraries. */

export interface ZonedInfo {
  year: number;
  month: number; // 1–12
  day: number; // 1–31
  hour: number; // 0–23
  minute: number;
  /** Monday = 0 … Sunday = 6 */
  weekdayMon0: number;
  /** Days since 1970-01-01 in this calendar. */
  dayIndex: number;
  /** YYYY-MM-DD */
  date: string;
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function getFormatter(timeZone: string): Intl.DateTimeFormat {
  let fmt = formatterCache.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    formatterCache.set(timeZone, fmt);
  }
  return fmt;
}

export function isValidTimeZone(timeZone: string): boolean {
  if (!timeZone) return false;
  try {
    getFormatter(timeZone);
    return true;
  } catch {
    return false;
  }
}

export function browserTimeZone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && isValidTimeZone(tz)) return tz;
  } catch {
    // ignore
  }
  return 'UTC';
}

export function dateToDayIndex(date: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return Number.NaN;
  return Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86_400_000);
}

export function dayIndexToDate(dayIndex: number): string {
  const d = new Date(dayIndex * 86_400_000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function weekdayMon0FromDayIndex(dayIndex: number): number {
  // 1970-01-01 was a Thursday. Monday = 0 → Thursday = 3.
  return (((dayIndex + 3) % 7) + 7) % 7;
}

export function isWeekend(weekdayMon0: number): boolean {
  return weekdayMon0 === 5 || weekdayMon0 === 6;
}

/** Convert an epoch timestamp into calendar parts in the given IANA timezone. */
export function zonedParts(timestamp: number, timeZone: string): ZonedInfo {
  const parts = getFormatter(timeZone).formatToParts(new Date(timestamp));
  let year = 1970;
  let month = 1;
  let day = 1;
  let hour = 0;
  let minute = 0;
  for (const p of parts) {
    switch (p.type) {
      case 'year':
        year = Number(p.value);
        break;
      case 'month':
        month = Number(p.value);
        break;
      case 'day':
        day = Number(p.value);
        break;
      case 'hour':
        hour = Number(p.value);
        break;
      case 'minute':
        minute = Number(p.value);
        break;
      default:
        break;
    }
  }
  if (hour === 24) hour = 0;
  const dayIndex = Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
  const date = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return {
    year,
    month,
    day,
    hour,
    minute,
    weekdayMon0: weekdayMon0FromDayIndex(dayIndex),
    dayIndex,
    date,
  };
}

export function localDateOf(timestamp: number, timeZone: string): string {
  return zonedParts(timestamp, timeZone).date;
}

export function monthKeyOf(info: ZonedInfo): string {
  return `${info.year}-${String(info.month).padStart(2, '0')}`;
}

/** Short timezone offset label such as "GMT+5:30". */
export function offsetLabel(timeZone: string, at: number = Date.now()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'shortOffset' }).formatToParts(
      new Date(at),
    );
    return parts.find((p) => p.type === 'timeZoneName')?.value ?? timeZone;
  } catch {
    return timeZone;
  }
}

const FALLBACK_ZONES = [
  'UTC',
  'Pacific/Honolulu',
  'America/Anchorage',
  'America/Los_Angeles',
  'America/Denver',
  'America/Phoenix',
  'America/Chicago',
  'America/Mexico_City',
  'America/New_York',
  'America/Toronto',
  'America/Bogota',
  'America/Sao_Paulo',
  'America/Argentina/Buenos_Aires',
  'Europe/London',
  'Europe/Dublin',
  'Europe/Lisbon',
  'Europe/Paris',
  'Europe/Berlin',
  'Europe/Madrid',
  'Europe/Rome',
  'Europe/Amsterdam',
  'Europe/Stockholm',
  'Europe/Warsaw',
  'Europe/Athens',
  'Europe/Helsinki',
  'Europe/Istanbul',
  'Europe/Moscow',
  'Africa/Lagos',
  'Africa/Cairo',
  'Africa/Nairobi',
  'Africa/Johannesburg',
  'Asia/Jerusalem',
  'Asia/Dubai',
  'Asia/Karachi',
  'Asia/Kolkata',
  'Asia/Calcutta',
  'Asia/Dhaka',
  'Asia/Bangkok',
  'Asia/Jakarta',
  'Asia/Singapore',
  'Asia/Hong_Kong',
  'Asia/Shanghai',
  'Asia/Taipei',
  'Asia/Manila',
  'Asia/Seoul',
  'Asia/Tokyo',
  'Australia/Perth',
  'Australia/Adelaide',
  'Australia/Brisbane',
  'Australia/Sydney',
  'Pacific/Auckland',
  'Pacific/Fiji',
];

/** A tidy list of IANA timezones for the selector (browser list when available). */
export function availableTimeZones(): string[] {
  const set = new Set<string>(['UTC']);
  try {
    const intl = Intl as typeof Intl & { supportedValuesOf?: (key: string) => string[] };
    const supported = intl.supportedValuesOf?.('timeZone');
    if (supported && supported.length > 0) {
      for (const tz of supported) {
        if (tz.startsWith('Etc/') && tz !== 'Etc/UTC') continue;
        set.add(tz);
      }
    }
  } catch {
    // ignore
  }
  for (const tz of FALLBACK_ZONES) set.add(tz);
  if (isValidTimeZone(browserTimeZone())) set.add(browserTimeZone());
  return Array.from(set).sort((a, b) => (a === 'UTC' ? -1 : b === 'UTC' ? 1 : a.localeCompare(b)));
}
