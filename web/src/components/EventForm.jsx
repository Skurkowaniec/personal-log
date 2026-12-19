import React, { useState } from 'react';
import Modal from './Modal.jsx';
import { api } from '../api.js';
import { t } from '../i18n.js';
import { addDays, pad, today } from '../dates.js';

const localParts = iso => { const d = new Date(iso); return { day: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: `${pad(d.getHours())}:${pad(d.getMinutes())}` }; };

export default function EventForm({ initial, day, onClose, onSaved }) {
  const init = initial ? (initial.all_day
    ? { title: initial.title, day: initial.start, endDay: initial.end ? addDays(initial.end, -1) : initial.start, allDay: true, start: '09:00', end: '10:00', location: initial.location, description: initial.description }
    : { title: initial.title, day: localParts(initial.start).day, endDay: localParts(initial.end || initial.start).day, allDay: false, start: localParts(initial.start).time, end: localParts(initial.end || initial.start).time, location: initial.location, description: initial.description })
    : { title: '', day: day || today(), endDay: day || today(), allDay: false, start: '09:00', end: '10:00', location: '', description: '' };
  const [f, setF] = useState(init);
  const readOnly = initial && initial.calendar_id !== 'local';
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  const save = async () => {
    const body = f.allDay
      ? { title: f.title, all_day: 1, start: f.day, end: addDays(f.endDay < f.day ? f.day : f.endDay, 1), location: f.location, description: f.description }
      : { title: f.title, all_day: 0, start: new Date(`${f.day}T${f.start}`).toISOString(), end: new Date(`${f.endDay < f.day ? f.day : f.endDay}T${f.end}`).toISOString(), location: f.location, description: f.description };
    if (initial) await api.put('/api/events/' + initial.id, body); else await api.post('/api/events', body);
    onSaved?.(); onClose();
  };
  const remove = async () => { await api.del('/api/events/' + initial.id); onSaved?.(); onClose(); };
  return (
    <Modal title={readOnly ? initial.title : initial ? t('Edit appointment') : t('New appointment')} onClose={onClose}
      footer={readOnly ? <button className="btn" onClick={onClose}>{t('Close')}</button> : <>{initial && <button className="btn danger" onClick={remove}>{t('Delete')}</button>}<button className="btn" onClick={onClose}>{t('Cancel')}</button><button className="btn primary" disabled={!f.title} onClick={save}>{t('Save')}</button></>}>
      {readOnly && <div className="small muted">{t('From {cal}. Imported appointments are read-only here; change them in the original calendar.', { cal: initial.calendar_name })}</div>}
      <fieldset disabled={readOnly} style={{ border: 'none', padding: 0, margin: 0 }} className="stack">
        <div className="field"><label>{t('Title')}</label><input type="text" value={f.title} onChange={e => set('title', e.target.value)} autoFocus /></div>
        <label className="row small"><input type="checkbox" checked={f.allDay} onChange={e => set('allDay', e.target.checked)} /> {t('All day')}</label>
        <div className="row">
          <div className="field" style={{ flex: 1 }}><label>{t('From')}</label><input type="date" value={f.day} onChange={e => set('day', e.target.value)} /></div>
          {!f.allDay && <div className="field" style={{ width: 120 }}><label>&nbsp;</label><input type="time" value={f.start} onChange={e => set('start', e.target.value)} /></div>}
        </div>
        <div className="row">
          <div className="field" style={{ flex: 1 }}><label>{t('To')}</label><input type="date" value={f.endDay} onChange={e => set('endDay', e.target.value)} /></div>
          {!f.allDay && <div className="field" style={{ width: 120 }}><label>&nbsp;</label><input type="time" value={f.end} onChange={e => set('end', e.target.value)} /></div>}
        </div>
        <div className="field"><label>{t('Location')}</label><input type="text" value={f.location || ''} onChange={e => set('location', e.target.value)} /></div>
        <div className="field"><label>{t('Notes')}</label><textarea style={{ minHeight: 80 }} value={f.description || ''} onChange={e => set('description', e.target.value)} /></div>
      </fieldset>
    </Modal>
  );
}
