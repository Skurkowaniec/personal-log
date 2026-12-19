import React from 'react';
import { RefreshCw } from 'lucide-react';
import { api } from '../api.js';
import { t } from '../i18n.js';
import { useData, changed } from '../useData.js';
import { useApp } from '../context.js';
export const Flag = ({ cc }) => cc ? <span className="flag" title={cc}>{cc.toUpperCase()}</span> : null;
export const Switch = ({ checked, onChange, disabled }) => (
  <label className="switch"><input type="checkbox" checked={!!checked} disabled={disabled} onChange={e => onChange(e.target.checked)} /><span /></label>
);
export const Card = ({ title, icon: Icon, action, children, className = '', style }) => (
  <section className={'card ' + className} style={style}>
    {(title || action) && <div className="card-head"><h2>{Icon && <Icon className="ico" />}{title}</h2>{action}</div>}
    {children}
  </section>
);
export const Empty = ({ children }) => <div className="empty">{children}</div>;

// "Sync now" for calendar links and mailboxes. Hidden when nothing is connected.
export function SyncNow({ what = 'all', className = 'btn', label }) {
  const { toast } = useApp();
  const { data: conn } = useData(() => api.get('/api/connections'), []);
  const [busy, setBusy] = React.useState(false);
  const n = !conn ? 0 : what === 'calendars' ? conn.calendars : what === 'email' ? conn.email : conn.calendars + conn.email;
  if (!n) return null;
  const go = async () => {
    setBusy(true);
    try {
      const r = await api.post('/api/connections/sync?what=' + what);
      const parts = [];
      if (what !== 'email' && conn.calendars) parts.push(r.calendars.count === 1 ? t('1 appointment') : t('{n} appointments', { n: r.calendars.count }));
      if (what !== 'calendars' && conn.email) parts.push(r.email.added === 1 ? t('1 new email') : t('{n} new emails', { n: r.email.added }));
      const errs = [...r.calendars.errors, ...r.email.errors];
      toast(errs.length ? t('Sync problem: {e}', { e: errs[0] }) : t('Synced: {s}', { s: parts.join(', ') }));
      changed();
    } catch (e) { toast(e.message); } finally { setBusy(false); }
  };
  return <button className={className} onClick={go} disabled={busy} title={t('Refresh calendar links and mailboxes now')}><RefreshCw className={'ico-sm' + (busy ? ' spin' : '')} />{label ?? (busy ? t('Syncing…') : t('Sync now'))}</button>;
}
