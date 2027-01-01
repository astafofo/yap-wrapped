import { ANALYTICS_PARAMS } from './constants';
import { dayIndexToDate, isWeekend, isValidTimeZone, monthKeyOf, zonedParts } from './time';
import type { ZonedInfo } from './time';
import type {
  AnalysisMeta,
  AnalysisOverview,
  AnalysisResult,
  DayCount,
  Dynamics,
  EmojiCount,
  ParticipantSummary,
  PhraseCount,
  ResponseStats,
  SessionSummary,
  TopicCount,
  WordCount,
} from './types';
import type {
  NormalizedMessage,
  ScopeOptions,
  SourceFileInfo,
  ExportFormat,
} from '../import/types';
import { authorKeyOf, isExcludedType } from '../import/types';
import {
  charCount,
  countExclamations,
  countLinks,
  extractEmoji,
  hasEllipsis,
  hasQuestion,
  isAllLowercase,
  isContentWord,
  isShoutyMessage,
  lineCount,
  makeExcerpt,
  tokenizeWords,
} from '../lib/text';
import { evaluateAwards } from '../awards/evaluate';

const AGREEMENT_MESSAGES = new Set([
  'fr',
  'fr fr',
  'frfr',
  'real',
  'facts',
  'fax',
  'ong',
  'true',
  'this',
  'word',
  'exactly',
  'agreed',
  'yes',
  'yeah',
  'yep',
  'yup',
  'bet',
  'say less',
  'deadass',
  'no cap',
  '100',
  '💯',
  '💯💯',
  'period',
  'periodt',
  'preach',
]);

const LAUGH_RE =
  /(?:\blo+l+\b|\blmao+\b|\blmfao+\b|\brofl+\b|\b(?:ha){2,}h?\b|\b(?:he){2,}h?\b|😂|🤣)/iu;

interface ParticipantAcc {
  key: string;
  nameCounts: Map<string, number>;
  messages: number;
  totalWords: number;
  totalChars: number;
  longestMessage: { characters: number; words: number; timestamp: number; content: string } | null;
  activeDays: Set<number>;
  dayCounts: Map<string, number>;
  hourCounts: number[];
  weekdayCounts: number[];
  wordCounts: Map<string, number>;
  phraseCounts: Map<string, number>;
  contentWordCount: number;
  unicodeEmoji: Map<string, number>;
  customEmoji: Map<string, number>;
  unicodeCount: number;
  customCount: number;
  attachments: number;
  imageAttachments: number;
  stickers: number;
  links: number;
  questions: number;
  edited: number;
  reactionsReceived: number;
  lateNight: number;
  nightShift: number;
  earlyBird: number;
  lunch: number;
  weekend: number;
  shouty: number;
  lowercase: number;
  short: number;
  exclamations: number;
  ellipsis: number;
  actually: number;
  laugh: number;
  agreement: number;
  multiline: number;
  bro: number;

  // second pass
  longestStreak: number;
  initiations: number;
  sessionEndings: number;
  lastSeenTs: number | null;
  longestGap: { gapMs: number; beforeTimestamp: number; afterTimestamp: number } | null;
  responsePrompts: number;
  responseDelays: number[];
  pendingSince: number | null;
  callsStarted: number;
  callMs: number;
}

function createAcc(key: string): ParticipantAcc {
  return {
    key,
    nameCounts: new Map(),
    messages: 0,
    totalWords: 0,
    totalChars: 0,
    longestMessage: null,
    activeDays: new Set(),
    dayCounts: new Map(),
    hourCounts: new Array<number>(24).fill(0),
    weekdayCounts: new Array<number>(7).fill(0),
    wordCounts: new Map(),
    phraseCounts: new Map(),
    contentWordCount: 0,
    unicodeEmoji: new Map(),
    customEmoji: new Map(),
    unicodeCount: 0,
    customCount: 0,
    attachments: 0,
    imageAttachments: 0,
    stickers: 0,
    links: 0,
    questions: 0,
    edited: 0,
    reactionsReceived: 0,
    lateNight: 0,
    nightShift: 0,
    earlyBird: 0,
    lunch: 0,
    weekend: 0,
    shouty: 0,
    lowercase: 0,
    short: 0,
    exclamations: 0,
    ellipsis: 0,
    actually: 0,
    laugh: 0,
    agreement: 0,
    multiline: 0,
    bro: 0,
    longestStreak: 0,
    initiations: 0,
    sessionEndings: 0,
    lastSeenTs: null,
    longestGap: null,
    responsePrompts: 0,
    responseDelays: [],
    pendingSince: null,
    callsStarted: 0,
    callMs: 0,
  };
}

function inc(map: Map<string, number>, key: string, by = 1): void {
  map.set(key, (map.get(key) ?? 0) + by);
}

