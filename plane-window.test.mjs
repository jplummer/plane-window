// Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { isOverhead, checkRoute, angleDiff } from './plane-window.mjs';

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
