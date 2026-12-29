import { Flag } from './ui.jsx';
import React, { useState } from 'react';
import Modal from './Modal.jsx';
import EntryEditor from './EntryEditor.jsx';
import LocationForm from './LocationForm.jsx';
import { api, saveOrQueue } from '../api.js';
import { t } from '../i18n.js';
import { today } from '../dates.js';

// Phone companion actions: new entry, or "I'm here" using the phone's GPS.
export default function QuickAdd({ kind, onClose, toast, offline }) {
  const [mode, setMode] = useState(kind);
  const [geo, setGeo] = useState(null);
  const [err, setErr] = useState('');
  const done = () => { window.dispatchEvent(new Event('pl-changed')); };

  if (mode === 'entry') return <EntryEditor onClose={onClose} onSaved={done} alt={
    <div className="row" style={{ gap: 6 }}>
      <button className="btn soft sm" onClick={() => setMode('checkin')}>📍 {t("I'm here")}</button>
      <button className="btn soft sm" onClick={() => setMode('place')}>🗺️ {t('Add a place')}</button>
    </div>} />;
  if (mode === 'place') return <LocationForm onClose={onClose} onSaved={done} />;
  if (mode === 'checkin') {
    const locate = () => {
      setErr('');
      if (!navigator.geolocation) { setErr(t('This device cannot share its location here. Add the place by name instead.')); return; }
      navigator.geolocation.getCurrentPosition(async pos => {
        const { latitude: lat, longitude: lon } = pos.coords;
        let place = null;
        if (!offline) { try { place = await api.get(`/api/places/nearest?lat=${lat}&lon=${lon}`); } catch {} }
        setGeo({ lat, lon, place });
      }, e => setErr(e.code === 1 ? t('Location permission was denied. Add the place by name instead.') : t('Could not get your location.')), { enableHighAccuracy: false, timeout: 15000 });
    };
    if (!geo && !err) setTimeout(locate, 0);
    const save = async () => {
      const now = new Date();
      const p = geo.place || { name: `${geo.lat.toFixed(3)}, ${geo.lon.toFixed(3)}`, region: '', country: '', cc: '' };
      const r = await saveOrQueue('locations', { day: today(), name: p.name, region: p.region, country: p.country, cc: p.cc, lat: geo.lat, lon: geo.lon, arrived: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`, source: 'phone' });
      toast?.(r.queued ? t('Saved; will be sent home later') : t('Checked in at {p}', { p: p.name }));
      done(); onClose();
    };
    return (
      <Modal title={t("I'm here")} onClose={onClose}
        footer={<><button className="btn" onClick={() => setMode('place')}>{t('Pick by name')}</button><button className="btn primary" disabled={!geo} onClick={save}>{t('Check in')}</button></>}>
        {!geo && !err && <div className="muted">{t('Finding your location…')}</div>}
        {err && <div className="danger small">{err}</div>}
        {geo && (geo.place
          ? <div className="chip" style={{ fontSize: '1.1rem' }}><Flag cc={geo.place.cc} /> <b>{geo.place.name}</b> <span className="muted small">{[geo.place.region, geo.place.country].filter(Boolean).join(', ')}</span></div>
          : <div className="muted">{t('Location saved as coordinates; the city will be filled in at home.')}</div>)}
      </Modal>
    );
  }
  return (
    <Modal title={t('Add')} onClose={onClose}>
      <div className="stack">
        <button className="btn primary" onClick={() => setMode('entry')}>📝 {t('New entry')}</button>
        <button className="btn" onClick={() => setMode('checkin')}>📍 {t("I'm here")}</button>
        <button className="btn" onClick={() => setMode('place')}>🗺️ {t('Add a place by name')}</button>
      </div>
    </Modal>
  );
}
