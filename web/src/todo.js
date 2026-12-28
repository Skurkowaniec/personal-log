// To-do helpers shared by the home app and the companion app.
// kind: 'task' (default), 'appointment' (date + optional hour), 'trip' (from date to date).
const fmt = (day, o) => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString(undefined, o); };
export const KINDS = [['task', 'Task'], ['appointment', 'Appointment'], ['trip', 'Trip']];
export function todoWhen(x) {
  if (!x.due) return '';
  const short = { weekday: 'short', day: 'numeric', month: 'short' };
  if (x.kind === 'trip') return x.due_end && x.due_end !== x.due ? `${fmt(x.due, { day: 'numeric', month: 'short' })} – ${fmt(x.due_end, { day: 'numeric', month: 'short' })}` : fmt(x.due, short);
  return fmt(x.due, short) + (x.time ? ' · ' + x.time : '');
}
// Is it for this day? Tasks: due then or earlier (still open). Appointments: that day. Trips: any day of the trip.
export function todoOnDay(x, day) {
  if (x.kind === 'trip') return x.due && x.due <= day && (x.due_end || x.due) >= day;
  if (x.kind === 'appointment') return x.due === day;
  return !x.due || x.due <= day;
}
export const todoOverdue = (x, today) => !x.done && x.due && (x.kind === 'trip' ? (x.due_end || x.due) : x.due) < today;
const addDay = d => { const [y, m, dd] = d.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1, dd + 1)); return t.toISOString().slice(0, 10); };
// As a calendar event (appointments with an hour last one hour; trips are all-day across their dates).
export function todoAsEvent(x, color = 'var(--accent)') {
  const base = { id: 'todo:' + x.id, todo: x, title: (x.kind === 'trip' ? '✈ ' : '') + x.title, color, calendar_name: 'To-do', location: x.note || '' };
  if (x.kind === 'appointment' && x.time) { const s = new Date(`${x.due}T${x.time}`); return { ...base, all_day: 0, start: s.toISOString(), end: new Date(s.getTime() + 3600e3).toISOString() }; }
  return { ...base, all_day: 1, start: x.due, end: addDay(x.kind === 'trip' ? (x.due_end || x.due) : x.due) };
}
