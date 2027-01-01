# Privacy Architecture

Yap Wrapped is a static single-page app. Privacy here is a property of the architecture, not a policy promise: there is no server-side code, no API, no database and no place in the shipped bundle that sends conversation data anywhere.

This document describes what actually runs, what the browser enforces, and what remains outside the app's control.

## 1. What ships

The production build in `dist/` is static HTML, CSS, JavaScript, SVG and WOFF2 font files. There is no server runtime, no serverless function, no edge middleware, no environment variable and no secret.

- All four fonts are self-hosted under `public/fonts/` (with their OFL licence texts in `public/fonts/licenses/`). No Google Fonts, no CDN.
- All icons are local SVG components in `src/components/icons.tsx`.
- There are no third-party scripts, tag managers, analytics, heatmaps, session replay, error reporters or ad pixels.
- External links to the DiscordChatExporter project exist on Help and in the footer, and only navigate when a person clicks them. They sit behind `rel="noreferrer noopener"`. Nothing is fetched from them by the app.

Runtime dependencies are React, React DOM, React Router and Motion. `npm audit`-style supply-chain risk is the ordinary one for any front-end project; pinning and review are handled through `package-lock.json`.

## 2. Data flow

```
File picker / drag-and-drop / demo generator
      │  File objects (or demo JSON strings turned into Files)
      ▼
parseFiles() ── structured clone ──► import Web Worker
                                     validate → detect format → parse → normalise
                                     → dedupe/merge → Dataset
      ◄──────────── structured clone ──┘  worker terminated
      ▼
AppState (React context, in-memory)
  dataset + ScopeOptions
      │  structured clone of NormalizedMessage[] and scope
      ▼
runAnalysis() ── structured clone ──► analytics Web Worker
                                      filter by scope/timezone → metrics → awards
                                      → AnalysisResult
      ◄──────────── structured clone ──┘  worker terminated
      ▼
AppState (analysis) → Wrapped / Results / Share
```

### Import worker (`src/import/parse.worker.ts`)

- Receives `File` objects and reads them with `File.text()` (or reads the demo JSON passed to it).
- Runs the format parser (JSON, inert HTML, TXT, CSV) and `buildDataset`.
- Enforces limits before reading: at most 24 files, 100 MiB per file, 200 MiB total, 200,000 parsed messages; unsupported extensions are rejected unread.
- Returns a `Dataset`, per-file failures and rejected files. Failure messages never contain message text or file contents (`src/import/errors.ts`).
- The client (`src/import/client.ts`) creates a fresh worker for each job and terminates it in `cleanup()` after resolving, rejecting or aborting.

### Analytics worker (`src/analytics/analyze.worker.ts`)

- Receives the normalised messages plus `ScopeOptions`, all already in memory.
- Runs the pure `analyzeConversation` function (`src/analytics/analyze.ts`) and the award evaluator.
- Yields to the event loop periodically on large datasets so progress messages can be posted.
- Returns `AnalysisResult`; the client terminates the worker after completion, error or abort.

### Main thread

- Holds `dataset`, `scope`, `analysis` and `isDemo` in one React context (`src/state/AppState.tsx`).
- Renders pages, Wrapped scenes and Results charts. Zustand, Redux, module-level caches of user data and persistence layers are not used.
- Draws share cards to an in-memory `<canvas>` and exports only on an explicit action.

## 3. Storage and persistence

The app uses **none** of the following:

- `fetch`, `XMLHttpRequest`, `navigator.sendBeacon`, `WebSocket`, `EventSource`
- `localStorage`, `sessionStorage`, `IndexedDB`, Cache Storage, service workers
- `document.cookie`
- URL query/hash persistence of conversation data

Consequences:

- Reloading, closing the tab or navigating away wipes the dataset, scope and analysis.
- The **Clear** button in the header calls `clearData()` in `AppState`, which drops all four state values and returns to Home.
- Settings that only affect the current view (Wrapped scene index, Share card options, Results filters) are component state and vanish on navigation or reload.
- The browser's own back/forward cache and history are browser features outside the page's control. A private window is the simplest way to avoid them. See the Privacy page for the same caveat in user-facing words.

## 4. Network controls

### Content Security Policy

The same strict policy is delivered two ways:

- `<meta http-equiv="Content-Security-Policy">` in `index.html`
- `Content-Security-Policy` response header in `vercel.json` (with `frame-ancestors 'none'` added, which meta tags cannot express)

```
default-src 'self';
script-src 'self';
style-src 'self' 'unsafe-inline';
img-src 'self' data: blob:;
font-src 'self';
connect-src 'self';
worker-src 'self' blob:;
media-src 'self' blob:;
object-src 'none';
base-uri 'self';
form-action 'self';
```

- `'unsafe-inline'` is allowed for **styles only**, because React uses inline `style` attributes. Inline `<script>` is blocked in production.
- In development only, `vite.config.ts` injects a dev-only policy that adds `'unsafe-inline'` to `script-src` for Vite's React Refresh preamble. Production builds keep `script-src 'self'`.
- `connect-src 'self'` means even a hypothetical bug that called `fetch` to an external origin would be blocked by the browser. `img-src`, `font-src` and `media-src` allow no external origins.
- `object-src 'none'` blocks plugins/embeds.

