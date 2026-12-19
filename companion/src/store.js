// Pairing, encrypted outbox and snapshot access for the companion app.
// Stored on this device: the pairing (relay address, mailbox, device token, key) and
// entries not yet sent, already encrypted. Your journal itself is never stored here.
import { importKey, encryptJson, decryptJson, codeHash, codeKey, normCode, randomId } from './e2e.js';

const PAIR = 'plc-pairing', OUT = 'plc-outbox';
let keyObj = null;

export const pairing = () => { try { return JSON.parse(localStorage.getItem(PAIR) || 'null'); } catch { return null; } };
const key = async () => (keyObj ||= await importKey(pairing().key));

async function relay(method, path, body, auth = true) {
  const p = pairing();
  const base = p?.relay || location.origin;
  let res;
  try {
    res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(auth && p ? { authorization: 'Bearer ' + p.token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  } catch { const e = new Error('offline'); e.offline = true; throw e; }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(data.error || `Error ${res.status}`); e.status = res.status; throw e; }
  return data;
}

export async function pairWithCode(code) {
  const c = normCode(code);
  if (c.length !== 10) throw new Error('The code has 10 letters and numbers');
  const { blob } = await relay('GET', `/api/pair/${await codeHash(c)}`, null, false);
  let bundle;
  try { bundle = await decryptJson(await codeKey(c), blob); } catch { throw new Error('That code does not match'); }
  localStorage.setItem(PAIR, JSON.stringify({ ...bundle, pairedAt: new Date().toISOString() }));
  keyObj = null;
  return bundle;
}
export function unpair() { localStorage.removeItem(PAIR); localStorage.removeItem(OUT); keyObj = null; }

// ----- outbox (encrypted at rest) -----
export const outbox = () => { try { return JSON.parse(localStorage.getItem(OUT) || '[]'); } catch { return []; } };
const saveOut = list => { localStorage.setItem(OUT, JSON.stringify(list)); window.dispatchEvent(new Event('plc-outbox')); };
export async function queue(kind, item) {
  const record = { id: item.id || crypto.randomUUID(), ...item, source: 'phone', updated_at: new Date().toISOString() };
  const msgId = randomId(16);
  const blob = await encryptJson(await key(), { kind, item: record });
  // keep a tiny, non-sensitive marker so the UI can show "sending" without decrypting
  saveOut([...outbox(), { id: msgId, blob, kind, day: record.day, at: record.updated_at }]);
  flush().catch(() => {});
  return record;
}
let flushing = false;
export async function flush() {
  if (flushing || !pairing()) return 0;
  flushing = true;
  let sent = 0;
  try {
    for (const m of outbox()) {
      await relay('POST', `/api/box/${pairing().box}/inbox`, { id: m.id, blob: m.blob });
      saveOut(outbox().filter(x => x.id !== m.id));
      sent++;
    }
  } finally { flushing = false; }
  return sent;
}
// Decrypted only in memory.
export async function fetchSnapshot() {
  const r = await relay('GET', `/api/box/${pairing().box}/snapshot`);
  return { snapshot: r.blob ? await decryptJson(await key(), r.blob) : null, homeSeen: r.homeSeen, updated: r.updated };
}

// Nearest city from a compact offline list (cities over 15,000 people).
let cities = null;
export async function nearestCity(lat, lon) {
  cities ||= await (await fetch('/cities-small.json')).json();
  const k = Math.cos(lat * Math.PI / 180);
  let best = null, bd = Infinity;
  for (const c of cities) { const d = (c[3] - lat) ** 2 + ((c[4] - lon) * k) ** 2; if (d < bd) { bd = d; best = c; } }
  if (!best || Math.sqrt(bd) * 111 > 40) return null;
  return { name: best[0], region: best[1], cc: best[2], country: new Intl.DisplayNames(['en'], { type: 'region' }).of(best[2]) };
}
