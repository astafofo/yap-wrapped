import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Wordmark } from './brand';
import { ArrowUpRight, Close, Menu, Trash } from './icons';
import { useApp } from '../state/AppState';
import { formatInt } from '../lib/format';

function MemoryChip({ compact = false, onCleared }: { compact?: boolean; onCleared?: () => void }) {
  const { dataset, clearData } = useApp();
  const navigate = useNavigate();
  if (!dataset) return null;
  const included = dataset.stats.userMessages;
  return (
    <div className={`mem-chip${compact ? ' mem-chip--compact' : ''}`}>
      <span className="mem-chip__dot" aria-hidden="true" />
      <span className="mem-chip__text mono">
        {dataset.demo ? 'Demo' : 'In memory'} · {formatInt(included)} {included === 1 ? 'msg' : 'msgs'}
      </span>
      <button
        type="button"
        className="mem-chip__clear"
        onClick={() => {
          clearData();
          onCleared?.();
          navigate('/');
        }}
      >
        <Trash size={14} />
        <span>Clear</span>
      </button>
    </div>
  );
}

function SiteHeader() {
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  const [menuLocationKey, setMenuLocationKey] = useState(location.key);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  // Close the mobile menu whenever the route changes (derived-state adjustment during render).
  if (menuLocationKey !== location.key) {
    setMenuLocationKey(location.key);
    if (menuOpen) setMenuOpen(false);
  }

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    document.body.classList.add('is-locked');
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.classList.remove('is-locked');
    };
  }, [menuOpen]);

  const navClass = ({ isActive }: { isActive: boolean }) => `site-nav__link${isActive ? ' is-active' : ''}`;

  return (
    <header className="site-header">
      <div className="container site-header__inner">
        <Link to="/" className="brand-link" aria-label="Yap Wrapped — home" onClick={() => setMenuOpen(false)}>
          <Wordmark size={25} />
        </Link>

        <nav className="site-nav" aria-label="Primary">
          <NavLink to="/demo" className={navClass}>
            Demo
          </NavLink>
          <NavLink to="/help" className={navClass}>
            Help
          </NavLink>
          <NavLink to="/privacy" className={navClass}>
            Privacy
          </NavLink>
        </nav>

        <div className="site-header__side">
          <MemoryChip />
          <Link to="/import" className="btn btn--primary btn--sm site-header__cta" onClick={() => setMenuOpen(false)}>
            Wrap my chat
          </Link>
          <button
            ref={menuButtonRef}
            type="button"
            className="icon-btn site-header__menu-btn"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={menuOpen}
            aria-controls="mobile-menu"
            onClick={() => setMenuOpen((v) => !v)}
          >
            {menuOpen ? <Close size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </div>

      {menuOpen && (
        <div id="mobile-menu" className="mobile-menu" role="dialog" aria-label="Menu">
          <nav className="mobile-menu__nav" aria-label="Mobile">
            <NavLink to="/demo" className="mobile-menu__link" onClick={() => setMenuOpen(false)}>
              Demo
            </NavLink>
            <NavLink to="/help" className="mobile-menu__link" onClick={() => setMenuOpen(false)}>
              Help
            </NavLink>
            <NavLink to="/privacy" className="mobile-menu__link" onClick={() => setMenuOpen(false)}>
              Privacy
            </NavLink>
            <NavLink to="/import" className="mobile-menu__link" onClick={() => setMenuOpen(false)}>
              Import
            </NavLink>
          </nav>
          <div className="mobile-menu__foot">
            <MemoryChip compact onCleared={() => setMenuOpen(false)} />
          </div>
        </div>
      )}
    </header>
  );
}

function SiteFooter() {
  return (
    <footer className="site-footer theme-ink">
      <div className="container">
        <div className="site-footer__top">
          <div className="site-footer__brand">
            <Wordmark size={34} />
            <p className="site-footer__pitch">Your chats, counted. Awards included.</p>
          </div>
          <div className="site-footer__cols">
            <div>
              <h2 className="site-footer__col-title">Make one</h2>
              <ul>
                <li>
                  <Link to="/import">Import an export</Link>
                </li>
                <li>
                  <Link to="/demo">Try the demo</Link>
                </li>
                <li>
                  <Link to="/wrapped">Wrapped</Link>
                </li>
                <li>
                  <Link to="/results">Results explorer</Link>
                </li>
                <li>
                  <Link to="/share">Share cards</Link>
                </li>
              </ul>
            </div>
            <div>
              <h2 className="site-footer__col-title">Read up</h2>
              <ul>
                <li>
                  <Link to="/help">Help &amp; export guide</Link>
                </li>
                <li>
                  <Link to="/privacy">Privacy architecture</Link>
                </li>
                <li>
                  <Link to="/help#methods">How the numbers work</Link>
                </li>
                <li>
                  <a href="https://github.com/Tyrrrz/DiscordChatExporter" target="_blank" rel="noreferrer noopener">
                    DiscordChatExporter <ArrowUpRight size={13} />
                  </a>
                </li>
              </ul>
            </div>
          </div>
        </div>
        <div className="site-footer__bottom">
          <p>© 2026 Yap Wrapped</p>
          <p>Type: Syne, Bricolage Grotesque, Space Grotesk, JetBrains Mono — SIL Open Font License</p>
        </div>
      </div>
    </footer>
  );
}

export function Layout() {
  return (
    <div className="site">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <SiteHeader />
      <main id="main" className="site-main" tabIndex={-1}>
        <Outlet />
      </main>
      <SiteFooter />
    </div>
  );
}
