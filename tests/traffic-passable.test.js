/* ============================================================
   Test: traffic must never form a wall. There is always at least
   one lane a player can reach in time, at every speed.
   Also: coins are never placed where a vehicle will be, so a line
   of coins can be followed safely.

   The check does not use the forecast of js/traffic.js: it replays
   the real positions frame by frame with the real collision boxes.
   ============================================================ */

'use strict';

const assert = require('assert');
const THREE = require('./three-stub');
const { loadBrowserModule } = require('./load-browser-module');

const mesh = () => ({
  position: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } },
  rotation: { x: 0, y: 0, z: 0 },
});
const Cars = { buildTruck: mesh, buildMotorcycle: mesh, buildTrafficCar: mesh };
const Audio = { sfxPassingCar() {} };
const Tracks = loadBrowserModule('js/tracks.js', 'Tracks', { THREE });
const Traffic = loadBrowserModule('js/traffic.js', 'Traffic', { Cars, Tracks, Audio });
const Pickups = loadBrowserModule('js/pickups.js', 'Pickups', { THREE, Tracks, Traffic });

// Repeatable traffic: a seeded random generator, so a failure can be replayed.
let seed = 1;
Math.random = () => {
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
if (process.env.SEED) seed = Number(process.env.SEED);

const LANES = Tracks.LANE_COUNT;
const DT = 1 / 30;
const CHANGE_FRAMES = Math.ceil(3.5 / 12.5 / DT); // one lane with the slowest steering

let frames = 0, coinsSeen = 0, mostVehicles = 0;

function drive(track, speedAt, seconds) {
  const scene = new THREE.Scene();
  // Fake meshes have no children, so the scene only needs to accept them.
  const road = { add() {}, remove() {} };
  Traffic.init(road, { track, spawnZ: -200, prewarmSpeed: speedAt(0) });
  Pickups.init(scene);
  Pickups.reset();
  Pickups.prewarm();
  // since[l]: frames the lane has been free, reach[l]: frames a player could have been there
  const since = new Array(LANES).fill(99), reach = new Array(LANES).fill(99);

  for (let f = 0; f * DT < seconds; f++) {
    const t = f * DT;
    const speed = speedAt(t);
    Traffic.update(DT, speed, t / 22);
    // The "player" is far off the road here, so no coin is collected.
    Pickups.update(DT, speed, 999, false);
    frames++;
    mostVehicles = Math.max(mostVehicles, Traffic.getVehicles().length);

    for (let l = 0; l < LANES; l++) {
      if (Traffic.checkCollision(Tracks.getLaneX(l), 2, 1.6, 3.6)) since[l] = reach[l] = -1;
      else { since[l]++; if (reach[l] >= 0) reach[l]++; }
    }
    const next = [];
    for (let l = 0; l < LANES; l++) {
      if (reach[l] < 0 && since[l] >= CHANGE_FRAMES && [l - 1, l + 1].some(n => n >= 0 && n < LANES && reach[n] >= CHANGE_FRAMES)) next.push(l);
    }
    next.forEach(l => { reach[l] = 0; });
    assert.ok(reach.some(r => r >= 0), `No way through on "${track}" after ${t.toFixed(1)} s at ${speed.toFixed(0)} m/s`);

    Pickups.getCoins().filter(c => Math.abs(c.z - 2) < speed * DT).forEach(c => {
      coinsSeen++;
      assert.ok(!Traffic.checkCollision(c.x, 2, 1.6, 3.6), `A coin on "${track}" led into a vehicle after ${t.toFixed(1)} s`);
    });
  }
}

// Same speed curve as js/game.js, for the slowest and the fastest car, with nitro in between
const curve = (factor, nitro) => t => (20 + 50 * (1 - Math.exp(-t / 170))) * factor * (nitro && t % 25 < 5 ? 1.6 : 1);
for (const track of ['city', 'nature', 'night']) {
  for (let i = 0; i < 5; i++) {
    drive(track, curve(0.94, false), 300);
    drive(track, curve(1.15, true), 300);
  }
}

assert.ok(coinsSeen > 500, `expected many coins, saw ${coinsSeen}`);
console.log(`OK: traffic-passable — ${frames} frames, up to ${mostVehicles} vehicles, always a way through; ${coinsSeen} coin checks, all safe.`);
