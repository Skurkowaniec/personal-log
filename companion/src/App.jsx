import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Home, NotebookPen, CalendarDays, Settings, Plus, MapPin, Navigation, Share, SquarePlus, QrCode, BookOpen, RefreshCw, Search, LogOut, Smartphone, Download, ListTodo, Check, CalendarClock, Plane, Pencil } from 'lucide-react';
import jsQR from 'jsqr';
import { pairing, pairWithCode, unpair, queue, flush, outbox, fetchSnapshot, exportUnsent, pendingItems, replacePending, cachedTodos, nearbyFromHome, searchFromHome, nearbyOffline, searchOffline } from './store.js';
import { normCode } from './e2e.js';
import { applyTheme, getTheme } from '../../web/src/theme.js';
import Modal from '../../web/src/components/Modal.jsx';
import { Card, Flag, Empty } from '../../web/src/components/ui.jsx';
import { KINDS, todoWhen, todoOnDay, todoOverdue, todoAsEvent } from '../../web/src/todo.js';

const MOODS = ['😀', '🙂', '😐', '😕', '😢', '😠', '😴', '🤒'];
const pad = n => String(n).padStart(2, '0');
const toDay = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => toDay(new Date());
const fmtDay = (s, o = { weekday: 'long', day: 'numeric', month: 'long' }) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString(undefined, o); };
const timeOf = iso => new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
const ago = ts => { if (!ts) return 'never'; const m = Math.round((Date.now() - ts) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

const titlesOn = () => localStorage.getItem('plc-titles') !== '0';

export default function App() {
  const [paired, setPaired] = useState(!!pairing());
  if (!paired) return <Onboarding onPaired={() => setPaired(true)} />;
  return <Main onUnpair={() => { unpair(); setPaired(false); }} />;
}

function Onboarding({ onPaired }) {
  const hashCode = new URLSearchParams(location.hash.slice(1)).get('code') || '';
  const [code, setCode] = useState(hashCode);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [scan, setScan] = useState(false);
  const [skipInstall, setSkipInstall] = useState(!isIOS || standalone);
  const go = async c => {
    setErr(''); setBusy(true);
    try { await pairWithCode(c || code); history.replaceState(null, '', location.pathname); onPaired(); }
    catch (e) { setErr(e.offline ? 'No connection. Try again when you are online.' : e.message); } finally { setBusy(false); }
  };
  const fmt = v => { const n = normCode(v).slice(0, 10); return n.length > 5 ? n.slice(0, 5) + '-' + n.slice(5) : n; };
  return (
    <div className="auth">
      <div className="auth-card stack">
        <div className="brand" style={{ padding: 0 }}><span className="logo"><BookOpen className="ico-sm" /></span>Personal Log</div>
        {!skipInstall ? <>
          <h2 style={{ fontSize: '1.3rem' }}>Add to your Home Screen first</h2>
          <p className="muted small">On iPhone the app must be installed before pairing, so it remembers the connection.</p>
          <div className="install-step"><span className="n">1</span><span>Tap <Share className="ico-sm" style={{ verticalAlign: '-3px' }} /> <b>Share</b> in Safari's toolbar</span></div>
          <div className="install-step"><span className="n">2</span><span>Choose <SquarePlus className="ico-sm" style={{ verticalAlign: '-3px' }} /> <b>Add to Home Screen</b></span></div>
          <div className="install-step"><span className="n">3</span><span>Open <b>Personal Log</b> from your Home Screen and enter the code{hashCode && <> <b className="code">{fmt(hashCode)}</b></>}</span></div>
          <button className="btn ghost sm" onClick={() => setSkipInstall(true)}>Continue in the browser instead</button>
        </> : <>
          <h2 style={{ fontSize: '1.3rem' }}>Connect to your journal</h2>
          <p className="muted small">On your home PC open Personal Log → Settings → Phone and work PC → <b>Connect new device</b>. Then enter the code shown there.</p>
          <input type="text" className="code-input" value={fmt(code)} onChange={e => setCode(e.target.value)} placeholder="XXXXX-XXXXX" autoCapitalize="characters" autoComplete="off" spellCheck={false} />
          {err && <div className="danger small">{err}</div>}
          <button className="btn primary" style={{ height: 46 }} disabled={busy || normCode(code).length !== 10} onClick={() => go()}>{busy ? 'Connecting…' : 'Connect'}</button>
          {navigator.mediaDevices?.getUserMedia && <button className="btn" onClick={() => setScan(true)}><QrCode className="ico-sm" />Scan the QR code instead</button>}
          <p className="xs faint">Everything is end-to-end encrypted between this device and your home PC. Your journal is not stored on this device.</p>
        </>}
      </div>
      {scan && <Scanner onClose={() => setScan(false)} onCode={c => { setScan(false); setCode(c); go(c); }} />}
    </div>
  );
}

function Scanner({ onClose, onCode }) {
  const video = useRef(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let stream, raf, stopped = false;
    const canvas = document.createElement('canvas'); const ctx = canvas.getContext('2d', { willReadFrequently: true });
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }).then(s => {
      stream = s; video.current.srcObject = s; video.current.play();
      const tick = () => {
        if (stopped) return;
        const v = video.current;
        if (v && v.readyState >= 2) {
          canvas.width = v.videoWidth; canvas.height = v.videoHeight; ctx.drawImage(v, 0, 0);
          const r = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
          const m = r?.data && r.data.match(/code=([A-Za-z0-9-]{10,11})/);
          if (m) { onCode(m[1]); return; }
        }
        raf = requestAnimationFrame(tick);
      };
      tick();
    }).catch(() => setErr('Camera not available. Type the code instead.'));
    return () => { stopped = true; cancelAnimationFrame(raf); stream?.getTracks().forEach(t => t.stop()); };
  }, [onCode]);
  return <Modal title="Scan the QR code" onClose={onClose}>{err ? <div className="danger">{err}</div> : <video ref={video} className="scan" playsInline muted />}</Modal>;
}

