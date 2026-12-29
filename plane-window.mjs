#!/usr/bin/env node
// Plane window: names the planes you can see out of one particular window.
//
//   node plane-window.mjs          live planes
//   node plane-window.mjs --demo   made-up planes, for checking the display
//   npm run dev                    live planes, restarting when the code changes
//
// Then open the address it prints on any device on the same network.
// Needs Node 18 or newer. No packages to install.
//
// The first time, it opens a setup page that takes your location from a photo and your direction from a tap on a map.
// All the files below reveal where you live. Git ignores them; keep it that way.
//
//   plane-window-settings.json   your location, plus the window direction and width
//   plane-window-skyline*.json   the hills around you, worked out on the first run by terrain.mjs
//   plane-window-log.csv         a row when a plane enters the window, another when it should be easy to see, and one for each
//                                plane that flies over

import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { skyline, savedSkyline, groundFt, hillsBefore } from './terrain.mjs';
import { SETUP_PAGE } from './setup.mjs';
import { fetchLandmarks, boxAround, standouts } from './landmarks.mjs';

const PORT = Number(process.env.PORT || 8765);
const RADIUS_NM = 40;
const MAP_MILES = 46;       // how far out the map goes
const DEMO = process.argv.includes('--demo');
const HERE = path.dirname(fileURLToPath(import.meta.url));
const SETTINGS_FILE = path.join(HERE, 'plane-window-settings.json');
const EXAMPLE_FILE = path.join(HERE, 'plane-window-settings.example.json');
// US airports with a runway long enough for jets. build-airports.mjs makes it.
const AIRPORTS = JSON.parse(fs.readFileSync(path.join(HERE, 'airports.json'), 'utf8'));
const LOG_FILE = path.join(HERE, DEMO ? 'plane-window-demo-log.csv' : 'plane-window-log.csv');

// ---------- your location ----------
const readSettings = file => {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (e) {
    if (e.code === 'ENOENT') return {};
    console.error(`Could not read ${path.basename(file)}: ${e.message}`); process.exit(1);
  }
};
let saved = readSettings(SETTINGS_FILE);
let hasHome = [saved.home?.lat, saved.home?.lon].every(Number.isFinite);
// The demo never uses your location, so its screenshots are safe to share. It runs from the viewpoint in the example file.
const base = DEMO || !hasHome ? readSettings(EXAMPLE_FILE) : saved;
// ---------- geometry ----------
const rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;
const FT_PER_NM = 6076.12;
export const angleDiff = (a, b) => ((a - b + 540) % 360) - 180;
export function distNm(a, b) {
  const s = Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 2 * 3440.065 * Math.asin(Math.sqrt(s));
}
export function bearing(a, b) {
  const y = Math.sin(rad(b.lon - a.lon)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) -
    Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lon - a.lon));
  return (deg(Math.atan2(y, x)) + 360) % 360;
}
export function elevation(home, pos, mslFt) {
  const nm = distNm(home, pos);
  const drop = 0.7585 * nm * nm;           // curvature less normal refraction, feet
  return deg(Math.atan2(mslFt - home.elevFt - drop, nm * FT_PER_NM));
}
function sunAltitude(date, lat, lon) {
  const n = date / 864e5 + 2440587.5 - 2451545;
  const g = rad(357.529 + 0.98560028 * n);
  const l = rad(280.459 + 0.98564736 * n + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g));
  const e = rad(23.439);
  const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l));
  const dec = Math.asin(Math.sin(e) * Math.sin(l));
  const lst = rad((18.697374558 + 24.06570982441908 * n) * 15 + lon);
  return deg(Math.asin(Math.sin(rad(lat)) * Math.sin(dec) + Math.cos(rad(lat)) * Math.cos(dec) * Math.cos(lst - ra)));
}

// ---------- what's around you ----------
// Everything else follows from where you are: the airports, the weather station, and where to search for planes.
export function lookAround(home) {
  const all = AIRPORTS.map(a => ({ ...a, miles: distNm(home, a) * 1.15078, az: bearing(home, a) })).sort((a, b) => a.miles - b.miles);
  const near = all.filter(a => a.miles <= MAP_MILES);
  const main = near.find(a => a.served) ?? near[0] ?? null;
  // Your own airport goes by its code. The rest go by city, unless two share one.
  for (const a of near) a.label = a === main || near.some(b => b !== a && b.city === a.city) ? a.iata : a.city;
  // The feeds never receive your location. They get the airport's, or a point rounded to a quarter of a degree.
  const round = d => Math.round(d * 4) / 4;
  const center = main?.miles <= 25 ? { lat: main.lat, lon: main.lon } : { lat: round(home.lat), lon: round(home.lon) };
  // Not every airport reports the weather, so ask for a few and use the nearest that answers.
  return { near, main, center, stations: all.slice(0, 5), geoidFt: all.find(a => a.geoidFt != null).geoidFt };
}
let HOME, AROUND, elevKnown;
function settle(home) {
  HOME = { ...home };
  AROUND = lookAround(HOME);
  elevKnown = Number.isFinite(HOME.elevFt);
  if (!elevKnown) HOME.elevFt = AROUND.stations[0].elevFt;     // close enough until the maps arrive
}
settle(base.home);
const groundLevel = () => AROUND.main?.elevFt ?? HOME.elevFt;

let hills = null;           // null until the maps arrive; the page works without them, and adds them when they do
async function loadHills() {
  const file = path.join(HERE, DEMO ? 'plane-window-skyline-demo.json' : 'plane-window-skyline.json');
  const home = HOME;          // if you move while the maps are loading, drop these
  try {
    if (!elevKnown) home.elevFt = savedSkyline(home, file)?.home.elevFt ?? await groundFt(home);
    const found = await skyline(home, file);
    if (home === HOME) hills = found;
  } catch (e) {
    console.error('No hills yet, trying again in a minute:', e.message);
    setTimeout(() => { if (home === HOME) loadHills(); }, 6e4);
  }
}

// ---------- naming ----------
const TYPES = { E75L: 'Embraer E175', E75S: 'Embraer E175', E170: 'Embraer E170', CRJ2: 'CRJ200', CRJ7: 'CRJ700', CRJ9: 'CRJ900',
  B737: 'Boeing 737-700', B738: 'Boeing 737-800', B739: 'Boeing 737-900', B38M: 'Boeing 737 MAX 8', B39M: 'Boeing 737 MAX 9',
  A319: 'Airbus A319', A320: 'Airbus A320', A321: 'Airbus A321', A20N: 'Airbus A320neo', A21N: 'Airbus A321neo', A19N: 'Airbus A319neo',
  BCS1: 'Airbus A220-100', BCS3: 'Airbus A220-300', DH8D: 'Dash 8 Q400', AT72: 'ATR 72', C172: 'Cessna 172', C152: 'Cessna 152',
  C182: 'Cessna 182', C208: 'Cessna Caravan', P28A: 'Piper Cherokee', PA44: 'Piper Seminole', SR22: 'Cirrus SR22', SR20: 'Cirrus SR20',
  BE36: 'Beechcraft Bonanza', PC12: 'Pilatus PC-12', B763: 'Boeing 767-300', B752: 'Boeing 757-200', CL35: 'Challenger 350',
  A332: 'Airbus A330-200', A333: 'Airbus A330-300', AT75: 'ATR 72', BE20: 'King Air 200', BE30: 'King Air 300', BE40: 'Beechjet 400',
  C150: 'Cessna 150', C72R: 'Cessna Cutlass RG', C82T: 'Cessna Turbo Skylane RG', T210: 'Cessna Turbo Centurion', C421: 'Cessna 421', COL4: 'Cessna 400',
  C25C: 'Citation CJ4', C560: 'Citation Ultra', C680: 'Citation Sovereign', C68A: 'Citation Latitude', C700: 'Citation Longitude',
  CL60: 'Challenger 600', E35L: 'Embraer Legacy', E545: 'Embraer Praetor 500', E550: 'Embraer Praetor 600', F2TH: 'Falcon 2000', GALX: 'Gulfstream G200',
  GLF4: 'Gulfstream IV', GLF5: 'Gulfstream V', GLF6: 'Gulfstream G650', PC24: 'Pilatus PC-24', PRM1: 'Premier I', SF50: 'Cirrus Vision Jet',
  S22T: 'Cirrus SR22T', DA40: 'Diamond DA40', DV20: 'Diamond DA20', M20P: 'Mooney M20', PA22: 'Piper PA-22', PA46: 'Piper PA-46', TBM7: 'TBM 700',
  CC19: 'CubCrafters XCub', CRUZ: 'PS-28 Cruiser', ECHO: 'Tecnam Echo', RS20: 'Rans Raven', SVNH: 'Savannah',
  EC35: 'Airbus EC135 helicopter', EC30: 'Airbus EC130 helicopter', EC45: 'Airbus EC145 helicopter', AS50: 'AStar helicopter', A109: 'AW109 helicopter',
  B407: 'Bell 407 helicopter', R22: 'Robinson R22 helicopter', R44: 'Robinson R44 helicopter', H60: 'Black Hawk helicopter', H64: 'Apache helicopter' };
