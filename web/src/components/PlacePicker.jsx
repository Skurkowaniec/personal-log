import { Flag } from './ui.jsx';
import React, { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { t } from '../i18n.js';

// Type-ahead over the offline world city list. "Paris, us" narrows by region or country.
export default function PlacePicker({ onPick, autoFocus, placeholder }) {
  const [q, setQ] = useState('');
  const [items, setItems] = useState([]);
  const [hl, setHl] = useState(0);
  const timer = useRef();
  useEffect(() => {
    clearTimeout(timer.current);
    if (q.trim().length < 2) { setItems([]); return; }
    timer.current = setTimeout(() => api.get('/api/places/search?q=' + encodeURIComponent(q)).then(r => { setItems(r); setHl(0); }).catch(() => setItems([])), 150);
  }, [q]);
  const pick = p => { onPick(p); setQ(''); setItems([]); };
  return (
    <div>
      <input type="search" value={q} autoFocus={autoFocus} placeholder={placeholder || t('Type a city, e.g. Kraków or Paris, us')}
        onChange={e => setQ(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setHl(h => Math.min(h + 1, items.length - 1)); }
          if (e.key === 'ArrowUp') { e.preventDefault(); setHl(h => Math.max(h - 1, 0)); }
          if (e.key === 'Enter' && items[hl]) { e.preventDefault(); pick(items[hl]); }
        }} />
      {items.length > 0 && (
        <div className="suggest">
          {items.map((p, i) => (
            <button key={i} type="button" className={i === hl ? 'hl' : ''} onMouseEnter={() => setHl(i)} onClick={() => pick(p)}>
              <Flag cc={p.cc} /> <b>{p.name}</b> <span className="muted small">{[p.region, p.country].filter(Boolean).join(', ')}</span>
            </button>
          ))}
        </div>
      )}
      {q.trim().length >= 2 && items.length === 0 && (
        <div className="small muted" style={{ marginTop: 4 }}>
          {t('Not in the list?')} <button type="button" className="btn link smallall" onClick={() => pick({ name: q.trim(), region: '', country: '', cc: '' })}>{t('Use "{q}" as typed', { q: q.trim() })}</button>
        </div>
      )}
    </div>
  );
}