function Main({ onUnpair }) {
  const [tab, setTab] = useState('today');
  const [snap, setSnap] = useState(null);
  const [conn, setConn] = useState('connecting'); // connecting | online | home-off | locked | not-found | offline
  const [online, setOnline] = useState(navigator.onLine);
  const [pending, setPending] = useState(outbox());
  const [items, setItems] = useState([]); // pending, decrypted in memory
  const [cached, setCached] = useState([]); // open to-dos kept on this device
  const [lastContact, setLastContact] = useState(+localStorage.getItem('plc-last-contact') || 0);
  const [sheet, setSheet] = useState(new URLSearchParams(location.search).get('a'));
  const [toast, setToast] = useState('');
  const say = m => { setToast(m); setTimeout(() => setToast(''), 2800); };

  const reloadLocal = useCallback(async () => { setPending(outbox()); setItems(await pendingItems().catch(() => [])); setCached(await cachedTodos()); }, []);
  const refresh = useCallback(async () => {
    try { await flush(); } catch {}
    try {
      setSnap(await fetchSnapshot()); setConn('online'); setOnline(true);
      const t = Date.now(); localStorage.setItem('plc-last-contact', String(t)); setLastContact(t);
    } catch (e) {
      if (e.status === 401) { say('This device was disconnected from the home PC.'); onUnpair(); return; }
      setSnap(null);
      if (e.offline) { setConn('offline'); setOnline(false); }
      else { setOnline(true); setConn(e.status === 503 ? 'locked' : e.homeOffline && !e.lastSeen ? 'not-found' : 'home-off'); }
    }
    reloadLocal();
  }, [onUnpair, reloadLocal]);
  useEffect(() => {
    refresh();
    const onVis = () => document.visibilityState === 'visible' && refresh();
    const id = setInterval(() => document.visibilityState === 'visible' && refresh(), 30000);
    document.addEventListener('visibilitychange', onVis); window.addEventListener('online', refresh); window.addEventListener('plc-outbox', reloadLocal);
    if (location.search) history.replaceState(null, '', location.pathname);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', onVis); window.removeEventListener('online', refresh); window.removeEventListener('plc-outbox', reloadLocal); };
  }, [refresh, reloadLocal]);
  useEffect(() => { if (snap?.profile) localStorage.setItem('plc-titles', snap.profile.entryTitles === false ? '0' : '1'); }, [snap?.profile?.entryTitles]);
  useEffect(() => { if (snap?.profile && !localStorage.getItem('plc-theme-own')) applyTheme(snap.profile.theme || 'system', snap.profile.accent); }, [snap?.profile?.theme, snap?.profile?.accent]);

  const homeOnline = conn === 'online';
  const saved = async (kind, item, msg) => { const r = await queue(kind, item); if (msg) say(msg); setTimeout(refresh, 1200); return r; };
  // Entries and places: what home has + what is still waiting here.
  const waiting = kind => items.filter(i => i.kind === kind).map(i => ({ ...i.item, pending: true, msgId: i.msgId }));
  const mergeDays = snap?.profile?.mergeDays !== false;
  // An edit made here (same id as home's entry) replaces home's text; anything else is new text.
  const homeEntries = (snap?.entries || []).map(e => ({ ...e, ...waiting('entry').find(w => w.id === e.id) }));
  const newHere = waiting('entry').filter(w => !homeEntries.some(e => e.id === w.id));
  const entries = mergeDays ? byDayEntries([...homeEntries, ...newHere]) : [...newHere, ...homeEntries];
  const places = [...(snap?.locations || []), ...waiting('location')];
  // To-dos: home's list (or the copy kept here) with changes made here on top.
  const todos = (() => {
    const m = new Map((snap?.todos || cached).map(t => [t.id, t]));
    for (const t of waiting('todo')) m.set(t.id, { ...m.get(t.id), ...t });
    return [...m.values()].filter(t => !t.deleted);
  })();
  const statusText = { connecting: 'Connecting…', online: 'Home PC connected', offline: 'No internet', locked: 'Home PC is locked', 'not-found': 'Home PC is off', 'home-off': 'Home PC is off' }[conn];
  const write = day => setSheet({ entry: day || today() });
  const ctx = { write, mergeDays, snap, pending, refresh, open: setSheet, say, conn, entries, places, todos, saved, homeOnline, lastContact };

  return (
    <div className="c-shell">
      <div className="c-top">
        <div className="brand" style={{ padding: 0 }}><span className="logo"><BookOpen className="ico-sm" /></span>{snap?.profile?.appName || 'Personal Log'}</div>
        <div className="row" style={{ gap: 6 }}>
          <button className="c-status" onClick={refresh} title="Refresh">
            <span className={'dot' + (homeOnline ? '' : ' off')} />{statusText}
            {pending.length > 0 && <span className="sending">· {pending.length} to send</span>}
          </button>
          <button className={'btn ghost icon sm' + (tab === 'settings' ? ' active' : '')} onClick={() => setTab('settings')} aria-label="Settings"><Settings className="ico-sm" /></button>
        </div>
      </div>
      {!homeOnline && conn !== 'connecting' && <HomeNote conn={conn} lastContact={lastContact} />}
      {tab === 'today' && <Today {...ctx} />}
      {tab === 'journal' && <Journal {...ctx} />}
      {tab === 'todos' && <Todos {...ctx} />}
      {tab === 'calendar' && <Agenda {...ctx} />}
      {tab === 'settings' && <SettingsTab {...ctx} onUnpair={onUnpair} />}

      <nav className="c-tabs">
        <button className={tab === 'today' ? 'active' : ''} onClick={() => setTab('today')}><Home className="ico" />Today</button>
        <button className={tab === 'journal' ? 'active' : ''} onClick={() => setTab('journal')}><NotebookPen className="ico" />Journal</button>
        <button onClick={() => write()} aria-label="Write"><span className="add"><Plus className="ico" /></span></button>
        <button className={tab === 'todos' ? 'active' : ''} onClick={() => setTab('todos')}><ListTodo className="ico" />To-do</button>
        <button className={tab === 'calendar' ? 'active' : ''} onClick={() => setTab('calendar')}><CalendarDays className="ico" />Calendar</button>
      </nav>

      {sheet?.entry && <EntrySheet day={sheet.entry} entries={entries} homeEntries={homeEntries} homeOnline={homeOnline} mergeDays={mergeDays} switchTo={setSheet} onClose={() => setSheet(null)} onSave={item => item ? saved('entry', item, homeOnline ? 'Sent to your home PC' : 'Saved on this device; it goes home when your home PC is on') : (say('Changes saved'), refresh())} />}
      {sheet === 'checkin' && <CheckinSheet homeOnline={homeOnline} onClose={() => setSheet(null)} onSave={item => saved('location', item, `Added: ${item.name}`)} />}
      {sheet === 'todo' && <TodoSheet onClose={() => setSheet(null)} onSave={item => saved('todo', item, 'To-do added')} />}
      {toast && <div className="toast" style={{ bottom: 100 }}>{toast}</div>}
    </div>
  );
}