const title = s => s.toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase());
export const typeName = a => TYPES[a.t] || (a.desc ? title(a.desc) : a.t) || (a.category === 'A7' ? 'Helicopter' : a.category === 'A1' ? 'Small plane' : 'Unknown type');
const isLight = a => a.category === 'A1' || /^(C1[0-9]{2}|P28|PA\d|SR2|DA\d|DV20|BE3)/.test(a.t || '');
// Which drawing to use. Codes are the ICAO type designators the feeds send.
export function kindOf(a) {
  const t = a.t || '';
  if (a.category === 'A7' || /helicopter/i.test(TYPES[t] || a.desc || '')) return 'heli';
  if (/^(B74|A38|A34|C17$|C5M|B52)/.test(t)) return 'quad';
  if (/^(B7[678]|A3[035]|MD11|DC10|IL9|K35|KC)/.test(t)) return 'wide';
  if (/^(DH8|AT[4-7]|C208|PC12|PC6|BE20|BE9|B190|B350|BE30|SW[34]|TBM|C130|C30J|P46T|E120|SF34)/.test(t)) return 'turboprop';
  if (/^(CRJ|CL[36]|GL[EF5-7]|GLEX|GA[4-8]C|LJ|C25|C5[0-9]|C6[58]|C7[05]|E13|E14|E35L|E5[045]|FA|F2TH|F900|H25|PC24|BE40|HDJT|EA50|GALX|PRM1|SF50|MD8|MD9|B71)/.test(t)) return 'rearjet';
  if (isLight(a)) return 'light';
  return a.category === 'A2' && !isAirline(a.flight) ? 'rearjet' : 'jet';
}
// About how long it is, in feet, so that big planes are drawn bigger.
const LENGTHS = { quad: 232, wide: 200, jet: 125, rearjet: 65, turboprop: 55, light: 28, heli: 40 };
export function lengthOf(a) {
  const t = a.t || '';
  if (/^(E17|E75|CRJ)/.test(t)) return 104;
  if (/^(B39M|B739|A321|A21N|B75)/.test(t)) return 145;
  if (/^(DH8D|AT7)/.test(t)) return 100;
  if (/^(PRM1|SF50)/.test(t)) return 40;
  return LENGTHS[kindOf(a)];
}
// How wide to draw a plane in the window, in pixels. Slant is the straight line from you to the plane, in miles.
// Drawn truly to scale, most would be specks, so this uses the square root: four times as far looks half the size.
export function drawnSize(length, slant) {
  return Math.round(Math.min(68, Math.max(15, 8.5 * Math.sqrt(length / Math.max(slant, 0.1)))));
}
const isAirline = cs => /^[A-Z]{3}\d/.test(cs || '');
const SHORT = { 'United Parcel Service': 'UPS', 'FedEx Express': 'FedEx', 'Jetall Holdings': 'Jetall' };
export const shortAirline = n => SHORT[n] || n.replace(/ (Air Lines|Airlines|Airways|Air)$/i, m => /^ air$/i.test(m) ? m : '');

// ---------- working out what a plane is doing ----------
const memory = new Map();   // hex -> { phase, airport, seen, inWindow }
// The plane as one airport sees it.
export const viewFrom = (p, airport) => ({ ...p, airport, airportNm: distNm(p, airport), agl: p.msl - airport.elevFt,
  closing: p.gs * Math.cos(rad(p.track - bearing(p, airport))) });

export function phaseOf(p, prev) {
  // Training flights circle the airport, so climbing or descending there says little about intent.
  if (p.light && p.airportNm < 4) return 'nearby';
  // Low and far out means it's using some other airport.
  const ours = p.agl > (p.airportNm - 6) * 100;
  if (ours && p.vr > 250 && p.agl < p.airportNm * 900 + 2500 && p.agl < 15000 && (p.closing < 0 || p.airportNm < 3)) return 'departing';
  if (ours && p.vr < -150 && p.agl < p.airportNm * 500 + 2500 && p.closing > 0.2 * p.gs) return 'arriving';
  // A plane on downwind or levelled off is still doing whatever it was doing a minute ago.
  if (prev === 'arriving' && p.vr < 300 && p.airportNm < 25) return 'arriving';
  if (prev === 'departing' && p.vr > -300 && p.airportNm < 40) return 'departing';
  return p.agl > 15000 ? 'passing' : 'nearby';
}

// Is it lined up with one of this airport's runways, at about the right height to land? Returns how far off
// the centerline it is, in nautical miles, or null if it isn't lined up.
export function offCenterline(p, airport) {
  const x = Math.sin(rad(bearing(airport, p))) * distNm(airport, p), y = Math.cos(rad(bearing(airport, p))) * distNm(airport, p);
  const agl = p.msl - airport.elevFt;
  let best = null;
  for (const [ax, ay, bx, by] of airport.runways) for (const [tx, ty, ex, ey] of [[ax, ay, bx, by], [bx, by, ax, ay]]) {
    const course = Math.atan2(ex - tx, ey - ty), dx = x - tx / FT_PER_NM, dy = y - ty / FT_PER_NM;
    const back = -(dx * Math.sin(course) + dy * Math.cos(course)), aside = Math.abs(dx * Math.cos(course) - dy * Math.sin(course));
    if (back < 0 || back > 12 || aside > 0.25 + 0.04 * back || Math.abs(angleDiff(p.track, deg(course))) > 12) continue;
    if (agl > back * 420 + 500 || agl < back * 200 - 400) continue;       // a normal descent is about 320 feet a mile
    if (best == null || aside < best) best = aside;
  }
  return best;
}

// Route tables are keyed by flight number and go stale. Only show a route the plane's own movement supports.
const touches = (leg, airports) => airports.some(a => a.icao === leg.origin.icao || a.icao === leg.destination.icao);
export function checkRoute(r, p, phase, airports = AROUND.near) {
  if (!r) return null;
  const from = r.origin, to = r.destination;
  if (phase === 'arriving') return to.icao === p.airport.icao ? r : null;
  if (phase === 'departing') return from.icao === p.airport.icao ? r : null;
  if (p.agl < 10000 && p.airportNm < 15 && !touches(r, airports)) return null;
  const whole = distNm(from, to);
  if (whole < 1 || (distNm(from, p) + distNm(p, to)) / whole > 1.2) return null;
  return Math.cos(rad(p.track - bearing(p, to))) > 0.3 ? r : null;
}
// One flight number can cover several legs, like New York to Chicago to Eugene. Find the one this plane is flying.
export const currentLeg = (legs, p, phase, airports) => legs.find(leg => checkRoute(leg, p, phase, airports)) ?? null;

// Which airport is it using, if any? Where airports crowd together, a plane landing at one looks like it's landing
// at the next, so this goes from the surest evidence to the weakest, and says neither when it can't tell.
export function workOut(p, prev, legs, airports = AROUND.near) {
  let views = airports.map(a => viewFrom(p, a)).sort((a, b) => a.airportNm - b.airportNm);
  const nearest = views[0], here = nearest ?? p;
  if (p.light && nearest?.airportNm < 4) views = [nearest];
  const fits = views.map(v => ({ ...v, phase: phaseOf(v, prev?.airport === v.airport.icao ? prev.phase : null) }))
    .filter(v => v.phase === 'arriving' || v.phase === 'departing');
  const using = (v, phase = v.phase) => ({ phase, airport: v.airport, airportNm: v.airportNm, route: currentLeg(legs, v, phase, airports) });
  const neither = route => ({ phase: p.agl > 15000 ? 'passing' : 'nearby', airport: null, airportNm: nearest?.airportNm ?? null, route });

  const [final] = fits.filter(v => v.phase === 'arriving' && offCenterline(v, v.airport) != null)
    .sort((a, b) => offCenterline(a, a.airport) - offCenterline(b, b.airport));
  if (final?.airportNm < 6) return using(final);
  const listed = fits.find(v => currentLeg(legs, v, v.phase, airports));
  if (listed) return using(listed);
  // Planes turn every which way near an airport. Climbing or descending close in, on a route that uses it, settles it.
  const climbing = p.vr > 250, sinking = p.vr < -150;
  for (const v of views) {
    if (v.agl < (v.airportNm - 6) * 100) continue;
    const into = currentLeg(legs, v, 'arriving', airports), outOf = currentLeg(legs, v, 'departing', airports);
    if (outOf && climbing && v.agl < 15000 && v.airportNm < 40) return using(v, 'departing');
    if (into && v.airportNm < 25 && (sinking ? v.agl < 10000 : !climbing && !outOf && v.agl < 5000)) return using(v, 'arriving');
  }
  // Still high or level, but headed for an airport it's listed as flying to.
  const inbound = !fits.some(v => v.phase === 'departing') && p.agl < 25000 &&
    views.find(v => v.closing > 0.5 * p.gs && currentLeg(legs, v, 'arriving', airports));
  if (inbound) return using(inbound, 'arriving');
  if (final) return using(final);
  // Listed for airports that aren't here, and moving to match.
  if (!legs.some(leg => touches(leg, airports))) {
    const elsewhere = currentLeg(legs, here, 'passing', airports);
    if (elsewhere) return neither(elsewhere);
  }
  // No route to go by. Keep to what we said before, or say so if only one airport makes sense.
  const kept = fits.find(v => prev?.airport === v.airport.icao && prev.phase === v.phase);
  if (kept) return using(kept);
  // Airliners use airports with airline service, and a plane listed at one local airport isn't using another.
  const likely = fits.filter(v => (!p.big || v.airport.served) && !legs.some(leg => touches(leg, airports) && !touches(leg, [v.airport])));
  const leaving = likely.every(v => v.phase === 'departing') && likely[0]?.airportNm < 4 && likely[1]?.airportNm > likely[0].airportNm * 1.5;
  if (likely.length === 1 || leaving) return using(likely[0]);
  return neither(fits.length ? null : currentLeg(legs, here, 'nearby', airports));
}

// Close enough and low enough that you'd hear it and wonder what it was, whichever way it's going.
// A first guess. The "overhead" rows in the log are there to correct it.
export const isOverhead = p => p.miles <= 1.5 && p.agl < 10000;

