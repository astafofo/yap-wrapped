import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Link } from 'react-router-dom';
import { AnalysisGate } from '../components/AnalysisGate';
import { YapMark } from '../components/brand';
import { ArrowLeft, ArrowRight, Pause, Play, Reset, SkipForward, Spark, SoundOff, SoundOn } from '../components/icons';
import { useApp } from '../state/AppState';
import type { AnalysisResult, EmojiCount, ParticipantSummary } from '../analytics/types';
import type { AwardResult } from '../awards/types';
import {
  formatDateLong,
  formatDateRange,
  formatDecimal,
  formatDurationAxis,
  formatDurationRough,
  formatHour,
  formatInt,
  formatMinutesRough,
  formatMonth,
  formatMonthShort,
  formatPercent,
  formatTimestamp,
  MONTHS_SHORT,
  ordinal,
  percentOf,
} from '../lib/format';

/* ------------------------------------------------------------------------- */
/*  Scene model                                                              */
/* ------------------------------------------------------------------------- */

type Theme = 'paper' | 'ink' | 'lime' | 'lavender' | 'coral' | 'cobalt';

type SceneKind =
  | 'cover'
  | 'volume'
  | 'people'
  | 'yapper'
  | 'busiest'
  | 'timeline'
  | 'calls'
  | 'words'
  | 'emoji'
  | 'clock'
  | 'sessions'
  | 'awards-intro'
  | 'awards'
  | 'spotlight'
  | 'finale';

interface Scene {
  id: string;
  kind: SceneKind;
  theme: Theme;
  chapter: string;
  duration: number;
  chunk?: AwardResult[];
  groupTitle?: string;
  participant?: ParticipantSummary;
  spotIndex?: number;
}

const AWARD_GROUPS: Array<{ key: string; title: string; ids: string[] }> = [
  {
    key: 'big',
    title: 'The big five',
    ids: ['certified-yapper', 'conversation-carrier', 'professional-essayist', 'double-text-demon', 'main-character'],
  },
  {
    key: 'personality',
    title: 'Personality department',
    ids: [
      'ceo-of-bro',
      'caps-lock-warrior',
      'emoji-addict',
      'sticker-merchant',
      'the-echo',
      'the-comedian',
      'the-hype-squad',
      'actually-enthusiast',
      'the-novelist',
      'paragraph-poster',
      'walking-dictionary',
      'meme-curator',
      'reaction-magnet',
    ],
  },
  {
    key: 'clock',
    title: 'Clock watchers',
    ids: [
      'sleep-schedule-criminal',
      'night-shift',
      'early-bird',
      'lunch-legend',
      'weekend-warrior',
      'the-regular',
      'keyboard-marathoner',
      'the-comeback',
      'the-sprinter',
      'lowercase-loyalist',
      'one-word-wonder',
      'exclamation-enthusiast',
      'ellipsis-merchant',
    ],
  },
  {
    key: 'wild',
    title: 'Wildcards & dubious honours',
    ids: [
      'link-distributor',
      'question-machine',
      'professional-ghoster',
      'quick-draw',
      'the-archivist',
      'last-word-legend',
    ],
  },
];

const GROUP_AWARD_IDS = ['the-yapocalypse', 'peak-yap-season', 'the-streak'];

const SPOTLIGHT_THEMES: Theme[] = ['paper', 'cobalt', 'lime', 'lavender', 'coral'];
const AWARD_THEMES: Theme[] = ['paper', 'ink', 'lavender', 'lime'];

export function buildScenes(analysis: AnalysisResult): Scene[] {
  const { overview, participants, dynamics, awards } = analysis;
  const scenes: Scene[] = [];
  const push = (s: Omit<Scene, 'id'>) => scenes.push({ ...s, id: `${s.kind}-${scenes.length}` });

  push({ kind: 'cover', theme: 'paper', chapter: 'Cover', duration: 6000 });
  push({ kind: 'volume', theme: 'ink', chapter: 'The numbers', duration: 6500 });
  if (participants.length > 1) {
    push({ kind: 'people', theme: 'paper', chapter: 'The people', duration: 7000 });
  }
  push({ kind: 'yapper', theme: 'cobalt', chapter: 'The people', duration: 6500 });
  if (overview.busiestDay) {
    push({ kind: 'busiest', theme: 'lime', chapter: 'The timeline', duration: 6000 });
  }
  if (dynamics.monthly.length > 0) {
    push({ kind: 'timeline', theme: 'ink', chapter: 'The timeline', duration: 7500 });
  }
  if (overview.callCount > 0) {
    push({ kind: 'calls', theme: 'lavender', chapter: 'The calls', duration: 7000 });
  }
  if (dynamics.topWords.length > 0 || dynamics.topPhrases.length > 0) {
    push({ kind: 'words', theme: 'coral', chapter: 'The vocabulary', duration: 7000 });
  }
  if (dynamics.topEmoji.length > 0 || overview.totalEmoji > 0) {
    push({ kind: 'emoji', theme: 'lavender', chapter: 'The vocabulary', duration: 6000 });
  }
  push({ kind: 'clock', theme: 'ink', chapter: 'The clock', duration: 7000 });
  push({ kind: 'sessions', theme: 'paper', chapter: 'The clock', duration: 6500 });

  if (awards.awardedCount > 0) {
    push({
      kind: 'awards-intro',
      theme: 'coral',
      chapter: 'The awards',
      duration: 5000,
    });

    const seen = new Set<string>();
    let chunkIndex = 0;
    const awardedById = new Map(awards.results.filter((a) => a.status === 'awarded').map((a) => [a.id, a]));

    for (const group of AWARD_GROUPS) {
      const chosen: AwardResult[] = [];
      for (const id of group.ids) {
        const a = awardedById.get(id);
        if (a) {
          chosen.push(a);
          seen.add(id);
        }
      }
      if (group.key === 'wild') {
        for (const a of awardedById.values()) {
          if (!seen.has(a.id) && !GROUP_AWARD_IDS.includes(a.id)) {
            chosen.push(a);
            seen.add(a.id);
          }
        }
      }
      const chunkSize = 5;
      for (let i = 0; i < chosen.length; i += chunkSize) {
        const chunk = chosen.slice(i, i + chunkSize);
        push({
          kind: 'awards',
          theme: AWARD_THEMES[chunkIndex % AWARD_THEMES.length]!,
          chapter: 'The awards',
          groupTitle: group.title,
          chunk,
          duration: 5200 + chunk.length * 450,
        });
        chunkIndex += 1;
      }
    }

    const groupAwards = GROUP_AWARD_IDS.map((id) => awardedById.get(id)).filter((a): a is AwardResult => Boolean(a));
    if (groupAwards.length > 0) {
      push({
        kind: 'awards',
        theme: 'lime',
        chapter: 'The awards',
        groupTitle: 'The group chat, collectively',
        chunk: groupAwards,
        duration: 6800,
      });
    }
  }

  const spotlights = participants.slice(0, 5);
  spotlights.forEach((p, i) => {
    push({
      kind: 'spotlight',
      theme: SPOTLIGHT_THEMES[i % SPOTLIGHT_THEMES.length]!,
      chapter: 'The people',
      participant: p,
      spotIndex: i,
      duration: 6200,
    });
  });

  push({ kind: 'finale', theme: 'ink', chapter: 'That’s a wrap', duration: 9000 });

  return scenes;
}