function topWordsFrom(map: Map<string, number>, limit: number, minCount = 1): WordCount[] {
  const entries: WordCount[] = [];
  for (const [word, count] of map) {
    if (count >= minCount) entries.push({ word, count });
  }
  entries.sort((a, b) => b.count - a.count || a.word.localeCompare(b.word, 'en'));
  return entries.slice(0, limit);
}

function topPhrasesFrom(
  map: Map<string, number>,
  limit: number,
  minCount = 2,
): Array<PhraseCount & { tokenCount: number }> {
  const entries: Array<PhraseCount & { tokenCount: number }> = [];
  for (const [phrase, count] of map) {
    if (count >= minCount) {
      entries.push({ phrase, count, tokenCount: phrase.split(' ').length });
    }
  }
  entries.sort(
    (a, b) =>
      b.count - a.count ||
      b.tokenCount - a.tokenCount ||
      a.phrase.localeCompare(b.phrase, 'en'),
  );
  return entries.slice(0, limit);
}

function emojiTop(
  unicode: Map<string, number>,
  custom: Map<string, number>,
  limit = 14,
): EmojiCount[] {
  const all: EmojiCount[] = [];
  for (const [emoji, count] of unicode) all.push({ emoji, count, custom: false });
  for (const [name, count] of custom) all.push({ emoji: `:${name}:`, count, custom: true });
  all.sort((a, b) => b.count - a.count || Number(a.custom) - Number(b.custom) || a.emoji.localeCompare(b.emoji));
  return all.slice(0, limit);
}

