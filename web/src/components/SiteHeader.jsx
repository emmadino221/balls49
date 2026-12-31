import React, { useEffect, useRef, useState } from 'react';
import { adminNavigation, moreNavigation, primaryNavigation, isNavigationItemActive } from './navigation.js';
import ThemeToggle from './ThemeToggle.jsx';
import Logo from './Logo.jsx';
import { useMemberTools, visibleItems } from '../member-tools.js';

const byPage = page => primaryNavigation.find(item => item.page === page);
const mainItems = ['home', 'predictions', 'football', 'basketball', 'virtual-football', 'history', 'time-analysis', 'gap-analysis', 'record'].map(byPage);
const moreItems = [...primaryNavigation.filter(item => !mainItems.includes(item) && item.page !== 'account'), ...moreNavigation];

function MenuLink({ item, page, ...rest }) {
  const active = isNavigationItemActive(item, page);
  return <a href={item.path} className={active ? 'is-active' : undefined} aria-current={active ? 'page' : undefined} {...rest}>{item.label}</a>;
}

// A menu that opens on click and closes on Escape, on a click elsewhere, or once a link is chosen.
function DropMenu({ label, items, page }) {
  const [open, setOpen] = useState(false);
  const root = useRef(null), button = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const outside = event => { if (!root.current?.contains(event.target)) setOpen(false); };
    const escape = event => { if (event.key === 'Escape') { setOpen(false); button.current?.focus(); } };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, [open]);
  const active = items.some(item => isNavigationItemActive(item, page));
  const id = `menu-${label.toLowerCase()}`;
  return <div className="nav-menu" ref={root}>
    <button type="button" ref={button} className={active ? 'is-active' : undefined} aria-expanded={open} aria-controls={id}
      onClick={() => setOpen(value => !value)}>
      {label}
      <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg>
    </button>
    <div className="nav-menu-list" id={id} hidden={!open}>
      {items.map(item => <MenuLink key={item.path} item={item} page={page} onClick={() => setOpen(false)} />)}
    </div>
  </div>;
}

export default function SiteHeader({ page, session, darkMode, onToggleTheme, onSignOut }) {
  const signedIn = Boolean(session.user || session.admin), tools = useMemberTools();
  return <header className="top-bar">
    <div className="top-bar-row">
      <Logo />
      <div className="top-bar-actions">
        <ThemeToggle darkMode={darkMode} onToggle={onToggleTheme} />
        <a className="top-bar-link" href={signedIn ? 'account.html' : 'login.html'}>{signedIn ? 'My account' : 'Log in'}</a>
        {signedIn
          ? <button className="top-bar-link top-bar-signout" type="button" onClick={onSignOut}>{session.admin ? 'Exit owner session' : 'Sign out'}</button>
          : <a className="top-bar-trial" href="free-trial.html">Free trial</a>}
      </div>
    </div>
    <nav className="top-nav" aria-label="Main navigation">
      <div className="top-nav-row">
        <div className="top-nav-links">{mainItems.map(item => <MenuLink key={item.path} item={item} page={page} />)}</div>
        <DropMenu label="More" items={visibleItems(moreItems, tools)} page={page} />
        {session.admin && <DropMenu label="Owner" items={adminNavigation} page={page} />}
      </div>
    </nav>
  </header>;
}
