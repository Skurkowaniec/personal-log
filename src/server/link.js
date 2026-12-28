// Connects the companion app (phone, work PC browser) to this home PC with no accounts:
//  * a Cloudflare quick tunnel (cloudflared, no sign-up) gives the home PC a temporary https address;
//  * the address changes on every start, so it is published, encrypted, to a "beacon" topic
//    (ntfy.sh by default, no sign-up). Paired devices look it up again whenever it stops working.
// Everything between the device and this PC is end-to-end encrypted; the tunnel and beacon see only noise.
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const QRCode = require('qrcode');
const e2e = require('./e2e');

const pkg = require('../../package.json');
const DEFAULT_BEACON = process.env.PERSONAL_LOG_BEACON || pkg.beaconUrl || 'https://ntfy.sh';
const COMPANION_URL = process.env.PERSONAL_LOG_COMPANION || pkg.companionUrl;
const REPUBLISH_MS = 4 * 3600e3; // ntfy.sh keeps messages 12 h

const sha = s => crypto.createHash('sha256').update(s).digest();
// Beacon topic and key for the paired devices, derived from the home secret.
const homeTopic = secret => 'pl-' + sha('pl-beacon-topic:' + secret).toString('hex').slice(0, 40);
const homeKeyRaw = secret => sha('pl-beacon-key:' + secret);
const rpcKeyRaw = secret => sha('pl-rpc-key:' + secret);

function findCloudflared() {
  const names = process.platform === 'win32' ? ['cloudflared.exe'] : ['cloudflared'];
  const dirs = [process.env.PERSONAL_LOG_CLOUDFLARED && path.dirname(process.env.PERSONAL_LOG_CLOUDFLARED), process.resourcesPath, path.join(__dirname, '../../resources/bin'), ...(process.env.PATH || '').split(path.delimiter)].filter(Boolean);
  if (process.env.PERSONAL_LOG_CLOUDFLARED && fs.existsSync(process.env.PERSONAL_LOG_CLOUDFLARED)) return process.env.PERSONAL_LOG_CLOUDFLARED;
  for (const d of dirs) for (const n of names) { const p = path.join(d, n); try { if (fs.statSync(p).isFile()) return p; } catch {} }
  return null;
}

