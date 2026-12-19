// Connects the home PC to the companion app through the encrypted relay.
// The relay only ever holds encrypted blobs; keys stay on the home PC and paired devices.
const e2e = require('./e2e');
const QRCode = require('qrcode');

// The relay address is set in package.json ("relayUrl") when the relay is deployed.
const DEFAULT_RELAY = process.env.PERSONAL_LOG_RELAY || require('../../package.json').relayUrl;

function createRelay({ getConfig, setConfig, applyMessage, buildSnapshot, log = () => {} }) {
  let timer = null, keyObj = null, lastSnapshot = '', busy = false;

  const cfg = () => getConfig();
  async function call(method, path, body, token) {
    const c = cfg();
    const res = await fetch(c.url.replace(/\/$/, '') + path, {
      method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Relay error ${res.status}`);
    return data;
  }
  async function key() { if (!keyObj) keyObj = await e2e.importKey(cfg().key); return keyObj; }

  async function enable(url) {
    const c = {
      url: (url || DEFAULT_RELAY).replace(/\/$/, ''), box: e2e.randomId(18), ownerToken: e2e.randomId(32), key: e2e.randomId(32),
      devices: [], enabled: true, created: new Date().toISOString(),
    };
    setConfig(c); keyObj = null;
    try { await call('POST', `/api/box/${c.box}`, { ownerHash: e2e.sha256hex(c.ownerToken) }); }
    catch (e) { setConfig({ ...c, enabled: false, lastError: e.message }); throw e; }
    start();
    return status();
  }
  async function disable() {
    const c = cfg();
    if (c?.box) { try { await call('POST', `/api/box/${c.box}/wipe`, {}, c.ownerToken); } catch {} }
    stop(); setConfig(null); keyObj = null;
  }
  async function pair(name) {
    const c = cfg();
    if (!c?.enabled) throw new Error('Turn on the companion app first');
    const deviceId = e2e.randomId(12), token = e2e.randomId(32);
    await call('POST', `/api/box/${c.box}/devices`, { id: deviceId, name, hash: e2e.sha256hex(token) }, c.ownerToken);
    const code = e2e.newCode();
    const bundle = { v: 1, relay: c.url, box: c.box, key: c.key, token, deviceId, name };
    const blob = await e2e.encryptJson(await e2e.codeKey(code), bundle);
    await call('PUT', `/api/pair/${await e2e.codeHash(code)}`, { blob });
    setConfig({ ...cfg(), devices: [...(cfg().devices || []), { id: deviceId, name, created: new Date().toISOString() }] });
    const link = `${c.url}/#code=${code.replace('-', '')}`;
    publish(true).catch(() => {});
    return { code, link, qr: await QRCode.toDataURL(link, { margin: 1, width: 260 }), expiresInMinutes: 15 };
  }
  async function removeDevice(id) {
    const c = cfg();
    await call('DELETE', `/api/box/${c.box}/devices/${id}`, null, c.ownerToken).catch(() => {});
    setConfig({ ...cfg(), devices: (cfg().devices || []).filter(d => d.id !== id) });
  }
  async function devices() {
    const c = cfg();
    if (!c?.enabled) return [];
    try { return await call('GET', `/api/box/${c.box}/devices`, null, c.ownerToken); }
    catch { return c.devices || []; }
  }

  // Collect what the phone / work PC sent.
  async function poll() {
    const c = cfg();
    if (!c?.enabled || busy) return 0;
    busy = true;
    try {
      const msgs = await call('GET', `/api/box/${c.box}/inbox`, null, c.ownerToken);
      const done = [];
      for (const m of msgs) {
        try { await applyMessage(await e2e.decryptJson(await key(), m.blob), m.device); done.push(m.id); }
        catch (e) { log('relay message failed', e.message); done.push(m.id); }
      }
      if (done.length) await call('POST', `/api/box/${c.box}/inbox/ack`, { ids: done }, c.ownerToken);
      setConfig({ ...cfg(), lastPoll: new Date().toISOString(), lastError: null });
      if (done.length) await publish(true);
      return done.length;
    } catch (e) {
      setConfig({ ...cfg(), lastError: e.message });
      return 0;
    } finally { busy = false; }
  }
  // Publish an encrypted snapshot so devices can browse recent history online.
  async function publish(force = false) {
    const c = cfg();
    if (!c?.enabled) return;
    const snap = buildSnapshot();
    const fingerprint = JSON.stringify({ ...snap, generatedAt: undefined });
    if (!force && fingerprint === lastSnapshot) return;
    await call('PUT', `/api/box/${c.box}/snapshot`, { blob: await e2e.encryptJson(await key(), snap) }, c.ownerToken);
    lastSnapshot = fingerprint;
  }
  function start() {
    stop();
    if (!cfg()?.enabled) return;
    const tick = () => poll().then(() => publish()).catch(() => {});
    tick();
    timer = setInterval(tick, 20000); timer.unref?.();
  }
  function stop() { if (timer) clearInterval(timer); timer = null; }
  function status() {
    const c = cfg();
    return c ? { enabled: !!c.enabled, url: c.url, devices: c.devices || [], lastPoll: c.lastPoll || null, lastError: c.lastError || null } : { enabled: false, url: DEFAULT_RELAY, devices: [] };
  }
  return { enable, disable, pair, removeDevice, devices, poll, publish, start, stop, status };
}

module.exports = { createRelay, DEFAULT_RELAY };
