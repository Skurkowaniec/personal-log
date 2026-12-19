// Applies light/dark/system theme and accent colour. Cached locally so the
// sign-in screen already shows your theme before the journal is unlocked.
const KEY = 'pl-theme';
let current = { theme: 'system', accent: '#6366f1' };
try { current = { ...current, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch {}
const media = window.matchMedia('(prefers-color-scheme: dark)');

function resolve(theme) { return theme === 'dark' || (theme === 'system' && media.matches) ? 'dark' : 'light'; }
function paint() {
  const mode = resolve(current.theme);
  const root = document.documentElement;
  root.dataset.theme = mode;
  root.style.colorScheme = mode;
  root.style.setProperty('--accent', current.accent || '#6366f1');
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = mode === 'dark' ? '#0b0b0e' : '#f5f5f7';
}
export function applyTheme(theme, accent) {
  current = { theme: theme || current.theme, accent: accent || current.accent };
  localStorage.setItem(KEY, JSON.stringify(current));
  paint();
}
export const getTheme = () => current;
media.addEventListener('change', () => current.theme === 'system' && paint());
paint();
