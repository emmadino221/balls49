import React, { useEffect, useState } from 'react';
import { getPageTitle } from './navigation.js';
import MobileNavigation from './MobileNavigation.jsx';
import SiteHeader from './SiteHeader.jsx';
import SiteFooter from './SiteFooter.jsx';
import AssistantChat from './AssistantChat.jsx';
import SiteAds from './SiteAds.jsx';
import PlanEnding from './PlanEnding.jsx';
import { MemberTools, toolsOf } from '../member-tools.js';
import './app-shell.css';

export default function AppShell({ page, session, darkMode, onToggleTheme, onSignOut, children }) {
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => {
    setMoreOpen(false);
    document.title = page === 'home' ? 'Emmy-Bet: 49ja and football predictions' : `${getPageTitle(page)} | Emmy-Bet`;
  }, [page]);

  useEffect(() => {
    if (!moreOpen) return undefined;
    function closeOnEscape(event) {
      if (event.key === 'Escape') setMoreOpen(false);
    }
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [moreOpen]);

  return <MemberTools.Provider value={toolsOf(session)}><div className="app-shell">
    <SiteHeader page={page} session={session} darkMode={darkMode} onToggleTheme={onToggleTheme} onSignOut={onSignOut} />
    <PlanEnding items={session.user?.endingSoon} />
    <div className="app-main-content" id="main-content">{children}</div>
    <SiteAds page={page} session={session} />
    <SiteFooter session={session} onSignOut={onSignOut} />
    <AssistantChat session={session} />
    <MobileNavigation page={page} session={session} moreOpen={moreOpen}
      onToggleMore={() => setMoreOpen(value => !value)} onCloseMore={() => setMoreOpen(false)} onSignOut={onSignOut} />
  </div></MemberTools.Provider>;
}
