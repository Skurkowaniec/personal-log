import React, { useMemo, useState } from 'react';
import { api } from '../api.js';
import { t } from '../i18n.js';
import { useApp } from '../context.js';
import { useData, changed } from '../useData.js';
import { today, addDays, addMonths, startOfWeek, monthGridStart, dayRangeIso, parseDay, toDay, fmtDay, eventDays, timeOf, flag } from '../dates.js';
import EventForm from '../components/EventForm.jsx';
import EntryEditor from '../components/EntryEditor.jsx';
import { go } from '../router.js';

const HOUR_PX = () => (matchMedia('(max-width: 760px)').matches ? 36 : 44);

export default function CalendarPage({ route }) {
  const { profile } = useApp();
  const weekStart = profile.weekStart ?? 1;
  const [view, setView] = useState(route.query.view || (matchMedia('(max-width: 760px)').matches ? 'month' : 'month'));
  const [anchor, setAnchor] = useState(route.query.day || today());
  const [edit, setEdit] = useState(null);

  const range = useMemo(() => {
    if (view === 'month') { const s = monthGridStart(anchor, weekStart); return [s, addDays(s, 41)]; }
    if (view === 'week') { const s = startOfWeek(anchor, weekStart); return [s, addDays(s, 6)]; }
    return [anchor, anchor];
  }, [view, anchor, weekStart]);

  const { data } = useData(async () => {
    const r = dayRangeIso(range[0], range[1]);
    const [events, rest] = await Promise.all([
      api.get(`/api/events?from=${r.from}&to=${r.to}&fromDay=${r.fromDay}&toDay=${r.toDay}`),
      api.get(`/api/range?from=${range[0]}&to=${range[1]}`),
    ]);
    return { events, ...rest };
  }, [range[0], range[1]]);

  const byDay = useMemo(() => {
    const m = {};
    const get = d => (m[d] ||= { events: [], entries: [], locations: [] });
    for (const ev of data?.events || []) for (const d of eventDays(ev)) get(d).events.push(ev);
    for (const e of data?.entries || []) get(e.day).entries.push(e);
    for (const l of data?.locations || []) get(l.day).locations.push(l);
    return m;
  }, [data]);

  const move = n => setAnchor(view === 'month' ? addMonths(anchor, n) : addDays(anchor, view === 'week' ? 7 * n : n));
  const title = view === 'month' ? fmtDay(anchor, { month: 'long', year: 'numeric' })
    : view === 'week' ? `${fmtDay(range[0], { day: 'numeric', month: 'short' })} – ${fmtDay(range[1], { day: 'numeric', month: 'short', year: 'numeric' })}`
    : fmtDay(anchor);
  const dows = Array.from({ length: 7 }, (_, i) => parseDay(addDays(startOfWeek(today(), weekStart), i)).toLocaleDateString(undefined, { weekday: 'short' }));
  const openDay = d => { setAnchor(d); setView('day'); };

  return (
    <div>
      <div className="page-head">
        <div className="row"><h1 style={{ marginRight: 8 }}>{title}</h1></div>
        <div className="row">
          <button className="btn small" onClick={() => move(-1)}>‹</button>
          <button className="btn small" onClick={() => setAnchor(today())}>{t('Today')}</button>
          <button className="btn small" onClick={() => move(1)}>›</button>
          <div className="tabs">{['day', 'week', 'month'].map(v => <button key={v} className={view === v ? 'active' : ''} onClick={() => setView(v)}>{t(v[0].toUpperCase() + v.slice(1))}</button>)}</div>
          <button className="btn small primary" onClick={() => setEdit({ type: 'event', day: anchor })}>+ {t('Appointment')}</button>
        </div>
      </div>

      {view === 'month' && (
        <div className="month">
          {dows.map(d => <div key={d} className="dow">{d}</div>)}
          {Array.from({ length: 42 }, (_, i) => addDays(range[0], i)).map(d => {
            const info = byDay[d] || { events: [], entries: [], locations: [] };
            const flags = [...new Set(info.locations.map(l => l.cc).filter(Boolean))].map(flag).join('');
            return (
              <div key={d} className={'cell' + (d.slice(0, 7) !== anchor.slice(0, 7) ? ' other' : '') + (d === today() ? ' today' : '')} onClick={() => openDay(d)}>
                <span className="num">{+d.slice(8)}</span><span className="flags" title={info.locations.map(l => l.name).join(' → ')}>{flags}</span>
                {info.entries.length > 0 && <div className="chip entry">📝 {info.entries[0].title || t('Entry')}{info.entries.length > 1 ? ` +${info.entries.length - 1}` : ''}</div>}
                {info.events.slice(0, 3).map(ev => <div key={ev.id + d} className="chip" style={{ background: ev.color }}>{!ev.all_day && timeOf(ev.start) + ' '}{ev.title}</div>)}
                {info.events.length > 3 && <div className="small muted">+{info.events.length - 3}</div>}
                <div className="dots">{info.entries.length > 0 && <span style={{ background: 'var(--accent)' }} />}{info.events.slice(0, 4).map(ev => <span key={ev.id} style={{ background: ev.color }} />)}</div>
              </div>);
          })}
        </div>)}

      {(view === 'week' || view === 'day') && (
        <HourGrid days={view === 'week' ? Array.from({ length: 7 }, (_, i) => addDays(range[0], i)) : [anchor]} byDay={byDay}
          onEvent={ev => setEdit({ type: 'event', item: ev })} onDay={openDay} single={view === 'day'} />)}

      {view === 'day' && <DayPanel day={anchor} info={byDay[anchor]} onEntry={e => setEdit({ type: 'entry', item: e, day: anchor })} />}

      {edit?.type === 'event' && <EventForm initial={edit.item} day={edit.day} onClose={() => setEdit(null)} onSaved={changed} />}
      {edit?.type === 'entry' && <EntryEditor day={edit.day} onClose={() => setEdit(null)} onSaved={changed} />}
    </div>
  );
}