// Will a high plane pass over you, if it keeps flying straight? Over means inside the map's 5-mile ring.
// Returns the minutes until it gets there, 0 while it's inside, or null if it misses or has gone by.
const OVER_MILES = 5;
export function minutesToOver(p) {
  if (p.miles <= OVER_MILES) return 0;
  const off = rad(p.track - p.az - 180), ahead = p.miles * Math.cos(off), aside = p.miles * Math.sin(off);
  if (ahead <= 0 || Math.abs(aside) > OVER_MILES || p.gs < 1) return null;
  return Math.max(1, Math.round((ahead - Math.sqrt(OVER_MILES ** 2 - aside ** 2)) / (p.gs * 1.15078) * 60));
}
// Is it the way the window looks, and could you see it? One that's too low still gets drawn, in grey.
export function sight(p, width) {
  const inWindow = Math.abs(p.off) <= width / 2, low = p.el <= 0.3;
  return { inWindow, low, visible: inWindow && !low && !p.cloud && !p.far && !p.hill };
}
// Most planes say when they're on the ground. This catches the ones that don't.
export const hasLanded = (altitude, p) => altitude === 'ground' || (p.airportNm < 3 && p.agl < 150 && p.gs < 40);

// ---------- outside data ----------
async function getJson(url, wait = 9000) {
  const res = await fetch(url, { signal: AbortSignal.timeout(wait), headers: { 'user-agent': 'plane-window (personal project)' } });
  if (!res.ok) { const e = new Error('HTTP ' + res.status); e.status = res.status; throw e; }
  return res.json();
}
const feeds = () => [
  { name: 'adsb.fi', url: `https://opendata.adsb.fi/api/v3/lat/${AROUND.center.lat}/lon/${AROUND.center.lon}/dist/${RADIUS_NM}` },
  { name: 'adsb.lol', url: `https://api.adsb.lol/v2/point/${AROUND.center.lat}/${AROUND.center.lon}/${RADIUS_NM}` },
];
// Two route tables. The Virtual Radar Server list, hosted by adsb.lol, is kept current and lists every leg.
// adsbdb's routes are often out of date, but it knows the airlines' names and some flights the list lacks.
export async function lookUpRoute(cs) {
  const orNone = e => { if (e.status === 404) return null; throw e; };
  const [list, table] = await Promise.allSettled([
    getJson(`https://vrs-standing-data.adsb.lol/routes/${cs.slice(0, 2)}/${cs}.json`).catch(orNone),
    getJson('https://api.adsbdb.com/v0/callsign/' + encodeURIComponent(cs)).catch(orNone)]);
  const stops = (list.value?._airports || []).map(a => ({ icao: a.icao, iata: a.iata, city: a.location, lat: a.lat, lon: a.lon }));
  const legs = stops.slice(1).map((destination, i) => ({ origin: stops[i], destination }));
  const f = table.value?.response?.flightroute;
  const place = a => ({ icao: a.icao_code, iata: a.iata_code, city: a.municipality, lat: a.latitude, lon: a.longitude });
  if (f) legs.push({ origin: place(f.origin), destination: place(f.destination) });
  return { airline: f?.airline?.name || null, legs, complete: list.status === 'fulfilled' && table.status === 'fulfilled' };
}
const routes = new Map();   // callsign -> { at, ttl, route: { airline, legs } }
let routeBusy = 0;
function routeFor(cs) {
  const hit = routes.get(cs);
  if (hit && Date.now() - hit.at < hit.ttl) return hit.route;
  if (DEMO || routeBusy >= 2) return hit?.route ?? null;
  routes.set(cs, { at: Date.now(), ttl: 6e4, route: hit?.route ?? null });
  routeBusy++;
  lookUpRoute(cs).then(route => {
    // If a source was down, use what there is and ask again soon.
    if (route.complete || route.legs.length) routes.set(cs, { at: Date.now(), ttl: route.complete ? 12 * 36e5 : 5 * 6e4, route });
  }).catch(() => {}).finally(() => routeBusy--);
  return hit?.route ?? null;
}
let weather = null, weatherFails = 0;
// The nearest station that answered.
function readWeather(reports) {
  const station = AROUND.stations.find(a => reports.some(m => m.icaoId === a.icao));
  if (!station) throw new Error('no station nearby is reporting');
  const m = reports.find(m => m.icaoId === station.icao);
  const lids = (m.clouds || []).filter(c => ['BKN', 'OVC', 'OVX', 'VV'].includes(c.cover) && c.base != null).map(c => c.base);
  return { ceiling: lids.length ? Math.min(...lids) : null, visMi: parseFloat(m.visib) || 10, elevFt: station.elevFt, at: Date.now() };
}
async function pollWeather() {
  if (DEMO) { weather = { ceiling: 4500, visMi: 10, elevFt: groundLevel(), at: Date.now() }; return true; }
  const around = AROUND;
  try {
    const reports = await getJson('https://aviationweather.gov/api/data/metar?ids=' + AROUND.stations.map(a => a.icao).join(',') + '&format=json', weatherFails ? 20000 : 9000);
    if (around !== AROUND) return true;      // moved while this was loading
    weather = readWeather(reports);
  } catch (e) {
    // The service has slow spells. The last report stays in use for two hours, so only say when a spell starts and ends.
    if (!weatherFails++) console.error(`No weather report (${e.message}). ${weather ? 'Using the last one and trying' : 'Trying'} again until one comes.`);
    if (weather && Date.now() - weather.at > 2 * 36e5) weather = null;
    return false;
  }
  if (weatherFails) console.log(`Weather reports are back after ${weatherFails} failed ${weatherFails === 1 ? 'try' : 'tries'}.`);
  weatherFails = 0;
  return true;
}
// Every 10 minutes. Without a report the page can't tell which planes are above the clouds, so after a failure
// it retries in 1 minute, then 2, 4, 8, and 10.
async function weatherLoop() { setTimeout(weatherLoop, (await pollWeather() ? 10 : Math.min(10, 2 ** (weatherFails - 1))) * 6e4); }

// ---------- settings and log ----------
let settings = { facing: base.facing ?? 270, width: base.width ?? 120 };
const COLS = ['time', 'event', 'flight', 'registration', 'type', 'doing', 'from', 'to', 'compass_deg', 'height_deg', 'miles', 'cloud_ceiling_ft'];
const localStamp = (d = new Date()) => new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 19).replace('T', ' ');
// Counts planes, not events: one that comes back later the same day is still one plane.
const newTally = day => ({ day, crossings: 0, crossed: new Set(), spottable: new Set(), overhead: new Set() });
let tally = newTally(localStamp().slice(0, 10));
const bump = (ev, plane) => {
  const d = localStamp().slice(0, 10);
  if (d !== tally.day) tally = newTally(d);
  if (ev === 'crossed') tally.crossings++;
  if (['crossed', 'spottable', 'overhead'].includes(ev)) tally[ev].add(plane);
};
// A restart shouldn't count the planes already in the window a second time.
const recent = new Map();   // event + registration -> time logged
try {
  for (const l of fs.readFileSync(LOG_FILE, 'utf8').split('\n')) {
    const [time, ev, flight, reg] = l.split(',');
    if (l.startsWith(tally.day)) bump(ev, reg || flight);
    if (reg) recent.set(ev + reg, new Date(time.replace(' ', 'T')).getTime());
  }
} catch {}
const justLogged = (ev, p) => Date.now() - (recent.get(ev + p.reg) ?? 0) < 10 * 6e4;
let logging = true;
function log(ev, p) {
  bump(ev, p.reg || p.callsign);
  if (!logging) return;
  const row = [localStamp(), ev, p.callsign, p.reg, p.type, p.phase, p.route?.origin.iata, p.route?.destination.iata,
    Math.round(p.az), p.el.toFixed(1), p.miles.toFixed(1), weather?.ceiling]
    .map(v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',');
  try {
    if (!fs.existsSync(LOG_FILE)) fs.writeFileSync(LOG_FILE, COLS.join(',') + '\n');
    fs.appendFileSync(LOG_FILE, row + '\n');
  } catch (e) { console.error('Could not write the log:', e.message); }
}

