import { describe, expect, it } from 'vitest';
import { parseTimestamp } from '../src/import/parseTimestamp';

describe('parseTimestamp', () => {
  it('reads ISO timestamps with Z and offsets', () => {
    expect(parseTimestamp('2024-03-14T18:40:00.000Z')).toBe(Date.UTC(2024, 2, 14, 18, 40, 0));
    expect(parseTimestamp('2024-03-14T18:40:00+05:30')).toBe(Date.UTC(2024, 2, 14, 13, 10, 0));
    expect(parseTimestamp('2024-03-14T18:40:00-04:00')).toBe(Date.UTC(2024, 2, 14, 22, 40, 0));
    expect(parseTimestamp('2024-03-14T18:40:00.123Z')).toBe(Date.UTC(2024, 2, 14, 18, 40, 0, 123));
  });

  it('reads ISO timestamps without seconds and with a space separator', () => {
    expect(parseTimestamp('2024-03-14 18:40')).toBe(Date.UTC(2024, 2, 14, 18, 40, 0));
    expect(parseTimestamp('2024-03-14 18:40:15')).toBe(Date.UTC(2024, 2, 14, 18, 40, 15));
  });

  it('treats timestamps without an offset as UTC', () => {
    expect(parseTimestamp('2024-03-14T18:40:00')).toBe(Date.UTC(2024, 2, 14, 18, 40, 0));
    expect(parseTimestamp('14-Mar-2024 18:40')).toBe(Date.UTC(2024, 2, 14, 18, 40, 0));
  });

  it('reads DiscordChatExporter default named timestamps (US style, 12-hour clock)', () => {
    expect(parseTimestamp('Thursday, March 14, 2024 6:40 PM')).toBe(Date.UTC(2024, 2, 14, 18, 40, 0));
    expect(parseTimestamp('Monday, January 1, 2024 12:00 AM')).toBe(Date.UTC(2024, 0, 1, 0, 0, 0));
    expect(parseTimestamp('Jan 1, 2024 12:00 pm')).toBe(Date.UTC(2024, 0, 1, 12, 0, 0));
  });

  it('reads named day-month-year timestamps', () => {
    expect(parseTimestamp('14-Mar-24 6:40 PM')).toBe(Date.UTC(2024, 2, 14, 18, 40, 0));
    expect(parseTimestamp('1-Jan-24 12:00 PM')).toBe(Date.UTC(2024, 0, 1, 12, 0, 0));
  });

  it('reads numeric dates, falling back to day/month when the first number exceeds 12', () => {
    expect(parseTimestamp('3/14/2024 6:40 PM')).toBe(Date.UTC(2024, 2, 14, 18, 40, 0));
    expect(parseTimestamp('14/03/2024 18:40')).toBe(Date.UTC(2024, 2, 14, 18, 40, 0));
    expect(parseTimestamp('3/4/2024 09:00')).toBe(Date.UTC(2024, 2, 4, 9, 0, 0));
    expect(parseTimestamp('31/12/2023 23:59')).toBe(Date.UTC(2023, 11, 31, 23, 59, 0));
  });

  it('rejects impossible calendar dates and out-of-range years', () => {
    expect(parseTimestamp('2024-02-30T10:00:00Z')).toBeNull();
    expect(parseTimestamp('2023-02-29T10:00:00Z')).toBeNull();
    expect(parseTimestamp('2024-13-01T10:00:00Z')).toBeNull();
    expect(parseTimestamp('2024-00-10T10:00:00Z')).toBeNull();
    expect(parseTimestamp('1969-12-31T23:59:59Z')).toBeNull();
    expect(parseTimestamp('3001-01-01T00:00:00Z')).toBeNull();
  });

  it('accepts leap days', () => {
    expect(parseTimestamp('2024-02-29T12:00:00Z')).toBe(Date.UTC(2024, 1, 29, 12, 0, 0));
  });

  it('returns null for junk and empty input', () => {
    expect(parseTimestamp('')).toBeNull();
    expect(parseTimestamp(null)).toBeNull();
    expect(parseTimestamp(undefined)).toBeNull();
    expect(parseTimestamp('yesterday evening')).toBeNull();
    expect(parseTimestamp('1734-99-99 99:99')).toBeNull();
  });
});
