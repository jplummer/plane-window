// Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { lookAround, workOut, offCenterline, phaseOf, isOverhead, sight, whichFeed, shortAirline, typeName, hasLanded, minutesToOver, checkRoute, currentLeg, angleDiff, bearing, kindOf, drawnSize, mapSize, isDouble } from './plane-window.mjs';
import { pointsNear, snapshots } from './history.mjs';
import { readPhoto, toWorld, toPlace, headingTo, spanOf } from './setup.mjs';
import { standouts, boxAround } from './landmarks.mjs';
import { SHAPES, outline, fromAbove, headingStep } from './aircraft.mjs';

test('a plane is overhead only when it is both close and low', () => {
  assert.equal(isOverhead({ miles: 0.4, agl: 2500 }), true);
  assert.equal(isOverhead({ miles: 0.4, agl: 34000 }), false);
  assert.equal(isOverhead({ miles: 3, agl: 2500 }), false);
});

test('a route the plane is flying away from is not shown', () => {
  const route = { origin: { icao: 'KSAN', lat: 32.73, lon: -117.19 }, destination: { icao: 'KGEG', lat: 47.62, lon: -117.53 } };
  const over = { lat: 40, lon: -117.4, agl: 33000, airportNm: 300 };
  assert.equal(checkRoute(route, { ...over, track: 359 }, 'passing'), route);
  assert.equal(checkRoute(route, { ...over, track: 199 }, 'passing'), null);
});

test('compass differences wrap around north', () => {
  assert.equal(angleDiff(10, 350), 20);
  assert.equal(angleDiff(350, 10), -20);
});

test('a plane below the horizon is in the window, but not visible', () => {
  const plane = { off: 10, el: 2, cloud: false, far: false, hill: false };
  assert.deepEqual(sight(plane, 120), { inWindow: true, low: false, visible: true });
  assert.deepEqual(sight({ ...plane, el: -0.5 }, 120), { inWindow: true, low: true, visible: false });
  assert.deepEqual(sight({ ...plane, hill: true }, 120), { inWindow: true, low: false, visible: false });
  assert.equal(sight({ ...plane, off: 70 }, 120).inWindow, false);
});

test('a plane is gone once it has landed, but not on final approach', () => {
  assert.equal(hasLanded('ground', { airportNm: 0, agl: 0, gs: 20 }), true);
  assert.equal(hasLanded(400, { airportNm: 0.3, agl: 30, gs: 15 }), true);
  assert.equal(hasLanded(500, { airportNm: 0.5, agl: 130, gs: 125 }), false);
});

test('a high plane passes over only if its path crosses the 5-mile ring', () => {
  const north = { miles: 30, az: 0, gs: 435 };                                  // 30 miles north, about 500 mph
  assert.equal(minutesToOver({ ...north, track: 180 }), 3);                     // straight at you
  assert.equal(minutesToOver({ ...north, track: 0 }), null);                    // flying away
  assert.equal(minutesToOver({ ...north, track: 200 }), null);                  // misses by 10 miles
  assert.equal(minutesToOver({ ...north, track: 187 }), 3);                     // clips the ring
  assert.equal(minutesToOver({ ...north, miles: 4, track: 0 }), 0);             // inside it
});

test('a flight with several stops shows the leg next to our airport', () => {
  const [lga, ord, here] = ['KLGA', 'KORD', 'KEUG'].map(icao => ({ icao, lat: 0, lon: 0 }));
  const legs = [{ origin: lga, destination: ord }, { origin: ord, destination: here }];
  assert.equal(currentLeg(legs, { agl: 2000, airportNm: 5, track: 0, airport: here }, 'arriving').origin, ord);
  assert.equal(currentLeg(legs, { agl: 2000, airportNm: 5, track: 0, airport: here }, 'departing'), null);
});