/* ------------------------------------------------------------------------- */
/*  Small building blocks                                                    */
/* ------------------------------------------------------------------------- */

const PERSON_COLORS = ['#ff6259', '#4055ed', '#1f9d86', '#8a6ff0', '#c98a00', '#d94f8a', '#3d8bd9', '#6f8f1f'];

function colorFor(participant: ParticipantSummary): string {
  return PERSON_COLORS[participant.colorIndex % PERSON_COLORS.length]!;
}

function CountUp({
  value,
  format = formatInt,
  className,
}: {
  value: number;
  format?: (n: number) => string;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    if (reduced) return;
    let raf = 0;
    const start = performance.now();
    const duration = 1100;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplay(value * eased);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, reduced]);

  return <span className={className}>{format(reduced ? value : display)}</span>;
}

function SceneHead({ kicker, children }: { kicker: string; children?: ReactNode }) {
  return (
    <header className="scene-head">
      <p className="scene-kicker">
        <span aria-hidden="true" />
        {kicker}
      </p>
      {children}
    </header>
  );
}

function formatEmoji(e: EmojiCount): string {
  if (!e.custom) return e.emoji;
  if (/^[:<]/.test(e.emoji)) return e.emoji;
  return /^[a-z0-9_]+$/i.test(e.emoji) ? `:${e.emoji}:` : e.emoji;
}

function joinWinners(award: AwardResult): string {
  return award.winners.map((w) => w.name).join(' & ');
}

function initialOf(name: string): string {
  const trimmed = name.trim();
  return trimmed ? trimmed[0]!.toUpperCase() : '?';
}

/* ------------------------------------------------------------------------- */
/*  Scene bodies                                                             */
/* ------------------------------------------------------------------------- */

function CoverScene({ analysis }: { analysis: AnalysisResult }) {
  const { meta, overview, awards } = analysis;
  const year = overview.firstDate.slice(0, 4);
  const endYear = overview.lastDate.slice(0, 4);
  const yearLabel = year === endYear ? year : `${year}–${endYear}`;
  return (
    <div className="scene-cover">
      <div className="scene-cover__copy">
        <p className="scene-cover__kicker">
          {meta.demo ? 'Demo chat · fully fictional' : 'Your chat, wrapped'}
          <span>{yearLabel}</span>
        </p>
        <div className="scene-cover__title" aria-label={`${meta.title} wrapped`}>
          <span className="scene-cover__yap">yap</span>
          <span className="scene-cover__wrapped">wrapped</span>
        </div>
        <div className="scene-cover__chat">
          <p className="scene-cover__chat-label">The chat in question</p>
          <p className="scene-cover__chat-name">{meta.title}</p>
          <p className="scene-cover__chat-sub">
            {meta.subtitle} · {formatDateRange(overview.firstDate, overview.lastDate)}
          </p>
        </div>
      </div>
      <dl className="scene-cover__facts">
        <div className="scene-cover__fact scene-cover__fact--lime">
          <dt>Messages</dt>
          <dd>{formatInt(overview.totalMessages)}</dd>
        </div>
        <div className="scene-cover__fact scene-cover__fact--lav">
          <dt>People</dt>
          <dd>{formatInt(overview.participants)}</dd>
        </div>
        <div className="scene-cover__fact scene-cover__fact--white">
          <dt>Awards</dt>
          <dd>
            {awards.awardedCount}
            <small> / {awards.totalDefined}</small>
          </dd>
        </div>
      </dl>
    </div>
  );
}

function VolumeScene({ analysis }: { analysis: AnalysisResult }) {
  const o = analysis.overview;
  return (
    <div className="scene-volume">
      <SceneHead kicker="Volume check">
        <h2 className="scene-title">
          A year of yap, <em className="accent-lime">counted.</em>
        </h2>
      </SceneHead>
      <div className="scene-volume__hero">
        <CountUp value={o.totalMessages} className="scene-volume__num" />
        <div className="scene-volume__side">
          <p className="scene-volume__label">messages in scope</p>
          <p className="scene-volume__sub">
            across {formatInt(o.activeDays)} active {o.activeDays === 1 ? 'day' : 'days'} ·{' '}
            {formatDecimal(o.avgMessagesPerActiveDay, 1)} per active day
          </p>
        </div>
      </div>
      <dl className="scene-tiles scene-tiles--three">
        <div>
          <dt>Words typed</dt>
          <dd>
            <CountUp value={o.totalWords} />
          </dd>
          <p>{formatDecimal(o.avgWordsPerMessage, 1)} words per message</p>
        </div>
        <div>
          <dt>Estimated typing time</dt>
          <dd>{formatMinutesRough(o.estimatedTypingMinutes)}</dd>
          <p>at 40 words per minute, thinking not included</p>
        </div>
        <div>
          <dt>Characters</dt>
          <dd>
            <CountUp value={o.totalCharacters} />
          </dd>
          <p>every letter, space and typo</p>
        </div>
      </dl>
    </div>
  );
}

function PeopleScene({ analysis }: { analysis: AnalysisResult }) {
  const { participants, overview } = analysis;
  const top = participants.slice(0, 8);
  const max = top[0]?.messages ?? 1;
  return (
    <div className="scene-people">
      <SceneHead kicker="Who said what">
        <h2 className="scene-title">
          The distribution of yap.
        </h2>
      </SceneHead>
      <p className="scene-lede">
        {formatInt(overview.participants)} {overview.participants === 1 ? 'person' : 'people'} produced{' '}
        {formatInt(overview.totalMessages)} messages. Some were more equal than others.
      </p>
      <ol className="scene-people__bars">
        {top.map((p, i) => (
          <li key={p.key} className="people-bar">
            <span className="people-bar__rank">{String(i + 1).padStart(2, '0')}</span>
            <span className="people-bar__name">{p.name}</span>
            <span className="people-bar__track">
              <motion.span
                className="people-bar__fill"
                style={{ background: colorFor(p) }}
                initial={{ width: 0 }}
                animate={{ width: `${Math.max(3, (p.messages / max) * 100)}%` }}
                transition={{ duration: 0.9, delay: 0.12 + i * 0.07, ease: [0.22, 1, 0.36, 1] }}
              />
            </span>
            <span className="people-bar__val">
              <strong>{formatInt(p.messages)}</strong> · {formatPercent(p.sharePercent)}
            </span>
          </li>
        ))}
      </ol>
      {participants.length > top.length && (
        <p className="scene-footnote">+ {participants.length - top.length} more with smaller megaphones</p>
      )}
    </div>
  );
}

