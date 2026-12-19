// Talks to the home PC. New entries made while offline wait in a small outbox
// on this device and are sent home automatically; nothing else is stored here.
const OUTBOX = 'pl-outbox';

export class ApiError extends Error {
  constructor(status, body) { super(body?.error || `Error ${status}`); this.status = status; this.body = body; }
}

async function request(method, path, body, { raw } = {}) {
  let res;
  try {
    res = await fetch(path, {
      method, credentials: 'same-origin',
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (e) {
    const err = new ApiError(0, { error: 'Cannot reach your home PC' });
    err.offline = true;
    throw err;
  }
  if (raw) return res;
  const text = await res.text();
  let data = null; try { data = text ? JSON.parse(text) : null; } catch { data = { error: text }; }
  if (!res.ok) {
    if (res.status === 401 || res.status === 423) window.dispatchEvent(new CustomEvent('pl-auth', { detail: res.status }));
    throw new ApiError(res.status, data);
  }
  return data;
}

export const api = {
  get: p => request('GET', p),
  post: (p, b = {}) => request('POST', p, b),
  put: (p, b = {}) => request('PUT', p, b),
  del: p => request('DELETE', p),
  postText: async (p, text) => {
    const res = await fetch(p, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'text/calendar' }, body: text });
    const data = await res.json();
    if (!res.ok) throw new ApiError(res.status, data);
    return data;
  },
};

// ----- outbox for entries and check-ins written offline -----
export function outbox() {
  try { return JSON.parse(localStorage.getItem(OUTBOX) || '{"entries":[],"locations":[]}'); }
  catch { return { entries: [], locations: [] }; }
}
function saveOutbox(o) { localStorage.setItem(OUTBOX, JSON.stringify(o)); window.dispatchEvent(new Event('pl-outbox')); }
export function outboxCount() { const o = outbox(); return o.entries.length + o.locations.length; }

// Saves an entry or location; if the home PC can't be reached, queues it.
export async function saveOrQueue(kind, item) {
  const record = { id: item.id || crypto.randomUUID(), ...item, updated_at: new Date().toISOString() };
  try {
    const path = kind === 'entries' ? '/api/entries' : '/api/locations';
    return { saved: await api.post(path, record), queued: false };
  } catch (e) {
    if (!e.offline) throw e;
    const o = outbox(); o[kind].push(record); saveOutbox(o);
    return { saved: record, queued: true };
  }
}
export async function flushOutbox() {
  const o = outbox();
  if (!o.entries.length && !o.locations.length) return 0;
  const res = await api.post('/api/sync/push', o);
  const okIds = new Set([...res.entries, ...res.locations].filter(r => r.ok || r.conflict).map(r => r.id));
  const left = { entries: o.entries.filter(e => !okIds.has(e.id)), locations: o.locations.filter(l => !okIds.has(l.id)) };
  saveOutbox(left);
  return okIds.size;
}