test('a plane low down and far out is using some other airport', () => {
  const climbing = { vr: 1800, gs: 180, closing: -170 }, landing = { vr: -700, gs: 140, closing: 138 };
  assert.equal(phaseOf({ ...climbing, airportNm: 3, agl: 1400 }), 'departing');
  assert.equal(phaseOf({ ...climbing, airportNm: 31, agl: 2100 }), 'nearby');
  assert.equal(phaseOf({ ...landing, airportNm: 8, agl: 2100 }), 'arriving');
  assert.equal(phaseOf({ ...landing, airportNm: 20, agl: 1000 }), 'nearby');
});

// Public spots near each airport, and what should follow from that alone.
const SPOTS = {
  LAX: { home: { lat: 33.98, lon: -118.45 }, neighbors: ['HHR', 'BUR', 'LGB', 'SNA'] },
  SEA: { home: { lat: 47.55, lon: -122.38 }, neighbors: ['BFI', 'PAE'] },
  EUG: { home: { lat: 44.22, lon: -123.21 }, neighbors: [] },
  XNA: { home: { lat: 36.37, lon: -94.21 }, neighbors: [] },
  STS: { home: { lat: 38.44, lon: -122.71 }, neighbors: [] },
};
test('a location alone finds the airports, the altitude correction, and a weather station', () => {
  for (const [code, { home, neighbors }] of Object.entries(SPOTS)) {
    const around = lookAround(home), codes = around.near.map(a => a.iata);
    for (const c of [code, ...neighbors]) assert.ok(codes.includes(c), `${c} from ${code}`);
    assert.ok(Number.isFinite(around.geoidFt) && around.stations.length);
    assert.notDeepEqual(around.center, home);
  }
  assert.equal(lookAround(SPOTS.EUG.home).main.iata, 'EUG');
});
test('far from any airport, planes are searched for around a rounded-off point', () => {
  const home = { lat: 41.283, lon: -119.041 }, around = lookAround(home);
  assert.deepEqual(around.near, []);
  assert.equal(around.main, null);
  assert.deepEqual(around.center, { lat: 41.25, lon: -119 });
  const high = { ...home, msl: 36000, agl: 32000, gs: 450, track: 90, vr: 0 };
  assert.equal(workOut(high, {}, [], around.near).phase, 'passing');
});

const LA = lookAround(SPOTS.LAX.home).near, la = code => LA.find(a => a.iata === code);
// A plane some miles out from an airport, on a compass bearing from it.
const out = (code, nm, from, rest) => {
  const a = la(code), r = from * Math.PI / 180;
  return { lat: a.lat + nm / 60 * Math.cos(r), lon: a.lon + nm / 60 * Math.sin(r) / Math.cos(a.lat * Math.PI / 180), big: true, light: false, ...rest };
};
const place = (icao, lat, lon) => ({ icao, lat, lon }), denver = place('KDEN', 39.86, -104.67);
const into = (from, code) => ({ origin: from, destination: la(code) });
const doing = (p, legs = [], prev = {}) => { const w = workOut({ agl: p.msl - 125, ...p }, prev, legs, LA); return [w.phase, w.airport?.iata, w.route]; };

