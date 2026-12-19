import React, { useState } from 'react';
import { api } from '../api.js';
import { t } from '../i18n.js';
import { useData, changed } from '../useData.js';
import { fmtDay } from '../dates.js';
import EntryEditor from '../components/EntryEditor.jsx';
import { entryTitle, entryLabel, titlesOn } from '../entries.js';
import { useApp } from '../context.js';

export default function Journal() {
  const { profile } = useApp();
  const [limit, setLimit] = useState(50);
  const [tag, setTag] = useState('');
  const [edit, setEdit] = useState(null);
  const { data } = useData(() => api.get('/api/entries?limit=' + limit), [limit]);
  const entries = (data || []).filter(e => !tag || e.tags.includes(tag));
  const tags = [...new Set((data || []).flatMap(e => e.tags))].sort();
  let lastMonth = '';
  return (
    <div>
      <div className="page-head"><div><div className="eyebrow">{t('Your story')}</div><h1>{t('Journal')}</h1></div><button className="btn primary" onClick={() => setEdit({})}>{t('New entry')}</button></div>
      {tags.length > 0 && <div className="row" style={{ marginBottom: 12 }}>
        <button className={'btn sm' + (!tag ? ' primary' : '')} onClick={() => setTag('')}>{t('All')}</button>
        {tags.map(x => <button key={x} className={'btn sm' + (tag === x ? ' primary' : '')} onClick={() => setTag(x)}>#{x}</button>)}
      </div>}
      <div className="card">
        {!entries.length ? <div className="empty">{t('No entries yet. Write your first one!')}</div> : (
          <ul className="list">{entries.map(e => {
            const month = e.day.slice(0, 7);
            const header = month !== lastMonth ? (lastMonth = month, <h3 style={{ marginTop: 12 }}>{fmtDay(e.day, { month: 'long', year: 'numeric' })}</h3>) : null;
            return <React.Fragment key={e.id}>{header}<li style={{ cursor: 'pointer' }} onClick={() => setEdit({ item: e })}>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <span className="title">{e.mood} {entryTitle(e, profile)}</span>
                <span className="small muted">{fmtDay(e.day, { weekday: 'short', day: 'numeric', month: 'short' })}</span>
              </div>
              <div className="preview">{e.body}</div>
              {e.tags.length > 0 && <div className="row" style={{ marginTop: 4 }}>{e.tags.map(x => <span key={x} className="pill">#{x}</span>)}</div>}
            </li></React.Fragment>;
          })}</ul>)}
        {data?.length >= limit && <button className="btn" onClick={() => setLimit(limit + 100)}>{t('Show more')}</button>}
      </div>
      {edit && <EntryEditor initial={edit.item} onClose={() => setEdit(null)} onSaved={changed} />}
    </div>
  );
}