function HomeNote({ conn, lastContact }) {
  const msg = {
    offline: 'This device has no internet. Everything you add is kept here and sent later.',
    locked: 'Personal Log is open on your home PC but locked. Unlock it there to sync.',
    'not-found': 'Your home PC has not been online with Personal Log open for a while. What you add is kept here, encrypted, and sent when it is.',
    'home-off': 'Your home PC is not answering (off, asleep or Personal Log closed). What you add is kept here, encrypted, and sent when it is back.',
  }[conn];
  return <div className="note small" style={{ marginBottom: 12 }}>{msg}{lastContact ? ` Last synced ${ago(lastContact)}.` : ''}</div>;
}

// One entry per day: home's entry with what is still waiting here added below it.
function byDayEntries(list) {
  const m = new Map();
  for (const e of list) {
    const cur = m.get(e.day);
    const part = { id: e.id, msgId: e.msgId, home: !e.pending };
    if (!cur) { m.set(e.day, { ...e, parts: [part] }); continue; }
    cur.parts.push(part);
    cur.body = [cur.body?.trim(), e.body?.trim()].filter(Boolean).join('\n\n');
    cur.tags = [...new Set([...(cur.tags || []), ...(e.tags || [])])];
    cur.pending = cur.pending || e.pending; cur.mood ||= e.mood; cur.title ||= e.title;
  }
  return [...m.values()];
}
const Pending = () => <span className="sending">waiting to be sent</span>;
const EntryCard = ({ e, clamp = 6, onOpen }) => (
  <div className="entry-card" role="button" tabIndex={0} style={{ cursor: 'pointer' }} onClick={onOpen}>
    {(e.mood || (titlesOn() && e.title)) && <div className="title">{e.mood} {titlesOn() ? e.title : ''}</div>}
    <div className="preview" style={{ WebkitLineClamp: clamp }}>{e.body}</div>
    {(e.tags?.length > 0 || e.pending) && <div className="row" style={{ marginTop: 6 }}>{(e.tags || []).map(t => <span key={t} className="tag">#{t}</span>)}{e.pending && <Pending />}</div>}
  </div>);

function Today({ write, snap, open, conn, entries, places, todos, saved }) {
  const d = today();
  const dayEntries = entries.filter(e => e.day === d);
  const dayPlaces = places.filter(l => l.day === d);
  const events = (snap?.events || []).filter(e => (e.all_day ? e.start <= d && (e.end ? e.end > d : e.start === d) : toDay(new Date(e.start)) === d));
  const dueTodos = todos.filter(t => !t.done && todoOnDay(t, d)).slice(0, 6);
  const name = snap?.profile?.name;
  const h = new Date().getHours();
  return (
    <div className="stack" style={{ gap: 16 }}>
      <div>
        <div className="eyebrow">{h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'}{name ? `, ${name}` : ''}</div>
        <h1>{fmtDay(d)}</h1>
      </div>
      <div className="grid cols-2" style={{ gridTemplateColumns: '1fr 1fr' }}>
        <button className="c-big-btn" onClick={() => write(d)}><span className="ic"><NotebookPen className="ico" /></span><div className="title">Write</div></button>
        <button className="c-big-btn" onClick={() => open('checkin')}><span className="ic"><Navigation className="ico" /></span><div className="title">Add place</div></button>
      </div>
      <Card title="Journal" icon={NotebookPen}>
        {!dayEntries.length ? <div className="click" onClick={() => write(d)}><Empty>Nothing written today. Tap to write.</Empty></div> : dayEntries.map(e => <EntryCard key={e.id} e={e} onOpen={() => write(d)} />)}
      </Card>
      <Card title="Where I was" icon={MapPin}>
        {!dayPlaces.length ? <Empty>No places yet today.</Empty> :
          <ul className="vtl">{dayPlaces.map(l => <li key={l.id}><div className="place-name">{l.name} <Flag cc={l.cc} /></div><div className="place-meta">{[l.arrived, l.region, l.country].filter(Boolean).join(' · ')}</div>{l.pending && <Pending />}</li>)}</ul>}
      </Card>
      <Card title="To-do" icon={ListTodo}>
        {!dueTodos.length ? <Empty>Nothing due.</Empty> : <ul className="list">{dueTodos.map(t => <TodoRow key={t.id} t={t} saved={saved} />)}</ul>}
      </Card>
      {snap && <Card title="Appointments" icon={CalendarDays}>
        {!events.length ? <Empty>Nothing scheduled.</Empty> : <ul className="list">{events.map(ev => (
          <li key={ev.id}><div className="ev"><span className="time">{ev.all_day ? 'All day' : timeOf(ev.start)}</span><span className="bar" style={{ background: ev.color }} /><div className="grow"><div className="title truncate">{ev.title}</div><div className="xs faint truncate">{[ev.location, ev.calendar_name].filter(Boolean).join(' · ')}</div></div></div></li>))}</ul>}
      </Card>}
    </div>
  );
}

function Journal({ entries, write }) {
  const [q, setQ] = useState('');
  const fold = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const list = entries.filter(e => !q || fold(e.title + ' ' + e.body + ' ' + (e.tags || []).join(' ')).includes(fold(q))).sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0));
  let last = '';
  return (
    <div className="stack" style={{ gap: 14 }}>
      <div><div className="eyebrow">Last 60 days</div><h1>Journal</h1></div>
      <div style={{ position: 'relative' }}><Search className="ico-sm faint" style={{ position: 'absolute', left: 12, top: 12 }} /><input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search recent entries" style={{ paddingLeft: 36 }} /></div>
      <section className="card">
        {!list.length ? <Empty>{q ? 'Nothing found.' : 'No entries yet.'}</Empty> : list.map(e => {
          const head = e.day !== last ? (last = e.day, <h3 style={{ marginTop: 14 }}>{fmtDay(e.day, { weekday: 'short', day: 'numeric', month: 'short' })}</h3>) : null;
          return <React.Fragment key={e.id}>{head}<EntryCard e={e} clamp={4} onOpen={() => write(e.day)} /></React.Fragment>;
        })}
      </section>
      <p className="xs faint">Older entries and full search are on your home PC.</p>
    </div>
  );
}

const KIND_ICON = { appointment: CalendarClock, trip: Plane };
function TodoRow({ t, saved }) {
  const overdue = todoOverdue(t, today());
  const Icon = KIND_ICON[t.kind];
  return (
    <li className="todo-row">
      <button className={'todo-check' + (t.done ? ' on' : '')} aria-label={t.done ? 'Mark as not done' : 'Mark as done'} onClick={() => saved('todo', { ...t, pending: undefined, done: !t.done, done_at: t.done ? null : new Date().toISOString() })}>{t.done && <Check className="ico-sm" />}</button>
      <div className="grow"><div className={'title' + (t.done ? ' done' : '')}>{Icon && <Icon className="ico-sm kind-ico" />}{t.title}</div>
        <div className={'xs ' + (overdue ? 'danger' : 'faint')}>{overdue ? 'Overdue · ' : ''}{[todoWhen(t), t.note].filter(Boolean).join(' · ')}{t.pending && <> <Pending /></>}</div></div>
    </li>);
}
function Todos({ todos, saved, open }) {
  const key = t => (t.due || '9999') + (t.time || '99');
  const openList = todos.filter(t => !t.done).sort((a, b) => key(a) < key(b) ? -1 : 1);
  const done = todos.filter(t => t.done);
  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="row between"><div><div className="eyebrow">On all your devices</div><h1>To-do</h1></div><button className="btn primary" onClick={() => open('todo')}><Plus className="ico-sm" />New</button></div>
      <section className="card">{!openList.length ? <Empty>All done.</Empty> : <ul className="list">{openList.map(t => <TodoRow key={t.id} t={t} saved={saved} />)}</ul>}</section>
      {done.length > 0 && <section className="card"><h3>Done</h3><ul className="list">{done.map(t => <TodoRow key={t.id} t={t} saved={saved} />)}</ul></section>}
      <p className="xs faint">Open to-dos are kept on this device, encrypted, so they work while your home PC is off. Finished ones are removed once your home PC has them.</p>
    </div>
  );
}
function TodoSheet({ onClose, onSave }) {
  const [f, setF] = useState({ title: '', kind: 'task', due: '', time: '', due_end: '', note: '' });
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  const ok = f.title.trim() && (f.kind === 'task' || f.due);
  const save = () => {
    onSave({ title: f.title.trim(), kind: f.kind, due: f.due || null, time: f.kind !== 'trip' ? f.time || null : null, due_end: f.kind === 'trip' ? (f.due_end && f.due_end >= f.due ? f.due_end : f.due) : null, note: f.note, done: false });
    onClose();
  };
  const trip = f.kind === 'trip';
  return (
    <Modal title={trip ? 'New trip' : f.kind === 'appointment' ? 'New appointment' : 'New to-do'} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!ok} onClick={save}>Add</button></>}>
      <div className="seg" style={{ alignSelf: 'flex-start' }}>{KINDS.map(([k, l]) => <button key={k} type="button" className={f.kind === k ? 'active' : ''} onClick={() => set('kind', k)}>{l}</button>)}</div>
      <input type="text" autoFocus value={f.title} onChange={e => set('title', e.target.value)} onKeyDown={e => e.key === 'Enter' && ok && save()} placeholder={trip ? 'Where to?' : f.kind === 'appointment' ? 'What is the appointment?' : 'What needs doing?'} />
      <div className="row"><label className="small muted" style={{ width: 60 }}>{trip ? 'From' : 'Date'}</label><input type="date" value={f.due} onChange={e => set('due', e.target.value)} style={{ flex: 1 }} /></div>
      {trip
        ? <div className="row"><label className="small muted" style={{ width: 60 }}>To</label><input type="date" value={f.due_end} min={f.due || undefined} onChange={e => set('due_end', e.target.value)} style={{ flex: 1 }} /></div>
        : <div className="row"><label className="small muted" style={{ width: 60 }}>Hour</label><input type="time" value={f.time} onChange={e => set('time', e.target.value)} style={{ flex: 1 }} /></div>}
      <input type="text" value={f.note} onChange={e => set('note', e.target.value)} placeholder="Note (optional)" />
    </Modal>
  );
}

