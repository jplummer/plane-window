#!/usr/bin/env node
// Builds airports.json, the list of US airports that ships with Plane window.
// You only need to run this to refresh the list: node build-airports.mjs
//
// Airports and runways: OurAirports, public domain, https://ourairports.com/data/
// Altitude corrections: the National Geodetic Survey, https://geodesy.noaa.gov/

import fs from 'node:fs';

const SOURCE = 'https://davidmegginson.github.io/ourairports-data/';
const MIN_RUNWAY_FT = 4000;                         // long enough for airliners and most jets
const FT_PER_DEG = 364567;                          // feet in a degree of latitude

// Just enough CSV reading for these files: quoted fields, doubled quotes, no line breaks inside a field.
function parseCsv(text) {
  const rows = text.split(/\r?\n/).filter(Boolean).map(line =>
    [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map(m => (m[1] ?? m[2] ?? '').replace(/""/g, '"')));
  const names = rows.shift();
  return rows.map(row => Object.fromEntries(names.map((name, i) => [name, row[i] ?? ''])));
}
async function get(url) {
  for (let left = 4; ; ) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(60000), headers: { 'user-agent': 'plane-window (personal project)' } });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.text();
    } catch (e) {
      if (!--left) throw new Error(`${url}: ${e.message}`);
      await new Promise(done => setTimeout(done, 2000));
    }
  }
}

const [airports, runways] = (await Promise.all([get(SOURCE + 'airports.csv'), get(SOURCE + 'runways.csv')])).map(parseCsv);

const runwaysAt = new Map();
for (const r of runways) {
  const [aLat, aLon, bLat, bLon, feet] = [r.le_latitude_deg, r.le_longitude_deg, r.he_latitude_deg, r.he_longitude_deg, r.length_ft].map(v => v === '' ? NaN : Number(v));
  if (r.closed === '1' || ![aLat, aLon, bLat, bLon, feet].every(Number.isFinite)) continue;
  if (!runwaysAt.has(r.airport_ident)) runwaysAt.set(r.airport_ident, []);
  runwaysAt.get(r.airport_ident).push({ aLat, aLon, bLat, bLon, feet });
}

const list = [];
for (const a of airports) {
  const served = a.scheduled_service === 'yes';
  if (a.iso_country !== 'US' || !(['large_airport', 'medium_airport'].includes(a.type) || (a.type === 'small_airport' && served))) continue;
  const strips = runwaysAt.get(a.ident) || [];
  if (!strips.some(r => r.feet >= MIN_RUNWAY_FT) || a.elevation_ft === '') continue;
  const lat = Number(a.latitude_deg), lon = Number(a.longitude_deg), east = FT_PER_DEG * Math.cos(lat * Math.PI / 180);
  list.push({
    iata: a.iata_code || a.local_code || a.ident, icao: a.icao_code || a.ident, city: a.municipality.split('/')[0].trim(),
    lat: Number(lat.toFixed(4)), lon: Number(lon.toFixed(4)), elevFt: Number(a.elevation_ft), geoidFt: null, served,
    // Each runway's two ends, in feet east and north of the airport's center.
    runways: strips.map(r => [(r.aLon - lon) * east, (r.aLat - lat) * FT_PER_DEG, (r.bLon - lon) * east, (r.bLat - lat) * FT_PER_DEG].map(Math.round)),
  });
}

// geoidFt is how many feet to add to a satellite altitude to get height above sea level.
// Asked for several at once, the service has given wrong answers. So ask one at a time, until two replies agree.
async function geoidFt(a, model) {
  const ask = async () => {
    const reply = await get(`https://geodesy.noaa.gov/api/geoid/ght?lat=${a.lat}&lon=${a.lon}${model}`);
    const meters = parseFloat(reply.match(/"geoidHeight":\s*(-?[\d.]+)/)?.[1]);
    return Math.abs(meters) < 100 ? Math.round(-meters * 3.28084) : null;
  };
  let last = await ask();
  for (let tries = 0; tries < 4; tries++) {
    const next = await ask();
    if (next === last) return next;
    last = next;
  }
  throw new Error('the altitude correction keeps changing');
}
for (const a of list) {
  // The current model covers the lower 48. The one before it, number 13, has Alaska and Hawaii.
  try { a.geoidFt = await geoidFt(a, '') ?? await geoidFt(a, '&model=13'); }
  catch (e) { console.error(a.iata, e.message); }
}
const missing = list.filter(a => a.geoidFt == null);
if (missing.length) console.error('No altitude correction for', missing.length, missing.map(a => a.iata).join(' '));

fs.writeFileSync(new URL('airports.json', import.meta.url), '[\n' + list.map(a => JSON.stringify(a)).join(',\n') + '\n]\n');
console.log(`${list.length} airports, ${list.filter(a => a.served).length} with scheduled flights`);
