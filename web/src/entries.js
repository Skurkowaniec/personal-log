// How journal entries are labelled. Titles are optional and can be switched off in Settings.
import { t } from './i18n.js';
export const titlesOn = profile => profile?.entryTitles !== false;
export const entryTitle = (e, profile) => (titlesOn(profile) ? (e.title || '').trim() : '');
const firstLine = s => String(s || '').trim().split(/\n/)[0].trim();
// A one-line label: the title if there is one, otherwise the start of the text.
export function entryLabel(e, profile, max = 80) {
  const s = entryTitle(e, profile) || firstLine(e.body ?? e.preview ?? e.snippet);
  return s ? (s.length > max ? s.slice(0, max - 1) + '…' : s) : t('Journal entry');
}