const nextDay = d => { const [y, m, dd] = d.split('-').map(Number); return new Date(Date.UTC(y, m - 1, dd + 1)).toISOString().slice(0, 10); };
function Agenda({ snap, todos }) {
  const byDay = {};
  const evs = [...(todos || []).filter(t => !t.done && t.due && t.kind && t.kind !== 'task').map(t => todoAsEvent(t, 'var(--accent)')), ...(snap?.events || [])];
  for (const ev of evs) {
    if (ev.all_day) { for (let d = ev.start; d < (ev.end || ev.start + 'x'); d = nextDay(d)) if (d >= today()) (byDay[d] ||= []).push(ev); }
    else { const d = toDay(new Date(ev.start)); if (d >= today()) (byDay[d] ||= []).push(ev); }
  }
  for (const d in byDay) byDay[d].sort((a, b) => (b.all_day - a.all_day) || (a.start < b.start ? -1 : 1));
  const days = Object.keys(byDay).sort();
  return (
    <div className="stack" style={{ gap: 14 }}>
      <div><div className="eyebrow">Next two weeks</div><h1>Calendar</h1></div>
      {!days.length ? <section className="card"><Empty>No upcoming appointments.</Empty></section> : days.map(d => (
        <section key={d} className="card"><h3>{d === today() ? 'Today' : fmtDay(d, { weekday: 'long', day: 'numeric', month: 'short' })}</h3>
          <ul className="list">{byDay[d].map(ev => <li key={ev.id}><div className="ev"><span className="time">{ev.all_day ? 'All day' : timeOf(ev.start)}</span><span className="bar" style={{ background: ev.color }} /><div className="grow"><div className="title truncate">{ev.title}</div><div className="xs faint truncate">{[ev.location, ev.calendar_name].filter(Boolean).join(' · ')}</div></div></div></li>)}</ul>
        </section>))}
    </div>
  );
}

