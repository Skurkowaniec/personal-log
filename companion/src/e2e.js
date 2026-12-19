// End-to-end encryption shared by the companion and the home PC (same format in src/server/e2e.js).
// blob = base64url( iv[12] | AES-256-GCM ciphertext+tag )
const enc = new TextEncoder(), dec = new TextDecoder();
export const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
export const randomId = (n = 16) => b64u(crypto.getRandomValues(new Uint8Array(n)));
export async function importKey(raw) { return crypto.subtle.importKey('raw', typeof raw === 'string' ? unb64u(raw) : raw, 'AES-GCM', false, ['encrypt', 'decrypt']); }
export async function encryptJson(key, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(obj))));
  const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12);
  return chunkedB64u(out);
}
export async function decryptJson(key, blob) {
  const raw = unb64u(blob);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12) }, key, raw.slice(12));
  return JSON.parse(dec.decode(pt));
}
function chunkedB64u(bytes) {
  let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
// Pairing codes: 10 characters, shown as XXXXX-XXXXX. Key and lookup id are derived from the code.
export const normCode = c => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
export async function codeHash(code) {
  const d = await crypto.subtle.digest('SHA-256', enc.encode('pl-pair:' + normCode(code)));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 48);
}
export async function codeKey(code) {
  const base = await crypto.subtle.importKey('raw', enc.encode(normCode(code)), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: enc.encode('personal-log-pair-v1'), iterations: 200000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
