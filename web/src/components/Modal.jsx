import React, { useEffect } from 'react';
import { X } from 'lucide-react';
export default function Modal({ title, onClose, children, footer }) {
  useEffect(() => {
    const k = e => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="modal-bg" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div className="modal stack" role="dialog" aria-label={title}>
        <div className="modal-head"><h2>{title}</h2><button className="btn ghost icon sm" onClick={onClose} aria-label="Close"><X className="ico-sm" /></button></div>
        {children}
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}
