/* ============================================================
   Highway Rush – Traffic System
   ============================================================ */

const Traffic = (() => {

  const NPC_COLORS = [0xd8412f, 0x2f6fc4, 0x3d9a5c, 0xf2f2ee, 0x23282f, 0xe8a52a, 0x9aa5ae, 0x6b4a9a];

  // Vehicle mix per track. "car" types are built by Cars.buildTrafficCar().
  const MIX = {
    city: ['hatch', 'hatch', 'limo', 'limo', 'taxi', 'van', 'bus', 'truck', 'motorcycle'],
    nature: ['hatch', 'hatch', 'limo', 'van', 'tractor', 'tractor', 'truck', 'motorcycle'],
    night: ['hatch', 'limo', 'limo', 'taxi', 'taxi', 'van', 'truck', 'motorcycle'],
  };
  const SIZE = {
    hatch: [1.66, 3.5], limo: [1.7, 4.0], taxi: [1.7, 4.0], van: [1.85, 4.4], tractor: [1.9, 3.3],
    bus: [2.15, 8.2], truck: [2.2, 7.6], motorcycle: [0.7, 2.2],
  };
  const FIXED_COLOR = { taxi: 0xf4e3b0, bus: 0xd8412f, tractor: 0x3d8a3a };
  const SLOW = { truck: true, bus: true, tractor: true };

  // Spawn configuration
  const DEFAULT_SPAWN_Z = -80;   // spawn distance ahead
  const DESPAWN_Z = 24;  // despawn behind player
  // Minimum bumper-to-bumper gap enforced between two vehicles sharing a
  // lane, on top of their combined half-lengths — prevents NPC cars from
  // ever visually overlapping/driving through one another.
  const MIN_FOLLOW_GAP = 3;
  // A lane is considered "busy" (won't be used for a new spawn) if it
  // already has a vehicle within this distance of the spawn point.
  const SPAWN_CLEARANCE = 18;
  const PLAYER_Z = 2;
  const PLAYER_HALF = 1.8;
  // Time a player needs to notice a gap and change one lane.
  const LANE_CHANGE_TIME = 0.5;
  const NEAR_MISS_TIME = 0.75;

  let vehicles = [];
  let knocked = [];
  let pool = new Map();
  let scene = null;
  let spawnTimer = 0;
  let spawnInterval = 1.8; // seconds between spawns
  let laneCount = 4;
  let spawnZ = DEFAULT_SPAWN_Z;
  let mix = MIX.city;

  function init(sceneRef, opts = {}) {
    if (scene) reset();
    scene = sceneRef;
    spawnZ = opts.spawnZ || DEFAULT_SPAWN_Z;
    mix = MIX[opts.track] || MIX.city;
    spawnTimer = 0;
    // The road is already busy in the distance when the run starts.
    if (opts.prewarmSpeed) {
      for (let z = -105; z > spawnZ; z -= 24) spawnVehicle(opts.prewarmSpeed, z);
    }
  }

  function reset() {
    vehicles.concat(knocked).forEach(retire);
    vehicles = [];
    knocked = [];
    spawnTimer = 0;
    spawnInterval = 1.8;
  }

  // ---------- Pooling: a mesh that leaves the road waits for its next trip ----------
  function takeMesh(type, color) {
    const key = type + color;
    const waiting = pool.get(key);
    if (waiting && waiting.length) return waiting.pop();
    if (type === 'truck') return Cars.buildTruck(color);
    if (type === 'motorcycle') return Cars.buildMotorcycle(color);
    return Cars.buildTrafficCar(color, type);
  }
  function retire(v) {
    scene.remove(v.mesh);
    setBrake(v, false);
    const key = v.type + v.color;
    if (!pool.has(key)) pool.set(key, []);
    pool.get(key).push(v.mesh);
  }
  function setBrake(v, on) {
    if (v.brake === on) return;
    v.brake = on;
    if (v.mesh.userData && v.mesh.userData.setBrake) v.mesh.userData.setBrake(on);
  }

  // ---------- Forecast: keep the road passable ----------
  // Every vehicle drives at a fixed share of the road speed, so it is known
  // after how many meters of road the player will be next to it.
  function arrivalOf(z, length, ratio) {
    const reach = length / 2 + PLAYER_HALF;
    return { from: (PLAYER_Z - z - reach) / (1 - ratio), to: (PLAYER_Z - z + reach) / (1 - ratio) };
  }

  function forecast(extra) {
    const lanes = [];
    for (let lane = 0; lane < laneCount; lane++) {
      const list = vehicles.filter(v => v.lane === lane).map(v => ({ z: v.mesh.position.z, length: v.length, ratio: v.ratio }));
      if (extra && extra.lane === lane) list.push(extra);
      list.sort((a, b) => b.z - a.z);
      const spans = [];
      let ahead = null;
      list.forEach(v => {
        const s = arrivalOf(v.z, v.length, v.ratio);
        s.ratio = v.ratio;
        // A faster-closing vehicle queues up behind the one ahead of it and
        // from then on passes the player at that one's pace.
        if (ahead) {
          const earliest = ahead.to + MIN_FOLLOW_GAP / (1 - ahead.ratio) - PLAYER_HALF * 2 / (1 - ahead.ratio);
          const latest = ahead.to + (v.length + MIN_FOLLOW_GAP) / (1 - ahead.ratio);
          if (s.from < earliest) s.from = earliest;
          if (s.to < latest) { s.to = latest; s.ratio = ahead.ratio; }
        }
        spans.push(s);
        ahead = s;
      });
      lanes.push(spans);
    }
    return lanes;
  }

  // Is there a way through for someone who needs "change" meters per lane change?
  function isPassable(lanes, change) {
    const STEP = 2;
    let end = 0;
    lanes.forEach(spans => spans.forEach(s => { if (s.to > end) end = s.to; }));
    const blockedAt = (lane, s) => lanes[lane].some(b => s >= b.from && s <= b.to);
    const free = [], reach = [];
    for (let l = 0; l < lanes.length; l++) {
      free[l] = blockedAt(l, 0) ? -1 : change;
      reach[l] = free[l] >= 0 ? change : -1;
    }
    for (let s = STEP; s <= end + STEP; s += STEP) {
      for (let l = 0; l < lanes.length; l++) {
        if (blockedAt(l, s)) { free[l] = -1; reach[l] = -1; }
        else {
          free[l] = free[l] < 0 ? 0 : free[l] + STEP;
          if (reach[l] >= 0) reach[l] += STEP;
        }
      }
      const arrivals = [];
      for (let l = 0; l < lanes.length; l++) {
        if (reach[l] >= 0 || free[l] < change) continue;
        if ((l > 0 && reach[l - 1] >= change) || (l < lanes.length - 1 && reach[l + 1] >= change)) arrivals.push(l);
      }
      arrivals.forEach(l => { reach[l] = 0; });
      if (reach.every(r => r < 0)) return false;
    }
    return true;
  }

  // True if no vehicle is next to the player in this lane between two road distances.
  function isLaneClear(lane, from, to, lanes) {
    return (lanes || forecast())[lane].every(s => s.to < from || s.from > to);
  }

  function spawnVehicle(speed, z = spawnZ) {
    // Avoid spawning on top of / just behind a vehicle already near the
    // spawn point in the same lane (that used to let two NPCs overlap
    // immediately and "phase" through each other for the first few frames).
    const availableLanes = [];
    for (let lane = 0; lane < laneCount; lane++) {
      const blocked = vehicles.some(v => v.lane === lane && v.mesh.position.z < z + SPAWN_CLEARANCE);
      if (!blocked) availableLanes.push(lane);
    }

    // Try lanes in random order until one leaves a way through for the player.
    while (availableLanes.length) {
      const lane = availableLanes.splice(Math.floor(Math.random() * availableLanes.length), 1)[0];
      const type = mix[Math.floor(Math.random() * mix.length)];
      const [width, length] = SIZE[type];
      const ratio = (SLOW[type] ? 0.3 : 0.38) + Math.random() * 0.2; // NPC drives slower than road scroll
      if (!isPassable(forecast({ lane, z, length, ratio }), speed * LANE_CHANGE_TIME)) continue;

      const color = FIXED_COLOR[type] || NPC_COLORS[Math.floor(Math.random() * NPC_COLORS.length)];
      const mesh = takeMesh(type, color);
      mesh.position.set(Tracks.getLaneX(lane), 0, z);
      // Models look along +Z; everyone here drives away from the camera.
      mesh.rotation.x = 0;
      mesh.rotation.y = Math.PI;
      mesh.rotation.z = 0;
      scene.add(mesh);
      vehicles.push({ mesh, lane, type, color, ratio, width, length, passed: false, close: false, brake: false, wobble: Math.random() * 6 });
      return;
    }
  }

  // player: { x, onNearMiss } – optional
  function update(dt, roadSpeed, difficulty, player) {
    spawnTimer -= dt;
    // Traffic gets denser faster as difficulty rises (lower floor, steeper ramp).
    spawnInterval = Math.max(0.45, 1.65 - difficulty * 0.12);

    if (spawnTimer <= 0 && roadSpeed > 1) {
      spawnVehicle(roadSpeed);
      spawnTimer = spawnInterval;
    }

    for (let i = vehicles.length - 1; i >= 0; i--) {
      const v = vehicles[i];
      const closing = roadSpeed * (1 - v.ratio);
      // Move toward player (relative to road scroll)
      v.mesh.position.z += closing * dt;
      v.wobble += dt * 9;
      v.mesh.position.y = roadSpeed > 1 ? Math.sin(v.wobble) * 0.012 : 0;

      if (player && closing > 1) {
        const gap = PLAYER_Z - v.mesh.position.z - v.length / 2 - PLAYER_HALF;
        const inPath = Math.abs(v.mesh.position.x - player.x) < (v.width + 1.6) / 2;
        if (inPath && gap > -0.5 && gap / closing < NEAR_MISS_TIME) v.close = true;
      }

      // Whoosh when passing the player
      if (!v.passed && v.mesh.position.z - v.length / 2 > PLAYER_Z) {
        v.passed = true;
        Audio.sfxPassingCar();
        if (v.close && player && player.onNearMiss) player.onNearMiss(v);
      }

      // Despawn
      if (v.mesh.position.z > DESPAWN_Z) {
        retire(v);
        vehicles.splice(i, 1);
      }
    }

    resolveSameLaneOverlaps();
    updateKnocked(dt, roadSpeed);
  }

  // Prevent NPC vehicles sharing a lane from ever overlapping/driving
  // through each other: each vehicle is clamped to stay at least
  // MIN_FOLLOW_GAP (plus combined half-lengths) behind whichever vehicle is
  // immediately ahead of it in the same lane. Because it re-clamps every
  // frame against the leader's current (already-clamped) position, a whole
  // queue of vehicles bunches up smoothly instead of popping or overlapping.
  function resolveSameLaneOverlaps() {
    const byLane = new Map();
    vehicles.forEach(v => {
      if (!byLane.has(v.lane)) byLane.set(v.lane, []);
      byLane.get(v.lane).push(v);
    });

    byLane.forEach(laneVehicles => {
      // Ahead = larger z (closer to the camera / further along the road).
      laneVehicles.sort((a, b) => a.mesh.position.z - b.mesh.position.z);
      for (let i = laneVehicles.length - 1; i > 0; i--) {
        const leader = laneVehicles[i];
        const follower = laneVehicles[i - 1];
        const minGap = leader.length / 2 + follower.length / 2 + MIN_FOLLOW_GAP;
        const maxFollowerZ = leader.mesh.position.z - minGap;
        // The nearer car has caught up with a slower one in front of it: it brakes.
        setBrake(leader, follower.mesh.position.z > maxFollowerZ - 2);
        if (follower.mesh.position.z > maxFollowerZ) {
          follower.mesh.position.z = maxFollowerZ;
        }
      }
    });
  }

  // ---------- Bumped vehicles hop off the road like toy cars ----------
  function knock(v, direction, strength = 1) {
    const i = vehicles.indexOf(v);
    if (i < 0) return;
    vehicles.splice(i, 1);
    setBrake(v, true);
    Object.assign(v, { vx: direction * 11 * strength, vy: 7 * strength, spin: direction * -4 * strength, life: 2.2 });
    knocked.push(v);
  }
  function updateKnocked(dt, roadSpeed) {
    for (let i = knocked.length - 1; i >= 0; i--) {
      const v = knocked[i], m = v.mesh;
      v.life -= dt;
      v.vy -= 20 * dt;
      m.position.x += v.vx * dt;
      m.position.y = Math.max(0, m.position.y + v.vy * dt);
      m.position.z += roadSpeed * 0.2 * dt;
      m.rotation.y += v.spin * dt;
      if (m.position.y === 0) { v.vy = Math.abs(v.vy) * 0.3; v.vx *= 1 - 3 * dt; v.spin *= 1 - 3 * dt; }
      if (v.life <= 0 && roadSpeed > 1) { retire(v); knocked.splice(i, 1); }
    }
  }

  function clearBehind(z) {
    vehicles = vehicles.filter(v => v.mesh.position.z - v.length / 2 < z || retire(v));
    knocked = knocked.filter(v => v.mesh.position.z < z || retire(v));
  }

  // Returns list of vehicles with collision box info
  function getVehicles() {
    return vehicles.map(v => ({
      x: v.mesh.position.x,
      z: v.mesh.position.z,
      width: v.width,
      length: v.length,
    }));
  }

  // Returns the vehicle that was hit, or null
  function checkCollision(playerX, playerZ, playerWidth, playerLength) {
    for (const v of vehicles) {
      const dx = Math.abs(v.mesh.position.x - playerX);
      const dz = Math.abs(v.mesh.position.z - playerZ);
      if (dx < (v.width / 2 + playerWidth / 2) * 0.85 &&
          dz < (v.length / 2 + playerLength / 2) * 0.85) {
        return v;
      }
    }
    return null;
  }

  function poolSize() {
    let n = vehicles.length + knocked.length;
    pool.forEach(list => { n += list.length; });
    return n;
  }

  return { init, reset, update, knock, clearBehind, getVehicles, checkCollision, isLaneClear, forecast, isPassable, poolSize };
})();
