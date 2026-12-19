// Personal Log relay (Cloudflare Worker + Durable Objects).
// Each home PC owns one mailbox. Paired devices drop encrypted messages in it and
// read an encrypted snapshot the home PC publishes. All payloads are AES-256-GCM
// encrypted on the devices; the relay only stores opaque blobs and token hashes.
import { DurableObject } from 'cloudflare:workers';

const MAX_BLOB = 2 * 1024 * 1024;      // 2 MB per message / snapshot
const MAX_MESSAGES = 2000;             // per mailbox
const MESSAGE_TTL = 90 * 864e5;        // undelivered messages expire after 90 days
const PAIR_TTL = 15 * 60 * 1000;       // pairing codes live 15 minutes
const ID = /^[A-Za-z0-9_-]{16,64}$/;

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'access-control-allow-origin': '*' },
});
const err = (status, message) => json({ error: message }, status);
async function sha256(s) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}
const bearer = req => (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { headers: { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET,POST,PUT,DELETE', 'access-control-allow-headers': 'authorization,content-type', 'access-control-max-age': '86400' } });
    const parts = url.pathname.split('/').filter(Boolean); // api, box|pair, id, ...
    if (parts[0] !== 'api') return env.ASSETS.fetch(req);
    if (parts[1] === 'health') return json({ ok: true, service: 'personal-log-relay' });
    if ((parts[1] === 'box' || parts[1] === 'pair') && parts[2] && ID.test(parts[2])) {
      const stub = env.MAILBOX.get(env.MAILBOX.idFromName(parts[1] + ':' + parts[2]));
      return stub.fetch(req);
    }
    return err(404, 'Not found');
  },
};

export class Mailbox extends DurableObject {
  constructor(ctx, env) { super(ctx, env); this.storage = ctx.storage; }

  async role(req, meta) {
    const token = bearer(req);
    if (!token || !meta) return null;
    const h = await sha256(token);
    if (h === meta.owner) return 'owner';
    const dev = (meta.devices || []).find(d => d.hash === h);
    return dev ? { device: dev.id } : null;
  }

  async fetch(req) {
    const url = new URL(req.url);
    const [, kind, , action, sub] = url.pathname.split('/').filter(Boolean).concat([]);
    try {
      if (kind === 'pair') return await this.pair(req);
      const meta = await this.storage.get('meta');

      // Create the mailbox (home PC). Body: { ownerHash }
      if (!action && req.method === 'POST') {
        const { ownerHash } = await req.json();
        if (!/^[a-f0-9]{64}$/.test(ownerHash || '')) return err(400, 'ownerHash required');
        if (meta && meta.owner !== ownerHash) return err(409, 'Mailbox exists');
        if (!meta) await this.storage.put('meta', { owner: ownerHash, devices: [], created: Date.now() });
        return json({ ok: true });
      }
      if (!meta) return err(404, 'No such mailbox');
      const who = await this.role(req, meta);
      if (!who) return err(401, 'Not paired');
      const owner = who === 'owner';

      if (action === 'devices') {
        if (!owner) return err(403, 'Owner only');
        if (req.method === 'GET') return json(meta.devices.map(({ id, name, created, lastSeen }) => ({ id, name, created, lastSeen })));
        if (req.method === 'POST') {
          const { id, name, hash } = await req.json();
          if (!ID.test(id || '') || !/^[a-f0-9]{64}$/.test(hash || '')) return err(400, 'Bad device');
          meta.devices = meta.devices.filter(d => d.id !== id).concat([{ id, name: String(name || 'Device').slice(0, 60), hash, created: Date.now() }]).slice(-20);
          await this.storage.put('meta', meta);
          return json({ ok: true });
        }
        if (req.method === 'DELETE' && sub) {
          meta.devices = meta.devices.filter(d => d.id !== sub);
          await this.storage.put('meta', meta);
          return json({ ok: true });
        }
      }

      if (action === 'inbox') {
        if (req.method === 'POST' && !sub) { // device drops an encrypted message
          if (owner) return err(403, 'Devices only');
          const { id, blob } = await req.json();
          if (!ID.test(id || '') || typeof blob !== 'string' || blob.length > MAX_BLOB) return err(400, 'Bad message');
          const count = (await this.storage.list({ prefix: 'msg:', limit: MAX_MESSAGES + 1 })).size;
          if (count >= MAX_MESSAGES) return err(507, 'Mailbox full; open Personal Log on the home PC');
          const key = `msg:${Date.now().toString().padStart(15, '0')}:${id}`;
          const existing = await this.storage.list({ prefix: 'msg:', end: 'msg;' });
          for (const k of existing.keys()) if (k.endsWith(':' + id)) return json({ ok: true, duplicate: true });
          await this.storage.put(key, { id, blob, device: who.device, created: Date.now() });
          await this.touch(meta, who.device);
          return json({ ok: true });
        }
        if (req.method === 'GET' && owner) { // home PC collects
          const list = await this.storage.list({ prefix: 'msg:', limit: 200 });
          const now = Date.now(); const out = []; const expired = [];
          for (const [k, v] of list) (now - v.created > MESSAGE_TTL ? expired.push(k) : out.push(v));
          if (expired.length) await this.storage.delete(expired);
          meta.ownerSeen = now; await this.storage.put('meta', meta);
          return json(out);
        }
        if (req.method === 'POST' && sub === 'ack' && owner) {
          const { ids = [] } = await req.json();
          const want = new Set(ids);
          const list = await this.storage.list({ prefix: 'msg:' });
          const del = [...list.keys()].filter(k => want.has(k.split(':').pop()));
          if (del.length) await this.storage.delete(del);
          return json({ ok: true, deleted: del.length });
        }
      }

      if (action === 'snapshot') {
        if (req.method === 'PUT' && owner) {
          const { blob } = await req.json();
          if (typeof blob !== 'string' || blob.length > MAX_BLOB) return err(400, 'Bad snapshot');
          await this.storage.put('snapshot', { blob, updated: Date.now() });
          meta.ownerSeen = Date.now(); await this.storage.put('meta', meta);
          return json({ ok: true });
        }
        if (req.method === 'GET') {
          const s = await this.storage.get('snapshot');
          if (!owner) await this.touch(meta, who.device);
          return json({ blob: s?.blob || null, updated: s?.updated || null, homeSeen: meta.ownerSeen || null });
        }
      }

      if (action === 'wipe' && req.method === 'POST' && owner) { await this.storage.deleteAll(); return json({ ok: true }); }
      return err(404, 'Not found');
    } catch (e) {
      return err(500, 'Relay error');
    }
  }

  async touch(meta, deviceId) {
    const d = meta.devices.find(x => x.id === deviceId);
    if (d && (!d.lastSeen || Date.now() - d.lastSeen > 60000)) { d.lastSeen = Date.now(); await this.storage.put('meta', meta); }
  }

  // One-time pairing bundle, encrypted with a key derived from the pairing code.
  async pair(req) {
    if (req.method === 'PUT') {
      const { blob } = await req.json();
      if (typeof blob !== 'string' || blob.length > 8192) return err(400, 'Bad pairing');
      await this.storage.put('pair', { blob, expires: Date.now() + PAIR_TTL });
      await this.storage.setAlarm(Date.now() + PAIR_TTL);
      return json({ ok: true });
    }
    if (req.method === 'GET') {
      const p = await this.storage.get('pair');
      if (!p || p.expires < Date.now()) { await this.storage.deleteAll(); return err(404, 'This code has expired or was already used'); }
      await this.storage.deleteAll(); // single use
      return json({ blob: p.blob });
    }
    return err(405, 'Method not allowed');
  }
  async alarm() { await this.storage.deleteAll(); }
}
