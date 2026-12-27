/* ============================================================
   THREE.js for the automated tests: the vendored library itself.
   Building the scene graph and geometry needs no WebGL/browser, so
   the tests run the same code as the game. Only Fog is replaced by
   a plain record, so tests can compare its raw color value.
   ============================================================ */

'use strict';

const real = require('../vendor/three-r128.min.js');

module.exports = Object.assign({}, real, {
  Fog: class { constructor(color, near, far) { this.color = color; this.near = near; this.far = far; } },
  FogExp2: class { constructor(color, density) { this.color = color; this.density = density; } },
});
