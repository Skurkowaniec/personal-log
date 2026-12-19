// Every visible string goes through t(), so Polish, German and Spanish can be
// added as one file each in ./locales without touching the screens.
import { useSyncExternalStore } from 'react';
import en from './locales/en.js';

const catalogs = { en };
let lang = localStorage.getItem('pl-lang') || 'en';
const listeners = new Set();

export const languages = [
  { code: 'en', name: 'English', ready: true },
  { code: 'pl', name: 'Polski', ready: false },
  { code: 'de', name: 'Deutsch', ready: false },
  { code: 'es', name: 'Español', ready: false },
];
export function setLanguage(code) {
  lang = code; localStorage.setItem('pl-lang', code);
  listeners.forEach(l => l());
}
export function t(key, vars) {
  let s = catalogs[lang]?.[key] ?? en[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, v);
  return s;
}
export function useLang() {
  return useSyncExternalStore(cb => { listeners.add(cb); return () => listeners.delete(cb); }, () => lang);
}
