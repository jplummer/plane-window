// Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { AIRPORT, isOverhead, sight, hasLanded, minutesToOver, checkRoute, currentLeg, angleDiff } from './plane-window.mjs';

test('a plane is overhead only when it is both close and low', () => {
  assert.equal(isOverhead({ miles: 0.4, agl: 2500 }), true);
  assert.equal(isOverhead({ miles: 0.4, agl: 34000 }), false);
  assert.equal(isOverhead({ miles: 3, agl: 2500 }), false);
});

test('a route the plane is flying away from is not shown', () => {
  const route = { origin: { icao: 'KSAN', lat: 32.73, lon: -117.19 }, destination: { icao: 'KGEG', lat: 47.62, lon: -117.53 } };
  const over = { lat: 40, lon: -117.4, agl: 33000, eugNm: 300 };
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
  assert.equal(hasLanded('ground', { eugNm: 0, agl: 0, gs: 20 }), true);
  assert.equal(hasLanded(400, { eugNm: 0.3, agl: 30, gs: 15 }), true);
  assert.equal(hasLanded(500, { eugNm: 0.5, agl: 130, gs: 125 }), false);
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
  const [lga, ord, here] = ['KLGA', 'KORD', AIRPORT.icao].map(icao => ({ icao, lat: 0, lon: 0 }));
  const legs = [{ origin: lga, destination: ord }, { origin: ord, destination: here }];
  assert.equal(currentLeg(legs, { agl: 2000, eugNm: 5, track: 0 }, 'arriving').origin, ord);
  assert.equal(currentLeg(legs, { agl: 2000, eugNm: 5, track: 0 }, 'departing'), null);
});
