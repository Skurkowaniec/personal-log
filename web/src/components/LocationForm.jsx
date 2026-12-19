import { Flag } from './ui.jsx';
import React, { useState } from 'react';
import Modal from './Modal.jsx';
import PlacePicker from './PlacePicker.jsx';
import { api, saveOrQueue } from '../api.js';
import { t } from '../i18n.js';
import { today } from '../dates.js';

export default function LocationForm({ initial, day, onClose, onSaved }) {
  const [loc, setLoc] = useState(initial || { day: day || today(), name: '', region: '', country: '', cc: '', arrived: '', departed: '', note: '' });
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setLoc(l => ({ ...l, [k]: v }));
  const save = async () => {
    setBusy(true);
    try {
      if (loc.id && initial) await api.put('/api/locations/' + loc.id, loc);
      else await saveOrQueue('locations', loc);
      onSaved?.(); onClose();
    } finally { setBusy(false); }
  };
  const remove = async () => { await api.del('/api/locations/' + loc.id); onSaved?.(); onClose(); };
  return (
    <Modal title={initial ? t('Edit place') : t('Add a place')} onClose={onClose}
      footer={<>{initial && <button className="btn danger" onClick={remove}>{t('Delete')}</button>}<button className="btn" onClick={onClose}>{t('Cancel')}</button><button className="btn primary" disabled={!loc.name || busy} onClick={save}>{t('Save')}</button></>}>
      <div className="field"><label>{t('Day')}</label><input type="date" value={loc.day} onChange={e => set('day', e.target.value)} /></div>
      {loc.name ? (
        <div className="row"><span className="chip"><Flag cc={loc.cc} /> <b>{loc.name}</b> <span className="muted small">{[loc.region, loc.country].filter(Boolean).join(', ')}</span></span>
          <button className="btn link smallall" onClick={() => setLoc(l => ({ ...l, name: '', region: '', country: '', cc: '', lat: null, lon: null }))}>{t('Change')}</button></div>
      ) : (
        <div className="field"><label>{t('Place')}</label><PlacePicker autoFocus onPick={p => setLoc(l => ({ ...l, ...p }))} /></div>
      )}
      {loc.name && !loc.cc && (
        <div className="row">
          <div className="field" style={{ flex: 1 }}><label>{t('Region')}</label><input type="text" value={loc.region} onChange={e => set('region', e.target.value)} /></div>
          <div className="field" style={{ flex: 1 }}><label>{t('Country')}</label><input type="text" value={loc.country} onChange={e => set('country', e.target.value)} /></div>
        </div>
      )}
      <div className="row">
        <div className="field" style={{ flex: 1 }}><label>{t('Arrived')}</label><input type="time" value={loc.arrived || ''} onChange={e => set('arrived', e.target.value)} /></div>
        <div className="field" style={{ flex: 1 }}><label>{t('Left')}</label><input type="time" value={loc.departed || ''} onChange={e => set('departed', e.target.value)} /></div>
      </div>
      <div className="field"><label>{t('Note')}</label><input type="text" value={loc.note || ''} onChange={e => set('note', e.target.value)} placeholder={t('Meeting with client, hotel, etc.')} /></div>
    </Modal>
  );
}
