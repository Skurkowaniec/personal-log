// Builds resources/cities.json: [name, region, countryCode, lat, lon, population]
// Sources: all-the-cities (GeoNames, CC-BY 4.0) and country-state-city (ODbL) for region names.
const fs = require('fs');
const path = require('path');
const cities = require('all-the-cities');
const { City, State } = require('country-state-city');

const stateName = new Map();
for (const s of State.getAllStates()) stateName.set(s.countryCode + '|' + s.isoCode, s.name);

// Grid index of country-state-city cities by country and 0.5 degree cell
const grid = new Map();
const key = (cc, lat, lon) => `${cc}|${Math.floor(lat * 2)}|${Math.floor(lon * 2)}`;
for (const c of City.getAllCities()) {
  const lat = +c.latitude, lon = +c.longitude;
  const k = key(c.countryCode, lat, lon);
  if (!grid.has(k)) grid.set(k, []);
  grid.get(k).push([lat, lon, stateName.get(c.countryCode + '|' + c.stateCode) || '']);
}
function region(cc, lat, lon) {
  let best = null, bd = Infinity;
  for (let r = 0; r <= 2 && !best; r++) {
    for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) {
      const list = grid.get(`${cc}|${Math.floor(lat * 2) + a}|${Math.floor(lon * 2) + b}`);
      if (!list) continue;
      for (const [y, x, n] of list) {
        const d = (y - lat) ** 2 + (x - lon) ** 2;
        if (d < bd && n) { bd = d; best = n; }
      }
    }
  }
  return best || '';
}
const out = cities.map(c => {
  const [lon, lat] = c.loc.coordinates;
  return [c.name, region(c.country, lat, lon), c.country, +lat.toFixed(4), +lon.toFixed(4), c.population];
});
out.sort((a, b) => b[5] - a[5]);
fs.writeFileSync(path.join(__dirname, '..', 'resources', 'cities.json'), JSON.stringify(out));
console.log('cities:', out.length);
