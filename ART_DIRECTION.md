# Yap Wrapped — Art Direction

Yap Wrapped is a **chat scrapbook meets yearbook annual**. It should look like a sharp independent print magazine made by people who spend too much time in a group chat — not a SaaS dashboard, not a generic AI landing page.

## 1. Principles

- **Editorial, not corporate.** Big type, confident asymmetry, warm paper stock, loud spot colours in small doses. Headlines read like cover lines; numbers are the photography.
- **Warm and rounded.** Every surface is a soft sheet or tile. No sharp cards, no clinical 1px boxes, no glass panels, no neon glows. Radii are generous: `--r-xs 10px`, `--r-sm 16px`, `--r-md 24px`, `--r-lg 36px`, `--r-pill 999px`; cards in pages use 1.25–2.25rem, share cards use 40–68px sheet corners.
- **Flat ink and paper with tactile offsets.** Depth comes from offset solid shadows (ink under buttons, sheets on tinted backdrops, rotated sticker layers), not blurred glass.
- **One idea per screen.** The Wrapped is a sequence of posters. The Results explorer is a reference annual. Share cards are pull-out posters.
- **Human copy.** Dry, specific, faintly unhinged in the way group chats are. Never "supercharge your conversations".
- **DM-first.** Hero, demo, examples and awards talk about DMs and group chats. Server channels still work, but they are not the lead story.

## 2. Palette

Defined in `src/styles/tokens.css`.

| Token | Hex | Role |
| --- | --- | --- |
| `--ink` | `#16161a` | Primary text, dark stages, offset shadows |
| `--ink-2` | `#212127` | Body on light, raised dark surfaces |
| `--paper` | `#faf7f0` | Page background |
| `--paper-2` | `#f1ece1` | Recessed light panels |
| `--paper-3` | `#e6dfd0` | Rules, quiet fills |
| `--white` | `#fffefb` | Content sheets on paper |
| `--lime` | `#d9f45c` | Primary highlight / affirmative / Wrapped cover |
| `--lavender` | `#c5b2ff` | Companion accent, June cover, participant highlights |
| `--coral` | `#ff6b5e` | Editorial accent, active filters, category dots |
| `--cobalt` | `#4b5bf5` | Deep accent stage, links of emphasis |
| `--muted` | `#615d55` | Secondary text on light |
| `--muted-dark` | `#c4bfb2` | Secondary text on ink |
| chart support | teal/amber/rose/sky/olive | Only inside data visualisations, next to the core four |

Rules:
- No gradient page or card backgrounds. Solid colour blocks only.
- Lime is a highlighter, coral is punctuation, lavender is a soft backdrop, cobalt is a full-bleed stage or stamp. Ink and paper carry most of the surface area.
- Never place body copy on lime/coral/lavender without ink text. On ink, use paper/white and lime for emphasis.

## 3. Typography

Self-hosted in `public/fonts/` (SIL OFL 1.1, licence texts under `public/fonts/licenses/`). No remote font requests.

| Token | Family | Use |
| --- | --- | --- |
| `--font-brand` | **Syne** (700–800) | "yap wrapped" wordmark, home hero display, award names in UI and lists, card wordmark |
| `--font-display` | **Bricolage Grotesque Variable** | Headlines, section titles, big numbers, Wrapped scene titles, card body display type, glyph medallions |
| `--font-body` | **Space Grotesk Variable** | Body copy, labels, controls, navigation |
| `--font-mono` | **JetBrains Mono Variable** | Code snippets, data micro-labels, CSP block |

Guardrails:
- `--font-accent` and `--font-serif` currently alias Bricolage; do not reintroduce a serif face.
- Wordmark: lowercase `yap wrapped`, Syne 800, tight tracking. The tab title is `Yap Wrapped`.
- Home hero: `yap` in Syne 800, `wrapped` in Syne 800 on a lime highlight block, tilted ~-1.6°. It must fit inside the left column at every breakpoint; the highlight never runs under the preview card.
- Award names (Home award wall, Results explorer, Wrapped award tiles, spotlight cards) use Syne so the awards feel like a separate editorial "who's who" layer. Data values and scene headlines stay in Bricolage.
- Card engine mapping: `FONT.brand` = Syne (wordmark); `FONT.display` = Bricolage (titles, numbers, quotes, award names); `FONT.body` = Space Grotesk (labels, metadata). `ensureCardFonts()` probes Syne 800 plus Bricolage/Space Grotesk weights before the first draw.
- Big display sizes use tight tracking (-0.03 to -0.06em) and line-height below 1; body copy sits at 1.5–1.65 line-height. Mono uppercase is reserved for tiny editorial labels.

