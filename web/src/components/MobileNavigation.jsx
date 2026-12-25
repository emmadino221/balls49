import React from 'react';
import { adminNavigation, moreNavigation, primaryNavigation, isNavigationItemActive } from './navigation.js';
import NavigationIcon from './NavigationIcon.jsx';
import { useMemberTools, visibleItems } from '../member-tools.js';

const mobileItems = primaryNavigation.slice(0, 4);

export default function MobileNavigation({ page, session, moreOpen, onToggleMore, onCloseMore, onSignOut }) {
  const signedIn = Boolean(session.user || session.admin), tools = useMemberTools();
  const moreItems = [
    ...visibleItems(primaryNavigation.slice(4), tools),
    ...(session.admin ? adminNavigation : []),
    ...moreNavigation,
  ];

  return <>
    {moreOpen && <button className="app-mobile-backdrop" type="button" onClick={onCloseMore}
      aria-label="Close more navigation" />}
    <nav className="app-mobile-more" id="mobile-more-navigation" aria-label="More destinations" hidden={!moreOpen}>
      <div className="app-mobile-more-heading"><strong>Menu</strong><button type="button" onClick={onCloseMore} aria-label="Close more navigation">×</button></div>
      <div className="app-mobile-more-links">
        {moreItems.map(item => {
          const active = isNavigationItemActive(item, page);
          return <a key={item.path} href={item.path} className={active ? 'is-active' : ''}
            aria-current={active ? 'page' : undefined} onClick={onCloseMore}>{item.label}</a>;
        })}
        {signedIn
          ? <button className="app-mobile-signout" type="button" onClick={onSignOut}>{session.admin ? 'Exit owner session' : 'Sign out'}</button>
          : <a href="login.html" onClick={onCloseMore}>Log in</a>}
      </div>
      <a className="app-mobile-account-cta" href={signedIn ? 'account.html' : 'free-trial.html'} onClick={onCloseMore}>
        {signedIn ? 'My account' : 'Start free trial'}
      </a>
    </nav>
    <nav className="app-mobile-bottom-nav" aria-label="Primary navigation">
      {mobileItems.map(item => {
        const active = isNavigationItemActive(item, page);
        return <a key={item.path} href={item.path} className={active ? 'is-active' : ''}
          aria-current={active ? 'page' : undefined}>
          <NavigationIcon name={item.icon} /><span>{item.label === 'Virtual football' ? 'Virtual' : item.label}</span>
        </a>;
      })}
      <button type="button" className={moreOpen ? 'is-active' : ''} aria-expanded={moreOpen}
        aria-controls="mobile-more-navigation" onClick={onToggleMore}>
        <NavigationIcon name="more" /><span>More</span>
      </button>
    </nav>
  </>;
}