// ---------- the main loop ----------
let state = { planes: [], feed: null, updated: 0, error: null };
let lastViewer = 0, lastSeen = null;
export function describe(a) {
  if (a.lat == null || a.lon == null || a.alt_baro === 'ground' || (a.seen_pos ?? 0) > 60) return null;
  // Geometric altitude is measured from the ellipsoid, not from sea level.
  const msl = a.alt_geom != null ? a.alt_geom + AROUND.geoidFt : a.alt_baro;
  if (msl == null) return null;
  const pos = { lat: a.lat, lon: a.lon };
  const gs = a.gs ?? 0, track = a.track ?? 0, vr = a.baro_rate ?? a.geom_rate ?? 0;
  const p = { ...pos, hex: a.hex, callsign: (a.flight || '').trim(), reg: a.r || '', type: typeName(a), kind: kindOf(a), length: lengthOf(a), light: isLight(a) || kindOf(a) === 'heli',
    big: /^A[345]$/.test(a.category || ''), msl, agl: msl - groundLevel(), gs, track, vr,
    az: bearing(HOME, pos), el: elevation(HOME, pos, msl), miles: distNm(HOME, pos) * 1.15078 };
  if (AROUND.near.some(airport => hasLanded(a.alt_baro, viewFrom(p, airport)))) return null;
  const mem = memory.get(a.hex) || {};
  const raw = isAirline(p.callsign) ? routeFor(p.callsign) : null;
  const { airport, ...doing } = workOut(p, mem, raw?.legs ?? []);
  Object.assign(p, doing);
  p.at = airport?.label;
  if (airport) p.agl = msl - airport.elevFt;     // neighboring airports can differ by hundreds of feet
  if (p.light && !airport && p.airportNm != null && p.airportNm < 4) p.around = AROUND.near.reduce((a, b) => distNm(p, b) < distNm(p, a) ? b : a).label;
  const num = p.callsign.match(/^[A-Z]{3}(\d+)/)?.[1];
  p.name = raw?.airline && num ? `${shortAirline(raw.airline)} ${num}` : isAirline(p.callsign) ? p.callsign : p.type;
  p.named = isAirline(p.callsign);
  if (p.phase === 'arriving') p.etaMin = Math.max(1, Math.round(p.airportNm * 1.15 / Math.max(gs, 60) * 60));
  // Will you actually see it?
  p.off = angleDiff(p.az, settings.facing);
  p.cloud = weather?.ceiling != null && msl - weather.elevFt > weather.ceiling;
  const reach = Math.min(p.light ? 6 : a.category === 'A2' ? 12 : 22, weather?.visMi >= 10 || !weather ? 99 : weather.visMi);
  p.slant = Math.hypot(p.miles, (msl - HOME.elevFt) / 5280);
  p.far = p.slant > reach;
  p.hill = p.el < hillsBefore(hills, p.az, p.miles);
  Object.assign(p, sight(p, settings.width));
  p.overhead = isOverhead(p);
  if (p.phase === 'passing') p.overMin = minutesToOver(p);
  p.across = Math.sin(rad(track - p.az));     // + moves right as you see it
  memory.set(a.hex, { ...mem, phase: p.phase, airport: airport?.icao, seen: Date.now() });
  return p;
}
// People ask "what was that?" after the noise, so remember each plane that flies over for a while.
const passes = new Map();   // hex -> { p: the plane at its closest, at, last, done }
const FLYOVER_SHOWN = 3 * 6e4;
function endPass(v) { v.done = true; if (!justLogged('overhead', v.p)) log('overhead', v.p); }
function trackPass(p) {
  const now = Date.now();
  let v = passes.get(p.hex);
  if (p.overhead) {
    if (!v || v.done) passes.set(p.hex, v = { p, at: now });
    else if (p.miles < v.p.miles) { v.p = p; v.at = now; }
    v.last = now;
  } else if (v && !v.done) endPass(v);
  // The airline and route lookup can finish after the plane has gone by.
  if (v && !v.p.route) v.p = { ...v.p, name: p.name, route: p.route };
}
function flyover() {
  const [v] = [...passes.values()].filter(v => Date.now() - v.at < FLYOVER_SHOWN).sort((a, b) => a.done - b.done || b.at - a.at);
  return v ? { ...v.p, at: v.at, over: !v.done } : null;
}
// Ground radar reports some aircraft with no name or type. When one is right beside a named plane at about the same
// height, it's probably that plane a second time.
export const isDouble = (p, planes) => p.name === 'Unknown type' &&
  planes.some(q => q.name !== 'Unknown type' && Math.abs(q.msl - p.msl) <= 500 && distNm(p, q) * 1.15078 <= 0.6);
function ingest(list, feed) {
  const all = list.map(describe).filter(Boolean), planes = all.filter(p => !isDouble(p, all)).sort((a, b) => a.miles - b.miles);
  for (const p of planes) {
    trackPass(p);
    const m = memory.get(p.hex);
    if (p.inWindow && !p.low) {        // one that's too low doesn't count as crossing the window
      if (!m.crossedAt || Date.now() - m.lastInWindow > 10 * 6e4) { m.crossedAt = Date.now(); m.logged = m.spotted = false; }
      m.lastInWindow = Date.now();
      // Give the route lookup a moment before writing the row.
      if (!m.logged && Date.now() - m.crossedAt > 8000) { if (!justLogged('crossed', p)) log('crossed', p); m.logged = true; }
      if (m.logged && !m.spotted && p.visible) { if (!justLogged('spottable', p)) log('spottable', p); m.spotted = true; }
      lastSeen = { name: p.name, phase: p.phase, route: p.route, type: p.type, at: Date.now() };
    }
  }
  for (const [k, v] of passes) {
    if (!v.done && Date.now() - v.last > 6e4) endPass(v);       // the feed lost it
    if (v.done && Date.now() - v.at > 20 * 6e4) passes.delete(k);
  }
  for (const [k, m] of memory) if (Date.now() - m.seen > 20 * 6e4) memory.delete(k);
  state = { planes, feed, updated: Date.now(), error: null };
}
// adsb.lol only stands in. It allows 500 requests a day, so go back to adsb.fi after a minute.
export const whichFeed = (index, switchedAt, now) => index && now - switchedAt >= 6e4 ? 0 : index;
let feedIndex = 0, switchedAt = 0;
async function pollPlanes() {
  feedIndex = whichFeed(feedIndex, switchedAt, Date.now());
  const around = AROUND, f = feeds()[feedIndex];
  try { const found = (await getJson(f.url)).ac || []; if (around === AROUND) ingest(found, f.name); }
  catch (e) {
    state.error = `${f.name}: ${e.message}`;
    feedIndex = (feedIndex + 1) % feeds().length; switchedAt = Date.now();     // try the other feed next time
  }
}
async function loop() {
  const t = Date.now();
  if (DEMO) ingest(demoPlanes(), 'demo'); else await pollPlanes();
  const every = state.error ? 15000 : t - lastViewer < 30000 ? 5000 : 15000;
  setTimeout(loop, DEMO ? 2000 : every);
}

// ---------- moving in ----------
let moves = 0, running = false;
async function start() { running = true; loadHills(); await weatherLoop(); loop(); }
// Takes effect at once. The old place stays in the settings file, as "previous", in case this was a mistake.
function moveTo(home, view) {
  // A small correction keeps a height typed in by hand.
  if (saved.home?.elevFt != null && distNm(saved.home, home) < 0.05) home.elevFt = saved.home.elevFt;
  const { home: was, facing, width } = saved;
  const next = { ...saved, home, ...view, ...(was && { previous: { home: was, facing, width } }) };
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(next, null, 2) + '\n');
  saved = next; settings = view; hasHome = true;
  settle(home);
  hills = weather = lastSeen = null; memory.clear(); passes.clear();
  state = { planes: [], feed: null, updated: 0, error: null };
  moves++;
  if (running) { loadHills(); pollWeather(); } else start();
}

// Turns or widens the window where it is.
function look(view) {
  settings = view;
  if (DEMO) return ingest(demoPlanes(), 'demo');
  saved = { ...saved, ...view };
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(saved, null, 2) + '\n');
  state.planes.forEach(p => { p.off = angleDiff(p.az, settings.facing); Object.assign(p, sight(p, settings.width)); });
}
// Kept while the script runs, so opening the setup page again doesn't ask the service again.
let landmarks = { box: null, found: null };
async function landmarksFor(home) {
  const box = boxAround(home);
  if (landmarks.box !== box) landmarks = { box, found: await fetchLandmarks(home) };
  return standouts(landmarks.found, home, lookAround(home).stations[0].elevFt);
}
const nearby = around => around.near.map(({ label, served, az }) => ({ label, served, az }));

// ---------- demo ----------
const t0 = Date.now();
function demoPlanes() {
  const s = (Date.now() - t0) / 1000 + 20, { icao, iata, city, lat, lon, elevFt } = AROUND.main;
  const go = (lat, lon, track, gs, sec) => ({ lat: lat + gs * sec / 3600 / 60 * Math.cos(rad(track)), lon: lon + gs * sec / 3600 / 60 * Math.sin(rad(track)) / Math.cos(rad(lat)), track, gs });
  const place = (icao, iata, city, lat, lon) => ({ icao, iata, city, lat, lon });
  const E = place(icao, iata, city, lat, lon);
  const far = { at: Date.now(), ttl: 1e12 };
  routes.set('TST101', { ...far, route: { airline: 'Example Airlines', legs: [{ origin: place('KSFO', 'SFO', 'San Francisco', 37.62, -122.38), destination: E }] } });
  routes.set('TST202', { ...far, route: { airline: 'Sample Air', legs: [{ origin: E, destination: place('KDEN', 'DEN', 'Denver', 39.86, -104.67) }] } });
  routes.set('TST900', { ...far, route: { airline: 'Placeholder Airways', legs: [{ origin: place('KPHX', 'PHX', 'Phoenix', 33.43, -112.01), destination: place('KHLN', 'HLN', 'Helena', 46.61, -111.98) }] } });
  routes.set('TST303', { ...far, route: { airline: 'Pretend Cargo', legs: [{ origin: place('KRKS', 'RKS', 'Rock Springs', 41.59, -109.07), destination: E }] } });
  const A = s % 170, B = s % 240, C = (s + 25) % 230;
  return [
    { hex: 'd1', flight: 'TST101', r: 'N101XX', t: 'E75L', category: 'A3', alt_geom: elevFt + 1430 - 8 * A, baro_rate: -480, ...go(lat - 0.133, lon, 0, 135, A) },
    { hex: 'd2', flight: 'TST202', r: 'N202XX', t: 'A320', category: 'A3', alt_geom: elevFt + 330 + 36 * B, baro_rate: 2200, ...go(lat + 0.017, lon, 15, 210, B) },
    { hex: 'd3', flight: 'N555XX', r: 'N555XX', t: 'C172', category: 'A1', alt_geom: elevFt + 1700, baro_rate: 0, ...go(lat - 0.02, lon + 0.05, 100 + s, 95, 20) },
    { hex: 'd4', flight: 'TST900', r: 'N900XX', t: 'B744', category: 'A5', alt_geom: 36000, baro_rate: 0, ...go(lat - 0.173, lon + 0.02, 2, 450, s % 120) },
    // Comes from behind the viewpoint, passes right over, and flies on into the window.
    { hex: 'd5', flight: 'TST303', r: 'N303XX', t: 'C208', category: 'A1', alt_geom: elevFt + 3000 - 5 * C, baro_rate: -300, ...go(HOME.lat, HOME.lon + 0.066, 270, 110, C) },
  ];
}

