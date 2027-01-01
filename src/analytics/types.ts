import type { ExportFormat, ScopeOptions, SourceFileInfo } from '../import/types';
import type { AwardResults } from '../awards/types';

export interface HourCount {
  hour: number;
  count: number;
}

export interface WordCount {
  word: string;
  count: number;
}

export interface PhraseCount {
  phrase: string;
  count: number;
}

export interface EmojiCount {
  emoji: string;
  count: number;
  custom: boolean;
}

export interface TopicCount {
  word: string;
  messageCount: number;
}

export interface DayCount {
  date: string;
  count: number;
  /** Days since 1970-01-01 in the selected timezone's calendar. */
  dayIndex: number;
}

export interface MonthCount {
  month: string; // YYYY-MM
  count: number;
}

export interface LongestMessage {
  characters: number;
  words: number;
  timestamp: number;
  excerpt: string;
}

export interface ResponseStats {
  /** Reply opportunities: times someone else posted while this person had no pending reply. */
  prompts: number;
  /** Opportunities answered within the 12-hour response window. */
  responses: number;
  responseRatePercent: number;
  medianMs: number | null;
  meanMs: number | null;
}

export interface ParticipantSummary {
  key: string;
  name: string;
  /** Position in the message-count ranking (0 = most messages). Also drives palette assignment. */
  rank: number;
  colorIndex: number;

  messages: number;
  sharePercent: number;
  totalWords: number;
  avgWordsPerMessage: number;
  totalCharacters: number;
  avgCharsPerMessage: number;
  longestMessage: LongestMessage | null;
  activeDays: number;
  /** The participant's own busiest local day (ties resolve to the earliest date). */
  busiestDay: { date: string; count: number } | null;
  messagesPerActiveDay: number;
  firstTimestamp: number;
  lastTimestamp: number;

  hourCounts: number[]; // 24 buckets, local hour
  weekdayCounts: number[]; // 7 buckets, Monday = 0 … Sunday = 6
  mostActiveHour: number | null;
  mostActiveHourCount: number;
  mostActiveWeekday: number | null;
  mostActiveWeekdayCount: number;

  topWords: WordCount[];
  topPhrases: PhraseCount[];
  uniqueContentWords: number;
  contentWordCount: number;
  /** Unique content words per 1,000 content-word occurrences. */
  vocabularyRichness: number;

  emoji: {
    total: number;
    unicode: number;
    custom: number;
    perMessage: number;
    top: EmojiCount[];
  };
  attachments: number;
  imageAttachments: number;
  stickers: number;
  links: number;
  questions: number;
  editedMessages: number;
  reactionsReceived: number;

  longestMessageStreak: number;
  initiations: number;
  initiationSharePercent: number;

  lateNightMessages: number; // 00:00–04:59 local
  lateNightSharePercent: number;
  nightShiftMessages: number; // 22:00–05:59 local
  earlyBirdMessages: number; // 05:00–08:59 local
  lunchMessages: number; // 12:00–13:59 local
  weekendMessages: number;
  weekendSharePercent: number;

  shoutyMessages: number;
  shoutySharePercent: number; // messages with ≥ 4 letters and ≥ 60% uppercase
  lowercaseMessages: number;
  lowercaseSharePercent: number; // messages with letters and no uppercase letters
  shortMessages: number; // ≤ 2 words
  shortSharePercent: number;
  exclamations: number;
  exclamationsPerMessage: number;
  ellipsisMessages: number;
  actuallyCount: number;
  laughMessages: number;
  agreementMessages: number;
  multilineMessages: number; // 3+ lines
  sessionEndings: number;
  broCount: number;
  broPer1000Words: number;

  longestGap: {
    gapMs: number;
    beforeTimestamp: number;
    afterTimestamp: number;
  } | null;

  response: ResponseStats;

