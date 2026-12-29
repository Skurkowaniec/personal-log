// The companion app (real browser code) pairs with the home PC, finds it through the beacon,
// sends entries and reads the snapshot, all end-to-end encrypted. Tunnel and beacon are local stand-ins.
import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const express = require('express');

// --- fake ntfy beacon ---
const topics = new Map();
const b = express();
b.use(express.text({ type: '*/*' }));
b.post('/:topic', (req, res) => { (topics.get(req.params.topic) || topics.set(req.params.topic, []).get(req.params.topic)).push(req.body); res.json({ ok: true }); });
b.get('/:topic/json', (req, res) => res.type('text').send((topics.get(req.params.topic) || []).map((m, i) => JSON.stringify({ id: String(i), event: 'message', message: m })).join('\n')));
const beacon = http.createServer(b); await new Promise(r => beacon.listen(0, '127.0.0.1', r));
const port = 48000 + Math.floor(Math.random() * 1000);
process.env.PERSONAL_LOG_BEACON = `http://127.0.0.1:${beacon.address().port}`;
process.env.PERSONAL_LOG_TUNNEL_URL = `http://127.0.0.1:${port}`;
process.env.PERSONAL_LOG_COMPANION = 'https://example.test/log/';

// --- browser-ish globals for the companion code ---
const ls = new Map();
globalThis.localStorage = { getItem: k => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, String(v)), removeItem: k => ls.delete(k) };
globalThis.window = globalThis; globalThis.dispatchEvent = () => true; globalThis.PL_BEACON = process.env.PERSONAL_LOG_BEACON;
Object.defineProperty(globalThis.navigator, 'onLine', { value: true, configurable: true });

const { createServer } = require('../src/server/app');
const store = await import('../companion/src/store.js');

test('pair, send, view, re-find the home PC, block the rest of the API, disconnect', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-comp-'));
  fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({ port }));
  const server = createServer({ dataDir, localSecret: 'ls' });
  await server.listen();
  let cookie = '';
  const call = async (method, p, body, h = {}) => {
    const r = await fetch(`http://127.0.0.1:${port}${p}`, { method, headers: { 'content-type': 'application/json', cookie, ...h }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    return { status: r.status, data: await r.json().catch(() => null) };
  };
  try {
    assert.equal((await call('POST', '/api/setup', { password: 'a good password', profile: { name: 'R' } })).status, 200);
    let r = await call('POST', '/api/companion/enable');
    assert.equal(r.data.enabled, true);
    await new Promise(r => setTimeout(r, 200));
    r = await call('POST', '/api/companion/pair', { name: 'iPhone' });
    assert.match(r.data.link, /^https:\/\/example\.test\/log\/#code=[0-9A-Z]{10}$/);
    const code = r.data.code;

    assert.equal((await store.pairWithCode(code.toLowerCase())).name, 'iPhone');
    await assert.rejects(store.pairWithCode(code), /not found|expired/i); // single use (beacon still has it; server refuses)

    await store.queue('entry', { day: '2026-12-19', title: 'From the phone', body: 'Coffee in Kraków', tags: [] });
    await new Promise(r => setTimeout(r, 300));
    assert.equal(store.outbox().length, 0);
    r = await call('GET', '/api/search?q=krakow');
    assert.equal(r.data.entries[0].title, 'From the phone');

    let snap = await store.fetchSnapshot();
    assert.ok(snap.entries.some(e => e.title === 'From the phone'));

    // same day from another device: merged into one entry at home
    await store.queue('entry', { day: '2026-12-19', body: 'Evening walk', tags: [] });
    await new Promise(r => setTimeout(r, 300));
    r = await call('GET', '/api/entries?day=2026-12-19');
    assert.equal(r.data.length, 1);
    assert.match(r.data[0].body, /Coffee in Kraków\n\nEvening walk$/);

    // editing the day's entry on the phone replaces its text at home
    const home = r.data[0];
    await store.queue('entry', { id: home.id, day: home.day, title: '', body: 'Rewritten on the phone', tags: [] });
    await new Promise(r => setTimeout(r, 300));
    r = await call('GET', '/api/entries?day=' + home.day);
    assert.equal(r.data.length, 1); assert.equal(r.data[0].body, 'Rewritten on the phone');

    // to-dos: made on the phone, synced home, kept (open only) on the phone
    const todo = await store.queue('todo', { title: 'Book flights', due: '2026-12-20', done: false });
    await new Promise(r => setTimeout(r, 300));
    snap = await store.fetchSnapshot();
    assert.equal(snap.todos.find(t => t.id === todo.id).title, 'Book flights');
    assert.equal((await store.cachedTodos()).length, 1);
    await call('PUT', '/api/todos/' + todo.id, { done: true });
    await store.fetchSnapshot();
    assert.equal((await store.cachedTodos()).length, 0);
    assert.ok(!JSON.stringify(Object.fromEntries(ls)).includes('Book flights')); // encrypted at rest
    const trip = await store.queue('todo', { title: 'Lisbon', kind: 'trip', due: '2027-01-10', due_end: '2027-01-14', done: false });
    await new Promise(r => setTimeout(r, 300));
    snap = await store.fetchSnapshot();
    const got = snap.todos.find(t => t.id === trip.id);
    assert.equal(got.kind, 'trip'); assert.equal(got.due_end, '2027-01-14');
    assert.equal((await store.cachedTodos()).find(t => t.id === trip.id).due_end, '2027-01-14');

    // nearby places come from the home PC's full list
    const near = await store.nearbyFromHome(36.3423, -5.2492); // Manilva
    assert.ok(near.some(p => p.name === 'Manilva'), near.map(p => p.name).join(', '));

    // The tunnel address changed: the app looks it up again by itself.
    localStorage.setItem('plc-pairing', JSON.stringify({ ...store.pairing(), url: 'http://127.0.0.1:9' }));
    snap = await store.fetchSnapshot();
    assert.ok(snap.entries.length);
    assert.equal(store.pairing().url, process.env.PERSONAL_LOG_TUNNEL_URL);

    // Through the tunnel only /c/* answers.
    r = await call('GET', '/api/entries?day=2026-12-19', null, { 'cf-connecting-ip': '1.2.3.4' });
    assert.equal(r.status, 404);
    r = await call('GET', '/c/ping', null, { 'cf-connecting-ip': '1.2.3.4' });
    assert.equal(r.data.ok, true);

    // Beacon and tunnel only ever see ciphertext.
    assert.ok(![...topics.values()].flat().some(m => /127\.0\.0\.1|iPhone/.test(m)));

    const dev = (await call('GET', '/api/companion')).data.devices[0];
    assert.ok(dev.lastSeen);
    await call('DELETE', '/api/companion/devices/' + dev.id);
    await assert.rejects(store.fetchSnapshot(), e => e.status === 401);
  } finally { await server.close(); beacon.close(); }
});