function SettingsTab({ onUnpair, refresh, pending, say }) {
  const p = pairing();
  const [theme, setTheme] = useState(getTheme().theme);
  return (
    <div className="stack" style={{ gap: 14 }}>
      <div><div className="eyebrow">This device</div><h1>Settings</h1></div>
      <Card title="Appearance">
        <div className="seg">{[['system', 'Auto'], ['light', 'Light'], ['dark', 'Dark']].map(([v, l]) => <button key={v} className={theme === v ? 'active' : ''} onClick={() => { setTheme(v); applyTheme(v); localStorage.setItem('plc-theme-own', '1'); }}>{l}</button>)}</div>
      </Card>
      <Card title="Unsent entries" icon={Download}>
        <div className="small muted">{pending.length ? `${pending.length} ${pending.length === 1 ? 'item is' : 'items are'} waiting on this device for your home PC.` : 'Everything has reached your home PC.'}</div>
        <div className="xs faint" style={{ marginTop: 6 }}>Save them as a file to be safe, for example before clearing this browser. On the home PC open Settings → Backups and export → Import. Items sent later are not duplicated. The file is not encrypted, so keep it somewhere private.</div>
        <button className="btn" style={{ marginTop: 12 }} disabled={!pending.length} onClick={async () => { try { const n = await exportUnsent(); if (n) say(`Saved ${n} unsent ${n === 1 ? 'item' : 'items'}`); } catch { say('Could not save the file'); } }}><Download className="ico-sm" />Download unsent entries</button>
      </Card>
      <Card title="Connection" icon={Smartphone}>
        <div className="small muted">Connected as <b>{p?.name}</b> since {p?.pairedAt ? new Date(p.pairedAt).toLocaleDateString() : '—'}.</div>
        <div className="xs faint" style={{ marginTop: 6 }}>End-to-end encrypted. Only your home PC can read what this device sends.</div>
        <div className="row" style={{ marginTop: 14 }}>
          <button className="btn" onClick={refresh}><RefreshCw className="ico-sm" />Sync now</button>
          <button className="btn danger" onClick={async () => { if (pending.length && confirm(`${pending.length} unsent items would be lost. Download them first?`)) await exportUnsent().catch(() => {}); if (confirm('Disconnect this device?')) onUnpair(); }}><LogOut className="ico-sm" />Disconnect</button>
        </div>
      </Card>
    </div>
  );
}