test('a plane lined up with a runway is landing there, whatever the route table says', () => {
  const onFinal = out('LAX', 5, 83, { msl: 1750, gs: 140, track: 263, vr: -750 });
  assert.deepEqual(doing(onFinal), ['arriving', 'LAX', null]);
  assert.deepEqual(doing(onFinal, [into(denver, 'BUR')]), ['arriving', 'LAX', null]);
  assert.equal(offCenterline({ ...onFinal, track: 200 }, la('LAX')), null);
});
test('a plane is on its listed route when that fits how it is moving', () => {
  const p = out('BUR', 14, 75, { msl: 5000, gs: 220, track: 255, vr: -900 }), leg = into(denver, 'BUR');
  assert.deepEqual(doing(p, [leg]), ['arriving', 'BUR', leg]);
});
test('a plane turning near an airport keeps its listed route', () => {
  const leaving = { origin: la('LAX'), destination: place('EHAM', 52.31, 4.76) }, landing = into(denver, 'LAX');
  const turning = out('LAX', 12, 250, { msl: 9000, gs: 280, track: 80 });                    // offshore, heading back over the coast
  assert.deepEqual(doing({ ...turning, vr: 1500 }, [leaving]), ['departing', 'LAX', leaving]);
  const downwind = out('LAX', 6, 20, { msl: 4000, gs: 200, track: 80 });                      // flying away from it, about to turn in
  assert.deepEqual(doing({ ...downwind, vr: -700 }, [landing]), ['arriving', 'LAX', landing]);
  assert.equal(doing({ ...downwind, vr: 1500 }, [landing])[2], null);                         // climbing, so not that route
});
test('a plane listed at one local airport is never guessed to be using another', () => {
  const leaving = { origin: la('LAX'), destination: place('EHAM', 52.31, 4.76) };
  const high = out('VNY', 25, 60, { msl: 15600, gs: 330, track: 60, vr: 1900 });
  assert.notEqual(doing(high, [leaving])[1], 'VNY');
  assert.notEqual(doing(high)[1], 'VNY');                                                     // nor an airliner at a field without airlines
});
test('with several airports to choose from and no route, it names none', () => {
  const p = out('LAX', 22, 70, { msl: 7000, gs: 230, track: 250, vr: -900 });
  assert.deepEqual(doing(p), ['nearby', undefined, null]);
  assert.deepEqual(doing(p, [], { airport: 'KLAX', phase: 'arriving' }), ['arriving', 'LAX', null]);   // unless it already had
});

// A photo file with just enough in it: the camera's location block, in either byte order.
function photo({ little = true, place = true } = {}) {
  const b = Buffer.alloc(400);
  const w16 = (x, o) => little ? b.writeUInt16LE(x, o) : b.writeUInt16BE(x, o), w32 = (x, o) => little ? b.writeUInt32LE(x, o) : b.writeUInt32BE(x, o);
  let at = 42, data = 200, n = 0;
  const entry = (tag, kind, count) => { w16(tag, at); w16(kind, at + 2); w32(count, at + 4); at += 12; n++; return at - 4; };
  const letter = (tag, c) => b.write(c, entry(tag, 2, 2)), ratios = (tag, list) => {
    w32(data, entry(tag, 5, list.length));
    for (const x of list) { w32(Math.round(x * 100), data); w32(100, data + 4); data += 8; }
  };
  b.write(little ? 'II' : 'MM', 0); w16(42, 2); w32(8, 4);
  w16(1, 8); w16(0x8825, 10); w16(4, 12); w32(1, 14); w32(40, 18);
  if (place) { letter(1, 'N'); ratios(2, [40, 46, 38.64]); letter(3, 'W'); ratios(4, [111, 53, 17.52]); }
  w16(n, 40);
  return new Uint8Array(Buffer.concat([Buffer.from([255, 216, 255, 225, 1, 152]), Buffer.from('Exif\0\0', 'latin1'), b])).buffer;
}
test('a photo gives the place it was taken', () => {
  for (const little of [true, false]) {
    const p = readPhoto(photo({ little }));
    assert.ok(Math.abs(p.lat - 40.7774) < 1e-4 && Math.abs(p.lon + 111.8882) < 1e-4);
  }
});
test('a photo without a place says so by leaving it out', () => {
  assert.equal(readPhoto(photo({ place: false })).lat, undefined);
  assert.deepEqual(readPhoto(new ArrayBuffer(500)), {});
});

