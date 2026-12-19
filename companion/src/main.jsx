import React from 'react';
import { createRoot } from 'react-dom/client';
import '../../web/src/theme.js';
import '../../web/src/styles.css';
import './companion.css';
import App from './App.jsx';
createRoot(document.getElementById('root')).render(<App />);
if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('/sw.js').catch(() => {});
