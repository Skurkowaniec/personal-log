import React, { useEffect, useState } from 'react';
import { api } from '../api.js';
import { t, languages, setLanguage } from '../i18n.js';
import { useApp } from '../context.js';
import { useData, changed } from '../useData.js';
import { registerSecurityKey } from '../webauthn.js';
import EmailSettings from './EmailSettings.jsx';
import Modal from '../components/Modal.jsx';
import { Switch, SyncNow } from '../components/ui.jsx';
import { applyTheme } from '../theme.js';
import PlacePicker from '../components/PlacePicker.jsx';
import { Home as HomeIcon } from 'lucide-react';

const SECTIONS = [
  ['profile', 'Profile and appearance'], ['calendars', 'Calendars'], ['email', 'Email'], ['devices', 'Phone and work PC'],
  ['security', 'Security'], ['data', 'Backups and export'], ['about', 'About'],
];

export default function Settings({ route }) {
  const sec = route.parts[1] || 'profile';
  return (
    <div>
      <div className="page-head"><div><div className="eyebrow">{t('Make it yours')}</div><h1>{t('Settings')}</h1></div></div>
      <div className="tabs-line">
        {SECTIONS.map(([k, label]) => <a key={k} href={'#/settings/' + k} className={sec === k ? 'active' : ''}>{t(label)}</a>)}
      </div>
      {sec === 'profile' && <Profile />}
      {sec === 'calendars' && <Calendars />}
      {sec === 'email' && <EmailSettings />}
      {sec === 'devices' && <Devices />}
      {sec === 'security' && <Security />}
      {sec === 'data' && <DataSection />}
      {sec === 'about' && <About />}
    </div>
  );
}

function Profile() {
  const { profile, refresh, toast } = useApp();
  const [p, setP] = useState(profile);
  const set = (k, v) => { setP(x => ({ ...x, [k]: v })); if (k === 'theme') applyTheme(v); if (k === 'accent') applyTheme(undefined, v); };
  const save = async () => { await api.put('/api/profile', p); if (p.language) setLanguage(p.language); await refresh(); toast(t('Saved')); };
  return (
    <section className="card stack" style={{ maxWidth: 640 }}>
      <div className="row">
        <div className="field" style={{ flex: 1 }}><label>{t('Your name')}</label><input type="text" value={p.name || ''} onChange={e => set('name', e.target.value)} /></div>
        <div className="field" style={{ flex: 1 }}><label>{t('App name')}</label><input type="text" value={p.appName || ''} onChange={e => set('appName', e.target.value)} /></div>
      </div>
      <div className="row">
        <div className="field" style={{ flex: 1 }}><label>{t('Language')}</label><select value={p.language || 'en'} onChange={e => set('language', e.target.value)}>{languages.map(l => <option key={l.code} value={l.code} disabled={!l.ready}>{l.name}{l.ready ? '' : ' ' + t('(coming soon)')}</option>)}</select></div>
        <div className="field" style={{ flex: 1 }}><label>{t('Home')}</label>
          {p.homeCity ? <div className="row"><span className="chip"><HomeIcon className="ico-sm" />{p.homeCity}<span className="pill">{t('Home')}</span></span><button type="button" className="btn ghost sm" onClick={() => setP(x => ({ ...x, homeCity: '', homeCountry: '' }))}>{t('Change')}</button></div>
            : <PlacePicker placeholder={t('Your home city')} onPick={c => setP(x => ({ ...x, homeCity: [c.name, c.country].filter(Boolean).join(', '), homeCountry: c.cc }))} />}
          <div className="xs faint" style={{ marginTop: 4 }}>{t('Marked as Home, left out of place stats, and used to count days abroad.')}</div></div>
      </div>
      <div className="row">
        <div className="field" style={{ flex: 1 }}><label>{t('Theme')}</label><div className="seg">{[['system', 'Auto'], ['light', 'Light'], ['dark', 'Dark']].map(([v, l]) => <button key={v} type="button" className={(p.theme || 'system') === v ? 'active' : ''} onClick={() => set('theme', v)}>{t(l)}</button>)}</div></div>
        <div className="field" style={{ width: 110 }}><label>{t('Colour')}</label><input type="color" value={p.accent || '#6366f1'} onChange={e => set('accent', e.target.value)} style={{ height: 40, width: '100%' }} /></div>
        <div className="field" style={{ flex: 1 }}><label>{t('Week starts on')}</label><select value={p.weekStart ?? 1} onChange={e => set('weekStart', +e.target.value)}><option value={1}>{t('Monday')}</option><option value={0}>{t('Sunday')}</option><option value={6}>{t('Saturday')}</option></select></div>
      </div>
      <div className="field"><label>{t('Journal')}</label>
        <label className="check"><input type="checkbox" checked={p.entryTitles !== false} onChange={e => set('entryTitles', e.target.checked)} /> {t('Give entries a title (optional field when writing)')}</label>
        <label className="check"><input type="checkbox" checked={p.mergeDays !== false} onChange={e => set('mergeDays', e.target.checked)} /> {t('One entry per day: add new writing (from any device) to that day\'s entry')}</label>
      </div>
      <div className="field"><label>{t('Modules')}</label>
        {[['calendar', 'Calendar'], ['locations', 'Location history'], ['email', 'Email integration'], ['ai', 'AI assistant']].map(([k, label]) => (
          <label key={k} className="check"><input type="checkbox" checked={p.modules?.[k] !== false} onChange={e => set('modules', { ...p.modules, [k]: e.target.checked })} /> {t(label)}</label>))}
      </div>
      <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn primary" onClick={save}>{t('Save')}</button></div>
    </section>
  );
}