  /** Voice calls started by this participant inside the selected scope. */
  callsStarted: number;
  /** Total duration (ms) of voice calls started by this participant. */
  callMs: number;
}

export interface SessionSummary {
  start: number;
  end: number;
  durationMs: number;
  messages: number;
  participantCount: number;
  dominantKey: string;
  dominantName: string;
  initiatorKey: string;
  initiatorName: string;
}

export interface AnalysisOverview {
  totalMessages: number;
  participants: number;
  totalWords: number;
  totalCharacters: number;
  totalEmoji: number;
  totalLinks: number;
  totalAttachments: number;
  totalStickers: number;
  totalReactions: number;
  firstTimestamp: number;
  lastTimestamp: number;
  firstDate: string;
  lastDate: string;
  spanDays: number;
  activeDays: number;
  activeDaySharePercent: number;
  avgMessagesPerActiveDay: number;
  avgWordsPerMessage: number;
  avgCharsPerMessage: number;
  busiestDay: { date: string; count: number; tiedWith: string[] } | null;
  busiestMonth: { month: string; count: number } | null;
  longestActiveStreak: { days: number; startDate: string; endDate: string };
  lateNightMessages: number;
  lateNightSharePercent: number;
  /** Voice-call events found in the export (DiscordChatExporter JSON/HTML call entries). */
  callCount: number;
  totalCallMs: number;
  longestCallMs: number;
  longestCall: {
    durationMs: number;
    timestamp: number;
    starterKey: string;
    starterName: string;
  } | null;
  /** Rough estimate: total words ÷ 40 wpm. Excludes reading, thinking and lurking. */
  estimatedTypingMinutes: number;
  excluded: {
    system: number;
    bot: number;
    other: number;
    outsideScope: number;
  };
}

export interface Dynamics {
  hourCounts: number[];
  weekdayCounts: number[];
  busiestHour: number;
  busiestWeekday: number;
  daily: DayCount[];
  monthly: MonthCount[];
  topWords: WordCount[];
  topPhrases: PhraseCount[];
  /** Most-used emoji across everyone in scope (Unicode and custom combined). */
  topEmoji: EmojiCount[];
  topics: TopicCount[];
  sessions: {
    count: number;
    longest: SessionSummary | null;
    topSessions: SessionSummary[];
    avgMessagesPerSession: number;
    avgDurationMs: number;
    medianDurationMs: number;
  };
  initiations: { bursts: number };
  responses: {
    windowHours: number;
    byParticipant: Record<string, ResponseStats>;
  };
  /** Longest silence between two consecutive messages from anyone in scope. */
  longestSilence: {
    gapMs: number;
    fromTimestamp: number;
    toTimestamp: number;
    beforeName: string;
    afterName: string;
  } | null;
  /** Voice-call count and duration per YYYY-MM month. Empty when no calls were exported. */
  callsByMonth: Array<{ month: string; count: number; durationMs: number }>;
}

export interface AnalysisMeta {
  title: string;
  subtitle: string;
  demo: boolean;
  timezone: string;
  generatedAt: number;
  selection: {
    participantKeys: string[];
    dateFrom: string | null;
    dateTo: string | null;
    participantNames: Record<string, string>;
  };
  files: SourceFileInfo[];
  formats: ExportFormat[];
  datasetMessages: number;
  excludedByScope: number;
  includedMessages: number;
  thresholds: {
    sessionGapMinutes: number;
    initiationGapMinutes: number;
    responseWindowHours: number;
    nightStartHour: number;
    nightEndHour: number;
    extendedNightStartHour: number;
    extendedNightEndHour: number;
    earlyBirdStartHour: number;
    earlyBirdEndHour: number;
    typingWordsPerMinute: number;
  };
}

export interface AnalysisResult {
  meta: AnalysisMeta;
  overview: AnalysisOverview;
  participants: ParticipantSummary[];
  dynamics: Dynamics;
  awards: AwardResults;
}

export type { ScopeOptions };
