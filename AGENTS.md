# AGENTS.md — contributor & coding-agent handbook

Yap Wrapped turns Discord chat exports into an animated recap, a results explorer and share cards. It is a static React + TypeScript + Vite SPA with a zero-budget, privacy-first architecture. Read this before changing code, copy or design.

## Non-negotiables

1. **Zero budget.** No paid APIs, no paid services, no server functions, no database. Free static hosting only (Vercel Hobby or equivalent).
2. **No AI APIs or LLM calls.** Every result is deterministic arithmetic over the export. No network calls at runtime.
3. **Privacy is architectural, not a promise.** Never add analytics, cookies, storage APIs, remote images, remote fonts, CDNs, error reporting or third-party scripts. All message processing stays in the tab. See `PRIVACY_ARCHITECTURE.md`.
4. **No accounts, no Discord bot/token, no server-side processing.** Users supply a file exported with DiscordChatExporter.
5. **DM / group-DM first.** Copy, examples, awards and default tone target DMs and group chats. Server channel exports still work and must not be broken.
6. **No generic AI/SaaS look.** No gradient backgrounds, glassmorphism, floating orb/blob decorations, fake testimonials, invented usage counts, placeholder copy, pill-label spam or emoji-as-illustration. See `ART_DIRECTION.md`.
7. **Independent brand.** No ASTAFOFO attribution in the product, no claims of affiliation with Discord or DiscordChatExporter.
8. **Honesty.** Never claim a verification or deployment succeeded unless it was actually run. `DEVELOPMENT_STATUS.md` records only observed results.

## Commands

```bash
npm install
npm run dev          # Vite dev server, port 5173
npm run typecheck    # tsc --noEmit
npm run lint         # eslint .
npm test             # Vitest unit tests
npx playwright test  # E2E (desktop + mobile); auto-starts dev server on 5173
npm run build        # tsc --noEmit && vite build → dist/
npm run preview      # serve dist/ on port 4173
```

Environment: Windows PowerShell is the primary shell; Node 24 is installed. Use `read`/`edit`/`write` tools or UTF-8-safe commands for files with typographic characters. Avoid `Get-Content` for judging non-ASCII output because PowerShell may mis-decode UTF-8.

## Architecture map

| Path | Responsibility |
| --- | --- |
| `src/App.tsx` | Routes (all page components lazy-loaded), hash/scroll handling, error boundary, suspense loader |
| `src/state/AppState.tsx` | Single in-memory React context: `dataset`, `scope`, `analysis`, `isDemo`, `setDataset`, `updateScope`, `setAnalysis`, `clearData` |
| `src/import/` | Validation, format detection, parsers (`parseJson`, `parseHtml`, `parseTxt`, `parseCsv`), inert HTML reader (`htmlLite`), dedupe/merge (`pipeline`), worker client (`client.ts`) + worker (`parse.worker.ts`) |
| `src/analytics/` | Worker client + worker, `analyzeConversation` (pure metrics), `constants.ts` (documented windows), `types.ts`, `time.ts` (Intl timezone helpers) |
| `src/awards/` | `definitions.ts` (40 award definitions, copy, thresholds, commentary), `evaluate.ts` (winner/tie/skip resolution) |
| `src/share/` | Canvas card engine: `cardKit.ts` (types, formats, themes, frame geometry, text fitting), `cardFrame.ts` (chrome, fitted text, quote tiles), `cardBricks.ts` (stat tiles, rankings, hour bars), `awardCard.ts`, `participantCard.ts`, `groupCard.ts`, `recapCard.ts`, `renderCard.ts` (entry + PNG + filenames), `quotes.ts` |
| `src/demo/` | Deterministic fictional chat generator (two DiscordChatExporter-shaped JSON files; 12 calls) |
| `src/pages/` | Home, Import, Wrapped, Results, Share, Demo, Help, Privacy, NotFound |
| `src/components/` | Layout/header/mobile menu/footer, brand mark, icons, ErrorBoundary, AnalysisGate |
| `src/lib/` | Formatting, text tokenisation/stopwords/emoji/counting, worker scope helper |
| `src/styles/` | `tokens.css`, `fonts.css`, `global.css`, `layout.css`, page CSS |
| `public/fonts/` | Self-hosted WOFF2 fonts + OFL licence texts (never delete) |
| `tests/` | Vitest suites (`*.test.ts`) and Playwright specs (`tests/e2e/`) |

### Data flow

```
File objects (browser picker / drag-drop)
  → import Web Worker: validate → detect format → parse → normalise → dedupe/merge → Dataset
  → React state (dataset + ScopeOptions)
  → analytics Web Worker: filter by scope/timezone → metrics → awards → AnalysisResult
  → React state (analysis)
  → Wrapped scenes / Results charts / Share canvas
```

Workers are created per job and terminated in `cleanup()` after resolving, rejecting or aborting. State is never persisted.

## Conventions

