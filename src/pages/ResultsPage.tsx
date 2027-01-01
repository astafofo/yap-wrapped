import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'motion/react';
import { AnalysisGate } from '../components/AnalysisGate';
import { Info, Lock, Play, Spark, Trophy } from '../components/icons';
import { useApp } from '../state/AppState';
import type { AnalysisResult, ParticipantSummary } from '../analytics/types';
import type { AwardCategory, AwardResult } from '../awards/types';
import { awardCategoryLabel } from '../awards/definitions';
import {
  WEEKDAYS_SHORT,
  formatCompact,
  formatDateLong,
  formatDateRange,
  formatDateShort,
  formatDecimal,
  formatDuration,
  formatDurationRough,
  formatHour,
  formatInt,
  formatMinutesRough,
  formatMonth,
  formatMonthShort,
  formatPercent,
  formatTimestamp,
  pluralise,
} from '../lib/format';

/** Short duration for narrow chart labels: "58m", "2.2h", "18.5h". */
function formatCallChartValue(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  if (minutes < 60) return `${minutes}m`;
  const hours = ms / 3_600_000;
  return `${hours >= 10 ? Math.round(hours) : Number(hours.toFixed(1))}h`;
}

/* ------------------------------------------------------------------------- */
/*  Activity chart                                                           */
/* ------------------------------------------------------------------------- */

interface Point {
  label: string;
  value: number;
}

function ActivityChart({ points, caption }: { points: Point[]; caption: string }) {
  const reduced = useReducedMotion() ?? false;
  const W = 900;
  const H = 290;
  const L = 52;
  const R = 18;
  const T = 24;
  const B = 40;
  const plotW = W - L - R;
  const plotH = H - T - B;
  const n = points.length;
  const max = Math.max(1, ...points.map((p) => p.value));
  const niceMax = (() => {
    if (max <= 5) return max;
    const mag = Math.pow(10, Math.floor(Math.log10(max)));
    const norm = max / mag;
    const step = norm <= 1.2 ? 1.2 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10;
    return step * mag;
  })();

  const xOf = (i: number) => (n <= 1 ? L + plotW / 2 : L + (i / (n - 1)) * plotW);
  const yOf = (v: number) => T + (1 - v / niceMax) * plotH;

  let line = '';
  points.forEach((p, i) => {
    line += `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)} ${yOf(p.value).toFixed(1)} `;
  });
  const firstX = xOf(0);
  const lastX = xOf(Math.max(0, n - 1));
  const baseline = T + plotH;
  const area = n > 0 ? `${line}L${lastX.toFixed(1)} ${baseline} L${firstX.toFixed(1)} ${baseline} Z` : '';

  let peakIndex = 0;
  points.forEach((p, i) => {
    if (p.value > (points[peakIndex]?.value ?? -1)) peakIndex = i;
  });
  const peak = points[peakIndex];

  const tickCount = Math.min(6, n);
  const tickIndices: number[] = [];
  for (let k = 0; k < tickCount; k += 1) {
    const idx = tickCount === 1 ? 0 : Math.round((k / (tickCount - 1)) * (n - 1));
    if (!tickIndices.includes(idx)) tickIndices.push(idx);
  }
  const yTicks = [0, 0.25, 0.5, 0.75, 1];

  return (
    <figure className="res-chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={caption} preserveAspectRatio="xMidYMid meet">
        {yTicks.map((f) => {
          const y = T + (1 - f) * plotH;
          return (
            <g key={f}>
              <line
                x1={L}
                x2={W - R}
                y1={y}
                y2={y}
                stroke="currentColor"
                strokeOpacity={f === 0 ? 0.4 : 0.14}
                strokeWidth={f === 0 ? 1.5 : 1}
                strokeDasharray={f === 0 ? undefined : '3 5'}
              />
              <text x={L - 10} y={y + 4} textAnchor="end" className="chart-text">
                {formatCompact(niceMax * f)}
              </text>
            </g>
          );
        })}
        {n > 0 && (
          <>
            <motion.path
              d={area}
              fill="var(--lavender)"
              fillOpacity={0.35}
              initial={reduced ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.7, delay: 0.25 }}
            />
            <motion.path
              d={line}
              fill="none"
              stroke="var(--cobalt)"
              strokeWidth="3.5"
              strokeLinejoin="round"
              strokeLinecap="round"
              initial={reduced ? false : { pathLength: 0, opacity: 0.4 }}
              animate={{ pathLength: 1, opacity: 1 }}
              transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1] }}
            />
            {peak && (
              <motion.g
                initial={reduced ? false : { opacity: 0, scale: 0.7 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.35, delay: 0.6, ease: [0.34, 1.56, 0.64, 1] }}
                style={{ transformOrigin: `${xOf(peakIndex)}px ${yOf(peak.value)}px` }}
              >
                <circle cx={xOf(peakIndex)} cy={yOf(peak.value)} r="8" fill="var(--coral)" stroke="var(--ink)" strokeWidth="2.5" />
              </motion.g>
            )}
          </>
        )}
        {points.length > 0 &&
          tickIndices.map((idx) => {
            const p = points[idx]!;
            const anchor = idx === 0 ? 'start' : idx === n - 1 ? 'end' : 'middle';
            return (
              <text key={idx} x={xOf(idx)} y={H - 14} textAnchor={anchor} className="chart-text">
                {p.label}
              </text>
            );
          })}
      </svg>
      <figcaption>{caption}</figcaption>
    </figure>
  );
}

/* ------------------------------------------------------------------------- */
/*  Section helpers                                                          */
/* ------------------------------------------------------------------------- */

function StatBlock({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="res-stat">
      <dt>{label}</dt>
      <dd className="res-stat__value tnum">{value}</dd>
      {note && <p className="res-stat__note">{note}</p>}
    </div>
  );
}

const CATEGORY_FILTERS: Array<{ key: 'all' | AwardCategory; label: string }> = [
  { key: 'all', label: 'All categories' },
  { key: 'volume', label: 'Volume & presence' },
  { key: 'voice', label: 'Voice & style' },
  { key: 'clock', label: 'Clocks & habits' },
  { key: 'chaos', label: 'Chaos & culture' },
  { key: 'group', label: 'Group honours' },
];

const PERSON_COLORS = ['#ff6259', '#4055ed', '#1f9d86', '#8a6ff0', '#c98a00', '#d94f8a', '#3d8bd9', '#6f8f1f'];