## 4. Shape, surface and iconography

- **Pages:** warm paper background; alternating full-bleed ink, lime, cobalt or lavender editorial bands for major sections (awards teaser, privacy band, Wrapped stage, CTA). Content sits on rounded white/paper sheets with 1.5–2.25rem radii.
- **Buttons:** rounded rectangles (pill radius for compact chips, 14–18px for large actions) with 2px ink borders and a 3–4px offset ink/coral step underneath. Primary = ink fill / white or lime; secondary = paper fill / ink border. No gradient buttons.
- **Labels:** small uppercase mono or coral-dot kickers. Pills are used for filters, tags, themes and status only — not every heading.
- **Illustration is built from product material:** chat bubbles, stat tiles, award chips, letter glyph medallions, card mockups, simple geometric marks (Yap mark, the "burst" mark). No stock illustration, no emoji as primary art, no 3D blobs, no glassmorphism.
- **Letter glyph medallions:** each award has a 2–4 character label ("YAP", "3AM", "CAPS", "NOON", `!!!`, `...`). They are bold rounded stamps filled with the award accent. They must sit inside their badge with breathing room: use `min-width` + horizontal padding rather than a hard square width, and smaller type for four-letter labels so text never spills outside the shape.
- **Logos/marks:** `YapMark` (speech-bubble wedge with lime/white bars) and `Burst`/`YapMark` in `src/components/brand.tsx`; no emoji logo.
- **Avatars:** none. Participants are represented by initials in coloured circles/tiles driven by the participant palette, never by remote Discord avatars or fetched images.

## 5. Layout and motion

- Page max width 1440px, fluid gutter `clamp(1.25rem, 4vw, 3.5rem)`, sticky header ~72px.
- Breakpoints: 1120px (hero/feature collapse), 900px (two-column sections stack), 860px (Results dual columns stack), 760px (Share layout stacks), 640px (mobile refinements).
- **Mobile is a first-class layout, not a squeeze.** At 390 × 844 every page must keep `documentElement.scrollWidth === innerWidth`. Only the Results TOC, data-table wrappers and small inner panels may scroll horizontally inside themselves. Grids that stack must use `minmax(0, 1fr)` to avoid min-content blowouts; charts should compress their labels (e.g. month names drop year suffixes on small screens).
- **Wrapped stage** fits the viewport between header and controls: 28 scenes, auto-advance with pause/play, previous/next, replay, progress segments, keyboard arrows/Home/End/Space. Scenes vary the stage colour (ink, lime, lavender, coral, cobalt, paper) and layout (hero number, stat tiles, rankings, charts, spotlight cards, award grid, finale). Content is sized with `clamp()`/viewport units so scenes never clip.
- **Motion** is purposeful and quick: `--ease-out cubic-bezier(0.22, 1, 0.36, 1)`, `--ease-spring` for stamps, scene transitions 0.4–0.7s, staggered list reveals 30–60ms. Motion respects `prefers-reduced-motion` globally.
- Results charts are custom SVG/CSS (bar lists, dot/area/column charts, 24-hour bars, week bars, call-month columns) with rounded caps and readable axes. No chart library.

## 6. Share cards

The card engine (`src/share/`) is the most controlled visual surface. Cards are full posters, not screenshots of the app.

**Formats**
- Square 1080 × 1080 (feed post)
- Story 1080 × 1920 (vertical story)
- Landscape 1600 × 900 (16:9 share)

**Structure**
- Outer frame in `theme.bg`; inset rounded sheet in `theme.sheet` (inset 32–40px; radius 52–68px). Content lives inside the sheet with generous inner margins (m 100–104 on square/story, 88 landscape).
- Chrome: `yap wrapped` wordmark in Syne (top-left) and a filled tag row (card type / category + span label or demo marker) separated by a hairline rule. No footer microcopy, no crop marks, no barcode, no rule clutter.
- Content types: **Overall recap**, **Award**, **Participant**, **Group summary**, each with dedicated layouts for square, story and landscape. Typography hierarchy: label → headline/name/number → supporting tiles/rankings/charts → commentary/quote → banner.
- Vertical rhythm: generous gaps between label/value/sub in stat tiles (padY ≈ 20–26, label→value 11, value→sub 9), headline→body gaps 16–38px by format, award title→tagline 16/10px, commentary tiles padded 28–34px, quote tiles padded 24–28% more than the text size. When space allows, layouts distribute slack into row height and gaps rather than leaving a large hole at the bottom. Text fitting shrinks or wraps; it never overflows the safe area.
- No mention of AI, local processing, browsers, uploads or accounts on any card. Copy is strictly about the chat, the award, the people and the numbers.

