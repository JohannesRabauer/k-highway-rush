/* ============================================================
   Highway Rush – Coins & Power-ups
   Coins are only placed where no vehicle will be next to the player,
   so a line of coins always shows a safe way through the traffic.
   ============================================================ */

const Pickups = (() => {

  const MAX_COINS = 72;
  const SPAWN_AHEAD = 185;       // meters in front of the player
  const COIN_GAP = 4.2;
  const PLAYER_Z = 2;
  const REMOVE_Z = 16;
  const MAGNET_RANGE = 26;
  const SAFETY = 5;              // free road before and after a coin line
  const POWER_TYPES = ['shield', 'magnet', 'slow'];

  let scene = null;
  let coinMesh = null;
  let coins = [];
  let powers = [];
  const powerMeshes = {};
  let untilNext = 0;
  let untilPower = 0;
  let powerIndex = 0;
  let time = 0;
  let dummy = null;

  function buildCoin() {
    const parts = [
      Geo.cyl(0.62, 0.62, 0.14, 20, 0xffc928, 0, 0, 0, Math.PI / 2),
      Geo.cyl(0.47, 0.47, 0.18, 20, 0xffe27a, 0, 0, 0, Math.PI / 2),
    ];
    const star = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const a = i * Math.PI / 5 + Math.PI / 2, r = i % 2 ? 0.14 : 0.33;
      if (i) star.lineTo(Math.cos(a) * r, Math.sin(a) * r); else star.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    parts.push(Geo.tint(new THREE.ExtrudeGeometry(star, { depth: 0.23, bevelEnabled: false }).translate(0, 0, -0.115), 0xf09a10));
    return Geo.merge(parts);
  }

  function buildPower(type) {
    const parts = [];
    if (type === 'shield') {
      const s = new THREE.Shape();
      s.moveTo(0, 0.7); s.quadraticCurveTo(0.35, 0.52, 0.6, 0.5); s.quadraticCurveTo(0.62, -0.3, 0, -0.72); s.quadraticCurveTo(-0.62, -0.3, -0.6, 0.5); s.quadraticCurveTo(-0.35, 0.52, 0, 0.7);
      parts.push(Geo.tint(new THREE.ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: false }).translate(0, 0, -0.08), 0xffffff));
      parts.push(Geo.tint(new THREE.ExtrudeGeometry(s, { depth: 0.26, bevelEnabled: false }).translate(0, 0, -0.13).scale(0.78, 0.78, 1), 0x1f7be0));
    } else if (type === 'magnet') {
      parts.push(Geo.tint(new THREE.TorusGeometry(0.42, 0.17, 8, 16, Math.PI).rotateZ(Math.PI), 0xe5322b));
      [-1, 1].forEach(s => parts.push(Geo.cyl(0.17, 0.17, 0.42, 10, 0xe5322b, s * 0.42, 0.2, 0), Geo.cyl(0.175, 0.175, 0.24, 10, 0xf4f6f8, s * 0.42, 0.5, 0)));
    } else {
      parts.push(Geo.cyl(0.62, 0.62, 0.18, 22, 0x7a3fd0, 0, 0, 0, Math.PI / 2), Geo.cyl(0.5, 0.5, 0.22, 22, 0xffffff, 0, 0, 0, Math.PI / 2));
      parts.push(Geo.box(0.08, 0.38, 0.28, 0x16202b, 0, 0.15, 0), Geo.box(0.28, 0.08, 0.28, 0x16202b, 0.11, 0, 0), Geo.cyl(0.11, 0.11, 0.16, 8, 0x7a3fd0, 0, 0.72, 0));
    }
    const group = new THREE.Group();
    const icon = new THREE.Mesh(Geo.merge(parts), new THREE.MeshPhongMaterial({ vertexColors: true, emissive: 0x333333, shininess: 80 }));
    const color = { shield: 0x5bb4ff, magnet: 0xff7a6a, slow: 0xb98aff }[type];
    const bubble = new THREE.Mesh(new THREE.SphereGeometry(1.15, 20, 14), new THREE.MeshPhongMaterial({ color, transparent: true, opacity: 0.28, shininess: 200, specular: 0xffffff, depthWrite: false, emissive: color, emissiveIntensity: 0.35 }));
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.45, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, depthWrite: false }));
    ring.position.y = -1.2;
    bubble.renderOrder = 4;
    group.add(icon, bubble, ring);
    group.visible = false;
    group.userData.icon = icon;
    return group;
  }

  // Meshes are built once and kept for the whole visit.
  function init(sceneRef) {
    scene = sceneRef;
    if (!coinMesh) {
      dummy = new THREE.Object3D();
      coinMesh = new THREE.InstancedMesh(buildCoin(), new THREE.MeshPhongMaterial({ vertexColors: true, emissive: 0x4a2c00, shininess: 120, specular: 0xffffff }), MAX_COINS);
      coinMesh.frustumCulled = false;
      POWER_TYPES.forEach(t => { powerMeshes[t] = buildPower(t); });
      scene.add(coinMesh);
      POWER_TYPES.forEach(t => scene.add(powerMeshes[t]));
    }
    reset();
  }

  function reset() {
    coins = [];
    powers.forEach(p => { p.mesh.visible = false; });
    powers = [];
    untilNext = 0;
    untilPower = 260;
    powerIndex = Math.floor(Math.random() * POWER_TYPES.length);
    if (coinMesh) coinMesh.count = 0;
  }

  // The first coins already wait a few seconds down the road.
  function prewarm() {
    let at = 75;
    while (at < SPAWN_AHEAD) at += spawnPattern(at);
    untilNext = at - SPAWN_AHEAD;
  }

  function addLine(lane, start, n) {
    for (let i = 0; i < n && coins.length < MAX_COINS; i++) {
      coins.push({ x: Tracks.getLaneX(lane), y: 0.95, z: PLAYER_Z - start - i * COIN_GAP, pull: 0 });
    }
  }

  function clearLanes(from, to) {
    const lanes = Traffic.forecast();
    const result = [];
    for (let l = 0; l < Tracks.LANE_COUNT; l++) if (Traffic.isLaneClear(l, from - SAFETY, to + SAFETY, lanes)) result.push(l);
    return result;
  }

  function spawnPattern(at = SPAWN_AHEAD) {
    const n = 5 + Math.floor(Math.random() * 3);
    const length = (n - 1) * COIN_GAP;
    const lanes = clearLanes(at, at + length);
    if (!lanes.length) return 20;
    const lane = lanes[Math.floor(Math.random() * lanes.length)];

    if (untilPower <= 0) {
      const type = POWER_TYPES[powerIndex];
      const mesh = powerMeshes[type];
      powerIndex = (powerIndex + 1) % POWER_TYPES.length;
      if (!mesh.visible) {
        untilPower = 330 + Math.random() * 160;
        mesh.position.set(Tracks.getLaneX(lane), 1.3, PLAYER_Z - at);
        mesh.visible = true;
        powers.push({ type, mesh });
        return 40;
      }
    }

    addLine(lane, at, n);
    // Sometimes the trail leads on into the next lane.
    const second = at + length + 14;
    const next = clearLanes(second - 8, second + 3 * COIN_GAP).filter(l => Math.abs(l - lane) === 1);
    if (next.length && Math.random() < 0.6) {
      addLine(next[Math.floor(Math.random() * next.length)], second, 4);
      return length + 70 + Math.random() * 25;
    }
    return length + 38 + Math.random() * 30;
  }

  // Returns what was collected in this frame: { coins: [{x,y,z}], powers: ['shield', …] }
  function update(dt, roadSpeed, playerX, magnet, spawning = true) {
    time += dt;
    const move = roadSpeed * dt;
    const got = { coins: [], powers: [] };
    for (let i = coins.length - 1; i >= 0; i--) {
      const c = coins[i];
      c.z += move;
      if (magnet && c.z > PLAYER_Z - MAGNET_RANGE && c.z < PLAYER_Z + 4) c.pull = Math.min(1, c.pull + dt * 2.5);
      if (c.pull > 0) {
        const k = Math.min(1, dt * 14 * c.pull);
        c.x += (playerX - c.x) * k;
        c.z += (PLAYER_Z - c.z) * k * 0.6;
      }
      if (Math.abs(c.x - playerX) < 1.45 && Math.abs(c.z - PLAYER_Z) < 2.3) {
        got.coins.push(c);
        coins.splice(i, 1);
      } else if (c.z > REMOVE_Z) coins.splice(i, 1);
    }
    for (let i = powers.length - 1; i >= 0; i--) {
      const p = powers[i], pos = p.mesh.position;
      pos.z += move;
      p.mesh.userData.icon.rotation.y = time * 2.2;
      pos.y = 1.35 + Math.sin(time * 3) * 0.12;
      const hit = Math.abs(pos.x - playerX) < 1.7 && Math.abs(pos.z - PLAYER_Z) < 2.6;
      if (hit) got.powers.push(p.type);
      if (hit || pos.z > REMOVE_Z) { p.mesh.visible = false; powers.splice(i, 1); }
    }

    // After moving: new coins must fit the traffic positions of this very frame.
    if (spawning) {
      untilNext -= move;
      untilPower -= move;
      if (untilNext <= 0) untilNext = spawnPattern();
    }

    coins.forEach((c, i) => {
      dummy.position.set(c.x, c.y + Math.sin(time * 4 + c.z * 0.25) * 0.1, c.z);
      dummy.rotation.y = time * 3.4 + c.z * 0.12;
      dummy.updateMatrix();
      coinMesh.setMatrixAt(i, dummy.matrix);
    });
    coinMesh.count = coins.length;
    coinMesh.instanceMatrix.needsUpdate = true;
    return got;
  }

  function getCoins() { return coins.map(c => ({ x: c.x, z: c.z })); }

  return { init, reset, prewarm, update, getCoins, POWER_TYPES };
})();
