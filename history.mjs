#!/usr/bin/env node
// Fills in the day before a recording, so a replay's count for the day starts where a real one would.
//   node history.mjs recordings/SLC-….jsonl <weather.json> <v….tar.aa> <v….tar.ab>
// The .tar files are adsb.lol's history for one UTC day (ODbL): https://github.com/adsblol/globe_history_2026/releases
// The weather is aviationweather.gov's answer for the same stations, with &hours= far enough back.
// Writes a file beside the recording, ending in -before.jsonl. It holds tail numbers. Git ignores it.
import fs from 'node:fs';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { lookAround, distNm } from './plane-window.mjs';

// One plane's day, as a list of the feed's kind of entries, for the points near the viewpoint.
// https://github.com/wiedehopf/readsb/blob/dev/README-json.md#trace-jsons
export function pointsNear(trace, center, from, to) {
  const points = [];
  let known = {};
  for (const [after, lat, lon, alt, gs, track, flags, rate, details, type, geom] of trace.trace) {
    if (details) known = { flight: details.flight ?? known.flight, category: details.category ?? known.category };
    const at = (trace.timestamp + after) * 1000;
    if (at < from || at > to || distNm({ lat, lon }, center) > 40) continue;
    points.push({ at, a: { hex: trace.icao, type, flight: known.flight, r: trace.r, t: trace.t, desc: trace.desc, category: known.category, lat, lon,
      alt_baro: flags & 8 ? undefined : alt ?? undefined, alt_geom: geom ?? (flags & 8 ? alt : undefined) ?? undefined, gs: gs ?? undefined, track: track ?? undefined, baro_rate: rate ?? undefined } });
  }
  return points;
}
// Where a plane was at a moment. The history keeps fewer points than the live feed sends, so fill in between them.
export function placeAt(points, i, at, longest = 90000) {
  const p = points[i], q = points[i + 1];
  if (q && q.at - p.at <= longest && p.a.alt_baro !== 'ground' && q.a.alt_baro !== 'ground') {
    const k = (at - p.at) / (q.at - p.at), mix = f => p.a[f] == null || q.a[f] == null ? p.a[f] : p.a[f] + (q.a[f] - p.a[f]) * k;
    return { ...p.a, lat: mix('lat'), lon: mix('lon'), alt_baro: mix('alt_baro'), alt_geom: mix('alt_geom') };
  }
  return at - p.at <= 60000 ? { ...p.a, seen_pos: (at - p.at) / 1000 } : null;
}
export function snapshots(planes, from, to, every) {
  const rows = [], next = planes.map(() => 0);
  for (let at = from; at < to; at += every) {
    const ac = [];
    planes.forEach((points, n) => {
      while (next[n] + 1 < points.length && points[next[n] + 1].at <= at) next[n]++;
      if (points[next[n]].at > at) return;
      const a = placeAt(points, next[n], at);
      if (a) ac.push(a);
    });
    rows.push({ at, ac });
  }
  return rows;
}

if (!isMainThread && workerData?.files) {
  const { parts, files, center, from, to } = workerData, open = parts.map(p => ({ ...p, fd: fs.openSync(p.file) }));
  const planes = [];
  for (const f of files) {
    const body = readAt(open, f.start, f.size), text = body[0] === 0x1f && body[1] === 0x8b ? zlib.gunzipSync(body) : body;
    const points = pointsNear(JSON.parse(text), center, from, to);
    if (points.length) planes.push(points);
  }
  parentPort.postMessage(planes);
} else if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) await main();

// The day comes as one .tar cut into parts, so a read can cross from one part into the next.
function readAt(parts, start, size) {
  const out = Buffer.alloc(size);
  for (const p of parts) {
    const a = Math.max(start, p.start), b = Math.min(start + size, p.start + p.size);
    if (a < b) fs.readSync(p.fd, out, a - start, b - a, a - p.start);
  }
  return out;
}
async function main() {
  const [file, weatherFile, ...tars] = process.argv.slice(2);
  if (!tars.length) { console.error('Try: node history.mjs recordings/….jsonl weather.json ….tar.aa ….tar.ab'); process.exit(1); }
  const [{ at: to, home, every }] = fs.readFileSync(file, 'utf8').split('\n', 1).map(l => JSON.parse(l));
  const { center } = lookAround(home), zone = 'America/Denver';
  const clock = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(to);
  const [h, m, s] = ['hour', 'minute', 'second'].map(t => Number(clock.find(p => p.type === t).value));
  const from = to - (h * 3600 + m * 60 + s) * 1000 - to % 1000;      // midnight there

  let end = 0;
  const parts = tars.map(t => { const p = { file: t, start: end, size: fs.statSync(t).size }; end += p.size; return p; });
  const open = parts.map(p => ({ ...p, fd: fs.openSync(p.file) })), files = [];
  for (let at = 0, long = null; at + 512 <= end;) {
    const head = readAt(open, at, 512), text = (a, b) => head.toString('latin1', a, b).replace(/\0.*$/s, '');
    if (!head[0]) break;
    const size = parseInt(text(124, 136), 8) || 0, kind = text(156, 157), name = long ?? text(0, 100);
    long = kind === 'L' ? readAt(open, at + 512, size).toString().replace(/\0.*$/s, '') : null;
    if (/trace_full_.*\.json/.test(name) && kind !== 'L') files.push({ start: at + 512, size });
    at += 512 + Math.ceil(size / 512) * 512;
  }
  console.log(`${files.length} planes in the day's history`);
  const COUNT = 6, planes = (await Promise.all(Array.from({ length: COUNT }, (_, n) => new Promise((ok, no) =>
    new Worker(fileURLToPath(import.meta.url), { workerData: { parts, files: files.filter((_, i) => i % COUNT === n), center, from, to } }).once('message', ok).once('error', no))))).flat();

  const reports = JSON.parse(fs.readFileSync(weatherFile, 'utf8')).map(r => ({ ...r, at: r.obsTime * 1000 })).sort((a, b) => a.at - b.at);
  const rows = snapshots(planes, from, to, every * 1000), latest = {};
  for (const r of reports) {
    if (r.at >= to) break;
    latest[r.icaoId] = r;
    if (reports.find(q => q.at > r.at)?.at !== r.at) rows.push({ at: Math.max(from, r.at), metar: Object.values(latest) });
  }
  rows.sort((a, b) => a.at - b.at || !a.metar - !b.metar);
  const out = file.replace(/\.jsonl$/, '-before.jsonl');
  fs.writeFileSync(out, rows.map(r => JSON.stringify(r)).join('\n') + '\n');
  const last = planes.reduce((t, points) => Math.max(t, points.at(-1).at), 0);
  console.log(`${planes.length} planes came near, from ${new Date(from).toISOString()} to ${new Date(last).toISOString()}\n${out}`);
  process.exit(0);
}