// ---------- replay ----------
// Runs a recording from record.mjs through the same steps as live planes, and returns what the page would have been sent.
// The caller sets the clock, since everything here goes by Date.now(). Run it with --demo, for the demo's viewpoint.
export async function replay(rows, setClock) {
  await loadHills();
  logging = false; recent.clear(); memory.clear(); passes.clear(); tally = newTally(localStamp().slice(0, 10));
  for (const r of rows) if (r.cs) routes.set(r.cs, { at: r.at, ttl: Infinity, route: r.route });
  const frames = [];
  for (const r of rows) {
    setClock(r.at);
    if (r.metar) try { weather = readWeather(r.metar); } catch (e) { console.error('Skipped a weather report:', e.message); }
    if (r.ac) { ingest(r.ac, 'adsb.lol'); frames.push(snapshot()); }
  }
  return { frames, hills: hills && { step: hills.step, bands: hills.bands }, page: PAGE };
}

// ---------- web server ----------
const readBody = req => new Promise((ok, no) => { let b = ''; req.on('data', d => { b += d; if (b.length > 2000) { no(new Error('too big')); req.destroy(); } }); req.on('end', () => ok(b)); req.on('error', no); });
function snapshot() {
  return { ...state, now: Date.now(), settings, airports: AROUND.near.map(a => ({ iata: a.iata, label: a.label, served: a.served, runways: a.runways, miles: a.miles, off: angleDiff(a.az, settings.facing) })), version: PAGE_VERSION + '-' + moves, hasHills: !!hills, weather: weather && { ...weather, lid: weather.ceiling == null ? null : weather.ceiling + weather.elevFt - HOME.elevFt }, tally: { crossings: tally.crossings, crossed: tally.crossed.size, spottable: tally.spottable.size, overhead: tally.overhead.size }, lastSeen, flyover: flyover(), demo: DEMO,
    night: sunAltitude(Date.now(), HOME.lat, HOME.lon) < -4 };
}
const server = http.createServer(async (req, res) => {
  const send = (code, type, body) => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' }); res.end(body); };
  const json = (code, o) => send(code, 'application/json', JSON.stringify(o));
  try {
    if (req.method === 'GET' && req.url === '/setup') return send(200, 'text/html; charset=utf-8', SETUP_PAGE);
    if (req.method === 'GET' && req.url === '/api/window') return json(200, DEMO || hasHome ? { home: { lat: HOME.lat, lon: HOME.lon }, ...settings, near: nearby(AROUND) } : {});
    if (!DEMO && !hasHome && req.method === 'GET') { res.writeHead(302, { location: '/setup' }); return res.end(); }
    if (req.method === 'GET' && req.url === '/') return send(200, 'text/html; charset=utf-8', PAGE);
    if (req.method === 'GET' && req.url === '/api/state') { lastViewer = Date.now(); return json(200, snapshot()); }
    if (req.method === 'GET' && req.url === '/api/hills') return json(200, hills && { step: hills.step, bands: hills.bands });
    if (req.method === 'POST') {
      if (!/^application\/json/.test(req.headers['content-type'] || '')) return json(415, {});
      const b = JSON.parse(await readBody(req));
      const view = Number.isFinite(b.facing) && Number.isFinite(b.width) &&
        { facing: ((Math.round(b.facing) % 360) + 360) % 360, width: Math.min(180, Math.max(30, Math.round(b.width))) };
      const home = Math.abs(b.lat) <= 85 && Math.abs(b.lon) <= 180 && { lat: Number(b.lat.toFixed(5)), lon: Number(b.lon.toFixed(5)) };
      // Shows what's around a place without keeping it.
      if (req.url === '/api/around' && home) {
        const around = lookAround(home);
        return json(200, { covered: around.stations[0].miles < 300, near: nearby(around) });
      }
      if (req.url === '/api/landmarks' && home) {
        try { return json(200, await landmarksFor(home)); }
        catch (e) { console.error('No landmarks for the setup map:', e.message); return json(502, {}); }
      }
      if (req.url === '/api/setup' && home && view) {
        // The page sends the house back even when only the direction changed. A yard is close enough to call it the same place.
        if ((DEMO || hasHome) && distNm(HOME, home) < 0.0005) look(view);
        else if (DEMO) return json(403, {});
        else moveTo(home, view);
        return json(200, {});
      }
    }
    send(404, 'text/plain', 'Not found');
  } catch { if (!res.headersSent) json(400, {}); }
});

