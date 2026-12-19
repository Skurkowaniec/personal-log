// Imports calendars from private iCal (.ics) links: Google, Outlook/Microsoft 365, iCloud, others.
const ical = require('node-ical');
const { uuid, now } = require('./db');

const PAST_DAYS = 365 * 3, FUTURE_DAYS = 365;

function toRows(calendarId, data) {
  const from = new Date(Date.now() - PAST_DAYS * 864e5);
  const to = new Date(Date.now() + FUTURE_DAYS * 864e5);
  const out = [];
  for (const ev of Object.values(data)) {
    if (!ev || ev.type !== 'VEVENT' || !ev.start) continue;
    const allDay = ev.datetype === 'date' || ev.start.dateOnly === true;
    const base = {
      calendar_id: calendarId, uid: ev.uid || null,
      title: String(ev.summary?.val ?? ev.summary ?? ''),
      location: String(ev.location?.val ?? ev.location ?? ''),
      description: String(ev.description?.val ?? ev.description ?? '').slice(0, 4000),
      all_day: allDay ? 1 : 0,
    };
    const fmt = d => (allDay ? localDate(d) : new Date(d).toISOString());
    if (ev.rrule) {
      let instances = [];
      try { instances = ical.expandRecurringEvent(ev, { from, to }); } catch { instances = []; }
      for (const inst of instances) {
        out.push({ ...base, title: String(inst.summary?.val ?? inst.summary ?? base.title), start: fmt(inst.start), end: inst.end ? fmt(inst.end) : null });
      }
    } else {
      if (new Date(ev.start) < from || new Date(ev.start) > to) continue;
      out.push({ ...base, start: fmt(ev.start), end: ev.end ? fmt(ev.end) : null });
    }
  }
  return out;
}
function localDate(d) {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}

function replaceEvents(db, calendarId, rows) {
  const del = db.prepare('DELETE FROM events WHERE calendar_id = ?');
  const ins = db.prepare(`INSERT INTO events(id, calendar_id, uid, title, start, end, all_day, location, description, updated_at)
    VALUES (@id, @calendar_id, @uid, @title, @start, @end, @all_day, @location, @description, @updated_at)`);
  db.transaction(() => {
    del.run(calendarId);
    const t = now();
    for (const r of rows) ins.run({ id: uuid(), updated_at: t, ...r });
  })();
}

async function syncCalendar(db, cal) {
  try {
    const url = String(cal.url).replace(/^webcal:\/\//i, 'https://');
    const res = await fetch(url, { headers: { 'User-Agent': 'PersonalLog/1.0' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    const rows = toRows(cal.id, ical.sync.parseICS(text));
    replaceEvents(db, cal.id, rows);
    db.prepare('UPDATE calendars SET last_sync = ?, last_error = NULL WHERE id = ?').run(now(), cal.id);
    return { ok: true, count: rows.length };
  } catch (e) {
    db.prepare('UPDATE calendars SET last_error = ? WHERE id = ?').run(String(e.message || e), cal.id);
    return { ok: false, error: String(e.message || e) };
  }
}

function importIcsText(db, calendarId, text) {
  const rows = toRows(calendarId, ical.sync.parseICS(text));
  const ins = db.prepare(`INSERT INTO events(id, calendar_id, uid, title, start, end, all_day, location, description, updated_at)
    VALUES (@id, @calendar_id, @uid, @title, @start, @end, @all_day, @location, @description, @updated_at)`);
  db.transaction(() => { const t = now(); for (const r of rows) ins.run({ id: uuid(), updated_at: t, ...r }); })();
  return rows.length;
}

async function syncAll(db) {
  const cals = db.prepare("SELECT * FROM calendars WHERE kind = 'ics' AND enabled = 1").all();
  const results = {};
  for (const c of cals) results[c.id] = await syncCalendar(db, c);
  return results;
}

module.exports = { syncCalendar, syncAll, importIcsText, localDate };