function YapperScene({ analysis }: { analysis: AnalysisResult }) {
  const top = analysis.participants[0];
  if (!top) return null;
  const award = analysis.awards.results.find(
    (a) => a.id === 'certified-yapper' && a.status === 'awarded' && a.winners.some((w) => w.participantKey === top.key),
  );
  return (
    <div className="scene-yapper">
      <SceneHead kicker="No. 1 yapper">
        <h2 className="scene-title">
          Please stand up, <em className="accent-lime">{top.name}.</em>
        </h2>
      </SceneHead>
      <div className="scene-yapper__grid">
        <div>
          <p className="scene-lede">
            {top.name} sent <strong>{formatInt(top.messages)} messages</strong> — {formatPercent(top.sharePercent)} of
            everything said in scope.
          </p>
          <ul className="scene-facts">
            <li>
              <span>Top word</span>
              <strong>{top.topWords[0]?.word ?? '—'}</strong>
            </li>
            <li>
              <span>Peak hour</span>
              <strong>{top.mostActiveHour !== null ? formatHour(top.mostActiveHour) : '—'}</strong>
            </li>
            <li>
              <span>Avg length</span>
              <strong>{formatDecimal(top.avgWordsPerMessage, 1)} words</strong>
            </li>
            <li>
              <span>Bursts started</span>
              <strong>{formatPercent(top.initiationSharePercent, 0)}</strong>
            </li>
          </ul>
        </div>
        <div className="spot-card">
          <span className="spot-card__glyph">{award ? award.glyph : 'YAP'}</span>
          <p className="spot-card__label">Awarded</p>
          <p className="spot-card__name">Certified Yapper</p>
          <p className="spot-card__metric">{formatInt(top.messages)} messages</p>
          {top.longestMessage && (
            <p className="spot-card__note">
              Longest message: {formatInt(top.longestMessage.characters)} characters.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function BusiestScene({ analysis }: { analysis: AnalysisResult }) {
  const { overview, dynamics } = analysis;
  const day = overview.busiestDay;
  if (!day) return null;
  const topDays = [...dynamics.daily]
    .filter((d) => d.count > 0)
    .sort((a, b) => b.count - a.count || a.date.localeCompare(b.date))
    .slice(0, 7);
  const max = topDays[0]?.count ?? 1;
  return (
    <div className="scene-busiest">
      <SceneHead kicker="Busiest day">
        <h2 className="scene-title">
          One day, absolute chaos.
        </h2>
      </SceneHead>
      <div className="scene-busiest__grid">
        <div className="busiest-hero">
          <p className="busiest-hero__date">{formatDateLong(day.date)}</p>
          <div className="busiest-hero__count">
            <CountUp value={day.count} className="busiest-hero__num" />
            <span>messages</span>
          </div>
          <p className="busiest-hero__note">
            {day.count === 1
              ? 'A quiet day, but a day nonetheless.'
              : `${formatDecimal(day.count / Math.max(1, overview.avgMessagesPerActiveDay), 1)}× the average active day.`}
            {day.tiedWith.length > 0 && (
              <> Tied with {day.tiedWith.map((d) => formatDateLong(d, { year: false })).join(', ')}.</>
            )}
          </p>
          {overview.busiestMonth && (
            <p className="busiest-hero__month">
              Peak month: {formatMonth(overview.busiestMonth.month)} · {formatInt(overview.busiestMonth.count)} messages
            </p>
          )}
        </div>
        <div className="busiest-chart">
          <p className="busiest-chart__label">Runners-up</p>
          <div className="busiest-chart__bars">
            {topDays.map((d, i) => (
              <div key={d.date} className="busiest-chart__col">
                <span className="busiest-chart__val">{formatInt(d.count)}</span>
                <div className="busiest-chart__track">
                  <motion.div
                    className={`busiest-chart__bar${i === 0 ? ' is-first' : ''}`}
                    initial={{ height: 0 }}
                    animate={{ height: `${(d.count / max) * 100}%` }}
                    transition={{ duration: 0.7, delay: 0.1 + i * 0.06, ease: [0.22, 1, 0.36, 1] }}
                  />
                </div>
                <span className="busiest-chart__date">{d.date.slice(5).replace('-', '/')}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function TimelineScene({ analysis }: { analysis: AnalysisResult }) {
  const { dynamics, overview } = analysis;
  const months = dynamics.monthly;
  const max = Math.max(1, ...months.map((m) => m.count));
  const peak = months.reduce((best, m) => (m.count > best.count ? m : best), months[0]!);
  const showEvery = months.length > 14 ? Math.ceil(months.length / 10) : 1;
  return (
    <div className="scene-timeline">
      <SceneHead kicker="The shape of the year">
        <h2 className="scene-title">
          Your yap, <em className="accent-lime">plotted.</em>
        </h2>
      </SceneHead>
      <div className="scene-timeline__head">
        <p className="scene-lede">
          Peak month: <strong>{formatMonth(peak.month)}</strong> with {formatInt(peak.count)} messages. The chat was
          alive on {formatPercent(overview.activeDaySharePercent)} of days in range.
        </p>
        <div className="scene-legend">
          <span>
            <i className="dot dot--lime" /> messages per month
          </span>
          <span>
            <i className="dot dot--coral" /> peak
          </span>
        </div>
      </div>
      <div className="scene-timeline__chart" role="img" aria-label={`Messages per month, peaking in ${formatMonth(peak.month)} at ${peak.count}`}>
        <div className="scene-timeline__grid" aria-hidden="true">
          <span />
          <span />
          <span />
          <span />
        </div>
        <div className="scene-timeline__bars">
          {months.map((m, i) => (
            <div key={m.month} className="timeline-col" title={`${formatMonth(m.month)}: ${m.count} messages`}>
              <motion.div
                className={`timeline-col__bar${m.month === peak.month ? ' is-peak' : ''}`}
                initial={{ height: 0 }}
                animate={{ height: `${Math.max(m.count > 0 ? 2 : 0, (m.count / max) * 100)}%` }}
                transition={{ duration: 0.65, delay: 0.05 + Math.min(i * 0.025, 0.8), ease: [0.22, 1, 0.36, 1] }}
              />
              <span className={`timeline-col__label${i % showEvery !== 0 ? ' is-hidden-sm' : ''}`}>
                {formatMonthShort(m.month)}
              </span>
            </div>
          ))}
        </div>
      </div>
      <dl className="scene-timeline__stats">
        <div>
          <dt>Most messages in a day</dt>
          <dd>{formatInt(overview.busiestDay?.count ?? 0)}</dd>
        </div>
        <div>
          <dt>Avg per active day</dt>
          <dd>{formatDecimal(overview.avgMessagesPerActiveDay, 1)}</dd>
        </div>
        <div>
          <dt>Longest streak</dt>
          <dd>
            {overview.longestActiveStreak.days} {overview.longestActiveStreak.days === 1 ? 'day' : 'days'}
          </dd>
        </div>
      </dl>
    </div>
  );
}

function CallsScene({ analysis }: { analysis: AnalysisResult }) {
  const { overview, participants, dynamics, meta } = analysis;
  const callMonths = dynamics.callsByMonth.filter((m) => m.count > 0);
  const maxMetric = Math.max(1, ...callMonths.map((m) => (m.durationMs > 0 ? m.durationMs : m.count)));
  const topStarters = [...participants]
    .filter((p) => p.callsStarted > 0)
    .sort((a, b) => b.callMs - a.callMs || b.callsStarted - a.callsStarted || a.name.localeCompare(b.name))
    .slice(0, 3);
  const timeKnown = overview.totalCallMs > 0;
  return (
    <div className="scene-calls">
      <SceneHead kicker="Voice calls">
        <h2 className="scene-title">
          The call log.
        </h2>
      </SceneHead>
      <div className="scene-calls__hero">
        <article className="call-tile call-tile--ink">
          <p className="call-tile__label">Total call time</p>
          <p className="call-tile__big">{timeKnown ? formatDurationRough(overview.totalCallMs) : 'Not recorded'}</p>
          <p className="call-tile__note">
            {formatInt(overview.callCount)} {overview.callCount === 1 ? 'call' : 'calls'} in scope
          </p>
        </article>
        <article className="call-tile call-tile--paper">
          <p className="call-tile__label">Longest call</p>
          {overview.longestCall ? (
            <>
              <p className="call-tile__big">{formatDurationRough(overview.longestCall.durationMs)}</p>
              <p className="call-tile__note">
                Started by {overview.longestCall.starterName} ·{' '}
                {formatTimestamp(overview.longestCall.timestamp, meta.timezone, { year: false })}
              </p>
            </>
          ) : (
            <>
              <p className="call-tile__big">—</p>
              <p className="call-tile__note">No readable call length in this export.</p>
            </>
          )}
        </article>
        <article className="call-tile call-tile--lime">
          <p className="call-tile__label">Most likely to call</p>
          {topStarters[0] ? (
            <>
              <p className="call-tile__big call-tile__big--name">{topStarters[0].name}</p>
              <p className="call-tile__note">
                {formatInt(topStarters[0].callsStarted)} started
                {topStarters[0].callMs > 0 ? ` · ${formatDurationRough(topStarters[0].callMs)}` : ''}
              </p>
            </>
          ) : (
            <>
              <p className="call-tile__big">—</p>
              <p className="call-tile__note">No starter recorded for these calls.</p>
            </>
          )}
        </article>
      </div>
      {callMonths.length > 0 && (
        <div className="scene-calls__months">
          <p className="scene-calls__months-label">
            {timeKnown ? 'Call time by month' : 'Calls by month'}
          </p>
          <div className="calls-months">
            {callMonths.map((m, i) => {
              const metric = m.durationMs > 0 ? m.durationMs : m.count;
              const monthIndex = Number(m.month.slice(5, 7)) - 1;
              return (
                <div
                  key={m.month}
                  className="calls-months__col"
                  title={`${formatMonth(m.month)}: ${m.count} ${m.count === 1 ? 'call' : 'calls'}${m.durationMs > 0 ? ` · ${formatDurationRough(m.durationMs)}` : ''}`}
                >
                  <span className="calls-months__val">
                    <span className="calls-months__val-full">
                      {m.durationMs > 0 ? formatDurationRough(m.durationMs) : m.count}
                    </span>
                    <span className="calls-months__val-sm">
                      {m.durationMs > 0 ? formatDurationAxis(m.durationMs) : m.count}
                    </span>
                  </span>
                  <span className="calls-months__track">
                    <motion.span
                      className="calls-months__bar"
                      initial={{ height: 0 }}
                      animate={{ height: `${Math.max(4, (metric / maxMetric) * 100)}%` }}
                      transition={{ duration: 0.6, delay: 0.1 + Math.min(i * 0.04, 0.6), ease: [0.22, 1, 0.36, 1] }}
                    />
                  </span>
                  <span className="calls-months__label">
                    <span className="calls-months__label-full">{formatMonthShort(m.month)}</span>
                    <span className="calls-months__label-sm">
                      {MONTHS_SHORT[monthIndex] ?? formatMonthShort(m.month)}
                    </span>
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function WordsScene({ analysis }: { analysis: AnalysisResult }) {
  const { topWords, topPhrases, topics } = analysis.dynamics;
  const top = topWords[0];
  const rest = topWords.slice(1, 6);
  const max = top?.count ?? 1;
  return (
    <div className="scene-words">
      <SceneHead kicker="Words you wore out">
        <h2 className="scene-title">
          A very <em className="accent-lime">limited</em> vocabulary.
        </h2>
      </SceneHead>
      <div className="scene-words__grid">
        <div className="words-top">
          {top ? (
            <>
              <p className="words-top__label">Most-used word (minus the boring ones)</p>
              <p className="words-top__word">{top.word}</p>
              <p className="words-top__count">
                {formatInt(top.count)} uses · {formatDecimal(top.count / Math.max(1, analysis.overview.totalMessages), 2)} per
                message
              </p>
            </>
          ) : (
            <p className="scene-lede">Not enough words to rank yet.</p>
          )}
          <div className="words-bars">
            {rest.map((w, i) => (
              <div key={w.word} className="words-bar">
                <span className="words-bar__word">{w.word}</span>
                <span className="words-bar__track">
                  <motion.span
                    className="words-bar__fill"
                    initial={{ width: 0 }}
                    animate={{ width: `${(w.count / max) * 100}%` }}
                    transition={{ duration: 0.7, delay: 0.1 + i * 0.06, ease: [0.22, 1, 0.36, 1] }}
                  />
                </span>
                <span className="words-bar__count">{formatInt(w.count)}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="words-phrases">
          <p className="words-phrases__label">Signature phrases</p>
          {topPhrases.length > 0 ? (
            <ul>
              {topPhrases.slice(0, 4).map((p, i) => (
                <li key={p.phrase}>
                  <span className="words-phrases__rank">{String(i + 1).padStart(2, '0')}</span>
                  <span className="words-phrases__phrase">“{p.phrase}”</span>
                  <span className="words-phrases__count">×{formatInt(p.count)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="words-phrases__empty">No phrase repeated three times or more.</p>
          )}
          {topics.length > 0 && (
            <div className="words-topics">
              <p className="words-topics__label">Recurring topics</p>
              <p>
                {topics
                  .slice(0, 5)
                  .map((t) => `${t.word} (${t.messageCount})`)
                  .join(' · ')}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function EmojiScene({ analysis }: { analysis: AnalysisResult }) {
  const { topEmoji } = analysis.dynamics;
  const { overview, participants } = analysis;
  const max = topEmoji[0]?.count ?? 1;
  const topLover = [...participants].sort((a, b) => b.emoji.total - a.emoji.total)[0];
  return (
    <div className="scene-emoji">
      <SceneHead kicker="Reaction economy">
        <h2 className="scene-title">
          A picture is worth <em>1,000 words.</em>
        </h2>
      </SceneHead>
      <div className="scene-emoji__grid">
        {topEmoji.slice(0, 6).map((e, i) => (
          <motion.div
            key={`${e.emoji}:${e.custom}`}
            className="emoji-tile"
            initial={{ opacity: 0, y: 14, rotate: i % 2 === 0 ? -2 : 2 }}
            animate={{ opacity: 1, y: 0, rotate: i % 2 === 0 ? -1.2 : 1.2 }}
            transition={{ duration: 0.45, delay: 0.08 + i * 0.06, ease: [0.22, 1, 0.36, 1] }}
          >
            <span className={`emoji-tile__glyph${e.custom ? ' is-custom' : ''}`}>{formatEmoji(e)}</span>
            <span className="emoji-tile__count">×{formatInt(e.count)}</span>
            <span className="emoji-tile__bar" aria-hidden="true">
              <span style={{ width: `${(e.count / max) * 100}%` }} />
            </span>
          </motion.div>
        ))}
      </div>
      <dl className="scene-emoji__stats">
        <div>
          <dt>Total emoji</dt>
          <dd>{formatInt(overview.totalEmoji)}</dd>
        </div>
        <div>
          <dt>Per message</dt>
          <dd>{formatDecimal(percentOf(overview.totalEmoji, overview.totalMessages) / 100, 2)}</dd>
        </div>
        <div>
          <dt>Biggest emoji user</dt>
          <dd>{topLover && topLover.emoji.total > 0 ? `${topLover.name} · ${formatInt(topLover.emoji.total)}` : '—'}</dd>
        </div>
        <div>
          <dt>Stickers sent</dt>
          <dd>{formatInt(overview.totalStickers)}</dd>
        </div>
      </dl>
    </div>
  );
}

function ClockScene({ analysis }: { analysis: AnalysisResult }) {
  const { dynamics, overview, participants } = analysis;
  const counts = dynamics.hourCounts;
  const max = Math.max(1, ...counts);
  const peak = dynamics.busiestHour;
  const totalEarly = participants.reduce((sum, p) => sum + p.earlyBirdMessages, 0);
  const totalLunch = participants.reduce((sum, p) => sum + p.lunchMessages, 0);
  const nightOwl = [...participants].sort((a, b) => b.nightShiftMessages - a.nightShiftMessages)[0];
  const earlyBird = [...participants].sort((a, b) => b.earlyBirdMessages - a.earlyBirdMessages)[0];

  return (
    <div className="scene-clock">
      <SceneHead kicker="When the yapping happened">
        <h2 className="scene-title">
          The clock says <em className="accent-lime">{formatHour(peak)}.</em>
        </h2>
      </SceneHead>
      <div className="scene-clock__grid">
        <div className="scene-clock__radial">
          <svg viewBox="0 0 300 300" role="img" aria-label={`Activity by hour. Busiest hour: ${formatHour(peak)}.`}>
            <circle cx="150" cy="150" r="104" fill="none" stroke="currentColor" strokeOpacity="0.2" strokeWidth="1" />
            <circle cx="150" cy="150" r="76" fill="none" stroke="currentColor" strokeOpacity="0.14" strokeWidth="1" strokeDasharray="2 5" />
            {counts.map((count, hour) => {
              const len = count > 0 ? 12 + (count / max) * 84 : 4;
              const isPeak = hour === peak && count > 0;
              const isNight = hour >= 22 || hour <= 5;
              const angle = (hour * 15 * Math.PI) / 180;
              const sin = Math.sin(angle);
              const cos = Math.cos(angle);
              const outer = 108;
              const inner = outer - len;
              return (
                <line
                  key={hour}
                  className="clock-ray"
                  x1={150 + outer * sin}
                  y1={150 - outer * cos}
                  x2={150 + inner * sin}
                  y2={150 - inner * cos}
                  stroke={isPeak ? 'var(--coral)' : isNight ? 'var(--lavender)' : 'var(--lime)'}
                  strokeWidth={isPeak ? 11 : 7}
                  strokeLinecap="butt"
                  style={{ animationDelay: `${hour * 22}ms` }}
                />
              );
            })}
            <circle cx="150" cy="150" r="58" fill="var(--ink)" />
          </svg>
          <div className="scene-clock__center">
            <span>Peak hour</span>
            <strong>{formatHour(peak)}</strong>
            <em>{formatInt(counts[peak] ?? 0)} messages</em>
          </div>
          <div className="scene-legend scene-legend--center" aria-hidden="true">
            <span>
              <i className="dot dot--lime" /> daytime
            </span>
            <span>
              <i className="dot dot--lavender" /> 10pm–5am
            </span>
            <span>
              <i className="dot dot--coral" /> peak
            </span>
          </div>
        </div>
        <dl className="scene-clock__stats">
          <div>
            <dt>Midnight to 5 AM</dt>
            <dd>
              <CountUp value={overview.lateNightMessages} /> <span>messages</span>
            </dd>
            <p>{formatPercent(overview.lateNightSharePercent, 1)} of everything. Sleep is optional.</p>
          </div>
          <div>
            <dt>Before 9 AM</dt>
            <dd>
              <CountUp value={totalEarly} /> <span>messages</span>
            </dd>
            <p>{earlyBird && earlyBird.earlyBirdMessages > 0 ? `${earlyBird.name} is usually up first.` : 'Nobody here is a morning person.'}</p>
          </div>
          <div>
            <dt>Night-shift champion</dt>
            <dd className="scene-clock__name">{nightOwl && nightOwl.nightShiftMessages > 0 ? nightOwl.name : 'Nobody'}</dd>
            <p>
              {nightOwl && nightOwl.nightShiftMessages > 0
                ? `${formatInt(nightOwl.nightShiftMessages)} messages between 10 PM and 5 AM.`
                : 'No one admitted to being awake past 10 PM.'}
            </p>
          </div>
          <div>
            <dt>Lunchtime (12–2 PM)</dt>
            <dd>
              <CountUp value={totalLunch} /> <span>messages</span>
            </dd>
            <p>The midday yap is real.</p>
          </div>
        </dl>
      </div>
    </div>
  );
}

function SessionsScene({ analysis }: { analysis: AnalysisResult }) {
  const { overview, dynamics } = analysis;
  const longest = dynamics.sessions.longest;
  const silence = dynamics.longestSilence;
  const streak = overview.longestActiveStreak;
  return (
    <div className="scene-sessions">
      <SceneHead kicker="Streaks, sessions & silences">
        <h2 className="scene-title">
          Commitment issues? <em>Not here.</em>
        </h2>
      </SceneHead>
      <div className="scene-sessions__grid">
        <article className="session-card session-card--lime">
          <p className="session-card__label">Longest daily streak</p>
          <p className="session-card__num">
            <CountUp value={streak.days} /> <span>{streak.days === 1 ? 'day' : 'days'}</span>
          </p>
          <p>
            {streak.days > 0
              ? `${formatDateLong(streak.startDate, { year: false })} → ${formatDateLong(streak.endDate)}. Not a single quiet day.`
              : 'No consecutive active days yet.'}
          </p>
        </article>
        <article className="session-card session-card--ink">
          <p className="session-card__label">Longest conversation session</p>
          {longest ? (
            <>
              <p className="session-card__num">{formatDurationRough(longest.durationMs)}</p>
              <p>
                {formatInt(longest.messages)} messages, opened by {longest.initiatorName} and dominated by{' '}
                {longest.dominantName}.
              </p>
            </>
          ) : (
            <p>No sessions recorded.</p>
          )}
        </article>
        <article className="session-card session-card--white">
          <p className="session-card__label">How this chat talks</p>
          <dl className="session-facts">
            <div>
              <dt>Total sessions</dt>
              <dd>{formatInt(dynamics.sessions.count)}</dd>
            </div>
            <div>
              <dt>Avg messages / session</dt>
              <dd>{formatDecimal(dynamics.sessions.avgMessagesPerSession, 1)}</dd>
            </div>
            <div>
              <dt>Median session length</dt>
              <dd>{dynamics.sessions.count > 0 ? formatDurationRough(dynamics.sessions.medianDurationMs) : '—'}</dd>
            </div>
            <div>
              <dt>Conversation bursts</dt>
              <dd>{formatInt(dynamics.initiations.bursts)}</dd>
            </div>
          </dl>
        </article>
        <article className="session-card session-card--coral">
          <p className="session-card__label">Longest silence</p>
          {silence ? (
            <>
              <p className="session-card__num">{formatDurationRough(silence.gapMs)}</p>
              <p>
                {silence.beforeName} went quiet on{' '}
                {formatTimestamp(silence.fromTimestamp, analysis.meta.timezone, { year: false, time: false })} and{' '}
                {silence.afterName} broke the silence on{' '}
                {formatTimestamp(silence.toTimestamp, analysis.meta.timezone, { year: false, time: false })}.
              </p>
            </>
          ) : (
            <p>Not enough messages to measure a silence.</p>
          )}
        </article>
      </div>
    </div>
  );
}

function AwardsIntroScene({ analysis }: { analysis: AnalysisResult }) {
  const { awards } = analysis;
  const glyphs = awards.results
    .filter((a) => a.status === 'awarded')
    .slice(0, 8)
    .map((a) => a.glyph);
  return (
    <div className="scene-awards-intro">
      <SceneHead kicker="Enough statistics. Bring out the trophies.">
        <h2 className="scene-title scene-title--xl">
          And now, the <em>awards.</em>
        </h2>
      </SceneHead>
      <p className="scene-lede">
        {awards.awardedCount} of {awards.totalDefined} awards were handed out.{' '}
        {awards.skippedCount > 0
          ? `${awards.skippedCount} stayed in the cabinet because nobody met the bar.`
          : 'Every single award found a worthy home, which is either impressive or concerning.'}
      </p>
      <div className="scene-awards-intro__glyphs" aria-hidden="true">
        {glyphs.map((g, i) => (
          <motion.span
            key={`${g}:${i}`}
            initial={{ opacity: 0, scale: 0.6, rotate: i % 2 === 0 ? -8 : 8 }}
            animate={{ opacity: 1, scale: 1, rotate: i % 2 === 0 ? -3 : 3 }}
            transition={{ duration: 0.4, delay: 0.1 + i * 0.07, ease: [0.34, 1.56, 0.64, 1] }}
          >
            {g}
          </motion.span>
        ))}
      </div>
    </div>
  );
}

function AwardsScene({ scene }: { scene: Scene }) {
  const chunk = scene.chunk ?? [];
  const count = chunk.length;
  return (
    <div className="scene-awards">
      <SceneHead kicker="And the award goes to…">
        <div className="scene-awards__title-row">
          <h2 className="scene-title">{scene.groupTitle ?? 'Awards'}</h2>
          <span className="scene-awards__count">
            {count} {count === 1 ? 'award' : 'awards'}
          </span>
        </div>
      </SceneHead>
      <ul className={`award-cards award-cards--${count}`}>
        {chunk.map((award, i) => (
          <motion.li
            key={award.id}
            className={`award-tile award-tile--${award.accent}`}
            initial={{ opacity: 0, y: 18, rotate: i % 2 === 0 ? -0.8 : 0.8 }}
            animate={{ opacity: 1, y: 0, rotate: 0 }}
            transition={{ duration: 0.45, delay: 0.08 + i * 0.09, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="award-tile__top">
              <span className="award-tile__glyph" aria-hidden="true">
                {award.glyph}
              </span>
              {award.tied && <span className="award-tile__tie">Joint winners</span>}
            </div>
            <h3 className="award-tile__name">{award.name}</h3>
            <p className="award-tile__winner">{joinWinners(award)}</p>
            <p className="award-tile__metric">
              {award.winners[0]?.metricDisplay}
              {award.winners[0]?.secondary ? ` · ${award.winners[0].secondary}` : ''}
            </p>
            <p className="award-tile__tagline">{award.tagline}</p>
          </motion.li>
        ))}
      </ul>
    </div>
  );
}

function SpotlightScene({ analysis, scene }: { analysis: AnalysisResult; scene: Scene }) {
  const p = scene.participant;
  if (!p) return null;
  const awardsWon = analysis.awards.results.filter(
    (a) => a.status === 'awarded' && a.winners.some((w) => w.participantKey === p.key),
  );
  const idx = scene.spotIndex ?? 0;
  const reverse = idx % 2 === 1;
  return (
    <div className={`scene-spotlight${reverse ? ' scene-spotlight--reverse' : ''}`}>
      <div className="spotlight-portrait" aria-hidden="true" style={{ background: colorFor(p) }}>
        <span className="spotlight-portrait__initial">{initialOf(p.name)}</span>
        <span className="spotlight-portrait__rank">#{p.rank + 1} yapper</span>
      </div>
      <div className="spotlight-body">
        <SceneHead kicker={`Spotlight · ${ordinal(p.rank + 1)} most talkative`}>
          <h2 className="scene-title scene-title--spot">{p.name}</h2>
        </SceneHead>
        <p className="spotlight-quote">
          {p.topPhrases[0] ? (
            <>
              Signature phrase: <strong>“{p.topPhrases[0].phrase}”</strong> (×{p.topPhrases[0].count})
            </>
          ) : p.topWords[0] ? (
            <>
              Favourite word: <strong>“{p.topWords[0].word}”</strong> (×{p.topWords[0].count})
            </>
          ) : (
            <>A person of few words, apparently.</>
          )}
        </p>
        <dl className="spotlight-stats">
          <div>
            <dt>Messages</dt>
            <dd>{formatInt(p.messages)}</dd>
            <small>{formatPercent(p.sharePercent)} of the chat</small>
          </div>
          <div>
            <dt>Active days</dt>
            <dd>{formatInt(p.activeDays)}</dd>
            <small>{formatDecimal(p.messagesPerActiveDay, 1)} msgs / day</small>
          </div>
          <div>
            <dt>Peak hour</dt>
            <dd>{p.mostActiveHour !== null ? formatHour(p.mostActiveHour) : '—'}</dd>
            <small>
              {p.mostActiveWeekday !== null
                ? `${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][p.mostActiveWeekday]} person`
                : 'No clear weekday'}
            </small>
          </div>
          <div>
            <dt>Words</dt>
            <dd>{formatInt(p.totalWords)}</dd>
            <small>{formatDecimal(p.avgWordsPerMessage, 1)} per message</small>
          </div>
          <div>
            <dt>Emoji</dt>
            <dd>{formatInt(p.emoji.total)}</dd>
            <small>{formatDecimal(p.emoji.perMessage, 2)} per message</small>
          </div>
          <div>
            <dt>Reactions earned</dt>
            <dd>{formatInt(p.reactionsReceived)}</dd>
            <small>{formatDecimal(p.reactionsReceived / Math.max(1, p.messages), 2)} per message</small>
          </div>
        </dl>
        {awardsWon.length > 0 && (
          <div className="spotlight-awards">
            <p className="spotlight-awards__label">Awards on the shelf</p>
            <ul>
              {awardsWon.slice(0, 4).map((a) => (
                <li key={a.id}>
                  <span className={`mini-glyph mini-glyph--${a.accent}`}>{a.glyph}</span>
                  {a.name}
                </li>
              ))}
              {awardsWon.length > 4 && <li className="spotlight-awards__more">+{awardsWon.length - 4} more</li>}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

function FinaleScene({ analysis, onReplay }: { analysis: AnalysisResult; onReplay: () => void }) {
  const { overview, awards, meta } = analysis;
  return (
    <div className="scene-finale">
      <span className="scene-finale__mark" aria-hidden="true">
        <YapMark size={56} />
      </span>
      <p className="scene-kicker scene-kicker--center">{meta.demo ? 'End of demo recap' : 'End of recap'}</p>
      <h2 className="scene-title scene-title--xl">
        That’s a <em className="accent-lime">wrap.</em>
      </h2>
      <p className="scene-lede scene-lede--center">
        {formatInt(overview.totalMessages)} messages, {formatInt(overview.totalWords)} words, {awards.awardedCount} awards
        and one group chat that clearly needed a hobby.
      </p>
      <div className="scene-finale__stats">
        <div>
          <span className="scene-finale__stat-num">{formatInt(overview.participants)}</span>
          <span className="scene-finale__stat-label">yappers</span>
        </div>
        <div>
          <span className="scene-finale__stat-num">{formatInt(overview.activeDays)}</span>
          <span className="scene-finale__stat-label">active days</span>
        </div>
        <div>
          <span className="scene-finale__stat-num">{awards.awardedCount}</span>
          <span className="scene-finale__stat-label">awards</span>
        </div>
        <div>
          <span className="scene-finale__stat-num">{formatInt(overview.totalStickers + overview.totalAttachments)}</span>
          <span className="scene-finale__stat-label">attachments</span>
        </div>
      </div>
      <div className="scene-finale__actions">
        <Link to="/results" className="btn btn--lime btn--lg">
          Explore all results <ArrowRight size={18} />
        </Link>
        <Link to="/share" className="btn btn--lg scene-finale__btn">
          <Spark size={18} /> Make share cards
        </Link>
        <button type="button" className="btn btn--lg scene-finale__btn" onClick={onReplay}>
          <Reset size={18} /> Replay
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------------- */
/*  Sound                                                                    */
/* ------------------------------------------------------------------------- */

type AudioCtor = typeof AudioContext;

function getAudioCtor(): AudioCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as typeof window & { webkitAudioContext?: AudioCtor };
  return window.AudioContext ?? w.webkitAudioContext ?? null;
}

const THEME_FREQ: Record<Theme, number> = {
  paper: 392,
  ink: 196,
  lime: 440,
  lavender: 523.25,
  coral: 329.63,
  cobalt: 293.66,
};

function playTone(ctx: AudioContext, freq: number, duration = 0.22, volume = 0.045): void {
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(freq, now);
  osc.frequency.exponentialRampToValueAtTime(freq * 1.5, now + duration * 0.8);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

/* ------------------------------------------------------------------------- */
/*  Page                                                                     */
/* ------------------------------------------------------------------------- */

const slideVariants = {
  enter: (dir: number) => ({ opacity: 0, x: dir * 56 }),
  center: { opacity: 1, x: 0 },
  exit: (dir: number) => ({ opacity: 0, x: dir * -36 }),
};

export function WrappedPage() {
  const { analysis } = useApp();
  const reduced = useReducedMotion() ?? false;
  const scenes = useMemo(() => (analysis ? buildScenes(analysis) : []), [analysis]);

  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState(0);
  const [playing, setPlaying] = useState(() => Boolean(analysis) && !reduced);
  const [elapsed, setElapsed] = useState(0);
  const elapsedRef = useRef(0);
  const [wipeKey, setWipeKey] = useState(0);
  const [soundOn, setSoundOn] = useState(false);
  const audioRef = useRef<AudioContext | null>(null);
  const pointerRef = useRef<{ x: number; y: number; id: number } | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  const clampedIndex = scenes.length > 0 ? Math.min(index, scenes.length - 1) : 0;
  const scene = scenes[clampedIndex];
  const duration = scene?.duration ?? 6000;
  const isLast = clampedIndex >= scenes.length - 1;
  const isFirst = clampedIndex <= 0;

  // Reset when a new analysis arrives.
  const analysisRef = useRef(analysis);
  useEffect(() => {
    if (analysisRef.current !== analysis) {
      analysisRef.current = analysis;
      setIndex(0);
      elapsedRef.current = 0;
      setElapsed(0);
      setWipeKey(0);
      setDirection(0);
      setPlaying(!reduced && Boolean(analysis));
    }
  }, [analysis, reduced]);

  // Close audio on unmount.
  useEffect(
    () => () => {
      audioRef.current?.close().catch(() => {});
      audioRef.current = null;
    },
    [],
  );

  const goTo = useCallback(
    (next: number) => {
      const target = Math.max(0, Math.min(scenes.length - 1, next));
      setIndex((prev) => {
        if (prev === target) return prev;
        setDirection(target > prev ? 1 : -1);
        setWipeKey((k) => k + 1);
        return target;
      });
      elapsedRef.current = 0;
      setElapsed(0);
    },
    [scenes.length],
  );

  const goNext = useCallback(() => {
    if (clampedIndex < scenes.length - 1) goTo(clampedIndex + 1);
    else {
      elapsedRef.current = 0;
      setElapsed(0);
      setPlaying(false);
    }
  }, [clampedIndex, scenes.length, goTo]);

  const goPrev = useCallback(() => {
    if (clampedIndex > 0) goTo(clampedIndex - 1);
    else {
      elapsedRef.current = 0;
      setElapsed(0);
    }
  }, [clampedIndex, goTo]);

  const replay = useCallback(() => {
    setIndex(0);
    setDirection(-1);
    elapsedRef.current = 0;
    setElapsed(0);
    setWipeKey((k) => k + 1);
    setPlaying(!reduced);
  }, [reduced]);

  const togglePlay = useCallback(() => {
    if (isLast && elapsed >= duration) {
      replay();
      return;
    }
    setPlaying((p) => !p);
  }, [duration, elapsed, isLast, replay]);

  // Autoplay clock: ticks the progress bar and flips to the next scene when the current one ends.
  useEffect(() => {
    if (!playing || reduced || !scene) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(120, now - last);
      last = now;
      const next = Math.min(duration, elapsedRef.current + dt);
      elapsedRef.current = next;
      setElapsed(next);
      if (next >= duration) {
        if (clampedIndex < scenes.length - 1) {
          goTo(clampedIndex + 1);
        } else {
          setPlaying(false);
        }
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, reduced, scene, duration, clampedIndex, scenes.length, goTo]);

  // Pause when the tab is hidden.
  useEffect(() => {
    const onVis = () => {
      if (document.hidden) setPlaying(false);
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  // Sound on scene change.
  const prevIndexForSound = useRef(clampedIndex);
  useEffect(() => {
    if (!soundOn) {
      prevIndexForSound.current = clampedIndex;
      return;
    }
    if (prevIndexForSound.current !== clampedIndex) {
      prevIndexForSound.current = clampedIndex;
      const ctx = audioRef.current;
      if (ctx && scene) {
        if (ctx.state === 'suspended') void ctx.resume();
        playTone(ctx, THEME_FREQ[scene.theme], 0.24);
      }
    }
  }, [clampedIndex, soundOn, scene]);

  const toggleSound = () => {
    if (soundOn) {
      setSoundOn(false);
      return;
    }
    const Ctor = getAudioCtor();
    if (!Ctor) return;
    if (!audioRef.current) audioRef.current = new Ctor();
    const ctx = audioRef.current;
    if (ctx.state === 'suspended') void ctx.resume();
    playTone(ctx, THEME_FREQ[scene?.theme ?? 'paper'], 0.2);
    setSoundOn(true);
  };

  // Keyboard controls.
  useEffect(() => {
    if (!analysis) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        goNext();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        goPrev();
      } else if (event.key === 'Home') {
        event.preventDefault();
        goTo(0);
      } else if (event.key === 'End') {
        event.preventDefault();
        goTo(scenes.length - 1);
      } else if (event.key === ' ' || event.key === 'Spacebar') {
        if (target?.closest('button, a, summary')) return;
        event.preventDefault();
        togglePlay();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [analysis, goNext, goPrev, goTo, scenes.length, togglePlay]);

  if (!analysis || !scene) {
    return <AnalysisGate feature="Wrapped" />;
  }

  const progressFor = (i: number): number => {
    if (reduced) return i <= clampedIndex ? 1 : 0;
    if (i < clampedIndex) return 1;
    if (i > clampedIndex) return 0;
    return Math.min(1, elapsed / duration);
  };

  const renderScene = () => {
    switch (scene.kind) {
      case 'cover':
        return <CoverScene analysis={analysis} />;
      case 'volume':
        return <VolumeScene analysis={analysis} />;
      case 'people':
        return <PeopleScene analysis={analysis} />;
      case 'yapper':
        return <YapperScene analysis={analysis} />;
      case 'busiest':
        return <BusiestScene analysis={analysis} />;
      case 'timeline':
        return <TimelineScene analysis={analysis} />;
      case 'calls':
        return <CallsScene analysis={analysis} />;
      case 'words':
        return <WordsScene analysis={analysis} />;
      case 'emoji':
        return <EmojiScene analysis={analysis} />;
      case 'clock':
        return <ClockScene analysis={analysis} />;
      case 'sessions':
        return <SessionsScene analysis={analysis} />;
      case 'awards-intro':
        return <AwardsIntroScene analysis={analysis} />;
      case 'awards':
        return <AwardsScene scene={scene} />;
      case 'spotlight':
        return <SpotlightScene analysis={analysis} scene={scene} />;
      case 'finale':
        return <FinaleScene analysis={analysis} onReplay={replay} />;
      default:
        return null;
    }
  };

  const sceneTransition = reduced
    ? { duration: 0 }
    : { duration: 0.45, ease: [0.22, 1, 0.36, 1] as [number, number, number, number] };

  return (
    <div className="wrapped">
      <div className="wrapped-top">
        <div className="container wrapped-top__inner">
          <div className="wrapped-top__id">
            <span className="wrapped-top__file">{analysis.meta.demo ? 'Demo recap' : analysis.meta.title}</span>
            {analysis.meta.demo && <span className="tag tag--lime">Demo · fictional chat</span>}
          </div>
          <p className="wrapped-top__hint">← → to flip · space to pause</p>
          <Link to="/results" className="wrapped-top__skip">
            Skip to results <SkipForward size={15} />
          </Link>
        </div>
      </div>

      <div className="container wrapped-container">
        <div
          ref={stageRef}
          className="wrapped-stage"
          role="region"
          aria-roledescription="carousel"
          aria-label="Yap Wrapped recap"
          tabIndex={0}
          onPointerDown={(e) => {
            if (e.pointerType === 'mouse') return;
            const t = e.target as HTMLElement;
            if (t.closest('a, button, input, select, summary')) return;
            pointerRef.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
          }}
          onPointerUp={(e) => {
            const start = pointerRef.current;
            pointerRef.current = null;
            if (!start) return;
            const dx = e.clientX - start.x;
            const dy = e.clientY - start.y;
            if (Math.abs(dx) > 52 && Math.abs(dx) > Math.abs(dy) * 1.3) {
              if (dx < 0) goNext();
              else goPrev();
            }
          }}
          onPointerCancel={() => {
            pointerRef.current = null;
          }}
        >
          <AnimatePresence initial={false} custom={direction} mode="sync">
            <motion.div
              key={`${clampedIndex}-${scene.id}`}
              className={`scene scene--${scene.kind} theme-${scene.theme}`}
              custom={direction}
              variants={slideVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={sceneTransition}
              role="group"
              aria-roledescription="slide"
              aria-label={`Scene ${clampedIndex + 1} of ${scenes.length}: ${scene.chapter}`}
              aria-live={playing ? 'off' : 'polite'}
            >
              <div className="scene__inner">{renderScene()}</div>
            </motion.div>
          </AnimatePresence>

          {!reduced && wipeKey > 0 && (
            <div key={wipeKey} className="scene-wipes" aria-hidden="true">
              <span />
              <span />
              <span />
            </div>
          )}
        </div>

        <div className="wrapped-progress" aria-hidden="true">
          {scenes.map((s, i) => (
            <button
              key={s.id}
              type="button"
              tabIndex={-1}
              className={`wrapped-progress__seg${i === clampedIndex ? ' is-current' : ''}`}
              onClick={() => goTo(i)}
              aria-label={`Go to scene ${i + 1}: ${s.chapter}`}
            >
              <span style={{ width: `${progressFor(i) * 100}%` }} />
            </button>
          ))}
        </div>

        <div className="wrapped-controls">
          <div className="wrapped-controls__group">
            <button
              type="button"
              className="icon-btn wrapped-icon"
              onClick={goPrev}
              disabled={isFirst && elapsed === 0}
              aria-label="Previous scene"
            >
              <ArrowLeft size={19} />
            </button>
            <button
              type="button"
              className="icon-btn wrapped-icon"
              onClick={togglePlay}
              aria-label={playing ? 'Pause recap' : isLast && elapsed >= duration ? 'Replay recap' : 'Play recap'}
            >
              {playing ? <Pause size={19} /> : <Play size={19} />}
            </button>
            <button
              type="button"
              className="icon-btn wrapped-icon"
              onClick={goNext}
              disabled={isLast && elapsed >= duration && !playing}
              aria-label="Next scene"
            >
              <ArrowRight size={19} />
            </button>
            <button type="button" className="icon-btn wrapped-icon" onClick={replay} aria-label="Replay from the beginning">
              <Reset size={18} />
            </button>
          </div>

          <div className="wrapped-controls__meta" aria-live="off">
            <span className="wrapped-controls__count">
              {String(clampedIndex + 1).padStart(2, '0')} / {String(scenes.length).padStart(2, '0')}
            </span>
            <span className="wrapped-controls__chapter">{scene.chapter}</span>
            {reduced && <span className="wrapped-controls__reduced">Reduced motion · manual advance</span>}
          </div>

          <div className="wrapped-controls__group">
            <button
              type="button"
              className={`btn btn--sm wrapped-sound${soundOn ? ' is-on' : ''}`}
              onClick={toggleSound}
              aria-pressed={soundOn}
            >
              {soundOn ? <SoundOn size={16} /> : <SoundOff size={16} />} Sound {soundOn ? 'on' : 'off'}
            </button>
            <Link to="/results" className="wrapped-controls__results">
              Full results <ArrowRight size={15} />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