test('tapping something on the map gives its compass direction', () => {
  const house = { lat: 40.7774, lon: -111.8882 };
  for (const [north, east] of [[1, 0], [0, 1], [-1, 0], [0, -1], [1, -1], [-2, 1]]) {
    const thing = { lat: house.lat + north * 0.003, lon: house.lon + east * 0.003 };
    const off = angleDiff(headingTo(toWorld(house.lat, house.lon), toWorld(thing.lat, thing.lon)), bearing(house, thing));
    assert.ok(Math.abs(off) < 0.05, `${north}, ${east} is off by ${off}`);
  }
});
test('a place survives the trip to the map and back', () => {
  const p = toPlace(toWorld(40.7774, -111.8882));
  assert.ok(Math.abs(p.lat - 40.7774) < 1e-9 && Math.abs(p.lon + 111.8882) < 1e-9);
});
test('the edges of the view give its middle and width, across north too', () => {
  assert.deepEqual(spanOf(200, 300), { facing: 250, width: 100 });
  assert.deepEqual(spanOf(320, 60), { facing: 10, width: 100 });
  assert.equal(spanOf(300, 200), null);        // right of it is left of it
  assert.equal(spanOf(200, 210), null);
});
test('landmarks are the things that look tallest from the house, far enough away to aim by', () => {
  const home = { lat: 40, lon: -100 }, at = (north, tags) => ({ lat: 40 + north / 69, lon: -100, tags });
  const names = standouts([
    at(0.05, { building: 'yes', height: '90', name: 'Next door' }),
    at(2, { natural: 'peak', ele: '900', name: 'Big Hill' }),
    at(3, { man_made: 'water_tower', height: '150 ft' }),
    at(-1, { building: 'church', name: 'St. Example' }),
    at(5, { man_made: 'mast' }),
  ], home, 1000).map(m => m.name);
  assert.deepEqual(names, ['Big Hill', 'Water tower', 'St. Example']);
});
test('the landmark search is for a rounded-off area', () => {
  assert.equal(boxAround({ lat: 40.7774, lon: -111.8882 }), boxAround({ lat: 40.7901, lon: -111.9122 }));
});

test('the map draws each kind from above, with nothing down the middle that belongs on the wings', () => {
  const parts = kind => fromAbove(kind).split('z').filter(Boolean).map(d => d.match(/-?[\d.]+/g).map(Number));
  const xs = part => part.filter((_, i) => i % 2 === 0), ys = part => part.filter((_, i) => i % 2);
  for (const kind of Object.keys(SHAPES)) {
    assert.doesNotMatch(fromAbove(kind), /NaN|undefined/);
    const all = parts(kind).flat();
    assert.ok(Math.min(...all) >= 0 && Math.max(...all) <= 48, kind + ' fits its square');
    const x = parts(kind).flatMap(xs);
    assert.ok(Math.abs(Math.min(...x) + Math.max(...x) - 48) < .2, kind + ' is even on both sides');
  }
  // A propeller is a wide, thin bar. The turboprop has one on each engine and none across the body.
  const wide = p => Math.max(...xs(p)) - Math.min(...xs(p)), tall = p => Math.max(...ys(p)) - Math.min(...ys(p));
  const props = parts('turboprop').filter(p => tall(p) < 2 && wide(p) > 5);
  assert.equal(props.length, 2);
  const body = Math.max(...parts('turboprop').filter(p => Math.abs(Math.min(...xs(p)) + Math.max(...xs(p)) - 48) < .2 && tall(p) > 3 && wide(p) < 8).map(wide)) / 2;
  for (const p of props) assert.ok(Math.min(...xs(p).map(x => Math.abs(x - 24))) > body + 1.5, 'propellers stand clear of the body');
});
test('planes on the map are sized by their length, gently, so small ones still show', () => {
  assert.equal(mapSize(232), 24);
  assert.equal(mapSize(232 / 16), 12);
  const sizes = [232, 200, 125, 104, 65, 55, 40, 28].map(mapSize);
  assert.deepEqual(sizes, [...sizes].sort((a, b) => b - a));
  assert.ok(sizes.at(-1) >= 14);
});
test('each kind of aircraft gets its own drawing', () => {
  const kind = (t, category = 'A3') => kindOf({ t, category, flight: 'TST1' });
  assert.deepEqual(['B744', 'A388', 'B788', 'A332', 'B738', 'A319', 'A320', 'E75L', 'CRJ9', 'BE20', 'C208'].map(t => kind(t)),
    ['quad', 'quad', 'wide', 'wide', 'jet', 'jet', 'jet', 'jet', 'rearjet', 'turboprop', 'turboprop']);
  assert.equal(kind('EC35', 'A7'), 'heli');
  assert.equal(kind('C172', 'A1'), 'light');
});

