/* ============================================================
   Test: saved progress. Old saves (only "hrHighScore") and broken
   data must work, nobody loses a car, missions pay out correctly.
   ============================================================ */

'use strict';

const assert = require('assert');
const THREE = require('./three-stub');
const { loadBrowserModule } = require('./load-browser-module');

function storage(values = {}) {
  const map = new Map(Object.entries(values));
  return { getItem: k => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)) };
}
const load = values => loadBrowserModule('js/progress.js', 'Progress', { localStorage: storage(values) });
const Cars = loadBrowserModule('js/cars.js', 'Cars', { THREE });
const carById = id => Cars.defs.find(c => c.id === id);

// Save of the old version: record stays, the five old cars are free
let P = load({ hrHighScore: '1234' });
assert.strictEqual(P.getRecord(), 1234);
['red', 'teal1', 'teal2', 'purple1', 'purple2'].forEach(id => assert.ok(P.isOwned(carById(id)), `car "${id}" must stay available`));
assert.strictEqual(P.isOwned(carById('monster')), false);
assert.strictEqual(P.missionList().length, 3);

// Broken data
for (const bad of ['', '{', 'null', '[]', '7', '"x"', '{"coins":"a","owned":5,"missions":{"a":1},"levels":null,"next":-3}',
  '{"coins":-5,"missions":[null,{"type":"nope"},{"type":"toString"},{"type":"coins","value":"x"},{"type":"coins"}],"next":1e9}']) {
  P = load({ hrHighScore: 'abc', hrProgress: bad });
  assert.strictEqual(P.getRecord(), 0);
  assert.strictEqual(P.data.coins, 0, `coins with ${bad}`);
  assert.strictEqual(new Set(P.missionList().map(m => m.type)).size, 3, `three different missions with ${bad}`);
}

// Blocked storage must not stop the game
P = loadBrowserModule('js/progress.js', 'Progress', { localStorage: { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } } });
P.save();
assert.strictEqual(P.getRecord(), 0);

// Buying
P = load({ hrProgress: '{"coins":120}' });
assert.strictEqual(P.buy(carById('monster')), false, 'too expensive');
assert.strictEqual(P.buy(carById('ice')), true);
assert.strictEqual(P.data.coins, 20);
assert.strictEqual(P.buy(carById('ice')), false, 'never pay twice');
P.load();
assert.ok(P.isOwned(carById('ice')), 'purchase is saved');

// Missions: sum over events, reward, replacement, harder next time
P = load();
assert.deepStrictEqual(P.report('coins', 29), []);
const done = P.report('coins', 1);
assert.strictEqual(done.length, 1);
assert.strictEqual(P.data.coins, done[0].reward);
assert.strictEqual(P.missionList().length, 3);
assert.ok(!P.missionList().some(m => m.type === 'coins'), 'a solved mission makes room for another one');
assert.ok(P.goalOf('coins', 1) > P.goalOf('coins', 0));
assert.deepStrictEqual(P.report('coins', 999), [], 'inactive missions do not count');
P.report('distance', 0.9);
P.startRun();
assert.deepStrictEqual(P.report('distance', 0.9), [], 'a one-run mission starts again with every run');

// Goals grow with every level and stay reachable
Object.keys(P.MISSIONS).forEach(type => {
  for (let level = 0; level < 30; level++) assert.ok(P.goalOf(type, level + 1) >= P.goalOf(type, level) && P.goalOf(type, level) > 0);
});
assert.ok(P.goalOf('speed', 50) <= 300);

console.log('OK: progress — old, missing and broken saves, garage and missions.');
