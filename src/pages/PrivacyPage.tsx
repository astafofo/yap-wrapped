import { Link } from 'react-router-dom';
import { ArrowRight, Check, Close, Lock, Reset, Trash, Upload } from '../components/icons';

const FLOW = [
  {
    step: '1',
    title: 'You choose a file',
    body: 'Your browser’s file picker or a drag-and-drop hands the page a file. Nothing is read until you press “Read files”.',
  },
  {
    step: '2',
    title: 'A worker reads it in this tab',
    body: 'An import Web Worker parses JSON, HTML, TXT or CSV in memory and returns a normalised dataset. There is no upload and no network request.',
  },
  {
    step: '3',
    title: 'You pick the scope',
    body: 'Participants, dates and timezone live in React state. The same messages are passed to an analytics Web Worker.',
  },
  {
    step: '4',
    title: 'A worker counts',
    body: 'The analytics worker calculates the summaries, dynamics and all 40 awards, then shuts down. Results stay in memory.',
  },
  {
    step: '5',
    title: 'You watch and share',
    body: 'Wrapped scenes render in the page. Share cards are drawn on a local Canvas and saved as PNG only when you choose to.',
  },
  {
    step: '6',
    title: 'It disappears',
    body: 'Reloading or closing the tab clears everything. The Clear button in the header wipes the dataset, scope and analysis immediately.',
  },
];

