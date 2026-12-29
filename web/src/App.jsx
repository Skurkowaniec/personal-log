import React, { useCallback, useEffect, useState } from 'react';
import { Home, NotebookPen, CalendarDays, MapPin, Search as SearchIcon, Settings as SettingsIcon, Plus, LogOut, BookOpen, ListTodo, MoreHorizontal } from 'lucide-react';
import { api, flushOutbox, outboxCount } from './api.js';
import { AppCtx } from './context.js';
import { useRoute, go } from './router.js';
import { t, useLang, setLanguage } from './i18n.js';
import { applyTheme } from './theme.js';
import Setup from './pages/Setup.jsx';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Journal from './pages/Journal.jsx';
import CalendarPage from './pages/CalendarPage.jsx';
import Locations from './pages/Locations.jsx';
import Search from './pages/Search.jsx';
import Todos from './pages/Todos.jsx';
import Settings from './pages/Settings.jsx';
import QuickAdd from './components/QuickAdd.jsx';

const NAV = [
  { path: '/', label: 'Today', icon: Home, module: null },
  { path: '/entries', label: 'Journal', icon: NotebookPen, module: null },
  { path: '/todos', label: 'To-do', icon: ListTodo, module: null },
  { path: '/calendar', label: 'Calendar', icon: CalendarDays, module: 'calendar' },
  { path: '/locations', label: 'Places', icon: MapPin, module: 'locations' },
  { path: '/search', label: 'Search', icon: SearchIcon, module: null },
];

export default function App() {
  useLang();
  const route = useRoute();
  const [status, setStatus] = useState(null);
  const [offline, setOffline] = useState(false);
  const [pending, setPending] = useState(outboxCount());
  const [toastMsg, setToastMsg] = useState(null);
  const [more, setMore] = useState(false);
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
  useEffect(() => {
    if (!status?.authed) return;
    const tryFlush = () => flushOutbox().then(n => { if (n) toast(t('{n} offline item(s) saved', { n })); }).catch(() => {});
    tryFlush();
    const id = setInterval(tryFlush, 30000);
    return () => clearInterval(id);
  }, [status?.authed, toast]);
  useEffect(() => {
    const k = e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); go('/search'); } };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, []);

  const profile = status?.profile || {};
  useEffect(() => { if (status?.profile) applyTheme(profile.theme || 'system', profile.accent); }, [status?.profile, profile.theme, profile.accent]);
  useEffect(() => { if (profile.language) setLanguage(profile.language); }, [profile.language]);

  if (!status) return <div className="auth muted">{t('Loading…')}</div>;
  if (status.offline && !status.authed) return <div className="auth"><div className="auth-card stack"><h2>{t('Cannot reach Personal Log')}</h2><p className="muted">{t('Check that the app is running on your home PC.')}</p><button className="btn primary" onClick={refresh}>{t('Try again')}</button></div></div>;
  if (!status.setup) return <Setup onDone={refresh} />;
  if (!status.authed) return <Login status={status} onDone={refresh} />;

  const modules = profile.modules || {};
  const nav = NAV.filter(n => !n.module || modules[n.module] !== false);
  const active = p => (p === '/' ? route.path === '/' : route.path.startsWith(p));
  const [section] = route.parts;
  const page = !section ? <Dashboard route={route} />
    : section === 'entries' ? <Journal route={route} />
    : section === 'calendar' ? <CalendarPage route={route} />
    : section === 'locations' ? <Locations route={route} />
    : section === 'search' ? <Search route={route} />
    : section === 'todos' ? <Todos route={route} />
    : section === 'settings' ? <Settings route={route} />
    : <Dashboard route={route} />;
  const initials = (profile.name || '?').split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();

  return (
    <AppCtx.Provider value={{ status, profile, refresh, toast, openQuick: setQuick }}>
      <div className="layout">
        <aside className="sidebar">
          <div className="brand"><span className="logo"><BookOpen className="ico-sm" /></span>{profile.appName || 'Personal Log'}</div>
          <button className="btn primary" style={{ marginBottom: 10 }} onClick={() => setQuick('entry')}><Plus className="ico-sm" />{t('New entry')}</button>
          <div className="side-search" onClick={() => go('/search')}><SearchIcon className="ico-sm" />{t('Search')}<kbd>Ctrl K</kbd></div>
          <nav className="nav">
            {nav.filter(n => n.path !== '/search').map(n => <a key={n.path} href={'#' + n.path} className={active(n.path) ? 'active' : ''}><n.icon className="ico" />{t(n.label)}</a>)}
          </nav>
          <div className="spacer" />
          {pending > 0 && <div className="pill" style={{ alignSelf: 'flex-start', margin: '0 8px 8px' }}>{t('{n} waiting to be saved', { n: pending })}</div>}
          <nav className="nav"><a href="#/settings" className={active('/settings') ? 'active' : ''}><SettingsIcon className="ico" />{t('Settings')}</a></nav>
          <div className="side-foot">
            <span className="avatar">{initials}</span>
            <div className="grow"><div className="title small truncate">{profile.name || t('My journal')}</div><div className="xs faint">{t('Encrypted on this PC')}</div></div>
            <button className="btn ghost icon sm" title={t('Sign out')} onClick={async () => { await api.post('/api/logout'); refresh(); }}><LogOut className="ico-sm" /></button>
          </div>
        </aside>
        <main className="main">
          <div className="page">
            {offline && <div className="banner">{t('Cannot reach the app right now. New entries will be saved when it is back.')}</div>}
            {page}
          </div>
        </main>
      </div>
      <nav className="bottom-nav">
        {['/', '/entries'].map(pth => nav.find(n => n.path === pth)).filter(Boolean).map(n => <a key={n.path} href={'#' + n.path} className={active(n.path) ? 'active' : ''}><n.icon className="ico" />{t(n.label)}</a>)}
        <button aria-label={t('Add')} onClick={() => setQuick('entry')}><span className="add"><Plus className="ico" /></span></button>
        {['/todos', '/calendar'].map(pth => nav.find(n => n.path === pth)).filter(Boolean).map(n => <a key={n.path} href={'#' + n.path} className={active(n.path) ? 'active' : ''}><n.icon className="ico" />{t(n.label)}</a>)}
        <button className={['/locations', '/search', '/settings'].some(active) ? 'active' : ''} onClick={() => setMore(true)}><MoreHorizontal className="ico" />{t('More')}</button>
      </nav>
      {more && <div className="modal-bg" onClick={() => setMore(false)}><div className="modal stack" onClick={e => e.stopPropagation()}>
        {[...nav.filter(n => ['/locations', '/search'].includes(n.path)), { path: '/settings', label: 'Settings', icon: SettingsIcon }].map(n => <a key={n.path} className="btn" style={{ justifyContent: 'flex-start', height: 48 }} href={'#' + n.path} onClick={() => setMore(false)}><n.icon className="ico" />{t(n.label)}</a>)}
        <button className="btn ghost" style={{ justifyContent: 'flex-start', height: 48 }} onClick={async () => { setMore(false); await api.post('/api/logout'); refresh(); }}><LogOut className="ico" />{t('Sign out')}</button>
      </div></div>}
      {quick && <QuickAdd kind={quick} onClose={() => setQuick(null)} toast={toast} />}
      {toastMsg && <div className="toast">{toastMsg}</div>}
    </AppCtx.Provider>
  );
}
