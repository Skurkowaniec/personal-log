import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, NotebookPen, MapPin } from 'lucide-react';
import { api } from '../api.js';
import { t } from '../i18n.js';
import { useApp } from '../context.js';
import { useData, changed } from '../useData.js';
import { today, addDays, addMonths, startOfWeek, monthGridStart, dayRangeIso, parseDay, fmtDay, eventDays, timeOf } from '../dates.js';
import { Card, Flag, Empty, SyncNow } from '../components/ui.jsx';
import EventForm from '../components/EventForm.jsx';
import EntryEditor from '../components/EntryEditor.jsx';
import { go } from '../router.js';
import { entryTitle, entryLabel, titlesOn } from '../entries.js';
import { todoAsEvent } from '../todo.js';

const HOUR = () => (matchMedia('(max-width: 780px)').matches ? 40 : 48);

export default function CalendarPage({ route }) {
  const { profile } = useApp();
  const weekStart = profile.weekStart ?? 1;
  const [view, setView] = useState(route.query.view || 'month');
  const [anchor, setAnchor] = useState(route.query.day || today());
  const [edit, setEdit] = useState(null);

  const range = useMemo(() => {
    if (view === 'month') { const s = monthGridStart(anchor, weekStart); return [s, addDays(s, 41)]; }
    if (view === 'week') { const s = startOfWeek(anchor, weekStart); return [s, addDays(s, 6)]; }
    return [anchor, anchor];
  }, [view, anchor, weekStart]);

  const { data } = useData(async () => {
    const r = dayRangeIso(range[0], range[1]);
    const [events, rest, todos] = await Promise.all([
      api.get(`/api/events?from=${r.from}&to=${r.to}&fromDay=${r.fromDay}&toDay=${r.toDay}`),
      api.get(`/api/range?from=${range[0]}&to=${range[1]}`),
      api.get(`/api/todos/range?from=${range[0]}&to=${range[1]}`).catch(() => []),
    ]);
    return { events: [...todos.map(x => todoAsEvent(x)), ...events], ...rest };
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
    : fmtDay(anchor, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const dows = Array.from({ length: 7 }, (_, i) => parseDay(addDays(startOfWeek(today(), weekStart), i)).toLocaleDateString(undefined, { weekday: 'short' }));
  const openDay = d => { setAnchor(d); setView('day'); };
  const ccs = info => [...new Set(info.locations.map(l => l.cc).filter(Boolean))];

  return (
    <div className={'cal-' + view}>
      <div className="page-head">
        <div><div className="eyebrow">{t('Calendar')}</div><h1>{title}</h1></div>
        <div className="row">
          <div className="seg">{['day', 'week', 'month'].map(v => <button key={v} className={view === v ? 'active' : ''} onClick={() => setView(v)}>{t(v[0].toUpperCase() + v.slice(1))}</button>)}</div>
          <div className="row" style={{ gap: 4 }}>
            <button className="btn icon" onClick={() => move(-1)}><ChevronLeft className="ico" /></button>
            <button className="btn" onClick={() => setAnchor(today())}>{t('Today')}</button>
            <button className="btn icon" onClick={() => move(1)}><ChevronRight className="ico" /></button>
          </div>
          <SyncNow what="calendars" />
          <button className="btn primary" onClick={() => setEdit({ type: 'event', day: anchor })}><Plus className="ico-sm" />{t('Appointment')}</button>
        </div>
      </div>

      {view === 'month' && (
        <div className="month">
          {dows.map(d => <div key={d} className="dow">{d}</div>)}
          {Array.from({ length: 42 }, (_, i) => addDays(range[0], i)).map(d => {
            const info = byDay[d] || { events: [], entries: [], locations: [] };
            return (
              <div key={d} className={'cell' + (d.slice(0, 7) !== anchor.slice(0, 7) ? ' other' : '') + (d === today() ? ' today' : '')} onClick={() => openDay(d)}>
                <span className="num">{+d.slice(8)}</span>
                <Cities locations={info.locations} />
                {info.entries.length > 0 && <div className="evchip entry">{entryLabel(info.entries[0], profile, 40)}{info.entries.length > 1 ? ` +${info.entries.length - 1}` : ''}</div>}
                {info.events.slice(0, 3).map(ev => <div key={ev.id + d} className={'evchip' + (ev.all_day ? ' solid' : '')} style={{ '--c': ev.color }}>{!ev.all_day && <b style={{ fontWeight: 600 }}>{timeOf(ev.start)} </b>}{ev.title}</div>)}
                {info.events.length > 3 && <div className="xs faint">+{info.events.length - 3} {t('more')}</div>}
                <div className="dots">{info.entries.length > 0 && <span style={{ background: 'var(--accent)' }} />}{info.events.slice(0, 4).map(ev => <span key={ev.id} style={{ background: ev.color }} />)}</div>
              </div>);
          })}
        </div>)}

      {(view === 'week' || view === 'day') && (
        <HourGrid days={view === 'week' ? Array.from({ length: 7 }, (_, i) => addDays(range[0], i)) : [anchor]} byDay={byDay} ccs={ccs}
          onEvent={ev => ev.todo ? go('/todos') : setEdit({ type: 'event', item: ev })} onDay={openDay} single={view === 'day'} />)}

      {view === 'day' && (
        <div className="grid cols-2" style={{ marginTop: 16 }}>
          <Card title={t('Journal')} icon={NotebookPen} action={<button className="btn ghost sm" onClick={() => go('/?day=' + anchor)}>{t('Open day')}</button>}>
            {!byDay[anchor]?.entries?.length ? <Empty>{t('No entry for this day.')}<button className="btn soft sm" onClick={() => setEdit({ type: 'entry', day: anchor })}>{t('Write one')}</button></Empty>
              : <ul className="list">{byDay[anchor].entries.map(e => <li key={e.id} className="click" onClick={() => go('/?day=' + anchor)}>{(e.mood || entryTitle(e, profile)) && <div className="title">{e.mood} {entryTitle(e, profile)}</div>}<div className="preview">{e.preview}</div></li>)}</ul>}
          </Card>
          <Card title={t('Places')} icon={MapPin}>
            {!byDay[anchor]?.locations?.length ? <Empty>{t('No places recorded.')}</Empty>
              : <div className="htl">{byDay[anchor].locations.map((l, i) => <React.Fragment key={l.id}>{i > 0 && <span className="sep">→</span>}<span className="chip"><Flag cc={l.cc} />{l.name}</span></React.Fragment>)}</div>}
          </Card>
        </div>)}

      {edit?.type === 'event' && <EventForm initial={edit.item} day={edit.day} onClose={() => setEdit(null)} onSaved={changed} />}
      {edit?.type === 'entry' && <EntryEditor day={edit.day} onClose={() => setEdit(null)} onSaved={changed} />}
    </div>
  );
}

// The day's cities in order, shown at the top of each day (repeat visits collapsed).
function Cities({ locations, wrap, max = 3 }) {
  const list = [];
  for (const l of locations || []) if (!list.length || list[list.length - 1].name !== l.name) list.push(l);
  if (!list.length) return null;
  return (
    <div className={'cities' + (wrap ? ' wrap' : '')} title={list.map(l => l.name).join(' → ')}>
      {(wrap ? list : list.slice(0, max)).map(l => <span key={l.id} className="city"><Flag cc={l.cc} /><span className="nm">{l.name}</span></span>)}
      {!wrap && list.length > max && <span className="more">+{list.length - max}</span>}
    </div>);
}

function HourGrid({ days, byDay, onEvent, onDay, single, ccs }) {
  const { profile } = useApp();
  const px = HOUR();
  const hours = Array.from({ length: 24 }, (_, h) => h);
  const cols = `60px repeat(${days.length}, minmax(0, 1fr))`;
  const body = useRef(null);
  useEffect(() => { if (body.current) body.current.scrollTop = 7 * px; }, [px]);
  const now = new Date();
  const nowTop = (now.getHours() + now.getMinutes() / 60) * px;
  return (
    <div className="hours">
      <div className="heads" style={{ gridTemplateColumns: cols }}>
        <div />
        {days.map(d => {
          const info = byDay[d] || { events: [], entries: [], locations: [] };
          return <div key={d} className={'head' + (d === today() ? ' today' : '')} onClick={() => !single && onDay(d)}>
            <div><div className="w">{fmtDay(d, { weekday: 'short' })}</div><div className="d">{+d.slice(8)}</div></div>
            <Cities locations={info.locations} wrap={single} />
            {info.events.filter(e => e.all_day).map(ev => <div key={ev.id} className="evchip solid" style={{ '--c': ev.color, marginTop: 4 }} onClick={e => { e.stopPropagation(); onEvent(ev); }}>{ev.title}</div>)}
            {info.entries.length > 0 && <div className="evchip entry" style={{ marginTop: 4 }}>{info.entries.length === 1 ? entryLabel(info.entries[0], profile, 40) : t('{n} entries', { n: info.entries.length })}</div>}
          </div>;
        })}
      </div>
      <div className="body" ref={body} style={{ gridTemplateColumns: cols }}>
        <div>{hours.map(h => <div key={h} className="hour">{String(h).padStart(2, '0')}:00</div>)}</div>
        {days.map(d => {
          const evs = (byDay[d]?.events || []).filter(e => !e.all_day);
          const dayStart = parseDay(d).getTime();
          return <div key={d} className="col">
            {hours.map(h => <div key={h} className="hour" />)}
            {d === today() && <div className="now" style={{ top: nowTop }} />}
            {evs.map(ev => {
              const s = Math.max(new Date(ev.start).getTime(), dayStart), e = Math.min(new Date(ev.end || ev.start).getTime(), dayStart + 864e5);
              const top = (s - dayStart) / 36e5 * px, height = Math.max(22, (e - s) / 36e5 * px - 2);
              return <div key={ev.id} className="block" style={{ top, height, '--c': ev.color }} onClick={() => onEvent(ev)} title={ev.title}>
                <div style={{ fontWeight: 600 }} className="truncate">{ev.title}</div><div className="truncate" style={{ opacity: .8 }}>{timeOf(ev.start)}{ev.location && ' · ' + ev.location}</div>
              </div>;
            })}
          </div>;
        })}
      </div>
    </div>
  );
}
