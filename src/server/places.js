// Offline place lookup over a bundled world city list (GeoNames, CC-BY 4.0).
const fs = require('fs');
const path = require('path');

let rows = null, norm = null;
const countryNames = new Intl.DisplayNames(['en'], { type: 'region' });
const fold = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function load() {
  if (rows) return;
  const file = path.join(__dirname, '..', '..', 'resources', 'cities.json');
  rows = JSON.parse(fs.readFileSync(file, 'utf8'));
  norm = rows.map(r => fold(r[0]));
}
function country(cc) {
  try { return countryNames.of(cc) || cc; } catch { return cc; }
}
function toPlace(r) {
  return { name: r[0], region: r[1], cc: r[2], country: country(r[2]), lat: r[3], lon: r[4], population: r[5] };
}
function search(q, limit = 12) {
  load();
  const parts = fold(String(q || '')).split(',').map(s => s.trim());
  const term = parts[0];
  const hint = parts[1] || '';
  if (!term) return [];
  const starts = [], contains = [];
  for (let i = 0; i < rows.length && starts.length < 200; i++) {
    const n = norm[i];
    if (!n.includes(term)) continue;
    if (hint) {
      const r = rows[i];
      const h = fold(r[1] + ' ' + r[2] + ' ' + country(r[2]));
      if (!h.includes(hint)) continue;
    }
    (n.startsWith(term) ? starts : contains).push(i);
  }
  return [...starts, ...contains].slice(0, limit).map(i => toPlace(rows[i]));
}
function nearest(lat, lon) {
  load();
  let best = -1, bd = Infinity;
  const k = Math.cos(lat * Math.PI / 180);
  for (let i = 0; i < rows.length; i++) {
    const dy = rows[i][3] - lat, dx = (rows[i][4] - lon) * k;
    const d = dy * dy + dx * dx;
    if (d < bd) { bd = d; best = i; }
  }
  if (best < 0) return null;
  return { ...toPlace(rows[best]), distanceKm: Math.round(Math.sqrt(bd) * 111) };
}

// The closest few places (a town can sit right next to a bigger one), nearest first.
function nearby(lat, lon, n = 8) {
  load();
  const k = Math.cos(lat * Math.PI / 180), best = [];
  for (let i = 0; i < rows.length; i++) {
    const dy = rows[i][3] - lat, dx = (rows[i][4] - lon) * k, d = dy * dy + dx * dx;
    if (best.length < n || d < best[best.length - 1][0]) { best.push([d, i]); best.sort((a, b) => a[0] - b[0]); if (best.length > n) best.pop(); }
  }
  return best.map(([d, i]) => ({ ...toPlace(rows[i]), distanceKm: Math.round(Math.sqrt(d) * 111 * 10) / 10 }));
}

module.exports = { search, nearest, nearby, country };