- **TypeScript strict.** No `any` unless unavoidable and local. Keep exported types in the module's `types.ts` or alongside the engine.
- **Routes are lazy.** If you add a page, add it in `App.tsx` under the existing `Layout` and extend `NotFound` handling only as a catch-all.
- **Centralised state.** Do not add contexts or module-level caches for user data. Dataset/scope/analysis stay in `AppState`.
- **Pure, deterministic engines.** Analytics, awards and demo generation must not read the clock, `Math.random()`, locale-dependent formats or the network. Use `ANALYTICS_PARAMS` and `DEMO_SEED`; timezone-aware calculations go through `src/analytics/time.ts`.
- **Parsers are defensive.** Unknown shapes and missing metadata become `null`/empty arrays, never invented values. Calls are events, not messages; `isExcludedType` controls message inclusion.
- **Inert HTML only.** Never parse imports with `DOMParser`, `innerHTML`, `dangerouslySetInnerHTML` or by evaluating scripts. Extend `htmlLite.ts` if a new class/attribute must be read. Never render imported text as HTML.
- **Imports & demo share one pipeline.** Demo data is generated as DiscordChatExporter JSON and passed through `parseFiles` / `analyzeConversation`.
- **No new runtime dependencies without strong need.** Current runtime deps: `react`, `react-dom`, `react-router-dom`, `motion`. Icons are local SVG components (`src/components/icons.tsx`).
- **Canvas cards must stay self-contained.** Draw only with local fonts, shapes and text. Every text element must be fitted/measured (`fitDisplay`, `fitAccent`, `fitBody`, `fitBlock`, `drawFitted`, `ellipsize`); never rely on a fixed string fitting.
- **CSS uses tokens.** Prefer `--ink`, `--paper`, `--lime`, `--lavender`, `--coral`, `--cobalt`, `--r-*`, font tokens. Page CSS lives in the matching file under `src/styles/`. Grid tracks that can hold long unbroken content use `minmax(0, 1fr)` so mobile does not gain horizontal scroll.
- **Copy.** Sentence case, specific, dry-funny, human. No slogans repeated across pages. Privacy mechanics belong on `/privacy`, with at most a single band on Home and a single line on Import. Functional status text may mention the browser, file picker or share sheet when it is literally describing the action. Share cards never mention AI, local processing, browsers or uploads.
- **Titles.** Browser tab title stays `Yap Wrapped`; brand wordmark is `yap wrapped` with Syne.
- **Accessibility.** Keep semantic landmarks, `main#main`, skip link, labelled controls, visible focus, `aria-label`s on icon buttons, reduced-motion support and keyboard controls for Wrapped.

## Privacy guardrails for every change

- Do not introduce `fetch`, `XMLHttpRequest`, `sendBeacon`, `WebSocket`, `EventSource`, `navigator.sendBeacon`, dynamic `<script>`/`<link>`/`<img>` to external origins, `localStorage`, `sessionStorage`, `document.cookie`, IndexedDB or Cache Storage.
- Do not add external links inside automated flows or auto-loaded resources. Only user-clicked external links (DiscordChatExporter GitHub) are allowed.
- User-facing errors must never include file contents.
- If you add a header or CSP directive, update **both** `index.html` and `vercel.json` (production CSP is stricter than dev: Vite dev adds `'unsafe-inline'` to `script-src` only for its React Refresh preamble).
- Keep `public/fonts/licenses/` intact.

## UI rules that have bitten before

- Share cards: the outer frame surrounds an inset rounded sheet. Text sits inside generous vertical padding; nothing is micro-sized footer copy. Card renderers must not draw crop marks, rules, barcodes or "made local / no AI" microcopy. Square (1080 × 1080), story (1080 × 1920) and landscape (1600 × 900) all get explicit spacing and overflow-safe fitting.
- Mobile must not require horizontal page scrolling. The only intentional horizontal scrollers are the Results section TOC, `.res-table-wrap` tables, and small in-panel scrollers; the document itself must satisfy `documentElement.scrollWidth === innerWidth` at 390 px.
- Glyph medallions use short letter labels ("CAPS", "NOON", "3AM"). They must fit inside their badge with padding or grow via `min-width`; never let glyph text spill over the edge.
- Wrapped scene copy is capped by the stage viewport; test all 28 scenes at 390 × 844.

## Verification checklist

Before calling a change done, run the checks that cover it:

1. `npx tsc --noEmit`
2. `npm run lint`
3. `npx vitest run`
4. `npx playwright test` (20 passed, 2 skipped by design — desktop-only nav test on mobile and mobile-only 28-scene stage-fit test on desktop)
5. `npm run build`
6. For visual changes: capture desktop (1440 × 900) and mobile (390 × 844) screenshots of the affected pages, all Wrapped scenes for scene changes, and rendered PNGs for all share-card types/formats if the card engine changed. Check for overflow, text collisions and clipped glyphs.
7. Update `DEVELOPMENT_STATUS.md` with what was actually verified.

The Playwright suite also guards privacy: it fails on console/page errors and any request leaving the app origin.

## Deployment

- Vercel Hobby, static Vite preset. `vercel.json` defines the SPA rewrite, CSP and security headers, and cache headers for `/assets/*` and `/fonts/*`.
- `.gitignore` blocks `*.json`, `*.html`, `*.csv`, `*.txt` by default so real chat exports are never committed, with exceptions for demo JSON, tests, configs and `vercel.json`. Never force-add a real export.
- After deploying, verify the production URL directly: home + deep links (`/results`, `/privacy`, `/nope`), CSP/security headers, font loading, no external requests, and one real demo → share-card download.
