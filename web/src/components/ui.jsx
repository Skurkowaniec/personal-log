import React from 'react';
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
