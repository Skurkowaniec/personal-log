import React, { useState } from 'react';
import { api } from '../api.js';
import { t } from '../i18n.js';
import { useApp } from '../context.js';
import { useData, changed } from '../useData.js';
import { SyncNow } from '../components/ui.jsx';

export default function EmailSettings() {
  const { toast } = useApp();
  const { data: presets } = useData(() => api.get('/api/email/presets'), []);
  const { data: accounts, reload } = useData(() => api.get('/api/email/accounts'), []);
  const [f, setF] = useState({ provider: 'gmail', username: '', password: '', host: '', port: 993, days_back: 365 });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const preset = presets?.[f.provider];
  const add = async () => {
    setBusy(true); setMsg('');
    try { await api.post('/api/email/accounts', { ...f, name: preset?.name + ' (' + f.username + ')' }); setF({ ...f, username: '', password: '' }); toast(t('Mailbox connected. Importing in the background…')); reload(); setTimeout(reload, 8000); }
    catch (e) { setMsg(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="grid auto">
      <section className="card">
        <div className="row between"><h2>{t('Connected mailboxes')}</h2><SyncNow what="email" className="btn sm" label={t('Sync all')} /></div>
        {!accounts?.length ? <div className="empty">{t('No mailboxes yet.')}</div> : (
          <ul className="list">{accounts.map(a => (
            <li key={a.id} className="stack" style={{ gap: 6 }}>
              <div className="row" style={{ justifyContent: 'space-between' }}><b>{a.name}</b><span className="small muted">{t('{n} emails', { n: a.email_count })}</span></div>
              <div className="small muted">{a.last_error ? <span className="danger">{a.last_error}</span> : a.last_sync ? t('Synced {d}', { d: new Date(a.last_sync).toLocaleString() }) : t('Importing…')}</div>
              <div className="row">
                <button className="btn sm" onClick={async () => { const r = await api.post(`/api/email/accounts/${a.id}/sync`); toast(r.ok ? t('{n} new emails', { n: r.added }) : r.error); reload(); changed(); }}>{t('Sync now')}</button>
                <label className="check"><input type="checkbox" checked={!!a.enabled} onChange={async e => { await api.put('/api/email/accounts/' + a.id, { enabled: e.target.checked }); reload(); changed(); }} /> {t('Show')}</label>
                <button className="btn sm danger" onClick={async () => { if (confirm(t('Disconnect this mailbox? Imported email headers are removed from the journal (nothing is deleted from your mailbox).'))) { await api.del('/api/email/accounts/' + a.id); reload(); changed(); } }}>{t('Disconnect')}</button>
              </div>
            </li>))}</ul>)}
        <p className="small muted">{t('Only the date, sender, recipients and subject are read and stored (encrypted) on this PC. Nothing is ever sent, moved or deleted.')}</p>
      </section>
      <section className="card stack">
        <h2>{t('Connect a mailbox')}</h2>
        <div className="field"><label>{t('Provider')}</label>
          <select value={f.provider} onChange={e => setF({ ...f, provider: e.target.value, host: '' })}>{presets && Object.entries(presets).map(([k, p]) => <option key={k} value={k}>{p.name}</option>)}</select></div>
        {preset?.help && <div className="small muted">{t(preset.help)}</div>}
        {f.provider === 'other' && <div className="row">
          <div className="field" style={{ flex: 1 }}><label>{t('IMAP server')}</label><input type="text" value={f.host} onChange={e => setF({ ...f, host: e.target.value })} placeholder="imap.example.com" /></div>
          <div className="field" style={{ width: 100 }}><label>{t('Port')}</label><input type="number" value={f.port} onChange={e => setF({ ...f, port: e.target.value })} /></div></div>}
        <div className="field"><label>{t('Email address')}</label><input type="text" value={f.username} onChange={e => setF({ ...f, username: e.target.value })} autoComplete="off" /></div>
        <div className="field"><label>{f.provider === 'gmail' ? t('App password') : t('Password')}</label><input type="password" value={f.password} onChange={e => setF({ ...f, password: e.target.value })} autoComplete="new-password" /></div>
        <div className="field"><label>{t('Import how far back')}</label>
          <select value={f.days_back} onChange={e => setF({ ...f, days_back: +e.target.value })}><option value={30}>{t('30 days')}</option><option value={365}>{t('1 year')}</option><option value={1095}>{t('3 years')}</option><option value={3650}>{t('10 years')}</option></select></div>
        {msg && <div className="small danger">{msg}</div>}
        <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn primary" disabled={busy || !f.username || !f.password} onClick={add}>{busy ? t('Checking…') : t('Connect')}</button></div>
      </section>
    </div>
  );
}
