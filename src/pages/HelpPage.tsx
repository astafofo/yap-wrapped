import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, Download, Lock, Upload } from '../components/icons';
import { ANALYTICS_PARAMS } from '../analytics/constants';
import { AWARD_COUNT } from '../awards/definitions';
import { FILESIZE_LIMITS } from '../import/types';
import { formatInt } from '../lib/format';

const FORMATS = [
  {
    format: 'JSON',
    ext: '.json',
    recommended: true,
    body: 'The most accurate and smallest export. Keeps message IDs, author IDs, exact timestamps, replies, reactions, attachments, stickers, mentions, bot flags and voice-call end times.',
    good: 'Use this unless you have a reason not to.',
  },
  {
    format: 'HTML',
    ext: '.html, .htm',
    recommended: false,
    body: 'Keeps message IDs, replies, reactions, attachments, stickers, author names, full timestamps and call notices.',
    good: 'Read as inert markup. Scripts never run, remote images never load, and links become plain text.',
  },
  {
    format: 'TXT',
    ext: '.txt',
    recommended: false,
    body: 'Keeps timestamps, author names, message text, plus attachment, sticker and reaction blocks when the exporter wrote them.',
    good: 'No message or author IDs, so names identify people and voice-call lengths aren’t available.',
  },
  {
    format: 'CSV',
    ext: '.csv',
    recommended: false,
    body: 'One row per message with timestamp, author, content, attachments, reactions and sticker columns.',
    good: 'Handy for spreadsheets. Author IDs are usually missing, so people are matched by display name.',
  },
] as const;

const METHODS = [
  {
    n: '01',
    title: 'Who and what is counted',
    body: 'Only messages from selected participants inside your chosen local dates are analysed. System notices, bot messages, and empty or unsupported events are excluded. Duplicate messages across files are removed by Discord message ID, or by a timestamp, author and content fingerprint when no ID exists.',
  },
  {
    n: '02',
    title: 'Voice calls',
    body: 'DiscordChatExporter writes voice calls as calls (JSON) or call notices (HTML). A call lasts from its start time to its end time, or from the duration written in the notice. Valid durations are between 1 second and 24 hours. Calls count as call time and call starters, never as typed messages. A call without a readable end time still counts as a call, just without a duration. TXT and CSV exports have no call data.',
  },
  {
    n: '03',
    title: 'Days, hours and timezones',
    body: 'Hours, weekdays, dates, streaks and sessions use the timezone you pick — your browser’s zone by default. Day boundaries are local midnight. Daylight-saving changes follow the browser’s own timezone database, and months are local calendar months.',
  },
  {
    n: '04',
    title: 'Words, phrases and emoji',
    body: 'Words are lowercased, stripped of punctuation and filtered against a stop-word list. Counts include repeated use inside one message. Phrases are repeated 2–3 word runs containing at least one meaningful word. Emoji counts cover Unicode emoji and custom emoji names; custom names appear as text, never as fetched images.',
  },
  {
    n: '05',
    title: 'Sessions, bursts and replies',
    body: `A conversation session ends after ${ANALYTICS_PARAMS.sessionGapMinutes} minutes of silence. A new burst starts after ${Math.round(ANALYTICS_PARAMS.initiationGapMinutes / 60)} hours, and whoever posts first started it. Reply speed measures how long someone takes to answer someone else within ${ANALYTICS_PARAMS.responseWindowHours} hours. Unanswered prompts lower response rate but don’t affect your median reply time.`,
  },
  {
    n: '06',
    title: 'Streaks and silences',
    body: 'An active day is a local calendar day with at least one in-scope message. The longest active streak is the longest run of consecutive active days. A participant’s message streak counts consecutive in-scope messages they sent with nobody else in between. The longest silence is the largest gap between any two consecutive in-scope messages.',
  },
  {
    n: '07',
    title: 'Typing time',
    body: `Estimated typing time is total words divided by ${ANALYTICS_PARAMS.typingWordsPerMinute} words per minute. It’s a deliberately simple estimate that ignores thinking, deleting, scrolling and varying typing speed. Treat it as a joke, not a productivity metric.`,
  },
];

