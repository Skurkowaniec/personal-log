import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Home, NotebookPen, CalendarDays, Settings, Plus, MapPin, Navigation, Share, SquarePlus, QrCode, BookOpen, RefreshCw, Search, LogOut, Smartphone, Download } from 'lucide-react';
import jsQR from 'jsqr';
import { pairing, pairWithCode, unpair, queue, flush, outbox, fetchSnapshot, nearestCity, exportUnsent } from './store.js';
import { normCode } from './e2e.js';
import { applyTheme, getTheme } from '../../web/src/theme.js';
import Modal from '../../web/src/components/Modal.jsx';
import { Card, Flag, Empty } from '../../web/src/components/ui.jsx';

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
  const [conn, setConn] = useState('connecting'); // connecting | online | home-off | offline
  const [online, setOnline] = useState(navigator.onLine);
  const [pending, setPending] = useState(outbox());
  const [sheet, setSheet] = useState(new URLSearchParams(location.search).get('a'));
  const [toast, setToast] = useState('');
  const say = m => { setToast(m); setTimeout(() => setToast(''), 2800); };

  const refresh = useCallback(async () => {
    try { await flush(); } catch {}
    try { setSnap(await fetchSnapshot()); setConn('online'); setOnline(true); }
    catch (e) {
      if (e.status === 401) { say('This device was disconnected from the home PC.'); onUnpair(); return; }
      if (e.offline) { setConn('offline'); setOnline(false); } else { setConn('home-off'); setOnline(true); }
    }
  }, [onUnpair]);
  useEffect(() => {
    refresh();
    const onVis = () => document.visibilityState === 'visible' && refresh();
    const onOut = () => setPending(outbox());
    const id = setInterval(() => document.visibilityState === 'visible' && refresh(), 30000);
    document.addEventListener('visibilitychange', onVis); window.addEventListener('online', refresh); window.addEventListener('plc-outbox', onOut);
    if (location.search) history.replaceState(null, '', location.pathname);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', onVis); window.removeEventListener('online', refresh); window.removeEventListener('plc-outbox', onOut); };
  }, [refresh]);
  useEffect(() => { if (snap?.profile) localStorage.setItem('plc-titles', snap.profile.entryTitles === false ? '0' : '1'); }, [snap?.profile?.entryTitles]);
  useEffect(() => { if (snap?.profile && !localStorage.getItem('plc-theme-own')) applyTheme(snap.profile.theme || 'system', snap.profile.accent); }, [snap?.profile?.theme, snap?.profile?.accent]);

  const saved = async (kind, item, msg) => { await queue(kind, item); say(msg); setTimeout(refresh, 1500); };
  const homeOnline = conn === 'online';
  const ctx = { snap, pending, refresh, open: setSheet, say, conn };

  return (
    <div className="c-shell">
      <div className="c-top">
        <div className="brand" style={{ padding: 0 }}><span className="logo"><BookOpen className="ico-sm" /></span>{snap?.profile?.appName || 'Personal Log'}</div>
        <button className="c-status" onClick={refresh} title="Refresh">
          <span className={'dot' + (homeOnline ? '' : ' off')} />{conn === 'connecting' ? 'Connecting…' : !online ? 'Offline' : homeOnline ? 'Home PC connected' : 'Home PC is off'}
          {pending.length > 0 && <span className="sending">· {pending.length} to send</span>}
        </button>
      </div>
      {tab === 'today' && <Today {...ctx} />}
      {tab === 'journal' && <Journal {...ctx} />}
      {tab === 'calendar' && <Agenda {...ctx} />}
      {tab === 'settings' && <SettingsTab {...ctx} onUnpair={onUnpair} />}

      <nav className="c-tabs">
        <button className={tab === 'today' ? 'active' : ''} onClick={() => setTab('today')}><Home className="ico" />Today</button>
        <button className={tab === 'journal' ? 'active' : ''} onClick={() => setTab('journal')}><NotebookPen className="ico" />Journal</button>
        <button onClick={() => setSheet('menu')} aria-label="Add"><span className="add"><Plus className="ico" /></span></button>
        <button className={tab === 'calendar' ? 'active' : ''} onClick={() => setTab('calendar')}><CalendarDays className="ico" />Calendar</button>
        <button className={tab === 'settings' ? 'active' : ''} onClick={() => setTab('settings')}><Settings className="ico" />Settings</button>
      </nav>

      {sheet === 'menu' && <Modal title="Add" onClose={() => setSheet(null)}>
        <button className="c-big-btn" onClick={() => setSheet('entry')}><span className="ic"><NotebookPen className="ico" /></span><div><div className="title">New entry</div><div className="xs faint">Write what you did</div></div></button>
        <button className="c-big-btn" onClick={() => setSheet('checkin')}><span className="ic"><Navigation className="ico" /></span><div><div className="title">I'm here</div><div className="xs faint">Log this city with your location</div></div></button>
      </Modal>}
      {sheet === 'entry' && <EntrySheet onClose={() => setSheet(null)} onSave={item => saved('entry', item, homeOnline ? 'Sent to your home PC' : 'Saved here; it will be sent when your home PC is on')} />}
      {sheet === 'checkin' && <CheckinSheet onClose={() => setSheet(null)} onSave={item => saved('location', item, `Checked in: ${item.name}`)} />}
      {toast && <div className="toast" style={{ bottom: 100 }}>{toast}</div>}
    </div>
  );
}

