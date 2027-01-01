# Yap Wrapped

Turn a Discord chat export into an absurdly specific, animated recap: a story you can watch, numbers you can dig into, and posters you can post.

Yap Wrapped is built for Discord DMs and group DMs first. Server channel exports work too, but the tone, awards and cards are written for the group chat you actually live in. Everything runs in the browser tab; there is no backend, no account, no database and no upload.

## What it does

- **Imports real exports** from [DiscordChatExporter](https://github.com/Tyrrrz/DiscordChatExporter): JSON, HTML, TXT and CSV, including multiple files merged into one conversation.
- **Cleans and scopes** the dataset: duplicates removed, system/bot messages excluded, pick participants, date range and timezone.
- **Analyses locally in a Web Worker**: messages, words, emoji, reply habits, sessions, streaks, peak hours, longest silences and voice-call time.
- **Hands out 40 awards** across volume, voice, clock, chaos and group categories. Every award has a rule, a minimum sample size and a deterministic tie-break; awards that lack evidence are skipped and explain why.
- **Plays a 28-scene Wrapped** with keyboard controls, auto-advance, pause and skip-to-results.
- **Explores the numbers** in a full Results page with sortable tables, SVG charts and a filterable award explorer.
- **Designs share cards**: recap, award, participant and group summary cards in square (1080 × 1080), story (1080 × 1920) and landscape (1600 × 900). Themes, anonymisation, custom display names, optional quote and sensitive-stat hiding are built in. Export as PNG, or use the native share sheet when available.
- **Ships a fictional demo chat** generated deterministically and pushed through the same importer and analytics pipeline as real files.
- **Includes honest docs**: Help/export guide, privacy architecture, analytics specification and this README.

## Quick start

Requirements: Node.js `^20.19.0 || >=22.12.0` (developed on Node 24) and npm.

```bash
npm install
npm run dev
```

Open `http://localhost:5173`.

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the Vite dev server on port 5173 |
| `npm run build` | Type-check (`tsc --noEmit`) and build the production bundle to `dist/` |
| `npm run preview` | Serve the production build locally on port 4173 |
| `npm run typecheck` | TypeScript check only |
| `npm run lint` | ESLint over the repository |
| `npm test` | Vitest unit tests (importers, analytics, awards, calls, demo, share cards, pipeline) |
| `npm run test:e2e` | Playwright end-to-end tests on desktop (1440 × 900) and mobile (Pixel 7) |
| `npm run test:watch` | Vitest in watch mode |

The Playwright config starts `npm run dev` automatically if nothing is listening on port 5173. To test a deployed URL or another port, set `E2E_BASE_URL`.

## Supported inputs

| Format | Notes |
| --- | --- |
| JSON | Best coverage. Reads message metadata, reactions, replies, attachments, stickers and voice-call entries (`type: "Call"` with `callEndedAt`). |
| HTML | Read by a small inert parser that never executes scripts or loads remote resources. Call notices can be read when DiscordChatExporter includes the call duration in the notice. |
| TXT | Plain-text export. Call notices are counted, but their durations are recorded as unknown. |
| CSV | Tabular export. Call notices are counted, but their durations are recorded as unknown. |

Limits per import: 24 files, 100 MiB per file, 200 MiB total, 200,000 messages. Files with unsupported extensions are rejected before reading. Parsing and analysis happen in memory; an invalid or oversized file shows an inline error and never crashes the app.

For the cleanest import, export the DM/group with DiscordChatExporter as JSON, with reactions and call events included.

## Privacy in one paragraph

Your files are handed to an in-tab Web Worker, parsed in memory, analysed in another worker, and never sent anywhere. There is no API, no database, no account system, no cookies, `localStorage`, `sessionStorage`, IndexedDB or analytics script. The Content Security Policy blocks off-site connections, scripts and assets. Refreshing, closing the tab or pressing **Clear** wipes the dataset. Share cards are drawn on a local Canvas with self-hosted fonts and exported only when you ask. The only third-party visibility is the static host's ordinary request logs (IP, user agent, URL, timestamp) and any external link you click. The full detail is in [PRIVACY_ARCHITECTURE.md](PRIVACY_ARCHITECTURE.md).

## Tech stack

- React 19 + TypeScript (strict) + Vite 8
- React Router 7 with lazy-loaded routes
- Motion for the Wrapped scenes and interface transitions
- Dedicated Web Workers for import parsing and analytics
- HTML Canvas 2D for share cards; hand-built SVG charts for Results
- Vitest for unit tests; Playwright for desktop + mobile flows
- No UI kit, no CSS framework, no chart library, no icon package, no analytics

## Project map

```
src/
  analytics/    worker entry, orchestration, deterministic metrics, timezone helpers, params
  awards/       40 award definitions, evaluator and types
  components/   layout, brand mark, icons, error boundary, analysis gate
  demo/         deterministic fictional chat generator + export files
  import/       worker entry, format detection, JSON/HTML/TXT/CSV parsers, inert HTML reader,
                pipeline (validation, dedupe, merging), errors
  lib/          text normalisation, tokenisation, stopwords, formatting, worker scope guard
  pages/        Home, Import, Wrapped, Results, Share, Demo, Help, Privacy, 404
  share/        card geometry/themes, shared bricks, frame/chrome, four card renderers, export
  state/        centralised in-memory React context
  styles/       tokens, fonts, global, layout, per-page styles
public/
  fonts/        four self-hosted OFL typefaces + license texts
  favicon.svg
tests/
  *.test.ts     unit tests
  e2e/          Playwright specs
```

## Documentation

- [ART_DIRECTION.md](ART_DIRECTION.md) — visual system, typography, motion and copy voice
- [ANALYTICS_SPECIFICATION.md](ANALYTICS_SPECIFICATION.md) — every metric, window and edge rule
- [PRIVACY_ARCHITECTURE.md](PRIVACY_ARCHITECTURE.md) — data flow, guarantees, threat boundaries
- [DEVELOPMENT_STATUS.md](DEVELOPMENT_STATUS.md) — milestones, verification log and known limits
- [AGENTS.md](AGENTS.md) — contributor and coding-agent handbook

## Deployment

Yap Wrapped is a static SPA and deploys to Vercel Hobby at zero cost. `vercel.json` holds the SPA rewrite (so direct links like `/results` survive a refresh), security headers and a Content-Security-Policy that mirrors the one in `index.html`.

```bash
npm run build
npx --yes vercel@latest        # preview deployment
npx --yes vercel@latest --prod # production deployment
```

Any static host that supports SPA fallback and custom headers will work as well. No environment variables, server functions or external services are required.

## Fonts and licences

All four typefaces are self-hosted in `public/fonts/` under the SIL Open Font License 1.1, with the licence text preserved in `public/fonts/licenses/`:

- **Syne** — wordmark, hero display and award names
- **Bricolage Grotesque** — headlines, numbers and card display type
- **Space Grotesk** — body copy
- **JetBrains Mono** — code, small data labels

Project code is MIT-licensed (see [LICENSE](LICENSE)).

## Independence

Yap Wrapped is an independent project. It is not affiliated with, endorsed by or sponsored by Discord Inc. or the DiscordChatExporter project. Discord is a trademark of Discord Inc.

The demo chat, its six participants and every message in it are fictional and generated in code.