const FAQS = [
  {
    q: 'Does Yap Wrapped upload my messages anywhere?',
    a: 'No. There is no backend and no database. Files are read and analysed in your tab and kept only in memory. Close or reload the tab and the data is gone.',
  },
  {
    q: 'Can I wrap a DM or group DM?',
    a: 'Yes — that is what Yap Wrapped is mainly for. Export the DM or group DM from DiscordChatExporter and drop the file into Import. Server channels work the same way if you want to recap one of those.',
  },
  {
    q: 'Why did my export fail?',
    a: 'The usual reasons are an unsupported file type, an empty file, a file over the size limit, or a file that doesn’t look like a DiscordChatExporter export. Try exporting again as JSON. Import lists a specific reason and a hint for each rejected file.',
  },
  {
    q: 'Why is call time missing?',
    a: 'Call time comes from call events in JSON or HTML exports. TXT and CSV exports don’t include call durations, and call notices without a readable end time count as calls without adding hours. Re-export the chat as JSON to get the full total.',
  },
  {
    q: 'Someone changed their nickname or username.',
    a: 'JSON and HTML exports include Discord author IDs, so the same account is merged even if the display name changed. TXT and CSV exports usually lack IDs, so a rename can appear as two separate people.',
  },
  {
    q: 'Can I include only part of a chat?',
    a: 'Yes. On the Import review step you can untick participants, set a start or end date, and choose the timezone used for days and hours. Generating again replaces the previous recap in memory.',
  },
  {
    q: 'How are share cards made?',
    a: 'They are drawn onto an HTML Canvas in your browser using the same self-hosted fonts as the site, then saved as PNG. Native sharing uses your device’s share sheet when available; otherwise the PNG downloads normally.',
  },
  {
    q: 'Does it work on my phone?',
    a: 'Yes. Import, Wrapped, results and share cards work on mobile and desktop. Very large exports are more comfortable on a computer, and native image sharing works best on mobile browsers.',
  },
  {
    q: 'Is this affiliated with Discord or DiscordChatExporter?',
    a: 'No. Yap Wrapped is an independent project. Discord is a trademark of Discord Inc. DiscordChatExporter is a separate open-source project with its own licence. Fonts are used under the SIL Open Font License.',
  },
];