// Write straight away. If the day already has an entry, what you type is added to it.
function EntrySheet({ day, entries, homeEntries, homeOnline, mergeDays, switchTo, onClose, onSave }) {
  const [e, setE] = useState({ day, title: '', body: '', mood: null, tags: '' });
  const [editing, setEditing] = useState(null); // the day's entry, opened for changes
  const existing = mergeDays ? entries.find(x => x.day === e.day) : null;
  const editable = existing || null;
  if (editing) return <EditEntry entry={editing} homeOnline={homeOnline} onClose={onClose} onSave={onSave} back={() => setEditing(null)} />;
  const ok = e.body.trim() || e.title.trim();
  const save = () => { onSave({ day: e.day, title: existing ? '' : e.title, body: e.body.trim(), mood: existing ? null : e.mood, tags: e.tags.split(',').map(s => s.trim()).filter(Boolean) }); onClose(); };
  return (
    <Modal title={e.day === today() ? 'Today' : fmtDay(e.day, { weekday: 'short', day: 'numeric', month: 'short' })} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!ok} onClick={save}>{existing ? 'Add' : 'Save'}</button></>}>
      <div className="row" style={{ gap: 6 }}>
        {editable && <button className="btn soft sm" onClick={() => setEditing(editable)}><Pencil className="ico-sm" />Edit</button>}
        <button className="btn soft sm" onClick={() => switchTo('checkin')}><Navigation className="ico-sm" />Place</button>
        <button className="btn soft sm" onClick={() => switchTo('todo')}><ListTodo className="ico-sm" />To-do</button>
      </div>
      <input type="date" value={e.day} onChange={x => x.target.value && setE({ ...e, day: x.target.value })} />
      {existing && <div className="day-so-far" title="Tap to edit" onClick={() => setEditing(existing)} ref={el => { if (el) el.scrollTop = el.scrollHeight; }}>{[existing.mood, existing.body].filter(Boolean).join(' ')}</div>}
      {!existing && titlesOn() && <input type="text" value={e.title} onChange={x => setE({ ...e, title: x.target.value })} placeholder="Title (optional)" />}
      <textarea value={e.body} autoFocus onChange={x => setE({ ...e, body: x.target.value })} placeholder={existing ? 'Add to this day…' : 'What did you do?'} style={{ minHeight: existing ? 140 : 180 }} />
      {!existing && <div className="row" style={{ gap: 2 }}>{MOODS.map(m => <button key={m} className={'mood-btn' + (e.mood === m ? ' on' : '')} onClick={() => setE({ ...e, mood: e.mood === m ? null : m })}>{m}</button>)}</div>}
      <input type="text" value={e.tags} onChange={x => setE({ ...e, tags: x.target.value })} placeholder="Tags, comma separated" />
    </Modal>
  );
}

