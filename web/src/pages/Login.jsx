import React, { useState } from 'react';
import { api } from '../api.js';
import { t } from '../i18n.js';
import { securityKeyLogin } from '../webauthn.js';
import { BookOpen, KeyRound } from 'lucide-react';

export default function Login({ onDone }) {
  const [mode, setMode] = useState('login');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [need2fa, setNeed2fa] = useState(null); // { methods: ['totp','key'] }
  const [recoveryKey, setRecoveryKey] = useState('');
  const [newPw, setNewPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const login = async (extra = {}) => {
    setErr(''); setBusy(true);
    try { await api.post('/api/login', { password, ...extra }); onDone(); }
    catch (e) {
      if (e.body?.needCode) setNeed2fa({ methods: e.body.methods || ['totp'] });
      if (!(e.body?.needCode && !extra.code && !extra.assertion)) setErr(e.message);
    } finally { setBusy(false); }
  };
  const useKey = async () => {
    setErr('');
    try {
      const assertion = await securityKeyLogin(password);
      await login({ assertion });
    } catch (e) { setErr(e.message || t('Security key sign-in was cancelled.')); }
  };
  const recover = async () => {
    setErr(''); setBusy(true);
    try { await api.post('/api/recover', { recoveryKey, newPassword: newPw }); onDone(); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="auth"><div className="auth-card stack">
      <div className="brand" style={{ padding: 0 }}><span className="logo"><BookOpen className="ico-sm" /></span>Personal Log</div>
      {mode === 'login' ? <>
        <h2>{need2fa ? t('Confirm it is you') : t('Unlock your journal')}</h2>
        {!need2fa && <div className="field"><label>{t('Password')}</label>
          <input type="password" value={password} autoFocus autoComplete="current-password" onChange={e => setPassword(e.target.value)} onKeyDown={e => e.key === 'Enter' && login()} /></div>}
        {need2fa && <>
          {need2fa.methods.includes('key') && <button className="btn primary" onClick={useKey}><KeyRound className="ico-sm" />{t('Use my security key (YubiKey)')}</button>}
          {need2fa.methods.includes('totp') && <div className="field"><label>{t('6-digit code from your authenticator')}</label>
            <input type="text" inputMode="numeric" autoComplete="one-time-code" value={code} autoFocus={!need2fa.methods.includes('key')} onChange={e => setCode(e.target.value)} onKeyDown={e => e.key === 'Enter' && login({ code })} /></div>}
        </>}
        {err && <div className="danger small">{err}</div>}
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <button className="btn link smallall" onClick={() => { setMode('recover'); setErr(''); }}>{t('Forgot password?')}</button>
          {(!need2fa || need2fa.methods.includes('totp')) && <button className="btn primary" disabled={busy || !password} onClick={() => login(need2fa ? { code } : {})}>{t('Unlock')}</button>}
        </div>
      </> : <>
        <h2>{t('Use your recovery key')}</h2>
        <div className="field"><label>{t('Recovery key')}</label><input type="text" value={recoveryKey} onChange={e => setRecoveryKey(e.target.value)} placeholder="XXXX-XXXX-XXXX-XXXX-XXXX" autoFocus /></div>
        <div className="field"><label>{t('New password')}</label><input type="password" value={newPw} onChange={e => setNewPw(e.target.value)} autoComplete="new-password" /></div>
        {err && <div className="danger small">{err}</div>}
        <div className="row" style={{ justifyContent: 'space-between' }}><button className="btn" onClick={() => setMode('login')}>{t('Back')}</button><button className="btn primary" disabled={busy} onClick={recover}>{t('Reset password')}</button></div>
      </>}
    </div></div>
  );
}
