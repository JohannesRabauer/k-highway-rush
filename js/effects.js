/* ============================================================
   Highway Rush – Effects
   Puffs, sparks and wind streaks. Two instanced meshes with a fixed
   size do all the work: nothing is created or freed while playing.
   ============================================================ */

const Effects = (() => {

  const MAX_BITS = 140;
  const STREAKS = 34;
  let bits = [];
  let bitMesh = null, streakMesh = null, stars = null, bubble = null;
  let streaks = [];
  let dummy = null, tmpColor = null;
  let calm = false;

  function init(scene) {
    if (bitMesh) return;
    dummy = new THREE.Object3D();
    tmpColor = new THREE.Color();
    bitMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial({ emissive: 0x555555 }), MAX_BITS);
    bitMesh.setColorAt(0, tmpColor);
    bitMesh.count = 0;
    bitMesh.frustumCulled = false;

    streakMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.035, 0.035, 5), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }), STREAKS);
    streakMesh.frustumCulled = false;
    streakMesh.visible = false;
    for (let i = 0; i < STREAKS; i++) streaks.push(newStreak({}, -Math.random() * 90));

    // Cartoon stars that circle over the car after a crash
    const s = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const a = i * Math.PI / 5 + Math.PI / 2, r = i % 2 ? 0.12 : 0.28;
      if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r); else s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    const geo = new THREE.ExtrudeGeometry(s, { depth: 0.08, bevelEnabled: false });
    const mat = new THREE.MeshBasicMaterial({ color: 0xffd21a });
    stars = new THREE.Group();
    for (let i = 0; i < 5; i++) stars.add(new THREE.Mesh(geo, mat));
    stars.visible = false;

    bubble = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.MeshPhongMaterial({ color: 0x5bb4ff, emissive: 0x2a7be0, emissiveIntensity: 0.4, transparent: true, opacity: 0.24, shininess: 200, specular: 0xffffff, depthWrite: false }));
    bubble.scale.set(1.75, 1.55, 2.9);
    bubble.visible = false;
    bubble.renderOrder = 5;

    scene.add(bitMesh, streakMesh, stars, bubble);
  }

  function newStreak(s, z) {
    const side = Math.random() < 0.5 ? -1 : 1;
    s.x = side * (4 + Math.random() * 11);
    s.y = 0.6 + Math.random() * 6;
    s.z = z;
    return s;
  }

  // Throws n bits from a point. o: color(s), speed, up, size, life, gravity, drift
  function burst(x, y, z, n, o) {
    const colors = [].concat(o.color);
    for (let i = 0; i < n && bits.length < MAX_BITS; i++) {
      const a = Math.random() * Math.PI * 2, v = o.speed * (0.4 + Math.random() * 0.6);
      bits.push({
        x: x + (Math.random() - 0.5) * (o.spread || 0.4), y, z: z + (Math.random() - 0.5) * (o.spread || 0.4),
        vx: Math.cos(a) * v, vz: Math.sin(a) * v + (o.drift || 0), vy: (o.up || 0) * (0.4 + Math.random() * 0.8),
        size: o.size * (0.6 + Math.random() * 0.7), life: 1, fade: 1 / o.life, g: o.gravity === undefined ? 14 : o.gravity,
        color: colors[i % colors.length], grow: o.grow || 0,
      });
    }
  }

  function update(dt, roadSpeed, wind) {
    for (let i = bits.length - 1; i >= 0; i--) {
      const b = bits[i];
      b.life -= dt * b.fade;
      if (b.life <= 0) { bits.splice(i, 1); continue; }
      b.vy -= b.g * dt;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      if (b.y < 0.06) { b.y = 0.06; b.vy = Math.abs(b.vy) * 0.35; b.vx *= 0.7; }
      b.size += b.grow * dt;
    }
    bits.forEach((b, i) => {
      dummy.position.set(b.x, b.y, b.z);
      dummy.scale.setScalar(b.size * Math.min(1, b.life * 2.2));
      dummy.updateMatrix();
      bitMesh.setMatrixAt(i, dummy.matrix);
      bitMesh.setColorAt(i, tmpColor.setHex(b.color).convertSRGBToLinear());
    });
    bitMesh.count = bits.length;
    bitMesh.instanceMatrix.needsUpdate = true;
    bitMesh.instanceColor.needsUpdate = true;

    const strength = calm ? 0 : wind;
    streakMesh.visible = strength > 0.02;
    if (streakMesh.visible) {
      streakMesh.material.opacity = strength * 0.55;
      dummy.scale.set(1, 1, 0.6 + strength * 1.6);
      streaks.forEach((s, i) => {
        s.z += roadSpeed * 1.5 * dt;
        if (s.z > 14) newStreak(s, -70 - Math.random() * 30);
        dummy.position.set(s.x, s.y, s.z);
        dummy.updateMatrix();
        streakMesh.setMatrixAt(i, dummy.matrix);
      });
      streakMesh.instanceMatrix.needsUpdate = true;
    }
    dummy.scale.set(1, 1, 1);
  }

  function showStars(on, x = 0, y = 0, z = 0, time = 0) {
    stars.visible = on;
    if (!on) return;
    stars.position.set(x, y, z);
    stars.children.forEach((s, i) => {
      const a = time * (calm ? 0.8 : 2.6) + i * Math.PI * 2 / 5;
      s.position.set(Math.cos(a) * 1.25, Math.sin(a * 2) * 0.12, Math.sin(a) * 1.25);
      s.rotation.y = -a + Math.PI / 2;
    });
  }

  function showShield(on, x = 0, y = 0, z = 0, time = 0) {
    bubble.visible = on;
    if (!on) return;
    bubble.position.set(x, y + 0.75, z);
    bubble.material.opacity = 0.22 + Math.sin(time * 4) * 0.05;
  }

  function clear() {
    bits = [];
    if (bitMesh) bitMesh.count = 0;
    if (stars) stars.visible = false;
    if (bubble) bubble.visible = false;
  }

  return { init, burst, update, showStars, showShield, clear, setCalm: v => { calm = v; } };
})();
