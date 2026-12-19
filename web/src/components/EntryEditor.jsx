import React, { useState } from 'react';
import Modal from './Modal.jsx';
import { api, saveOrQueue } from '../api.js';
import { t } from '../i18n.js';
import { today } from '../dates.js';
import { entryTitle, entryLabel, titlesOn } from '../entries.js';
import { useApp } from '../context.js';

export const MOODS = ['😀', '🙂', '😐', '😕', '😢', '😠', '😴', '🤒'];

export default function EntryEditor({ initial, day, onClose, onSaved }) {
  const { profile } = useApp();
  const [e, setE] = useState(initial ? { ...initial, tagsText: (initial.tags || []).join(', ') } : { day: day || today(), title: '', body: '', mood: null, tagsText: '' });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const set = (k, v) => setE(x => ({ ...x, [k]: v }));
  const save = async () => {
    setBusy(true); setMsg('');
    const payload = { id: e.id, day: e.day, title: e.title, body: e.body, mood: e.mood, tags: e.tagsText.split(',').map(s => s.trim()).filter(Boolean), source: matchMedia('(max-width: 760px)').matches ? 'phone' : 'desktop' };
    try {
      if (initial?.id) await api.put('/api/entries/' + initial.id, payload);
      else { const r = await saveOrQueue('entries', payload); if (r.queued) setMsg(t('Saved on this device; it will be sent home when your PC is reachable.')); }
      onSaved?.(); onClose();
    } catch (err) { setMsg(err.message); } finally { setBusy(false); }
  };
  const remove = async () => { await api.del('/api/entries/' + initial.id); onSaved?.(); onClose(); };
  return (
    <Modal title={initial ? t('Edit entry') : t('New entry')} onClose={onClose}
      footer={<>{initial?.id && <button className="btn danger" onClick={remove}>{t('Delete')}</button>}<button className="btn" onClick={onClose}>{t('Cancel')}</button><button className="btn primary" disabled={busy || (!e.title && !e.body)} onClick={save}>{t('Save')}</button></>}>
      <div className="row">
        <div className="field" style={{ width: 170 }}><label>{t('Day')}</label><input type="date" value={e.day} onChange={x => set('day', x.target.value)} /></div>
        {titlesOn(profile) && <div className="field" style={{ flex: 1, minWidth: 180 }}><label>{t('Title (optional)')}</label><input type="text" value={e.title} onChange={x => set('title', x.target.value)} placeholder={t('What was today about?')} /></div>}
      </div>
      <div className="field"><label>{t('What I did')}</label><textarea value={e.body} autoFocus onChange={x => set('body', x.target.value)} placeholder={t('Write freely…')} /></div>
      <div className="field"><label>{t('Mood')}</label>
        <div className="row">{MOODS.map(m => <button key={m} type="button" className={'mood-btn' + (e.mood === m ? ' on' : '')} onClick={() => set('mood', e.mood === m ? null : m)}>{m}</button>)}</div>
      </div>
      <div className="field"><label>{t('Tags (comma separated)')}</label><input type="text" value={e.tagsText} onChange={x => set('tagsText', x.target.value)} placeholder={t('work, family, travel')} /></div>
      {msg && <div className="small muted">{msg}</div>}
    </Modal>
  );
}