### Security headers in `vercel.json`

- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: no-referrer`
- `X-Frame-Options: DENY` (plus `frame-ancestors 'none'` in the CSP)
- `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()`
- `Cross-Origin-Opener-Policy: same-origin`
- Long-lived immutable caching for `/assets/*`; one-week caching for `/fonts/*`.

### Tests that enforce this

`tests/e2e/` attaches listeners to every Playwright page, fails on console errors, page errors, and any request whose URL leaves the app origin (`smoke.spec.ts`, `demo-flow.spec.ts`). This runs against both the dev server and any URL supplied via `E2E_BASE_URL`.

## 5. Imported HTML is treated as hostile data

DiscordChatExporter HTML is untrusted input. Yap Wrapped never gives it to the browser's HTML engine.

- `src/import/htmlLite.ts` is a small tokeniser/tree builder that reads tags, attributes, classes and decoded text.
- It skips `script`, `style`, `noscript`, `template`, `head`, `title` and `svg` subtrees entirely.
- It never touches `DOMParser`, `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write` or `dangerouslySetInnerHTML`.
- It never resolves or loads images, stylesheets, iframes, fonts or media referenced by the export.
- Text extracted from exports is rendered by React as text nodes, which escapes markup. No page ever renders imported text as HTML.
- Link previews, embeds and attachments are not fetched. Attachment names and URLs are stored only as inert strings for counting; the app does not request them.

Demo data follows the same route: `src/demo/generateDemo.ts` produces DiscordChatExporter-shaped JSON and feeds it into the same import and analytics pipeline.

## 6. Share cards and exports

- Cards are drawn entirely with Canvas 2D using local fonts loaded from the app origin and plain shapes and text. No remote image, avatar or font is loaded.
- `canvasToBlob` produces a PNG in memory. **Download PNG** creates a temporary `blob:` URL and triggers an anchor download; the URL is revoked afterwards.
- **Share** calls `navigator.share` only when the browser exposes it and reports it can share the generated `File`. If not, the app falls back to the download. The share sheet is provided by the operating system; what happens after the person confirms is outside the app's control.
- Nothing is exported until the person presses Download or Share. Defaults favour privacy: sensitive awards are hidden on cards until explicitly enabled, and anonymisation, custom display names and the optional quote (off by default) are applied on the Canvas itself.
- An exported PNG can contain names, quotes and statistics. The Privacy page tells people to treat it like any screenshot.

## 7. Errors and logs

- Import and analysis errors are mapped to short user-facing messages in `src/import/errors.ts` and `src/analytics/client.ts`. File content is never interpolated into errors. Unexpected exceptions fall back to a generic sentence; quota/memory errors become a friendly "too large" message.
- There is no client-side logging endpoint. Console logging in development does not transmit anything; the production app does not log message content.
- The React error boundary shows a reload/recovery panel without dumping raw state.

## 8. What the architecture does not protect against

Stated plainly, and repeated on `/privacy`:

| Risk | Reality |
| --- | --- |
| Hosting logs | The static host (e.g. Vercel) and the visitor's network provider see ordinary request metadata: IP address, approximate location, user agent, requested URL, timestamp. They never see chat content because it is never sent. Self-hosting `dist/` removes the third-party host from the path. |
| Device and browser | Malware, a compromised browser, a malicious extension or someone with physical access to an unlocked screen can read what the page displays. Use an up-to-date browser, a private window and close the tab when done. |
| Shared exports | Once a PNG is downloaded or sent through the OS share sheet, it is out of the app's control and cannot be recalled or tracked. |
| External links | Clicking the DiscordChatExporter GitHub links takes the visitor to GitHub under GitHub's terms. |
| Browser caches | The browser may keep rendered pages in its back/forward cache or memory. The app stores nothing itself. |
| Supply chain | The app depends on npm packages at build time. The deployed bundle contains only the bundled code and local assets, and the CSP limits what any compromised script could load or contact. |

## 9. Privacy checklist for changes

Before merging any change:

1. Search for new uses of `fetch`, `XMLHttpRequest`, `sendBeacon`, `WebSocket`, `EventSource`, `localStorage`, `sessionStorage`, `indexedDB`, `document.cookie`, `DOMParser`, `innerHTML`, `dangerouslySetInnerHTML`, dynamic `<script>`/`<link>`/`<img>` and remote URLs.
2. Keep new fonts, images and scripts inside `public/` or the bundle. Do not add a CDN.
3. If a CSP directive or header changes, update **both** `index.html` and `vercel.json` (plus the copy on `/privacy` if it quotes the policy).
4. Never interpolate imported content into an error message or `console` output in production paths.
5. Keep `public/fonts/licenses/` intact.
6. Run the Playwright suite; it fails on any request that leaves the app origin.
