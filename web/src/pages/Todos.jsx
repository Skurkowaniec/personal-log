import React, { useState } from 'react';
import { Plus, Check, Trash2, ListTodo, CalendarClock, Plane } from 'lucide-react';
import { api } from '../api.js';
import { t } from '../i18n.js';
import { useData, changed } from '../useData.js';
import { today } from '../dates.js';
import { Empty } from '../components/ui.jsx';
import { KINDS, todoWhen, todoOverdue } from '../todo.js';

export const KIND_ICON = { task: ListTodo, appointment: CalendarClock, trip: Plane };

// Shared to-dos: the same list on the home PC, phone and work PC.
export function TodoRow({ x, compact }) {
  const overdue = todoOverdue(x, today());
  const Icon = KIND_ICON[x.kind] || ListTodo;
  const toggle = async () => { await api.put('/api/todos/' + x.id, { done: !x.done }); changed(); };
  const meta = [todoWhen(x), x.note, !compact && x.source !== 'desktop' && t('from {s}', { s: x.source })].filter(Boolean).join(' · ');
  return (
    <li className="todo-row">
      <button className={'todo-check' + (x.done ? ' on' : '')} onClick={toggle} aria-label={x.done ? t('Mark as not done') : t('Mark as done')}>{x.done && <Check className="ico-sm" />}</button>
      <div className="grow">
        <div className={'title' + (x.done ? ' done' : '')}>{x.kind !== 'task' && <Icon className="ico-sm kind-ico" />}{x.title}</div>
        {meta && <div className={'xs ' + (overdue ? 'danger' : 'faint')}>{overdue ? t('Overdue') + ' · ' : ''}{meta}</div>}
      </div>
      {!compact && <button className="btn ghost icon sm" title={t('Delete')} onClick={async () => { await api.del('/api/todos/' + x.id); changed(); }}><Trash2 className="ico-sm" /></button>}
    </li>);
}

export function TodoAdd({ autoFocus, day }) {
  const blank = { title: '', kind: 'task', due: day || '', time: '', due_end: '' };
  const [f, setF] = useState(blank);
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  const ok = f.title.trim() && (f.kind === 'task' || f.due);
  const add = async () => {
    if (!ok) return;
    await api.post('/api/todos', { title: f.title.trim(), kind: f.kind, due: f.due || null, time: f.kind !== 'trip' ? f.time || null : null, due_end: f.kind === 'trip' ? f.due_end || f.due : null });
    setF({ ...blank, kind: f.kind }); changed();
  };
  return (
    <div className="stack todo-add" style={{ gap: 8 }}>
      <div className="row">
        <input type="text" style={{ flex: 1, minWidth: 160 }} autoFocus={autoFocus} value={f.title} onChange={e => set('title', e.target.value)} onKeyDown={e => e.key === 'Enter' && add()}
          placeholder={f.kind === 'trip' ? t('Where to?') : f.kind === 'appointment' ? t('What is the appointment?') : t('Add a to-do')} />
        <button className="btn primary" disabled={!ok} onClick={add}><Plus className="ico-sm" />{t('Add')}</button>
      </div>
      <div className="row">
        <div className="seg">{KINDS.map(([k, l]) => <button key={k} type="button" className={f.kind === k ? 'active' : ''} onClick={() => set('kind', k)}>{t(l)}</button>)}</div>
        <label className="row xs faint" style={{ gap: 6 }}>{f.kind === 'trip' ? t('From') : t('Date')}<input type="date" value={f.due} onChange={e => set('due', e.target.value)} style={{ width: 150 }} /></label>
        {f.kind === 'trip'
          ? <label className="row xs faint" style={{ gap: 6 }}>{t('To')}<input type="date" value={f.due_end} min={f.due || undefined} onChange={e => set('due_end', e.target.value)} style={{ width: 150 }} /></label>
          : <label className="row xs faint" style={{ gap: 6 }}>{t('Hour')}<input type="time" value={f.time} onChange={e => set('time', e.target.value)} style={{ width: 110 }} /></label>}
      </div>
    </div>);
}

export default function Todos() {
  const { data } = useData(() => api.get('/api/todos'), []);
  const [filter, setFilter] = useState('all');
  const open = (data?.open || []).filter(x => filter === 'all' || x.kind === filter);
  return (
    <div>
      <div className="page-head"><div><div className="eyebrow">{t('On all your devices')}</div><h1>{t('To-do')}</h1></div>
        <div className="seg">{[['all', 'All'], ...KINDS.map(([k, l]) => [k, l + 's'])].map(([k, l]) => <button key={k} className={filter === k ? 'active' : ''} onClick={() => setFilter(k)}>{t(l)}</button>)}</div></div>
      <div className="grid cols-2">
        <section className="card stack">
          <div className="card-head"><h2><ListTodo className="ico" />{t('Open')}</h2><span className="pill gray">{open.length}</span></div>
          <TodoAdd autoFocus />
          {!open.length ? <Empty>{t('All done.')}</Empty> : <ul className="list">{open.map(x => <TodoRow key={x.id} x={x} />)}</ul>}
        </section>
        <section className="card stack">
          <div className="card-head"><h2><Check className="ico" />{t('Done in the last 14 days')}</h2></div>
          {!data?.done?.length ? <Empty>{t('Nothing finished yet.')}</Empty> : <ul className="list">{data.done.map(x => <TodoRow key={x.id} x={x} />)}</ul>}
        </section>
      </div>
    </div>);
}