test('a plane in the window is drawn for the way it is flying', () => {
  const across = d => { const x = [...d.matchAll(/[ML]([\d.-]+) /g)].map(m => +m[1] - 24); return [Math.min(...x), Math.max(...x)]; };
  for (const kind of ['quad', 'wide', 'jet', 'rearjet', 'turboprop', 'light', 'heli']) {
    assert.ok(SHAPES[kind], kind);
    for (const climb of [-8, 0, 12]) {
      for (let turn = 0; turn < 360; turn += 45) assert.doesNotMatch(outline(kind, turn, climb, .34), /NaN|undefined/);
      assert.deepEqual(across(outline(kind, 0, climb, .34)), across(outline(kind, 180, climb, .34)));      // end-on, coming and going match
      const [l, r] = across(outline(kind, 90, climb, .34)), [l2, r2] = across(outline(kind, 270, climb, .34));
      assert.ok(Math.abs(l + r2) < .11 && Math.abs(r + l2) < .11, kind);      // left is right, mirrored
    }
  }
  assert.equal(headingStep(4, 40), 0);
  assert.equal(headingStep(-50, 40), 315);
  assert.equal(headingStep(50, 15), 90);              // too small for a diagonal
  assert.equal(headingStep(25, 40, 0), 0);            // holds on just past halfway
  assert.equal(headingStep(30, 40, 0), 45);
  assert.equal(headingStep(358, 40, 0), 0);
});

test('planes are drawn smaller with distance, counting height as well as miles along the ground', () => {
  assert.ok(Math.abs(drawnSize(125, 4) - 2 * drawnSize(125, 32)) <= 1);        // eight times as far, half the size
  assert.ok(drawnSize(232, 5) <= 46);                                          // a jumbo taking off five miles away doesn't fill the window
  assert.ok(drawnSize(232, 20) > drawnSize(125, 20));
  assert.ok(drawnSize(28, 500) >= 15 && drawnSize(232, 0) <= 60);
});