function AwardExplorerCard({ award }: { award: AwardResult }) {
  const awarded = award.status === 'awarded';
  return (
    <li className={`explorer-award${awarded ? ' is-awarded' : ' is-skipped'}`}>
      <div className="explorer-award__top">
        <span className={`explorer-award__glyph explorer-award__glyph--${award.accent}`} aria-hidden="true">
          {award.glyph}
        </span>
        <span className="explorer-award__cat">{awardCategoryLabel(award.category)}</span>
        <span className={`explorer-award__status${awarded ? ' is-on' : ''}`}>
          {awarded ? (award.winners.length > 1 ? 'Joint winners' : 'Winner') : 'Skipped'}
        </span>
      </div>
      <h3 className="explorer-award__name">{award.name}</h3>
      <p className="explorer-award__tagline">{award.tagline}</p>

      {awarded ? (
        <>
          <div className="explorer-award__winners">
            {award.winners.map((w) => (
              <div key={w.participantKey ?? w.name} className="explorer-award__winner">
                <span className="explorer-award__winner-name">{w.name}</span>
                <span className="explorer-award__winner-metric">
                  {w.metricDisplay}
                  {w.secondary ? ` · ${w.secondary}` : ''}
                </span>
              </div>
            ))}
          </div>
          {award.tied && (
            <p className="explorer-award__tie">Joint winners with an identical score ({award.winners[0]?.metricDisplay}).</p>
          )}
          {award.runnerUp && (
            <p className="explorer-award__runner">
              Runner-up: <strong>{award.runnerUp.name}</strong> ({award.runnerUp.metricDisplay})
            </p>
          )}
          <p className="explorer-award__commentary">{award.commentary}</p>
        </>
      ) : (
        <p className="explorer-award__skip">{award.skipReason}</p>
      )}

      <details className="explorer-award__details">
        <summary>How this award works</summary>
        <p>{award.description}</p>
        <dl>
          <div>
            <dt>Metric</dt>
            <dd>{award.metricLabel}</dd>
          </div>
          <div>
            <dt>Eligible candidates</dt>
            <dd>{formatInt(award.eligibleCount)}</dd>
          </div>
          <div>
            <dt>Scope</dt>
            <dd>{award.scope === 'group' ? 'Whole conversation' : 'Individual participants'}</dd>
          </div>
          {award.sensitive && (
            <div>
              <dt>Privacy</dt>
              <dd>Marked sensitive — hidden on share cards when “Hide sensitive stats” is on.</dd>
            </div>
          )}
        </dl>
      </details>
    </li>
  );
}

/* ------------------------------------------------------------------------- */
/*  Page                                                                     */
/* ------------------------------------------------------------------------- */

type PeopleSort = 'messages' | 'words' | 'emoji' | 'reactions' | 'late' | 'name';

function sortParticipants(list: ParticipantSummary[], sort: PeopleSort): ParticipantSummary[] {
  const copy = [...list];
  copy.sort((a, b) => {
    switch (sort) {
      case 'words':
        return b.totalWords - a.totalWords || b.messages - a.messages;
      case 'emoji':
        return b.emoji.total - a.emoji.total || b.messages - a.messages;
      case 'reactions':
        return b.reactionsReceived - a.reactionsReceived || b.messages - a.messages;
      case 'late':
        return b.lateNightSharePercent - a.lateNightSharePercent || b.messages - a.messages;
      case 'name':
        return a.name.localeCompare(b.name);
      case 'messages':
      default:
        return a.rank - b.rank;
    }
  });
  return copy;
}

