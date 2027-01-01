import { describe, expect, it } from 'vitest';
import { formatDurationAxis, formatDurationRough, formatMonthShort } from '../src/lib/format';

describe('duration formatting', () => {
  it('keeps rough durations readable', () => {
    expect(formatDurationRough(45_000)).toBe('45 seconds');
    expect(formatDurationRough(60 * 60_000)).toBe('1 hour');
    expect(formatDurationRough(2.2 * 60 * 60_000)).toBe('2.2 hours');
  });

  it('formats axis-sized durations without losing magnitude', () => {
    expect(formatDurationAxis(30_000)).toBe('30s');
    expect(formatDurationAxis(58 * 60_000)).toBe('58m');
    expect(formatDurationAxis(1.3 * 60 * 60_000)).toBe('1.3h');
    expect(formatDurationAxis(3 * 60 * 60_000)).toBe('3h');
    expect(formatDurationAxis(50 * 60 * 60_000)).toBe('2d');
    expect(formatDurationAxis(-1)).toBe('—');
  });

  it('formats short month labels', () => {
    expect(formatMonthShort('2025-01')).toBe('Jan ’25');
  });
});
