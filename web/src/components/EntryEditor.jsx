import React, { useEffect, useRef, useState } from 'react';
import Modal from './Modal.jsx';
import { api, saveOrQueue } from '../api.js';
import { t } from '../i18n.js';
import { today } from '../dates.js';
import { entryTitle, entryLabel, titlesOn } from '../entries.js';
import { useApp } from '../context.js';

export const MOODS = ['😀', '🙂', '😐', '😕', '😢', '😠', '😴', '🤒'];

// Opening an entry puts the cursor at the end, on a new line, ready to write.
const forWriting = x => ({ ...x, body: x.body?.trim() ? x.body.replace(/\s+$/, '') + '\n\n' : '', tagsText: (x.tags || []).join(', ') });

export default function EntryEditor({ initial: given, day, onClose, onSaved, alt }) {
  const { profile } = useApp();
  // One entry per day: "new entry" on a day that already has one opens that one instead.
  const [initial, setInitial] = useState(given || null);
  const [e, setE] = useState(given ? forWriting(given) : { day: day || today(), title: '', body: '', mood: null, tagsText: '' });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const ta = useRef(null);
  const set = (k, v) => setE(x => ({ ...x, [k]: v }));
  const merging = profile?.mergeDays !== false;
  useEffect(() => {
    if (given || !merging || e.body.trim()) return;
    let live = true;
    api.get(`/api/entries?day=${e.day}`).then(r => {
      const found = r[0];
      if (!live) return;
      setInitial(found || null);
      setE(x => found ? forWriting(found) : { ...x, id: undefined, title: initial ? '' : x.title, mood: initial ? null : x.mood, tagsText: initial ? '' : x.tagsText });
    }).catch(() => {});
    return () => { live = false; };
  }, [e.day]);
  useEffect(() => { // cursor at the end of the text
    const el = ta.current; if (!el) return;
    el.focus(); el.setSelectionRange(el.value.length, el.value.length); el.scrollTop = el.scrollHeight;
  }, [initial?.id]);
  const save = async () => {
    setBusy(true); setMsg('');
    const payload = { id: e.id, day: e.day, title: e.title, body: e.body.trim(), mood: e.mood, tags: e.tagsText.split(',').map(s => s.trim()).filter(Boolean), source: matchMedia('(max-width: 760px)').matches ? 'phone' : 'desktop' };
    try {
      if (initial?.id) await api.put('/api/entries/' + initial.id, payload);
      else { const r = await saveOrQueue('entries', payload); if (r.queued) setMsg(t('Saved on this device; it will be sent home when your PC is reachable.')); }
      onSaved?.(); onClose();
    } catch (err) { setMsg(err.message); } finally { setBusy(false); }
  };
  const remove = async () => { await api.del('/api/entries/' + initial.id); onSaved?.(); onClose(); };
  return (
    <Modal title={initial ? (e.day === today() ? t('Today') : t('Edit entry')) : t('New entry')} onClose={onClose}
      footer={<>{initial?.id && <button className="btn danger" onClick={remove}>{t('Delete')}</button>}<button className="btn" onClick={onClose}>{t('Cancel')}</button><button className="btn primary" disabled={busy || (!e.title && !e.body.trim())} onClick={save}>{t('Save')}</button></>}>
      {alt}
      <div className="row">
        <div className="field" style={{ width: 170 }}><label>{t('Day')}</label><input type="date" value={e.day} onChange={x => set('day', x.target.value)} /></div>
        {titlesOn(profile) && <div className="field" style={{ flex: 1, minWidth: 180 }}><label>{t('Title (optional)')}</label><input type="text" value={e.title} onChange={x => set('title', x.target.value)} placeholder={t('What was today about?')} /></div>}
      </div>
      <div className="field"><label>{t('What I did')}</label><textarea ref={ta} value={e.body} autoFocus onChange={x => set('body', x.target.value)} placeholder={t('Write freely…')} /></div>
      <div className="field"><label>{t('Mood')}</label>
        <div className="row">{MOODS.map(m => <button key={m} type="button" className={'mood-btn' + (e.mood === m ? ' on' : '')} onClick={() => set('mood', e.mood === m ? null : m)}>{m}</button>)}</div>
      </div>
      <div className="field"><label>{t('Tags (comma separated)')}</label><input type="text" value={e.tagsText} onChange={x => set('tagsText', x.target.value)} placeholder={t('work, family, travel')} /></div>
      {msg && <div className="small muted">{msg}</div>}
    </Modal>
  );
}
