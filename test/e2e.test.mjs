// The companion (browser) and home PC (Node) must agree on the encryption format.
import { test } from 'node:test';
import assert from 'node:assert';
import { createRequire } from 'node:module';
import * as c from '../companion/src/e2e.js';
const s = createRequire(import.meta.url)('../src/server/e2e.js');

test('messages encrypted on the phone decrypt on the home PC and back', async () => {
  const raw = s.randomId(32);
  const blob = await c.encryptJson(await c.importKey(raw), { kind: 'entry', item: { body: 'Zażółć ☕' } });
  assert.deepEqual(await s.decryptJson(await s.importKey(raw), blob), { kind: 'entry', item: { body: 'Zażółć ☕' } });
  const back = await s.encryptJson(await s.importKey(raw), { ok: 1 });
  assert.deepEqual(await c.decryptJson(await c.importKey(raw), back), { ok: 1 });
});
test('pairing code derivation matches, with forgiving input', async () => {
  const code = s.newCode();
  assert.match(code, /^[0-9A-Z]{5}-[0-9A-Z]{5}$/);
  assert.equal(await c.codeHash(code.toLowerCase().replace('-', ' ')), await s.codeHash(code));
  const blob = await s.encryptJson(await s.codeKey(code), { box: 'x' });
  assert.deepEqual(await c.decryptJson(await c.codeKey(code), blob), { box: 'x' });
});
