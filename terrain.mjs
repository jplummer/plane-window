// Works out the hills you'd see from a spot, using public elevation maps.
// Bare ground only: it knows nothing about trees or buildings.
//
// The skyline is as personal as an address, so the result is saved in an untracked file.

import fs from 'node:fs';
import zlib from 'node:zlib';

const rad = d => d * Math.PI / 180;
const FT_PER_NM = 6076.12, NM_PER_MI = 1 / 1.15078;
const STEP = 0.25;                                  // degrees between points on the skyline
export const BANDS = [[0.1, 3], [3, 12], [12, 60]]; // miles: near, middle, far
const TILES = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium';

// Just enough PNG reading for 8-bit RGB tiles.
export function decodePng(buf) {
  let at = 8, w = 0, h = 0, bpp = 3; const parts = [];
  while (at < buf.length) {
    const len = buf.readUInt32BE(at), kind = buf.toString('latin1', at + 4, at + 8), d = buf.subarray(at + 8, at + 8 + len);
    if (kind === 'IHDR') {
      w = d.readUInt32BE(0); h = d.readUInt32BE(4);
      if (d[8] !== 8 || ![2, 6].includes(d[9]) || d[12]) throw new Error('unexpected tile format');
      bpp = d[9] === 6 ? 4 : 3;
    } else if (kind === 'IDAT') parts.push(d);
    at += len + 12;
  }
  const raw = zlib.inflateSync(Buffer.concat(parts)), row = w * bpp, out = Buffer.alloc(row * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (row + 1)];
    for (let x = 0; x < row; x++) {
      const v = raw[y * (row + 1) + 1 + x], o = y * row + x;
      const a = x >= bpp ? out[o - bpp] : 0, b = y ? out[o - row] : 0, c = x >= bpp && y ? out[o - row - bpp] : 0;
      let p = 0;
      if (f === 1) p = a; else if (f === 2) p = b; else if (f === 3) p = (a + b) >> 1;
      else if (f === 4) { const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c); p = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      out[o] = v + p;
    }
  }
  return { w, feet: (x, y) => { const o = (y * w + x) * bpp; return (out[o] * 256 + out[o + 1] + out[o + 2] / 256 - 32768) * 3.28084; } };
}

const pixel = (lat, lon, z) => {
  const n = 256 * 2 ** z, s = Math.sin(rad(lat));
  return [(lon + 180) / 360 * n, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n];
};
const ahead = (home, az, nm) => {
  const d = nm / 3440.065, p = rad(home.lat), a = rad(az);
  const lat = Math.asin(Math.sin(p) * Math.cos(d) + Math.cos(p) * Math.sin(d) * Math.cos(a));
  return [lat * 180 / Math.PI, home.lon + Math.atan2(Math.sin(a) * Math.sin(d) * Math.cos(p), Math.cos(d) - Math.sin(p) * Math.sin(lat)) * 180 / Math.PI];
};

// One dropped tile would lose the whole skyline, so give each a few tries.
async function getTile(name) {
  for (let left = 3; ; ) {
    try {
      const res = await fetch(`${TILES}/${name}.png`, { signal: AbortSignal.timeout(20000) });
      if (!res.ok) throw new Error('elevation map: HTTP ' + res.status);
      return decodePng(Buffer.from(await res.arrayBuffer()));
    } catch (e) {
      if (!--left) throw e;
      await new Promise(done => setTimeout(done, 1500));
    }
  }
}

export async function buildSkyline(home) {
  const samples = [], need = new Set(), dists = [];
  for (let mi = BANDS[0][0]; mi < 60; mi *= 1.012) dists.push(mi);
  for (let i = 0; i < 360 / STEP; i++) for (const mi of dists) {
    const z = mi < 6 ? 12 : mi < 20 ? 11 : 9;
    const [x, y] = pixel(...ahead(home, i * STEP, mi * NM_PER_MI), z);
    const tile = `${z}/${x >> 8}/${y >> 8}`;
    need.add(tile); samples.push([i, mi, tile, x & 255, y & 255]);
  }
  const tiles = new Map(), queue = [...need];
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let t; (t = queue.pop());) tiles.set(t, await getTile(t));
  }));
  const bands = BANDS.map(() => new Array(360 / STEP).fill(-9));
  for (const [i, mi, t, x, y] of samples) {
    const nm = mi * NM_PER_MI, up = tiles.get(t).feet(x, y) - home.elevFt - 0.7585 * nm * nm;
    const deg = Math.atan2(up, nm * FT_PER_NM) * 180 / Math.PI, b = BANDS.findIndex(([lo, hi]) => mi >= lo && mi < hi);
    if (deg > bands[b][i]) bands[b][i] = Math.round(deg * 100) / 100;
  }
  return { home, step: STEP, bands };
}

// How high the ground is at a spot, in feet above sea level.
export async function groundFt(spot) {
  const z = 14, [x, y] = pixel(spot.lat, spot.lon, z);
  return Math.round((await getTile(`${z}/${x >> 8}/${y >> 8}`)).feet(x & 255, y & 255));
}

export function savedSkyline({ lat, lon }, file) {
  try { const s = JSON.parse(fs.readFileSync(file, 'utf8')); return s.home.lat === lat && s.home.lon === lon ? s : null; } catch { return null; }
}

// Reads the saved skyline, or builds it if there isn't one for this location.
export async function skyline(home, file) {
  try { const s = JSON.parse(fs.readFileSync(file, 'utf8')); if (JSON.stringify(s.home) === JSON.stringify(home) && s.step === STEP) return s; } catch {}
  const s = await buildSkyline(home);
  fs.writeFileSync(file, JSON.stringify(s) + '\n');
  return s;
}

// How high the hills stand between you and a plane `miles` away, in degrees.
export function hillsBefore(s, az, miles) {
  if (!s) return -9;
  const i = Math.round(az / s.step) % (360 / s.step);
  // Only count bands that end before the plane, since part of the plane's own band may lie beyond it.
  return Math.max(-9, ...s.bands.map((heights, b) => BANDS[b][1] <= miles ? heights[i] : -9));
}
