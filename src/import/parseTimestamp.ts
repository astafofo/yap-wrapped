/**
 * Timestamp parsing for chat exports. Returns UTC epoch milliseconds or null — never guesses.
 * Text timestamps without an explicit offset are treated as UTC, which is what DiscordChatExporter
 * writes into HTML / TXT exports.
 */

const MONTHS: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

function fullYear(y: number): number {
  if (y >= 100) return y;
  return y >= 70 ? 1900 + y : 2000 + y;
}

function to24Hour(hour: number, meridiem: string | undefined): number | null {
  if (!meridiem) return hour >= 0 && hour <= 23 ? hour : null;
  if (hour < 1 || hour > 12) return null;
  const isPm = /^p/i.test(meridiem);
  if (isPm) return hour === 12 ? 12 : hour + 12;
  return hour === 12 ? 0 : hour;
}

function buildUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  ms: number,
  offsetMinutes: number,
): number | null {
  if (year < 1970 || year > 3000) return null; // Discord did not exist before 1970; reject nonsense
  if (month < 1 || month > 12) return null;
  if (day < 1 || day > 31) return null;
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59 || second < 0 || second > 59) return null;
  const base = Date.UTC(year, month - 1, day, hour, minute, second, ms);
  if (!Number.isFinite(base)) return null;
  const check = new Date(base);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day ||
    check.getUTCHours() !== hour ||
    check.getUTCMinutes() !== minute
  ) {
    return null; // e.g. February 30th
  }
  return base - offsetMinutes * 60_000;
}

const ISO_RE =
  /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:[.,](\d{1,9}))?)?\s*(Z|[+-]\d{2}:?\d{2})?$/i;

function parseIso(text: string): number | null {
  const m = ISO_RE.exec(text);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const hour = Number(m[4]);
  const minute = Number(m[5]);
  const second = m[6] ? Number(m[6]) : 0;
  const frac = m[7] ? Number(m[7].slice(0, 3).padEnd(3, '0')) : 0;
  let offsetMinutes = 0;
  const tz = m[8];
  if (tz && tz.toUpperCase() !== 'Z') {
    const sign = tz[0] === '-' ? -1 : 1;
    const digits = tz.slice(1).replace(':', '');
    const oh = Number(digits.slice(0, 2));
    const om = Number(digits.slice(2, 4));
    offsetMinutes = sign * (oh * 60 + om);
  }
  return buildUtc(year, month, day, hour, minute, second, frac, offsetMinutes);
}

// "Monday, January 1, 2024 12:00 PM" / "Jan 1, 2024 12:00 am" / "January 1 2024 00:00"
const NAMED_MDY_RE =
  /^(?:[A-Za-z]+\.?,\s*)?([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})(?:,?\s+(?:at\s+)?)?\s*(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp]\.?[Mm]\.?)?$/;

// "1/1/2024 12:00 PM" / "01/02/2024, 14:05" (US ordering)
const NUMERIC_MDY_RE =
  /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4}),?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp]\.?[Mm]\.?)?$/;

// "1-Jan-24 12:00 PM" / "01 Jan 2024 12:00"
const NAMED_DMY_RE =
  /^(\d{1,2})[-\s]([A-Za-z]{3,9})[-\s](\d{2,4}),?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp]\.?[Mm]\.?)?$/;

// "2024-01-01 12:00" (no seconds / offset)
const ISO_SPACE_RE = /^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?$/;

export function parseTimestamp(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const text = raw.replace(/\u00a0/g, ' ').replace(/\u202f/g, ' ').trim().replace(/\s+/g, ' ');
  if (!text) return null;

  const iso = parseIso(text);
  if (iso !== null) return iso;

  let m = NAMED_MDY_RE.exec(text);
  if (m) {
    const month = MONTHS[m[1]!.toLowerCase()];
    if (!month) return null;
    const hour = to24Hour(Number(m[4]), m[7]);
    if (hour === null) return null;
    return buildUtc(
      Number(m[3]),
      month,
      Number(m[2]),
      hour,
      Number(m[5]),
      m[6] ? Number(m[6]) : 0,
      0,
      0,
    );
  }

  m = NAMED_DMY_RE.exec(text);
  if (m) {
    const month = MONTHS[m[2]!.toLowerCase()];
    if (!month) return null;
    const hour = to24Hour(Number(m[4]), m[7]);
    if (hour === null) return null;
    return buildUtc(
      fullYear(Number(m[3])),
      month,
      Number(m[1]),
      hour,
      Number(m[5]),
      m[6] ? Number(m[6]) : 0,
      0,
      0,
    );
  }

  m = NUMERIC_MDY_RE.exec(text);
  if (m) {
    const hour = to24Hour(Number(m[4]), m[7]);
    if (hour === null) return null;
    const first = Number(m[1]);
    const second = Number(m[2]);
    // US ordering (M/D/Y) is documented; if the first number cannot be a month, fall back to D/M/Y.
    let month = first;
    let day = second;
    if (first > 12 && second <= 12) {
      month = second;
      day = first;
    }
    return buildUtc(fullYear(Number(m[3])), month, day, hour, Number(m[5]), m[6] ? Number(m[6]) : 0, 0, 0);
  }

  m = ISO_SPACE_RE.exec(text);
  if (m) {
    return buildUtc(
      Number(m[1]),
      Number(m[2]),
      Number(m[3]),
      Number(m[4]),
      Number(m[5]),
      m[6] ? Number(m[6]) : 0,
      0,
      0,
    );
  }

  return null;
}