export function HelpPage() {
  return (
    <div className="help-page">
      <header className="page-header help-head">
        <div className="container">
          <p className="page-header__kicker">Help &amp; export guide</p>
          <h1 className="page-header__title">
            How to turn Discord into a recap.
          </h1>
          <p className="page-header__lede">
            Yap Wrapped doesn’t connect to Discord and never asks for your token. You export a DM, group DM or
            channel yourself with the free, open-source DiscordChatExporter, then drop the file into this site.
          </p>
          <nav className="help-toc" aria-label="On this page">
            <a href="#export">Export guide</a>
            <a href="#formats">Formats</a>
            <a href="#limits">Limits</a>
            <a href="#methods">How numbers work</a>
            <a href="#awards">Awards</a>
            <a href="#faq">FAQ</a>
          </nav>
        </div>
      </header>

      <div className="container help-body">
        <section id="export" className="help-section" aria-labelledby="export-title">
          <div className="help-section__head">
            <h2 id="export-title" className="t-display">Get your chat out of Discord</h2>
            <p className="lead">
              Discord has no built-in “export this chat as a file” button. DiscordChatExporter is a separate,
              widely used open-source desktop tool that signs in to your account and writes the export. Yap Wrapped
              isn’t affiliated with it.
            </p>
          </div>

          <ol className="help-steps">
            <li className="help-step">
              <span className="help-step__num">1</span>
              <div>
                <h3 className="t-sub">Install DiscordChatExporter</h3>
                <p>
                  Download the release for Windows, macOS or Linux from GitHub. It’s free and open source, and
                  there’s a command-line version if you prefer.
                </p>
                <a
                  className="link help-step__link"
                  href="https://github.com/Tyrrrz/DiscordChatExporter/releases"
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  DiscordChatExporter releases <ArrowUpRight size={14} />
                </a>
              </div>
            </li>
            <li className="help-step">
              <span className="help-step__num">2</span>
              <div>
                <h3 className="t-sub">Pick your DM, group DM or channel</h3>
                <p>
                  Follow the exporter’s instructions to connect your Discord account. <strong>Only enter your token
                  inside DiscordChatExporter</strong> — never paste a Discord token, password or backup code into
                  Yap Wrapped or any other website. Pick the conversation you want to wrap.
                </p>
              </div>
            </li>
            <li className="help-step">
              <span className="help-step__num">3</span>
              <div>
                <h3 className="t-sub">Choose JSON and export</h3>
                <p>
                  JSON keeps the most detail, including voice-call times, and makes the smallest file. Pick a date
                  range if the conversation is huge, then save the file. You can export more than one chat and drop
                  them in together — exports from the same conversation merge cleanly.
                </p>
              </div>
            </li>
            <li className="help-step">
              <span className="help-step__num">4</span>
              <div>
                <h3 className="t-sub">Drop it into Import</h3>
                <p>
                  Open <Link to="/import" className="link">Import</Link>, add your file or files, check who and when
                  to include, and choose Generate Wrapped.
                </p>
              </div>
            </li>
          </ol>

          <div className="help-callout">
            <Lock size={22} />
            <div>
              <h3 className="t-sub">Keep your token to yourself</h3>
              <p>
                Yap Wrapped will only ever ask for an export file on your device. Never paste a Discord token into a
                website that offers to “analyse your chat” — including this one.
              </p>
            </div>
          </div>

          <div className="help-callout help-callout--soft">
            <div>
              <h3 className="t-sub">Before you share a recap</h3>
              <p>
                A recap can quote people and rank them. Think about whether everyone in the chat would be happy with
                that before posting a card. The share screen lets you anonymise names, swap display names and hide
                sensitive stats. When in doubt, share it with the group first.
              </p>
            </div>
          </div>
        </section>

        <section id="formats" className="help-section" aria-labelledby="formats-title">
          <div className="help-section__head">
            <h2 id="formats-title" className="t-display">Supported formats</h2>
            <p className="lead">
              Every parser turns messages into the same internal shape. Missing metadata stays empty and is never
              invented. You can mix formats in one batch.
            </p>
          </div>

          <div className="format-list">
            {FORMATS.map((row) => (
              <article key={row.format} className="format-card">
                <div className="format-card__head">
                  <h3 className="format-card__name">{row.format}</h3>
                  <span className="format-card__ext">{row.ext}</span>
                  {row.recommended && <span className="tag tag--lime">Recommended</span>}
                </div>
                <p>{row.body}</p>
                <p className="format-card__good">{row.good}</p>
              </article>
            ))}
          </div>
          <p className="help-footnote">
            Unsupported, empty or oversized files are rejected before parsing, with a plain-language reason. Valid
            files in the same batch still import.
          </p>
        </section>

        <section id="limits" className="help-section" aria-labelledby="limits-title">
          <div className="help-section__head">
            <h2 id="limits-title" className="t-display">Limits</h2>
            <p className="lead">
              Big enough for real chats, small enough to process in a browser tab.
            </p>
          </div>
          <div className="help-limits">
            <dl className="limit-grid">
              <div>
                <dt>Per file</dt>
                <dd>{Math.round(FILESIZE_LIMITS.maxFileBytes / 1024 / 1024)} MB</dd>
                <p>Split huge chats by date range in DiscordChatExporter.</p>
              </div>
              <div>
                <dt>Per batch</dt>
                <dd>{Math.round(FILESIZE_LIMITS.maxTotalBytes / 1024 / 1024)} MB</dd>
                <p>Across all files added at once.</p>
              </div>
              <div>
                <dt>Files per batch</dt>
                <dd>{FILESIZE_LIMITS.maxFiles}</dd>
                <p>Import more in a second batch; the same IDs merge.</p>
              </div>
              <div>
                <dt>Messages per batch</dt>
                <dd>{formatInt(FILESIZE_LIMITS.maxMessages)}</dd>
                <p>Kept messages after duplicate removal.</p>
              </div>
            </dl>
            <div className="help-callout help-callout--soft">
              <div>
                <h3 className="t-sub">Why the tab stays responsive</h3>
                <p>
                  Parsing and analysis each run in a dedicated Web Worker, so even a large import is processed off
                  the main thread. Both workers shut down when they finish. Close or reload the tab any time to wipe
                  everything.
                </p>
                <Link to="/privacy" className="link help-step__link">
                  How privacy works <ArrowRight size={14} />
                </Link>
              </div>
            </div>
          </div>
        </section>

        <section id="methods" className="help-section" aria-labelledby="methods-title">
          <div className="help-section__head">
            <h2 id="methods-title" className="t-display">How the numbers work</h2>
            <p className="lead">
              Every number and award comes from rules you can inspect. Here’s the short version.
            </p>
          </div>

          <div className="help-methods">
            {METHODS.map((item) => (
              <article key={item.n} className="method-card">
                <span className="method-card__num">{item.n}</span>
                <h3 className="t-sub">{item.title}</h3>
                <p>{item.body}</p>
              </article>
            ))}
          </div>

          <div className="help-thresholds">
            <h3 className="t-sub">Thresholds used everywhere</h3>
            <dl>
              <div><dt>Late night (“3 AM club”)</dt><dd>00:00 – 04:59 local</dd></div>
              <div><dt>Extended night shift</dt><dd>22:00 – 05:59 local</dd></div>
              <div><dt>Early bird</dt><dd>05:00 – 08:59 local</dd></div>
              <div><dt>Lunch break</dt><dd>12:00 – 13:59 local</dd></div>
              <div><dt>Weekend</dt><dd>Saturday &amp; Sunday local</dd></div>
              <div><dt>Session gap</dt><dd>{ANALYTICS_PARAMS.sessionGapMinutes} minutes</dd></div>
              <div><dt>New burst gap</dt><dd>{ANALYTICS_PARAMS.initiationGapMinutes} minutes</dd></div>
              <div><dt>Reply window</dt><dd>{ANALYTICS_PARAMS.responseWindowHours} hours</dd></div>
            </dl>
          </div>
        </section>

        <section id="awards" className="help-section" aria-labelledby="awards-help-title">
          <div className="help-section__head">
            <h2 id="awards-help-title" className="t-display">{AWARD_COUNT} awards, strict rules</h2>
            <p className="lead">
              There are 37 individual awards and 3 group awards. Every award has an eligibility bar — a minimum
              sample size or activity threshold. If nobody qualifies, the award is skipped and says why instead of
              being handed to someone with nothing to show.
            </p>
          </div>
          <div className="help-awards-grid">
            <article className="award-rule-card">
              <h3 className="t-sub">Highest score wins</h3>
              <p>
                Each award has one primary metric. The eligible person with the highest value wins. Metrics are
                rounded to four decimal places before comparing, so floating-point dust never decides a trophy.
              </p>
            </article>
            <article className="award-rule-card">
              <h3 className="t-sub">Ties are shared</h3>
              <p>
                If several eligible people have exactly the same winning value, they all win and the card says “joint
                winners”. The runner-up is the next strictly lower score, or nobody if everyone eligible tied.
              </p>
            </article>
            <article className="award-rule-card">
              <h3 className="t-sub">Sensitive awards</h3>
              <p>
                Reply-speed and inactivity-style awards are marked sensitive. They appear in your own results, but
                share cards hide them when “Hide sensitive stats” is on — which is the default.
              </p>
            </article>
            <article className="award-rule-card">
              <h3 className="t-sub">Commentary is hand-written</h3>
              <p>
                Every award’s one-liner is chosen from fixed templates based on the data. The same data always
                produces the same copy, and every award can tell you why it was given.
              </p>
            </article>
          </div>
          <p className="help-footnote">
            The full list of award names, metrics and eligibility rules lives in the{' '}
            <Link to="/results#awards" className="link">results explorer</Link> after you run a recap.
          </p>
        </section>

        <section id="faq" className="help-section help-section--last" aria-labelledby="faq-title">
          <div className="help-section__head">
            <h2 id="faq-title" className="t-display">Questions people ask</h2>
          </div>
          <div className="faq-list">
            {FAQS.map((item) => (
              <details key={item.q} className="faq-item">
                <summary>{item.q}</summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>
        </section>
      </div>

      <section className="help-cta">
        <div className="container help-cta__panel">
          <h2 className="t-display">Export it. Drop it. Wrap it.</h2>
          <div className="help-cta__actions">
            <Link to="/import" className="btn btn--primary btn--lg">
              <Upload size={18} /> Open Import
            </Link>
            <Link to="/demo" className="btn btn--lg">
              <Download size={18} /> Try the demo first
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