// Change the day's text, title, mood or tags. Sent home like anything else; the newest change wins.
// Change the day's text, title, mood or tags.
// Home's entry is replaced (the newest change wins); text still waiting on this device is rewritten before it is sent.
function EditEntry({ entry, homeOnline, onClose, onSave, back }) {
  const [e, setE] = useState({ ...entry, tags: (entry.tags || []).join(', ') });
  const parts = entry.parts || [{ id: entry.id, msgId: entry.msgId, home: !entry.pending }];
  const home = parts.find(p => p.home);
  const waitingHere = parts.filter(p => p.msgId).map(p => p.msgId);
  const save = async () => {
    const item = { id: home ? home.id : parts[0].id, day: entry.day, title: e.title || '', body: e.body.trim(), mood: e.mood || null, tags: e.tags.split(',').map(s => s.trim()).filter(Boolean) };
    if (waitingHere.length) await replacePending(waitingHere, 'entry', item);
    onSave(waitingHere.length ? null : item, item); onClose();
  };
  return (
    <Modal title={'Edit · ' + fmtDay(entry.day, { weekday: 'short', day: 'numeric', month: 'short' })} onClose={onClose} footer={<><button className="btn" onClick={back}>Back</button><button className="btn primary" disabled={!e.body.trim() && !e.title} onClick={save}>Save changes</button></>}>
      {!home && !homeOnline && <div className="note small">Your home PC is not connected, so only what you wrote on this device is shown here. Earlier text for this day stays on the home PC, and what you save here is added to it.</div>}
      {titlesOn() && <input type="text" value={e.title || ''} onChange={x => setE({ ...e, title: x.target.value })} placeholder="Title (optional)" />}
      <textarea value={e.body} autoFocus onChange={x => setE({ ...e, body: x.target.value })} style={{ minHeight: '40dvh' }} />
      <div className="row" style={{ gap: 2 }}>{MOODS.map(m => <button key={m} className={'mood-btn' + (e.mood === m ? ' on' : '')} onClick={() => setE({ ...e, mood: e.mood === m ? null : m })}>{m}</button>)}</div>
      <input type="text" value={e.tags} onChange={x => setE({ ...e, tags: x.target.value })} placeholder="Tags, comma separated" />
    </Modal>
  );
}

