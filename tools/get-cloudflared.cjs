// Downloads the official cloudflared binary (used for the no-account quick tunnel) into resources/bin.
// Usage: node tools/get-cloudflared.cjs [win32|linux|darwin]
const fs = require('fs'), path = require('path');
const plat = process.argv[2] || process.platform;
const asset = { win32: 'cloudflared-windows-amd64.exe', linux: 'cloudflared-linux-amd64' }[plat];
if (!asset) { console.error('unsupported platform', plat); process.exit(1); }
const out = path.join(__dirname, '..', 'resources', 'bin', plat === 'win32' ? 'cloudflared.exe' : 'cloudflared');
(async () => {
  const res = await fetch(`https://github.com/cloudflare/cloudflared/releases/latest/download/${asset}`);
  if (!res.ok) throw new Error('download failed ' + res.status);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, Buffer.from(await res.arrayBuffer()));
  fs.chmodSync(out, 0o755);
  console.log('saved', out, fs.statSync(out).size, 'bytes');
})().catch(e => { console.error(e.message); process.exit(1); });
