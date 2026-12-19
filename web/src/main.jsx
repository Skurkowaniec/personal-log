import React from 'react';
import { createRoot } from 'react-dom/client';
import './theme.js';
import App from './App.jsx';
import './styles.css';

createRoot(document.getElementById('root')).render(<App />);
if ('serviceWorker' in navigator && window.isSecureContext && location.hostname !== '127.0.0.1') {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