function CheckinSheet({ homeOnline, onClose, onSave }) {
  const [gps, setGps] = useState({ busy: true });
  const [choices, setChoices] = useState([]);
  const [picked, setPicked] = useState(null);
  const [q, setQ] = useState('');
  const [found, setFound] = useState([]);
  const [note, setNote] = useState('');
  const [day, setDay] = useState(today());
  const [time, setTime] = useState(() => { const n = new Date(); return `${pad(n.getHours())}:${pad(n.getMinutes())}`; });
  useEffect(() => {
    if (!navigator.geolocation) { setGps({ error: 'Location is not available here. Search for the place instead.' }); return; }
    navigator.geolocation.getCurrentPosition(async pos => {
      const { latitude: lat, longitude: lon, accuracy } = pos.coords;
      setGps({ lat, lon, accuracy });
      // The home PC knows 135,000 places, including small towns; offline we fall back to bigger towns.
      let list = [];
      if (homeOnline) try { list = await nearbyFromHome(lat, lon); } catch {}
      if (!list.length) try { list = await nearbyOffline(lat, lon); } catch {}
      setChoices(list); setPicked(list[0] || null);
    }, e => setGps({ error: e.code === 1 ? 'Location permission is off. Search for the place instead.' : 'Could not get your location. Search for the place instead.' }), { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
  }, [homeOnline]);
  useEffect(() => {
    if (q.trim().length < 2) { setFound([]); return; }
    let stop = false;
    const id = setTimeout(async () => {
      let list = [];
      if (homeOnline) try { list = await searchFromHome(q); } catch {}
      if (!list.length) try { list = await searchOffline(q); } catch {}
      if (!stop) setFound(list);
    }, 250);
    return () => { stop = true; clearTimeout(id); };
  }, [q, homeOnline]);
  const choose = p => { setPicked(p); setQ(''); setFound([]); };
  const save = () => {
    const p = picked || { name: q.trim() };
    const coords = picked && gps.lat != null && choices.includes(picked) ? { lat: gps.lat, lon: gps.lon } : (p.lat != null ? { lat: p.lat, lon: p.lon } : {});
    onSave({ day, arrived: day === today() ? time : time || null, note, name: p.name, region: p.region, country: p.country, cc: p.cc, ...coords }); onClose();
  };
  const Opt = ({ p }) => <button className={'place-opt' + (picked === p ? ' on' : '')} onClick={() => choose(p)}><Flag cc={p.cc} /><span className="grow"><b>{p.name}</b> <span className="xs faint">{[p.region, p.country].filter(Boolean).join(', ')}</span></span>{p.distanceKm != null && <span className="xs faint">{p.distanceKm} km</span>}</button>;
  return (
    <Modal title="Add a place" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!picked && !q.trim()} onClick={save}>Add {picked ? picked.name : q.trim() || 'place'}</button></>}>
      <div style={{ position: 'relative' }}><Search className="ico-sm faint" style={{ position: 'absolute', left: 12, top: 12 }} />
        <input type="search" value={q} onChange={e => { setQ(e.target.value); setPicked(null); }} placeholder="Type any city or town" style={{ paddingLeft: 36 }} /></div>
      {q.trim().length >= 2 && <div className="place-opts">{found.map((p, i) => <Opt key={'f' + i} p={p} />)}
        <button className={'place-opt' + (!picked ? ' on' : '')} onClick={() => setPicked(null)}><Plus className="ico-sm" /><span className="grow">Use "<b>{q.trim()}</b>" as typed</span></button></div>}
      {!q && <>
        <div className="xs faint">{gps.busy ? 'Finding your location…' : gps.error ? gps.error : `Near you (GPS accurate to about ${Math.round(gps.accuracy)} m). Tap the right one:`}</div>
        {choices.length > 0 && <div className="place-opts">{choices.map((p, i) => <Opt key={'n' + i} p={p} />)}</div>}
      </>}
      <div className="row"><input type="date" value={day} onChange={e => setDay(e.target.value)} style={{ flex: 1 }} /><input type="time" value={time} onChange={e => setTime(e.target.value)} style={{ width: 120 }} /></div>
      <input type="text" value={note} onChange={e => setNote(e.target.value)} placeholder="Note (optional)" />
    </Modal>
  );
}