function HourGrid({ days, byDay, onEvent, onDay, single }) {
  const px = HOUR_PX();
  const hours = Array.from({ length: 24 }, (_, h) => h);
  return (
    <div className="hours" style={{ gridTemplateColumns: `56px repeat(${days.length}, 1fr)` }}>
      <div><div className="head" /></div>
      {days.map(d => {
        const info = byDay[d] || { events: [], entries: [], locations: [] };
        return <div key={d} className="col" style={{ borderLeft: '1px solid var(--line)' }}>
          <div className={'head' + (d === today() ? ' today' : '')} onClick={() => !single && onDay(d)}>
            {fmtDay(d, { weekday: 'short', day: 'numeric' })} <span>{[...new Set(info.locations.map(l => l.cc).filter(Boolean))].map(flag).join('')}</span>
            {info.events.filter(e => e.all_day).map(ev => <div key={ev.id} className="allday" style={{ background: ev.color }} onClick={e => { e.stopPropagation(); onEvent(ev); }}>{ev.title}</div>)}
            {info.entries.length > 0 && <div className="allday" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>📝 {info.entries.length}</div>}
          </div>
        </div>;
      })}
      <div style={{ gridColumn: '1 / -1', display: 'grid', gridTemplateColumns: `56px repeat(${days.length}, 1fr)`, maxHeight: '62vh', overflow: 'auto' }}
        ref={el => { if (el && !el.dataset.scrolled) { el.scrollTop = 7 * px; el.dataset.scrolled = '1'; } }}>
        <div>{hours.map(h => <div key={h} className="hour">{String(h).padStart(2, '0')}:00</div>)}</div>
        {days.map(d => {
          const evs = (byDay[d]?.events || []).filter(e => !e.all_day);
          const dayStart = parseDay(d).getTime();
          return <div key={d} className="col">
            {hours.map(h => <div key={h} className="hour" />)}
            {evs.map(ev => {
              const s = Math.max(new Date(ev.start).getTime(), dayStart), e = Math.min(new Date(ev.end || ev.start).getTime(), dayStart + 864e5);
              const top = (s - dayStart) / 36e5 * px, height = Math.max(20, (e - s) / 36e5 * px);
              return <div key={ev.id} className="block" style={{ top, height, background: ev.color }} onClick={() => onEvent(ev)} title={ev.title}>
                <b>{timeOf(ev.start)}</b> {ev.title}{ev.location && <div style={{ opacity: .85 }}>{ev.location}</div>}
              </div>;
            })}
          </div>;
        })}
      </div>
    </div>
  );
}

function DayPanel({ day, info, onEntry }) {
  return (
    <div className="grid dash" style={{ marginTop: 16 }}>
      <section className="card">
        <h2>{t('Journal')} <button className="btn small" onClick={() => go('/?day=' + day)}>{t('Open day')}</button></h2>
        {!info?.entries?.length ? <div className="empty">{t('No entry for this day.')} <button className="btn link small" onClick={() => onEntry({})}>{t('Write one')}</button></div>
          : <ul className="list">{info.entries.map(e => <li key={e.id} style={{ cursor: 'pointer' }} onClick={() => go('/?day=' + day)}><div className="entry-title">{e.mood} {e.title || t('Entry')}</div><div className="entry-preview">{e.preview}</div></li>)}</ul>}
      </section>
      <section className="card">
        <h2>{t('Places')}</h2>
        {!info?.locations?.length ? <div className="empty">{t('No places recorded.')}</div>
          : <div className="timeline">{info.locations.map((l, i) => <React.Fragment key={l.id}>{i > 0 && <span className="arrow">→</span>}<span className="place-chip">{flag(l.cc)} {l.name}</span></React.Fragment>)}</div>}
      </section>
    </div>
  );
}