function ResultsView({ analysis }: { analysis: AnalysisResult }) {
  const { overview, participants, dynamics, awards, meta } = analysis;
  const [timelineMode, setTimelineMode] = useState<'daily' | 'monthly'>('daily');
  const [category, setCategory] = useState<'all' | AwardCategory>('all');
  const [status, setStatus] = useState<'all' | 'awarded' | 'skipped'>('all');
  const [peopleSort, setPeopleSort] = useState<PeopleSort>('messages');

  const dailyPoints = useMemo<Point[]>(
    () => dynamics.daily.map((d) => ({ label: formatDateShort(d.date), value: d.count })),
    [dynamics.daily],
  );
  const monthlyPoints = useMemo<Point[]>(
    () => dynamics.monthly.map((m) => ({ label: formatMonthShort(m.month), value: m.count })),
    [dynamics.monthly],
  );

  const topDays = useMemo(
    () =>
      [...dynamics.daily]
        .filter((d) => d.count > 0)
        .sort((a, b) => b.count - a.count || a.date.localeCompare(b.date))
        .slice(0, 5),
    [dynamics.daily],
  );
  const topMonths = useMemo(
    () => [...dynamics.monthly].sort((a, b) => b.count - a.count || a.month.localeCompare(b.month)).slice(0, 5),
    [dynamics.monthly],
  );

  const sortedPeople = useMemo(() => sortParticipants(participants, peopleSort), [participants, peopleSort]);

  const callRanking = useMemo(
    () =>
      [...participants]
        .filter((p) => p.callsStarted > 0)
        .sort((a, b) => b.callMs - a.callMs || b.callsStarted - a.callsStarted || a.name.localeCompare(b.name)),
    [participants],
  );

  const callMonths = useMemo(() => dynamics.callsByMonth.filter((m) => m.count > 0), [dynamics.callsByMonth]);
  const callMonthMax = Math.max(1, ...callMonths.map((m) => (m.durationMs > 0 ? m.durationMs : m.count)));
  const callTimeKnown = overview.totalCallMs > 0;

  const filteredAwards = useMemo(
    () =>
      awards.results.filter((a) => {
        if (category !== 'all' && a.category !== category) return false;
        if (status === 'awarded' && a.status !== 'awarded') return false;
        if (status === 'skipped' && a.status !== 'skipped') return false;
        return true;
      }),
    [awards.results, category, status],
  );

  const hourMax = Math.max(1, ...dynamics.hourCounts);
  const weekdayMax = Math.max(1, ...dynamics.weekdayCounts);
  const topResponses = [...participants]
    .filter((p) => p.response.medianMs !== null)
    .sort((a, b) => (a.response.medianMs ?? 0) - (b.response.medianMs ?? 0));

  const sections = [
    ['overview', 'Overview'],
    ['timeline', 'Timeline'],
    ['people', 'People'],
    ['calls', 'Calls'],
    ['words', 'Words & emoji'],
    ['clock', 'Clock'],
    ['sessions', 'Sessions'],
    ['awards', 'Awards'],
    ['method', 'Method'],
  ] as const;

  return (
    <div className="results-page">
      <header className="results-head">
        <div className="container">
          <div className="results-head__kicker">
            <span className="tag tag--coral">Results explorer</span>
            {meta.demo && <span className="tag tag--lime">Demo · fictional chat</span>}
          </div>
          <div className="results-head__row">
            <div className="results-head__copy">
              <h1 className="results-head__title">
                {meta.title} <span className="results-head__title-accent">by the numbers.</span>
              </h1>
              <p className="results-head__lede">
                {meta.subtitle} · {formatDateRange(overview.firstDate, overview.lastDate)} · times in{' '}
                <strong>{meta.timezone.replace(/_/g, ' ')}</strong>
              </p>
            </div>
            <div className="results-head__actions">
              <Link to="/wrapped" className="btn btn--lg">
                <Play size={16} /> Replay Wrapped
              </Link>
              <Link to="/share" className="btn btn--primary btn--lg">
                <Spark size={18} /> Share cards
              </Link>
            </div>
          </div>
          <dl className="results-head__scope">
            <div>
              <dt>Messages analysed</dt>
              <dd>{formatInt(overview.totalMessages)}</dd>
            </div>
            <div>
              <dt>Participants</dt>
              <dd>{formatInt(overview.participants)}</dd>
            </div>
            <div>
              <dt>Call time</dt>
              <dd>{callTimeKnown ? formatDurationRough(overview.totalCallMs) : '—'}</dd>
            </div>
            <div>
              <dt>Awards handed out</dt>
              <dd>
                {awards.awardedCount} <small>of {awards.totalDefined}</small>
              </dd>
            </div>
          </dl>
        </div>
      </header>

      <nav className="results-toc" aria-label="Results sections">
        <div className="container results-toc__inner">
          {sections.map(([id, label]) => (
            <a key={id} href={`#${id}`} className="results-toc__link">
              {label}
            </a>
          ))}
        </div>
      </nav>

      <div className="container results-body">
        {/* Overview ---------------------------------------------------------- */}
        <section id="overview" className="results-section" aria-labelledby="overview-title">
          <div className="results-section__head">
            <p className="results-section__kicker">Overview</p>
            <h2 id="overview-title" className="results-section__title">
              The headline numbers.
            </h2>
          </div>
          <dl className="res-stats">
            <StatBlock
              label="Messages"
              value={formatInt(overview.totalMessages)}
              note={`${formatDecimal(overview.avgMessagesPerActiveDay, 1)} per active day`}
            />
            <StatBlock
              label="Words"
              value={formatInt(overview.totalWords)}
              note={`${formatDecimal(overview.avgWordsPerMessage, 1)} per message`}
            />
            <StatBlock
              label="Characters"
              value={formatInt(overview.totalCharacters)}
              note={`${formatDecimal(overview.avgCharsPerMessage, 1)} per message`}
            />
            <StatBlock
              label="Est. typing time"
              value={formatMinutesRough(overview.estimatedTypingMinutes)}
              note="At 40 words per minute"
            />
            <StatBlock
              label="Active days"
              value={formatInt(overview.activeDays)}
              note={`${formatPercent(overview.activeDaySharePercent, 1)} of the ${formatInt(overview.spanDays)}-day span`}
            />
            <StatBlock
              label="Participants"
              value={formatInt(overview.participants)}
              note={`${pluralise(meta.selection.participantKeys.length, 'person', 'people')} selected`}
            />
            <StatBlock
              label="Emoji used"
              value={formatInt(overview.totalEmoji)}
              note={`${formatInt(overview.totalStickers)} stickers · ${formatInt(overview.totalReactions)} reactions`}
            />
            <StatBlock
              label="Attachments / links"
              value={`${formatInt(overview.totalAttachments)} / ${formatInt(overview.totalLinks)}`}
              note="Files, images and URLs posted"
            />
          </dl>
          <div className="res-highlights">
            <article className="res-highlight res-highlight--lime">
              <p className="res-highlight__label">Busiest day</p>
              {overview.busiestDay ? (
                <>
                  <p className="res-highlight__big">{formatDateLong(overview.busiestDay.date)}</p>
                  <p className="res-highlight__value">{formatInt(overview.busiestDay.count)} messages</p>
                  {overview.busiestDay.tiedWith.length > 0 && (
                    <p className="res-highlight__note">
                      Tied with {overview.busiestDay.tiedWith.map((d) => formatDateLong(d)).join(', ')}.
                    </p>
                  )}
                </>
              ) : (
                <p>No messages in scope.</p>
              )}
            </article>
            <article className="res-highlight res-highlight--paper">
              <p className="res-highlight__label">Busiest month</p>
              {overview.busiestMonth ? (
                <>
                  <p className="res-highlight__big">{formatMonth(overview.busiestMonth.month)}</p>
                  <p className="res-highlight__value">{formatInt(overview.busiestMonth.count)} messages</p>
                </>
              ) : (
                <p>No messages in scope.</p>
              )}
            </article>
            <article className="res-highlight res-highlight--ink">
              <p className="res-highlight__label">Longest daily streak</p>
              <p className="res-highlight__big">
                {overview.longestActiveStreak.days} {overview.longestActiveStreak.days === 1 ? 'day' : 'days'}
              </p>
              <p className="res-highlight__value">
                {overview.longestActiveStreak.days > 0
                  ? `${formatDateLong(overview.longestActiveStreak.startDate, { year: false })} → ${formatDateLong(overview.longestActiveStreak.endDate, { year: false })}`
                  : 'No consecutive active days'}
              </p>
            </article>
            <article className="res-highlight res-highlight--coral">
              <p className="res-highlight__label">Late-night messages (12–5 AM)</p>
              <p className="res-highlight__big">{formatPercent(overview.lateNightSharePercent, 1)}</p>
              <p className="res-highlight__value">{formatInt(overview.lateNightMessages)} messages</p>
            </article>
          </div>
          {meta.datasetMessages > meta.includedMessages && (
            <p className="res-note">
              <Info size={15} /> Excluded from the analysis: {formatInt(meta.excludedByScope)} messages outside your
              selection, plus system messages, bots and empty events. {formatInt(meta.includedMessages)} of{' '}
              {formatInt(meta.datasetMessages)} messages in the imported file{meta.files.length === 1 ? '' : 's'} were
              analysed.
            </p>
          )}
        </section>

        {/* Timeline ---------------------------------------------------------- */}
        <section id="timeline" className="results-section" aria-labelledby="timeline-title">
          <div className="results-section__head results-section__head--row">
            <div>
              <p className="results-section__kicker">Timeline</p>
              <h2 id="timeline-title" className="results-section__title">
                When the chat caught fire.
              </h2>
            </div>
            <div className="seg-control" role="group" aria-label="Timeline grouping">
              <button type="button" className={timelineMode === 'daily' ? 'is-active' : ''} onClick={() => setTimelineMode('daily')}>
                Daily
              </button>
              <button type="button" className={timelineMode === 'monthly' ? 'is-active' : ''} onClick={() => setTimelineMode('monthly')}>
                Monthly
              </button>
            </div>
          </div>
          <div className="res-panel res-panel--chart">
            <ActivityChart
              key={timelineMode}
              points={timelineMode === 'daily' ? dailyPoints : monthlyPoints}
              caption={
                timelineMode === 'daily'
                  ? `Messages per day from ${formatDateLong(overview.firstDate)} to ${formatDateLong(overview.lastDate)}, including days with zero messages.`
                  : `Messages per month across ${dynamics.monthly.length} ${dynamics.monthly.length === 1 ? 'month' : 'months'}.`
              }
            />
          </div>
          <div className="res-two-col">
            <div className="res-panel">
              <h3 className="res-panel__title">Top days</h3>
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">Date</th>
                    <th scope="col" className="num">
                      Messages
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {topDays.map((d) => (
                    <tr key={d.date}>
                      <td>{formatDateLong(d.date)}</td>
                      <td className="num tnum">{formatInt(d.count)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="res-panel">
              <h3 className="res-panel__title">Top months</h3>
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">Month</th>
                    <th scope="col" className="num">
                      Messages
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {topMonths.map((m) => (
                    <tr key={m.month}>
                      <td>{formatMonth(m.month)}</td>
                      <td className="num tnum">{formatInt(m.count)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* People ------------------------------------------------------------ */}
        <section id="people" className="results-section" aria-labelledby="people-title">
          <div className="results-section__head results-section__head--row">
            <div>
              <p className="results-section__kicker">People</p>
              <h2 id="people-title" className="results-section__title">
                The cast list.
              </h2>
            </div>
            <div className="sort-control">
              <label htmlFor="people-sort" className="field-label">
                Sort by
              </label>
              <select id="people-sort" className="select" value={peopleSort} onChange={(e) => setPeopleSort(e.target.value as PeopleSort)}>
                <option value="messages">Messages (most first)</option>
                <option value="words">Words typed</option>
                <option value="emoji">Emoji used</option>
                <option value="reactions">Reactions received</option>
                <option value="late">Late-night share</option>
                <option value="name">Name (A–Z)</option>
              </select>
            </div>
          </div>

          <div className="res-panel res-panel--flush res-table-wrap">
            <table className="data-table data-table--people">
              <thead>
                <tr>
                  <th scope="col">#</th>
                  <th scope="col">Participant</th>
                  <th scope="col" className="num">Messages</th>
                  <th scope="col" className="num">Share</th>
                  <th scope="col" className="num">Words / msg</th>
                  <th scope="col" className="num">Active days</th>
                  <th scope="col">Peak hour</th>
                  <th scope="col" className="num">Emoji</th>
                  <th scope="col" className="num">Reactions</th>
                  <th scope="col" className="num">Late-night</th>
                  <th scope="col" className="num">Median reply</th>
                  <th scope="col" className="num">Calls</th>
                </tr>
              </thead>
              <tbody>
                {sortedPeople.map((p) => (
                  <tr key={p.key}>
                    <td className="muted tnum">{String(p.rank + 1).padStart(2, '0')}</td>
                    <th scope="row">
                      <span className="person-cell">
                        <span
                          className="person-cell__swatch"
                          style={{ background: PERSON_COLORS[p.colorIndex % PERSON_COLORS.length] }}
                          aria-hidden="true"
                        />
                        {p.name}
                      </span>
                    </th>
                    <td className="num tnum">{formatInt(p.messages)}</td>
                    <td className="num tnum">{formatPercent(p.sharePercent, 1)}</td>
                    <td className="num tnum">{formatDecimal(p.avgWordsPerMessage, 1)}</td>
                    <td className="num tnum">{formatInt(p.activeDays)}</td>
                    <td>{p.mostActiveHour !== null ? formatHour(p.mostActiveHour) : '—'}</td>
                    <td className="num tnum">{formatInt(p.emoji.total)}</td>
                    <td className="num tnum">{formatInt(p.reactionsReceived)}</td>
                    <td className="num tnum">{formatPercent(p.lateNightSharePercent, 1)}</td>
                    <td className="num tnum">{p.response.medianMs !== null ? formatDuration(p.response.medianMs) : '—'}</td>
                    <td className="num tnum">
                      {p.callsStarted > 0
                        ? `${formatInt(p.callsStarted)} · ${p.callMs > 0 ? formatDurationRough(p.callMs) : '—'}`
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="people-cards">
            {sortedPeople.map((p) => (
              <article key={p.key} className="people-card">
                <header className="people-card__head">
                  <span
                    className="person-cell__swatch"
                    style={{ background: PERSON_COLORS[p.colorIndex % PERSON_COLORS.length] }}
                    aria-hidden="true"
                  />
                  <h3 className="people-card__name">{p.name}</h3>
                  <span className="people-card__msgs">
                    {formatInt(p.messages)} msgs · {formatPercent(p.sharePercent, 1)}
                  </span>
                </header>
                <dl className="people-card__facts">
                  <div>
                    <dt>Top words</dt>
                    <dd>{p.topWords.slice(0, 4).map((w) => `${w.word} (${w.count})`).join(' · ') || '—'}</dd>
                  </div>
                  <div>
                    <dt>Top phrase</dt>
                    <dd>{p.topPhrases[0] ? `“${p.topPhrases[0].phrase}” ×${p.topPhrases[0].count}` : '—'}</dd>
                  </div>
                  <div>
                    <dt>Initiated</dt>
                    <dd>{formatInt(p.initiations)} bursts ({formatPercent(p.initiationSharePercent, 0)})</dd>
                  </div>
                  <div>
                    <dt>Calls started</dt>
                    <dd>
                      {p.callsStarted > 0
                        ? `${formatInt(p.callsStarted)} ${p.callsStarted === 1 ? 'call' : 'calls'} · ${p.callMs > 0 ? formatDurationRough(p.callMs) : 'duration unknown'}`
                        : 'None'}
                    </dd>
                  </div>
                  <div>
                    <dt>Emoji style</dt>
                    <dd>
                      {p.emoji.top.slice(0, 4).map((e) => (e.custom ? `:${e.emoji}:` : e.emoji)).join(' ') || 'None'} ·{' '}
                      {formatDecimal(p.emoji.perMessage, 2)}/msg
                    </dd>
                  </div>
                  <div>
                    <dt>Quirk watch</dt>
                    <dd>
                      {formatInt(p.actuallyCount)} “actually” · {formatInt(p.broCount)} “bro” · {formatInt(p.shoutyMessages)} shouty
                    </dd>
                  </div>
                </dl>
              </article>
            ))}
          </div>
        </section>

        {/* Calls ------------------------------------------------------------- */}
        <section id="calls" className="results-section" aria-labelledby="calls-title">
          <div className="results-section__head">
            <p className="results-section__kicker">Voice calls</p>
            <h2 id="calls-title" className="results-section__title">
              Time spent on call.
            </h2>
            <p className="results-section__lede">
              DiscordChatExporter records voice calls in JSON and HTML exports. Calls never count as typed messages,
              and time is only added when the export includes a readable call length.
            </p>
          </div>

          {overview.callCount === 0 ? (
            <div className="res-empty">
              <h3>No voice calls in this export.</h3>
              <p>
                Either nobody called, or this format doesn’t carry call events. TXT and CSV exports never include
                call lengths — re-export the chat as JSON to see call time here.
              </p>
            </div>
          ) : (
            <>
              <div className="call-hero">
                <article className="call-hero__card call-hero__card--ink">
                  <p className="call-hero__label">Total call time</p>
                  <p className="call-hero__big">
                    {callTimeKnown ? formatDurationRough(overview.totalCallMs) : 'Not recorded'}
                  </p>
                  <p className="call-hero__note">
                    {callTimeKnown
                      ? `${formatInt(overview.callCount)} ${overview.callCount === 1 ? 'call' : 'calls'} in scope`
                      : `${formatInt(overview.callCount)} ${overview.callCount === 1 ? 'call was' : 'calls were'} found, but without readable lengths`}
                  </p>
                </article>
                <article className="call-hero__card call-hero__card--lav">
                  <p className="call-hero__label">Calls started</p>
                  <p className="call-hero__big">{formatInt(overview.callCount)}</p>
                  <p className="call-hero__note">
                    {(() => {
                      const starters = participants.filter((p) => p.callsStarted > 0).length;
                      const people = participants.length === 1 ? 'person' : 'people';
                      return starters === participants.length
                        ? `All ${formatInt(participants.length)} ${people} started at least one call`
                        : `${starters} of ${formatInt(participants.length)} ${people} started at least one call`;
                    })()}
                  </p>
                </article>
                <article className="call-hero__card call-hero__card--lime">
                  <p className="call-hero__label">Longest call</p>
                  {overview.longestCall ? (
                    <>
                      <p className="call-hero__big">{formatDurationRough(overview.longestCall.durationMs)}</p>
                      <p className="call-hero__note">
                        Started by <strong>{overview.longestCall.starterName}</strong> ·{' '}
                        {formatTimestamp(overview.longestCall.timestamp, meta.timezone, { year: false })}
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="call-hero__big">—</p>
                      <p className="call-hero__note">No call had a readable length.</p>
                    </>
                  )}
                </article>
              </div>

              <div className="res-two-col call-grid">
                <div className="res-panel">
                  <h3 className="res-panel__title">Who starts the calls</h3>
                  <p className="res-panel__sub">Calls started and total time on calls, by starter.</p>
                  {callRanking.length > 0 ? (
                    <ol className="call-rank">
                      {callRanking.map((p, i) => {
                        const topMs = callRanking[0]?.callMs || 1;
                        const width = p.callMs > 0 ? Math.max(4, (p.callMs / topMs) * 100) : 0;
                        return (
                          <li key={p.key}>
                            <span className="call-rank__n tnum">{String(i + 1).padStart(2, '0')}</span>
                            <span className="call-rank__name">
                              <i style={{ background: PERSON_COLORS[p.colorIndex % PERSON_COLORS.length] }} aria-hidden="true" />
                              {p.name}
                            </span>
                            <span className="call-rank__track" aria-hidden="true">
                              <span style={{ width: `${width}%` }} />
                            </span>
                            <span className="call-rank__val tnum">
                              {formatInt(p.callsStarted)} {p.callsStarted === 1 ? 'call' : 'calls'}
                              {p.callMs > 0 ? ` · ${formatDurationRough(p.callMs)}` : ''}
                            </span>
                          </li>
                        );
                      })}
                    </ol>
                  ) : (
                    <p className="res-panel__empty">The export doesn’t say who started each call.</p>
                  )}
                </div>

                <div className="res-panel">
                  <h3 className="res-panel__title">Calls through the year</h3>
                  <p className="res-panel__sub">
                    {callTimeKnown ? 'Time on calls each month.' : 'Number of calls each month.'}
                  </p>
                  {callMonths.length > 0 ? (
                    <div
                      className="call-months"
                      role="img"
                      aria-label={`Calls by month. Peak: ${formatMonth(callMonths.reduce((a, b) => ((b.durationMs || b.count) > (a.durationMs || a.count) ? b : a)).month)}.`}
                    >
                      {callMonths.map((m, i) => {
                        const metric = m.durationMs > 0 ? m.durationMs : m.count;
                        const [monthLabel, monthYear] = formatMonthShort(m.month).split(' ’');
                        return (
                          <div
                            key={m.month}
                            className="call-months__col"
                            title={`${formatMonth(m.month)}: ${m.count} ${m.count === 1 ? 'call' : 'calls'}${m.durationMs > 0 ? ` · ${formatDurationRough(m.durationMs)}` : ''}`}
                          >
                            <span className="call-months__val tnum">
                              {m.durationMs > 0 ? formatCallChartValue(m.durationMs) : m.count}
                            </span>
                            <span className="call-months__track">
                              <motion.span
                                className="call-months__bar"
                                initial={{ height: 0 }}
                                animate={{ height: `${Math.max(4, (metric / callMonthMax) * 100)}%` }}
                                transition={{ duration: 0.6, delay: 0.05 + Math.min(i * 0.03, 0.6), ease: [0.22, 1, 0.36, 1] }}
                              />
                            </span>
                            <span className="call-months__label">
                              {monthLabel}
                              {monthYear && <span className="call-months__year"> ’{monthYear}</span>}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="res-panel__empty">No calls were dated inside the selected window.</p>
                  )}
                </div>
              </div>
            </>
          )}
        </section>

        {/* Words & emoji ----------------------------------------------------- */}
        <section id="words" className="results-section" aria-labelledby="words-title">
          <div className="results-section__head">
            <p className="results-section__kicker">Words &amp; emoji</p>
            <h2 id="words-title" className="results-section__title">
              The vocabulary report.
            </h2>
          </div>
          <div className="words-results-grid">
            <div className="res-panel">
              <h3 className="res-panel__title">Top words</h3>
              <p className="res-panel__sub">Lowercased, stop-words removed. Counts include repeated use within a message.</p>
              {dynamics.topWords.length > 0 ? (
                <ol className="rank-list">
                  {dynamics.topWords.map((w, i) => {
                    const max = dynamics.topWords[0]?.count ?? 1;
                    return (
                      <li key={w.word}>
                        <span className="rank-list__rank tnum">{String(i + 1).padStart(2, '0')}</span>
                        <span className="rank-list__label">{w.word}</span>
                        <span className="rank-list__bar" aria-hidden="true">
                          <span style={{ width: `${(w.count / max) * 100}%` }} />
                        </span>
                        <span className="rank-list__value tnum">{formatInt(w.count)}</span>
                      </li>
                    );
                  })}
                </ol>
              ) : (
                <p className="res-panel__empty">Not enough words in scope to rank.</p>
              )}
            </div>
            <div className="res-panel">
              <h3 className="res-panel__title">Phrases &amp; topics</h3>
              <p className="res-panel__sub">Repeated 2–3 word phrases that contain at least one content word.</p>
              {dynamics.topPhrases.length > 0 ? (
                <ol className="rank-list">
                  {dynamics.topPhrases.map((p, i) => {
                    const max = dynamics.topPhrases[0]?.count ?? 1;
                    return (
                      <li key={p.phrase}>
                        <span className="rank-list__rank tnum">{String(i + 1).padStart(2, '0')}</span>
                        <span className="rank-list__label">“{p.phrase}”</span>
                        <span className="rank-list__bar" aria-hidden="true">
                          <span style={{ width: `${(p.count / max) * 100}%` }} />
                        </span>
                        <span className="rank-list__value tnum">{formatInt(p.count)}</span>
                      </li>
                    );
                  })}
                </ol>
              ) : (
                <p className="res-panel__empty">No phrase repeated three or more times.</p>
              )}
              <h3 className="res-panel__title res-panel__title--second">Recurring topics</h3>
              <p className="res-panel__sub">Content words that show up across the most separate messages.</p>
              {dynamics.topics.length > 0 ? (
                <ul className="topic-list">
                  {dynamics.topics.map((t, i) => (
                    <li key={t.word}>
                      <span className="tnum">{String(i + 1).padStart(2, '0')}</span>
                      <strong>{t.word}</strong>
                      <span className="muted tnum">{formatInt(t.messageCount)} msgs</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="res-panel__empty">No topic appears in enough messages to count.</p>
              )}
            </div>
            <div className="res-panel res-panel--lav">
              <h3 className="res-panel__title">Emoji leaderboard</h3>
              <p className="res-panel__sub">
                {formatInt(overview.totalEmoji)} emoji across {formatInt(overview.totalMessages)} messages.
              </p>
              {dynamics.topEmoji.length > 0 ? (
                <ol className="emoji-rank">
                  {dynamics.topEmoji.map((e, i) => (
                    <li key={`${e.emoji}:${e.custom}`}>
                      <span className="tnum emoji-rank__n">{String(i + 1).padStart(2, '0')}</span>
                      <span className={`emoji-rank__glyph${e.custom ? ' is-custom' : ''}`}>
                        {e.custom ? (e.emoji.startsWith(':') ? e.emoji : `:${e.emoji}:`) : e.emoji}
                      </span>
                      <span className="emoji-rank__bar" aria-hidden="true">
                        <span style={{ width: `${(e.count / (dynamics.topEmoji[0]?.count ?? 1)) * 100}%` }} />
                      </span>
                      <span className="tnum emoji-rank__count">{formatInt(e.count)}</span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="res-panel__empty">No emoji used in scope.</p>
              )}
              <p className="res-panel__foot">
                Other media: {formatInt(overview.totalAttachments)} attachments ({formatInt(overview.totalStickers)} stickers) ·{' '}
                {formatInt(overview.totalLinks)} links
              </p>
            </div>
          </div>
        </section>

        {/* Clock ------------------------------------------------------------- */}
        <section id="clock" className="results-section" aria-labelledby="clock-title">
          <div className="results-section__head">
            <p className="results-section__kicker">Clock</p>
            <h2 id="clock-title" className="results-section__title">
              Everyone’s sleep schedule, exposed.
            </h2>
          </div>
          <div className="clock-results-grid">
            <div className="res-panel res-panel--ink">
              <h3 className="res-panel__title">Messages by hour ({meta.timezone.replace(/_/g, ' ')})</h3>
              <div className="hbar-chart" role="img" aria-label={`Messages by hour. Busiest hour is ${formatHour(dynamics.busiestHour)}.`}>
                {dynamics.hourCounts.map((count, hour) => (
                  <div
                    key={hour}
                    className={`hbar-chart__col${hour === dynamics.busiestHour ? ' is-peak' : ''}${hour >= 22 || hour <= 5 ? ' is-night' : ''}`}
                    title={`${formatHour(hour)}: ${count} messages`}
                  >
                    <span className="hbar-chart__val">{count > 0 ? formatCompact(count) : ''}</span>
                    <span className="hbar-chart__bar" style={{ height: `${Math.max(count > 0 ? 3 : 0, (count / hourMax) * 100)}%` }} />
                    <span className="hbar-chart__tick">
                      {hour % 3 === 0 ? (hour === 0 ? '12a' : hour === 12 ? '12p' : hour < 12 ? `${hour}a` : `${hour - 12}p`) : ''}
                    </span>
                  </div>
                ))}
              </div>
              <p className="res-panel__foot res-panel__foot--dark">
                Peak hour: <strong>{formatHour(dynamics.busiestHour)}</strong> · {formatInt(dynamics.hourCounts[dynamics.busiestHour] ?? 0)} messages.
                Night hours 10 PM–5 AM are lavender; the peak is coral.
              </p>
            </div>
            <div className="clock-side">
              <div className="res-panel">
                <h3 className="res-panel__title">Messages by weekday</h3>
                <ul className="weekday-list">
                  {WEEKDAYS_SHORT.map((day, i) => (
                    <li key={day} className={i === dynamics.busiestWeekday ? 'is-peak' : ''}>
                      <span>{day}</span>
                      <span className="weekday-list__track">
                        <span style={{ width: `${((dynamics.weekdayCounts[i] ?? 0) / weekdayMax) * 100}%` }} />
                      </span>
                      <span className="tnum">{formatInt(dynamics.weekdayCounts[i] ?? 0)}</span>
                    </li>
                  ))}
                </ul>
                <p className="res-panel__foot">
                  Busiest weekday: <strong>{['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][dynamics.busiestWeekday]}</strong>.
                </p>
              </div>
              <div className="res-panel">
                <h3 className="res-panel__title">Who’s awake at 3 AM?</h3>
                <ul className="night-list">
                  {[...participants]
                    .sort((a, b) => b.nightShiftMessages - a.nightShiftMessages)
                    .slice(0, 5)
                    .map((p) => (
                      <li key={p.key}>
                        <span className="night-list__name">{p.name}</span>
                        <span className="night-list__meta">
                          {formatInt(p.nightShiftMessages)} night · {formatInt(p.lateNightMessages)} post-midnight · {formatInt(p.earlyBirdMessages)} before 9 AM
                        </span>
                      </li>
                    ))}
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* Sessions ---------------------------------------------------------- */}
        <section id="sessions" className="results-section" aria-labelledby="sessions-title">
          <div className="results-section__head">
            <p className="results-section__kicker">Sessions, streaks &amp; replies</p>
            <h2 id="sessions-title" className="results-section__title">
              How a conversation breathes.
            </h2>
          </div>
          <dl className="res-stats res-stats--four">
            <StatBlock label="Sessions" value={formatInt(dynamics.sessions.count)} note="A session ends after 45 minutes of silence" />
            <StatBlock
              label="Avg messages / session"
              value={formatDecimal(dynamics.sessions.avgMessagesPerSession, 1)}
              note={`${formatInt(dynamics.initiations.bursts)} bursts (new after a 2-hour gap)`}
            />
            <StatBlock
              label="Avg session length"
              value={dynamics.sessions.count > 0 ? formatDurationRough(dynamics.sessions.avgDurationMs) : '—'}
              note={dynamics.sessions.count > 0 ? `Median ${formatDurationRough(dynamics.sessions.medianDurationMs)}` : undefined}
            />
            <StatBlock
              label="Longest silence"
              value={dynamics.longestSilence ? formatDurationRough(dynamics.longestSilence.gapMs) : '—'}
              note={dynamics.longestSilence ? `${dynamics.longestSilence.beforeName} → ${dynamics.longestSilence.afterName}` : 'Only one message in scope'}
            />
          </dl>

          <div className="res-two-col sessions-grid-results">
            <div className="res-panel">
              <h3 className="res-panel__title">Longest sessions</h3>
              {dynamics.sessions.topSessions.length > 0 ? (
                <div className="res-table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th scope="col">Started ({meta.timezone.replace(/_/g, ' ')})</th>
                        <th scope="col" className="num">Length</th>
                        <th scope="col" className="num">Messages</th>
                        <th scope="col">Opened by</th>
                        <th scope="col">Most active</th>
                      </tr>
                    </thead>
                    <tbody>
                      {dynamics.sessions.topSessions.map((s, i) => (
                        <tr key={`${s.start}:${i}`}>
                          <td>{formatTimestamp(s.start, meta.timezone, { year: false })}</td>
                          <td className="num tnum">{formatDuration(s.durationMs)}</td>
                          <td className="num tnum">{formatInt(s.messages)}</td>
                          <td>{s.initiatorName}</td>
                          <td>{s.dominantName}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="res-panel__empty">No sessions recorded.</p>
              )}
            </div>
            <div className="res-panel">
              <h3 className="res-panel__title">Reply speed</h3>
              <p className="res-panel__sub">
                Time from someone else posting to this person replying, counted within {dynamics.responses.windowHours} hours.
                A “prompt” opens whenever someone posts while this person has no reply pending; replying settles it.
              </p>
              {topResponses.length > 0 ? (
                <div className="res-table-wrap">
                  <table className="data-table data-table--compact">
                    <thead>
                      <tr>
                        <th scope="col">Participant</th>
                        <th scope="col" className="num">Median reply</th>
                        <th scope="col" className="num">Prompts answered</th>
                        <th scope="col" className="num">Response rate</th>
                      </tr>
                    </thead>
                    <tbody>
                      {topResponses.map((p) => (
                        <tr key={p.key}>
                          <th scope="row">{p.name}</th>
                          <td className="num tnum">{p.response.medianMs !== null ? formatDuration(p.response.medianMs) : '—'}</td>
                          <td className="num tnum">
                            {formatInt(p.response.responses)} / {formatInt(p.response.prompts)}
                          </td>
                          <td className="num tnum">{formatPercent(p.response.responseRatePercent, 0)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="res-panel__empty">Not enough back-and-forth to measure reply times.</p>
              )}
              <p className="res-panel__foot">
                <Lock size={13} /> Reply-time awards are marked sensitive and hidden from share cards when you enable
                “Hide sensitive stats”. Full definitions are in the <a className="link" href="#method">method notes</a>.
              </p>
            </div>
          </div>

          <div className="res-panel res-panel--flush res-table-wrap streak-panel">
            <h3 className="res-panel__title res-panel__title--pad">Per-participant streaks &amp; absences</h3>
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Participant</th>
                  <th scope="col" className="num">Active days</th>
                  <th scope="col" className="num">Best message streak</th>
                  <th scope="col" className="num">Bursts initiated</th>
                  <th scope="col">Own busiest day</th>
                  <th scope="col">Longest personal gap</th>
                </tr>
              </thead>
              <tbody>
                {sortedPeople.map((p) => (
                  <tr key={p.key}>
                    <th scope="row">{p.name}</th>
                    <td className="num tnum">{formatInt(p.activeDays)}</td>
                    <td className="num tnum">{formatInt(p.longestMessageStreak)}</td>
                    <td className="num tnum">
                      {formatInt(p.initiations)} <span className="muted">({formatPercent(p.initiationSharePercent, 0)})</span>
                    </td>
                    <td>{p.busiestDay ? `${formatDateLong(p.busiestDay.date, { year: false })} · ${formatInt(p.busiestDay.count)} msgs` : '—'}</td>
                    <td>
                      {p.longestGap
                        ? `${formatDurationRough(p.longestGap.gapMs)} (${formatTimestamp(p.longestGap.beforeTimestamp, meta.timezone, { year: false, time: false })} → ${formatTimestamp(p.longestGap.afterTimestamp, meta.timezone, { year: false, time: false })})`
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Awards ------------------------------------------------------------ */}
        <section id="awards" className="results-section" aria-labelledby="awards-results-title">
          <div className="results-section__head">
            <p className="results-section__kicker">Awards</p>
            <h2 id="awards-results-title" className="results-section__title">
              All forty trophies.
            </h2>
            <p className="results-section__lede">
              {awards.awardedCount} awarded, {awards.skippedCount} skipped for insufficient evidence. Highest metric wins,
              ties share the award, and skipped awards tell you why.
            </p>
          </div>

          <div className="award-filters">
            <div className="award-filters__group" role="group" aria-label="Filter by category">
              {CATEGORY_FILTERS.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  className={`filter-chip${category === c.key ? ' is-active' : ''}`}
                  onClick={() => setCategory(c.key)}
                  aria-pressed={category === c.key}
                >
                  {c.label}
                </button>
              ))}
            </div>
            <div className="seg-control" role="group" aria-label="Filter by status">
              {(['all', 'awarded', 'skipped'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  className={status === s ? 'is-active' : ''}
                  onClick={() => setStatus(s)}
                  aria-pressed={status === s}
                >
                  {s === 'all' ? 'All' : s === 'awarded' ? `Awarded (${awards.awardedCount})` : `Skipped (${awards.skippedCount})`}
                </button>
              ))}
            </div>
          </div>
          <p className="award-count" role="status">
            Showing {filteredAwards.length} of {awards.results.length} awards
            {category !== 'all' ? ` in ${awardCategoryLabel(category)}` : ''}.
          </p>

          {filteredAwards.length > 0 ? (
            <ul className="explorer-awards">
              {filteredAwards.map((a) => (
                <AwardExplorerCard key={a.id} award={a} />
              ))}
            </ul>
          ) : (
            <div className="empty-inline">
              <Trophy size={28} />
              <p>No awards match those filters. Try a different category or show skipped awards.</p>
            </div>
          )}
        </section>

        {/* Method ------------------------------------------------------------ */}
        <section id="method" className="results-section results-section--last" aria-labelledby="method-title">
          <div className="results-section__head">
            <p className="results-section__kicker">Method</p>
            <h2 id="method-title" className="results-section__title">
              How these numbers were made.
            </h2>
          </div>
          <div className="method-grid">
            <div className="res-panel">
              <h3 className="res-panel__title">Scope &amp; exclusions</h3>
              <ul className="tick-list">
                <li>Only messages from the selected participants and local dates were analysed.</li>
                <li>System events, bot messages and empty/unsupported message types were excluded before counting.</li>
                <li>Duplicate messages across files were removed by Discord message ID, or by a content fingerprint when no ID existed.</li>
                <li>Local hours, weekdays, dates and streaks use <strong>{meta.timezone.replace(/_/g, ' ')}</strong>; day boundaries are local midnight.</li>
                <li>Voice calls count as calls and call time, never as typed messages. Calls without a readable end time count without adding hours.</li>
              </ul>
            </div>
            <div className="res-panel">
              <h3 className="res-panel__title">Thresholds</h3>
              <dl className="threshold-list">
                <div>
                  <dt>Session gap</dt>
                  <dd>{meta.thresholds.sessionGapMinutes} minutes</dd>
                </div>
                <div>
                  <dt>New burst gap</dt>
                  <dd>{meta.thresholds.initiationGapMinutes} minutes</dd>
                </div>
                <div>
                  <dt>Reply window</dt>
                  <dd>{meta.thresholds.responseWindowHours} hours</dd>
                </div>
                <div>
                  <dt>Late night</dt>
                  <dd>
                    {meta.thresholds.nightStartHour}:00–{meta.thresholds.nightEndHour - 1}:59
                  </dd>
                </div>
                <div>
                  <dt>Extended night</dt>
                  <dd>
                    {meta.thresholds.extendedNightStartHour}:00–{meta.thresholds.extendedNightEndHour - 1}:59
                  </dd>
                </div>
                <div>
                  <dt>Early bird</dt>
                  <dd>
                    {meta.thresholds.earlyBirdStartHour}:00–{meta.thresholds.earlyBirdEndHour - 1}:59
                  </dd>
                </div>
                <div>
                  <dt>Typing speed estimate</dt>
                  <dd>{meta.thresholds.typingWordsPerMinute} wpm</dd>
                </div>
              </dl>
              <p className="res-panel__foot">
                Full rules and edge cases live in the <Link className="link" to="/help#methods">Help page</Link> and in the open-source repository.
              </p>
            </div>
            <div className="res-panel">
              <h3 className="res-panel__title">Imported files</h3>
              <ul className="file-list-results">
                {meta.files.map((f, i) => (
                  <li key={`${f.name}:${i}`}>
                    <span className="file-list-results__fmt">{f.format.toUpperCase()}</span>
                    <span className="file-list-results__name">{f.name}</span>
                    <span className="muted tnum">{formatInt(f.keptMessages)} kept</span>
                  </li>
                ))}
              </ul>
              {meta.demo && (
                <p className="res-panel__foot">
                  This recap uses the built-in fictional demo chat. Every name, message and number in it was invented
                  for Yap Wrapped.
                </p>
              )}
            </div>
          </div>
          <div className="results-cta">
            <div>
              <h3 className="results-cta__title">Turn this into a card for the group chat.</h3>
              <p className="results-cta__sub">Square, story or landscape — with anonymised names if you want.</p>
            </div>
            <div className="results-cta__actions">
              <Link to="/share" className="btn btn--primary btn--lg">
                <Spark size={18} /> Open share cards
              </Link>
              <Link to="/import" className="btn btn--lg">
                Adjust scope
              </Link>
            </div>
          </div>
          <p className="results-generated">
            Analysis generated {formatTimestamp(meta.generatedAt, meta.timezone)} · local calendar.
          </p>
        </section>
      </div>
    </div>
  );
}

export function ResultsPage() {
  const { analysis } = useApp();
  if (!analysis) return <AnalysisGate feature="The results explorer" />;
  return <ResultsView analysis={analysis} />;
}
