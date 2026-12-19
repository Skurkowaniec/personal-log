import React, { useCallback, useEffect, useState } from 'react';
import { api, flushOutbox, outboxCount } from './api.js';
import { AppCtx } from './context.js';
import { useRoute, go } from './router.js';
import { t, useLang, setLanguage } from './i18n.js';
import Setup from './pages/Setup.jsx';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Journal from './pages/Journal.jsx';
import CalendarPage from './pages/CalendarPage.jsx';
import Locations from './pages/Locations.jsx';
import Search from './pages/Search.jsx';
import Settings from './pages/Settings.jsx';
import QuickAdd from './components/QuickAdd.jsx';

const NAV = [
  { path: '/', label: 'Journal', ico: '🏠', module: null },
  { path: '/entries', label: 'Entries', ico: '📝', module: null },
  { path: '/calendar', label: 'Calendar', ico: '📅', module: 'calendar' },
  { path: '/locations', label: 'Places', ico: '📍', module: 'locations' },
  { path: '/search', label: 'Search', ico: '🔎', module: null },
  { path: '/settings', label: 'Settings', ico: '⚙️', module: null },
];

export default function App() {
  useLang();
  const route = useRoute();
  const [status, setStatus] = useState(null);
  const [offline, setOffline] = useState(false);
  const [pending, setPending] = useState(outboxCount());
  const [toastMsg, setToastMsg] = useState(null);
  const [quick, setQuick] = useState(null);

  const toast = useCallback(msg => { setToastMsg(msg); setTimeout(() => setToastMsg(null), 3000); }, []);
  const refresh = useCallback(async () => {
    try { const s = await api.get('/api/status'); setStatus(s); setOffline(false); return s; }
    catch (e) { if (e.offline) { setOffline(true); setStatus(st => st || { offline: true }); } }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => {
    const onAuth = () => refresh();
    const onOutbox = () => setPending(outboxCount());
    window.addEventListener('pl-auth', onAuth);
    window.addEventListener('pl-outbox', onOutbox);
    window.addEventListener('online', refresh);
    return () => { window.removeEventListener('pl-auth', onAuth); window.removeEventListener('pl-outbox', onOutbox); window.removeEventListener('online', refresh); };
  }, [refresh]);
  // Send anything written offline as soon as we're signed in and online.
  useEffect(() => {
    if (!status?.authed) return;
    const tryFlush = () => flushOutbox().then(n => { if (n) toast(t('{n} offline item(s) sent home', { n })); }).catch(() => {});
    tryFlush();
    const id = setInterval(tryFlush, 30000);
    return () => clearInterval(id);
  }, [status?.authed, toast]);
  // PWA shortcuts: /?quick=entry or /?quick=checkin
  useEffect(() => {
    const q = new URLSearchParams(location.search).get('quick');
    if (q) { setQuick(q); history.replaceState(null, '', '/' + location.hash); }
  }, []);

  const profile = status?.profile || {};
  useEffect(() => {
    document.documentElement.dataset.theme = profile.theme === 'dark' ? 'dark' : profile.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    if (profile.accent) document.documentElement.style.setProperty('--accent', profile.accent);
    if (profile.language) setLanguage(profile.language);
  }, [profile.theme, profile.accent, profile.language]);

  if (!status) return <div className="center-screen muted">{t('Loading…')}</div>;

  if (status.offline && !status.authed) {
    // Phone with no connection: only allow writing new entries into the outbox.
    return (
      <div className="center-screen"><div className="card auth-card stack">
        <h2>{t('Your home PC is not reachable')}</h2>
        <p className="muted">{t('You can still write a new entry or check in. It is kept on this device only until it has been sent home.')}</p>
        {pending > 0 && <p className="pill">{t('{n} waiting to be sent', { n: pending })}</p>}
        <div className="row"><button className="btn primary" onClick={() => setQuick('entry')}>{t('New entry')}</button><button className="btn" onClick={() => setQuick('checkin')}>{t("I'm here")}</button><button className="btn" onClick={refresh}>{t('Try again')}</button></div>
        {quick && <QuickAdd kind={quick} offline onClose={() => setQuick(null)} toast={toast} />}
        {toastMsg && <div className="toast">{toastMsg}</div>}
      </div></div>
    );
  }
  if (!status.setup) return <Setup onDone={refresh} />;
  if (!status.authed) return <Login status={status} onDone={refresh} />;

  const modules = profile.modules || {};
  const nav = NAV.filter(n => !n.module || modules[n.module] !== false);
  const active = p => (p === '/' ? route.path === '/' : route.path.startsWith(p));
  let page;
  const [section] = route.parts;
  if (!section) page = <Dashboard route={route} />;
  else if (section === 'entries') page = <Journal route={route} />;
  else if (section === 'calendar') page = <CalendarPage route={route} />;
  else if (section === 'locations') page = <Locations route={route} />;
  else if (section === 'search') page = <Search route={route} />;
  else if (section === 'settings') page = <Settings route={route} />;
  else page = <Dashboard />;

  return (
    <AppCtx.Provider value={{ status, profile, refresh, toast, openQuick: setQuick }}>
      <div className="layout">
        <aside className="sidebar">
          <div className="brand"><span className="dot" /> {profile.appName || 'Personal Log'}</div>
          <nav className="nav stack" style={{ gap: 2 }}>
            {nav.map(n => <a key={n.path} href={'#' + n.path} className={active(n.path) ? 'active' : ''}><span>{n.ico}</span>{t(n.label)}</a>)}
          </nav>
          <div className="spacer" />
          {pending > 0 && <div className="pill" title={t('Written offline, waiting to be sent')}>{t('{n} waiting to be sent', { n: pending })}</div>}
          <button className="btn small" onClick={async () => { await api.post('/api/logout'); refresh(); }}>{t('Sign out')}</button>
        </aside>
        <main className="main">
          {offline && <div className="banner">{t('Cannot reach your home PC. New entries will be sent when it is back.')}</div>}
          {page}
        </main>
      </div>
      <button className="fab" aria-label={t('Add')} onClick={() => setQuick('menu')}>+</button>
      <nav className="bottom-nav">
        {nav.filter(n => n.path !== '/settings' || true).slice(0, 5).map(n => <a key={n.path} href={'#' + n.path} className={active(n.path) ? 'active' : ''}><span className="ico">{n.ico}</span>{t(n.label)}</a>)}
        <a href="#/settings" className={active('/settings') ? 'active' : ''}><span className="ico">⚙️</span>{t('Settings')}</a>
      </nav>
      {quick && <QuickAdd kind={quick} onClose={() => setQuick(null)} toast={toast} />}
      {toastMsg && <div className="toast">{toastMsg}</div>}
    </AppCtx.Provider>
  );
}
