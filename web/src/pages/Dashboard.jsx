import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, MapPin, CalendarClock, Mail, History, Sparkles, Plus, Navigation, ArrowUpRight, ArrowDownLeft, Flame, Globe2, NotebookPen, ListTodo } from 'lucide-react';
import { api } from '../api.js';
import { t } from '../i18n.js';
import { useApp } from '../context.js';
import { useData, changed } from '../useData.js';
import { today, fmtDay, dayRangeIso, timeOf, addDays } from '../dates.js';
import { Card, Flag, Empty, SyncNow } from '../components/ui.jsx';
import EntryEditor, { MOODS } from '../components/EntryEditor.jsx';
import LocationForm from '../components/LocationForm.jsx';
import EventForm from '../components/EventForm.jsx';
import { TodoRow, TodoAdd } from './Todos.jsx';
import { todoOnDay } from '../todo.js';
import { entryTitle, entryLabel, titlesOn, isHome } from '../entries.js';

function greeting(name) {
  const h = new Date().getHours();
  const part = h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  return name ? t(part + ', {name}', { name }) : t(part);
}

export default function Dashboard({ route }) {
  const { profile, openQuick } = useApp();
  const [day, setDay] = useState(route?.query?.day || today());
  useEffect(() => { if (route?.query?.day) setDay(route.query.day); }, [route?.query?.day]);
  const [text, setText] = useState('');
  const [mood, setMood] = useState(null);
  const [edit, setEdit] = useState(null);
  const [showAllMail, setShowAllMail] = useState(false);
  const modules = profile.modules || {};

  const { data: todos } = useData(() => api.get('/api/todos'), []);
  const { data } = useData(async () => {
    const r = dayRangeIso(day, day);
    const [entries, locations, events, recent, onThisDay, emails, summary] = await Promise.all([
      api.get('/api/entries?day=' + day),
      modules.locations !== false ? api.get('/api/locations?day=' + day) : [],
      modules.calendar !== false ? api.get(`/api/events?from=${r.from}&to=${r.to}&fromDay=${r.fromDay}&toDay=${r.toDay}`) : [],
      api.get('/api/entries?limit=6'),
      api.get(`/api/onthisday?md=${day.slice(5)}&year=${day.slice(0, 4)}`),
      modules.email !== false ? api.get('/api/emails?day=' + day) : [],
      api.get('/api/stats/summary?today=' + today()),
    ]);
    return { entries, locations, events, recent, onThisDay, emails, summary };
  }, [day, modules.locations, modules.calendar, modules.email]);

  const save = async () => {
    if (!text.trim()) return;
    const existing = data?.entries?.[0];
    if (existing) await api.put('/api/entries/' + existing.id, { body: (existing.body ? existing.body + '\n\n' : '') + text.trim(), mood: mood || existing.mood });
    else await api.post('/api/entries', { day, title: '', body: text.trim(), mood });
    setText(''); setMood(null); changed();
  };
  const addMail = async m => {
    const line = `✉ ${m.direction === 'out' ? t('To') + ' ' + (m.recipients.split(',')[0] || '') : t('From') + ' ' + (m.from_name || m.from_addr)}: ${m.subject}`;
    const existing = data?.entries?.[0];
    if (existing) await api.put('/api/entries/' + existing.id, { body: (existing.body ? existing.body + '\n' : '') + line });
    else await api.post('/api/entries', { day, title: '', body: line });
    changed();
  };

  const isToday = day === today();
  const s = data?.summary;
  return (
    <div>
      <div className="page-head">
        <div>
          <div className="eyebrow">{isToday ? greeting(profile.name) : t('Looking back')}</div>
          <h1>{fmtDay(day, { weekday: 'long', day: 'numeric', month: 'long' })}</h1>
          <div className="muted small" style={{ marginTop: 4 }}>{fmtDay(day, { year: 'numeric' })}{data?.locations?.length > 0 && ' · ' + data.locations.map(l => l.name).join(' → ')}</div>
        </div>
        <div className="row">
          <button className="btn icon" onClick={() => setDay(addDays(day, -1))} aria-label={t('Previous day')}><ChevronLeft className="ico" /></button>
          <input type="date" value={day} onChange={e => e.target.value && setDay(e.target.value)} style={{ width: 160 }} />
          <button className="btn icon" onClick={() => setDay(addDays(day, 1))} aria-label={t('Next day')}><ChevronRight className="ico" /></button>
          {!isToday && <button className="btn soft" onClick={() => setDay(today())}>{t('Today')}</button>}
        </div>
      </div>

      {s && <div className="grid stats" style={{ marginBottom: 16 }}>
        <div className="card stat-card"><div className="stat-label"><Flame className="ico-sm" />{t('Writing streak')}</div><div className="stat">{s.streak} <span className="small muted">{t(s.streak === 1 ? 'day' : 'days')}</span></div></div>
        <div className="card stat-card"><div className="stat-label"><NotebookPen className="ico-sm" />{t('Entries this year')}</div><div className="stat">{s.entriesYear}</div></div>
        <div className="card stat-card"><div className="stat-label"><Globe2 className="ico-sm" />{t('Countries this year')}</div><div className="stat">{s.countriesYear}</div></div>
        <div className="card stat-card"><div className="stat-label"><MapPin className="ico-sm" />{t('Places this year')}</div><div className="stat">{s.placesYear}</div></div>
      </div>}

      <div className="composer" style={{ marginBottom: 16 }}>
        <textarea value={text} onChange={e => setText(e.target.value)} placeholder={isToday ? t('What happened today?') : t('Add something about this day…')}
          onKeyDown={e => (e.ctrlKey || e.metaKey) && e.key === 'Enter' && save()} />
        <div className="composer-bar">
          {MOODS.slice(0, 6).map(m => <button key={m} className={'mood-btn' + (mood === m ? ' on' : '')} onClick={() => setMood(mood === m ? null : m)}>{m}</button>)}
          <div className="grow" />
          <span className="xs faint kbd-hint" style={{ marginRight: 6 }}>Ctrl + Enter</span>
          <button className="btn ghost sm" onClick={() => setEdit({ type: 'entry', day })}>{t('Full editor')}</button>
          <button className="btn primary sm" disabled={!text.trim()} onClick={save}>{t('Save')}</button>
        </div>
      </div>

      <div className="grid cols-3">
        <Card className="span-2" title={t('Journal')} icon={NotebookPen} action={<button className="btn ghost sm" onClick={() => setEdit({ type: 'entry', day })}><Plus className="ico-sm" />{t('Entry')}</button>}>
          {!data?.entries?.length ? <Empty>{isToday ? t('Nothing written yet today. Start with a line above.') : t('No entry for this day.')}</Empty> :
            data.entries.map(e => (
              <div key={e.id} className="entry-card" onClick={() => setEdit({ type: 'entry', item: e })}>
                <div className="row between"><span className="title">{e.mood} {entryTitle(e, profile)}</span>
                  <span className="row">{e.tags.map(x => <span key={x} className="tag">#{x}</span>)}{e.source !== 'desktop' && <span className="pill gray">{t(e.source)}</span>}</span></div>
                <div className="preview" style={{ WebkitLineClamp: 8, marginTop: 4 }}>{e.body}</div>
              </div>))}
        </Card>

        {modules.locations !== false && <Card title={t('Where I was')} icon={MapPin} action={<button className="btn ghost sm" onClick={() => setEdit({ type: 'place', day })}><Plus className="ico-sm" />{t('Place')}</button>}>
          {!data?.locations?.length ? <Empty>{t('No places yet.')}<button className="btn soft sm" onClick={() => openQuick('checkin')}><Navigation className="ico-sm" />{t("I'm here")}</button></Empty> : <>
            <ul className="vtl">{data.locations.map(l => (
              <li key={l.id} onClick={() => setEdit({ type: 'place', item: l })}>
                <div className="place-name">{l.name} <Flag cc={l.cc} />{isHome(l, profile) && <span className="pill">{t('Home')}</span>}</div>
                <div className="place-meta">{[l.arrived && (l.departed ? `${l.arrived}–${l.departed}` : l.arrived), l.region, l.country].filter(Boolean).join(' · ')}</div>
                {l.note && <div className="small muted">{l.note}</div>}
              </li>))}</ul>
            <div className="xs faint" style={{ marginTop: 14 }}>{t('{n} places · {c} countries', { n: data.locations.length, c: new Set(data.locations.map(l => l.cc || l.country)).size })}</div>
          </>}
        </Card>}

        {modules.calendar !== false && <Card title={t('Appointments')} icon={CalendarClock} action={<span className="row" style={{ gap: 2 }}><SyncNow what="calendars" className="btn ghost sm" label="" /><button className="btn ghost sm" onClick={() => setEdit({ type: 'event', day })}><Plus className="ico-sm" />{t('New')}</button></span>}>
          {!data?.events?.length ? <Empty>{t('Nothing scheduled.')}</Empty> : (
            <ul className="list">{data.events.map(ev => (
              <li key={ev.id} className="click" onClick={() => setEdit({ type: 'event', item: ev })}>
                <div className="ev"><span className="time">{ev.all_day ? t('All day') : timeOf(ev.start)}</span><span className="bar" style={{ background: ev.color }} />
                  <div className="grow"><div className="title truncate">{ev.title}</div><div className="xs faint truncate">{[!ev.all_day && `${timeOf(ev.start)}–${timeOf(ev.end || ev.start)}`, ev.location, ev.calendar_name].filter(Boolean).join(' · ')}</div></div></div>
              </li>))}</ul>)}
        </Card>}

        {modules.email !== false && <Card title={t('Emails')} icon={Mail} action={<span className="row" style={{ gap: 6 }}>{data?.emails?.length > 0 && <span className="pill gray">{t('{i} in · {o} out', { i: data.emails.filter(m => m.direction === 'in').length, o: data.emails.filter(m => m.direction === 'out').length })}</span>}<SyncNow what="email" className="btn ghost sm" label="" /></span>}>
          {!data?.emails?.length ? <Empty>{t('No emails this day.')}<a className="small" href="#/settings/email">{t('Connect a mailbox')}</a></Empty> : <>
            <ul className="list">{(showAllMail ? data.emails : data.emails.slice(0, 6)).map(m => (
              <li key={m.id}><div className="row" style={{ flexWrap: 'nowrap' }}>
                {m.direction === 'out' ? <ArrowUpRight className="ico-sm faint" /> : <ArrowDownLeft className="ico-sm faint" />}
                <div className="grow"><div className="title small truncate">{m.subject || t('(no subject)')}</div><div className="xs faint truncate">{timeOf(m.date)} · {m.direction === 'out' ? t('to') + ' ' + m.recipients : m.from_name || m.from_addr}</div></div>
                <button className="btn ghost icon sm" title={t('Add to journal entry')} onClick={() => addMail(m)}><Plus className="ico-sm" /></button>
              </div></li>))}</ul>
            {data.emails.length > 6 && <button className="btn link small" style={{ marginTop: 8 }} onClick={() => setShowAllMail(!showAllMail)}>{showAllMail ? t('Show fewer') : t('Show all {n}', { n: data.emails.length })}</button>}
          </>}
        </Card>}

        <Card title={t('To-do')} icon={ListTodo} action={<a className="small" href="#/todos">{t('All')}</a>}>
          <TodoAdd day={day} />
          {(() => { const list = (todos?.open || []).filter(x => todoOnDay(x, day)).slice(0, 8);
            return !list.length ? <Empty>{t('Nothing due.')}</Empty> : <ul className="list" style={{ marginTop: 8 }}>{list.map(x => <TodoRow key={x.id} x={x} compact />)}</ul>; })()}
        </Card>
        <Card title={t('Recent')} icon={History} action={<a className="small" href="#/entries">{t('See all')}</a>}>
          {!data?.recent?.length ? <Empty>{t('Your entries will show up here.')}</Empty> : (
            <ul className="list">{data.recent.map(e => (
              <li key={e.id} className="click" onClick={() => setDay(e.day)}>
                <div className="xs faint">{fmtDay(e.day, { weekday: 'short', day: 'numeric', month: 'short' })}</div>
                <div className="title small truncate">{e.mood} {entryLabel(e, profile, 60)}</div>
              </li>))}</ul>)}
        </Card>

        {data?.onThisDay?.length > 0 && <Card title={t('On this day')} icon={Sparkles}>
          <ul className="list">{data.onThisDay.map(e => (
            <li key={e.id} className="click" onClick={() => setDay(e.day)}><div className="xs faint">{e.day.slice(0, 4)}</div><div className="title small">{entryLabel(e, profile, 120)}</div></li>))}</ul>
        </Card>}
      </div>

      {edit?.type === 'entry' && <EntryEditor initial={edit.item} day={edit.day} onClose={() => setEdit(null)} onSaved={changed} />}
      {edit?.type === 'place' && <LocationForm initial={edit.item} day={edit.day} onClose={() => setEdit(null)} onSaved={changed} />}
      {edit?.type === 'event' && <EventForm initial={edit.item} day={edit.day} onClose={() => setEdit(null)} onSaved={changed} />}
    </div>
  );
}
