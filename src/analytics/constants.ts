/** Documented, deterministic analytics parameters. Mirrored in ANALYTICS_SPECIFICATION.md. */
export const ANALYTICS_PARAMS = {
  /** A new conversation session starts when the gap since the previous message exceeds this. */
  sessionGapMinutes: 45,
  /** A message starts a new conversation burst when the gap since the previous message is at least this. */
  initiationGapMinutes: 120,
  /** Prompts answered later than this are counted as unanswered (outside the response window). */
  responseWindowHours: 12,
  /** Late-night window (local time): 00:00–04:59. */
  nightStartHour: 0,
  nightEndHour: 5,
  /** Extended night window: 22:00–05:59. */
  extendedNightStartHour: 22,
  extendedNightEndHour: 6,
  /** Early-bird window: 05:00–08:59. */
  earlyBirdStartHour: 5,
  earlyBirdEndHour: 9,
  /** Lunch window: 12:00–13:59. */
  lunchStartHour: 12,
  lunchEndHour: 14,
  /** Monday = 0 … Sunday = 6 → weekend days. */
  weekendWeekdays: [5, 6] as const,
  /** Estimated typing time assumes 40 words per minute. */
  typingWordsPerMinute: 40,
  topWordsLimit: 12,
  topPhrasesLimit: 6,
  topicsLimit: 8,
  /** A word must appear in at least this many messages to count as a recurring topic. */
  topicsMinMessages: 2,
  /** A title-like glyph accent limit. */
} as const;
