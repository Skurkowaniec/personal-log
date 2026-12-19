// Same format as companion/src/e2e.js, for the home PC (Node/Electron WebCrypto).
const { webcrypto: wc } = require('crypto');
const enc = new TextEncoder(), dec = new TextDecoder();
const b64u = buf => Buffer.from(buf).toString('base64url');
const unb64u = s => new Uint8Array(Buffer.from(s, 'base64url'));
const randomId = (n = 16) => b64u(wc.getRandomValues(new Uint8Array(n)));
const importKey = raw => wc.subtle.importKey('raw', typeof raw === 'string' ? unb64u(raw) : raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
async function encryptJson(key, obj) {
  const iv = wc.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await wc.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(obj))));
  return Buffer.concat([iv, ct]).toString('base64url');
}
async function decryptJson(key, blob) {
  const raw = unb64u(blob);
  return JSON.parse(dec.decode(await wc.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12) }, key, raw.slice(12))));
}
const CODE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTUVWXYZ'.replace(/[IL O]/g, ''); // no I, L, O
const normCode = c => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
function newCode() {
  const bytes = wc.getRandomValues(new Uint8Array(10));
  const s = [...bytes].map(b => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
  return s.slice(0, 5) + '-' + s.slice(5);
}
async function codeHash(code) {
  const d = await wc.subtle.digest('SHA-256', enc.encode('pl-pair:' + normCode(code)));
  return Buffer.from(d).toString('hex').slice(0, 48);
}
async function codeKey(code) {
  const base = await wc.subtle.importKey('raw', enc.encode(normCode(code)), 'PBKDF2', false, ['deriveKey']);
  return wc.subtle.deriveKey({ name: 'PBKDF2', salt: enc.encode('personal-log-pair-v1'), iterations: 200000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
const sha256hex = s => require('crypto').createHash('sha256').update(s).digest('hex');
module.exports = { b64u, unb64u, randomId, importKey, encryptJson, decryptJson, newCode, normCode, codeHash, codeKey, sha256hex };