export function PrivacyPage() {
  return (
    <div className="privacy-page">
      <header className="page-header privacy-head theme-ink">
        <div className="container privacy-head__inner">
          <p className="page-header__kicker privacy-head__kicker">Privacy</p>
          <h1 className="page-header__title">
            We can’t read your chat. There’s no server to read it.
          </h1>
          <p className="page-header__lede">
            Yap Wrapped is a static site: HTML, CSS, JavaScript and font files. Importing, parsing, analysis and
            image generation all run inside your browser. There is no API, database, account system or message
            queue behind it.
          </p>
        </div>
      </header>

      <div className="container privacy-body">
        <section className="privacy-section" aria-labelledby="flow-title">
          <div className="privacy-section__head">
            <h2 id="flow-title" className="t-display">What happens to your file</h2>
            <p className="lead">From the moment you drop it in to the moment it’s gone.</p>
          </div>
          <ol className="privacy-flow">
            {FLOW.map((item) => (
              <li key={item.step} className="privacy-flow__item">
                <span className="privacy-flow__num">{item.step}</span>
                <div>
                  <h3 className="t-sub">{item.title}</h3>
                  <p>{item.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="privacy-section" aria-labelledby="promises-title">
          <div className="privacy-section__head">
            <h2 id="promises-title" className="t-display">What it does, and what it doesn’t</h2>
          </div>
          <div className="privacy-two-col">
            <div className="privacy-card privacy-card--yes">
              <h3 className="t-sub">
                <Check size={20} /> What Yap Wrapped does
              </h3>
              <ul>
                <li>Runs every parser and calculation in this browser tab.</li>
                <li>Processes files in dedicated Web Workers and shuts them down when finished.</li>
                <li>Keeps the dataset, scope and analysis in memory only.</li>
                <li>Uses a strict Content Security Policy that blocks off-site connections.</li>
                <li>Self-hosts all four typefaces and their open font licences.</li>
                <li>Renders imported HTML as plain text, never executing scripts or loading remote assets.</li>
                <li>Draws share cards on a local Canvas with no remote images.</li>
                <li>Lets you clear everything instantly with one button.</li>
                <li>Is open source, so every claim here can be checked in the code.</li>
              </ul>
            </div>
            <div className="privacy-card privacy-card--no">
              <h3 className="t-sub">
                <Close size={20} /> What Yap Wrapped doesn’t do
              </h3>
              <ul>
                <li>No message uploads, cloud processing or telemetry.</li>
                <li>No accounts, sign-ups, email capture or newsletters.</li>
                <li>No cookies, localStorage, sessionStorage or IndexedDB.</li>
                <li>No analytics, session replay, heatmaps, ad pixels or fingerprinting.</li>
                <li>No third-party API calls leave your browser.</li>
                <li>No Discord bot, token or OAuth login.</li>
                <li>No remote avatars, emoji images, fonts, scripts or CDN assets.</li>
                <li>No gallery or hidden sharing feature. There is no gallery.</li>
                <li>Your messages are never received, sold, retained or used for training.</li>
              </ul>
            </div>
          </div>
        </section>

        <section className="privacy-section" aria-labelledby="persistence-title">
          <div className="privacy-section__head">
            <h2 id="persistence-title" className="t-display">Nothing survives a refresh</h2>
          </div>
          <div className="privacy-notes">
            <article className="privacy-note">
              <Trash size={24} />
              <h3 className="t-sub">The Clear button</h3>
              <p>
                The memory chip in the header appears once files are loaded or the demo is generated. Clear drops the
                dataset, scope and analysis from React state and navigates home. The Workers involved have already
                shut down.
              </p>
            </article>
            <article className="privacy-note">
              <Reset size={24} />
              <h3 className="t-sub">Refresh, close, repeat</h3>
              <p>
                Because no storage API is used, refreshing or closing the tab removes the in-memory data. Your browser
                may still keep its usual page cache and history; use a private window if you want the browser to forget
                the visit itself.
              </p>
            </article>
            <article className="privacy-note">
              <Upload size={24} />
              <h3 className="t-sub">Share cards are a deliberate export</h3>
              <p>
                A PNG you download or share leaves the tab because you chose to export it. Treat that image like any
                screenshot: it can contain names, quotes and statistics. Anonymise, rename or hide sensitive stats
                before sharing if that matters to your group.
              </p>
            </article>
          </div>
        </section>

        <section className="privacy-section" aria-labelledby="honesty-title">
          <div className="privacy-section__head">
            <h2 id="honesty-title" className="t-display">What we can’t promise</h2>
            <p className="lead">
              A few things are outside the app’s control. Here they are, stated plainly.
            </p>
          </div>
          <div className="privacy-fineprint">
            <div className="privacy-fineprint__col">
              <h3 className="t-sub">Hosting &amp; network logs</h3>
              <p>
                The static host serving these files (Vercel) and your internet provider can see standard request
                information: IP address, approximate location, user agent, requested URL and timestamps. Those logs
                come from simply loading the page. They never include your chat content because it is never sent.
                Self-hosting the built files avoids even that.
              </p>
            </div>
            <div className="privacy-fineprint__col">
              <h3 className="t-sub">Links that leave the site</h3>
              <p>
                Help and the footer link to DiscordChatExporter’s GitHub. Clicking an external link takes you to a
                third-party site under its own terms. There are no embedded trackers, social widgets, remote fonts or
                hidden pings on any page.
              </p>
            </div>
            <div className="privacy-fineprint__col">
              <h3 className="t-sub">Your device and browser</h3>
              <p>
                A browser extension, a compromised device, or someone with access to your unlocked screen can see what
                you see. For maximum privacy, use an up-to-date browser, a private window, and close the tab when
                you’re done.
              </p>
            </div>
            <div className="privacy-fineprint__col">
              <h3 className="t-sub">After you share</h3>
              <p>
                Once you download a PNG or send it through your device’s share sheet, it is outside the app’s control.
                Yap Wrapped cannot delete, recall or track shared images.
              </p>
            </div>
          </div>
        </section>

        <section className="privacy-section privacy-section--last" aria-labelledby="csp-title">
          <div className="privacy-csp">
            <div className="privacy-csp__copy">
              <h2 id="csp-title" className="t-title">Checked by the browser, not just by us</h2>
              <p>
                The page ships with a Content Security Policy that sets <code>default-src 'self'</code>, blocks
                object and embed content, restricts workers and scripts to the same origin, and allows images and
                fonts only from this site (plus local data and blob URLs for Canvas and fonts). With no external
                origins allowed for connections, even a bug couldn’t quietly phone home.
              </p>
              <p>
                There are no API keys or server functions in the repository. You can read every line, run it locally,
                or host the static build yourself.
              </p>
              <div className="privacy-csp__actions">
                <Link to="/help" className="btn btn--lime btn--lg">
                  Read the export guide <ArrowRight size={18} />
                </Link>
                <Link to="/import" className="btn btn--lg privacy-csp__btn">
                  Import something
                </Link>
              </div>
            </div>
            <div className="privacy-csp__code">
              <div className="privacy-csp__code-head">
                <span>index.html · Content Security Policy</span>
                <Lock size={14} />
              </div>
              <pre>
                <code>{`default-src 'self';
script-src 'self';
style-src 'self' 'unsafe-inline';
img-src 'self' data: blob:;
font-src 'self';
connect-src 'self';
worker-src 'self' blob:;
media-src 'self' blob:;
object-src 'none';
base-uri 'self';
form-action 'self';`}</code>
              </pre>
              <p className="privacy-csp__code-note">
                <code>'unsafe-inline'</code> applies to styles only, for React inline style props. No inline scripts
                are allowed.
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
