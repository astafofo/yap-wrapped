# Development Status

Only observed results are recorded here. Anything not run is marked as not run.

## Current state

- **Milestone:** Release candidate — feature-complete static SPA, documented, built and tested locally, deployed to production and re-verified there.
- **Last local verification:** 2027-01-01 (Windows, Node v24.16.0, npm 11.13.0).
- **Stack:** React 19, TypeScript 5.9 (strict), Vite 8, React Router 7, Motion 12, Web Workers, Canvas 2D, Vitest 5, Playwright 1.66.

## Verified locally (2027-01-01)

| Check | Command | Result |
| --- | --- | --- |
| Type-check + production build | `npm run build` | Pass. `tsc --noEmit` clean; Vite built `dist/` in 1.18s (479 modules). Main JS `index-CN78QZNH.js` 280.04 kB (89.89 kB gzip), CSS `index-Ca2ifHZu.css` 138.20 kB (24.16 kB gzip), separate parse (41.07 kB) and analytics (67.43 kB) worker chunks, lazy page chunks. |
| Lint | `npm run lint` | Pass, 0 warnings/errors. |
| Unit tests | `npx vitest run` | **97 passed / 97** across 9 files in 4.23s. Suites: analytics, awards, calls, demo, format, parsers, parseTimestamp, pipeline, share cards. |
| End-to-end | `npx playwright test` | **20 passed, 2 skipped** in 1.3m. Projects: desktop 1440×900 (10 passed; the mobile-only 28-scene stage-fit test is skipped on desktop by design) and mobile Pixel 7 (10 passed; the desktop-only primary navigation test is skipped on mobile by design). |

The Playwright specs cover: the full demo → Wrapped → Results → Share journey with real PNG downloads (desktop and mobile), the real upload path using generated export files, bad-file inline errors, static routes and headings, custom 404, gated result pages, desktop nav, mobile menu, browser back/forward, and a mobile regression test asserting that all 28 Wrapped scenes fit the 390×844 stage with no scene scroll, document overflow or visible descendant past the stage edge. Both specs fail on console errors, page errors or any request leaving the app origin; none occurred.

## Visual verification performed

- **Desktop 1440×900:** Home (hero, award wall, features, privacy band), Import, Demo, Wrapped scenes, Results (overview, awards explorer, voice calls, tables), Share (editor, preview), Help, Privacy, 404. Latest captures after typography and spacing changes were reviewed for the Home hero, Results awards list and voice-call month chart, plus Wrapped scenes 7 and 10.
- **Mobile 390×844:** Home, Demo, mobile menu, Wrapped scenes, Results top/awards/voice calls, Share, Import. Horizontal overflow audit reported document `scrollWidth === 390` on Home, Results, Share and Import; the only horizontal scrollers are the Results section TOC, data-table wrappers and small in-panel scrollers.
- **Wrapped 28-scene stage audits:** At desktop 1440×900 (stage 693px tall) and mobile 390×844 (stage 574px tall), every one of the 28 demo scenes reported `scrollHeight === clientHeight`, zero clipped right/bottom descendants, zero document horizontal overflow and zero console errors. Mobile screenshots reviewed for scenes 1, 2, 6, 7, 8, 10, 11, 13, 14, 16, 20, 21, 22, 23, 24, 26 and 28; desktop screenshots reviewed for scenes 7 and 10. A 360×640 mobile content-height pass also fit every scene inside the 540px stage (max content height 534px).
- **Share cards:** All four types (recap, award, participant, group) × three formats (1080×1080, 1080×1920, 1600×900) rendered and inspected after the spacing pass, including anonymised + quote variants, custom display names and hidden-sensitive variants. No clipping, collision or footer microcopy.
- **Awards explorer glyph badges:** Measured zero overflow for all 40 award glyphs, including 4-character labels (`CAPS`, `NOON`, `3AM`).

## Fixes completed in the final polish passes

