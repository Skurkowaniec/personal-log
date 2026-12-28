// End-to-end tests of the server API against a temporary encrypted database.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createServer } = require('../src/server/app');
const totp = require('../src/server/totp');

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-test-'));
let server, cookie = '', port;
async function call(method, p, body, extraHeaders = {}) {
  const go = () => fetch(`http://127.0.0.1:${port}${p}`, { method, headers: { 'content-type': 'application/json', cookie, ...extraHeaders }, body: body ? JSON.stringify(body) : undefined });
  let r; try { r = await go(); } catch { r = await go(); } // a pooled socket from before a server restart
  const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  const text = await r.text(); let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: r.status, data };
}

test('setup, encryption, entries, places, search, sync, export, 2FA', async () => {
  fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({ port: 47000 + Math.floor(Math.random() * 1000) }));
  server = createServer({ dataDir, localSecret: 'local-secret' });
  ({ port } = await server.listen());

  let r = await call('POST', '/api/setup', { password: 'short' });
  assert.equal(r.status, 400);
  r = await call('POST', '/api/setup', { password: 'a good password', profile: { name: 'T', homeCountry: 'PL' } });
  assert.equal(r.status, 200);
  assert.match(r.data.recoveryKey, /^[A-Z0-9]{4}(-[A-Z0-9]{4}){4}$/);
  const recoveryKey = r.data.recoveryKey;

  // database file is encrypted (no SQLite header)
  const head = fs.readFileSync(path.join(dataDir, 'journal.db')).subarray(0, 15).toString();
  assert.notEqual(head, 'SQLite format 3');

  const day = '2026-06-01';
  r = await call('POST', '/api/entries', { day, title: 'Trip', body: 'Zażółć gęślą jaźń in Kraków', tags: ['travel'] });
  assert.equal(r.status, 200);
  const kr = (await call('GET', '/api/places/search?q=krakow')).data[0];
  assert.equal(kr.cc, 'PL');
  await call('POST', '/api/locations', { day, ...kr });
  await call('POST', '/api/locations', { day, lat: 48.2085, lon: 16.3721, name: '48.209, 16.372' }); // offline phone check-in
  const locs = (await call('GET', '/api/locations?day=' + day)).data;
  assert.deepEqual(locs.map(l => l.name), ['Kraków', 'Vienna']);

  r = await call('GET', '/api/search?q=gesla'); // diacritics-insensitive full-text search
  assert.equal(r.data.entries.length, 1);

  // one entry per day: a second entry for the same day is added to the first, and a re-send does not duplicate
  r = await call('POST', '/api/sync/push', { entries: [{ id: 'm1', day, body: 'From the phone', updated_at: new Date().toISOString() }] });
  r = await call('POST', '/api/sync/push', { entries: [{ id: 'm1', day, body: 'From the phone', updated_at: new Date().toISOString() }] });
  let dayEntries = (await call('GET', '/api/entries?day=' + day)).data;
  assert.equal(dayEntries.length, 1);
  assert.equal(dayEntries[0].body, 'Zażółć gęślą jaźń in Kraków\n\nFrom the phone');
  await call('PUT', '/api/profile', { mergeDays: false });

  // to-dos
  r = await call('POST', '/api/todos', { title: 'Buy tickets', due: day });
  const todoId = r.data.id;
  await call('PUT', '/api/todos/' + todoId, { done: true });
  r = await call('GET', '/api/todos');
  assert.equal(r.data.open.length, 0); assert.equal(r.data.done[0].title, 'Buy tickets');
  r = await call('POST', '/api/todos', { title: 'Dentist', kind: 'appointment', due: day, time: '15:30' });
  assert.equal(r.data.time, '15:30');
  r = await call('POST', '/api/todos', { title: 'Spain', kind: 'trip', due: '2026-05-28', due_end: '2026-06-03', time: '10:00' });
  assert.equal(r.data.due_end, '2026-06-03'); assert.equal(r.data.time, null);
  r = await call('GET', '/api/todos/range?from=' + day + '&to=' + day);
  assert.deepEqual(r.data.map(x => x.title).sort(), ['Dentist', 'Spain']);

  r = await call('POST', '/api/sync/push', { entries: [{ id: 'p1', day, title: 'phone', body: 'x', updated_at: new Date().toISOString() }] });
  assert.equal(r.data.entries[0].ok, true);
  r = await call('POST', '/api/sync/push', { entries: [{ id: 'p1', day, title: 'older', body: 'y', updated_at: '2000-01-01T00:00:00Z' }] });
  assert.equal(r.data.entries[0].conflict, true);

  r = await call('GET', '/api/stats/travel');
  assert.equal(r.data.daysAbroad, 1);
  await call('PUT', '/api/profile', { homeCity: 'Krakow, Poland', homeCountry: 'PL' }); // home city is not a "visited place"
  r = await call('GET', '/api/stats/travel');
  assert.deepEqual(r.data.cities.map(c => c.name), ['Vienna']);
  r = await call('GET', '/api/stats/summary?today=2026-06-01');
  assert.equal(r.data.placesYear, 1);

  r = await call('GET', '/api/export/markdown');
  assert.match(r.data, /Kraków/);

  // enable TOTP
  const setup = (await call('POST', '/api/2fa/setup')).data;
  const code = totp.code(setup.secret, Math.floor(Date.now() / 30000));
  assert.equal((await call('POST', '/api/2fa/enable', { code })).status, 200);

  // restart: locked; wrong password refused; 2FA required for remote, skipped for the desktop window
  await server.close();
  server = createServer({ dataDir, localSecret: 'local-secret' }); ({ port } = await server.listen()); cookie = '';
  assert.equal((await call('GET', '/api/entries')).status, 423);
  assert.equal((await call('POST', '/api/login', { password: 'nope' })).status, 401);
  r = await call('POST', '/api/login', { password: 'a good password' });
  assert.equal(r.status, 401); assert.equal(r.data.needCode, true);
  r = await call('POST', '/api/login', { password: 'a good password', code: totp.code(setup.secret, Math.floor(Date.now() / 30000)) });
  assert.equal(r.status, 200);
  cookie = '';
  r = await call('POST', '/api/login', { password: 'a good password' }, { 'x-pl-local': 'local-secret' });
  assert.equal(r.status, 200);
  assert.equal((await call('GET', '/api/entries')).data.length, 2);

  // recovery key resets the password
  cookie = '';
  r = await call('POST', '/api/recover', { recoveryKey: recoveryKey.toLowerCase(), newPassword: 'another password' });
  assert.equal(r.status, 200);

  // cross-site write blocked
  r = await call('POST', '/api/entries', { day, body: 'x' }, { origin: 'https://evil.example' });
  assert.equal(r.status, 403);

  await server.close();
});
