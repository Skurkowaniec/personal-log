export const pad = n => String(n).padStart(2, '0');
export const toDay = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => toDay(new Date());
export const parseDay = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s, n) => { const d = parseDay(s); d.setDate(d.getDate() + n); return toDay(d); };
export const startOfWeek = (s, weekStart = 1) => { const d = parseDay(s); const diff = (d.getDay() - weekStart + 7) % 7; d.setDate(d.getDate() - diff); return toDay(d); };
export const startOfMonth = s => s.slice(0, 8) + '01';
export const monthGridStart = (s, weekStart) => startOfWeek(startOfMonth(s), weekStart);
export const addMonths = (s, n) => { const d = parseDay(startOfMonth(s)); d.setMonth(d.getMonth() + n); return toDay(d); };
export const dayRangeIso = (fromDay, toDayIncl) => ({ from: parseDay(fromDay).toISOString(), to: parseDay(addDays(toDayIncl, 1)).toISOString(), fromDay, toDay: toDayIncl });
export const timeOf = iso => new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
export const fmtDay = (s, opts = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) => parseDay(s).toLocaleDateString(undefined, opts);
// Which local days an event touches
export function eventDays(ev) {
  if (ev.all_day) {
    const end = ev.end ? addDays(ev.end, -1) : ev.start;
    const out = []; for (let d = ev.start; d <= end && out.length < 400; d = addDays(d, 1)) out.push(d); return out;
  }
  const s = toDay(new Date(ev.start)); const e = toDay(new Date(new Date(ev.end || ev.start).getTime() - 1));
  const out = []; for (let d = s; d <= (e < s ? s : e) && out.length < 60; d = addDays(d, 1)) out.push(d); return out;
}
export const flag = cc => cc && cc.length === 2 ? String.fromCodePoint(...[...cc.toUpperCase()].map(c => 0x1f1a5 + c.charCodeAt(0))) : '';