function Today({ snap, pending, open, conn }) {
  const d = today();
  const entries = (snap?.entries || []).filter(e => e.day === d);
  const places = (snap?.locations || []).filter(l => l.day === d);
  const events = (snap?.events || []).filter(e => (e.all_day ? e.start <= d && (e.end ? e.end > d : e.start === d) : toDay(new Date(e.start)) === d));
  const waiting = pending.filter(p => p.day === d);
  const name = snap?.profile?.name;
  const h = new Date().getHours();
  return (
    <div className="stack" style={{ gap: 16 }}>
      <div>
        <div className="eyebrow">{h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'}{name ? `, ${name}` : ''}</div>
        <h1>{fmtDay(d)}</h1>
      </div>
      <div className="grid cols-2" style={{ gridTemplateColumns: '1fr 1fr' }}>
        <button className="c-big-btn" onClick={() => open('entry')}><span className="ic"><NotebookPen className="ico" /></span><div className="title">Write</div></button>
        <button className="c-big-btn" onClick={() => open('checkin')}><span className="ic"><Navigation className="ico" /></span><div className="title">I'm here</div></button>
      </div>
      <Card title="Where I was" icon={MapPin}>
        {!places.length && !waiting.some(w => w.kind === 'location') ? <Empty>No places yet today.</Empty> :
          <ul className="vtl">{places.map(l => <li key={l.id}><div className="place-name">{l.name} <Flag cc={l.cc} /></div><div className="place-meta">{[l.arrived, l.region, l.country].filter(Boolean).join(' · ')}</div></li>)}
            {waiting.filter(w => w.kind === 'location').map(w => <li key={w.id}><div className="place-name">New place</div><div className="sending">waiting to be sent</div></li>)}</ul>}
      </Card>
      <Card title="Appointments" icon={CalendarDays}>
        {!events.length ? <Empty>Nothing scheduled.</Empty> : <ul className="list">{events.map(ev => (
          <li key={ev.id}><div className="ev"><span className="time">{ev.all_day ? 'All day' : timeOf(ev.start)}</span><span className="bar" style={{ background: ev.color }} /><div className="grow"><div className="title truncate">{ev.title}</div><div className="xs faint truncate">{[ev.location, ev.calendar_name].filter(Boolean).join(' · ')}</div></div></div></li>))}</ul>}
      </Card>
      <Card title="Journal" icon={NotebookPen}>
        {!entries.length && !waiting.some(w => w.kind === 'entry') ? <Empty>Nothing written today.</Empty> : <>
          {waiting.filter(w => w.kind === 'entry').map(w => <div key={w.id} className="entry-card"><div className="title">New entry</div><div className="sending">waiting to be sent</div></div>)}
          {entries.map(e => <div key={e.id} className="entry-card">{(e.mood || (titlesOn() && e.title)) && <div className="title">{e.mood} {titlesOn() ? e.title : ''}</div>}<div className="preview" style={{ WebkitLineClamp: 6 }}>{e.body}</div></div>)}
        </>}
      </Card>
      {!snap && conn !== 'connecting' && <div className="note">Your recent history shows here while your home PC is on with Personal Log open. You can still write and check in; it is sent automatically later.</div>}
    </div>
  );
}

function Journal({ snap }) {
  const [q, setQ] = useState('');
  const fold = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const list = (snap?.entries || []).filter(e => !q || fold(e.title + ' ' + e.body + ' ' + e.tags.join(' ')).includes(fold(q)));
  let last = '';
  return (
    <div className="stack" style={{ gap: 14 }}>
      <div><div className="eyebrow">Last 60 days</div><h1>Journal</h1></div>
      <div style={{ position: 'relative' }}><Search className="ico-sm faint" style={{ position: 'absolute', left: 12, top: 12 }} /><input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search recent entries" style={{ paddingLeft: 36 }} /></div>
      <section className="card">
        {!list.length ? <Empty>{q ? 'Nothing found.' : 'No entries yet.'}</Empty> : list.map(e => {
          const head = e.day !== last ? (last = e.day, <h3 style={{ marginTop: 14 }}>{fmtDay(e.day, { weekday: 'short', day: 'numeric', month: 'short' })}</h3>) : null;
          return <React.Fragment key={e.id}>{head}<div className="entry-card" style={{ borderTop: head ? 'none' : undefined }}>{(e.mood || (titlesOn() && e.title)) && <div className="title">{e.mood} {titlesOn() ? e.title : ''}</div>}<div className="preview" style={{ WebkitLineClamp: 4 }}>{e.body}</div>{e.tags.length > 0 && <div className="row" style={{ marginTop: 6 }}>{e.tags.map(t => <span key={t} className="tag">#{t}</span>)}</div>}</div></React.Fragment>;
        })}
      </section>
      <p className="xs faint">Older entries and full search are on your home PC.</p>
    </div>
  );
}

function Agenda({ snap }) {
  const byDay = {};
  for (const ev of snap?.events || []) { const d = ev.all_day ? ev.start : toDay(new Date(ev.start)); if (d >= today()) (byDay[d] ||= []).push(ev); }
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

function EntrySheet({ onClose, onSave }) {
  const [e, setE] = useState({ day: today(), title: '', body: '', mood: null, tags: '' });
  return (
    <Modal title="New entry" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!e.body.trim() && !e.title.trim()} onClick={() => { onSave({ day: e.day, title: e.title, body: e.body, mood: e.mood, tags: e.tags.split(',').map(s => s.trim()).filter(Boolean) }); onClose(); }}>Save</button></>}>
      <div className="row"><input type="date" value={e.day} onChange={x => setE({ ...e, day: x.target.value })} style={{ width: 160 }} />{titlesOn() && <input type="text" className="grow" style={{ flex: 1 }} value={e.title} onChange={x => setE({ ...e, title: x.target.value })} placeholder="Title (optional)" />}</div>
      <textarea value={e.body} autoFocus onChange={x => setE({ ...e, body: x.target.value })} placeholder="What did you do?" style={{ minHeight: 180 }} />
      <div className="row" style={{ gap: 2 }}>{MOODS.map(m => <button key={m} className={'mood-btn' + (e.mood === m ? ' on' : '')} onClick={() => setE({ ...e, mood: e.mood === m ? null : m })}>{m}</button>)}</div>
      <input type="text" value={e.tags} onChange={x => setE({ ...e, tags: x.target.value })} placeholder="Tags, comma separated" />
    </Modal>
  );
}

function CheckinSheet({ onClose, onSave }) {
  const [state, setState] = useState({ busy: true });
  const [note, setNote] = useState('');
  const [manual, setManual] = useState('');
  useEffect(() => {
    if (!navigator.geolocation) { setState({ error: 'Location is not available on this device.' }); return; }
    navigator.geolocation.getCurrentPosition(async pos => {
      const { latitude: lat, longitude: lon } = pos.coords;
      let place = null; try { place = await nearestCity(lat, lon); } catch {}
      setState({ lat, lon, place });
    }, e => setState({ error: e.code === 1 ? 'Location permission was denied. Type the place instead.' : 'Could not get your location. Type the place instead.' }), { timeout: 15000, maximumAge: 120000 });
  }, []);
  const save = () => {
    const now = new Date();
    const p = state.place;
    const item = p ? { ...p, lat: state.lat, lon: state.lon } : state.lat != null && !manual ? { name: `${state.lat.toFixed(3)}, ${state.lon.toFixed(3)}`, lat: state.lat, lon: state.lon } : { name: manual };
    onSave({ day: today(), arrived: `${pad(now.getHours())}:${pad(now.getMinutes())}`, note, ...item }); onClose();
  };
  return (
    <Modal title="I'm here" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={state.busy || (!state.place && !manual && state.lat == null)} onClick={save}>Check in</button></>}>
      {state.busy && <div className="muted">Finding your location…</div>}
      {state.error && <div className="danger small">{state.error}</div>}
      {state.place && <div className="chip" style={{ fontSize: '1.05rem', alignSelf: 'flex-start' }}><Flag cc={state.place.cc} /><b>{state.place.name}</b><span className="small muted">{[state.place.region, state.place.country].filter(Boolean).join(', ')}</span></div>}
      {!state.busy && !state.place && <input type="text" value={manual} onChange={e => setManual(e.target.value)} placeholder={state.lat != null ? 'Small place: type its name, or leave empty' : 'City, country'} />}
      <input type="text" value={note} onChange={e => setNote(e.target.value)} placeholder="Note (optional)" />
    </Modal>
  );
}
