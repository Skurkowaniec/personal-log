import React, { useState } from 'react';
import { api } from '../api.js';
import { t, languages, setLanguage } from '../i18n.js';
import PlacePicker from '../components/PlacePicker.jsx';
import { applyTheme } from '../theme.js';
import { BookOpen } from 'lucide-react';

// First-run wizard: makes the app the buyer's own. Nothing is tied to the seller.
export default function Setup({ onDone }) {
  const [step, setStep] = useState(0);
  const [p, setP] = useState({ name: '', appName: 'Personal Log', homeCountry: '', homeCity: '', language: 'en', theme: 'system', accent: '#6366f1', weekStart: 1,
    modules: { calendar: true, locations: true, email: true, ai: false } });
  const [pw, setPw] = useState(''); const [pw2, setPw2] = useState('');
  const [recovery, setRecovery] = useState(null);
  const [err, setErr] = useState('');
  const [saved, setSaved] = useState(false);
  const set = (k, v) => { setP(x => ({ ...x, [k]: v })); if (k === 'theme') applyTheme(v); if (k === 'accent') applyTheme(undefined, v); };
  const create = async () => {
    setErr('');
    if (pw.length < 8) return setErr(t('Use at least 8 characters.'));
    if (pw !== pw2) return setErr(t('The passwords do not match.'));
    try { const r = await api.post('/api/setup', { password: pw, profile: p }); setRecovery(r.recoveryKey); setStep(3); }
    catch (e) { setErr(e.message); }
  };
  const printKey = () => {
    const w = window.open('', '_blank', 'width=600,height=400');
    if (!w) return;
    w.document.write(`<html><head><title>Recovery key</title></head><body style="font-family:Segoe UI,sans-serif;padding:40px"><h2>${p.appName} recovery key</h2><p>Keep this somewhere safe. It is the only way back in if you forget your password.</p><p style="font:24px Consolas,monospace;letter-spacing:3px;border:2px dashed #333;padding:16px;text-align:center"></p><p>Created ${new Date().toLocaleDateString()}</p></body></html>`);
    w.document.querySelector('p[style]').textContent = recovery;
    w.document.close(); w.focus(); w.print();
  };
  return (
    <div className="auth"><div className="auth-card stack" style={{ width: 'min(520px, 100%)' }}>
      {step === 0 && <>
        <h1>{t('Welcome')}</h1>
        <p className="muted">{t('This is your private journal, calendar and travel log. Everything is stored encrypted on this computer and belongs only to you.')}</p>
        <div className="field"><label>{t('Language')}</label>
          <select value={p.language} onChange={e => { set('language', e.target.value); setLanguage(e.target.value); }}>
            {languages.map(l => <option key={l.code} value={l.code} disabled={!l.ready}>{l.name}{l.ready ? '' : ' ' + t('(coming soon)')}</option>)}
          </select></div>
        <div className="field"><label>{t('Your name')}</label><input type="text" value={p.name} onChange={e => set('name', e.target.value)} autoFocus /></div>
        <div className="field"><label>{t('Home city (used to count days away)')}</label>
          {p.homeCity ? <div className="row"><span className="chip">{p.homeCity}</span><button className="btn link smallall" onClick={() => { set('homeCity', ''); set('homeCountry', ''); }}>{t('Change')}</button></div>
            : <PlacePicker onPick={c => setP(x => ({ ...x, homeCity: [c.name, c.country].filter(Boolean).join(', '), homeCountry: c.cc }))} />}
        </div>
        <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn primary" onClick={() => setStep(1)}>{t('Next')}</button></div>
      </>}
      {step === 1 && <>
        <h2>{t('Make it yours')}</h2>
        <div className="field"><label>{t('App name')}</label><input type="text" value={p.appName} onChange={e => set('appName', e.target.value)} /></div>
        <div className="row">
          <div className="field" style={{ flex: 1 }}><label>{t('Theme')}</label><select value={p.theme} onChange={e => set('theme', e.target.value)}><option value="system">{t('Automatic (follow Windows)')}</option><option value="light">{t('Light')}</option><option value="dark">{t('Dark')}</option></select></div>
          <div className="field" style={{ width: 110 }}><label>{t('Colour')}</label><input type="color" value={p.accent} onChange={e => set('accent', e.target.value)} style={{ height: 40, width: '100%' }} /></div>
          <div className="field" style={{ flex: 1 }}><label>{t('Week starts on')}</label><select value={p.weekStart} onChange={e => set('weekStart', +e.target.value)}><option value={1}>{t('Monday')}</option><option value={0}>{t('Sunday')}</option><option value={6}>{t('Saturday')}</option></select></div>
        </div>
        <div className="field"><label>{t('Modules')}</label>
          {[['calendar', 'Calendar'], ['locations', 'Location history'], ['email', 'Email integration'], ['ai', 'AI assistant (off until you add a key)']].map(([k, label]) => (
            <label key={k} className="check"><input type="checkbox" checked={p.modules[k]} onChange={e => set('modules', { ...p.modules, [k]: e.target.checked })} /> {t(label)}</label>
          ))}
        </div>
        <div className="row" style={{ justifyContent: 'space-between' }}><button className="btn" onClick={() => setStep(0)}>{t('Back')}</button><button className="btn primary" onClick={() => setStep(2)}>{t('Next')}</button></div>
      </>}
      {step === 2 && <>
        <h2>{t('Choose a password')}</h2>
        <p className="muted small">{t('Your journal is encrypted with this password. Nobody, including the maker of this app, can open it without the password or your recovery key.')}</p>
        <div className="field"><label>{t('Password')}</label><input type="password" value={pw} onChange={e => setPw(e.target.value)} autoFocus autoComplete="new-password" /></div>
        <div className="field"><label>{t('Repeat password')}</label><input type="password" value={pw2} onChange={e => setPw2(e.target.value)} autoComplete="new-password" onKeyDown={e => e.key === 'Enter' && create()} /></div>
        {err && <div className="danger small">{err}</div>}
        <div className="row" style={{ justifyContent: 'space-between' }}><button className="btn" onClick={() => setStep(1)}>{t('Back')}</button><button className="btn primary" onClick={create}>{t('Create my journal')}</button></div>
      </>}
      {step === 3 && <>
        <h2>{t('Your recovery key')}</h2>
        <p className="muted small">{t('If you forget your password, this key is the only way to open your journal. Print it or write it down and keep it somewhere safe.')}</p>
        <div className="recovery">{recovery}</div>
        <div className="row"><button className="btn" onClick={printKey}>{t('Print')}</button><button className="btn" onClick={() => navigator.clipboard?.writeText(recovery)}>{t('Copy')}</button></div>
        <label className="check"><input type="checkbox" checked={saved} onChange={e => setSaved(e.target.checked)} /> {t('I have stored my recovery key safely')}</label>
        <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn primary" disabled={!saved} onClick={onDone}>{t('Open my journal')}</button></div>
      </>}
    </div></div>
  );
}
