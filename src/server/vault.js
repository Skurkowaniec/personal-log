// Key management. The database is encrypted with a random 256-bit master key.
// The master key is stored only in wrapped (encrypted) form, once under a key
// derived from the user's password and once under a printable recovery key.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const SCRYPT = { N: 1 << 15, r: 8, p: 1, maxmem: 128 * 1024 * 1024 };
const B32 = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function derive(secret, salt) {
  return crypto.scryptSync(secret.normalize('NFKC'), salt, 32, SCRYPT);
}
function wrap(key, master) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([c.update(master), c.final()]);
  return { iv: iv.toString('hex'), tag: c.getAuthTag().toString('hex'), ct: ct.toString('hex') };
}
function unwrap(key, w) {
  const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(w.iv, 'hex'));
  d.setAuthTag(Buffer.from(w.tag, 'hex'));
  return Buffer.concat([d.update(Buffer.from(w.ct, 'hex')), d.final()]);
}
function newRecoveryKey() {
  const bytes = crypto.randomBytes(20);
  let s = '';
  for (const b of bytes) s += B32[b % 32];
  return s.match(/.{4}/g).join('-');
}
function normRecovery(k) {
  return String(k || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

class Vault {
  constructor(dataDir) {
    this.file = path.join(dataDir, 'vault.json');
  }
  exists() { return fs.existsSync(this.file); }
  read() { return JSON.parse(fs.readFileSync(this.file, 'utf8')); }
  write(v) {
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(v, null, 2));
    fs.renameSync(tmp, this.file);
  }
  // Returns { master, recoveryKey }
  create(password) {
    const master = crypto.randomBytes(32);
    const recoveryKey = newRecoveryKey();
    const saltPw = crypto.randomBytes(16), saltRk = crypto.randomBytes(16);
    this.write({
      version: 1,
      kdf: { name: 'scrypt', N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p },
      password: { salt: saltPw.toString('hex'), ...wrap(derive(password, saltPw), master) },
      recovery: { salt: saltRk.toString('hex'), ...wrap(derive(normRecovery(recoveryKey), saltRk), master) },
      createdAt: new Date().toISOString(),
    });
    return { master, recoveryKey };
  }
  unlockWithPassword(password) {
    const v = this.read();
    try { return unwrap(derive(password, Buffer.from(v.password.salt, 'hex')), v.password); }
    catch { return null; }
  }
  unlockWithRecovery(recoveryKey) {
    const v = this.read();
    try { return unwrap(derive(normRecovery(recoveryKey), Buffer.from(v.recovery.salt, 'hex')), v.recovery); }
    catch { return null; }
  }
  setPassword(master, newPassword) {
    const v = this.read();
    const salt = crypto.randomBytes(16);
    v.password = { salt: salt.toString('hex'), ...wrap(derive(newPassword, salt), master) };
    this.write(v);
  }
  // Second factor: the TOTP secret is stored encrypted with the master key.
  setTotp(master, secret) {
    const v = this.read();
    v.totp = wrap(master, Buffer.from(secret, 'utf8'));
    this.write(v);
  }
  getTotp(master) {
    const v = this.read();
    if (!v.totp) return null;
    try { return unwrap(master, v.totp).toString('utf8'); } catch { return null; }
  }
  hasTotp() { return !!this.read().totp; }
  clearTotp() { const v = this.read(); delete v.totp; this.write(v); }
  // Security keys (YubiKey etc.): only public keys are stored, so they can be listed before unlocking.
  keys() { return this.read().webauthn || []; }
  addKey(k) { const v = this.read(); v.webauthn = [...(v.webauthn || []), k]; this.write(v); }
  updateKey(id, patch) { const v = this.read(); v.webauthn = (v.webauthn || []).map(k => (k.id === id ? { ...k, ...patch } : k)); this.write(v); }
  removeKey(id) { const v = this.read(); v.webauthn = (v.webauthn || []).filter(k => k.id !== id); this.write(v); }
  newRecovery(master) {
    const v = this.read();
    const recoveryKey = newRecoveryKey();
    const salt = crypto.randomBytes(16);
    v.recovery = { salt: salt.toString('hex'), ...wrap(derive(normRecovery(recoveryKey), salt), master) };
    this.write(v);
    return recoveryKey;
  }
}

module.exports = { Vault };