function argMax(values: number[], tieOrder?: number[]): { index: number; value: number } {
  let bestIndex = -1;
  let bestValue = -1;
  const order = tieOrder ?? values.map((_, i) => i);
  for (const idx of order) {
    const v = values[idx] ?? 0;
    if (v > bestValue) {
      bestValue = v;
      bestIndex = idx;
    }
  }
  return { index: bestIndex, value: bestValue };
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid]!;
  return (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function resolveName(nameCounts: Map<string, number>): string {
  let best = '';
  let bestCount = -1;
  for (const [name, count] of nameCounts) {
    if (count > bestCount) {
      best = name;
      bestCount = count;
    }
  }
  return best || 'Unknown user';
}

function sessionToSummary(
  start: number,
  end: number,
  messages: number,
  contributors: Map<string, number>,
  initiatorKey: string,
  names: Map<string, string>,
): SessionSummary {
  let dominantKey = initiatorKey;
  let dominantCount = -1;
  for (const [key, count] of contributors) {
    if (count > dominantCount || (count === dominantCount && key.localeCompare(dominantKey) < 0)) {
      dominantKey = key;
      dominantCount = count;
    }
  }
  return {
    start,
    end,
    durationMs: Math.max(0, end - start),
    messages,
    participantCount: contributors.size,
    dominantKey,
    dominantName: names.get(dominantKey) ?? 'Unknown user',
    initiatorKey,
    initiatorName: names.get(initiatorKey) ?? 'Unknown user',
  };
}

function keepTopSessions(top: SessionSummary[], session: SessionSummary, limit = 3): void {
  top.push(session);
  top.sort(
    (a, b) =>
      b.durationMs - a.durationMs || b.messages - a.messages || a.start - b.start,
  );
  if (top.length > limit) top.length = limit;
}

/** Let worker message queues flush during very large analyses. */
function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export interface AnalyzeOptions {
  title: string;
  subtitle: string;
  demo: boolean;
  files: SourceFileInfo[];
  formats: ExportFormat[];
  now?: number;
  onProgress?: (fraction: number) => void;
}

export async function analyzeConversation(
  messages: NormalizedMessage[],
  scope: ScopeOptions,
  options: AnalyzeOptions,
): Promise<AnalysisResult> {
  const report = options.onProgress ?? (() => undefined);
  const tz = isValidTimeZone(scope.timezone) ? scope.timezone : 'UTC';
  const selectedKeys = new Set(scope.participantKeys);
  const P = ANALYTICS_PARAMS;
  const sessionGapMs = P.sessionGapMinutes * 60_000;
  const initiationGapMs = P.initiationGapMinutes * 60_000;
  const responseWindowMs = P.responseWindowHours * 3_600_000;
  const dateFromIndex = scope.dateFrom ? Date.parse(`${scope.dateFrom}T00:00:00Z`) / 86_400_000 : null;
  const dateToIndex = scope.dateTo ? Date.parse(`${scope.dateTo}T00:00:00Z`) / 86_400_000 : null;

  /* ---------------------------------------------------------------------- */
  /*  Pass 0 — filter                                                       */
  /* ---------------------------------------------------------------------- */
  let systemCount = 0;
  let botCount = 0;
  let otherCount = 0;
  let outsideScope = 0;

  const ordered = messages
    .map((message, index) => ({ message, index }))
    .sort((a, b) => a.message.timestamp - b.message.timestamp || a.index - b.index)
    .map((entry) => entry.message);

  const included: NormalizedMessage[] = [];
  const infos: ZonedInfo[] = [];
  const callEvents: Array<{ key: string; timestamp: number; durationMs: number; month: string }> = [];

  for (let i = 0; i < ordered.length; i += 1) {
    const m = ordered[i]!;
    if (m.type === 'call') {
      const key = authorKeyOf(m);
      if (!selectedKeys.has(key)) continue;
      const info = zonedParts(m.timestamp, tz);
      if (dateFromIndex !== null && info.dayIndex < dateFromIndex) continue;
      if (dateToIndex !== null && info.dayIndex > dateToIndex) continue;
      // Every call notice counts as a call, even if the export has no usable end time.
      callEvents.push({
        key,
        timestamp: m.timestamp,
        durationMs: m.callDurationMs && m.callDurationMs > 0 ? m.callDurationMs : 0,
        month: monthKeyOf(info),
      });
      continue;
    }
    if (isExcludedType(m.type)) {
      if (m.type === 'system') systemCount += 1;
      else if (m.type === 'bot') botCount += 1;
      else otherCount += 1;
      continue;
    }
    const key = authorKeyOf(m);
    if (!selectedKeys.has(key)) {
      outsideScope += 1;
      continue;
    }
    const info = zonedParts(m.timestamp, tz);
    if (dateFromIndex !== null && info.dayIndex < dateFromIndex) {
      outsideScope += 1;
      continue;
    }
    if (dateToIndex !== null && info.dayIndex > dateToIndex) {
      outsideScope += 1;
      continue;
    }
    included.push(m);
    infos.push(info);
  }

  report(0.1);
  const total = included.length;

  /* ---------------------------------------------------------------------- */
  /*  Pass 1 — aggregate everything per message                             */
  /* ---------------------------------------------------------------------- */
  const accs = new Map<string, ParticipantAcc>();
  const daily = new Map<string, number>();
  const monthly = new Map<string, number>();
  const globalWords = new Map<string, number>();
  const globalPhrases = new Map<string, number>();
  const globalUnicodeEmoji = new Map<string, number>();
  const globalCustomEmoji = new Map<string, number>();
  const docFreq = new Map<string, number>();
  const globalHours = new Array<number>(24).fill(0);
  const globalWeekdays = new Array<number>(7).fill(0);

  let totalWords = 0;
  let totalChars = 0;
  let totalUnicodeEmoji = 0;
  let totalCustomEmoji = 0;
  let totalLinks = 0;
  let totalAttachments = 0;
  let totalStickers = 0;
  let totalReactions = 0;

  const yieldEvery = 20_000;

  for (let i = 0; i < total; i += 1) {
    if (total > yieldEvery && i > 0 && i % yieldEvery === 0) {
      report(0.1 + 0.5 * (i / total));
      await yieldToEventLoop();
    }
    const m = included[i]!;
    const info = infos[i]!;
    const key = authorKeyOf(m);
    let acc = accs.get(key);
    if (!acc) {
      acc = createAcc(key);
      accs.set(key, acc);
    }
    inc(acc.nameCounts, m.authorName);

    const content = m.content;
    const tokens = tokenizeWords(content);
    const words = tokens.length;
    const chars = charCount(content);
    const emoji = extractEmoji(content);
    const links = countLinks(content);
    const attachmentCount = m.attachments.length;
    const imageCount = m.attachments.reduce((n, a) => n + (a.kind === 'image' ? 1 : 0), 0);
    const stickerCount = m.stickers.length;
    const reactions = m.reactions.reduce((n, r) => n + r.count, 0);
    const hasText = content.trim().length > 0;
    const question = hasQuestion(content);
    const shouty = isShoutyMessage(content);
    const lowercase = isAllLowercase(content);
    const short = words >= 1 && words <= 2;
    const exclamations = countExclamations(content);
    const ellipsis = hasEllipsis(content);
    const multiline = lineCount(content) >= 3;
    const laugh = LAUGH_RE.test(content);
    const normalizedText = content.trim().toLowerCase().replace(/[.!]+$/g, '');
    const agreement = AGREEMENT_MESSAGES.has(normalizedText);
    let bro = 0;
    let actually = 0;
    const seenContentWords = new Set<string>();

    for (const token of tokens) {
      if (token === 'bro') bro += 1;
      if (token === 'actually') actually += 1;
      if (isContentWord(token)) {
        acc.contentWordCount += 1;
        inc(acc.wordCounts, token);
        inc(globalWords, token);
        // Topic counts are message counts (document frequency), not raw occurrences.
        if (token.length >= 3 && !seenContentWords.has(token)) inc(docFreq, token);
        seenContentWords.add(token);
      }
    }

    // Phrases: 2- and 3-grams within a single message that include at least one content word.
    const phraseTokens = tokens.length > 400 ? tokens.slice(0, 400) : tokens;
    for (let n = 2; n <= 3; n += 1) {
      for (let j = 0; j + n <= phraseTokens.length; j += 1) {
        let contentful = false;
        for (let k = j; k < j + n; k += 1) {
          if (isContentWord(phraseTokens[k]!)) {
            contentful = true;
            break;
          }
        }
        if (!contentful) continue;
        const phrase = phraseTokens.slice(j, j + n).join(' ');
        inc(acc.phraseCounts, phrase);
        inc(globalPhrases, phrase);
      }
    }

    for (const e of emoji.unicode) {
      inc(acc.unicodeEmoji, e);
      inc(globalUnicodeEmoji, e);
    }
    for (const e of emoji.custom) {
      inc(acc.customEmoji, e);
      inc(globalCustomEmoji, e);
    }

    const unicodeCount = emoji.unicode.length;
    const customCount = emoji.custom.length;
    const hour = info.hour;
    const weekday = info.weekdayMon0;
    const isLateNight = hour >= P.nightStartHour && hour < P.nightEndHour;
    const isNightShift = hour >= P.extendedNightStartHour || hour < P.extendedNightEndHour;
    const isEarlyBird = hour >= P.earlyBirdStartHour && hour < P.earlyBirdEndHour;
    const isLunch = hour >= P.lunchStartHour && hour < P.lunchEndHour;
    const isWeekendDay = isWeekend(weekday);

    // Participant counters
    acc.messages += 1;
    acc.totalWords += words;
    acc.totalChars += chars;
    if (
      acc.longestMessage === null ||
      chars > acc.longestMessage.characters ||
      (chars === acc.longestMessage.characters && m.timestamp < acc.longestMessage.timestamp)
    ) {
      acc.longestMessage = {
        characters: chars,
        words,
        timestamp: m.timestamp,
        content: hasText && chars > 0 ? content : '',
      };
    }
    acc.activeDays.add(info.dayIndex);
    inc(acc.dayCounts, info.date);
    acc.hourCounts[hour]! += 1;
    acc.weekdayCounts[weekday]! += 1;
    acc.unicodeCount += unicodeCount;
    acc.customCount += customCount;
    acc.attachments += attachmentCount;
    acc.imageAttachments += imageCount;
    acc.stickers += stickerCount;
    acc.links += links;
    if (question) acc.questions += 1;
    if (m.edited) acc.edited += 1;
    acc.reactionsReceived += reactions;
    if (isLateNight) acc.lateNight += 1;
    if (isNightShift) acc.nightShift += 1;
    if (isEarlyBird) acc.earlyBird += 1;
    if (isLunch) acc.lunch += 1;
    if (isWeekendDay) acc.weekend += 1;
    if (shouty) acc.shouty += 1;
    if (lowercase) acc.lowercase += 1;
    if (short) acc.short += 1;
    acc.exclamations += exclamations;
    if (ellipsis) acc.ellipsis += 1;
    acc.actually += actually;
    if (laugh) acc.laugh += 1;
    if (agreement) acc.agreement += 1;
    if (multiline) acc.multiline += 1;
    acc.bro += bro;

    // Group counters
    totalWords += words;
    totalChars += chars;
    totalUnicodeEmoji += unicodeCount;
    totalCustomEmoji += customCount;
    totalLinks += links;
    totalAttachments += attachmentCount;
    totalStickers += stickerCount;
    totalReactions += reactions;
    globalHours[hour]! += 1;
    globalWeekdays[weekday]! += 1;
    inc(daily, info.date);
    inc(monthly, monthKeyOf(info));
  }

  report(0.6);
  await yieldToEventLoop();

  // Resolve display names up front (needed by sessions & longest silence).
  const names = new Map<string, string>();
  for (const [key, acc] of accs) names.set(key, resolveName(acc.nameCounts));

  /* ---------------------------------------------------------------------- */
  /*  Pass 2 — timeline dynamics                                            */
  /* ---------------------------------------------------------------------- */
  const orderedAccs = Array.from(accs.values());
  let bursts = 0;
  let streakKey: string | null = null;
  let streakLength = 0;
  let currentSessionStart = 0;
  let currentSessionEnd = 0;
  let currentSessionMessages = 0;
  let currentSessionContributors = new Map<string, number>();
  let currentSessionInitiator = '';
  let currentSessionLastAuthor = '';
  let sessionCount = 0;
  let sessionMessageTotal = 0;
  const sessionDurations: number[] = [];
  const topSessions: SessionSummary[] = [];
  let longestSilence: Dynamics['longestSilence'] = null;
  let previous: NormalizedMessage | null = null;

  const closeSession = () => {
    if (sessionCount === 0) return;
    const summary = sessionToSummary(
      currentSessionStart,
      currentSessionEnd,
      currentSessionMessages,
      currentSessionContributors,
      currentSessionInitiator,
      names,
    );
    keepTopSessions(topSessions, summary);
    sessionDurations.push(summary.durationMs);
    sessionMessageTotal += summary.messages;
    const lastAcc = accs.get(currentSessionLastAuthor);
    if (lastAcc) lastAcc.sessionEndings += 1;
  };

  for (let i = 0; i < total; i += 1) {
    const m = included[i]!;
    const key = authorKeyOf(m);
    const acc = accs.get(key)!;
    const ts = m.timestamp;

    const gap = previous ? ts - previous.timestamp : Number.POSITIVE_INFINITY;

    // Initiations
    if (i === 0 || gap >= initiationGapMs) {
      bursts += 1;
      acc.initiations += 1;
    }

    // Consecutive-message streak
    if (streakKey === key) streakLength += 1;
    else {
      streakKey = key;
      streakLength = 1;
    }
    if (streakLength > acc.longestStreak) acc.longestStreak = streakLength;

    // Sessions
    if (i === 0 || gap > sessionGapMs) {
      closeSession();
      sessionCount += 1;
      currentSessionStart = ts;
      currentSessionEnd = ts;
      currentSessionMessages = 1;
      currentSessionContributors = new Map([[key, 1]]);
      currentSessionInitiator = key;
    } else {
      currentSessionEnd = ts;
      currentSessionMessages += 1;
      inc(currentSessionContributors, key);
    }
    currentSessionLastAuthor = key;

    // Longest silence between any two consecutive messages
    if (previous) {
      if (!longestSilence || gap > longestSilence.gapMs) {
        longestSilence = {
          gapMs: gap,
          fromTimestamp: previous.timestamp,
          toTimestamp: ts,
          beforeName: names.get(authorKeyOf(previous)) ?? 'Unknown user',
          afterName: names.get(key) ?? 'Unknown user',
        };
      }
    }

    // Per-participant longest gap
    if (acc.lastSeenTs !== null) {
      const personalGap = ts - acc.lastSeenTs;
      if (!acc.longestGap || personalGap > acc.longestGap.gapMs) {
        acc.longestGap = {
          gapMs: personalGap,
          beforeTimestamp: acc.lastSeenTs,
          afterTimestamp: ts,
        };
      }
    }
    acc.lastSeenTs = ts;

    // Response opportunities
    if (acc.pendingSince !== null) {
      const delay = ts - acc.pendingSince;
      if (delay <= responseWindowMs) acc.responseDelays.push(delay);
      acc.pendingSince = null;
    }
    for (const other of orderedAccs) {
      if (other.key === key) continue;
      if (other.pendingSince === null) {
        other.pendingSince = ts;
        other.responsePrompts += 1;
      }
    }

    previous = m;
  }
  closeSession();

  /* ---------------------------------------------------------------------- */
  /*  Voice calls (events, not messages)                                    */
  /* ---------------------------------------------------------------------- */
  const callMonthMap = new Map<string, { count: number; durationMs: number }>();
  let totalCallMs = 0;
  let longestCallEvent: { key: string; timestamp: number; durationMs: number } | null = null;
  for (const ev of callEvents) {
    totalCallMs += ev.durationMs;
    if (ev.durationMs > 0 && (!longestCallEvent || ev.durationMs > longestCallEvent.durationMs)) {
      longestCallEvent = ev;
    }
    const month = callMonthMap.get(ev.month) ?? { count: 0, durationMs: 0 };
    month.count += 1;
    month.durationMs += ev.durationMs;
    callMonthMap.set(ev.month, month);
    const caller = accs.get(ev.key);
    if (caller) {
      caller.callsStarted += 1;
      caller.callMs += ev.durationMs;
    }
  }

  report(0.75);

  /* ---------------------------------------------------------------------- */
  /*  Finalise participants                                                 */
  /* ---------------------------------------------------------------------- */
  const sortedAccs = [...orderedAccs].sort((a, b) => {
    if (b.messages !== a.messages) return b.messages - a.messages;
    const na = names.get(a.key) ?? '';
    const nb = names.get(b.key) ?? '';
    return na.localeCompare(nb, 'en') || a.key.localeCompare(b.key);
  });

  const participants: ParticipantSummary[] = sortedAccs.map((acc, index) => {
    const name = names.get(acc.key) ?? 'Unknown user';
    const messages = acc.messages;
    const pct = (n: number): number => (total > 0 ? (n / total) * 100 : 0);
    const perMsg = (n: number): number => (messages > 0 ? n / messages : 0);
    /** Share of this participant's own messages (not the whole group). */
    const ownPct = (n: number): number => perMsg(n) * 100;
    const mostHour = argMax(acc.hourCounts);
    const mostDay = argMax(acc.weekdayCounts);
    let busiestDay: { date: string; count: number } | null = null;
    for (const date of Array.from(acc.dayCounts.keys()).sort()) {
      const count = acc.dayCounts.get(date) ?? 0;
      if (!busiestDay || count > busiestDay.count) busiestDay = { date, count };
    }
    const delays = acc.responseDelays;
    const response: ResponseStats = {
      prompts: acc.responsePrompts,
      responses: delays.length,
      responseRatePercent: acc.responsePrompts > 0 ? (delays.length / acc.responsePrompts) * 100 : 0,
      medianMs: median(delays),
      meanMs: delays.length > 0 ? delays.reduce((s, d) => s + d, 0) / delays.length : null,
    };
    const totalEmoji = acc.unicodeCount + acc.customCount;
    return {
      key: acc.key,
      name,
      rank: index,
      colorIndex: index,
      messages,
      sharePercent: pct(messages),
      totalWords: acc.totalWords,
      avgWordsPerMessage: perMsg(acc.totalWords),
      totalCharacters: acc.totalChars,
      avgCharsPerMessage: perMsg(acc.totalChars),
      longestMessage: acc.longestMessage
        ? {
            characters: acc.longestMessage.characters,
            words: acc.longestMessage.words,
            timestamp: acc.longestMessage.timestamp,
            excerpt: makeExcerpt(acc.longestMessage.content, 140),
          }
        : null,
      activeDays: acc.activeDays.size,
      busiestDay,
      messagesPerActiveDay: acc.activeDays.size > 0 ? messages / acc.activeDays.size : 0,
      firstTimestamp: 0,
      lastTimestamp: 0,
      hourCounts: acc.hourCounts,
      weekdayCounts: acc.weekdayCounts,
      mostActiveHour: mostHour.value > 0 ? mostHour.index : null,
      mostActiveHourCount: mostHour.value > 0 ? mostHour.value : 0,
      mostActiveWeekday: mostDay.value > 0 ? mostDay.index : null,
      mostActiveWeekdayCount: mostDay.value > 0 ? mostDay.value : 0,
      topWords: topWordsFrom(acc.wordCounts, 10),
      topPhrases: topPhrasesFrom(acc.phraseCounts, 5, 2).map(({ phrase, count }) => ({ phrase, count })),
      uniqueContentWords: acc.wordCounts.size,
      contentWordCount: acc.contentWordCount,
      vocabularyRichness:
        acc.contentWordCount > 0 ? (acc.wordCounts.size / acc.contentWordCount) * 1000 : 0,
      emoji: {
        total: totalEmoji,
        unicode: acc.unicodeCount,
        custom: acc.customCount,
        perMessage: perMsg(totalEmoji),
        top: emojiTop(acc.unicodeEmoji, acc.customEmoji, 8),
      },
      attachments: acc.attachments,
      imageAttachments: acc.imageAttachments,
      stickers: acc.stickers,
      links: acc.links,
      questions: acc.questions,
      editedMessages: acc.edited,
      reactionsReceived: acc.reactionsReceived,
      longestMessageStreak: acc.longestStreak,
      initiations: acc.initiations,
      initiationSharePercent: bursts > 0 ? (acc.initiations / bursts) * 100 : 0,
      lateNightMessages: acc.lateNight,
      lateNightSharePercent: ownPct(acc.lateNight),
      nightShiftMessages: acc.nightShift,
      earlyBirdMessages: acc.earlyBird,
      lunchMessages: acc.lunch,
      weekendMessages: acc.weekend,
      weekendSharePercent: ownPct(acc.weekend),
      shoutyMessages: acc.shouty,
      shoutySharePercent: ownPct(acc.shouty),
      lowercaseMessages: acc.lowercase,
      lowercaseSharePercent: ownPct(acc.lowercase),
      shortMessages: acc.short,
      shortSharePercent: ownPct(acc.short),
      exclamations: acc.exclamations,
      exclamationsPerMessage: perMsg(acc.exclamations),
      ellipsisMessages: acc.ellipsis,
      actuallyCount: acc.actually,
      laughMessages: acc.laugh,
      agreementMessages: acc.agreement,
      multilineMessages: acc.multiline,
      sessionEndings: acc.sessionEndings,
      broCount: acc.bro,
      broPer1000Words: acc.totalWords > 0 ? (acc.bro / acc.totalWords) * 1000 : 0,
      longestGap: acc.longestGap ? { ...acc.longestGap } : null,
      response,
      callsStarted: acc.callsStarted,
      callMs: acc.callMs,
    };
  });

  // First/last timestamps per participant (derived from included slice, ordered).
  {
    const bounds = new Map<string, { first: number; last: number }>();
    for (const m of included) {
      const key = authorKeyOf(m);
      const b = bounds.get(key);
      if (!b) bounds.set(key, { first: m.timestamp, last: m.timestamp });
      else b.last = m.timestamp;
    }
    for (const p of participants) {
      const b = bounds.get(p.key);
      if (b) {
        p.firstTimestamp = b.first;
        p.lastTimestamp = b.last;
      }
    }
  }

  /* ---------------------------------------------------------------------- */
  /*  Overview                                                              */
  /* ---------------------------------------------------------------------- */
  const firstMessage = included[0] ?? null;
  const lastMessage = included[total - 1] ?? null;
  const firstInfo = infos[0] ?? null;
  const lastInfo = infos[total - 1] ?? null;
  const firstTimestamp = firstMessage?.timestamp ?? 0;
  const lastTimestamp = lastMessage?.timestamp ?? 0;
  const firstDate = firstInfo?.date ?? '';
  const lastDate = lastInfo?.date ?? '';
  const spanDays = firstInfo && lastInfo ? lastInfo.dayIndex - firstInfo.dayIndex + 1 : 0;
  const activeDays = daily.size;

  // Busiest day
  let busiestDay: AnalysisOverview['busiestDay'] = null;
  if (daily.size > 0) {
    let max = 0;
    const dates = Array.from(daily.keys()).sort();
    for (const d of dates) max = Math.max(max, daily.get(d) ?? 0);
    const tied = dates.filter((d) => (daily.get(d) ?? 0) === max);
    busiestDay = { date: tied[0]!, count: max, tiedWith: tied.slice(1) };
  }

  // Busiest month
  let busiestMonth: AnalysisOverview['busiestMonth'] = null;
  if (monthly.size > 0) {
    const months = Array.from(monthly.keys()).sort();
    let max = 0;
    let best = months[0]!;
    for (const mo of months) {
      const c = monthly.get(mo) ?? 0;
      if (c > max) {
        max = c;
        best = mo;
      }
    }
    busiestMonth = { month: best, count: max };
  }

  // Longest consecutive active-day streak
  let longestActiveStreak: AnalysisOverview['longestActiveStreak'] = { days: 0, startDate: '', endDate: '' };
  if (daily.size > 0) {
    const dayIndices = Array.from(daily.keys())
      .map((d) => Math.round(Date.parse(`${d}T00:00:00Z`) / 86_400_000))
      .sort((a, b) => a - b);
    let runStart = dayIndices[0]!;
    let runLength = 1;
    let bestStart = runStart;
    let bestLength = 1;
    for (let i = 1; i < dayIndices.length; i += 1) {
      const prev = dayIndices[i - 1]!;
      const cur = dayIndices[i]!;
      if (cur === prev + 1) {
        runLength += 1;
      } else {
        runStart = cur;
        runLength = 1;
      }
      if (runLength > bestLength) {
        bestLength = runLength;
        bestStart = runStart;
      }
    }
    longestActiveStreak = {
      days: bestLength,
      startDate: dayIndexToDate(bestStart),
      endDate: dayIndexToDate(bestStart + bestLength - 1),
    };
  }

  const lateNightMessages = (globalHours[0] ?? 0) + (globalHours[1] ?? 0) + (globalHours[2] ?? 0) + (globalHours[3] ?? 0) + (globalHours[4] ?? 0);
  const totalEmoji = totalUnicodeEmoji + totalCustomEmoji;

  const overview: AnalysisOverview = {
    totalMessages: total,
    participants: participants.length,
    totalWords,
    totalCharacters: totalChars,
    totalEmoji,
    totalLinks,
    totalAttachments,
    totalStickers,
    totalReactions,
    firstTimestamp,
    lastTimestamp,
    firstDate,
    lastDate,
    spanDays,
    activeDays,
    activeDaySharePercent: spanDays > 0 ? (activeDays / spanDays) * 100 : 0,
    avgMessagesPerActiveDay: activeDays > 0 ? total / activeDays : 0,
    avgWordsPerMessage: total > 0 ? totalWords / total : 0,
    avgCharsPerMessage: total > 0 ? totalChars / total : 0,
    busiestDay,
    busiestMonth,
    longestActiveStreak,
    lateNightMessages,
    lateNightSharePercent: total > 0 ? (lateNightMessages / total) * 100 : 0,
    callCount: callEvents.length,
    totalCallMs,
    longestCallMs: longestCallEvent?.durationMs ?? 0,
    longestCall: longestCallEvent
      ? {
          durationMs: longestCallEvent.durationMs,
          timestamp: longestCallEvent.timestamp,
          starterKey: longestCallEvent.key,
          starterName: names.get(longestCallEvent.key) ?? 'Unknown user',
        }
      : null,
    estimatedTypingMinutes: totalWords / P.typingWordsPerMinute,
    excluded: {
      system: systemCount,
      bot: botCount,
      other: otherCount,
      outsideScope,
    },
  };

  /* ---------------------------------------------------------------------- */
  /*  Dynamics                                                              */
  /* ---------------------------------------------------------------------- */
  const busiestHour = argMax(globalHours);
  const busiestWeekday = argMax(globalWeekdays);
  const dailyList: DayCount[] = [];
  if (firstInfo && lastInfo) {
    for (let day = firstInfo.dayIndex; day <= lastInfo.dayIndex; day += 1) {
      const date = dayIndexToDate(day);
      dailyList.push({ date, count: daily.get(date) ?? 0, dayIndex: day });
    }
  }
  const monthlyList = Array.from(monthly.entries())
    .map(([month, count]) => ({ month, count }))
    .sort((a, b) => a.month.localeCompare(b.month));

  const topics: TopicCount[] = Array.from(docFreq.entries())
    .filter(([, count]) => count >= P.topicsMinMessages)
    .map(([word, messageCount]) => ({ word, messageCount }))
    .sort((a, b) => b.messageCount - a.messageCount || a.word.localeCompare(b.word, 'en'))
    .slice(0, P.topicsLimit);

  const responseByParticipant: Dynamics['responses']['byParticipant'] = {};
  for (const p of participants) responseByParticipant[p.key] = p.response;

  const topPhrases = topPhrasesFrom(globalPhrases, P.topPhrasesLimit, 2).map(({ phrase, count }) => ({
    phrase,
    count,
  }));

  const totalSessionDuration = sessionDurations.reduce((s, d) => s + d, 0);
  const dynamics: Dynamics = {
    hourCounts: globalHours,
    weekdayCounts: globalWeekdays,
    busiestHour: busiestHour.value > 0 ? busiestHour.index : 0,
    busiestWeekday: busiestWeekday.value > 0 ? busiestWeekday.index : 0,
    daily: dailyList,
    monthly: monthlyList,
    topWords: topWordsFrom(globalWords, P.topWordsLimit),
    topPhrases,
    topEmoji: emojiTop(globalUnicodeEmoji, globalCustomEmoji, 10),
    topics,
    sessions: {
      count: sessionCount,
      longest: topSessions[0] ?? null,
      topSessions,
      avgMessagesPerSession: sessionCount > 0 ? sessionMessageTotal / sessionCount : 0,
      avgDurationMs: sessionCount > 0 ? totalSessionDuration / sessionCount : 0,
      medianDurationMs: median(sessionDurations) ?? 0,
    },
    initiations: { bursts },
    responses: {
      windowHours: P.responseWindowHours,
      byParticipant: responseByParticipant,
    },
    longestSilence,
    callsByMonth: Array.from(callMonthMap.entries())
      .map(([month, v]) => ({ month, count: v.count, durationMs: v.durationMs }))
      .sort((a, b) => a.month.localeCompare(b.month)),
  };

  const meta: AnalysisMeta = {
    title: options.title,
    subtitle: options.subtitle,
    demo: options.demo,
    timezone: tz,
    generatedAt: options.now ?? Date.now(),
    selection: {
      participantKeys: scope.participantKeys,
      dateFrom: scope.dateFrom,
      dateTo: scope.dateTo,
      participantNames: Object.fromEntries(participants.map((p) => [p.key, p.name])),
    },
    files: options.files,
    formats: options.formats,
    datasetMessages: messages.length,
    excludedByScope: outsideScope,
    includedMessages: total,
    thresholds: {
      sessionGapMinutes: P.sessionGapMinutes,
      initiationGapMinutes: P.initiationGapMinutes,
      responseWindowHours: P.responseWindowHours,
      nightStartHour: P.nightStartHour,
      nightEndHour: P.nightEndHour,
      extendedNightStartHour: P.extendedNightStartHour,
      extendedNightEndHour: P.extendedNightEndHour,
      earlyBirdStartHour: P.earlyBirdStartHour,
      earlyBirdEndHour: P.earlyBirdEndHour,
      typingWordsPerMinute: P.typingWordsPerMinute,
    },
  };

  report(0.85);
  const awards = evaluateAwards({ meta, overview, participants, dynamics });
  report(1);

  return { meta, overview, participants, dynamics, awards };
}