const HOW_TO = {
  google: 'Google Calendar on a computer → Settings → pick the calendar → "Integrate calendar" → copy "Secret address in iCal format".',
  outlook: 'Outlook.com → Settings → Calendar → Shared calendars → "Publish a calendar" → choose "Can view all details" → copy the ICS link.',
  icloud: 'iCloud.com → Calendar → share icon next to the calendar → tick "Public Calendar" → copy the link (webcal://…).',
};

function Calendars() {
  const { toast } = useApp();
  const { data, reload } = useData(() => api.get('/api/calendars'), []);
  const [f, setF] = useState({ name: '', url: '', color: '#0ea5e9' });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const add = async () => {
    setBusy(true); setMsg('');
    try { const r = await api.post('/api/calendars', f); setMsg(r.result ? (r.result.ok ? t('Imported {n} appointments.', { n: r.result.count }) : t('Added, but the first sync failed: {e}', { e: r.result.error })) : t('Added.')); setF({ name: '', url: '', color: '#0ea5e9' }); reload(); changed(); }
    catch (e) { setMsg(e.message); } finally { setBusy(false); }
  };
  const importFile = async (cal, file) => {
    const text = await file.text();
    const r = await api.postText(`/api/calendars/${cal.id}/import`, text);
    toast(t('Imported {n} appointments.', { n: r.count })); reload(); changed();
  };
  return (
    <div className="grid auto">
      <section className="card">
        <div className="row between"><h2>{t('Your calendars')}</h2><SyncNow what="calendars" className="btn sm" label={t('Sync all')} /></div>
        <ul className="list">{(data || []).map(c => (
          <li key={c.id} className="stack" style={{ gap: 6 }}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <span className="row"><input type="color" value={c.color} onChange={async e => { await api.put('/api/calendars/' + c.id, { color: e.target.value }); reload(); changed(); }} style={{ width: 28, height: 28, border: 'none', background: 'none' }} /><b>{c.name}</b><span className="small muted">{t('{n} appointments', { n: c.event_count })}</span></span>
              <label className="check"><input type="checkbox" checked={!!c.enabled} onChange={async e => { await api.put('/api/calendars/' + c.id, { enabled: e.target.checked }); reload(); changed(); }} /> {t('Show')}</label>
            </div>
            {c.kind === 'ics' && <div className="small muted">{c.last_error ? <span className="danger">{t('Last sync failed: {e}', { e: c.last_error })}</span> : c.last_sync ? t('Synced {d}', { d: new Date(c.last_sync).toLocaleString() }) : t('Not synced yet')}</div>}
            <div className="row">
              {c.kind === 'ics' && <button className="btn sm" onClick={async () => { const r = await api.post(`/api/calendars/${c.id}/sync`); toast(r.ok ? t('Synced {n} appointments', { n: r.count }) : r.error); reload(); changed(); }}>{t('Sync now')}</button>}
              {c.kind !== 'ics' && <label className="btn sm">{t('Import .ics file')}<input type="file" accept=".ics,text/calendar" hidden onChange={e => e.target.files[0] && importFile(c, e.target.files[0])} /></label>}
              {c.id !== 'local' && <button className="btn sm danger" onClick={async () => { if (confirm(t('Remove this calendar and its imported appointments?'))) { await api.del('/api/calendars/' + c.id); reload(); changed(); } }}>{t('Remove')}</button>}
            </div>
          </li>))}</ul>
      </section>
      <section className="card stack">
        <h2>{t('Add a calendar')}</h2>
        <p className="small muted">{t('Paste a private calendar link to keep it in sync every 15 minutes (read-only), or leave the link empty to create a calendar you fill from .ics files.')}</p>
        <div className="field"><label>{t('Name')}</label><input type="text" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} placeholder={t('e.g. Gmail calendar')} /></div>
        <div className="field"><label>{t('Calendar link (optional)')}</label><input type="url" value={f.url} onChange={e => setF({ ...f, url: e.target.value })} placeholder="https://calendar.google.com/calendar/ical/…/basic.ics" /></div>
        <div className="field" style={{ width: 120 }}><label>{t('Colour')}</label><input type="color" value={f.color} onChange={e => setF({ ...f, color: e.target.value })} style={{ height: 36, width: '100%' }} /></div>
        {msg && <div className="small">{msg}</div>}
        <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn primary" disabled={!f.name || busy} onClick={add}>{busy ? t('Importing…') : t('Add calendar')}</button></div>
        <details><summary className="small">{t('Where do I find the link?')}</summary>
          <ul className="small">{Object.entries(HOW_TO).map(([k, v]) => <li key={k} style={{ marginTop: 6 }}><b>{k === 'google' ? 'Google / Gmail' : k === 'outlook' ? 'Outlook / Hotmail' : 'iCloud'}:</b> {t(v)}</li>)}</ul>
        </details>
      </section>
    </div>
  );
}

