// Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { lookAround, workOut, offCenterline, phaseOf, isOverhead, sight, hasLanded, minutesToOver, checkRoute, currentLeg, angleDiff } from './plane-window.mjs';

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

test('a plane below the horizon is in the window, but only as a ghost', () => {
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