function createLink({ getConfig, setConfig, getPort, applyMessage, buildSnapshot, ops = {}, log = () => {} }) {
  let proc = null, url = null, state = 'off', lastError = null, timer = null, healthTimer = null, restartTimer = null, backoff = 5000, stopped = true;
  const pending = new Map(); // pairId -> { code, name, expires }
  const cfg = () => getConfig();

  // ----- beacon -----
  async function beaconPut(topic, keyRaw, payload) {
    const blob = await e2e.encryptJson(await e2e.importKey(keyRaw), payload);
    const res = await fetch(`${(cfg()?.beacon || DEFAULT_BEACON).replace(/\/$/, '')}/${topic}`, { method: 'POST', body: blob, headers: { 'Content-Type': 'text/plain' } });
    if (!res.ok) throw new Error('Beacon error ' + res.status);
  }
  async function announce() {
    const c = cfg();
    if (!c?.enabled || !url) return;
    try {
      await beaconPut(homeTopic(c.secret), homeKeyRaw(c.secret), { url, at: Date.now() });
      for (const [, p] of pending) if (p.expires > Date.now()) await beaconPut(p.topic, p.keyRaw, { url, at: Date.now() });
      lastError = null;
    } catch (e) { lastError = 'Could not publish the address: ' + e.message; log(lastError); }
  }

  // ----- tunnel -----
  function startTunnel() {
    if (proc || stopped) return;
    if (process.env.PERSONAL_LOG_TUNNEL_URL) { url = process.env.PERSONAL_LOG_TUNNEL_URL; state = 'online'; announce(); return; } // tests / own reverse proxy
    const bin = findCloudflared();
    if (!bin) { state = 'error'; lastError = 'cloudflared is missing from this installation'; return; }
    state = 'connecting';
    proc = spawn(bin, ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${getPort()}`], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const onData = buf => {
      const m = String(buf).match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
      if (m && m[0] !== url) { url = m[0]; state = 'online'; backoff = 5000; lastError = null; log('tunnel', url); setTimeout(announce, 1500); }
      if (/Registered tunnel connection/.test(String(buf)) && url) state = 'online';
    };
    proc.stdout.on('data', onData); proc.stderr.on('data', onData);
    proc.on('error', e => { lastError = e.message; });
    proc.on('exit', code => {
      proc = null; url = null;
      if (stopped) { state = 'off'; return; }
      state = 'connecting'; lastError = lastError || `Tunnel stopped (${code}), reconnecting`;
      restartTimer = setTimeout(startTunnel, backoff); restartTimer.unref?.();
      backoff = Math.min(backoff * 2, 5 * 60e3);
    });
  }
  function stopTunnel() {
    clearTimeout(restartTimer);
    if (proc) { try { proc.kill(); } catch {} proc = null; }
    url = null; state = 'off';
  }
  // Check now and then that the address still answers; restart the tunnel if not.
  async function healthCheck() {
    if (!url || process.env.PERSONAL_LOG_TUNNEL_URL) return;
    try {
      const r = await fetch(url + '/c/ping', { signal: AbortSignal.timeout(15000) });
      if (r.ok) return;
    } catch {}
    log('tunnel not answering, restarting'); if (proc) proc.kill(); // exit handler restarts it
  }

  function start() {
    stop(); stopped = false;
    if (!cfg()?.enabled) return;
    startTunnel();
    timer = setInterval(announce, REPUBLISH_MS); timer.unref?.();
    healthTimer = setInterval(healthCheck, 5 * 60e3); healthTimer.unref?.();
  }
  function stop() { stopped = true; clearInterval(timer); clearInterval(healthTimer); timer = healthTimer = null; stopTunnel(); }

  // ----- settings -----
  function enable() {
    const c = cfg();
    setConfig({ secret: c?.secret || e2e.randomId(32), devices: c?.devices || [], beacon: c?.beacon || DEFAULT_BEACON, enabled: true });
    start();
    return status();
  }
  function disable() { stop(); setConfig({ ...(cfg() || {}), enabled: false }); }
  async function pair(name) {
    const c = cfg();
    if (!c?.enabled) throw new Error('Turn on the companion app first');
    const code = e2e.newCode(), n = e2e.normCode(code);
    const keyRaw = sha('pl-pair-key:' + n), topic = 'pl-' + sha('pl-pair-topic:' + n).toString('hex').slice(0, 40);
    const pairId = sha('pl-pair-id:' + n).toString('hex').slice(0, 40);
    for (const [k, p] of pending) if (p.expires < Date.now()) pending.delete(k);
    pending.set(pairId, { name, topic, keyRaw, expires: Date.now() + 15 * 60e3, tries: 0 });
    if (url) await beaconPut(topic, keyRaw, { url, at: Date.now() }).catch(e => { lastError = e.message; });
    const link = `${COMPANION_URL}#code=${n}`;
    return { code, link, companionUrl: COMPANION_URL, qr: await QRCode.toDataURL(link, { margin: 1, width: 260 }), expiresInMinutes: 15, online: !!url };
  }
  function removeDevice(id) { setConfig({ ...cfg(), devices: (cfg().devices || []).filter(d => d.id !== id) }); }
  function status() {
    const c = cfg();
    return { enabled: !!c?.enabled, state: c?.enabled ? state : 'off', url, lastError, companionUrl: COMPANION_URL, devices: (c?.devices || []).map(({ tokenHash, ...d }) => d) };
  }

  // ----- endpoints reached through the tunnel (mounted at /c) -----
  function routes(express) {
    const r = express.Router();
    r.use((req, res, next) => {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Headers', 'content-type');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Cache-Control', 'no-store');
      if (req.method === 'OPTIONS') return res.sendStatus(204);
      next();
    });
    r.get('/ping', (req, res) => res.json({ ok: true, app: 'personal-log', ready: !!cfg()?.enabled }));
    // Pairing: the device proves it knows the code; the answer is encrypted with the code.
    r.post('/pair', async (req, res) => {
      const p = pending.get(String(req.body?.pairId || ''));
      if (!p || p.expires < Date.now()) return res.status(404).json({ error: 'This code has expired. Make a new one on your home PC.' });
      pending.delete(String(req.body.pairId));
      const c = cfg();
      const device = { id: e2e.randomId(9), name: p.name, created: new Date().toISOString(), lastSeen: null };
      const token = e2e.randomId(32);
      setConfig({ ...c, devices: [...(c.devices || []), { ...device, tokenHash: e2e.sha256hex(token) }] });
      const bundle = { v: 2, secret: c.secret, deviceId: device.id, token, name: p.name, beacon: c.beacon || DEFAULT_BEACON, url };
      res.json({ blob: await e2e.encryptJson(await e2e.importKey(p.keyRaw), bundle) });
    });
    // Everything else: one encrypted call. { d: deviceId, blob: enc({ token, op, args, ts }) }
    r.post('/rpc', async (req, res) => {
      const c = cfg();
      if (!c?.enabled) return res.status(503).json({ error: 'Companion app is turned off on the home PC' });
      const dev = (c.devices || []).find(d => d.id === req.body?.d);
      if (!dev) return res.status(401).json({ error: 'This device is not connected any more' });
      const key = await e2e.importKey(rpcKeyRaw(c.secret));
      let msg;
      try { msg = await e2e.decryptJson(key, String(req.body.blob || '')); } catch { return res.status(400).json({ error: 'Bad message' }); }
      if (e2e.sha256hex(String(msg.token || '')) !== dev.tokenHash) return res.status(401).json({ error: 'This device is not connected any more' });
      if (Math.abs(Date.now() - Number(msg.ts || 0)) > 24 * 3600e3) return res.status(400).json({ error: 'Check the clock on this device' });
      let out;
      try {
        if (msg.op === 'push') { for (const m of msg.args?.items || []) await applyMessage(m, dev); out = { ok: true, received: (msg.args?.items || []).length }; }
        else if (msg.op === 'snapshot') out = buildSnapshot();
        else if (ops[msg.op]) out = await ops[msg.op](msg.args || {}, dev);
        else return res.status(400).json({ error: 'Unknown request' });
      } catch (e) { log('rpc failed', e.message); return res.status(500).json({ error: 'The home PC could not save this' }); }
      setConfig({ ...cfg(), devices: (cfg().devices || []).map(d => d.id === dev.id ? { ...d, lastSeen: new Date().toISOString() } : d) });
      res.json({ blob: await e2e.encryptJson(key, out) });
    });
    r.use((req, res) => res.status(404).json({ error: 'Not found' }));
    return r;
  }

  return { enable, disable, pair, removeDevice, status, start, stop, routes, announce, get url() { return url; } };
}

module.exports = { createLink, homeTopic, findCloudflared, DEFAULT_BEACON, COMPANION_URL };