function Devices() {
  const { toast } = useApp();
  const { data: c, reload } = useData(() => api.get('/api/companion'), []);
  useEffect(() => { if (!c?.enabled || c.state === 'online') return; const id = setTimeout(reload, 2500); return () => clearTimeout(id); }, [c]);
  const [pairing, setPairing] = useState(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const run = async fn => { setErr(''); setBusy(true); try { await fn(); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  return (
    <div className="grid cols-2">
      <section className="card stack">
        <div className="card-head" style={{ marginBottom: 0 }}><h2>{t('Companion app')}</h2>
          <Switch checked={c?.enabled} disabled={busy} onChange={on => run(async () => { if (on) await api.post('/api/companion/enable'); else if (confirm(t('Turn off the companion? All connected devices will be disconnected.'))) await api.post('/api/companion/disable'); reload(); })} /></div>
        <p className="small muted">{t('Use Personal Log on your iPhone, Android phone or work PC browser. No accounts and no network setup: while Personal Log is open here, your devices find this PC by themselves.')}</p>
        <div className="note">{t('End-to-end encrypted: the connection only carries scrambled data. Your journal stays on this PC. Devices can write entries any time (they are sent when this PC is on) and view the last 60 days while it is on.')}</div>
        {c?.enabled && <div className="row small"><span className={'dot' + (c.state === 'online' ? '' : ' off')} />{c.state === 'online' ? t('Reachable by your devices') : c.state === 'error' ? <span className="danger">{c.lastError}</span> : t('Connecting…')}
          {c.state === 'online' && c.lastError && <span className="xs danger">{c.lastError}</span>}</div>}
        {err && <div className="danger small">{err}</div>}
      </section>
      <section className="card stack">
        <h2>{t('Connected devices')}</h2>
        {!c?.enabled ? <div className="empty">{t('Turn on the companion app first.')}</div> : <>
          <ul className="list">{(c.devices || []).map(d => (
            <li key={d.id} className="row between"><div><div className="title">{d.name}</div><div className="xs faint">{d.lastSeen ? t('Last seen {d}', { d: new Date(d.lastSeen).toLocaleString() }) : t('Not used yet')}</div></div>
              <button className="btn sm danger" onClick={() => run(async () => { await api.del('/api/companion/devices/' + d.id); reload(); toast(t('Device disconnected')); })}>{t('Disconnect')}</button></li>))}
            {!c.devices?.length && <li className="empty">{t('No devices yet.')}</li>}</ul>
          <div className="field" style={{ marginBottom: 0 }}><label>{t('Name of the new device')}</label>
            <div className="row"><input type="text" value={name} onChange={e => setName(e.target.value)} style={{ flex: 1 }} placeholder={t('e.g. My iPhone or Work PC')} onKeyDown={e => e.key === 'Enter' && name.trim() && e.currentTarget.nextSibling.click()} />
              <button className="btn primary" disabled={busy || !name.trim()} onClick={() => run(async () => { setPairing({ ...(await api.post('/api/companion/pair', { name: name.trim() })), name: name.trim() }); setName(''); reload(); })}>{t('Connect new device')}</button></div></div>
        </>}
      </section>
      <HomePcCard />
      {pairing && <Modal title={t('Connect {name}', { name: pairing.name })} onClose={() => { setPairing(null); reload(); }}>
        <div className="row" style={{ alignItems: 'flex-start', gap: 20 }}>
          <img src={pairing.qr} alt="QR code" className="qr" />
          <div className="stack grow" style={{ minWidth: 220 }}>
            <div className="install-steps small">
              <div><b>1.</b> {t('On your phone, scan this QR code with the camera (or open {url} on the work PC).', { url: pairing.companionUrl })}</div>
              <div><b>2.</b> {t('iPhone: tap Share, then Add to Home Screen, and open the app from there. Android: tap Install.')}</div>
              <div><b>3.</b> {t('Enter this code:')}</div>
            </div>
            <div className="recovery" style={{ fontSize: '1.5rem' }}>{pairing.code}</div>
            <div className="xs faint">{t('The code works once and expires in 15 minutes.')}</div>
          </div>
        </div>
      </Modal>}
    </div>
  );
}

// Home PC behaviour (desktop app only): stay in the tray, start with Windows, unlock automatically.
function HomePcCard() {
  const { toast } = useApp();
  const { data: d, reload } = useData(() => api.get('/api/desktop'), []);
  const [err, setErr] = useState('');
  if (!d?.available || !d.local) return null;
  const put = async b => { setErr(''); try { await api.put('/api/desktop', b); reload(); toast(t('Saved')); } catch (e) { setErr(e.message); } };
  return (
    <section className="card stack">
      <h2>{t('Keep your devices in sync')}</h2>
      <p className="small muted">{t('Devices sync whenever Personal Log runs and is unlocked here. Closing the window keeps it running in the tray (bottom right, next to the clock); use Quit there to stop it.')}</p>
      <label className="check"><Switch checked={d.startWithWindows} onChange={on => put({ startWithWindows: on })} /> {t('Start Personal Log with Windows (in the tray)')}</label>
      <label className="check"><Switch checked={d.autoUnlock} disabled={!d.canAutoUnlock || (d.secondFactorOnThisPC && !d.autoUnlock)} onChange={on => put({ autoUnlock: on })} /> {t('Unlock automatically on this PC')}</label>
      <div className="xs faint">{d.secondFactorOnThisPC ? t('Not available while a security key is required on this PC.') : t('Your key is protected by your Windows account: anyone who can sign in to this Windows user can open the journal. Phones and the work PC still need pairing.')}</div>
      {err && <div className="danger small">{err}</div>}
    </section>);
}

function Security() {
  const { toast } = useApp();
  const { data: tfa, reload } = useData(() => api.get('/api/2fa'), []);
  const { data: keys, reload: reloadKeys } = useData(() => api.get('/api/webauthn/keys'), []);
  const [pw, setPw] = useState({ current: '', next: '' });
  const [setup, setSetup] = useState(null);
  const [code, setCode] = useState('');
  const [newRk, setNewRk] = useState(null);
  const [keyName, setKeyName] = useState('YubiKey');
  const [err, setErr] = useState('');
  const run = async fn => { setErr(''); try { await fn(); } catch (e) { setErr(e.message); } };
  return (
    <div className="grid auto">
      <section className="card stack">
        <h2>{t('Security key (YubiKey)')}</h2>
        <p className="small muted">{t('Use your YubiKey as a second step when unlocking your journal.')}</p>
        <label className="check"><Switch checked={tfa?.onThisPC} onChange={on => run(async () => { await api.put('/api/2fa/this-pc', { on }); reload(); toast(on ? t('Security key now required to unlock') : t('Password alone unlocks this PC')); })} /> {t('Require it when unlocking on this PC')}</label>
        <ul className="list">{(keys?.keys || []).map(k => <li key={k.id} className="row" style={{ justifyContent: 'space-between' }}>
          <span>🔑 <b>{k.name}</b> <span className="small muted">{k.rpID}{k.lastUsed ? ' · ' + t('last used {d}', { d: new Date(k.lastUsed).toLocaleDateString() }) : ''}</span></span>
          <button className="btn sm danger" onClick={() => run(async () => { await api.del('/api/webauthn/keys/' + encodeURIComponent(k.id)); reloadKeys(); reload(); })}>{t('Remove')}</button></li>)}</ul>
        <div className="row"><input type="text" value={keyName} onChange={e => setKeyName(e.target.value)} style={{ flex: 1 }} />
          <button className="btn primary" disabled={!window.isSecureContext || /^[\d.]+$/.test(location.hostname)} onClick={() => run(async () => { await registerSecurityKey(keyName); toast(t('Security key added')); reloadKeys(); reload(); })}>{t('Add security key')}</button></div>
        {(!window.isSecureContext || /^[\d.]+$/.test(location.hostname)) && <div className="small muted">{t('Restart Personal Log to add a key (the window must open on localhost).')}</div>}
      </section>
      <section className="card stack">
        <h2>{t('Authenticator code')}</h2>
        <p className="small muted">{t('Works with Yubico Authenticator, Google or Microsoft Authenticator, Aegis and others. Useful as a backup to your key.')}</p>
        {tfa?.enabled ? <>
          <div className="ok">✓ {t('Authenticator codes are on')}</div>
          <button className="btn danger" onClick={() => run(async () => { const password = prompt(t('Enter your password to turn this off')); if (!password) return; await api.post('/api/2fa/disable', { password }); reload(); })}>{t('Turn off')}</button>
        </> : setup ? <>
          <img src={setup.qr} alt="QR code" width={200} height={200} style={{ background: '#fff', padding: 6, borderRadius: 8 }} />
          <div className="small muted">{t('Or enter this key:')} <code>{setup.secret}</code></div>
          <div className="row"><input type="text" inputMode="numeric" placeholder="123456" value={code} onChange={e => setCode(e.target.value)} style={{ width: 140 }} />
            <button className="btn primary" onClick={() => run(async () => { await api.post('/api/2fa/enable', { code }); setSetup(null); setCode(''); reload(); toast(t('Authenticator codes are on')); })}>{t('Confirm')}</button></div>
        </> : <button className="btn" onClick={() => run(async () => setSetup(await api.post('/api/2fa/setup')))}>{t('Set up authenticator')}</button>}
      </section>
      <section className="card stack">
        <h2>{t('Password')}</h2>
        <div className="field"><label>{t('Current password')}</label><input type="password" value={pw.current} onChange={e => setPw({ ...pw, current: e.target.value })} /></div>
        <div className="field"><label>{t('New password')}</label><input type="password" value={pw.next} onChange={e => setPw({ ...pw, next: e.target.value })} /></div>
        <button className="btn primary" onClick={() => run(async () => { await api.post('/api/password', pw); setPw({ current: '', next: '' }); toast(t('Password changed')); })}>{t('Change password')}</button>
      </section>
      <section className="card stack">
        <h2>{t('Recovery key')}</h2>
        <p className="small muted">{t('Making a new recovery key makes the old one stop working.')}</p>
        {newRk ? <div className="recovery">{newRk}</div> :
          <button className="btn" onClick={() => run(async () => { const password = prompt(t('Enter your password')); if (!password) return; setNewRk((await api.post('/api/recovery-key', { password })).recoveryKey); })}>{t('Make a new recovery key')}</button>}
        <h2 style={{ marginTop: 12 }}>{t('Signed-in devices')}</h2>
        <div className="row"><button className="btn" onClick={() => run(async () => { await api.post('/api/sessions/clear'); toast(t('Other devices were signed out')); })}>{t('Sign out all other devices')}</button>
          <button className="btn" onClick={() => run(async () => { await api.post('/api/lock'); location.reload(); })}>{t('Lock now')}</button></div>
      </section>
      {err && <div className="danger">{err}</div>}
    </div>
  );
}

function DataSection() {
  const { toast } = useApp();
  const { data: s, reload } = useData(() => api.get('/api/settings'), []);
  const [dir, setDir] = useState(null);
  const importJson = async file => {
    const data = JSON.parse(await file.text());
    const r = await api.post('/api/import/json', data);
    toast(t('Imported {n} items', { n: r.imported })); changed();
  };
  return (
    <div className="grid auto">
      <section className="card stack">
        <h2>{t('Export your data')}</h2>
        <p className="small muted">{t('Your data is yours. Export everything at any time in open formats.')}</p>
        <div className="row">
          <a className="btn" href="/api/export/json">{t('Everything (JSON)')}</a>
          <a className="btn" href="/api/export/markdown">{t('Journal (Markdown)')}</a>
          <a className="btn" href="/api/export/csv/entries">{t('Entries (CSV)')}</a>
          <a className="btn" href="/api/export/csv/locations">{t('Places (CSV)')}</a>
        </div>
        <h2 style={{ marginTop: 12 }}>{t('Import')}</h2>
        <label className="btn" style={{ alignSelf: 'flex-start' }}>{t('Import a Personal Log export or unsent entries file')}<input type="file" accept=".json" hidden onChange={e => e.target.files[0] && importJson(e.target.files[0])} /></label>
      </section>
      <section className="card stack">
        <h2>{t('Backups')}</h2>
        <label className="check"><input type="checkbox" checked={!!s?.backupEnabled} onChange={async e => { await api.put('/api/settings', { backupEnabled: e.target.checked }); reload(); }} /> {t('Back up automatically once a day (keeps the last 30)')}</label>
        <div className="field"><label>{t('Backup folder (e.g. a USB drive or your OneDrive folder)')}</label>
          <div className="row"><input type="text" value={dir ?? s?.backupDir ?? ''} onChange={e => setDir(e.target.value)} style={{ flex: 1 }} />
            <button className="btn" onClick={async () => { await api.put('/api/settings', { backupDir: dir ?? s.backupDir }); setDir(null); reload(); toast(t('Saved')); }}>{t('Save')}</button></div></div>
        <div className="small muted">{t('Last backup')}: {s?.lastBackup || t('none yet')}</div>
        <button className="btn primary" style={{ alignSelf: 'flex-start' }} onClick={async () => { await api.post('/api/backup'); reload(); toast(t('Backup made')); }}>{t('Back up now')}</button>
        <p className="small muted">{t('Backups stay encrypted. To restore, copy journal.db and vault.json from a backup into your data folder: {d}', { d: s?.dataDir || '' })}</p>
      </section>
    </div>
  );
}

function About() {
  const { status } = useApp();
  return (
    <section className="card stack" style={{ maxWidth: 640 }}>
      <h2>Personal Log {status.version}</h2>
      <p className="small">{t('Private journal, calendar and travel log. Your data is stored encrypted (SQLCipher, AES-256) on this computer only.')}</p>
      <p className="small muted">{t('City data © GeoNames (CC BY 4.0) and country-state-city (ODbL).')}</p>
    </section>
  );
}
