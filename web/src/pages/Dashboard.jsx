import React, { useState } from 'react';
import { api } from '../api.js';
import { t } from '../i18n.js';
import { useApp } from '../context.js';
import { useData, changed } from '../useData.js';
import { today, fmtDay, dayRangeIso, timeOf, flag, addDays } from '../dates.js';
import EntryEditor from '../components/EntryEditor.jsx';
import LocationForm from '../components/LocationForm.jsx';
import EventForm from '../components/EventForm.jsx';

// Personal Journal: the central dashboard for one day (today by default).
export default function Dashboard({ route }) {
  const { profile, openQuick } = useApp();
  const [day, setDay] = useState(route?.query?.day || today());
  React.useEffect(() => { if (route?.query?.day) setDay(route.query.day); }, [route?.query?.day]);
  const [quickText, setQuickText] = useState('');
  const [edit, setEdit] = useState(null);
  const modules = profile.modules || {};

  const { data } = useData(async () => {
    const r = dayRangeIso(day, day);
    const [entries, locations, events, recent, onThisDay, emails] = await Promise.all([
      api.get('/api/entries?day=' + day),
      modules.locations !== false ? api.get('/api/locations?day=' + day) : [],
      modules.calendar !== false ? api.get(`/api/events?from=${r.from}&to=${r.to}&fromDay=${r.fromDay}&toDay=${r.toDay}`) : [],
      api.get('/api/entries?limit=6'),
      api.get(`/api/onthisday?md=${day.slice(5)}&year=${day.slice(0, 4)}`),
      modules.email !== false ? api.get('/api/emails?day=' + day) : [],
    ]);
    return { entries, locations, events, recent, onThisDay, emails };
  }, [day, modules.locations, modules.calendar, modules.email]);
  const [showAllMail, setShowAllMail] = useState(false);
  const addMailToEntry = async m => {
    const line = `✉ ${m.direction === 'out' ? t('To') + ' ' + (m.recipients.split(',')[0] || '') : t('From') + ' ' + (m.from_name || m.from_addr)}: ${m.subject}`;
    const existing = data?.entries?.[0];
    if (existing) await api.put('/api/entries/' + existing.id, { body: (existing.body ? existing.body + '\n' : '') + line });
    else await api.post('/api/entries', { day, title: '', body: line });
    changed();
  };

  const saveQuick = async () => {
    if (!quickText.trim()) return;
    const existing = data?.entries?.[0];
    if (existing) await api.put('/api/entries/' + existing.id, { body: (existing.body ? existing.body + '\n\n' : '') + quickText.trim() });
    else await api.post('/api/entries', { day, title: '', body: quickText.trim() });
    setQuickText(''); changed();
  };

  const isToday = day === today();
  const hello = profile.name ? t('Hello, {name}', { name: profile.name }) : t('Hello');
  return (
    <div>
      <div className="page-head">
        <div>
          <div className="muted small">{isToday ? hello : t('Looking back')}</div>
          <h1>{fmtDay(day)}</h1>
        </div>
        <div className="row">
          <button className="btn small" onClick={() => setDay(addDays(day, -1))}>‹</button>
          <input type="date" value={day} onChange={e => e.target.value && setDay(e.target.value)} style={{ width: 160 }} />
          <button className="btn small" onClick={() => setDay(addDays(day, 1))}>›</button>
          {!isToday && <button className="btn small" onClick={() => setDay(today())}>{t('Today')}</button>}
        </div>
      </div>
      <div className="grid dash">
        <section className="card" style={{ gridColumn: '1 / -1' }}>
          <h2>{t('What I did')} <span className="row"><button className="btn small" onClick={() => setEdit({ type: 'entry', day })}>{t('Full entry')}</button></span></h2>
          <div className="row" style={{ alignItems: 'stretch' }}>
            <textarea style={{ minHeight: 70, flex: 1 }} value={quickText} onChange={e => setQuickText(e.target.value)} placeholder={t('Jot something down… (Ctrl+Enter to save)')}
              onKeyDown={e => (e.ctrlKey || e.metaKey) && e.key === 'Enter' && saveQuick()} />
            <button className="btn primary" onClick={saveQuick} disabled={!quickText.trim()}>{t('Add')}</button>
          </div>
          {data?.entries?.length > 0 && <ul className="list" style={{ marginTop: 8 }}>
            {data.entries.map(e => (
              <li key={e.id} onClick={() => setEdit({ type: 'entry', item: e })} style={{ cursor: 'pointer' }}>
                <div className="entry-title">{e.mood} {e.title || t('Entry')} {e.source !== 'desktop' && <span className="pill">{t(e.source)}</span>}</div>
                <div className="entry-preview" style={{ WebkitLineClamp: 6 }}>{e.body}</div>
              </li>))}
          </ul>}
        </section>

        {modules.locations !== false && <section className="card">
          <h2>{t('Where I was')} <button className="btn small" onClick={() => setEdit({ type: 'place', day })}>+ {t('Place')}</button></h2>
          {!data?.locations?.length ? <div className="empty">{t('No places yet.')} <button className="btn link small" onClick={() => openQuick('checkin')}>{t("I'm here")}</button></div> : (
            <div className="timeline">
              {data.locations.map((l, i) => (
                <React.Fragment key={l.id}>
                  {i > 0 && <span className="arrow">→</span>}
                  <button className="place-chip" style={{ cursor: 'pointer' }} onClick={() => setEdit({ type: 'place', item: l })} title={[l.region, l.country, l.note].filter(Boolean).join(' · ')}>
                    {flag(l.cc)} <b>{l.name}</b>{l.arrived && <span className="muted small">{l.arrived}</span>}
                  </button>
                </React.Fragment>))}
            </div>)}
          {data?.locations?.length > 0 && <div className="small muted" style={{ marginTop: 10 }}>
            {t('{n} places · {c} countries', { n: data.locations.length, c: new Set(data.locations.map(l => l.cc || l.country)).size })}</div>}
        </section>}

        {modules.calendar !== false && <section className="card">
          <h2>{t('Appointments')} <button className="btn small" onClick={() => setEdit({ type: 'event', day })}>+ {t('New')}</button></h2>
          {!data?.events?.length ? <div className="empty">{t('Nothing scheduled.')}</div> : (
            <ul className="list">{data.events.map(ev => (
              <li key={ev.id} className="ev" style={{ cursor: 'pointer' }} onClick={() => setEdit({ type: 'event', item: ev })}>
                <span className="bar" style={{ background: ev.color }} />
                <div><div className="entry-title">{ev.title}</div>
                  <div className="small muted">{ev.all_day ? t('All day') : `${timeOf(ev.start)}–${timeOf(ev.end || ev.start)}`}{ev.location && ' · ' + ev.location} · {ev.calendar_name}</div></div>
              </li>))}</ul>)}
        </section>}

        {modules.email !== false && <section className="card">
          <h2>{t('Emails')} {data?.emails?.length > 0 && <span className="pill">{t('{i} in · {o} out', { i: data.emails.filter(m => m.direction === 'in').length, o: data.emails.filter(m => m.direction === 'out').length })}</span>}</h2>
          {!data?.emails?.length ? <div className="empty">{t('No emails this day.')} <a className="small" href="#/settings/email">{t('Connect a mailbox')}</a></div> : (
            <ul className="list">{(showAllMail ? data.emails : data.emails.slice(0, 8)).map(m => (
              <li key={m.id} className="row" style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
                <div style={{ minWidth: 0 }}>
                  <div className="entry-title" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{m.direction === 'out' ? '↗' : '↘'} {m.subject || t('(no subject)')}</div>
                  <div className="small muted" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{timeOf(m.date)} · {m.direction === 'out' ? t('to') + ' ' + m.recipients : m.from_name || m.from_addr}</div>
                </div>
                <button className="btn small" title={t('Add to journal entry')} onClick={() => addMailToEntry(m)}>+📝</button>
              </li>))}</ul>)}
          {data?.emails?.length > 8 && <button className="btn link small" onClick={() => setShowAllMail(!showAllMail)}>{showAllMail ? t('Show fewer') : t('Show all {n}', { n: data.emails.length })}</button>}
        </section>}

        <section className="card">
          <h2>{t('Recent entries')} <a className="small" href="#/entries">{t('All')}</a></h2>
          {!data?.recent?.length ? <div className="empty">{t('Your entries will show up here.')}</div> : (
            <ul className="list">{data.recent.map(e => (
              <li key={e.id} style={{ cursor: 'pointer' }} onClick={() => setDay(e.day)}>
                <div className="small muted">{fmtDay(e.day, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</div>
                <div className="entry-title">{e.mood} {e.title || e.body.slice(0, 60)}</div>
              </li>))}</ul>)}
        </section>

        {data?.onThisDay?.length > 0 && <section className="card">
          <h2>{t('On this day')}</h2>
          <ul className="list">{data.onThisDay.map(e => (
            <li key={e.id} style={{ cursor: 'pointer' }} onClick={() => setDay(e.day)}>
              <div className="small muted">{e.day.slice(0, 4)}</div><div className="entry-title">{e.title || e.preview}</div>
            </li>))}</ul>
        </section>}
      </div>

      {edit?.type === 'entry' && <EntryEditor initial={edit.item} day={edit.day} onClose={() => setEdit(null)} onSaved={changed} />}
      {edit?.type === 'place' && <LocationForm initial={edit.item} day={edit.day} onClose={() => setEdit(null)} onSaved={changed} />}
      {edit?.type === 'event' && <EventForm initial={edit.item} day={edit.day} onClose={() => setEdit(null)} onSaved={changed} />}
    </div>
  );
}
