import { Flag } from '../components/ui.jsx';
import React, { useEffect, useState } from 'react';
import { api } from '../api.js';
import { t } from '../i18n.js';
import { go } from '../router.js';
import { fmtDay, timeOf } from '../dates.js';
import { entryTitle, entryLabel, titlesOn } from '../entries.js';
import { useApp } from '../context.js';

const Snip = ({ text }) => <span>{String(text || '').split(/(\[\[.*?\]\])/).map((p, i) => p.startsWith('[[') ? <mark key={i}>{p.slice(2, -2)}</mark> : p)}</span>;

export default function Search({ route }) {
  const { profile } = useApp();
  const [q, setQ] = useState(route.query.q || '');
  const [res, setRes] = useState(null);
  useEffect(() => {
    if (!q.trim()) { setRes(null); return; }
    const id = setTimeout(() => api.get('/api/search?q=' + encodeURIComponent(q)).then(setRes).catch(() => {}), 200);
    return () => clearTimeout(id);
  }, [q]);
  const total = res ? res.entries.length + res.locations.length + res.events.length + (res.emails?.length || 0) : 0;
  return (
    <div>
      <div className="page-head"><div><div className="eyebrow">{t('Find anything')}</div><h1>{t('Search')}</h1></div></div>
      <input type="search" autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder={t('Search entries, places and appointments…')} style={{ fontSize: '1.1rem', padding: 12, marginBottom: 16 }} />
      {res && total === 0 && <div className="empty">{t('Nothing found for "{q}".', { q })}</div>}
      {res && <div className="grid auto">
        {res.entries.length > 0 && <section className="card" style={{ gridColumn: '1 / -1' }}>
          <h2>{t('Entries')} <span className="pill">{res.entries.length}</span></h2>
          <ul className="list">{res.entries.map(e => <li key={e.id} style={{ cursor: 'pointer' }} onClick={() => go('/?day=' + e.day)}>
            <div className="small muted">{fmtDay(e.day)}</div>{titlesOn(profile) && e.title && <div className="title">{e.title}</div>}<div className="small"><Snip text={e.snippet} /></div></li>)}</ul>
        </section>}
        {res.locations.length > 0 && <section className="card"><h2>{t('Places')} <span className="pill">{res.locations.length}</span></h2>
          <ul className="list">{res.locations.map(l => <li key={l.id} style={{ cursor: 'pointer' }} onClick={() => go('/?day=' + l.day)}><Flag cc={l.cc} /> <b>{l.name}</b> <span className="muted small">{[l.region, l.country].filter(Boolean).join(', ')} · {fmtDay(l.day, { day: 'numeric', month: 'short', year: 'numeric' })}</span></li>)}</ul></section>}
        {res.events.length > 0 && <section className="card"><h2>{t('Appointments')} <span className="pill">{res.events.length}</span></h2>
          <ul className="list">{res.events.map(ev => { const d = ev.all_day ? ev.start : new Date(ev.start).toISOString().slice(0, 10);
            return <li key={ev.id} className="ev" style={{ cursor: 'pointer' }} onClick={() => go('/calendar?view=day&day=' + d)}><span className="bar" style={{ background: ev.color }} /><div><b>{ev.title}</b><div className="small muted">{ev.all_day ? fmtDay(ev.start) : `${fmtDay(d)} ${timeOf(ev.start)}`} · {ev.calendar_name}</div></div></li>; })}</ul></section>}
        {res.emails?.length > 0 && <section className="card"><h2>{t('Emails')} <span className="pill">{res.emails.length}</span></h2>
          <ul className="list">{res.emails.map(m => <li key={m.id} style={{ cursor: 'pointer' }} onClick={() => go('/?day=' + m.day)}><b>{m.subject || t('(no subject)')}</b><div className="small muted">{m.direction === 'out' ? t('to') + ' ' + m.recipients : m.from_name || m.from_addr} · {fmtDay(m.day, { day: 'numeric', month: 'short', year: 'numeric' })}</div></li>)}</ul></section>}
      </div>}
    </div>
  );
}
