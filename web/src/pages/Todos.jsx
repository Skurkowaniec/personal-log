import React, { useState } from 'react';
import { Plus, Check, Trash2, ListTodo } from 'lucide-react';
import { api } from '../api.js';
import { t } from '../i18n.js';
import { useData, changed } from '../useData.js';
import { fmtDay, today } from '../dates.js';
import { Empty } from '../components/ui.jsx';

// Shared to-dos: the same list on the home PC, phone and work PC.
export function TodoRow({ x, compact }) {
  const overdue = !x.done && x.due && x.due < today();
  const toggle = async () => { await api.put('/api/todos/' + x.id, { done: !x.done }); changed(); };
  return (
    <li className="todo-row">
      <button className={'todo-check' + (x.done ? ' on' : '')} onClick={toggle} aria-label={x.done ? t('Mark as not done') : t('Mark as done')}>{x.done && <Check className="ico-sm" />}</button>
      <div className="grow">
        <div className={'title' + (x.done ? ' done' : '')}>{x.title}</div>
        {(x.due || x.note || (!compact && x.source !== 'desktop')) && <div className="xs faint">{[x.due && (overdue ? t('Overdue') + ' · ' : '') + fmtDay(x.due, { weekday: 'short', day: 'numeric', month: 'short' }), x.note, !compact && x.source !== 'desktop' && t('from {s}', { s: x.source })].filter(Boolean).join(' · ')}</div>}
      </div>
      {!compact && <button className="btn ghost icon sm" title={t('Delete')} onClick={async () => { await api.del('/api/todos/' + x.id); changed(); }}><Trash2 className="ico-sm" /></button>}
    </li>);
}

export function TodoAdd({ autoFocus }) {
  const [f, setF] = useState({ title: '', due: '' });
  const add = async () => { if (!f.title.trim()) return; await api.post('/api/todos', { title: f.title.trim(), due: f.due || null }); setF({ title: '', due: '' }); changed(); };
  return (
    <div className="row">
      <input type="text" style={{ flex: 1, minWidth: 180 }} autoFocus={autoFocus} value={f.title} onChange={e => setF({ ...f, title: e.target.value })} onKeyDown={e => e.key === 'Enter' && add()} placeholder={t('Add a to-do and press Enter')} />
      <input type="date" value={f.due} onChange={e => setF({ ...f, due: e.target.value })} style={{ width: 160 }} title={t('Due date (optional)')} />
      <button className="btn primary" disabled={!f.title.trim()} onClick={add}><Plus className="ico-sm" />{t('Add')}</button>
    </div>);
}

export default function Todos() {
  const { data } = useData(() => api.get('/api/todos'), []);
  return (
    <div>
      <div className="page-head"><div><div className="eyebrow">{t('On all your devices')}</div><h1>{t('To-do')}</h1></div></div>
      <div className="grid cols-2">
        <section className="card stack">
          <div className="card-head"><h2><ListTodo className="ico" />{t('Open')}</h2><span className="pill gray">{data?.open?.length ?? 0}</span></div>
          <TodoAdd autoFocus />
          {!data?.open?.length ? <Empty>{t('All done.')}</Empty> : <ul className="list">{data.open.map(x => <TodoRow key={x.id} x={x} />)}</ul>}
        </section>
        <section className="card stack">
          <div className="card-head"><h2><Check className="ico" />{t('Done in the last 14 days')}</h2></div>
          {!data?.done?.length ? <Empty>{t('Nothing finished yet.')}</Empty> : <ul className="list">{data.done.map(x => <TodoRow key={x.id} x={x} />)}</ul>}
        </section>
      </div>
    </div>);
}
