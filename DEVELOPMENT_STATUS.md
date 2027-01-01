# Development Status

Only observed results are recorded here. Anything not run is marked as not run.

## Current state

- **Milestone:** Release candidate — feature-complete static SPA, documented, built and tested locally. Production deployment verification is recorded at the bottom of this file.
- **Last local verification:** 2027-01-01 (Windows, Node v24.16.0, npm 11.13.0).
- **Stack:** React 19, TypeScript 5.9 (strict), Vite 8, React Router 7, Motion 12, Web Workers, Canvas 2D, Vitest 5, Playwright 1.66.

## Verified locally (2027-01-01)

| Check | Command | Result |
| --- | --- | --- |
| Type-check + production build | `npm run build` | Pass. `tsc --noEmit` clean; Vite built `dist/` in 2.54s (479 modules). Main JS 279.78 kB (89.84 kB gzip), CSS 131.38 kB (23.01 kB gzip), separate import and analytics worker chunks, lazy page chunks. |
| Lint | `npm run lint` | Pass, 0 warnings/errors. |
| Unit tests | `npx vitest run` | **94 passed / 94** across 8 files in 8.73s. Suites: analytics, awards, calls, demo, parsers, timestamp parsing, pipeline, share cards. |
| End-to-end | `npx playwright test` | **19 passed, 1 skipped** in 2.4m. Projects: desktop 1440×900 (10/10) and mobile Pixel 7 (9 passed, 1 skipped — the desktop-only primary navigation test is skipped on mobile by design). |

The Playwright specs cover: the full demo → Wrapped → Results → Share journey with real PNG downloads (desktop and mobile), the real upload path using generated export files, bad-file inline errors, static routes and headings, custom 404, gated result pages, desktop nav, mobile menu, and browser back/forward. Both specs fail on console errors, page errors or any request leaving the app origin; none occurred.

## Visual verification performed

- **Desktop 1440×900:** Home (hero, award wall, features, privacy band), Import, Demo, Wrapped scenes, Results (overview, awards explorer, voice calls, tables), Share (editor, preview), Help, Privacy, 404. Latest captures after typography and spacing changes were reviewed for the Home hero, Results awards list and voice-call month chart.
- **Mobile 390×844:** Home, Demo, mobile menu, Wrapped scenes, Results top/awards/voice calls, Share, Import. Horizontal overflow audit reported document `scrollWidth === 390` on Home, Results, Share and Import; the only horizontal scrollers are the Results section TOC, data-table wrappers and small in-panel scrollers.
- **Share cards:** All four types (recap, award, participant, group) × three formats (1080×1080, 1080×1920, 1600×900) rendered and inspected after the spacing pass, including anonymised + quote variants, custom display names and hidden-sensitive variants. No clipping, collision or footer microcopy.
- **Awards explorer glyph badges:** Measured zero overflow for all 40 award glyphs, including 4-character labels (`CAPS`, `NOON`, `3AM`).

## Fixes completed in the final polish pass

- Wordmark, Home hero, award-list names and card wordmarks moved to Syne; Bricolage retained for headlines, numbers and card display type.
- Share cards made rounder and taller: inset rounded sheet inside a coloured frame, increased vertical rhythm in tiles, headers, quote blocks and footers; all formats re-checked.
- Voice-call events added end-to-end: JSON `type: "Call"` + `callEndedAt` durations, HTML call notices, TXT/CSV call notices with unknown duration, analytics fields, Results voice-call section, Wrapped call scenes and demo data (12 calls).
- DM / group-DM-first copy pass across Home, Import, Demo, Help, Results, Share and metadata. Privacy slogans removed from marketing surfaces (kept on Home as a single band and on `/privacy` as the full explanation); share cards contain no AI/local/browser wording.
- Mobile overflow fixes on Results (voice-call month chart, two-column grids) and hero (Syne sizing at 1440 and 390).
- Results/Share copy and controls corrected: removed a Share note claiming median reply time was on participant cards, since participant cards do not display it.

## Known limitations / not yet verified

- External real-world exports were exercised via generated test fixtures and the demo generator, not a large private archive. Format coverage for DiscordChatExporter JSON/HTML/TXT/CSV is unit-tested.
- Typing time is a flat 40 wpm estimate.
- TXT and CSV exports have no call durations or reactions/replies metadata.
- Firefox and Safari are not part of the automated E2E matrix; testing is Chromium desktop + mobile emulation. The native share sheet is feature-detected and falls back to PNG download.
- No accessibility audit with a screen reader has been recorded; semantic landmarks, labels, focus styles, keyboard controls and reduced-motion CSS are implemented and covered by structural checks only.

## Deployment

- **Production URL:** pending verification (recorded below after deploy).
- `vercel.json` is committed with SPA rewrites, strict CSP, security headers and asset caching.