test('a replay keeps the statistics and leaves out what would identify an owner', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'plane-window-'));
  const at = Date.UTC(2026, 6, 1, 18), rows = [{ at, home: { lat: 40.7774, lon: -111.8882 }, every: 12 },
    { at, metar: [{ icaoId: 'KSLC', visib: '10+', clouds: [{ cover: 'BKN', base: 8000 }] }] }];
  for (let i = 0; i < 4; i++) rows.push({ at: at + i * 12000, ac: [
    { hex: 'abc123', flight: 'N555XX', r: 'N555XX', t: 'C172', category: 'A1', alt_geom: 6500, gs: 90, track: 0, lat: 40.78 + i * 0.005, lon: -111.94 },
    { hex: 'def456', flight: 'TST101', r: 'N101XX', t: 'A320', category: 'A3', alt_geom: 9000, gs: 200, track: 0, lat: 40.75 + i * 0.01, lon: -112 }] });
  const file = path.join(dir, 'made-up.jsonl');
  fs.writeFileSync(file, rows.map(r => JSON.stringify(r)).join('\n'));
  execFileSync(process.execPath, [fileURLToPath(new URL('build-replay.mjs', import.meta.url)), file, path.join(dir, 'out')]);
  const text = fs.readFileSync(path.join(dir, 'out', 'replay.json'), 'utf8'), data = JSON.parse(text);
  const [page, player, outer] = ['page.html', 'replay.js', 'index.html'].map(f => fs.readFileSync(path.join(dir, 'out', f), 'utf8'));
  fs.rmSync(dir, { recursive: true });
  // jonplummer.com's build checks these.
  const title = h => h.match(/<title>(.*?)<\/title>/)[1];
  for (const h of [page, outer]) assert.match(h, /^<!DOCTYPE html>/);
  assert.notEqual(title(page), title(outer));
  assert.doesNotMatch(page, /<form|<div[^>]* aria-label=/);
  new vm.Script(page.match(/<script>([\s\S]*)<\/script>/)[1]);      // it parses, with no name used twice
  // Nothing in it may need the server.
  assert.doesNotMatch(page, /\/setup|(href|src|action)="\//);
  assert.deepEqual([...page.matchAll(/ask\('([^']*)'/g)].map(m => m[1]).sort(), ['/api/hills', '/api/state']);
  for (const [, id] of player.matchAll(/getElementById\('([^']*)'\)/g)) assert.ok(page.includes(`id="${id}"`), id);
  assert.doesNotMatch(text, /N555XX|N101XX|abc123|def456/);
  assert.equal(data.frames.length, 4);
  assert.equal(data.frames[0].weather.ceiling, 8000);
  assert.deepEqual([data.frames[0], data.frames.at(-1)].map(f => f.tally.crossed), [0, 2]);
  assert.deepEqual(data.frames[0].planes.map(p => p.name).sort(), ['Cessna 172', 'TST101']);
});

test('a label names the local airport only when several have airline service', () => {
  const source = fs.readFileSync(new URL('plane-window.mjs', import.meta.url), 'utf8');
  const code = source.slice(source.indexOf('function caption(p)'), source.indexOf('function best()'));
  const caption = new Function('S', code + 'return caption');
  const route = { origin: { city: 'Dallas' }, destination: { city: 'Burbank' } }, out = { origin: { city: 'Burbank' }, destination: { city: 'Dallas' } };
  const one = caption({ airports: [{ label: 'EUG', served: true }, { label: 'Corvallis', served: false }] });
  const several = caption({ airports: [{ label: 'BUR', served: true }, { label: 'Ontario', served: true }] });
  assert.equal(one({ phase: 'arriving', at: 'EUG', route }), 'from Dallas');
  assert.equal(one({ phase: 'departing', at: 'EUG', route: out }), 'to Dallas');
  assert.equal(one({ phase: 'arriving', at: 'Corvallis', route }), 'Dallas to Corvallis');
  assert.equal(several({ phase: 'arriving', at: 'BUR', route }), 'Dallas to BUR');
  assert.equal(several({ phase: 'departing', at: 'BUR', route: out }), 'BUR to Dallas');
  assert.equal(several({ phase: 'passing', route }), 'Dallas to Burbank');
  assert.equal(several({ phase: 'arriving', at: 'BUR', route: null }), '');
});

test('the spare plane feed is used for a minute at a time', () => {
  assert.equal(whichFeed(0, 0, 9e9), 0);
  assert.equal(whichFeed(1, 1000, 31000), 1);
  assert.equal(whichFeed(1, 1000, 61000), 0);
});

test('a height is never shown as below zero', () => {
  const source = fs.readFileSync(new URL('plane-window.mjs', import.meta.url), 'utf8');
  const ft = new Function(source.match(/const ft=.*/)[0] + ';return ft')();
  assert.deepEqual([-240, -20, 30, 60, 1340, 17400].map(n => ft(n).toLocaleString('en-US')), ['0', '0', '0', '100', '1,300', '17,000']);
});

test('names are the ones people use', () => {
  assert.equal(shortAirline('United Parcel Service'), 'UPS');
  assert.equal(shortAirline('Delta Air Lines'), 'Delta');
  assert.equal(typeName({ t: 'C82T' }), 'Cessna Turbo Skylane RG');
  assert.equal(kindOf({ t: 'H60' }), 'heli');
  assert.equal(kindOf({ t: 'DV20', category: 'A2' }), 'light');
  assert.equal(kindOf({ t: 'SF50', category: 'A1' }), 'rearjet');
});

test('a nameless plane right beside a named one is left out as a double', () => {
  const named = { name: 'Black Hawk', lat: 40.78, lon: -111.9, msl: 6000 }, unknown = { ...named, name: 'Unknown type', lat: 40.784, msl: 6300 };
  assert.equal(isDouble(unknown, [named, unknown]), true);
  assert.equal(isDouble(named, [named, unknown]), false);
  assert.equal(isDouble({ ...unknown, msl: 6600 }, [named]), false);
  assert.equal(isDouble({ ...unknown, lat: 40.795 }, [named]), false);
  assert.equal(isDouble(unknown, [{ ...unknown, lat: 40.785 }]), false);
});

test('in a crowd, only small planes you cannot see lose their labels', () => {
  const source = fs.readFileSync(new URL('plane-window.mjs', import.meta.url), 'utf8');
  const code = source.slice(source.indexOf('const isCrowd='), source.indexOf('function best()'));
  const { isCrowd, labeled } = new Function('n', code + 'crowded=isCrowd(n,false);return {isCrowd,labeled}')(13);
  const small = { hex: 'a', light: true, visible: false, overhead: false };
  assert.equal(labeled(small), false);
  assert.equal(labeled(small, { hex: 'a' }), true);
  assert.equal(labeled({ ...small, visible: true }), true);
  assert.equal(labeled({ ...small, overhead: true }), true);
  assert.equal(labeled({ ...small, light: false }), true);
  assert.equal(labeled({ ...small, light: false, visible: true, name: 'Unknown type' }), false);
  assert.deepEqual([isCrowd(12, false), isCrowd(13, false), isCrowd(10, true), isCrowd(9, true)], [false, true, true, false]);
});

test('the day before a recording is filled in between the points its history keeps', () => {
  const trace = { icao: 'abc123', r: 'N1', t: 'A320', timestamp: 1000, trace: [
    [0, 40.7, -111.9, 5000, 200, 0, 0, 0, { flight: 'TST101', category: 'A3' }, 'adsb_icao', 5200],
    [40, 40.8, -111.9, 7000, 200, 0, 0, 0, null, 'adsb_icao', 7200],
    [400, 45, -111.9, 9000, 200, 0, 0, 0, null, 'adsb_icao', 9200]] };
  const points = pointsNear(trace, { lat: 40.75, lon: -111.9 }, 0, 9e9);
  assert.equal(points.length, 2);                                  // the third is far away
  const rows = snapshots([points], 1000e3, 1120e3, 20e3);
  assert.deepEqual(rows.map(r => r.ac.length), [1, 1, 1, 1, 1, 1]);
  assert.equal(rows[1].ac[0].alt_baro, 6000);
  assert.equal(rows[1].ac[0].category, 'A3');
  assert.equal(snapshots([points], 1120e3, 1140e3, 20e3)[0].ac.length, 0);   // lost for over a minute
});

test('the count for the day says what a person could have seen', () => {
  const source = fs.readFileSync(new URL('plane-window.mjs', import.meta.url), 'utf8');
  const tallied = new Function(source.match(/const num=.*/)[0] + source.match(/const tallied=.*/)[0] + 'return tallied')();
  assert.equal(tallied({ spottable: 1468, overhead: 30 }), 'Today: 1,468 planes you could have seen from here, and 30 that flew over.');
  assert.equal(tallied({ spottable: 1, overhead: 0 }), 'Today: 1 plane you could have seen from here, and 0 that flew over.');
});

test('the north arrow turns with the window, and leans with the map when a short screen flattens it', () => {
  const source = fs.readFileSync(new URL('plane-window.mjs', import.meta.url), 'utf8');
  const onMap = new Function(source.match(/const onMap=.*/)[0] + 'return onMap')();
  // Degrees clockwise from straight up, for north on a map that looks this way.
  const north = (facing, flat) => Math.round(onMap(0 - facing, flat));
  assert.deepEqual([0, 45, 90, 270, 315].map(f => north(f, 1)), [0, -45, -90, 90, 45]);
  assert.equal(Math.abs(north(180, 1)), 180);
  assert.equal(north(315, 0.5), 63);                               // half as tall, so it lies closer to level
  assert.deepEqual([north(0, 0.5), north(270, 0.5)], [0, 90]);     // straight up and sideways don't change
});

test('a compass letter gives way to an airport label', () => {
  const source = fs.readFileSync(new URL('plane-window.mjs', import.meta.url), 'utf8');
  const fits = new Function(source.match(/const fits=.*/)[0] + 'return fits')();
  assert.equal(fits(500, []), true);
  assert.deepEqual([470, 490, 500, 540, 570].map(x => fits(x, [500])), [true, false, false, false, true]);
});
