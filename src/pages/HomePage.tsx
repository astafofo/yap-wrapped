import { Link } from 'react-router-dom';
import { YapMark } from '../components/brand';
import { ArrowRight, Check, Lock, Play, Upload } from '../components/icons';
import { AWARD_DEFINITIONS } from '../awards/definitions';

const FEATURED_AWARDS = [
  'certified-yapper',
  'professional-essayist',
  'double-text-demon',
  'sleep-schedule-criminal',
  'ceo-of-bro',
  'main-character',
  'the-echo',
  'caps-lock-warrior',
  'the-comeback',
  'walking-dictionary',
  'professional-ghoster',
  'reaction-magnet',
];

const PREVIEW_RANKS = [
  { name: 'Maya', share: 100, detail: '25.8%' },
  { name: 'Noor', share: 86, detail: '22.2%' },
  { name: 'Sam', share: 72, detail: '18.5%' },
  { name: 'Priya', share: 61, detail: '15.7%' },
];

function HeroPreview() {
  return (
    <div className="hero-preview" aria-hidden="true">
      <div className="hero-preview__back" />

      <div className="hero-preview__sheet">
        <div className="hero-preview__head">
          <span className="hero-preview__brand">
            <YapMark size={24} ticks={false} />
            yap wrapped
          </span>
          <span className="hero-preview__tag">Demo chat</span>
        </div>

        <div className="hero-preview__labels">
          <span className="hero-preview__chip">Overall recap</span>
          <span className="hero-preview__range">Jan 4 – Dec 30, 2025</span>
        </div>

        <p className="hero-preview__title">The Group Chat</p>

        <p className="hero-preview__label">Messages sent</p>
        <p className="hero-preview__big">1,646</p>

        <div className="hero-preview__tiles">
          <div className="hero-preview__tile">
            <span>Call time</span>
            <strong>18h 28m</strong>
            <small>12 calls</small>
          </div>
          <div className="hero-preview__tile">
            <span>Longest streak</span>
            <strong>33 days</strong>
            <small>Jun 30 – Aug 1</small>
          </div>
        </div>

        <div className="hero-preview__rank">
          <div className="hero-preview__rank-head">
            <span>Top yappers</span>
            <span>share</span>
          </div>
          {PREVIEW_RANKS.map((row, i) => (
            <div key={row.name} className="hero-preview__row">
              <span className="hero-preview__rank-n">{i + 1}</span>
              <span className="hero-preview__rank-name">{row.name}</span>
              <span className="hero-preview__rank-detail">{row.detail}</span>
              <span className="hero-preview__track">
                <span
                  className={`hero-preview__fill${i === 0 ? ' hero-preview__fill--top' : ''}`}
                  style={{ width: `${row.share}%` }}
                />
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="hero-bubble hero-bubble--a">
        <span className="hero-bubble__who">maya</span>
        <p>who&rsquo;s still on call</p>
      </div>
      <div className="hero-bubble hero-bubble--b">
        <span className="hero-bubble__who">dev</span>
        <p>unfortunately, me</p>
      </div>
    </div>
  );
}

function HomePageView() {
  const featured = FEATURED_AWARDS.map((id) => AWARD_DEFINITIONS.find((a) => a.id === id)).filter(
    (a): a is (typeof AWARD_DEFINITIONS)[number] => Boolean(a),
  );

  return (
    <div className="home">
      {/* Hero */}
      <section className="hero">
        <div className="container hero__grid">
          <div className="hero__copy">
            <p className="hero__kicker">Discord DM &amp; group chat recaps</p>
            <h1 className="hero__title" aria-label="Yap Wrapped">
              <span className="hero__yap">yap</span>
              <span className="hero__wrapped">wrapped</span>
            </h1>
            <p className="hero__lede">
              Drop in a Discord export and get an animated recap of your DMs and group chats: who carried the
              conversation, what you kept saying, how long you spent on call, and 40 awards nobody asked for.
            </p>
            <div className="hero__actions">
              <Link to="/import" className="btn btn--primary btn--lg">
                <Upload size={18} /> Wrap my chat
              </Link>
              <Link to="/demo" className="btn btn--lg">
                <Play size={16} /> Try the demo chat
              </Link>
            </div>
            <p className="hero__footnote">
              Works with DiscordChatExporter files (JSON, HTML, TXT or CSV).
            </p>
          </div>
          <HeroPreview />
        </div>
      </section>

      {/* What you get */}
      <section className="section home-features" aria-labelledby="features-title">
        <div className="container">
          <div className="home-head">
            <h2 id="features-title" className="t-display">
              A year of yapping, sorted out.
            </h2>
            <p className="lead">
              Yap Wrapped turns the export into three things: a story you can watch, numbers you can dig
              into, and cards you can post.
            </p>
          </div>

          <div className="feature-grid">
            <article className="feature-card feature-card--lime">
              <div className="feature-card__art" aria-hidden="true">
                <div className="feature-card__stat">
                  <span>Call time</span>
                  <strong>18h 28m</strong>
                  <small>12 calls · longest 3h 32m</small>
                </div>
              </div>
              <h3 className="feature-card__title">The recap</h3>
              <p>
                A swipeable story of the chat: busiest day, longest streak, most-used words, peak hours and
                call time. Pause it, skip back, or jump straight to the numbers.
              </p>
            </article>

            <article className="feature-card feature-card--paper">
              <div className="feature-card__art" aria-hidden="true">
                <div className="feature-card__award">
                  <span className="feature-card__award-name">Certified Yapper</span>
                  <span className="feature-card__award-tag">Most messages. Least restraint.</span>
                </div>
              </div>
              <h3 className="feature-card__title">Forty awards</h3>
              <p>
                Certified Yapper, Professional Essayist, Sleep Schedule Criminal. Every award has a rule, a
                minimum sample size and a tie-break you can argue about.
              </p>
            </article>

            <article className="feature-card feature-card--cobalt">
              <div className="feature-card__art" aria-hidden="true">
                <div className="feature-card__formats">
                  <span>Square</span>
                  <span>Story</span>
                  <span>Landscape</span>
                </div>
              </div>
              <h3 className="feature-card__title">Share cards</h3>
              <p>
                Turn the recap, any award or any person into a square, story or landscape card. Hide stats,
                swap names, pick a colour and download the PNG.
              </p>
            </article>
          </div>
        </div>
      </section>

      {/* DM-first band */}
      <section className="section home-dms" aria-labelledby="dms-title">
        <div className="container home-dms__inner">
          <div className="home-dms__copy">
            <h2 id="dms-title" className="t-display">
              Made for DMs and group chats.
            </h2>
            <p className="lead">
              Most of the talking happens in DMs and group DMs, so that is what Yap Wrapped is built around.
              Server channels work too if you want to recap one of those.
            </p>
            <Link to="/help#export" className="link">
              How to export a DM <ArrowRight size={15} />
            </Link>
          </div>
          <ul className="home-dms__list">
            <li>
              <span className="home-dms__mark" aria-hidden="true">
                <Check size={18} />
              </span>
              <div>
                <h3>One chat or ten</h3>
                <p>
                  Drop several export files at once. Messages from the same people are merged and duplicates
                  are thrown out.
                </p>
              </div>
            </li>
            <li>
              <span className="home-dms__mark" aria-hidden="true">
                <Check size={18} />
              </span>
              <div>
                <h3>Voice calls counted</h3>
                <p>
                  Discord voice-call events in the export become call time: total hours, longest call, and
                  who starts them.
                </p>
              </div>
            </li>
            <li>
              <span className="home-dms__mark" aria-hidden="true">
                <Check size={18} />
              </span>
              <div>
                <h3>Pick your slice</h3>
                <p>
                  Choose which people and dates make the cut — a whole year, one chaotic month, or everyone
                  except the group&rsquo;s resident ghost.
                </p>
              </div>
            </li>
          </ul>
        </div>
      </section>

      {/* Awards teaser */}
      <section className="section awards-teaser theme-ink" aria-labelledby="awards-title">
        <div className="container">
          <div className="home-head home-head--dark">
            <h2 id="awards-title" className="t-display">
              Forty awards. Real rules.
            </h2>
            <p className="lead">
              No &ldquo;Most Likely to Succeed&rdquo;. These are for the things that actually happen in a
              chat: the 3 AM essays, the &ldquo;bro&rdquo; habit, the 47-message streak, the one-word replies.
            </p>
          </div>
          <ul className="award-wall">
            {featured.map((award, i) => (
              <li
                key={award.id}
                className={`award-chip award-chip--${award.accent}`}
                style={{ animationDelay: `${i * 60}ms` }}
              >
                <span className="award-chip__glyph" aria-hidden="true">
                  {award.glyph}
                </span>
                <span className="award-chip__body">
                  <span className="award-chip__name">{award.name}</span>
                  <span className="award-chip__tag">{award.tagline}</span>
                </span>
              </li>
            ))}
          </ul>
          <div className="awards-teaser__foot">
            <p>Plus 28 more, including a few your group chat probably doesn&rsquo;t want to win.</p>
            <Link to="/demo" className="btn btn--lime">
              See the awards in action <ArrowRight size={16} />
            </Link>
          </div>
        </div>
      </section>

      {/* Privacy band */}
      <section className="section privacy-band theme-lime" aria-labelledby="privacy-title">
        <div className="container privacy-band__grid">
          <div className="privacy-band__copy">
            <h2 id="privacy-title" className="t-display">
              Your chats stay yours.
            </h2>
            <p className="privacy-band__lede">
              Exports are read on your device and kept in memory until you clear them or close the tab. No
              account, no cookies, no analytics scripts, no ads.
            </p>
            <Link to="/privacy" className="link privacy-band__link">
              Read the privacy page <ArrowRight size={15} />
            </Link>
          </div>
          <ul className="privacy-band__list">
            <li>
              <Lock size={20} />
              <span>Your messages are never sent to a server.</span>
            </li>
            <li>
              <Lock size={20} />
              <span>Refreshing the page or hitting Clear wipes everything.</span>
            </li>
          </ul>
        </div>
      </section>

      {/* Export guide strip */}
      <section className="section export-strip" aria-labelledby="export-title">
        <div className="container">
          <div className="export-strip__panel">
            <div className="export-strip__head">
              <div>
                <h2 id="export-title" className="t-title">
                  Getting your chat out of Discord
                </h2>
                <p className="lead">
                  It takes a couple of minutes with DiscordChatExporter, a free open-source tool.
                </p>
              </div>
              <Link to="/help#export" className="btn">
                Full export guide <ArrowRight size={16} />
              </Link>
            </div>
            <ol className="export-strip__steps">
              <li>
                <span className="export-strip__n" aria-hidden="true">
                  1
                </span>
                <h3>Open DiscordChatExporter</h3>
                <p>
                  Download it from GitHub and connect your Discord account. It reads your own messages the
                  same way the official app does.
                </p>
              </li>
              <li>
                <span className="export-strip__n" aria-hidden="true">
                  2
                </span>
                <h3>Pick a DM or group chat</h3>
                <p>
                  Choose a conversation and a date range, then export it as JSON for the most reliable
                  import. HTML, TXT and CSV work as well.
                </p>
              </li>
              <li>
                <span className="export-strip__n" aria-hidden="true">
                  3
                </span>
                <h3>Drop the file here</h3>
                <p>
                  Head to Import, add the file and choose who and when to include. No need to tidy it or
                  blank out names first.
                </p>
              </li>
            </ol>
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="section cta-band" aria-labelledby="cta-title">
        <div className="container">
          <div className="cta-band__panel theme-cobalt">
            <h2 id="cta-title" className="t-hero cta-band__title">
              See what your group chat has been up to.
            </h2>
            <div className="cta-band__actions">
              <Link to="/import" className="btn btn--lime btn--lg">
                <Upload size={18} /> Wrap my chat
              </Link>
              <Link to="/demo" className="btn cta-band__ghost btn--lg">
                <Play size={16} /> Play the demo first
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

export function HomePage() {
  return <HomePageView />;
}
