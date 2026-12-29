// Pairing, encrypted outbox and live access to the home PC for the companion app.
// The home PC is reached through a temporary tunnel address that changes whenever it restarts.
// The current address is published, encrypted, to a beacon (ntfy.sh); this app looks it up again
// automatically whenever the saved address stops answering. Nothing to set up, no accounts.
// Stored on this device: the pairing and entries not yet sent (encrypted). Your journal is never stored here.
import { importKey, encryptJson, decryptJson, normCode, randomId } from './e2e.js';

const PAIR = 'plc-pairing', OUT = 'plc-outbox', TODOS = 'plc-todos';
export const pairing = () => { try { return JSON.parse(localStorage.getItem(PAIR) || 'null'); } catch { return null; } };
const savePairing = p => localStorage.setItem(PAIR, JSON.stringify(p));

const enc = new TextEncoder();
const sha = async s => new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const hex = b => [...b].map(x => x.toString(16).padStart(2, '0')).join('');
const fail = (msg, extra = {}) => Object.assign(new Error(msg), extra);

// ----- finding the home PC -----
async function beaconGet(beacon, topic, keyRaw) {
  let res;
  try { res = await fetch(`${beacon.replace(/\/$/, '')}/${topic}/json?poll=1&since=13h`, { cache: 'no-store' }); }
  catch { throw fail('offline', { offline: true }); }
  if (!res.ok) throw fail('Could not look up your home PC (' + res.status + ')');
  const key = await importKey(keyRaw);
  let best = null;
  for (const line of (await res.text()).split('\n')) {
    try {
      const m = JSON.parse(line);
      if (m.event !== 'message' || !m.message) continue;
      const v = await decryptJson(key, m.message.trim());
      if (v.url && (!best || v.at > best.at)) best = v;
    } catch {}
  }
  return best;
}
async function homeLookup(p) {
  return beaconGet(p.beacon, 'pl-' + hex(await sha('pl-beacon-topic:' + p.secret)).slice(0, 40), await sha('pl-beacon-key:' + p.secret));
}
async function post(url, path, body) {
  let res;
  try { res = await fetch(url + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store' }); }
  catch { throw fail('unreachable', { unreachable: true }); }
  const data = await res.json().catch(() => null);
  // Cloudflare answers 502/530 (or an HTML page) when an old tunnel address is gone.
  if (!data || res.status === 502 || res.status === 530) throw fail('unreachable', { unreachable: true });
  if (!res.ok) throw fail(data.error || `Error ${res.status}`, { status: res.status });
  return data;
}

// ----- pairing -----
export async function pairWithCode(code) {
  const c = normCode(code);
  if (c.length !== 10) throw new Error('The code has 10 letters and numbers');
  const keyRaw = await sha('pl-pair-key:' + c);
  const beacon = (window.PL_BEACON || 'https://ntfy.sh');
  const found = await beaconGet(beacon, 'pl-' + hex(await sha('pl-pair-topic:' + c)).slice(0, 40), keyRaw);
  if (!found) throw new Error('That code was not found. Check it, and make sure Personal Log is open on your home PC.');
  let r;
  try { r = await post(found.url, '/c/pair', { pairId: hex(await sha('pl-pair-id:' + c)).slice(0, 40) }); }
  catch (e) { if (e.unreachable) throw new Error('Your home PC is not answering. Is Personal Log open there?'); throw e; }
  let bundle;
  try { bundle = await decryptJson(await importKey(keyRaw), r.blob); } catch { throw new Error('That code does not match'); }
  savePairing({ ...bundle, url: bundle.url || found.url, pairedAt: new Date().toISOString() });
  return bundle;
}
export function unpair() { localStorage.removeItem(PAIR); localStorage.removeItem(OUT); localStorage.removeItem(TODOS); }

// One encrypted request to the home PC. Re-finds the home PC automatically if its address changed.
let rpcKey = null, rpcFor = null;
export async function rpc(op, args) {
  const p = pairing();
  if (!p) throw fail('Not paired', { status: 401 });
  if (rpcFor !== p.secret) { rpcKey = await importKey(await sha('pl-rpc-key:' + p.secret)); rpcFor = p.secret; }
  const body = { d: p.deviceId, blob: await encryptJson(rpcKey, { token: p.token, op, args, ts: Date.now() }) };
  const attempt = async url => decryptJson(rpcKey, (await post(url, '/c/rpc', body)).blob);
  if (p.url) {
    try { return await attempt(p.url); } catch (e) { if (!e.unreachable) throw e; }
  }
  if (!navigator.onLine) throw fail('offline', { offline: true });
  const found = await homeLookup(p);
  if (!found) throw fail('home offline', { homeOffline: true });
  if (found.url !== p.url) savePairing({ ...pairing(), url: found.url });
  try { return await attempt(found.url); }
  catch (e) { if (e.unreachable) throw fail('home offline', { homeOffline: true, lastSeen: found.at }); throw e; }
}

// ----- outbox (encrypted at rest) -----
export const outbox = () => { try { return JSON.parse(localStorage.getItem(OUT) || '[]'); } catch { return []; } };
const saveOut = list => { localStorage.setItem(OUT, JSON.stringify(list)); window.dispatchEvent(new Event('plc-outbox')); };
let outKey = null;
const boxKey = async () => (outKey ||= await importKey(await sha('pl-outbox-key:' + pairing().secret)));
export async function queue(kind, item) {
  const record = { id: item.id || crypto.randomUUID(), ...item, source: 'phone', updated_at: new Date().toISOString() };
  const blob = await encryptJson(await boxKey(), { kind, item: record });
  saveOut([...outbox(), { id: randomId(16), blob, kind, day: record.day, at: record.updated_at }]);
  flush().catch(() => {});
  return record;
}
let flushing = false;
export async function flush() {
  if (flushing || !pairing() || !outbox().length) return 0;
  flushing = true;
  try {
    const list = outbox();
    const items = await Promise.all(list.map(async m => decryptJson(await boxKey(), m.blob)));
    await rpc('push', { items });
    const sent = new Set(list.map(m => m.id));
    saveOut(outbox().filter(x => !sent.has(x.id)));
    return list.length;
  } finally { flushing = false; }
}
// What is still waiting on this device, decrypted in memory only (so you can see what you wrote).
// Replace unsent items (e.g. after editing them) with one new item, before they leave this device.
export async function replacePending(msgIds, kind, item) {
  const drop = new Set(msgIds);
  saveOut(outbox().filter(x => !drop.has(x.id)));
  return queue(kind, item);
}
export async function pendingItems() {
  const list = outbox();
  if (!list.length || !pairing()) return [];
  return Promise.all(list.map(async m => ({ ...(await decryptJson(await boxKey(), m.blob)), msgId: m.id, at: m.at })));
}

// Open to-dos are kept on this device (encrypted) so they work while the home PC is off.
// Done ones are dropped as soon as the home PC has them. Set KEEP_OPEN_TODOS = false to keep nothing.
export const KEEP_OPEN_TODOS = true;
export async function cachedTodos() {
  const blob = localStorage.getItem(TODOS);
  if (!blob || !pairing()) return [];
  try { return await decryptJson(await boxKey(), blob); } catch { return []; }
}
async function cacheTodos(list) {
  if (!KEEP_OPEN_TODOS) return;
  localStorage.setItem(TODOS, await encryptJson(await boxKey(), (list || []).filter(t => !t.done)));
}

// Decrypted only in memory; only open to-dos are kept (see above).
export async function fetchSnapshot() {
  const snap = await rpc('snapshot');
  await cacheTodos(snap.todos).catch(() => {});
  return snap;
}
export const nearbyFromHome = (lat, lon) => rpc('nearby', { lat, lon });
export const searchFromHome = q => rpc('placeSearch', { q });

// Nearest city from a compact offline list (towns over 5,000 people).
let cities = null;
export async function nearestCity(lat, lon) {
  cities ||= await (await fetch('cities-small.json')).json();
  const k = Math.cos(lat * Math.PI / 180);
  let best = null, bd = Infinity;
  for (const c of cities) { const d = (c[3] - lat) ** 2 + ((c[4] - lon) * k) ** 2; if (d < bd) { bd = d; best = c; } }
  if (!best || Math.sqrt(bd) * 111 > 40) return null;
  return { name: best[0], region: best[1], cc: best[2], country: new Intl.DisplayNames(['en'], { type: 'region' }).of(best[2]) };
}
// Offline fallbacks for the check-in screen (towns over 5,000 people).
const toP = c => ({ name: c[0], region: c[1], cc: c[2], country: new Intl.DisplayNames(['en'], { type: 'region' }).of(c[2]), lat: c[3], lon: c[4] });
export async function nearbyOffline(lat, lon, n = 8) {
  cities ||= await (await fetch('cities-small.json')).json();
  const k = Math.cos(lat * Math.PI / 180);
  return cities.map(c => [(c[3] - lat) ** 2 + ((c[4] - lon) * k) ** 2, c]).sort((a, b) => a[0] - b[0]).slice(0, n)
    .map(([d, c]) => ({ ...toP(c), distanceKm: Math.round(Math.sqrt(d) * 1110) / 10 }));
}
export async function searchOffline(q) {
  cities ||= await (await fetch('cities-small.json')).json();
  const f = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const n = f(q.split(',')[0].trim());
  if (n.length < 2) return [];
  return cities.filter(c => f(c[0]).startsWith(n)).slice(0, 10).map(toP);
}

// Safety net: save entries that have not reached the home PC yet as a file.
// The home PC imports it under Settings → Backups and export → Import. Sending later does not duplicate them.
export async function exportUnsent() {
  const list = outbox();
  const items = await Promise.all(list.map(async m => decryptJson(await boxKey(), m.blob)));
  const data = {
    app: 'personal-log', kind: 'unsent', version: 1, device: pairing()?.name || '', exportedAt: new Date().toISOString(),
    entries: items.filter(i => i.kind === 'entry').map(i => i.item),
    locations: items.filter(i => i.kind === 'location').map(i => i.item),
  };
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  const name = `personal-log-unsent-${(data.device || 'device').replace(/[^\w-]+/g, '-')}-${stamp}.json`;
  const file = new File([JSON.stringify(data, null, 2)], name, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] }) && /iphone|ipad|android/i.test(navigator.userAgent)) {
    try { await navigator.share({ files: [file], title: name }); return items.length; } catch (e) { if (e.name === 'AbortError') return 0; }
  }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  return items.length;
}
