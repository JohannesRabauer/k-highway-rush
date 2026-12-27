/* ============================================================
   Highway Rush – Camera Rig
   Pure numbers, no Three.js: where the chase camera sits for a given
   screen shape. Phones in portrait get a wider lens and follow the car
   more closely, so the outer lanes never leave the picture.
   ============================================================ */

const CameraRig = (() => {

  const PLAYER_Z = 2;
  const lerp = (a, b, t) => a + (b - a) * t;

  // aspect = width / height, boost = 0..1 (nitro widens the lens)
  function chase(aspect, boost = 0) {
    const t = Math.min(1, Math.max(0, (1.25 - aspect) / 0.75)); // 0 landscape, 1 tall phone
    return {
      fov: lerp(58, 74, t) + boost * 11,
      y: lerp(5.6, 7.2, t),
      z: lerp(13, 15.2, t) - boost * 0.9,
      lookZ: lerp(-15, -12, t),
      follow: lerp(0.45, 0.8, t),
    };
  }

  // Closest point of the road that can appear at the bottom edge of the screen.
  function closestVisibleGroundZ(rig) {
    const tilt = Math.atan2(rig.y, rig.z - rig.lookZ);
    const bottom = tilt + (rig.fov / 2) * Math.PI / 180;
    return rig.z - rig.y / Math.tan(bottom);
  }

  // How far left/right of the camera axis you can see at the player's car.
  function halfWidthAtPlayer(rig, aspect) {
    const depth = Math.hypot(rig.y, rig.z - PLAYER_Z) * Math.cos(Math.atan2(rig.y, rig.z - PLAYER_Z) - Math.atan2(rig.y, rig.z - rig.lookZ));
    return depth * Math.tan((rig.fov / 2) * Math.PI / 180) * aspect;
  }

  return { PLAYER_Z, chase, closestVisibleGroundZ, halfWidthAtPlayer };
})();
