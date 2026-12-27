/* ============================================================
   Regression test: the chase camera changes with the screen shape
   and with the nitro. For every combination
   - lane markings are recycled only behind the visible area, and
   - the car stays completely in the picture in the outer lanes
     (on tall phones it used to be cut off at the edge).
   ============================================================ */

'use strict';

const assert = require('assert');
const THREE = require('./three-stub');
const { loadBrowserModule } = require('./load-browser-module');

const CameraRig = loadBrowserModule('js/camera.js', 'CameraRig');
const Tracks = loadBrowserModule('js/tracks.js', 'Tracks', { THREE });

const HALF_DASH = 1.75;
const HALF_CAR = 0.95;
let checked = 0;

for (const aspect of [360 / 740, 390 / 844, 360 / 640, 3 / 4, 1, 1000 / 650, 844 / 390, 1366 / 768, 21 / 9]) {
  for (const boost of [0, 0.5, 1]) {
    const rig = CameraRig.chase(aspect, boost);
    const nearest = CameraRig.closestVisibleGroundZ(rig);
    assert.ok(
      nearest + HALF_DASH < Tracks.ROAD_RECYCLE_VISIBLE_LIMIT_Z,
      `aspect ${aspect.toFixed(2)}, boost ${boost}: road is visible up to z=${nearest.toFixed(1)}, markings would vanish in view`
    );
    const outer = Tracks.getLaneX(Tracks.LANE_COUNT - 1);
    const edge = outer * (1 - rig.follow) + HALF_CAR;
    const half = CameraRig.halfWidthAtPlayer(rig, aspect);
    assert.ok(edge < half, `aspect ${aspect.toFixed(2)}, boost ${boost}: car reaches ${edge.toFixed(2)}, only ${half.toFixed(2)} visible`);
    checked++;
  }
}

console.log(`OK: camera-rig — ${checked} screen shapes and boost levels checked.`);
