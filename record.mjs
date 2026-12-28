#!/usr/bin/env node
// Records real traffic around the demo's viewpoint, for the replay that build-replay.mjs makes.
//   node record.mjs [minutes] [seconds between requests] [file]
// It asks only adsb.lol, whose data is open (ODbL). Without a key that allows 500 requests a day, shared with
// everything else on your network, so an hour at 12 seconds uses about 300. It won't start unless enough are left. The recording holds tail numbers. Git ignores it.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { lookAround, lookUpRoute } from './plane-window.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const { home } = JSON.parse(fs.readFileSync(path.join(HERE, 'plane-window-settings.example.json'), 'utf8'));
const [minutes, every] = [Number(process.argv[2] || 60), Number(process.argv[3] || 12)];
const { center, stations, main } = lookAround(home);
const stamp = new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-');
const out = process.argv[4] || path.join(HERE, 'recordings', `${main.iata}-${stamp}.jsonl`);
const write = row => fs.appendFileSync(out, JSON.stringify({ at: Date.now(), ...row }) + '\n');
const sleep = ms => new Promise(ok => setTimeout(ok, ms));
const get = async url => {
  const res = await fetch(url, { signal: AbortSignal.timeout(9000), headers: { 'user-agent': 'plane-window (personal project)' } });
  if (!res.ok) throw Object.assign(new Error('HTTP ' + res.status), { status: res.status, reset: Number(res.headers.get('x-ratelimit-reset')) });
  return { body: await res.json(), left: res.headers.get('x-ratelimit-remaining') };
};
const planesUrl = `https://api.adsb.lol/v2/point/${center.lat}/${center.lon}/40`;

// Find out now, not partway through, whether today's requests will last.
const needed = Math.ceil(minutes * 60 / every);
try {
  const { left } = await get(planesUrl);
  if (left != null && Number(left) < needed) { console.error(`Not started: this needs ${needed} requests, and adsb.lol has ${left} left for today.`); process.exit(1); }
  console.log(`Recording ${minutes} minutes, using ${needed} requests of the ${left ?? 'unknown number'} left today.`);
} catch (e) {
  console.error(e.status === 429 ? `Not started: no requests left today. They come back ${e.reset ? 'at ' + new Date(Date.now() + e.reset * 1000).toLocaleTimeString() : 'within a day'}.` : 'Not started: adsb.lol didn\u2019t answer. ' + e.message);
  process.exit(1);
}

const start = Date.now(), end = start + minutes * 6e4, flights = new Set();
let weatherAt = 0, taken = 0, missed = 0, left = '?';
fs.mkdirSync(path.dirname(out), { recursive: true });
write({ home, minutes, every });
for (let next = start; next < end; next += every * 1000) {
  await sleep(next - Date.now());
  if (Date.now() - weatherAt > 6e5) {
    try {
      write({ metar: (await get('https://aviationweather.gov/api/data/metar?ids=' + stations.map(s => s.icao).join(',') + '&format=json')).body });
      weatherAt = Date.now();
    } catch (e) { console.error('No weather:', e.message); weatherAt = Date.now() - 5.4e5; }   // again in a minute
  }
  try {
    const r = await get(planesUrl);
    write({ ac: r.body.ac || [] });
    left = r.left; taken++;
    for (const a of r.body.ac || []) if (a.alt_baro !== 'ground' && /^[A-Z]{3}\d/.test((a.flight || '').trim())) flights.add(a.flight.trim());
  } catch (e) {
    missed++; console.error(new Date().toLocaleTimeString(), 'Missed one:', e.message);
    if (e.status === 429) { console.error('Out of requests, so stopping early.'); break; }
  }
}
// Look the routes up now, while the tables still match today's flights.
for (const cs of flights) { try { write({ cs, route: await lookUpRoute(cs) }); } catch (e) { console.error('No route for', cs, e.message); } await sleep(500); }
console.log(`${taken} snapshots, ${missed} missed, ${flights.size} airline flights, ${left} requests left today.\n${out}`);
process.exit(0);
