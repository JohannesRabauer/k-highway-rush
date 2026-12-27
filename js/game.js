/* ============================================================
   Highway Rush – Core Game Engine
   One renderer, one scene and one loop for everything: menu, garage,
   driving, crash. Meshes are built once and reused by every run.
   ============================================================ */

const Game = (() => {

  // ---- State ----
  let state = 'idle'; // idle (menu) | running | paused | crash | dead
  let view = 'start'; // menu camera: start | garage | track | over
  let run = null;     // everything about the current run
  let highScore = Progress.getRecord();
  let callbacks = {};

  // ---- Three.js ----
  let renderer = null, scene = null, camera = null;
  let envData = null, trackDef = null;
  let playerMesh = null, carDef = null;
  let gate = null;
  const carMeshes = new Map();
  let lastTime = 0;
  let clock = 0;
  let needsRender = true;

  // ---- Player ----
  const PLAYER_Z = CameraRig.PLAYER_Z; // player stays at fixed Z (camera-relative)
  const PLAYER_WIDTH = 1.6;
  const PLAYER_LENGTH = 3.6;
  const LANE_X = [];
  for (let i = 0; i < Tracks.LANE_COUNT; i++) LANE_X.push(Tracks.getLaneX(i));

  // ---- Tuning ----
  const START_SPEED = 20;       // road units (= meters) per second
  const EXTRA_SPEED = 50;       // the most that is added over time
  const SPEED_TIME = 170;       // seconds after which 63% of it is reached
  const BOOST_FACTOR = 1.6;
  const SLOW_FACTOR = 0.55;
  const COMBO_TIME = 4.5;       // seconds to land the next near miss
  const POWER_TIME = { magnet: 9, slow: 5 };
  const NITRO_PER_SECOND = 1.4, NITRO_PER_COIN = 4, NITRO_PER_NEAR = 15;
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

  function newRun() {
    return {
      score: 0, distance: 0, elapsed: 0, speed: START_SPEED, difficulty: 0,
      lane: 2, x: LANE_X[2], vx: 0,
      coins: 0, coinRow: 0, coinRowTime: 0, coinCount: 0,
      near: 0, combo: 0, bestCombo: 0, comboTime: 0,
      nitro: 0, boostTime: 0, boost: 0,
      shield: !!carDef.startShield, safeTime: 0, magnet: 0, slow: 0, slowness: 0,
      shake: 0, crashTime: 0, crashDir: 1, recordShown: false, nextGate: 1000, gateShift: 0,
    };
  }

  // ---- Renderer ----
  // Some mobile browsers report clientWidth/clientHeight as 0 for a canvas
  // whose layout has not settled yet (address-bar animations, etc). Fall back
  // to the viewport size so the renderer/camera never get initialized with a
  // degenerate 0x0 / NaN size, which otherwise produces a black frame that
  // never recovers.
  function getCanvasSize(canvas) {
    let w = canvas.clientWidth;
    let h = canvas.clientHeight;
    if (!w || !h) {
      w = window.innerWidth || document.documentElement.clientWidth || 1;
      h = window.innerHeight || document.documentElement.clientHeight || 1;
    }
    return { w, h };
  }

  // Quality steps down (never up) while frames take too long.
  const QUALITY = [{ ratio: 2, shadows: true }, { ratio: 1.5, shadows: true }, { ratio: 1.1, shadows: false }, { ratio: 0.8, shadows: false }];
  let quality = 0, qualityLocked = false, frameSum = 0, frameCount = 0;

  function applyQuality(level) {
    quality = Math.min(QUALITY.length - 1, level);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, QUALITY[quality].ratio));
    if (envData) envData.sun.castShadow = QUALITY[quality].shadows;
    onResize();
  }
  function watchQuality(ms) {
    if (qualityLocked || ms > 250) return; // hidden tab or a one-time hitch
    frameSum += ms; frameCount++;
    if (frameCount < 70) return;
    if (frameSum / frameCount > 25 && quality < QUALITY.length - 1) applyQuality(quality + 1);
    frameSum = 0; frameCount = 0;
  }

  function init(canvas) {
    // logarithmicDepthBuffer greatly improves depth precision for geometry
    // far from the camera (our road/lines/buildings span hundreds of units),
    // eliminating residual z-fighting/flicker that a fixed linear depth
    // buffer still shows once objects are more than ~50-100 units away.
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', logarithmicDepthBuffer: true });
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputEncoding = THREE.sRGBEncoding;

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(60, 1, 0.1, 500);
    gate = Tracks.buildGate();
    scene.add(gate.mesh);
    Pickups.init(scene);
    Effects.init(scene);
    applyQuality(matchMedia('(pointer: coarse)').matches ? 1 : 0);

    setupInput(canvas);
    const resync = () => {
      // Fire immediately and again on the next frames — mobile viewport size
      // (address bar show/hide, orientation change) can settle a frame late.
      onResize();
      requestAnimationFrame(onResize);
      requestAnimationFrame(() => requestAnimationFrame(onResize));
    };
    window.addEventListener('resize', resync);
    window.addEventListener('orientationchange', resync);
    resync();
    lastTime = performance.now();
    requestAnimationFrame(loop);
  }

  function onResize() {
    if (!renderer) return;
    const { w, h } = getCanvasSize(renderer.domElement);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    needsRender = true;
  }

  // ---- Car and track ----
  function setTrack(def) {
    if (trackDef === def) return;
    if (envData) Tracks.disposeEnvironment(envData, scene);
    trackDef = def;
    envData = Tracks.buildEnvironment(def, scene);
    envData.sun.castShadow = QUALITY[quality].shadows;
    Cars.setEnvironment(envData.skyTexture, def.hasBuildingLights);
    needsRender = true;
  }

  function setCar(def) {
    if (carDef === def) return;
    carDef = def;
    if (playerMesh) scene.remove(playerMesh);
    if (!carMeshes.has(def.id)) carMeshes.set(def.id, Cars.buildCarMesh(def));
    playerMesh = carMeshes.get(def.id);
    playerMesh.position.set(0, 0, PLAYER_Z);
    playerMesh.rotation.set(0, Math.PI, 0); // models look along +Z, the road leads to -Z
    scene.add(playerMesh);
    carPop = calm.matches ? 0 : 1;
  }
  let carPop = 0;

  // ---- Start / Stop ----
  function startGame(cb) {
    callbacks = cb;
    run = newRun();
    Traffic.init(scene, { track: trackDef.id, spawnZ: -Math.min(200, trackDef.fogFar - 25), prewarmSpeed: START_SPEED * carDef.stats.speed });
    Pickups.reset();
    Pickups.prewarm();
    Effects.clear();
    Effects.setCalm(calm.matches);
    gate.mesh.visible = false;
    setCarFlash(true);
    playerMesh.position.set(run.x, 0, PLAYER_Z);
    playerMesh.rotation.set(0, Math.PI, 0);
    playerMesh.userData.setBrake(false);
    carPop = 0;
    state = 'running';
    Progress.startRun();
    Audio.init();
    Audio.stopMusic();
    Audio.startMusic();
    Audio.startEngine();
    Audio.sfxAccelerate();
  }

  function pauseGame() {
    if (state !== 'running') return false;
    state = 'paused';
    Audio.suspend();
    return true;
  }

  function resumeGame() {
    if (state !== 'paused') return;
    state = 'running';
    Audio.resume();
  }

  // Back to the menu; an unfinished run still counts.
  function stopGame() {
    if (state === 'paused' || state === 'running') finishRun();
    Audio.resume();
    Audio.stopMusic();
    Audio.stopEngine();
    state = 'idle';
    run = null;
    Traffic.reset();
    Pickups.reset();
    Effects.clear();
    gate.mesh.visible = false;
    setCarFlash(true);
    playerMesh.position.set(0, 0, PLAYER_Z);
    playerMesh.rotation.set(0, Math.PI, 0);
    playerMesh.userData.setBrake(false);
  }

  function finishRun() {
    const score = Math.floor(run.score);
    const isNewRecord = score > highScore;
    if (isNewRecord) {
      highScore = score;
      Progress.setRecord(highScore);
    }
    Progress.save();
    return isNewRecord;
  }

  // ---- Main Loop ----
  function loop(now) {
    requestAnimationFrame(loop);
    const ms = now - lastTime;
    lastTime = now;
    const dt = Math.min(Math.max(ms, 0) / 1000, 0.05);
    if (state === 'paused') {
      if (needsRender) render();
      return;
    }
    watchQuality(ms);
    clock += dt;
    if (state === 'running') updateRun(dt);
    else if (state === 'crash') updateCrash(dt);
    else updateMenu(dt);
    updateCamera(dt);
    render();
  }

  function render() {
    needsRender = false;
    if (envData && envData.sky) envData.sky.position.copy(camera.position);
    renderer.render(scene, camera);
  }

  // ---- Menu: the car cruises along the chosen track ----
  function updateMenu(dt) {
    const cruising = state === 'idle';
    const parked = cruising && view === 'garage'; // turns on the spot to show itself
    const speed = cruising && !parked ? (calm.matches ? 5 : 15) : 0;
    Tracks.scrollEnvironment(envData, speed * dt, dt);
    playerMesh.userData.animate(dt, speed, 0, 0, clock);
    if (cruising) {
      carPop = Math.max(0, carPop - dt * 2.6);
      const pop = Math.sin(carPop * Math.PI) * 0.45 * carPop;
      playerMesh.rotation.y = parked && !calm.matches ? playerMesh.rotation.y + dt * 0.7 : Math.PI;
      playerMesh.position.y = hoverHeight() + pop + Math.sin(clock * 11) * 0.008;
    } else if (run) {
      Effects.showStars(true, playerMesh.position.x, 2.1, PLAYER_Z, clock);
      if (Math.random() < dt * 5) Effects.burst(playerMesh.position.x, 0.9, PLAYER_Z - 1.4, 1, { color: 0xe4e8ec, speed: 0.5, up: 1.6, size: 0.18, life: 1.5, gravity: -0.4, grow: 0.25 });
      playerMesh.userData.setBrake(Math.floor(clock * 2) % 2 === 0); // hazard lights
    }
    Effects.update(dt, speed, 0);
  }
  const hoverHeight = () => (playerMesh.userData.hover ? 0.16 + (calm.matches ? 0 : Math.sin(clock * 2.4) * 0.06) : 0);

  // ---- Driving ----
  function updateRun(dt) {
    const r = run;
    const stats = carDef.stats;
    r.elapsed += dt;
    r.difficulty = r.elapsed / 22;
    const base = (START_SPEED + EXTRA_SPEED * (1 - Math.exp(-r.elapsed / SPEED_TIME))) * stats.speed;

    r.boostTime = Math.max(0, r.boostTime - dt);
    r.boost += ((r.boostTime > 0 ? 1 : 0) - r.boost) * Math.min(1, dt * 5);
    r.slow = Math.max(0, r.slow - dt);
    r.slowness += ((r.slow > 0 ? 1 : 0) - r.slowness) * Math.min(1, dt * 6);
    r.magnet = Math.max(0, r.magnet - dt);
    r.safeTime = Math.max(0, r.safeTime - dt);
    r.speed = base * (1 + (BOOST_FACTOR - 1) * r.boost) * (1 - (1 - SLOW_FACTOR) * r.slowness);

    // Points: about half a point per meter, double while the nitro burns.
    // Slow motion does not cost any points.
    r.score += dt * base * 0.5 * (r.boostTime > 0 ? 2 * BOOST_FACTOR : 1);
    const meters = r.speed * dt;
    r.distance += meters;

    if (r.boostTime <= 0) addNitro(NITRO_PER_SECOND * dt);
    r.comboTime -= dt;
    if (r.combo && r.comboTime <= 0) r.combo = 0;
    r.coinRowTime -= dt;
    if (r.coinRowTime <= 0) r.coinRow = 0;

    // Steering: glide to the target lane, lean into the turn
    const dx = LANE_X[r.lane] - r.x;
    const step = Math.sign(dx) * Math.min(Math.abs(dx), stats.steer * dt);
    r.x += step;
    r.vx += ((dt > 0 ? step / dt : 0) - r.vx) * Math.min(1, dt * 14);
    const lean = r.vx / 14;
    playerMesh.position.set(r.x, hoverHeight() + Math.sin(r.elapsed * 22) * 0.012, PLAYER_Z);
    playerMesh.rotation.set(-r.boost * 0.035, Math.PI - lean * 0.2, playerMesh.userData.hover ? lean * 0.3 : -lean * 0.07);
    playerMesh.userData.animate(dt, r.speed, -lean * 0.35, r.boost, r.elapsed);
    if (r.boost > 0.3 && !calm.matches && Math.random() < dt * 30) {
      Effects.burst(r.x, 0.35, PLAYER_Z + 2.4, 1, { color: [0x7fe3ff, 0xffffff], speed: 0.8, up: 0.8, size: 0.14, life: 0.5, gravity: 0, drift: 9 });
    }

    // World
    Tracks.scrollEnvironment(envData, meters, dt);
    Traffic.update(dt, r.speed, r.difficulty, { x: r.x, onNearMiss });
    const got = Pickups.update(dt, r.speed, r.x, r.magnet > 0);
    got.coins.forEach(collectCoin);
    got.powers.forEach(collectPower);
    updateGate(meters);
    Effects.showShield(r.shield, r.x, 0, PLAYER_Z, clock);
    Effects.update(dt, r.speed, Math.max(r.boost, (r.speed - 45) / 60));
    Audio.setEngine(r.speed, r.boost);

    // Missions that follow the drive
    report('distance', meters / 1000);
    report(trackDef.id, meters / 1000);
    report('speed', r.speed * 3.6);

    if (!r.recordShown && highScore > 0 && r.score > highScore) {
      r.recordShown = true;
      Audio.sfxNewRecord();
      callbacks.onNewRecord();
    }

    const hit = r.safeTime > 0 ? null : Traffic.checkCollision(r.x, PLAYER_Z, PLAYER_WIDTH, PLAYER_LENGTH);
    if (hit) {
      const dir = Math.sign(hit.mesh.position.x - r.x) || (r.x > 0 ? -1 : 1);
      if (r.shield) useShield(hit, dir);
      else triggerCrash(hit, dir);
    }
    setCarFlash(r.safeTime <= 0 || Math.floor(r.safeTime * 9) % 2 === 0);
    callbacks.onUpdate(hudData());
  }

  function setCarFlash(on) { playerMesh.visible = on; }

  function hudData() {
    const r = run;
    return {
      score: Math.floor(r.score), speed: Math.floor(r.speed * 3.6), coins: r.coins, record: Math.max(highScore, Math.floor(r.score)),
      nitro: r.boostTime > 0 ? r.boostTime / carDef.stats.nitro : r.nitro / 100, boosting: r.boostTime > 0, ready: r.boostTime <= 0 && r.nitro >= 100,
      combo: r.combo, comboPart: Math.max(0, Math.min(1, r.comboTime / COMBO_TIME)),
      shield: r.shield ? 1 : 0, magnet: r.magnet / magnetTime(), slow: r.slow / POWER_TIME.slow,
    };
  }
  const magnetTime = () => POWER_TIME.magnet * (carDef.magnetBonus || 1);

  function addNitro(amount) {
    const before = run.nitro;
    run.nitro = Math.min(100, run.nitro + amount);
    if (before < 100 && run.nitro >= 100) Audio.sfxFull();
  }

  function report(type, amount) {
    Progress.report(type, amount).forEach(m => {
      Audio.sfxMission();
      callbacks.onMission(m);
    });
  }

  function collectCoin(c) {
    const r = run;
    r.coinCount++;
    const value = carDef.coinBonus && r.coinCount % 5 === 0 ? 2 : 1;
    r.coins += value;
    Progress.data.coins += value;
    r.score += 5;
    if (r.boostTime <= 0) addNitro(NITRO_PER_COIN);
    Audio.sfxCoin(r.coinRow++);
    r.coinRowTime = 0.8;
    Effects.burst(c.x, 1.1, PLAYER_Z - 0.8, 4, { color: [0xffd23c, 0xfff2b0], speed: 3, up: 4, size: 0.1, life: 0.45 });
    report('coins', value);
  }

  function collectPower(type) {
    const r = run;
    if (type === 'shield') r.shield = true;
    if (type === 'magnet') r.magnet = magnetTime();
    if (type === 'slow') r.slow = POWER_TIME.slow;
    r.score += 20;
    Audio.sfxPower();
    callbacks.onPopup({ shield: 'SCHILD!', magnet: 'MAGNET!', slow: 'ZEITLUPE!' }[type], '', type);
    Effects.burst(r.x, 1.2, PLAYER_Z, 14, { color: { shield: 0x5bb4ff, magnet: 0xff7a6a, slow: 0xb98aff }[type], speed: 5, up: 5, size: 0.14, life: 0.6 });
    report('power', 1);
  }

  function onNearMiss(v) {
    const r = run;
    if (r.safeTime > 0) return;
    r.near++;
    r.combo++;
    r.bestCombo = Math.max(r.bestCombo, r.combo);
    r.comboTime = COMBO_TIME;
    const points = 25 * Math.min(5, r.combo);
    r.score += points;
    if (r.boostTime <= 0) addNitro(NITRO_PER_NEAR);
    r.shake = Math.max(r.shake, 0.12);
    Audio.sfxNearMiss(r.combo);
    callbacks.onPopup(r.combo > 1 ? `${r.combo}er-KOMBO!` : 'KNAPP!', `+${points}`, 'near');
    const side = Math.sign(v.mesh.position.x - r.x);
    Effects.burst(r.x + side * 1.1, 0.5, PLAYER_Z, 7, { color: [0xffe27a, 0xffffff], speed: 4, up: 3, size: 0.08, life: 0.4, drift: 8 });
    report('near', 1);
    report('combo', r.combo);
  }

  function useNitro() {
    if (state !== 'running' || run.nitro < 100 || run.boostTime > 0) return;
    run.nitro = 0;
    run.boostTime = carDef.stats.nitro;
    run.shake = Math.max(run.shake, 0.2);
    Audio.sfxNitro();
    callbacks.onPopup('NITRO!', 'Punkte x2', 'nitro');
    report('nitro', 1);
  }

  function useShield(hit, dir) {
    run.shield = false;
    run.safeTime = 1.3;
    run.shake = Math.max(run.shake, 0.45);
    Traffic.knock(hit, dir);
    Audio.sfxShield();
    callbacks.onPopup('PUH!', 'Schild verbraucht', 'shield');
    Effects.burst(run.x, 1, PLAYER_Z - 1.6, 22, { color: [0x5bb4ff, 0xffffff], speed: 8, up: 6, size: 0.16, life: 0.7 });
  }

  // An arch marks every full kilometer
  function updateGate(meters) {
    const r = run;
    let ahead = r.nextGate - r.gateShift - r.distance;
    if (!gate.mesh.visible && ahead < 230) {
      // Never right behind a sign gantry, which would hide the text
      const near = envData.sideObjects.filter(o => o.gantryZ !== null).map(o => o.mesh.position.z + o.gantryZ - (PLAYER_Z - ahead)).find(d => d > -12 && d < 45);
      if (near !== undefined) { r.gateShift = near + 12; ahead -= r.gateShift; }
      gate.setText(`${r.nextGate / 1000} km`);
      gate.mesh.visible = true;
    }
    if (!gate.mesh.visible) return;
    gate.mesh.position.z = PLAYER_Z - ahead;
    if (ahead <= 0 && ahead + meters > 0) {
      const km = r.nextGate / 1000;
      const bonus = Math.min(10, 4 + km);
      r.coins += bonus;
      Progress.data.coins += bonus;
      Audio.sfxPower();
      callbacks.onPopup(`${km} km!`, `+${bonus} Münzen`, 'gate');
      Effects.burst(r.x, 3, PLAYER_Z - 2, 34, { color: [0xffcc1a, 0xe2322b, 0x2f8fe0, 0xffffff, 0x3fae5a], speed: 9, up: 6, size: 0.13, life: 1.3, gravity: 7 });
    }
    if (ahead < -18) { gate.mesh.visible = false; r.nextGate += 1000; r.gateShift = 0; }
  }

  // ---- Crash: a big cartoon tumble, everybody is fine ----
  function triggerCrash(hit, dir) {
    const r = run;
    state = 'crash';
    r.crashTime = 0;
    r.crashDir = -dir;
    r.crashSpeed = r.speed;
    r.crashX = r.x;
    r.boostTime = 0;
    r.shake = 1;
    Audio.stopMusic();
    Audio.stopEngine();
    Audio.sfxCrash();
    Traffic.knock(hit, dir, 0.75);
    const isNewRecord = finishRun();
    if (isNewRecord) setTimeout(() => Audio.sfxNewRecord(), 900);
    r.isNewRecord = isNewRecord;
    setCarFlash(true);
    Effects.burst(r.x + dir * 0.6, 0.8, PLAYER_Z - 1.8, 26, { color: [0xffffff, 0xdfe5ea, 0xc9d2d9], speed: 6, up: 4, size: 0.42, life: 1.1, gravity: 2, grow: 0.3 });
    Effects.burst(r.x + dir * 0.6, 0.8, PLAYER_Z - 1.8, 30, { color: [0xffd21a, 0xff8a1a, 0xffffff], speed: 11, up: 9, size: 0.13, life: 0.9 });
    callbacks.onCrash();
  }

  function updateCrash(realDt) {
    const r = run;
    r.crashTime += realDt;
    const t = r.crashTime;
    // A short moment of slow motion, then normal time again
    const dt = realDt * (t < 0.55 ? 0.35 : 1);
    r.speed = r.crashSpeed * Math.max(0, 1 - t / 1.5) * 0.55;
    if (t > 1.5) r.speed = 0;
    const k = Math.min(1, t / 1.6);
    const ease = 1 - Math.pow(1 - k, 3);
    const edge = Math.max(-5.2, Math.min(5.2, r.crashX + r.crashDir * 2.2));
    r.x = r.crashX + (edge - r.crashX) * ease;
    const turns = calm.matches ? 0 : r.crashDir * Math.PI * 2 * 1.5;
    const hop = calm.matches ? 0 : Math.abs(Math.sin(k * Math.PI * 2)) * 1.5 * (1 - k);
    playerMesh.position.set(r.x, hop + hoverHeight(), PLAYER_Z);
    playerMesh.rotation.set(0, Math.PI + turns * ease, hop * 0.22 * r.crashDir);
    playerMesh.userData.animate(dt, r.speed, 0, 0, clock);
    r.boost *= 0.9;
    if (t < 1.5 && Math.random() < realDt * 24) Effects.burst(r.x, 0.3, PLAYER_Z, 1, { color: 0xe4e8ec, speed: 1.5, up: 1, size: 0.3, life: 0.9, gravity: 0, grow: 0.5 });
    if (t > 0.9) Effects.showStars(true, r.x, 2.1 + hop, PLAYER_Z, clock);
    Effects.showShield(false);
    Tracks.scrollEnvironment(envData, r.speed * dt, dt);
    Traffic.update(dt, r.speed, 0);
    Pickups.update(dt, r.speed, 99, false, false);
    if (gate.mesh.visible) gate.mesh.position.z += r.speed * dt;
    Effects.update(dt, r.speed, 0);
    if (t > 2.2) {
      state = 'dead';
      Traffic.clearBehind(PLAYER_Z + 3.5); // the camera moves to where they are
      callbacks.onGameOver({
        score: Math.floor(r.score), highScore, isNewRecord: r.isNewRecord,
        distance: r.distance, coins: r.coins, near: r.near, bestCombo: r.bestCombo,
      });
    }
  }

  // ---- Camera ----
  // One pose = angle around the car, radius, height, look point, lens and a
  // picture shift that leaves room for the menu. All values glide.
  const cam = { angle: 2.55, radius: 7, y: 2, cx: 0, lx: 0, ly: 0.7, lz: PLAYER_Z, fov: 45, sx: 0, sy: 0, roll: 0 };
  let camReady = false;

  function targetPose() {
    const aspect = camera.aspect;
    if (state === 'running' || state === 'crash') {
      const rig = CameraRig.chase(aspect, calm.matches ? 0 : run.boost);
      const x = run.x * rig.follow;
      const crash = state === 'crash' ? Math.min(1, run.crashTime / 1.2) : 0;
      return {
        angle: crash * 0.5, radius: (rig.z - PLAYER_Z) * (1 - crash * 0.3), y: rig.y * (1 - crash * 0.4), cx: x,
        lx: x + (run.x - x) * crash, ly: crash * 0.8, lz: rig.lookZ + (PLAYER_Z - rig.lookZ) * crash, fov: rig.fov, sx: 0, sy: 0,
        roll: calm.matches ? 0 : -run.vx * 0.0022,
      };
    }
    const wide = aspect > 1.05;
    const drift = calm.matches ? 0 : Math.sin(clock * 0.25);
    const x = state === 'dead' && run ? run.x : 0;
    const flat = Math.min(1, Math.max(0, (aspect - 0.46) / 0.1)); // short phone: the panel needs more of the picture
    const poses = {
      start: { angle: 2.5 + drift * 0.18, radius: 7, y: 1.7, sx: wide ? 0.21 : 0, sy: wide ? 0.02 : -0.05 },
      garage: { angle: 2.6, radius: 7, y: 2.3, sx: wide ? -0.2 : 0, sy: wide ? 0 : -0.17 - flat * 0.13 },
      track: { angle: (wide ? 0.25 : 0) + drift * 0.12, radius: 10, y: 3.2, sx: wide ? -0.2 : 0, sy: wide ? 0 : -0.1 - flat * 0.1 },
      // From behind, on the side of the road's middle: no lamp or tree in the way
      over: { angle: (x > 0 ? -1 : 1) * (0.75 + drift * 0.15), radius: 8.5, y: 3.6, sx: 0, sy: -0.25 },
    };
    const p = poses[state === 'dead' ? 'over' : view];
    const far = wide ? 1 : Math.min(1.75, 1.25 / Math.sqrt(aspect * 1.1));
    return { angle: p.angle, radius: p.radius * far, y: p.y, cx: x, lx: x, ly: view === 'track' && state === 'idle' ? 2 : 0.8, lz: view === 'track' && state === 'idle' ? -6 : PLAYER_Z, fov: 45, sx: p.sx, sy: p.sy, roll: 0 };
  }

  function updateCamera(dt) {
    const to = targetPose();
    // Shortest way round for the angle
    while (cam.angle - to.angle > Math.PI) cam.angle -= Math.PI * 2;
    while (cam.angle - to.angle < -Math.PI) cam.angle += Math.PI * 2;
    const driving = state === 'running' && run.elapsed > 1.4;
    const k = camReady ? 1 - Math.exp(-dt * (driving ? 9 : state === 'running' ? 3.6 : 3)) : 1;
    camReady = true;
    Object.keys(to).forEach(key => { cam[key] += (to[key] - cam[key]) * k; });

    camera.position.set(cam.cx + Math.sin(cam.angle) * cam.radius, cam.y, PLAYER_Z + Math.cos(cam.angle) * cam.radius);
    if (run && run.shake > 0.001) {
      run.shake *= Math.exp(-dt * 5);
      if (!calm.matches) {
        camera.position.x += (Math.random() - 0.5) * run.shake * 0.7;
        camera.position.y += (Math.random() - 0.5) * run.shake * 0.7;
      }
    }
    camera.lookAt(cam.lx, cam.ly, cam.lz);
    camera.rotateZ(cam.roll);
    camera.fov = cam.fov;
    const { w, h } = getCanvasSize(renderer.domElement);
    if (Math.abs(cam.sx) + Math.abs(cam.sy) > 0.001) camera.setViewOffset(w, h, -cam.sx * w, -cam.sy * h, w, h);
    else if (camera.view && camera.view.enabled) camera.clearViewOffset();
    camera.updateProjectionMatrix();
  }

  // ---- Input ----
  function steer(dir) {
    if (state !== 'running') return;
    const lane = Math.max(0, Math.min(Tracks.LANE_COUNT - 1, run.lane + dir));
    if (lane === run.lane) return;
    run.lane = lane;
    Audio.sfxDodge();
  }

  function setupInput(canvas) {
    document.addEventListener('keydown', e => {
      if (state !== 'running') return;
      const key = e.key.toLowerCase();
      const left = key === 'arrowleft' || key === 'a';
      const right = key === 'arrowright' || key === 'd';
      const boost = key === ' ' || key === 'arrowup' || key === 'w';
      if (!left && !right && !boost) return;
      e.preventDefault();
      if (e.repeat) return; // one lane change per key press — no drift while held
      if (left) steer(-1);
      if (right) steer(1);
      if (boost) useNitro();
    });

    // Touch and mouse: swipe steers as soon as the finger has moved far enough,
    // a tap steers to the tapped side, swiping up fires the nitro.
    const fingers = new Map();
    const SWIPE = 26;
    canvas.addEventListener('pointerdown', e => {
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, swiped: false });
      if (canvas.setPointerCapture) canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', e => {
      const f = fingers.get(e.pointerId);
      if (!f) return;
      const dx = e.clientX - f.x, dy = e.clientY - f.y;
      if (Math.abs(dx) > SWIPE && Math.abs(dx) > Math.abs(dy)) steer(Math.sign(dx));
      else if (dy < -SWIPE * 1.6 && Math.abs(dy) > Math.abs(dx)) useNitro();
      else return;
      Object.assign(f, { x: e.clientX + (Math.abs(dx) > SWIPE ? Math.sign(dx) * SWIPE : 0), y: e.clientY, swiped: true });
    });
    const release = e => {
      const f = fingers.get(e.pointerId);
      fingers.delete(e.pointerId);
      if (f && !f.swiped && e.type === 'pointerup') steer(e.clientX < window.innerWidth / 2 ? -1 : 1);
    };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
  }

  return {
    init,
    setCar,
    setTrack,
    setView: v => { view = v; },
    startGame,
    pauseGame,
    resumeGame,
    stopGame,
    useNitro,
    getHighScore: () => highScore,
    getState: () => state,
    // For automated tests and debugging
    debug: {
      get run() { return run; },
      get renderer() { return renderer; },
      get camera() { return camera; },
      get quality() { return quality; },
      lockQuality(level) { qualityLocked = true; applyQuality(level); },
      steer,
    },
  };
})();