- Wordmark, Home hero, award-list names and card wordmarks moved to Syne; Bricolage retained for headlines, numbers and card display type.
- Share cards made rounder and taller: inset rounded sheet inside a coloured frame, increased vertical rhythm in tiles, headers, quote blocks and footers; all formats re-checked.
- Voice-call events added end-to-end: JSON `type: "Call"` + `callEndedAt` durations, HTML call notices, TXT/CSV call notices with unknown duration, analytics fields, Results voice-call section, Wrapped call scenes and demo data (12 calls).
- DM / group-DM-first copy pass across Home, Import, Demo, Help, Results, Share and metadata. Privacy slogans removed from marketing surfaces (kept on Home as a single band and on `/privacy` as the full explanation); share cards contain no AI/local/browser wording.
- Mobile overflow fixes on Results (voice-call month chart, two-column grids) and hero (Syne sizing at 1440 and 390).
- Results/Share copy and controls corrected: removed a Share note claiming median reply time was on participant cards, since participant cards do not display it.
- Wrapped mobile compact layout (≤700px) for all 28 scenes: tighter inner padding, compact calls chart with short duration axis labels and short month names, 3-column timeline stats with alternating month labels, 2-column clock stats and a 192px dial, 2×2 sessions grid, compact award tiles (taglines hidden on 4–5 card scenes, tie pills hidden in compact rows), spotlight portrait/title layout, and a compact finale. All scenes fit without internal scrolling at 390×844 and 360×640.
- Wrapped clock rays fixed by computing their endpoints directly instead of combining SVG `rotate` transforms with CSS `transform-origin`; the 24-hour dial now renders correctly on desktop and mobile, with the centre text aligned to the SVG rather than the legend.
- Added `formatDurationAxis` (compact axis durations such as `58m`, `2.2h`) in `src/lib/format.ts` with unit tests in `tests/format.test.ts`.
- Added the mobile 28-scene stage-fit Playwright regression test at 390×844.

## Known limitations / not yet verified

- External real-world exports were exercised via generated test fixtures and the demo generator, not a large private archive. Format coverage for DiscordChatExporter JSON/HTML/TXT/CSV is unit-tested.
- Typing time is a flat 40 wpm estimate.
- TXT and CSV exports have no call durations or reactions/replies metadata.
- Firefox and Safari are not part of the automated E2E matrix; testing is Chromium desktop + mobile emulation. The native share sheet is feature-detected and falls back to PNG download.
- No accessibility audit with a screen reader has been recorded; semantic landmarks, labels, focus styles, keyboard controls and reduced-motion CSS are implemented and covered by structural checks only.

## Deployment

- **Production URL:** https://wrapped-ten-xi.vercel.app
- **Production deployment:** `dpl_5KyEPHy5JP4dsVHNP7STyURq19Ms` (built and aliased on 2027-01-01, state `READY`). Vercel Hobby static build; `.vercel` is gitignored and `vercel.json` carries the SPA rewrites, CSP, security headers and asset caching.
- **HTTP checks (production):** `/`, `/import`, `/demo`, `/wrapped`, `/results`, `/share`, `/help`, `/privacy` and `/nope` all returned 200 with the SPA shell and title `Yap Wrapped`. Hashed JS/CSS assets returned 200 with `Cache-Control: public, max-age=31536000, immutable`; all six WOFF2 fonts returned 200 `font/woff2` with `max-age=604800`; all four OFL licence text files under `/fonts/licenses/` returned 200; missing asset and font paths returned 404 plain text rather than the SPA shell; `favicon.svg` returned 200 `image/svg+xml`.
- **Headers (production):** CSP header present with `frame-ancestors 'none'`, plus matching CSP meta tag in the HTML; `X-Content-Type-Options: nosniff`; `Referrer-Policy: no-referrer`; `X-Frame-Options: DENY`; `Cross-Origin-Opener-Policy: same-origin`; `Permissions-Policy` disabling camera, microphone, geolocation, payment and USB; HSTS `max-age=63072000; includeSubDomains; preload`. No external origins appear in the served HTML.
- **Browser checks (production):** Home returned 200 with Syne, Bricolage Grotesque, Space Grotesk and JetBrains Mono all reported loaded; every request stayed on the production origin; zero failed requests and zero console/page errors. Mobile 390×844 audit of all 28 Wrapped scenes: zero internal scroll, zero horizontal/vertical clipping, zero document overflow, zero console errors and zero external requests. Desktop 1440×900 audit of all 28 scenes: stage 1228×693, zero overflow and zero console errors.
- **End-to-end (production):** `E2E_BASE_URL=https://wrapped-ten-xi.vercel.app npx playwright test` → **20 passed, 2 skipped** in 1.2m (same by-design skips as local: desktop-only nav test on mobile, mobile-only scene-fit test on desktop).
