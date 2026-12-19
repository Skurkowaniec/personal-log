import { Flag } from '../components/ui.jsx';
import React, { useState } from 'react';
import { api } from '../api.js';
import { t } from '../i18n.js';
import { useApp } from '../context.js';
import { useData, changed } from '../useData.js';
import { fmtDay, today, addDays } from '../dates.js';
import LocationForm from '../components/LocationForm.jsx';
import { isHome } from '../entries.js';

export default function Locations() {
  const { openQuick, profile } = useApp();
  const [year, setYear] = useState('');
  const [edit, setEdit] = useState(null);
  const { data: stats } = useData(() => api.get('/api/stats/travel' + (year ? '?year=' + year : '')), [year]);
  const { data: list } = useData(() => year ? api.get(`/api/locations?from=${year}-01-01&to=${year}-12-31`) : api.get(`/api/locations?from=${addDays(today(), -90)}&to=${addDays(today(), 1)}`), [year]);

  const byDay = {};
  for (const l of list || []) (byDay[l.day] ||= []).push(l);
  const days = Object.keys(byDay).sort().reverse();
  const maxDays = Math.max(1, ...(stats?.countries || []).map(c => c.days));

  return (
    <div>
      <div className="page-head">
        <div><div className="eyebrow">{t('Travel log')}</div><h1>{t('Places')}</h1></div>
        <div className="row">
          <select value={year} onChange={e => setYear(e.target.value)} style={{ width: 160 }}>
            <option value="">{t('Last 90 days')}</option>
            {(stats?.years || []).map(y => <option key={y} value={y}>{y}</option>)}
          </select>
          <button className="btn" onClick={() => openQuick('checkin')}>📍 {t("I'm here")}</button>
          <button className="btn primary" onClick={() => setEdit({})}>+ {t('Place')}</button>
        </div>
      </div>
      <div className="grid auto" style={{ marginBottom: 16 }}>
        <section className="card stat-card"><div className="stat-label">{t('Countries')}</div><div className="stat">{stats?.countries?.length ?? '–'}</div></section>
        <section className="card stat-card"><div className="stat-label">{t('Cities and towns')}</div><div className="stat">{stats?.cities?.length ?? '–'}</div></section>
        <section className="card stat-card"><div className="stat-label">{t('Days with places logged')}</div><div className="stat">{stats?.daysLogged ?? '–'}</div></section>
        {stats?.daysAbroad != null && <section className="card stat-card"><div className="stat-label">{t('Days abroad')}</div><div className="stat">{stats.daysAbroad}</div></section>}
      </div>
      <div className="grid auto">
        <section className="card">
          <h2>{year ? t('Days by place, {y}', { y: year }) : t('Recent days')}</h2>
          {!days.length ? <div className="empty">{t('No places logged in this period.')}</div> : (
            <ul className="list">{days.map(d => (
              <li key={d}>
                <div className="small muted">{fmtDay(d, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</div>
                <div className="timeline" style={{ marginTop: 4 }}>
                  {byDay[d].map((l, i) => <React.Fragment key={l.id}>{i > 0 && <span className="arrow">→</span>}
                    <button className="chip" style={{ cursor: 'pointer' }} onClick={() => setEdit({ item: l })} title={[l.region, l.country].filter(Boolean).join(', ')}><Flag cc={l.cc} /> {l.name}{isHome(l, profile) && <span className="pill">{t('Home')}</span>}{l.arrived && <span className="muted small">{l.arrived}</span>}</button>
                  </React.Fragment>)}
                </div>
              </li>))}</ul>)}
        </section>
        <section className="card">
          <h2>{t('Countries')}</h2>
          {!stats?.countries?.length ? <div className="empty">{t('Nothing yet.')}</div> : (
            <div className="bars">{stats.countries.map(c => (
              <div key={c.cc} className="barrow"><span><Flag cc={c.cc} /> {c.country}</span><div className="track"><div className="fill" style={{ width: `${(c.days / maxDays) * 100}%` }} /></div><span className="small muted">{c.days}d</span></div>))}</div>)}
          <h2 style={{ marginTop: 18 }}>{t('Most visited cities')}</h2>
          <ul className="list">{(stats?.cities || []).slice(0, 15).map(c => (
            <li key={c.name + c.cc} className="row" style={{ justifyContent: 'space-between' }}><span><Flag cc={c.cc} /> {c.name} <span className="muted small">{c.region}</span></span><span className="small muted">{c.days === 1 ? t('1 day') : t('{n} days', { n: c.days })}</span></li>))}</ul>
        </section>
      </div>
      {edit && <LocationForm initial={edit.item} onClose={() => setEdit(null)} onSaved={changed} />}
    </div>
  );
}