const PAGE = String.raw`<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="apple-mobile-web-app-capable" content="yes"><title>Plane window</title><style>
/* Four tones and no see-through colors, so it can be shown on a four-tone e-ink screen. */
:root{--paper:#dfe2e0;--ground:#c3c9c6;--mid:#434b48;--ink:#151918}
.night{--paper:#101413;--ground:#222927;--mid:#a0a9a5;--ink:#d5dad7}
*{box-sizing:border-box}html,body{margin:0;height:100%}
body{background:var(--paper);color:var(--ink);font:400 18px/1.4 "Avenir Next",Avenir,"Segoe UI",system-ui,sans-serif;display:flex;flex-direction:column;min-height:100dvh;position:relative}
#sky{position:relative;flex:none;height:calc(var(--split,38)*1vh);height:calc(var(--split,38)*1dvh);min-height:150px;overflow:hidden;border-bottom:3px solid var(--ink)}
.rule{position:absolute;left:0;right:0;background:repeating-linear-gradient(90deg,var(--mid) 0 1px,#0000 1px 9px) 0 0/100% 1px no-repeat;font-size:13px;color:var(--mid);padding-left:12px}
.ceil{position:absolute;right:12px;top:10px;font-size:14px;color:var(--mid)}
#hills{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}#hills path{fill:var(--paper);stroke:var(--mid);stroke-width:1.25;vector-effect:non-scaling-stroke;stroke-linejoin:round}#hills path:last-child{stroke:var(--ink);stroke-width:1.75}
#marks{position:absolute;inset:0 0 auto;height:30px;font-size:14px;color:var(--mid);overflow:hidden}
#marks span{position:absolute;top:5px;transform:translateX(-50%);white-space:nowrap}
/* The triangle's point marks the airport. It shares a baseline with the label, just above the line. */
#sky .field{position:absolute;bottom:0;color:var(--ink);font-size:14px;line-height:20px;font-weight:600;white-space:nowrap;pointer-events:none}
#sky .field::before{content:"";display:inline-block;margin:0 4px 0 -6px;border:solid transparent;border-width:0 6px 10px;border-bottom-color:var(--ink)}
.plane{position:absolute;left:0;top:0;border:0;background:none;color:var(--ink);font:inherit;padding:0;width:44px;height:44px;margin:-22px 0 0 -22px;transition:transform var(--glide,5s) linear;cursor:pointer}
.plane.new,.still .plane,.still .blip{transition:none}.plane svg{position:absolute;left:50%;top:50%;width:var(--s);height:var(--s);transform:translate(-50%,-50%);fill:currentColor}
.plane{--ring:max(44px,calc(var(--s) + 4px))}.plane b{position:absolute;bottom:calc(24px + var(--s)*.3);left:50%;transform:translateX(-50%);white-space:nowrap;font-weight:500;font-size:15px;line-height:1.2}
.plane b i{display:block;font-style:normal;font-weight:400;font-size:13px}
/* A plane you can't see is grey. Its name stays clear. */
.unseen .craft{fill:var(--mid)}
/* The cloud base, seen from below. Grey is what you can't see through, as on the map. */
#clouds{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}#clouds path{fill:none;stroke:var(--ground);stroke-width:2}#clouds .lid{fill:var(--ground)}#sky .rule,.ceil{color:var(--ink)}
.plane.on b{font-weight:700;font-size:17px;bottom:calc(26px + var(--ring)/2)}.plane.on::after{content:"";position:absolute;inset:calc(22px - var(--ring)/2);border:2px solid var(--ink);border-radius:50%}
.plane.edgeL b{left:24px;transform:none;text-align:left}.plane.edgeR b{left:auto;right:24px;transform:none;text-align:right}
/* The wedge matches the window view above it; everything the window can't see is grey. */
#map{background:var(--ground);position:relative;flex:1 0 auto;min-height:310px;overflow:hidden}
#ground{position:absolute;inset:0;width:100%;height:100%;font-size:13px;fill:var(--mid)}
#ground .view{fill:var(--paper)}#ground .ring{fill:none;stroke:var(--mid);stroke-dasharray:1 5}
#ground .runway{stroke:var(--ink);stroke-width:2.5}#ground .airport{fill:var(--ink);font-weight:600;font-size:14px}
#ground .minor .runway{stroke:var(--mid)}#ground .minor .airport{fill:var(--mid);font-weight:400;font-size:12px}
.blip{position:absolute;left:0;top:0;border:0;background:none;color:var(--ink);font:inherit;padding:0;width:44px;height:44px;margin:-22px 0 0 -22px;transition:transform var(--glide,5s) linear;cursor:pointer}
.blip.new{transition:none}.blip svg{overflow:visible;position:absolute;inset:9px;width:26px;height:26px;fill:currentColor}
.blip b{position:absolute;left:38px;top:4px;text-align:left;white-space:nowrap;font-weight:500;font-size:13px;line-height:1.2}.blip.flip b{left:auto;right:38px;text-align:right}
.blip b i{display:block;font-style:normal;font-weight:400;font-size:12px}
.blip.on{z-index:1}.blip.on b{font-weight:700}.blip.on::after{content:"";position:absolute;inset:2px;border:2px solid var(--ink);border-radius:50%}
#info{position:absolute;left:24px;top:36px;max-width:60%;z-index:2;pointer-events:none}
h1{font-size:clamp(30px,4.4vw,56px);line-height:1.04;margin:0;font-weight:600;letter-spacing:-.02em;text-wrap:balance}
#when{margin:0;font-weight:600}
#what{font-size:clamp(18px,2.1vw,25px);line-height:1.25;margin:4px 0 2px}#how{color:var(--mid);margin:0}
a.act{display:flex;align-items:center;text-decoration:none;font:inherit;font-size:16px;color:var(--ink);background:none;border:1.5px solid var(--ink);border-radius:4px;min-height:44px;padding:6px 16px;cursor:pointer}
a.act:active{background:var(--ink);color:var(--paper)}
button:focus-visible,input:focus-visible,summary:focus-visible,a:focus-visible{outline:3px solid var(--ink);outline-offset:2px}
/* Lies over the bottom of the map, which shows through. */
footer{position:absolute;left:0;right:0;bottom:0;z-index:3;pointer-events:none;padding:4px 24px 14px;font-size:14px;color:var(--mid);display:flex;flex-wrap:wrap;gap:4px 24px;align-items:baseline}
footer a,footer details{pointer-events:auto}footer a{color:inherit}#facts{margin-left:auto;display:flex;flex-wrap:wrap;gap:4px 24px;justify-content:flex-end;text-align:right}summary{cursor:pointer;padding:6px 0}
/* Opens over the map, so the view being adjusted keeps its size. */
details form a{color:inherit}details form{position:absolute;z-index:3;left:12px;bottom:100%;max-width:min(560px,calc(100vw - 24px));background:var(--paper);border:1.5px solid var(--ink);border-radius:4px;display:flex;flex-wrap:wrap;gap:10px 18px;align-items:center;padding:14px 16px;font-size:16px;color:var(--ink)}
input{font:inherit;width:80px;min-height:44px;padding:4px 8px;background:none;color:inherit;border:1.5px solid var(--ink);border-radius:4px;margin-left:6px}
#split{display:flex;align-items:center;gap:10px}#split input{width:220px;border:0;padding:0;margin:0;accent-color:var(--ink)}
#lined{display:flex;align-items:center;gap:10px;min-height:44px}#lined input{width:22px;height:22px;min-height:0;margin:0;accent-color:var(--ink)}
#warn{color:var(--ink);font-weight:600}[hidden]{display:none!important}
@media(max-width:700px){#map{min-height:540px}#info{left:16px;right:16px;top:auto;bottom:120px;max-width:none}footer{padding:4px 16px 14px}}
@media(prefers-reduced-motion:reduce){.plane,.blip{transition:none}}
</style></head><body>
<div id="sky" aria-label="The sky as seen from the window"></div>
<main id="map" aria-label="Map from above, turned so the way the window looks is up"><div id="marks" aria-hidden="true"></div><section id="info" aria-live="polite"><p id="when" hidden></p><h1 id="name">Looking for planes</h1><p id="what"></p><p id="how"></p></section></main>
<footer><details><summary>Adjust the view</summary><form id="set"><label id="split">Map<input name="split" type="range" min="20" max="60" aria-label="Height of the window view, as a percentage of the screen">Window</label><span>Drag toward the one you want bigger.</span><label id="lined"><input name="lined" type="checkbox">Put each plane straight above its spot on the map</label><span>Squeezes the middle of the window view and stretches the sides. Works up to 150 degrees wide. Each device keeps its own size and spacing.</span><a class="act" id="move" href="/setup">Change where the window is or which way it looks</a></form></details>
<span id="warn" hidden></span><div id="facts"><span id="count"></span><span>Planes: <span id="fi"><a href="https://adsb.fi">adsb.fi</a> or </span><a href="https://adsb.lol">adsb.lol</a>. Routes: <a href="https://github.com/vradarserver/standing-data">VRS</a>, <a href="https://www.adsbdb.com">adsbdb</a></span></div></footer>
<script>
const $=i=>document.getElementById(i),sky=$('sky');// A replay brings its own answers, in place of the server's.
const ask=window.replay||(async u=>(await fetch(u)).json());
let S=null,version='',pin=null,quiet=null,els={},blips={},missed=0;
const MAXEL=60,yOf=el=>(1-(Math.sqrt(Math.min(MAXEL,Math.max(0,el))+.25)-.5)/(Math.sqrt(MAXEL+.25)-.5)*.8)*(sky.clientHeight-26);
// Two ways to space directions across the window view: evenly, or as the map does, so each plane stands straight above its twin.
let lined=false;
const xOf=off=>{const w=S.settings.width,rad=Math.PI/180;
 return (lined&&w<=150?Math.tan(off*rad)/Math.tan(w/2*rad)/2+.5:off/w+.5)*sky.clientWidth};
const mi=n=>n<10?Math.round(n):Math.round(n/5)*5;
// Never below zero: a plane on a runway can read a little under it.
const ft=n=>n<50?0:n<5000?Math.round(n/100)*100:Math.round(n/1000)*1000;
const num=n=>n.toLocaleString('en-US');
function el(tag,text,cls){const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e}
function doing(p){const r=p.route,pass=p.overMin==null?'passing by':'passing over'+(p.overMin?' in about '+p.overMin+' min':'');
 if(p.phase==='arriving')return (r?'From '+r.origin.city+', landing':'Landing')+' at '+p.at+' in about '+p.etaMin+' min';
 if(p.phase==='departing')return 'Just left '+p.at+(r?' for '+r.destination.city:'');
 if(r)return r.origin.city+' to '+r.destination.city+(p.phase==='passing'?', '+pass:'');
 return p.phase==='passing'?pass[0].toUpperCase()+pass.slice(1):p.light?(p.around?'Flying around '+p.around:'Flying locally'):'Flying nearby'}
// With one airline airport on the map, planes using it only need their other end. With several, name the one it's using.
function caption(p){const r=p.route;if(!r)return '';
 const served=S.airports.filter(a=>a.served),plain=served.length===1&&served[0].label===p.at;
 if(p.phase==='arriving')return plain?'from '+r.origin.city:r.origin.city+' to '+p.at;
 if(p.phase==='departing')return plain?'to '+r.destination.city:p.at+' to '+r.destination.city;
 return r.origin.city+' to '+r.destination.city}
// In a crowd, small planes and helicopters you can't see keep their shapes and lose their labels. Tapping one brings its label back.
// It takes more than 12 planes to start and fewer than 10 to stop, so labels don't flicker at the limit.
const isCrowd=(n,was)=>n>(was?9:12);let crowded=false;
// "Unknown type" is never worth a label. The headline still says it.
const labeled=(p,f)=>p.name!=='Unknown type'&&(!crowded||!p.light||p.visible||p.overhead||p.hex===f?.hex);
function best(){const v=S.planes.filter(p=>p.visible);
 // A plane right over the house beats anything in the window, during and for a few minutes after.
 const o=S.flyover;if(o){const live=S.planes.find(p=>p.hex===o.hex);return o.over?live||o:{...(live||o),flewOver:o,gone:!live}}
 const rank=p=>p.miles+(p.phase==='arriving'||p.phase==='departing'?0:8)+(p.light?4:0);
 // Nothing easy to spot? Then name whatever is drawn in the window, and say why it's hard to see.
 return (v.length?v:S.planes.filter(p=>p.inWindow)).sort((a,b)=>rank(a)-rank(b))[0]}
// A tapped plane wins. After a tap to deselect, stay quiet until the page would pick a different plane.
function pick(){const pinned=S.planes.find(p=>p.hex===pin);if(pinned)return pinned;pin=null;
 const f=best();if(f?.hex!==quiet)quiet=null;return f&&quiet?undefined:f}
// Said aloud only, for people who can't see the map.
function side(p){return Math.abs(p.off)>120?'behind you':p.off<0?'to your left':'to your right'}
const toggle=hex=>{if(pick()?.hex===hex){pin=null;quiet=best()?.hex??null}else{pin=hex;quiet=null}draw()};
// Seen from above, nose up.
const TOPS={
 quad:'<path d="M24 0q4 3 4 10v5l5 3.500V14.500h3.500v6.300l3.500 2.400V20h3.500v5.700L48 29v4.500L28 27.500v9.500l7.500 5.500V46.500L24 44 12.500 46.500v-4L20 37V27.500L0 33.500V29l4.500-3.300V20H8v3.200l3.500-2.400v-6.300H15v4l5-3.500v-5Q20 3 24 0z"/>',
 wide:'<path d="M24 1q3.700 3 3.700 10v5l5.300 4V15.500h4.500V23.200L46.500 30v4l-18.800-6v9.500l7 5V46L24 43.500 13.300 46v-3.500l7-5V28L1.500 34v-4L10.500 23.200V15.500H15V20l5.300-4v-5Q20.300 4 24 1z"/>',
 jet:'<path d="M24 4q2.600 3 2.600 9v5.500l4.200 3V17.500H34v6.200L42.500 29v3.300L26.600 27.500V37l5.700 4.300v2.900L24 42.300 15.700 44.200v-2.900L21.400 37V27.500L5.500 32.300V29L14 23.700V17.500h3.200v4l4.200-3V13q0-6 2.600-9z"/>',
 rearjet:'<path d="M24 6q2.200 3 2.200 8v8L39 28v3L26.200 28.500V31h3.600v6h-3.600v1.500L31 41.500V44L24 42.700 17 44v-2.500l4.800-3V37h-3.600v-6h3.600v-2.500L9 31v-3L21.800 22v-8q0-5 2.200-8z"/>',
 turboprop:'<path d="M24 7q2.500 2.500 2.500 7v4h4v-3H28v-1.500h8V15h-2.500v3H42v3.500l-15.500 1.700V34l6 2.200v3L24 38l-8.500 1.200v-3l6-2.200V23.200L6 21.500V18h8.500v-3H12v-1.500h8V15h-2.500v3h4v-4q0-4.500 2.500-7z"/>',
 light:'<path d="M18.500 10h11v1.500h-4.300l.8 6H40v4H25.800L25 33.500h5v2.700H18v-2.700h5L22.200 21.500H8v-4h14l.8-6h-4.300z"/>',
 heli:'<path d="M24 13q4.500 0 4.500 7 0 5-3.200 7v10.500H29V40h-9v-2.500h2.700V27q-3.200-2-3.200-7 0-7 4.500-7z"/><path d="M10 7l29 26-1.300 1.500L8.700 8.500zM38 7l1.300 1.500L10.300 34.500 9 33z"/>'};
// Side views, nose to the left.
const ICONS={
 quad:'<path d="M1 26q0-3.500 4-6l3-3q2-1.500 5-1.500h5q3 0 5 2.500h13L41.500 7H47L45.500 22.500q-.5 4.500-7 6L31 30.500H9q-8 0-8-4.500z"/><path d="M18 27h12l12 8.500h-5z"/><path d="M12 28h8v6h-7q-1 0-1-1zM23 29.500h7.500V36H24q-1 0-1-1z"/>',
 wide:'<path d="M1.500 25.500q0-3 4-4.800 2-1.200 6-1.200h24.500L41.500 8H46.500L45 22.500q-.5 4.500-7 6L30 30H9q-7.500 0-7.500-4.500z"/><path d="M19 27h10l12 8.500h-4.500z"/><path d="M14 28h9v7h-8q-1 0-1-1z"/>',
 jet:'<path d="M3 26q0-2.500 4-3.500 2-.5 5-.5h24.500L41.500 12H46l-1.500 11q-.5 3.500-6 4.500L31 29H9q-6 0-6-3z"/><path d="M20 26h8l10 8h-3.800z"/><path d="M15 27.500h7.500V33H16q-1 0-1-1z"/>',
 rearjet:'<path d="M4 26.500q2-2.700 9-2.700h24.500L41 15h3.500l-1.500 9q-.5 2.800-6 3.500l-7 1H12q-7 0-8-2z"/><path d="M37.500 13.500H46.500v2H37.500z"/><path d="M29 19.800h8V24.500h-8z"/><path d="M20 27h6.500l7 5h-3.200z"/>',
 turboprop:'<path d="M5 26.500q0-2.600 6-3.500l3-.5h23.500L41 14h3.500l-1 10q-.5 2.800-6 3.500L31 29H11q-6 0-6-2.500z"/><path d="M37.500 12.500h8.500v2h-8.500z"/><path d="M15 18.500h14v2.500H26v3h-9v-3h-2z"/><path d="M11 21h7v3.500h-7z"/><path d="M10.200 13.500h1.500v17h-1.500z"/>',
 light:'<path d="M9 25.500q0-2 4.500-2.300l2.500-4h7.500l3 4 11.500.3 1.800-5h2.700v7L25 28.500H13q-4 0-4-3z"/><path d="M14 17.700h13v1.700H14z"/><path d="M7.700 19h1.300v13H7.700zM9 25h2v1.500H9z"/><path d="M14 28l-1.500 4 1 .4L15.200 28zM21 28l1 4 1-.3L22.300 28z"/><circle cx="13" cy="32.500" r="1.700"/><circle cx="22.500" cy="32.500" r="1.700"/>',
 heli:'<path d="M8 25.500q0-7 8-7h5q4 0 5.500 3.700L40 21.800V17h2v7.500l-14.500 1.300q-1.500 3.700-6.500 3.700h-5q-8 0-8-4z"/><path d="M4 14h29v1.500H4z"/><path d="M17.700 15h1.800v4h-1.800z"/><path d="M10 34h18v1.500H10zM13.500 29h1.300v5.500h-1.300zM21.500 29h1.300v5.500h-1.300z"/><path d="M38 16.500h6V18h-6z"/>'};
const drawnSize=${drawnSize};
const KIND={quad:'Four-engine jet',wide:'Wide-body jet',jet:'Jet',rearjet:'Small jet',turboprop:'Turboprop',light:'Small plane',heli:'Helicopter'};
const icon=p=>'<svg class="craft" viewBox="0 0 48 48" aria-hidden="true"><g>'+ICONS[p.kind]+'</g></svg>';
let hills=null,hillsAsked=0;
async function getHills(){if(hills||!S.hasHills||hillsAsked)return;hillsAsked=1;try{hills=await ask('/api/hills');draw()}finally{hillsAsked=0}}
// Far ridges first, then nearer ones painted over them.
function drawHills(){sky.querySelector('#hills')?.remove();if(!hills)return;
 const h=sky.clientHeight,w=S.settings.width,s=document.createElementNS('http://www.w3.org/2000/svg','svg');s.id='hills';s.setAttribute('aria-hidden','true');
 for(const band of [...hills.bands].reverse()){let d='M-4 '+(h+6);
  for(let o=-w/2-hills.step;o<=w/2+hills.step;o+=hills.step){const az=(S.settings.facing+o+720)%360,e=band[Math.round(az/hills.step)%band.length];d+='L'+xOf(o).toFixed(1)+' '+yOf(e).toFixed(1)}
  const p=document.createElementNS('http://www.w3.org/2000/svg','path');p.setAttribute('d',d+'L'+(sky.clientWidth+4)+' '+(h+6)+'Z');s.append(p)}
 sky.querySelector('.plane')?sky.insertBefore(s,sky.querySelector('.plane')):sky.append(s)}
// The cloud base. Solid grey starts above the map's 5-mile ring, and lines mark it above the 10- and 20-mile rings.
// A low base brings the grey down to the horizon. Lumps shrink with distance, as real ones seem to.
function drawClouds(){sky.querySelector('#clouds')?.remove();const lid=S.weather?.lid;if(lid==null||lid<=0)return;
 const w=sky.clientWidth;let g='';
 for(const mi of [5,10,20]){const up=Math.atan2(lid/5280,mi)*180/Math.PI;if(up>=MAXEL)continue;
  const y=yOf(up),step=Math.max(14,190/Math.sqrt(mi)),n=Math.ceil(w/step)+1;let d=mi===5?'M-9 -9V'+y:'M-9 '+y;
  for(let i=0,x=-9;i<n;i++){const l=step*(.75+.5*Math.abs(Math.sin(i*2.3+mi)));x+=l;d+='a'+l/2+' '+l*.13+' 0 0 0 '+l+' 0';if(x>w+9)break}
  g+=mi===5?'<path class="lid" d="'+d+'V-9Z"/>':'<path d="'+d+'"/>'}
 const s=document.createElementNS('http://www.w3.org/2000/svg','svg');s.id='clouds';s.setAttribute('aria-hidden','true');s.innerHTML=g;sky.prepend(s)}
// The map. The house sits where lines from it, along the edges of the view, meet the bottom corners of the window above.
function drawMap(f){
 const m=$('map'),w=m.clientWidth,h=m.clientHeight,rad=Math.PI/180,half=S.settings.width/2*rad;
 const cx=w/2,full=Math.max(90,cx/Math.tan(half)),cy=Math.min(h*.78,full);
 // On a short map, flatten everything, as if tilted away, so the wedge still reaches the corners.
 const flat=cy/full;
 // Most of what matters is within 10 miles, so near distances get more room than far ones. Directions stay true.
 const out=mi=>Math.max(cx,300)*Math.pow(mi/46,.65);   // the feeds are searched to 46 miles
 const at=(off,mi)=>[cx+out(mi)*Math.sin(off*rad),cy-out(mi)*Math.cos(off*rad)*flat];
 const far=w+h,[lx,ly]=[cx-far*Math.sin(half),cy-far*Math.cos(half)*flat];
 let g='<path class="view" d="M'+cx+' '+cy+'L'+lx+' '+ly+'L'+lx+' '+-far+'L'+(w-lx)+' '+-far+'L'+(w-lx)+' '+ly+'Z"/>';
 for(const mi of [2,5,10,20,40])g+='<ellipse class="ring" cx="'+cx+'" cy="'+cy+'" rx="'+out(mi)+'" ry="'+out(mi)*flat+'"/><text x="'+(cx+out(mi)+4)+'" y="'+(cy+14)+'">'+mi+' mi</text>';
 // Runways as they lie, all drawn about the same size so they can be seen.
 for(const a of S.airports){const [x,y]=at(a.off,a.miles),X=a.runways.flatMap(r=>[r[0],r[2]]),Y=a.runways.flatMap(r=>[r[1],r[3]]);
  const [x0,x1,y0,y1]=[Math.min(...X),Math.max(...X),Math.min(...Y),Math.max(...Y)],k=(a.served?22:14)/Math.max(x1-x0,y1-y0),mx=(x0+x1)/2,my=(y0+y1)/2;
  g+='<g class="field'+(a.served?'':' minor')+'"><path class="runway" transform="translate('+x+' '+y+') scale(1 '+flat+') rotate('+-S.settings.facing+')" d="'+a.runways.map(r=>'M'+(r[0]-mx)*k+' '+(my-r[1])*k+'L'+(r[2]-mx)*k+' '+(my-r[3])*k).join('')+'"/><text class="airport" x="'+(x+15)+'" y="'+(y+5)+'">'+a.iata+'</text></g>'}
 g+='<circle cx="'+cx+'" cy="'+cy+'" r="5" style="fill:var(--ink)"/>';
 let svg=$('ground');if(!svg){svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.id='ground';svg.setAttribute('aria-hidden','true');m.prepend(svg)}
 svg.innerHTML=g;
 const keep={};
 for(const p of S.planes){const [x,y]=at(p.off,p.miles);if(x<-10||x>w+10||y<-10||y>h+10)continue;
  keep[p.hex]=1;let e=blips[p.hex];
  if(!e){e=blips[p.hex]=el('button',null,'blip new');e.innerHTML='<svg class="craft" viewBox="0 0 48 48" aria-hidden="true"><g>'+TOPS[p.kind]+'</g></svg>';e.append(el('b'));e.onclick=()=>toggle(p.hex);m.append(e);setTimeout(()=>e.classList.remove('new'),60)}
  e.style.transform='translate('+x+'px,'+y+'px)';
  const turn=(p.track-S.settings.facing)*rad;
  e.querySelector('g').setAttribute('transform','rotate('+Math.atan2(Math.sin(turn),Math.cos(turn)*flat)/rad+' 24 24)');
  e.classList.toggle('unseen',!p.visible);e.classList.toggle('on',p.hex===f?.hex);e.classList.toggle('flip',x>w-170);
  const b=e.querySelector('b'),say=labeled(p,f);b.textContent=say?p.name:'';
  if(say)for(const line of [caption(p),num(ft(p.agl))+' ft'+(p.vr>300?' \u2191':p.vr<-300?' \u2193':'')])if(line)b.append(el('i',line));
  e.setAttribute('aria-label',p.name+', '+KIND[p.kind].toLowerCase()+', '+doing(p)+', '+(p.inWindow?'in the window\u2019s view':side(p)))}
 for(const h in blips)if(!keep[h]){blips[h].remove();delete blips[h]}}
function draw(){
 document.documentElement.classList.toggle('night',S.night);
 sky.querySelectorAll('.rule,.ceil,.field').forEach(e=>e.remove());
 for(const d of [5,15,30]){const r=el('div',d+'\u00b0 up','rule');r.style.top=yOf(d)+'px';sky.prepend(r)}
 if(S.weather)sky.prepend(el('div',S.weather.ceiling!=null?'Cloud base '+num(S.weather.ceiling)+' ft':'No cloud ceiling','ceil'));
 getHills();drawHills();drawClouds();
 const f=pick(),keep={};crowded=isCrowd(S.planes.length,crowded);
 const shown=S.planes.filter(p=>p.inWindow).sort((a,b)=>(b.hex===f?.hex)-(a.hex===f?.hex)||b.visible-a.visible);
 const depth=[...shown].sort((a,b)=>b.slant-a.slant);
 for(const p of shown){keep[p.hex]=1;let e=els[p.hex];
  if(!e){e=els[p.hex]=el('button',null,'plane new');e.innerHTML=icon(p);e.append(el('b'));e.onclick=()=>toggle(p.hex);sky.append(e);setTimeout(()=>e.classList.remove('new'),60)}
  e.style.zIndex=depth.indexOf(p)+1;   // nearer planes in front
  const x=xOf(p.off),y=yOf(p.el);e.style.transform='translate('+x+'px,'+y+'px)';
  // The drawing points left; flip it for planes moving right, tilt it for climb and descent.
  const right=p.across>=0,tilt=p.vr>400?10:p.vr<-400?-5:0;
  e.querySelector('g').setAttribute('transform',(right?'translate(48 0) scale(-1 1) ':'')+'rotate('+tilt+' 24 24)');e.style.setProperty('--s',drawnSize(p.length,p.slant)+'px');
  e.classList.toggle('unseen',!p.visible);
  e.classList.toggle('on',p.hex===f?.hex);
  const cap=caption(p),wide=Math.max(p.name.length*9,cap.length*7)+16,edge=x<wide/2?'L':x>sky.clientWidth-wide/2?'R':'';
  e.classList.toggle('edgeL',edge==='L');e.classList.toggle('edgeR',edge==='R');
  const b=e.querySelector('b'),say=labeled(p,f);b.textContent=say?p.name:'';if(say&&cap)b.append(el('i',cap));
  e.setAttribute('aria-label',p.name+', '+doing(p)+(p.visible?'':p.hill?', behind the hills':p.low?', too low to see':p.cloud?', above the clouds':', probably too far to see'))}
 for(const h in els)if(!keep[h]){els[h].remove();delete els[h]}
 const marks=$('marks');marks.textContent='';
 for(const [d,n] of [[0,'N'],[45,'NE'],[90,'E'],[135,'SE'],[180,'S'],[225,'SW'],[270,'W'],[315,'NW']]){const o=((d-S.settings.facing+540)%360)-180;if(Math.abs(o)<S.settings.width/2-2){const s=el('span',n);s.style.left=xOf(o)+'px';marks.append(s)}}
 // Airports in the window, nearest first. Small ones only when there's nothing bigger, and none on top of another.
 const seen=S.airports.filter(a=>Math.abs(a.off)<S.settings.width/2),taken=[];
 for(const a of seen.some(a=>a.served)?seen.filter(a=>a.served):seen){const x=xOf(a.off);if(taken.some(t=>Math.abs(t-x)<60))continue;
  taken.push(x);const s=el('span',a.iata,'field');s.style.left=x+'px';s.setAttribute('aria-hidden','true');sky.append(s)}
 const over=f&&(f.flewOver?(f.flewOver.el>40?'Flew over ':'Flew past ')+ago(f.flewOver.at):f.overhead?(f.el>40?'Right overhead':'Close by'):'');$('when').hidden=!over;$('when').textContent=over||'';
 if(f){const at=f.flewOver||f;$('name').textContent=f.name;$('what').textContent=f.gone?doing(f).replace(/ in about .*/,''):doing(f);
  $('how').textContent=[f.name===f.type?f.reg:f.type,num(ft(at.agl))+' ft up'+(f.flewOver?' as it passed':''),f.flewOver||f.overhead?'':mi(f.miles)<1?'under a mile away':mi(f.miles)+(mi(f.miles)===1?' mile':' miles')+' away'].filter(Boolean).join(', ')+'. '+(f.flewOver||f.overhead||f.visible||!f.inWindow?'':f.hill?'Behind the hills.':f.low?'Too low to see from here.':f.cloud?'Above the clouds.':'Probably too far to see.');}
 else if(quiet){$('name').textContent='';$('what').textContent='';$('how').textContent='Tap a plane to read about it.'}
 else{const next=S.planes.filter(p=>p.phase==='arriving'&&!p.light).sort((a,b)=>a.etaMin-b.etaMin)[0]
   ||S.planes.filter(p=>p.overMin).sort((a,b)=>a.overMin-b.overMin)[0];
  $('name').textContent=S.updated?'Nothing in view':'Looking for planes';
  $('what').textContent=!next?'':'Next: '+next.name+(next.route?' from '+next.route.origin.city:'')+
   (next.phase==='arriving'?', landing '+(S.airports.filter(a=>a.served).length>1?'at '+next.at+' ':'')+'in about '+next.etaMin:', passing over in about '+next.overMin)+' min';
  const l=S.lastSeen;$('how').textContent=l?'Last: '+l.name+(l.route?', '+l.route.origin.city+' to '+l.route.destination.city:'')+', '+ago(l.at):''}
 drawMap(f);
 const t=S.tally;$('count').textContent='Today: '+num(t.crossed)+(t.crossed===1?' plane':' planes')+' crossed the window'+(t.crossings>t.crossed?', '+num(t.crossings)+' times in all':'')+'. '+t.spottable+(t.spottable===1?' was':' were')+' easy to spot, and '+t.overhead+' flew over.';
 const stale=S.updated&&S.now-S.updated>45000,w=$('warn');w.hidden=!(S.demo||stale||(S.error&&!S.updated));
 w.textContent=S.demo?'Demo: these planes are made up':stale?'No fresh data for '+Math.round((S.now-S.updated)/1000)+' seconds':'Can\u2019t reach the plane feeds. Trying again.';}
const ago=t=>{const m=Math.round((S.now-t)/6e4);return m<1?'just now':m<60?m+' min ago':Math.round(m/60)+' hr ago'};
$('set').onsubmit=e=>e.preventDefault();
async function tick(){try{S=await ask('/api/state');missed=0;if(!version)version=S.version;else if(version!==S.version)return location.reload();draw()}catch{if(++missed>2){$('warn').hidden=false;$('warn').textContent='Lost the connection to the server'}}setTimeout(tick,S?.next??(S?.demo?2000:5000))}
// Move the planes with the view while it's being resized, without the usual glide.
let settle;const redraw=()=>{if(!S)return;document.body.classList.add('still');draw();clearTimeout(settle);settle=setTimeout(()=>document.body.classList.remove('still'),150)};
const setSplit=n=>document.documentElement.style.setProperty('--split',n);
const range=$('set').split;range.value=38;try{const n=+localStorage.getItem('split');if(n>=20&&n<=60){range.value=n;setSplit(n)}}catch{}
range.oninput=()=>{setSplit(range.value);try{localStorage.setItem('split',range.value)}catch{}redraw()};
const spacing=$('set').lined;try{lined=spacing.checked=localStorage.getItem('lined')==='1'}catch{}
spacing.onchange=()=>{lined=spacing.checked;try{localStorage.setItem('lined',lined?'1':'0')}catch{}redraw()};
addEventListener('resize',redraw);tick();
</script></body></html>`;

// Open pages compare this with the version they loaded, and reload when it changes.
const PAGE_VERSION = createHash('sha256').update(PAGE).digest('hex').slice(0, 12);

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  server.on('error', e => { console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is busy. Try: PORT=8766 node plane-window.mjs` : e.message); process.exit(1); });
  server.listen(PORT, () => {
    const lan = Object.values(os.networkInterfaces()).flat().find(i => i.family === 'IPv4' && !i.internal)?.address;
    console.log(`Plane window${DEMO ? ' (demo)' : ''}\n  On this computer: http://localhost:${PORT}` + (lan ? `\n  On your tablet:   http://${lan}:${PORT}` : ''));
  });
  if (DEMO || hasHome) start();
  else console.log('  No window set up yet. Open the address on your phone to do it.');
}
