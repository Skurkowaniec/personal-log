// Personal Log server: serves the app to the desktop window and, if enabled,
// to your phone and work PC. All data lives in one encrypted file in dataDir.
const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { Vault } = require('./vault');
const { open, uuid, now } = require('./db');
const places = require('./places');
const calendar = require('./calendar');
const backup = require('./backup');
const totp = require('./totp');
const email = require('./email');
const { createLink } = require('./link');
const QRCode = require('qrcode');
const wa = require('@simplewebauthn/server');

const DEFAULT_SETTINGS = { port: 4321, allowRemote: false, backupDir: '', backupEnabled: true };
const DEFAULT_PROFILE = {
  name: '', homeCountry: '', weekStart: 1, dateFormat: 'locale', theme: 'light', accent: '#4f46e5', entryTitles: true, mergeDays: true,
  modules: { calendar: true, locations: true, email: true, ai: false },
};

function createServer({ dataDir, webDir, version = '0.1.0', localSecret = null, desktop = null }) {
  fs.mkdirSync(dataDir, { recursive: true });
  const dbFile = path.join(dataDir, 'journal.db');
  const settingsFile = path.join(dataDir, 'settings.json');
  const vault = new Vault(dataDir);
  let db = null;
  let master = null;
  const sessions = new Map(); // token -> { created, device }
  const attempts = new Map(); // ip -> [timestamps]
  let httpServer = null;
  let timers = [];

  const readSettings = () => {
    try { return { ...DEFAULT_SETTINGS, ...JSON.parse(fs.readFileSync(settingsFile, 'utf8')) }; }
    catch { return { ...DEFAULT_SETTINGS }; }
  };
  const writeSettings = s => fs.writeFileSync(settingsFile, JSON.stringify(s, null, 2));
  let settings = readSettings();
  if (!settings.backupDir) settings.backupDir = path.join(dataDir, 'backups');

  // ---------- unlock / lock ----------
  function unlock(key) {
    if (db) return;
    db = open(dbFile, key);
    master = key;
    startTimers();
    link.start();
  }
  function lock() {
    stopTimers();
    link.stop();
    if (db) { try { db.close(); } catch {} }
    db = null; master = null; sessions.clear();
  }
  function startTimers() {
    stopTimers();
    const doSync = () => { calendar.syncAll(db).catch(() => {}); if (db) email.syncAll(db).catch(() => {}); };
    const doBackup = () => {
      if (!settings.backupEnabled || !db) return;
      const last = backup.lastBackup(settings.backupDir);
      const lastDay = last ? last.slice('personal-log-'.length, 'personal-log-'.length + 10) : '';
      if (lastDay !== new Date().toISOString().slice(0, 10)) {
        try { backup.backupNow(db, dbFile, vault.file, settings.backupDir); } catch (e) { console.error('backup failed', e.message); }
      }
    };
    timers.push(setTimeout(doSync, 2000), setTimeout(doBackup, 5000), setInterval(doSync, 15 * 60 * 1000), setInterval(doBackup, 60 * 60 * 1000));
    timers.forEach(x => x.unref());
  }
  function stopTimers() { timers.forEach(x => { clearTimeout(x); clearInterval(x); }); timers = []; }

  // ---------- helpers ----------
  const kvGet = (k, d) => { const r = db.prepare('SELECT value FROM kv WHERE key = ?').get(k); return r ? JSON.parse(r.value) : d; };
  const kvSet = (k, v) => db.prepare('INSERT INTO kv(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(k, JSON.stringify(v));
  const isDay = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
  const parseCookies = h => Object.fromEntries(String(h || '').split(';').map(p => p.trim().split('=')).filter(p => p[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))]));
  function newSession(req, res) {
    const token = crypto.randomBytes(32).toString('hex');
    sessions.set(token, { created: Date.now(), device: String(req.headers['user-agent'] || '').slice(0, 120) });
    const secure = req.secure || req.headers['x-forwarded-proto'] === 'https';
    res.setHeader('Set-Cookie', `pl_session=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${60 * 60 * 24 * 30}${secure ? '; Secure' : ''}`);
    return token;
  }
  function sessionOf(req) {
    const auth = String(req.headers.authorization || '');
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : parseCookies(req.headers.cookie).pl_session;
    return token && sessions.has(token) ? token : null;
  }
  function rateLimited(req) {
    const ip = req.socket.remoteAddress;
    const list = (attempts.get(ip) || []).filter(t => Date.now() - t < 10 * 60 * 1000);
    attempts.set(ip, list);
    return list.length >= 10;
  }
  const failAttempt = req => attempts.get(req.socket.remoteAddress)?.push(Date.now());
  const err = (res, code, message, extra = {}) => res.status(code).json({ error: message, ...extra });
  // The desktop window sends a per-launch secret header; everything else counts as remote.
  const isLocalWindow = req => !!localSecret && req.headers['x-pl-local'] === localSecret;
  let pendingTotp = null;
  const challenges = new Map(); // challenge -> expiry
  const rpOf = req => {
    const origin = req.headers.origin || `${req.protocol}://${req.headers.host}`;
    return { origin, rpID: new URL(origin).hostname };
  };
  const keysFor = rpID => vault.keys().filter(k => k.rpID === rpID);
  const takeChallenge = c => { const ok = challenges.has(c) && challenges.get(c) > Date.now(); challenges.delete(c); return ok; };

  function cleanEntry(b, existing = {}) {
    return {
      id: b.id || existing.id || uuid(),
      day: isDay(b.day) ? b.day : existing.day,
      title: String(b.title ?? existing.title ?? '').slice(0, 500),
      body: String(b.body ?? existing.body ?? '').slice(0, 1_000_000),
      mood: b.mood ?? existing.mood ?? null,
      tags: JSON.stringify(Array.isArray(b.tags) ? b.tags.map(String).slice(0, 50) : JSON.parse(existing.tags || '[]')),
      source: String(b.source || existing.source || 'desktop').slice(0, 20),
    };
  }
  function cleanLocation(b, existing = {}) {
    // A phone check-in made offline arrives with coordinates only: fill in the city here.
    if (b.lat != null && b.lon != null && !b.cc && (!b.name || /^-?\d+\.\d+, -?\d+\.\d+$/.test(b.name))) {
      const p = places.nearest(+b.lat, +b.lon);
      if (p && p.distanceKm < 50) b = { ...b, name: p.name, region: p.region, cc: p.cc, country: p.country };
    }
    const cc = String(b.cc ?? existing.cc ?? '').toUpperCase().slice(0, 2);
    return {
      id: b.id || existing.id || uuid(),
      day: isDay(b.day) ? b.day : existing.day,
      name: String(b.name ?? existing.name ?? '').slice(0, 200),
      region: String(b.region ?? existing.region ?? '').slice(0, 200),
      cc,
      country: String(b.country || existing.country || (cc ? places.country(cc) : '')).slice(0, 100),
      lat: b.lat ?? existing.lat ?? null, lon: b.lon ?? existing.lon ?? null,
      arrived: b.arrived ?? existing.arrived ?? null, departed: b.departed ?? existing.departed ?? null,
      note: String(b.note ?? existing.note ?? '').slice(0, 5000),
      source: String(b.source || existing.source || 'desktop').slice(0, 20),
    };
  }
  const outEntry = e => e && ({ ...e, tags: JSON.parse(e.tags || '[]'), deleted: !!e.deleted });

  // One entry per day (setting, on by default): a new entry for a day that already has one is added to it,
  // so the same day written on the phone, work PC and home PC reads as one. Remembered so re-sends never duplicate.
  function saveEntry(row, updatedAt, { merge = true } = {}) {
    if (db.prepare('SELECT 1 FROM merged_entries WHERE id = ?').get(row.id)) return { ok: true, merged: true };
    const cur = db.prepare('SELECT id FROM entries WHERE id = ?').get(row.id);
    const mergeOn = kvGet('profile', DEFAULT_PROFILE).mergeDays !== false;
    if (!cur && merge && mergeOn && !row.deleted) {
      const target = db.prepare('SELECT * FROM entries WHERE deleted = 0 AND day = ? ORDER BY created_at LIMIT 1').get(row.day);
      if (target) {
        const body = [target.body.trim(), String(row.body || '').trim()].filter(Boolean).join('\n\n');
        const tags = [...new Set([...JSON.parse(target.tags || '[]'), ...JSON.parse(row.tags || '[]')])];
        db.prepare('UPDATE entries SET body = ?, title = ?, mood = ?, tags = ?, updated_at = ? WHERE id = ?')
          .run(body, target.title || row.title || '', target.mood ?? row.mood ?? null, JSON.stringify(tags), now(), target.id);
        db.prepare('INSERT OR IGNORE INTO merged_entries(id, into_id, at) VALUES (?, ?, ?)').run(row.id, target.id, now());
        return { ok: true, merged: true, id: target.id };
      }
    }
    return { ...upsert('entries', row, updatedAt), id: row.id };
  }
  function cleanTodo(b, existing = {}) {
    const due = b.due === null ? null : isDay(b.due) ? b.due : existing.due ?? null;
    const done = b.done !== undefined ? (b.done ? 1 : 0) : (existing.done || 0);
    const kind = ['task', 'appointment', 'trip'].includes(b.kind) ? b.kind : existing.kind || 'task';
    const time = kind === 'trip' ? null : b.time === null || b.time === '' ? null : /^\d{2}:\d{2}$/.test(b.time || '') ? b.time : existing.time ?? null;
    let dueEnd = kind !== 'trip' ? null : b.due_end === null ? null : isDay(b.due_end) ? b.due_end : existing.due_end ?? null;
    if (dueEnd && due && dueEnd < due) dueEnd = due;
    return {
      kind, time, due_end: dueEnd,
      id: b.id || existing.id || uuid(),
      title: String(b.title ?? existing.title ?? '').trim().slice(0, 500),
      note: String(b.note ?? existing.note ?? '').slice(0, 10000),
      due, done, done_at: done ? (b.done_at || existing.done_at || now()) : null,
      source: String(b.source || existing.source || 'desktop').slice(0, 20),
    };
  }
  const outTodo = r => r && ({ ...r, done: !!r.done, deleted: !!r.deleted });

  // Last-write-wins upsert used by both the normal API and phone sync.
  function upsert(table, row, updatedAt) {
    const cur = db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(row.id);
    const t = updatedAt || now();
    if (cur && cur.updated_at > t) return { conflict: true, current: cur };
    const cols = Object.keys(row);
    if (cur) {
      db.prepare(`UPDATE ${table} SET ${cols.map(c => `${c} = @${c}`).join(', ')}, updated_at = @updated_at, deleted = @deleted WHERE id = @id`)
        .run({ ...row, updated_at: t, deleted: row.deleted ? 1 : 0 });
    } else {
      db.prepare(`INSERT INTO ${table}(${cols.join(', ')}, created_at, updated_at, deleted) VALUES (${cols.map(c => '@' + c).join(', ')}, @created_at, @updated_at, @deleted)`)
        .run({ ...row, created_at: t, updated_at: t, deleted: row.deleted ? 1 : 0 });
    }
    return { ok: true };
  }

  // ---------- companion app link (quick tunnel + beacon, no accounts) ----------
  const link = createLink({
    getConfig: () => (db ? kvGet('link', null) : null),
    setConfig: c => db && kvSet('link', c),
    getPort: () => settings.port,
    applyMessage: (msg) => {
      const src = 'phone';
      if (msg.kind === 'entry') { const r = cleanEntry({ ...msg.item, source: msg.item.source || src }); if (r.day) saveEntry(r, msg.item.updated_at); }
      else if (msg.kind === 'todo') { const cur = db.prepare('SELECT * FROM todos WHERE id = ?').get(msg.item.id); const r = cleanTodo({ ...msg.item, source: msg.item.source || src }, cur || {}); if (r.title) upsert('todos', { ...r, deleted: !!msg.item.deleted }, msg.item.updated_at); }
      else if (msg.kind === 'location') { const r = cleanLocation({ ...msg.item, source: msg.item.source || src }); if (r.day && r.name) upsert('locations', r, msg.item.updated_at); }
    },
    buildSnapshot: () => buildSnapshot(),
    ops: {
      nearby: a => places.nearby(+a.lat, +a.lon, 8),
      placeSearch: a => places.search(String(a.q || '')),
    },
    log: (...a) => console.error(...a),
  });
  function buildSnapshot() {
    const since = new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10);
    const until = new Date(Date.now() + 15 * 864e5).toISOString().slice(0, 10);
    const p = kvGet('profile', DEFAULT_PROFILE);
    return {
      v: 1, generatedAt: now(),
      todos: db.prepare("SELECT id, title, note, due, time, kind, due_end, done, done_at, source, updated_at FROM todos WHERE deleted = 0 AND (done = 0 OR done_at >= datetime('now', '-3 days')) ORDER BY done, due IS NULL, due, time, created_at LIMIT 500").all().map(outTodo),
      profile: { name: p.name, appName: p.appName, theme: p.theme, accent: p.accent, weekStart: p.weekStart, homeCountry: p.homeCountry, homeCity: p.homeCity, entryTitles: p.entryTitles !== false, mergeDays: p.mergeDays !== false },
      entries: db.prepare('SELECT id, day, title, body, mood, tags, source, updated_at FROM entries WHERE deleted = 0 AND day >= ? ORDER BY day DESC, created_at DESC LIMIT 300').all(since).map(outEntry),
      locations: db.prepare('SELECT id, day, name, region, country, cc, arrived, departed, note FROM locations WHERE deleted = 0 AND day >= ? ORDER BY day DESC, coalesce(arrived, created_at) LIMIT 600').all(since),
      events: db.prepare(`SELECT e.id, e.title, e.start, e.end, e.all_day, e.location, c.name AS calendar_name, c.color FROM events e JOIN calendars c ON c.id = e.calendar_id
        WHERE c.enabled = 1 AND substr(e.start, 1, 10) BETWEEN ? AND ? ORDER BY e.start LIMIT 600`).all(new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10), until),
    };
  }

  // ---------- app ----------
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '25mb' }));
  app.use(express.text({ type: ['text/calendar', 'text/plain'], limit: '25mb' }));
  // Requests that arrive through the internet tunnel may only use the encrypted companion endpoints.
  app.use((req, res, next) => {
    const viaTunnel = req.headers['cf-connecting-ip'] || /trycloudflare\.com$/i.test(String(req.headers.host || '').split(':')[0]);
    if (viaTunnel && !req.path.startsWith('/c/')) return res.status(404).json({ error: 'Not found' });
    next();
  });
  app.use('/c', (req, res, next) => (db ? next() : (req.path === '/ping' ? res.json({ ok: true, app: 'personal-log', ready: false }) : res.status(503).set('Access-Control-Allow-Origin', '*').json({ error: 'Your journal is locked on the home PC' }))), link.routes(express));
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'DENY');
    next();
  });
  // Reject cross-site writes (cookies are SameSite=Strict too).
  app.use('/api', (req, res, next) => {
    if (req.method !== 'GET' && req.headers.origin) {
      const host = String(req.headers['x-forwarded-host'] || req.headers.host).split(',')[0].trim();
      try { if (new URL(req.headers.origin).host !== host) return err(res, 403, 'Cross-site request blocked'); }
      catch { return err(res, 403, 'Bad origin'); }
    }
    next();
  });

  app.get('/api/status', (req, res) => {
    // Unlocked automatically at Windows start: the desktop window goes straight in.
    let fresh = false;
    if (db && autoUnlocked && isLocalWindow(req) && !sessionOf(req) && !vault.read().secondFactorOnThisPC) { newSession(req, res); fresh = true; }
    const authed = !!(db && (fresh || sessionOf(req)));
    res.json({
      version, setup: vault.exists(), unlocked: !!db, authed, localWindow: isLocalWindow(req),
      profile: authed ? kvGet('profile', DEFAULT_PROFILE) : null,
    });
  });

  app.post('/api/setup', (req, res) => {
    if (vault.exists()) return err(res, 409, 'Already set up');
    const { password, profile } = req.body || {};
    if (!password || String(password).length < 8) return err(res, 400, 'Use a password of at least 8 characters');
    const { master: key, recoveryKey } = vault.create(String(password));
    unlock(key);
    kvSet('profile', { ...DEFAULT_PROFILE, ...(profile || {}) });
    newSession(req, res);
    res.json({ ok: true, recoveryKey });
  });

  app.post('/api/login', async (req, res) => {
    if (!vault.exists()) return err(res, 409, 'Not set up yet');
    if (rateLimited(req)) return err(res, 429, 'Too many attempts. Try again in 10 minutes.');
    const key = vault.unlockWithPassword(String(req.body?.password || ''));
    if (!key) { failAttempt(req); return err(res, 401, 'Wrong password'); }
    const secret = vault.getTotp(key);
    const keys = keysFor(rpOf(req).rpID);
    const localStrict = !!vault.read().secondFactorOnThisPC;
    if ((secret || keys.length) && (!isLocalWindow(req) || localStrict)) {
      const methods = [...(keys.length ? ['key'] : []), ...(secret ? ['totp'] : [])];
      const { assertion, code } = req.body || {};
      if (assertion && keys.length) {
        const k = keys.find(x => x.id === assertion.id);
        let ok = false;
        try {
          const { origin, rpID } = rpOf(req);
          const v = await wa.verifyAuthenticationResponse({
            response: assertion, expectedChallenge: takeChallenge, expectedOrigin: origin, expectedRPID: rpID,
            credential: { id: k.id, publicKey: Buffer.from(k.publicKey, 'base64url'), counter: k.counter, transports: k.transports },
          });
          ok = v.verified;
          if (ok) vault.updateKey(k.id, { counter: v.authenticationInfo.newCounter, lastUsed: now() });
        } catch { ok = false; }
        if (!ok) { failAttempt(req); return err(res, 401, 'The security key could not be verified', { needCode: true, methods }); }
      } else if (code && secret) {
        if (!totp.verify(secret, code)) { failAttempt(req); return err(res, 401, 'That code is not right', { needCode: true, methods }); }
      } else {
        return err(res, 401, keys.length ? 'Touch your security key to continue' : 'Enter the 6-digit code from your authenticator', { needCode: true, methods });
      }
    }
    unlock(key);
    const token = newSession(req, res);
    res.json({ ok: true, token: req.body?.wantToken ? token : undefined });
  });

  app.post('/api/recover', (req, res) => {
    if (rateLimited(req)) return err(res, 429, 'Too many attempts. Try again in 10 minutes.');
    const { recoveryKey, newPassword } = req.body || {};
    if (!newPassword || String(newPassword).length < 8) return err(res, 400, 'Use a password of at least 8 characters');
    const key = vault.unlockWithRecovery(recoveryKey);
    if (!key) { failAttempt(req); return err(res, 401, 'That recovery key does not match'); }
    vault.setPassword(key, String(newPassword));
    unlock(key);
    newSession(req, res);
    res.json({ ok: true });
  });

  app.post('/api/webauthn/login-options', async (req, res) => {
    const keys = keysFor(rpOf(req).rpID);
    if (!keys.length) return err(res, 404, 'No security key is registered for this address');
    const opts = await wa.generateAuthenticationOptions({
      rpID: rpOf(req).rpID, userVerification: 'discouraged',
      allowCredentials: keys.map(k => ({ id: k.id, transports: k.transports })),
    });
    challenges.set(opts.challenge, Date.now() + 5 * 60 * 1000);
    res.json(opts);
  });

  app.post('/api/logout', (req, res) => {
    const t = sessionOf(req); if (t) sessions.delete(t);
    res.setHeader('Set-Cookie', 'pl_session=; Path=/; Max-Age=0');
    res.json({ ok: true });
  });

  // ----- places (offline, public: the bundled city list holds nothing personal) -----
  app.get('/api/places/search', (req, res) => res.json(places.search(req.query.q)));
  app.get('/api/places/nearest', (req, res) => {
    const lat = +req.query.lat, lon = +req.query.lon;
    if (!isFinite(lat) || !isFinite(lon)) return err(res, 400, 'lat and lon required');
    res.json(places.nearest(lat, lon));
  });

  // Everything below needs an unlocked database and a session.
  app.use('/api', (req, res, next) => {
    if (!db) return err(res, 423, 'Locked');
    if (!sessionOf(req)) return err(res, 401, 'Sign in first');
    next();
  });

  app.post('/api/lock', (req, res) => { lock(); res.json({ ok: true }); });

  app.get('/api/profile', (req, res) => res.json(kvGet('profile', DEFAULT_PROFILE)));
  app.put('/api/profile', (req, res) => {
    const p = { ...kvGet('profile', DEFAULT_PROFILE), ...req.body };
    kvSet('profile', p); res.json(p);
  });

  // ----- entries -----
  app.get('/api/entries', (req, res) => {
    const { day, from, to } = req.query;
    const limit = Math.min(+req.query.limit || 50, 500), offset = +req.query.offset || 0;
    let rows;
    if (isDay(day)) rows = db.prepare('SELECT * FROM entries WHERE deleted = 0 AND day = ? ORDER BY created_at').all(day);
    else if (isDay(from) && isDay(to)) rows = db.prepare('SELECT * FROM entries WHERE deleted = 0 AND day BETWEEN ? AND ? ORDER BY day, created_at').all(from, to);
    else rows = db.prepare('SELECT * FROM entries WHERE deleted = 0 ORDER BY day DESC, created_at DESC LIMIT ? OFFSET ?').all(limit, offset);
    res.json(rows.map(outEntry));
  });
  app.get('/api/entries/:id', (req, res) => {
    const e = db.prepare('SELECT * FROM entries WHERE id = ?').get(req.params.id);
    e ? res.json(outEntry(e)) : err(res, 404, 'Not found');
  });
  app.post('/api/entries', (req, res) => {
    const row = cleanEntry(req.body || {});
    if (!row.day) return err(res, 400, 'day is required (YYYY-MM-DD)');
    const r = saveEntry(row, undefined, { merge: req.body?.separate !== true });
    res.json({ ...outEntry(db.prepare('SELECT * FROM entries WHERE id = ?').get(r.id)), merged: !!r.merged });
  });
  app.put('/api/entries/:id', (req, res) => {
    const cur = db.prepare('SELECT * FROM entries WHERE id = ?').get(req.params.id);
    if (!cur) return err(res, 404, 'Not found');
    upsert('entries', cleanEntry({ ...req.body, id: cur.id }, cur));
    res.json(outEntry(db.prepare('SELECT * FROM entries WHERE id = ?').get(cur.id)));
  });
  app.delete('/api/entries/:id', (req, res) => {
    db.prepare('UPDATE entries SET deleted = 1, updated_at = ? WHERE id = ?').run(now(), req.params.id);
    res.json({ ok: true });
  });

  // ----- locations -----
  app.get('/api/locations', (req, res) => {
    const { day, from, to } = req.query;
    let rows;
    if (isDay(day)) rows = db.prepare('SELECT * FROM locations WHERE deleted = 0 AND day = ? ORDER BY coalesce(arrived, created_at)').all(day);
    else if (isDay(from) && isDay(to)) rows = db.prepare('SELECT * FROM locations WHERE deleted = 0 AND day BETWEEN ? AND ? ORDER BY day, coalesce(arrived, created_at)').all(from, to);
    else rows = db.prepare('SELECT * FROM locations WHERE deleted = 0 ORDER BY day DESC, coalesce(arrived, created_at) DESC LIMIT ?').all(Math.min(+req.query.limit || 100, 1000));
    res.json(rows);
  });
  app.post('/api/locations', (req, res) => {
    const row = cleanLocation(req.body || {});
    if (!row.day || !row.name) return err(res, 400, 'day and name are required');
    upsert('locations', row);
    res.json(db.prepare('SELECT * FROM locations WHERE id = ?').get(row.id));
  });
  app.put('/api/locations/:id', (req, res) => {
    const cur = db.prepare('SELECT * FROM locations WHERE id = ?').get(req.params.id);
    if (!cur) return err(res, 404, 'Not found');
    upsert('locations', cleanLocation({ ...req.body, id: cur.id }, cur));
    res.json(db.prepare('SELECT * FROM locations WHERE id = ?').get(cur.id));
  });
  app.delete('/api/locations/:id', (req, res) => {
    db.prepare('UPDATE locations SET deleted = 1, updated_at = ? WHERE id = ?').run(now(), req.params.id);
    res.json({ ok: true });
  });

  // ----- calendars and events -----
  app.get('/api/calendars', (req, res) => {
    res.json(db.prepare(`SELECT c.*, (SELECT count(*) FROM events e WHERE e.calendar_id = c.id) AS event_count FROM calendars c ORDER BY kind DESC, name`).all()
      .map(c => ({ ...c, url: c.url ? c.url.replace(/(.{24}).+(.{6})$/, '$1…$2') : null })));
  });
  app.post('/api/calendars', async (req, res) => {
    const { name, color, url } = req.body || {};
    if (!name) return err(res, 400, 'name is required');
    const id = uuid();
    const kind = url ? 'ics' : 'file';
    if (url && !/^(https?|webcal):\/\//i.test(url)) return err(res, 400, 'The calendar link must start with https:// or webcal://');
    db.prepare('INSERT INTO calendars(id, name, color, kind, url) VALUES (?, ?, ?, ?, ?)').run(id, String(name), String(color || '#0ea5e9'), kind, url || null);
    let result = null;
    if (url) result = await calendar.syncCalendar(db, db.prepare('SELECT * FROM calendars WHERE id = ?').get(id));
    res.json({ id, result });
  });
  app.put('/api/calendars/:id', (req, res) => {
    const cur = db.prepare('SELECT * FROM calendars WHERE id = ?').get(req.params.id);
    if (!cur) return err(res, 404, 'Not found');
    const b = req.body || {};
    db.prepare('UPDATE calendars SET name = ?, color = ?, enabled = ? WHERE id = ?')
      .run(String(b.name ?? cur.name), String(b.color ?? cur.color), b.enabled === undefined ? cur.enabled : (b.enabled ? 1 : 0), cur.id);
    res.json({ ok: true });
  });
  app.delete('/api/calendars/:id', (req, res) => {
    if (req.params.id === 'local') return err(res, 400, 'Your own calendar cannot be removed');
    db.prepare('DELETE FROM calendars WHERE id = ?').run(req.params.id);
    res.json({ ok: true });
  });
  // Sync now: refresh calendar links and mailboxes right away. ?what=calendars|email|all
  const connections = () => ({
    calendars: db.prepare("SELECT count(*) AS n FROM calendars WHERE kind = 'ics' AND enabled = 1 AND url IS NOT NULL AND url <> ''").get().n,
    email: db.prepare('SELECT count(*) AS n FROM email_accounts WHERE enabled = 1').get().n,
  });
  app.get('/api/connections', (req, res) => res.json(connections()));
  const syncing = {};
  app.post('/api/connections/sync', async (req, res) => {
    const what = ['calendars', 'email'].includes(req.query.what) ? req.query.what : 'all';
    const out = { calendars: { ok: 0, failed: 0, count: 0, errors: [] }, email: { ok: 0, failed: 0, added: 0, errors: [] } };
    const run = async () => {
      if (what !== 'email') for (const c of db.prepare("SELECT * FROM calendars WHERE kind = 'ics' AND enabled = 1 AND url IS NOT NULL AND url <> ''").all()) {
        const r = await calendar.syncCalendar(db, c);
        if (r.ok) { out.calendars.ok++; out.calendars.count += r.count; } else { out.calendars.failed++; out.calendars.errors.push(`${c.name}: ${r.error}`); }
      }
      if (what !== 'calendars') for (const a of db.prepare('SELECT * FROM email_accounts WHERE enabled = 1').all()) {
        const r = await email.syncAccount(db, a);
        if (r.ok) { out.email.ok++; out.email.added += r.added || 0; } else { out.email.failed++; out.email.errors.push(`${a.name || a.username}: ${r.error}`); }
      }
    };
    try { await (syncing[what] ||= run().finally(() => { delete syncing[what]; })); } catch (e) { return err(res, 500, e.message); }
    res.json(out);
  });
  app.post('/api/calendars/:id/sync', async (req, res) => {
    const cal = db.prepare('SELECT * FROM calendars WHERE id = ?').get(req.params.id);
    if (!cal || cal.kind !== 'ics') return err(res, 400, 'Not a linked calendar');
    res.json(await calendar.syncCalendar(db, cal));
  });
  app.post('/api/calendars/:id/import', (req, res) => {
    const cal = db.prepare('SELECT * FROM calendars WHERE id = ?').get(req.params.id);
    if (!cal) return err(res, 404, 'Not found');
    const text = typeof req.body === 'string' ? req.body : req.body?.ics;
    if (!text || !String(text).includes('BEGIN:VCALENDAR')) return err(res, 400, 'That does not look like an .ics file');
    res.json({ count: calendar.importIcsText(db, cal.id, String(text)) });
  });
  app.get('/api/events', (req, res) => {
    const { from, to, fromDay, toDay } = req.query;
    if (!from || !to || !isDay(fromDay) || !isDay(toDay)) return err(res, 400, 'from, to, fromDay, toDay required');
    res.json(db.prepare(`
      SELECT e.*, c.name AS calendar_name, c.color AS color, c.kind AS calendar_kind FROM events e JOIN calendars c ON c.id = e.calendar_id
      WHERE c.enabled = 1 AND (
        (e.all_day = 0 AND e.start < @to AND coalesce(e.end, e.start) >= @from) OR
        (e.all_day = 1 AND e.start <= @toDay AND (CASE WHEN e.end IS NULL THEN e.start >= @fromDay ELSE e.end > @fromDay END))
      ) ORDER BY e.all_day DESC, e.start`).all({ from, to, fromDay, toDay }));
  });
  const cleanEvent = b => ({
    title: String(b.title || '').slice(0, 500), start: String(b.start), end: b.end ? String(b.end) : null,
    all_day: b.all_day ? 1 : 0, location: String(b.location || ''), description: String(b.description || ''),
  });
  app.post('/api/events', (req, res) => {
    const b = req.body || {};
    if (!b.title || !b.start) return err(res, 400, 'title and start are required');
    const id = uuid();
    db.prepare(`INSERT INTO events(id, calendar_id, uid, title, start, end, all_day, location, description, updated_at)
      VALUES (@id, 'local', @id, @title, @start, @end, @all_day, @location, @description, @updated_at)`).run({ id, ...cleanEvent(b), updated_at: now() });
    res.json(db.prepare('SELECT * FROM events WHERE id = ?').get(id));
  });
  app.put('/api/events/:id', (req, res) => {
    const cur = db.prepare('SELECT * FROM events WHERE id = ?').get(req.params.id);
    if (!cur || cur.calendar_id !== 'local') return err(res, 400, 'Only your own appointments can be edited here');
    db.prepare('UPDATE events SET title=@title, start=@start, end=@end, all_day=@all_day, location=@location, description=@description, updated_at=@updated_at WHERE id=@id')
      .run({ id: cur.id, ...cleanEvent({ ...cur, ...req.body }), updated_at: now() });
    res.json(db.prepare('SELECT * FROM events WHERE id = ?').get(cur.id));
  });
  app.delete('/api/events/:id', (req, res) => {
    db.prepare("DELETE FROM events WHERE id = ? AND calendar_id = 'local'").run(req.params.id);
    res.json({ ok: true });
  });

  // ----- email -----
  app.get('/api/email/presets', (req, res) => res.json(email.PRESETS));
  app.get('/api/email/accounts', (req, res) => {
    res.json(db.prepare(`SELECT a.id, a.name, a.provider, a.host, a.port, a.username, a.enabled, a.days_back, a.last_sync, a.last_error,
      (SELECT count(*) FROM emails e WHERE e.account_id = a.id) AS email_count FROM email_accounts a ORDER BY name`).all());
  });
  const cleanAccount = b => {
    const preset = email.PRESETS[b.provider] || email.PRESETS.other;
    return { name: String(b.name || preset.name), provider: email.PRESETS[b.provider] ? b.provider : 'other', host: String(b.host || preset.host).trim(),
      port: +b.port || preset.port, secure: b.secure === false ? 0 : 1, username: String(b.username || '').trim(), password: String(b.password || ''),
      days_back: Math.min(Math.max(+b.days_back || 365, 1), 3650) };
  };
  app.post('/api/email/test', async (req, res) => {
    const a = cleanAccount(req.body || {});
    if (!a.host || !a.username || !a.password) return err(res, 400, 'Server, address and password are required');
    res.json(await email.testAccount(a));
  });
  app.post('/api/email/accounts', async (req, res) => {
    const a = cleanAccount(req.body || {});
    if (!a.host || !a.username || !a.password) return err(res, 400, 'Server, address and password are required');
    const t = await email.testAccount(a);
    if (!t.ok) return err(res, 400, t.error);
    const id = uuid();
    db.prepare(`INSERT INTO email_accounts(id, name, provider, host, port, secure, username, password, days_back) VALUES (@id, @name, @provider, @host, @port, @secure, @username, @password, @days_back)`).run({ id, ...a });
    email.syncAccount(db, db.prepare('SELECT * FROM email_accounts WHERE id = ?').get(id)).catch(() => {});
    res.json({ id });
  });
  app.put('/api/email/accounts/:id', (req, res) => {
    const cur = db.prepare('SELECT * FROM email_accounts WHERE id = ?').get(req.params.id);
    if (!cur) return err(res, 404, 'Not found');
    const b = req.body || {};
    db.prepare('UPDATE email_accounts SET name = ?, enabled = ?, password = ? WHERE id = ?')
      .run(String(b.name ?? cur.name), b.enabled === undefined ? cur.enabled : (b.enabled ? 1 : 0), b.password ? String(b.password) : cur.password, cur.id);
    res.json({ ok: true });
  });
  app.delete('/api/email/accounts/:id', (req, res) => { db.prepare('DELETE FROM email_accounts WHERE id = ?').run(req.params.id); res.json({ ok: true }); });
  app.post('/api/email/accounts/:id/sync', async (req, res) => {
    const a = db.prepare('SELECT * FROM email_accounts WHERE id = ?').get(req.params.id);
    if (!a) return err(res, 404, 'Not found');
    res.json(await email.syncAccount(db, a));
  });
  app.get('/api/emails', (req, res) => {
    const { day } = req.query;
    if (!isDay(day)) return err(res, 400, 'day required');
    res.json(db.prepare(`SELECT e.id, e.direction, e.date, e.from_name, e.from_addr, e.recipients, e.subject, a.name AS account
      FROM emails e JOIN email_accounts a ON a.id = e.account_id WHERE e.day = ? AND a.enabled = 1 ORDER BY e.date`).all(day));
  });

  // ----- overview -----
  app.get('/api/range', (req, res) => {
    const { from, to } = req.query;
    if (!isDay(from) || !isDay(to)) return err(res, 400, 'from and to required');
    res.json({
      entries: db.prepare("SELECT id, day, title, substr(body, 1, 160) AS preview, mood FROM entries WHERE deleted = 0 AND day BETWEEN ? AND ? ORDER BY day, created_at").all(from, to),
      locations: db.prepare('SELECT id, day, name, cc, country FROM locations WHERE deleted = 0 AND day BETWEEN ? AND ? ORDER BY day, coalesce(arrived, created_at)').all(from, to),
      emailCounts: db.prepare('SELECT day, count(*) AS n FROM emails WHERE day BETWEEN ? AND ? GROUP BY day').all(from, to),
    });
  });
  app.get('/api/onthisday', (req, res) => {
    const md = String(req.query.md || '').slice(0, 5); // MM-DD
    const year = String(req.query.year || new Date().getFullYear());
    res.json(db.prepare("SELECT id, day, title, substr(body, 1, 200) AS preview FROM entries WHERE deleted = 0 AND substr(day, 6, 5) = ? AND substr(day, 1, 4) <> ? ORDER BY day DESC").all(md, year));
  });

  // ----- to-dos -----
  app.get('/api/todos', (req, res) => {
    const open = db.prepare('SELECT * FROM todos WHERE deleted = 0 AND done = 0 ORDER BY due IS NULL, due, time IS NULL, time, created_at').all();
    const done = db.prepare("SELECT * FROM todos WHERE deleted = 0 AND done = 1 AND done_at >= datetime('now', '-14 days') ORDER BY done_at DESC LIMIT 100").all();
    res.json({ open: open.map(outTodo), done: done.map(outTodo) });
  });
  // Appointments and trips from the to-do list, for the calendar.
  app.get('/api/todos/range', (req, res) => {
    const { from, to } = req.query;
    if (!isDay(from) || !isDay(to)) return err(res, 400, 'from and to required');
    res.json(db.prepare("SELECT * FROM todos WHERE deleted = 0 AND kind IN ('appointment', 'trip') AND due IS NOT NULL AND due <= ? AND coalesce(due_end, due) >= ? ORDER BY due, time").all(to, from).map(outTodo));
  });
  app.post('/api/todos', (req, res) => {
    const row = cleanTodo(req.body || {});
    if (!row.title) return err(res, 400, 'Write what needs doing');
    upsert('todos', row); res.json(outTodo(db.prepare('SELECT * FROM todos WHERE id = ?').get(row.id)));
  });
  app.put('/api/todos/:id', (req, res) => {
    const cur = db.prepare('SELECT * FROM todos WHERE id = ?').get(req.params.id);
    if (!cur) return err(res, 404, 'Not found');
    const row = cleanTodo({ ...req.body, id: cur.id }, cur);
    upsert('todos', row); res.json(outTodo(db.prepare('SELECT * FROM todos WHERE id = ?').get(row.id)));
  });
  app.delete('/api/todos/:id', (req, res) => { db.prepare('UPDATE todos SET deleted = 1, updated_at = ? WHERE id = ?').run(now(), req.params.id); res.json({ ok: true }); });

  // ----- search -----
  app.get('/api/search', (req, res) => {
    const q = String(req.query.q || '').trim();
    if (!q) return res.json({ entries: [], locations: [], events: [], emails: [] });
    const fts = q.split(/\s+/).filter(Boolean).map(w => '"' + w.replace(/"/g, '""') + '"*').join(' ');
    let entries = [];
    try {
      entries = db.prepare(`SELECT e.id, e.day, e.title, snippet(entries_fts, 1, '[[', ']]', '…', 16) AS snippet
        FROM entries_fts JOIN entries e ON e.rowid = entries_fts.rowid
        WHERE entries_fts MATCH ? AND e.deleted = 0 ORDER BY rank LIMIT 100`).all(fts);
    } catch { entries = []; }
    const like = '%' + q.replace(/[%_]/g, '') + '%';
    res.json({
      entries,
      locations: db.prepare('SELECT id, day, name, region, country FROM locations WHERE deleted = 0 AND (name LIKE ? OR region LIKE ? OR country LIKE ? OR note LIKE ?) ORDER BY day DESC LIMIT 100').all(like, like, like, like),
      events: db.prepare('SELECT e.id, e.title, e.start, e.all_day, e.location, c.name AS calendar_name, c.color FROM events e JOIN calendars c ON c.id = e.calendar_id WHERE e.title LIKE ? OR e.location LIKE ? OR e.description LIKE ? ORDER BY e.start DESC LIMIT 100').all(like, like, like),
      emails: db.prepare('SELECT id, day, direction, from_name, from_addr, recipients, subject FROM emails WHERE subject LIKE ? OR from_name LIKE ? OR from_addr LIKE ? OR recipients LIKE ? ORDER BY date DESC LIMIT 100').all(like, like, like, like),
    });
  });

  // ----- travel stats (the home city is not counted as a visited place) -----
  const foldName = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const homeCityOf = p => { const name = String(p.homeCity || '').split(',')[0].trim(); return name ? { name, cc: String(p.homeCountry || '').toUpperCase() } : null; };
  const isHomeCity = (c, h) => !!h && foldName(c.name) === foldName(h.name) && (!h.cc || !c.cc || String(c.cc).toUpperCase() === h.cc);
  app.get('/api/stats/travel', (req, res) => {
    const year = String(req.query.year || '');
    const where = year ? "deleted = 0 AND substr(day, 1, 4) = ?" : 'deleted = 0';
    const args = year ? [year] : [];
    const prof = kvGet('profile', DEFAULT_PROFILE);
    const home = String(prof.homeCountry || '').toUpperCase();
    const hc = homeCityOf(prof);
    res.json({
      home: hc,
      countries: db.prepare(`SELECT cc, country, count(DISTINCT day) AS days, min(day) AS first, max(day) AS last FROM locations WHERE ${where} AND cc <> '' GROUP BY cc ORDER BY days DESC`).all(...args),
      cities: db.prepare(`SELECT name, region, country, cc, count(DISTINCT day) AS days, max(day) AS last FROM locations WHERE ${where} GROUP BY name, cc ORDER BY days DESC LIMIT 201`).all(...args).filter(c => !isHomeCity(c, hc)).slice(0, 200),
      daysLogged: db.prepare(`SELECT count(DISTINCT day) AS n FROM locations WHERE ${where}`).get(...args).n,
      daysAbroad: home ? db.prepare(`SELECT count(DISTINCT day) AS n FROM locations WHERE ${where} AND cc <> '' AND cc <> ?`).get(...args, home).n : null,
      years: db.prepare("SELECT DISTINCT substr(day, 1, 4) AS y FROM locations WHERE deleted = 0 ORDER BY y DESC").all().map(r => r.y),
    });
  });

  app.get('/api/stats/summary', (req, res) => {
    const todayStr = isDay(req.query.today) ? req.query.today : new Date().toISOString().slice(0, 10);
    const year = todayStr.slice(0, 4);
    const days = new Set(db.prepare("SELECT DISTINCT day FROM entries WHERE deleted = 0 AND day >= date(?, '-400 days')").all(todayStr).map(r => r.day));
    let streak = 0; const d = new Date(todayStr + 'T12:00:00Z');
    if (!days.has(todayStr)) d.setUTCDate(d.getUTCDate() - 1); // streak still alive if yesterday was written
    while (days.has(d.toISOString().slice(0, 10))) { streak++; d.setUTCDate(d.getUTCDate() - 1); }
    res.json({
      streak,
      entriesYear: db.prepare("SELECT count(*) n FROM entries WHERE deleted = 0 AND substr(day, 1, 4) = ?").get(year).n,
      countriesYear: db.prepare("SELECT count(DISTINCT cc) n FROM locations WHERE deleted = 0 AND cc <> '' AND substr(day, 1, 4) = ?").get(year).n,
      placesYear: db.prepare("SELECT DISTINCT name, cc FROM locations WHERE deleted = 0 AND substr(day, 1, 4) = ?").all(year).filter(c => !isHomeCity(c, homeCityOf(kvGet('profile', DEFAULT_PROFILE)))).length,
    });
  });

  // ----- phone / work PC sync -----
  // The phone stores entries made offline and pushes them here when it can.
  app.post('/api/sync/push', (req, res) => {
    const { entries = [], locations = [] } = req.body || {};
    const results = { entries: [], locations: [] };
    db.transaction(() => {
      for (const e of entries.slice(0, 1000)) {
        const row = cleanEntry(e);
        if (!row.day) { results.entries.push({ id: e.id, error: 'bad day' }); continue; }
        results.entries.push({ ...saveEntry({ ...row, deleted: !!e.deleted }, e.updated_at), id: row.id });
      }
      for (const l of locations.slice(0, 1000)) {
        const row = cleanLocation(l);
        if (!row.day || !row.name) { results.locations.push({ id: l.id, error: 'bad location' }); continue; }
        results.locations.push({ id: row.id, ...upsert('locations', { ...row, deleted: !!l.deleted }, l.updated_at) });
      }
    })();
    res.json(results);
  });
  app.get('/api/sync/pull', (req, res) => {
    const since = String(req.query.since || '1970-01-01');
    res.json({
      now: now(),
      entries: db.prepare('SELECT * FROM entries WHERE updated_at > ? ORDER BY updated_at LIMIT 2000').all(since).map(outEntry),
      locations: db.prepare('SELECT * FROM locations WHERE updated_at > ? ORDER BY updated_at LIMIT 2000').all(since),
    });
  });

  // ----- export (your data, open formats) -----
  app.get('/api/export/json', (req, res) => {
    const data = {
      app: 'Personal Log', version, exportedAt: now(),
      profile: kvGet('profile', DEFAULT_PROFILE),
      entries: db.prepare('SELECT * FROM entries WHERE deleted = 0 ORDER BY day').all().map(outEntry),
      locations: db.prepare('SELECT * FROM locations WHERE deleted = 0 ORDER BY day').all(),
      todos: db.prepare('SELECT * FROM todos WHERE deleted = 0 ORDER BY created_at').all().map(outTodo),
      calendars: db.prepare('SELECT id, name, color, kind FROM calendars').all(),
      events: db.prepare('SELECT * FROM events ORDER BY start').all(),
    };
    res.setHeader('Content-Disposition', `attachment; filename="personal-log-${now().slice(0, 10)}.json"`);
    res.json(data);
  });
  app.get('/api/export/markdown', (req, res) => {
    const entries = db.prepare('SELECT * FROM entries WHERE deleted = 0 ORDER BY day, created_at').all();
    const locs = db.prepare('SELECT * FROM locations WHERE deleted = 0 ORDER BY day, coalesce(arrived, created_at)').all();
    const byDay = new Map();
    for (const e of entries) { if (!byDay.has(e.day)) byDay.set(e.day, { e: [], l: [] }); byDay.get(e.day).e.push(e); }
    for (const l of locs) { if (!byDay.has(l.day)) byDay.set(l.day, { e: [], l: [] }); byDay.get(l.day).l.push(l); }
    let md = `# Personal Log export\n\nExported ${now()}\n`;
    for (const day of [...byDay.keys()].sort()) {
      const d = byDay.get(day);
      md += `\n## ${day}\n`;
      if (d.l.length) md += `\nPlaces: ${d.l.map(l => [l.name, l.region, l.country].filter(Boolean).join(', ')).join(' → ')}\n`;
      for (const e of d.e) {
        md += `\n### ${e.title || 'Entry'}\n`;
        const tags = JSON.parse(e.tags || '[]');
        if (tags.length || e.mood) md += `\n_${[e.mood && 'Mood: ' + e.mood, tags.length && 'Tags: ' + tags.join(', ')].filter(Boolean).join(' · ')}_\n`;
        md += `\n${e.body}\n`;
      }
    }
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="personal-log-${now().slice(0, 10)}.md"`);
    res.send(md);
  });
  app.get('/api/export/csv/:type', (req, res) => {
    const q = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
    let rows, cols;
    if (req.params.type === 'locations') {
      cols = ['day', 'name', 'region', 'country', 'cc', 'lat', 'lon', 'arrived', 'departed', 'note'];
      rows = db.prepare('SELECT * FROM locations WHERE deleted = 0 ORDER BY day').all();
    } else if (req.params.type === 'entries') {
      cols = ['day', 'title', 'body', 'mood', 'tags', 'created_at', 'updated_at'];
      rows = db.prepare('SELECT * FROM entries WHERE deleted = 0 ORDER BY day').all();
    } else return err(res, 404, 'Unknown export');
    const csv = '\ufeff' + [cols.join(','), ...rows.map(r => cols.map(c => q(r[c])).join(','))].join('\r\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="personal-log-${req.params.type}-${now().slice(0, 10)}.csv"`);
    res.send(csv);
  });

  // ----- import (JSON export from this app, or a CSV of places) -----
  app.post('/api/import/json', (req, res) => {
    const d = req.body || {};
    let n = 0;
    db.transaction(() => {
      for (const e of d.entries || []) { const r = cleanEntry(e); if (r.day) { saveEntry(r, e.updated_at, { merge: d.kind === 'unsent' }); n++; } }
      for (const x of d.todos || []) { const r = cleanTodo(x); if (r.title) { upsert('todos', r, x.updated_at); n++; } }
      for (const l of d.locations || []) { const r = cleanLocation(l); if (r.day && r.name) { upsert('locations', r, l.updated_at); n++; } }
    })();
    res.json({ imported: n });
  });

  // ----- settings, security, backups -----
  app.get('/api/settings', (req, res) => {
    res.json({ ...settings, dataDir, lastBackup: backup.lastBackup(settings.backupDir), sessions: sessions.size });
  });
  app.put('/api/settings', (req, res) => {
    const b = req.body || {};
    const next = { ...settings };
    if (b.port !== undefined) { const p = +b.port; if (!(p >= 1024 && p <= 65535)) return err(res, 400, 'Port must be 1024–65535'); next.port = p; }
    if (b.allowRemote !== undefined) next.allowRemote = !!b.allowRemote;
    if (b.backupDir !== undefined) next.backupDir = String(b.backupDir) || path.join(dataDir, 'backups');
    if (b.backupEnabled !== undefined) next.backupEnabled = !!b.backupEnabled;
    const relisten = next.port !== settings.port || next.allowRemote !== settings.allowRemote;
    settings = next; writeSettings(settings);
    res.json({ ok: true, settings, restarting: relisten });
    if (relisten) setTimeout(() => listen().catch(e => console.error(e)), 300);
  });
  app.post('/api/backup', (req, res) => {
    try { res.json({ ok: true, path: backup.backupNow(db, dbFile, vault.file, settings.backupDir) }); }
    catch (e) { err(res, 500, 'Backup failed: ' + e.message); }
  });
  app.post('/api/password', (req, res) => {
    const { current, next } = req.body || {};
    if (!vault.unlockWithPassword(String(current || ''))) return err(res, 401, 'Current password is wrong');
    if (!next || String(next).length < 8) return err(res, 400, 'Use a password of at least 8 characters');
    vault.setPassword(master, String(next));
    res.json({ ok: true });
  });
  app.post('/api/recovery-key', (req, res) => {
    if (!vault.unlockWithPassword(String(req.body?.password || ''))) return err(res, 401, 'Password is wrong');
    res.json({ recoveryKey: vault.newRecovery(master) });
  });
  app.get('/api/2fa', (req, res) => res.json({ enabled: vault.hasTotp(), keys: vault.keys().length, onThisPC: !!vault.read().secondFactorOnThisPC }));
  app.put('/api/2fa/this-pc', (req, res) => {
    const on = !!req.body?.on;
    if (on && !vault.hasTotp() && !keysFor(rpOf(req).rpID).length) return err(res, 400, 'Add a security key or authenticator first');
    const v = vault.read(); v.secondFactorOnThisPC = on; vault.write(v); res.json({ ok: true });
  });
  app.post('/api/2fa/setup', async (req, res) => {
    const secret = totp.newSecret();
    pendingTotp = secret;
    const label = kvGet('profile', DEFAULT_PROFILE).name || 'me';
    const url = totp.uri(secret, label);
    res.json({ secret, url, qr: await QRCode.toDataURL(url, { margin: 1, width: 220 }) });
  });
  app.post('/api/2fa/enable', (req, res) => {
    if (!pendingTotp) return err(res, 400, 'Start the setup again');
    if (!totp.verify(pendingTotp, req.body?.code)) return err(res, 400, 'That code is not right. Check the time on your phone and try again.');
    vault.setTotp(master, pendingTotp); pendingTotp = null;
    res.json({ ok: true });
  });
  app.post('/api/2fa/disable', (req, res) => {
    if (!vault.unlockWithPassword(String(req.body?.password || ''))) return err(res, 401, 'Password is wrong');
    vault.clearTotp(); res.json({ ok: true });
  });
  app.get('/api/webauthn/keys', (req, res) => res.json({ rpID: rpOf(req).rpID, keys: vault.keys().map(({ id, name, rpID, created, lastUsed }) => ({ id, name, rpID, created, lastUsed })) }));
  app.post('/api/webauthn/register-options', async (req, res) => {
    const { rpID } = rpOf(req);
    const opts = await wa.generateRegistrationOptions({
      rpName: 'Personal Log', rpID, userName: kvGet('profile', DEFAULT_PROFILE).name || 'me', attestationType: 'none',
      excludeCredentials: keysFor(rpID).map(k => ({ id: k.id, transports: k.transports })),
      authenticatorSelection: { residentKey: 'discouraged', userVerification: 'discouraged' },
      preferredAuthenticatorType: 'securityKey',
    });
    challenges.set(opts.challenge, Date.now() + 5 * 60 * 1000);
    res.json(opts);
  });
  app.post('/api/webauthn/register', async (req, res) => {
    const { origin, rpID } = rpOf(req);
    try {
      const v = await wa.verifyRegistrationResponse({ response: req.body?.response, expectedChallenge: takeChallenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: false });
      if (!v.verified) return err(res, 400, 'The key could not be verified');
      const c = v.registrationInfo.credential;
      vault.addKey({ id: c.id, publicKey: Buffer.from(c.publicKey).toString('base64url'), counter: c.counter, transports: c.transports || [], rpID, name: String(req.body?.name || 'Security key').slice(0, 60), created: now() });
      res.json({ ok: true });
    } catch (e) { err(res, 400, 'Registration failed: ' + e.message); }
  });
  app.delete('/api/webauthn/keys/:id', (req, res) => { vault.removeKey(req.params.id); res.json({ ok: true }); });
  app.post('/api/sessions/clear', (req, res) => {
    const keep = sessionOf(req);
    for (const t of [...sessions.keys()]) if (t !== keep) sessions.delete(t);
    res.json({ ok: true });
  });
  app.get('/api/companion', (req, res) => res.json(link.status()));
  app.post('/api/companion/enable', (req, res) => res.json(link.enable()));
  app.post('/api/companion/disable', (req, res) => { link.disable(); res.json({ ok: true }); });
  app.post('/api/companion/pair', async (req, res) => {
    try { res.json(await link.pair(String(req.body?.name || 'My phone').slice(0, 60))); } catch (e) { err(res, 400, e.message); }
  });
  app.delete('/api/companion/devices/:id', (req, res) => { link.removeDevice(req.params.id); res.json({ ok: true }); });

  app.get('/api/desktop', (req, res) => {
    if (!desktop) return res.json({ available: false });
    res.json({ available: true, local: isLocalWindow(req), startWithWindows: !!desktop.getStartWithWindows?.(), autoUnlock: !!desktop.keyStore?.has(), canAutoUnlock: !!desktop.keyStore?.available(), secondFactorOnThisPC: !!vault.read().secondFactorOnThisPC });
  });
  app.put('/api/desktop', (req, res) => {
    if (!desktop || !isLocalWindow(req)) return err(res, 403, 'Change this in the Personal Log window on your home PC');
    const b = req.body || {};
    if (b.startWithWindows !== undefined) desktop.setStartWithWindows?.(!!b.startWithWindows);
    if (b.autoUnlock !== undefined) {
      if (b.autoUnlock) {
        if (vault.read().secondFactorOnThisPC) return err(res, 400, 'Turn off "Require security key on this PC" first');
        if (!desktop.keyStore?.available()) return err(res, 400, 'Windows key protection is not available on this PC');
        desktop.keyStore.save(master);
      } else desktop.keyStore?.clear();
    }
    res.json({ ok: true });
  });

  app.get('/api/network', (req, res) => {
    const addrs = [];
    for (const [name, list] of Object.entries(os.networkInterfaces())) {
      for (const a of list || []) {
        if (a.family !== 'IPv4' || a.internal) continue;
        addrs.push({ name, address: a.address, tailscale: a.address.startsWith('100.') || /tailscale/i.test(name) });
      }
    }
    res.json({ hostname: os.hostname(), port: settings.port, allowRemote: settings.allowRemote, addresses: addrs });
  });

  app.use('/api', (req, res) => err(res, 404, 'Unknown endpoint'));

  // ----- static web app -----
  if (webDir && fs.existsSync(webDir)) {
    app.use(express.static(webDir, { index: false, maxAge: '1h' }));
    app.get(/.*/, (req, res) => res.sendFile(path.join(webDir, 'index.html')));
  }

  // Desktop extras (Electron only): keep running in the tray, start with Windows, unlock automatically.
  // The master key for auto-unlock is protected by the Windows account (DPAPI via Electron safeStorage).
  let autoUnlocked = false;
  function tryAutoUnlock() {
    if (db || !desktop?.keyStore || !vault.exists()) return;
    try { const k = desktop.keyStore.load(); if (k) { unlock(k); autoUnlocked = true; } } catch (e) { console.error('auto-unlock failed', e.message); }
  }
  tryAutoUnlock();

  async function listen() {
    if (httpServer) { const h = httpServer; await new Promise(r => { h.close(() => r()); h.closeAllConnections(); }); }
    const host = settings.allowRemote ? '0.0.0.0' : '127.0.0.1';
    httpServer = http.createServer(app);
    await new Promise((resolve, reject) => {
      httpServer.once('error', reject);
      httpServer.listen(settings.port, host, resolve);
    });
    return { host, port: settings.port };
  }

  return {
    app, listen, lock, link,
    get port() { return settings.port; },
    async close() { lock(); if (httpServer) { const h = httpServer; await new Promise(r => { h.close(() => r()); h.closeAllConnections(); }); } },
  };
}

module.exports = { createServer };