**Themes**
| Theme | Outer frame | Sheet | Feel |
| --- | --- | --- | --- |
| `paper` — Newsprint | `#f0e9d8` | `#fffdf8` | Warm paper, lime accent, coral secondary |
| `ink` — After Hours | `#0e0e11` | `#1d1d22` | Midnight card, paper text, lime accent, lavender secondary |
| `cobalt` — Electric | `#4055ed` | `#fffdf8` | Cobalt frame, cream sheet |
| `lavender` — Lavender Hour | `#bba5f4` | `#fffdf8` | Soft lavender frame, cream sheet |

Award accents are lime, lavender, coral and cobalt; `spotFor()` swaps cobalt on cobalt/lavender stock to keep contrast.

**Privacy controls on cards**
- Anonymise participants (labels like "Member 1", never real names/initials).
- Custom display names (take priority over anonymising; deduplicated with suffixes on collision).
- Hide sensitive stats (the five sensitive awards — reply speed, night-owl hours, ghosting and comebacks — are removed from the award picker and subject while enabled; if none remain, the card falls back to the overall recap).
- Optional quote (off by default, max three lines, attributed; anonymisation applies to the author line).
- Demo marker: demo-derived cards carry a visible "Demo" note in the tag row / banner so they are never mistaken for a real chat.

## 7. Copy voice

- Short sentences. Concrete nouns. Comma splices welcome. Confident, dry, specific.
- Lead with DMs / group chats: "Discord DM & group chat recaps", "The chat in question", "Skip to results".
- Award names are absurd but the rules are real: "Certified Yapper — Most messages. Least restraint.", "Sleep Schedule Criminal", "Lunch Legend".
- **Privacy copy is rationed.** One privacy band on Home ("Your chats stay yours.") and one line in the Import dropzone are the only marketing-style privacy mentions; `/privacy` is the thorough, honest home for mechanics. Functional status text ("This browser can't share files natively…", "Nothing is uploaded. Files stay in this tab.") stays where it explains an action.
- No exclamation-mark hype, no "revolutionary", "seamless", "effortless", "supercharge", "unlock insights", no fake counters or testimonials.
- Error and empty states are plain and helpful: say what happened, what to do next, never dump file content.
- Demo material is clearly labelled fictional; no invented real-user claims.

## 8. Anti-patterns (do not ship)

- Gradient page/section/card backgrounds, glassmorphism, spotlight blobs, floating 3D shapes.
- Generic Inter/Roboto/Poppins typography or an all-Bricolage wordmark (Syne is the brand voice).
- A wall of pill badges; label pills used as headings.
- Tiny text packed to the edges of share cards, square-cornered cards, cramped line spacing, text touching badges/borders.
- Emoji as illustration or logos.
- Remote avatars, images, fonts, scripts or CDN dependencies.
- Repeating "no upload / local / no AI / no account" slogans across every page or on cards.
- Horizontal page scrolling on a phone.
- Fake social proof, invented user counts, placeholder lorem ipsum.

## 9. Visual QA checklist

- [ ] Desktop 1440 × 900: Home hero highlight sits inside its column, preview card overlaps only by composition, awards explorer glyphs fit their stamps, navigation and footer align.
- [ ] Mobile 390 × 844: no horizontal page scroll on Home, Demo, Help, Privacy, Import, Wrapped scenes, Results, Share, 404 or gated states; body copy stays readable; buttons wrap cleanly.
- [ ] Wrapped: all 28 scenes at desktop and mobile; no clipped tiles or controls; progress and counts consistent.
- [ ] Share cards: all four types × three formats × representative themes; anonymised, custom-name, quote and sensitive-hidden variants; no collisions or clipped text; no banned words.
- [ ] Fonts: Syne + Space Grotesk preloaded; canvas cards wait for fonts before drawing.
- [ ] Reduced motion: scene autoplay still usable; animations suppressed.
