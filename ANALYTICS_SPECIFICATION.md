# Analytics Specification

This document is the human-readable contract for every number Yap Wrapped reports. The implementation lives in `src/analytics/`, thresholds in `src/analytics/constants.ts`, and awards in `src/awards/`. When this document and the code disagree, the code wins — update this file with the change.

## 1. Principles

- **Deterministic.** The same dataset, scope and timezone always produce identical output. No randomness, no wall-clock reads, no locale-dependent formatting. Demo commentary variation uses a deterministic hash of the award, winner and input (`pick(seed, options)`).
- **Arithmetic, not inference.** No LLMs, no sentiment analysis, no semantic topics. "Topics" are frequent content words counted by message.
- **Honest gaps.** Missing metadata stays `null` / empty; the app never invents reactions, replies, attachments or call durations. Awards that lack evidence are skipped with a reason.
- **Local calendar.** Hours, weekdays, dates, streaks, sessions and "busiest" labels are computed in the user-selected IANA timezone using `Intl.DateTimeFormat`. Default is the browser's zone. Invalid timezone names fall back to UTC. Day boundaries are local midnight; months are local calendar months.
- **Messages vs calls.** Voice calls are separate events, never counted as messages.
- **Raw precision.** Metrics are kept at full floating-point precision and formatted only at the edge. Award comparison values are rounded to four decimals (`Math.round(v * 10000) / 10000`) so float dust cannot split a tie.

## 2. Inputs, exclusions and scope

### 2.1 Parsing and normalisation (import layer)

1. Files are validated first: supported extensions (`json`, `html`, `htm`, `txt`, `csv`), non-empty, ≤ 100 MiB each, ≤ 200 MiB total, ≤ 24 files, and ≤ 200,000 parsed messages.
2. Each file is parsed to `NormalizedMessage[]`:
   - `default`, `reply`, `call`, `system`, `bot`, `other`.
   - Author key = `id:<authorId>` when the export has an author id, otherwise `name:<folded display name>` (trim, collapse whitespace, lowercase).
   - Display name = most frequent author name spelling in scope (ties: first encountered).
   - Content is plain text (markdown-ish), never HTML. Imported HTML is read by the inert `htmlLite` parser; scripts/styles/head/svg are skipped and no resource is loaded.
   - Timestamps are UTC epoch ms. Text timestamps without an explicit offset are treated as UTC (matching DiscordChatExporter HTML/TXT), never guessed.
3. Files are merged, deduplicated by `dedupeKey` (Discord message id or content fingerprint for id-less exports), and sorted by timestamp (ties preserve input order). Dataset stats keep user, system, bot, other and call counts separately.

### 2.2 Selection for analytics

`analyzeConversation` runs Pass 0 in this order:

1. Messages sorted by `(timestamp, original index)`.
2. **Call events** (`type === 'call'`): kept as calls when the starter's author key is in the selected participant set and the call's local date is inside the selected date range. Each call counts even when its duration is unknown (duration treated as `0` ms for totals; still included in call count). Calls never enter the message slice.
3. **Excluded message types** (`system`, `bot`, `other`): skipped for all message analytics, regardless of participant/date filters. Counted in `overview.excluded` (`system`, `bot`, `other`).
4. **User messages** (`default`, `reply`): included only if the author key is in `scope.participantKeys` and the local date (`YYYY-MM-DD` in selected timezone) satisfies `dateFrom ≤ date ≤ dateTo` (either bound may be `null`). Excluded messages are counted in `overview.excluded.outsideScope`.
5. `overview.spanDays` = `last local day index − first local day index + 1` of included messages. An empty selection yields zeroed overview values, no participants and skipped awards.

## 3. Core message metrics

Computed per message and aggregated globally and per participant.

| Metric | Definition |
| --- | --- |
| Messages | Count of included user messages. Per-participant `messages`; `sharePercent = messages / totalMessages × 100`. |
| Words | Token count after cleaning: remove markdown links, bare URLs, `<@mentions>`, `@everyone/@here`, code fences and markdown punctuation (`` ` * _ ~ \| > # ``); fold typographic apostrophes; lowercase; split on non-word boundaries. Apostrophes inside words are kept. Emoji/custom shortcodes are not words. |
| Characters | Unicode code points of the trimmed message content (`countCodePoints`). |
| Links | Markdown links plus bare `http(s)` URLs outside markdown links (one count per link/URL). |
| Attachments / images / stickers | Attachment entries from the export (images where kind = image), sticker entries. Image attachments are a subset of attachments. |
| Reactions received | Sum of reaction counts on messages authored by the participant. |
| Edited messages | Messages flagged edited by the export. |
| Questions | Message contains `?` or `？` outside markdown/bare links (counted once per message). |
| Emoji | Unicode emoji graphemes (via `Intl.Segmenter`; fallback regex covers regional indicators, keycaps and ZWJ sequences) plus custom emoji shortcodes (`:name:` after normalisation). Total = Unicode + custom. |
| Active days | Number of distinct local calendar dates on which the participant sent at least one included message. |
| Messages per active day | `messages / activeDays`. |
| Longest message | Largest character count; ties resolve to the earliest timestamp. |
| Busiest day (participant) | Own day with the most messages; ties resolve to the earliest date. |
| Avg words/chars per message | Totals divided by message count. |

### Group overview extras

| Metric | Definition |
| --- | --- |
| Participants | Number of distinct authors in the included slice, ordered by messages descending, then display name, then author key. `rank` is 0-based; `colorIndex = rank`. |
| Active days | Distinct local dates in included slice. |
| Active day share | `activeDays / spanDays × 100`. |
| Avg messages per active day | `totalMessages / activeDays`. |
| Busiest day | Local date with the most messages; ties listed in `tiedWith` (all dates sharing the max; primary is earliest). |
| Busiest month | Local `YYYY-MM` with the most messages; ties resolve to earliest month. |
| Longest active streak | Longest run of consecutive local calendar days with at least one included message; returns day count and start/end dates. |
| Estimated typing time | `totalWords / 40` minutes. A rough estimate only; excludes reading, thinking, deleting and lurking. |

## 4. Time windows and buckets

All local time in the selected timezone. `weekday` is Monday = 0 … Sunday = 6.

| Window | Hours (local) | Constant / notes |
| --- | --- | --- |
| Hour buckets | 0–23 | `hourCounts[hour]` |
| Weekday buckets | Mon–Sun | `weekdayCounts[weekday]` |
| Late night | 00:00–04:59 | `nightStartHour=0`, `nightEndHour=5` |
| Night shift (extended night) | 22:00–05:59 | `extendedNightStartHour=22`, `extendedNightEndHour=6` (hour ≥ 22 or < 6) |
| Early bird | 05:00–08:59 | `earlyBirdStartHour=5`, `earlyBirdEndHour=9` |
| Lunch | 12:00–13:59 | `lunchStartHour=12`, `lunchEndHour=14` |
| Weekend | Sat–Sun | `weekendWeekdays = [5, 6]` |

Most active hour / weekday: argmax, ties resolve to the earliest index. `null` for a participant if all zero. Share metrics for these windows are **shares of the participant's own messages** (`n / ownMessages × 100`), not shares of the whole group, except group-level `lateNightSharePercent` which divides by group total.

## 5. Timeline dynamics (pass 2, chronological over included messages)

Constants from `ANALYTICS_PARAMS`.

| Metric | Rule |
| --- | --- |
| Session | Maximal consecutive run where each gap between messages is **≤ 45 minutes** (a new session starts when gap > 45 min). Single-message sessions allowed. |
| Session summary | Start, end, duration (`end − start`), message count, distinct contributors, dominant author (most messages; ties by first appearance/order), initiator (first author). |
| Session aggregates | Count, average messages/session, average duration, median duration, longest + top 3 sessions. `sessionEndings` per participant = number of sessions where they sent the final message. |
| Conversation burst / initiation | A burst starts at the first message and whenever the gap since the previous included message is **≥ 120 minutes**. The author of the first message in a burst gets one initiation. `initiationSharePercent = initiations / totalBursts × 100`. |
| Consecutive-message streak | Longest run in a row where the same author sends consecutive messages with no other author between. |
| Longest silence (group) | Largest gap between any two consecutive included messages, with before/after names and timestamps. |
| Longest gap (participant) | Largest gap between consecutive messages from that participant. |
| Response opportunity | When a participant has no pending prompt and a different participant sends an included message, that message's timestamp becomes their `pendingSince` and increments `prompts` (one prompt per participant per unanswered message). Further messages from others while a prompt is already pending do not replace it. The participant's next included message records the delay as a response if it is ≤ 12 hours, then clears the prompt either way. A participant's own consecutive messages never create a prompt for themselves. |
| Response stats | `prompts`, `responses`, `responseRatePercent = responses / prompts × 100`, `medianMs` and `meanMs` over answered delays (only delays within the 12-hour window are recorded). `medianMs`/`meanMs` are `null` when there are no responses. |
| Calls by month | Call count and total duration grouped by the call's local `YYYY-MM`, sorted ascending. Empty array when no call events exist. |

## 6. Words, phrases, topics and style

### Lexical

- **Stopwords**: English function words plus common chat contractions (`im`, `dont`, `cant`, `wont`, etc.) in `src/lib/text.ts`. Internet slang is deliberately retained (e.g. `bro`, `actually`).
- **Content word**: ≥ 2 letters, not numeric-only, not a stopword.
- **Word count / top words**: every token (including stopwords) counts toward `totalWords`, average words per message and typing time. Top-word maps (`participants[].topWords` top 10; `dynamics.topWords` top 12) are built from **content words only**, sorted by count descending then alphabetically, minimum count 1.
- **Phrases**: within each message, all 2-grams and 3-grams that contain at least one content word. Phrases are counted per occurrence. Tokens beyond the first 400 in a single message are ignored for phrase extraction. Per-participant top 5 phrases with minimum count 2; group top 6 with minimum count 2. Tie-break: count desc, then token count (2-word before 3-word), then alphabetical.
- **Topics**: distinct content words of length ≥ 3 counted by **number of messages containing them** (document frequency). Requires ≥ 2 messages; top 8, sorted by message count desc then alphabetical.
- **Vocabulary richness**: `(unique content words / content-word occurrences) × 1000` per participant. `uniqueContentWords` = distinct content words; `contentWordCount` = occurrences.
- **actually**: token `actually`, raw occurrences per participant.
- **bro**: token `bro`, raw occurrences; `broPer1000Words = broCount / totalWords × 1000`.

### Style heuristics (per participant)

| Metric | Rule |
| --- | --- |
| Shouty message | ≥ 4 letters and ≥ 60% of letters uppercase. `shoutySharePercent` = own share. |
| Lowercase message | Has at least one letter and no uppercase letters. |
| Short message | 1–2 words. |
| Exclamations | Count of `!` and `！` characters; `exclamationsPerMessage = exclamations / messages`. |
| Ellipsis message | Contains `...` or `…`. |
| Laugh message | Matches `lol+`, `lmao+`, `lmfao+`, `rofl+`, `(ha){2,}h?`, `(he){2,}h?`, `😂`, `🤣` (case-insensitive, word-bounded for the text forms). |
| Agreement message | Whole message, trimmed/lowercased with trailing `.`/`!` stripped, is one of a fixed set: `fr`, `fr fr`, `frfr`, `real`, `facts`, `fax`, `ong`, `true`, `this`, `word`, `exactly`, `agreed`, … (see `AGREEMENT_MESSAGES` in `analyze.ts`). |
| Multiline message | ≥ 3 lines (newline count + 1 on trimmed non-empty content). |

## 7. Voice calls

Voice calls are derived from exported call entries, not from message text guesses beyond what the exporter writes.

### Recognition

- **JSON**: objects with `type: "Call"` (or equivalent normalised call type) and a `callEndedAt` timestamp. Duration = `callEndedAt − timestamp`. Valid durations are between **1 second and 24 hours** inclusive; otherwise `callDurationMs = null`.
- **HTML**: call containers (`.chatlog__call-content`) or call notice text ("… started a call … lasted …" / call ended) are classified as `call`. Duration is parsed from the notice text when possible (`callDurationFromText`), e.g. "1h 12m", otherwise `null`.
- **TXT / CSV**: recognised call notices become `type: 'call'` with `callDurationMs: null`. Call **count** is still correct; duration metrics are incomplete/zero for those calls and the UI warns about missing call durations where relevant.

### Aggregation

- `overview.callCount` = number of call events in scope (participant + date).
- `overview.totalCallMs` = sum of known durations (unknown = 0).
- `overview.longestCallMs` / `longestCall` = longest call with duration > 0, plus timestamp and starter.
- Per participant: `callsStarted` = calls started by them; `callMs` = sum of durations of those calls.
- `dynamics.callsByMonth[]` = `{ month, count, durationMs }` sorted by month.
- Calls are **excluded** from message counts, words, sessions, story, active days, busiest day, etc. A participant who only has calls but no messages is not listed as a message participant.

## 8. Awards

40 award definitions in `src/awards/definitions.ts`: 37 participant awards + 3 group awards.

| Category | Count | Awards |
| --- | --- | --- |
| Volume & presence | 6 | Certified Yapper, Conversation Carrier, Professional Essayist, Keyboard Marathoner, The Novelist, The Sprinter |
| Voice & style | 13 | Emoji Addict, Sticker Merchant, CEO of Bro, Caps Lock Warrior, Lowercase Loyalist, One Word Wonder, The Echo, Exclamation Enthusiast, Ellipsis Merchant, Actually Enthusiast, The Comedian, The Hype Squad, Walking Dictionary |
| Clocks & habits | 7 | Sleep Schedule Criminal*, Night Shift*, The Regular, The Comeback*, Weekend Warrior, Early Bird, Lunch Legend |
| Chaos & culture | 11 | Double Text Demon, Link Distributor, Question Machine, Professional Ghoster*, Quick Draw*, The Archivist, Meme Curator, Main Character, Paragraph Poster, Reaction Magnet, Last Word Legend |
| Group honours | 3 | The Yapocalypse, Peak Yap Season, The Streak |

`*` = sensitive (5 total: Sleep Schedule Criminal, Night Shift, Professional Ghoster, Quick Draw, The Comeback). Awards are shown grouped by category in the UI as Volume & presence, Voice & style, Clocks & habits, Chaos & culture, Group honours.

### Evaluation rules (`src/awards/evaluate.ts`)

1. Each definition returns eligible candidates with a primary numeric metric plus display strings. Definitions embed their own minimum sample / threshold (e.g. Certified Yapper requires ≥ 20 messages; tie rules and thresholds are documented in each definition's `ineligibleReason` and code).
2. Non-finite metrics and empty names are dropped. Metrics are rounded to 4 decimals.
3. Highest metric wins. **All candidates tied at the top value win jointly** (`tied: true`, `winners[]` in candidate order); there is no arbitrary single tie-break winner. Group awards return a single "The group chat" candidate when the group metric qualifies.
4. Runner-up = highest candidate with a strictly lower metric; `null` if none.
5. If no eligible candidate exists, the award is `skipped` with `skipReason = ineligibleReason`; skipped awards are never offered on share cards.
6. Commentary is chosen deterministically from the definition's `solo` or `tie` lines using a seeded hash (`pick`), so it varies by award/winner but is stable for the same data. Tied commentary receives the joined names and shared display value.
7. `awardedCount` / `skippedCount` / `totalDefined` are computed from the results and shown as "N of 40".

### Share-card privacy rules involving awards

- "Hide sensitive stats" removes the five sensitive awards from the award picker and from fallback subject resolution (`isAwardShareable`). If no awarded non-sensitive award exists, the card falls back to the overall recap and the UI explains why.
- Anonymisation renames people on cards (Member A, Member B, … by participant order); custom names take priority and win over anonymising.

## 9. Formatting and display rules

- Locale for display formatting is fixed (`en-US`-style consistent formatting in `src/lib/format.ts`) to keep output deterministic across users.
- Percentages are shown to 1 decimal unless space demands otherwise; raw percentages remain full precision.
- Durations use compact forms ("2h 14m", "45m", "40s"); rough forms for chart labels; long forms for narrative copy. Sub-minute calls show seconds.
- Timestamps display in the selected timezone; date-only values are local dates (`YYYY-MM-DD` internally).
- "Busiest", "peak", "top" labels always correspond to the argmax rules above; ties may note the tie in copy (e.g. `tiedWith`, joint winners).

## 10. Known limitations

- TXT and CSV exports lack reliable metadata (reactions, replies, call durations, attachments details); missing data stays empty rather than being approximated.
- HTML parsing supports DiscordChatExporter's HTML structure but may miss fields a future exporter version renames. JSON is the recommended format.
- Typing time is a flat 40 wpm estimate, not measured typing.
- Stopword and style heuristics are English-centric; other languages still work for counts, timing, emoji and sessions but word-based awards may be less meaningful.
- Response opportunities model one pending prompt per participant; interleaved multi-thread conversations are approximated by the last unanswered prompt.
- Analytics intentionally ignores message edits' history (only the exported final text is available) and does not inspect attachments or embed contents.
