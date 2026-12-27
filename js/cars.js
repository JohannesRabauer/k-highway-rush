/* ============================================================
   Highway Rush – Car Definitions & 3D Models (Three.js)
   Models look along +Z. Geometry and materials are created once,
   cached and shared, so new cars on the road cost no new memory.
   ============================================================ */

const Cars = (() => {

  // stats: speed (road speed factor), steer (sideways units/s), nitro (seconds of boost).
  // price 0 = always available.
  const CAR_DEFS = [
    {
      id: 'red', name: 'Rotes Auto', desc: 'Kann alles gut', price: 0,
      shape: 'coupe', bodyColor: 0xe8202a, accentColor: 0xffffff, rimColor: 0xd8dde2,
      stats: { speed: 1.0, steer: 14, nitro: 3.0 },
    },
    {
      id: 'teal1', name: 'Cyber Türkis', desc: 'Nitro hält länger', price: 0,
      shape: 'wedge', bodyColor: 0x12b8d6, accentColor: 0x9ff6ff, rimColor: 0x0d3f52, glow: 0x35eaff,
      stats: { speed: 1.0, steer: 13, nitro: 4.0 },
    },
    {
      id: 'teal2', name: 'Jade Racer', desc: 'Lenkt sehr flink', price: 0,
      shape: 'rally', bodyColor: 0x0fa36b, accentColor: 0xfff2c4, rimColor: 0xf2c230,
      stats: { speed: 0.97, steer: 18, nitro: 2.8 },
    },
    {
      id: 'purple1', name: 'Lila Blitz', desc: 'Schnell: mehr Punkte', price: 0,
      shape: 'muscle', bodyColor: 0x8a35d6, accentColor: 0xffc21a, rimColor: 0xcfc4dc,
      stats: { speed: 1.1, steer: 12.5, nitro: 2.8 },
    },
    {
      id: 'purple2', name: 'Neon Purple', desc: 'Magnet hält länger', price: 0,
      shape: 'sedan', bodyColor: 0x4a22a8, accentColor: 0xff5ce1, rimColor: 0xe9b7ff, glow: 0xd33bff,
      stats: { speed: 1.0, steer: 14, nitro: 3.0 }, magnetBonus: 1.6,
    },
    {
      id: 'ice', name: 'Eiswagen', desc: 'Jede 5. Münze zählt doppelt', price: 100,
      shape: 'ice', bodyColor: 0xffb3cc, accentColor: 0xfffaf0, rimColor: 0xffffff,
      stats: { speed: 0.94, steer: 13, nitro: 3.0 }, coinBonus: true,
    },
    {
      id: 'monster', name: 'Monstertruck', desc: 'Startet mit Schild', price: 250,
      shape: 'monster', bodyColor: 0xf47b12, accentColor: 0x1b2a3a, rimColor: 0xffd23c,
      stats: { speed: 0.97, steer: 12.5, nitro: 2.8 }, startShield: true,
    },
    {
      id: 'formula', name: 'Formel-Flitzer', desc: 'Rasend schnell und wendig', price: 500,
      shape: 'formula', bodyColor: 0x1557d6, accentColor: 0xffd400, rimColor: 0xffd400,
      stats: { speed: 1.15, steer: 19, nitro: 3.0 },
    },
    {
      id: 'glider', name: 'Raumgleiter', desc: 'Schwebt. Riesiges Nitro!', price: 900,
      shape: 'glider', bodyColor: 0xdfe7ee, accentColor: 0x2bd4a7, rimColor: 0x2bd4a7, glow: 0x46ffc8,
      stats: { speed: 1.1, steer: 17, nitro: 5.0 },
    },
  ];

  const GLASS = 0x16222e;
  const DARK = 0x15181c;
  const TRIM = 0x2b3138;

  // ---------- Shared materials ----------
  let mats = null;
  let envMap = null;
  const paints = new Map();

  function radialTexture() {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.4, 'rgba(255,255,255,0.45)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  }

  function materials() {
    if (mats) return mats;
    const soft = radialTexture();
    const glow = opacity => new THREE.MeshBasicMaterial({
      map: soft, vertexColors: true, transparent: true, opacity,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    });
    mats = {
      detail: new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 40, specular: 0x222222 }),
      glass: new THREE.MeshPhongMaterial({ color: Geo.linear(GLASS), shininess: 160, specular: 0x556677, reflectivity: 0.22, combine: THREE.MixOperation }),
      head: new THREE.MeshBasicMaterial({ color: 0xfff6d8 }),
      tail: new THREE.MeshBasicMaterial({ color: Geo.linear(0xb3121a) }),
      brake: new THREE.MeshBasicMaterial({ color: 0xff2a1f }),
      shadow: new THREE.MeshBasicMaterial({ map: soft, color: 0x000000, transparent: true, opacity: 0.55, depthWrite: false }),
      night: glow(0.8),
      flame: new THREE.MeshBasicMaterial({ color: 0x7fe3ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }),
      neon: glow(0.75),
    };
    mats.night.visible = false;
    return mats;
  }

  function paintMaterial(color) {
    if (!paints.has(color)) {
      paints.set(color, new THREE.MeshPhongMaterial({
        color: Geo.linear(color), shininess: 110, specular: 0x333333, envMap,
        combine: THREE.MixOperation, reflectivity: 0.07,
      }));
    }
    return paints.get(color);
  }

  // The sky of the current track is mirrored in paint and windows.
  function setEnvironment(texture, isNight) {
    envMap = texture;
    const m = materials();
    [m.glass, ...paints.values()].forEach(mat => {
      const had = !!mat.envMap;
      mat.envMap = texture;
      if (had !== !!texture) mat.needsUpdate = true;
    });
    m.night.visible = isNight;
    m.tail.color.copy(Geo.linear(isNight ? 0xf0252c : 0xb3121a));
  }

  // ---------- Building blocks ----------
  // Lower body as a side view with real wheel arches.
  function bodyShape(o) {
    const s = new THREE.Shape();
    const r = o.r + 0.06;
    const half = o.len / 2;
    // Height of the bonnet or boot above a wheel: the arch must stay below it.
    const top = z => (z > 0
      ? o.hood + (o.nose - o.hood) * Math.max(0, (z + r * 0.6 - o.cowl) / (half - 0.28 - o.cowl))
      : o.belt + (o.tail - o.belt) * Math.max(0, (o.deck - z) / (half + o.deck)));
    s.moveTo(-half + 0.12, o.low);
    [o.zr, o.zf].forEach(z => {
      if (o.closed) return;
      s.lineTo(z - r, o.low);
      s.absellipse(z, o.low, r, Math.min(o.r * 2 + 0.05, top(z) - 0.09) - o.low, Math.PI, 0, true, 0);
    });
    s.lineTo(half - 0.1, o.low);
    s.quadraticCurveTo(half, o.low, half, o.low + 0.12);
    s.lineTo(half - 0.03, o.nose - 0.1);
    s.quadraticCurveTo(half - 0.05, o.nose, half - 0.28, o.nose + 0.02);
    s.lineTo(o.cowl, o.hood);
    s.lineTo(o.deck, o.belt);
    s.lineTo(-half + 0.2, o.tail);
    s.quadraticCurveTo(-half + 0.02, o.tail, -half + 0.02, o.tail - 0.14);
    s.lineTo(-half, o.low + 0.14);
    s.quadraticCurveTo(-half, o.low, -half + 0.12, o.low);
    return s;
  }

  function polygon(points) {
    const s = new THREE.Shape();
    points.forEach(([z, y], i) => (i ? s.lineTo(z, y) : s.moveTo(z, y)));
    s.closePath();
    return s;
  }

  // Narrower towards nose and tail, like a real car seen from above.
  function planTaper(geo, len, amount) {
    return Geo.warp(geo, (x, y, z) => [x * (1 - amount * Math.pow(Math.abs(z) / (len / 2), 3)), y, z]);
  }

  function cabin(o, width, inset, y0, h) {
    const lean = (x, y, z) => [x * (1 - inset * Math.max(0, (y - y0) / h)), y, z];
    const glass = Geo.warp(Geo.sideExtrude(polygon([
      [o[0], y0], [o[1], y0 + h], [o[2], y0 + h], [o[3], y0],
    ]), width, 0.05), lean);
    const roof = Geo.warp(Geo.sideExtrude(polygon([
      [o[1] + 0.05, y0 + h - 0.035], [o[1] - 0.03, y0 + h + 0.045], [o[2] + 0.03, y0 + h + 0.045], [o[2] - 0.05, y0 + h - 0.035],
    ]), width * (1 - inset) + 0.05, 0.02), (x, y, z) => [x, y, z]);
    const mid = (o[1] + o[2]) / 2 - 0.05;
    const post = [-1, 1].map(side =>
      Geo.place(new THREE.BoxGeometry(0.05, h + 0.04, 0.12), 0, 0, 0, 0, 0, side * Math.atan(inset * width / 2 / h))
        .translate(side * width / 2 * (1 - inset / 2), y0 + h / 2, mid));
    return { glass: Geo.smooth(glass, 20), paint: [Geo.smooth(roof, 20), ...post] };
  }

  function wheelGeo(r, w, rim) {
    const parts = [
      Geo.cyl(r, r, w, 18, DARK, 0, 0, 0, 0, 0, Math.PI / 2),
      Geo.cyl(r * 0.66, r * 0.66, w + 0.02, 14, rim, 0, 0, 0, 0, 0, Math.PI / 2),
      Geo.cyl(r * 0.52, r * 0.52, w + 0.03, 14, 0x23282e, 0, 0, 0, 0, 0, Math.PI / 2),
    ];
    for (let i = 0; i < 5; i++) {
      const g = new THREE.BoxGeometry(w + 0.05, r * 0.15, r * 1.12);
      g.rotateX(i * Math.PI / 5);
      parts.push(Geo.tint(g, rim));
    }
    return Geo.merge(parts);
  }

  function lamp(w, h, x, y, z, rz = 0) {
    return Geo.place(new THREE.BoxGeometry(w, h, 0.08), x, y, z, 0, 0, rz);
  }
  const pair = fn => [fn(-1), fn(1)];

  // Light beams, tail light halos: only visible on the night track.
  function nightGlow(w, y, front, back, beam = true) {
    const parts = pair(s => Geo.tint(Geo.place(new THREE.PlaneGeometry(1.1, 1.1), s * w, y, back - 0.12, 0, Math.PI), 0xff1a1a, 0.9));
    if (beam) parts.push(Geo.flat(4.4, 15, 0xb8a878, 0, 0.07, front + 5.6));
    return Geo.merge(parts);
  }

  // ---------- Shapes: each returns raw geometry lists ----------
  function sedanLike(o) {
    const body = Geo.smooth(planTaper(Geo.sideExtrude(bodyShape(o), o.w, 0.1), o.len, o.taper || 0.1));
    const cab = cabin(o.cab, o.w - 0.16, o.inset || 0.2, o.belt - 0.05, o.roof);
    const half = o.len / 2;
    const ly = o.lampY || o.nose - 0.12;
    const ty = o.tail - 0.14;
    const lx = o.w * 0.33;
    return {
      paint: [body, ...cab.paint, ...pair(s => Geo.place(new THREE.BoxGeometry(0.2, 0.13, 0.12), s * (o.w / 2 + 0.05), o.belt + 0.08, o.cab[0] - 0.35))],
      glass: [cab.glass],
      detail: [
        Geo.box(o.w * 0.82, 0.16, 0.1, TRIM, 0, o.low + 0.1, half - 0.02),
        Geo.box(o.w * 0.82, 0.14, 0.1, TRIM, 0, o.low + 0.08, -half + 0.02),
        Geo.box(0.44, 0.12, 0.03, 0xf4f4f0, 0, o.low + 0.27, -half - 0.01),
        Geo.box(o.w - 0.3, 0.12, o.zf - o.zr - o.r * 2 - 0.2, TRIM, 0, o.low - 0.02, 0),
        ...pair(s => Geo.cyl(0.05, 0.05, 0.14, 8, 0x9aa3ab, s * 0.42, o.low + 0.05, -half - 0.02, Math.PI / 2)),
      ],
      head: pair(s => lamp(o.w * 0.2, 0.11, s * lx * 0.94, ly, half - 0.03, s * 0.12)),
      tail: pair(s => lamp(o.w * 0.24, 0.13, s * lx * 0.96, ty, -half + 0.02)),
      wheels: { r: o.r, w: 0.26, x: o.w / 2 - 0.11, zf: o.zf, zr: o.zr },
      glow: [lx, ty, half, -half],
      exhaust: { x: 0.42, y: o.low + 0.08, z: -half },
    };
  }

  // A stripe that follows the curved side view of the body.
  function stripe(o, x, w, color, lift = 0.012) {
    const g = Geo.sideExtrude(bodyShape(Object.assign({}, o, { low: o.low + 0.05 })), w, 0);
    g.scale(1, 1, 1.004);
    g.translate(x, lift, 0);
    g.computeVertexNormals();
    return Geo.tint(g, color);
  }
  function roofStripe(o, x, w, color) {
    const len = o.cab[1] - o.cab[2] - 0.06;
    return Geo.box(w, 0.02, len, color, x, o.belt - 0.05 + o.roof + 0.05, (o.cab[1] + o.cab[2]) / 2);
  }
  function wing(w, y, z, color, post) {
    return [
      Geo.box(w, 0.05, 0.36, color, 0, y, z, -0.12),
      ...pair(s => Geo.box(0.05, 0.26, 0.4, color, s * w / 2, y - 0.03, z)),
      ...pair(s => Geo.box(0.05, post, 0.14, DARK, s * w * 0.3, y - post / 2, z + 0.03)),
    ];
  }

  const SHAPES = {
    coupe(d) {
      const o = { len: 3.9, w: 1.72, low: 0.2, r: 0.34, zf: 1.2, zr: -1.18, nose: 0.7, cowl: 0.75, hood: 0.86, deck: -1.15, belt: 0.9, tail: 0.9, cab: [0.85, 0.2, -0.75, -1.45], roof: 0.46, inset: 0.26, taper: 0.12 };
      const p = sedanLike(o);
      p.detail.push(stripe(o, -0.2, 0.2, d.accentColor), stripe(o, 0.2, 0.2, d.accentColor), roofStripe(o, -0.2, 0.2, d.accentColor), roofStripe(o, 0.2, 0.2, d.accentColor), ...wing(1.5, 1.14, -1.72, DARK, 0.3));
      return p;
    },
    wedge(d) {
      const o = { len: 3.95, w: 1.78, low: 0.18, r: 0.34, zf: 1.2, zr: -1.2, nose: 0.62, cowl: 0.95, hood: 0.84, deck: -0.9, belt: 0.94, tail: 0.98, cab: [1.05, 0.05, -0.55, -1.75], roof: 0.38, inset: 0.3, taper: 0.14, lampY: 0.5 };
      const p = sedanLike(o);
      p.head = [lamp(1.4, 0.05, 0, 0.55, 1.95)];
      p.tail = [lamp(1.5, 0.07, 0, 0.84, -1.95)];
      p.detail.push(...pair(s => Geo.box(0.04, 0.05, 2.0, d.accentColor, s * 0.885, 0.5, 0)), ...pair(s => Geo.box(0.2, 0.22, 0.6, DARK, s * 0.8, 0.72, -0.75)), Geo.box(1.45, 0.04, 0.3, DARK, 0, 1.05, -1.75));
      return p;
    },
    rally(d) {
      const o = { len: 3.7, w: 1.74, low: 0.26, r: 0.37, zf: 1.15, zr: -1.12, nose: 0.78, cowl: 0.72, hood: 0.92, deck: -1.5, belt: 0.98, tail: 0.98, cab: [0.85, 0.35, -1.3, -1.72], roof: 0.5, inset: 0.18, taper: 0.08 };
      const p = sedanLike(o);
      p.detail.push(stripe(o, 0, 0.5, d.accentColor), roofStripe(o, 0, 0.5, d.accentColor), ...wing(1.5, 1.55, -1.65, d.bodyColor, 0.22));
      for (let i = 0; i < 4; i++) p.detail.push(Geo.cyl(0.13, 0.13, 0.1, 10, 0xfff3c0, -0.48 + i * 0.32, 0.9, 1.76, Math.PI / 2));
      p.detail.push(...pair(s => Geo.box(0.06, 0.32, 0.26, DARK, s * 0.8, 0.28, -1.62)));
      return p;
    },
    muscle(d) {
      const o = { len: 4.15, w: 1.8, low: 0.22, r: 0.39, zf: 1.3, zr: -1.25, nose: 0.8, cowl: 0.45, hood: 0.88, deck: -1.35, belt: 0.88, tail: 0.88, cab: [0.5, -0.05, -0.95, -1.7], roof: 0.43, inset: 0.22, taper: 0.07 };
      const p = sedanLike(o);
      p.detail.push(Geo.box(0.62, 0.16, 0.8, DARK, 0, 0.9, 1.0), Geo.box(0.5, 0.1, 0.06, 0xb9c1c8, 0, 0.92, 1.42), Geo.box(1.5, 0.06, 0.22, d.bodyColor, 0, 0.98, -1.95));
      // Lightning bolt on both sides
      pair(s => {
        const bolt = Geo.sideExtrude(polygon([[1.0, 0.68], [0.1, 0.74], [0.18, 0.6], [-0.75, 0.7], [0.0, 0.42], [-0.05, 0.54]]), 0.02, 0);
        p.detail.push(Geo.tint(bolt.translate(s * 0.905, 0, 0), d.accentColor));
      });
      p.detail.push(stripe(o, 0, 0.16, d.accentColor), roofStripe(o, 0, 0.16, d.accentColor));
      return p;
    },
    sedan(d) {
      const o = { len: 4.25, w: 1.76, low: 0.2, r: 0.35, zf: 1.35, zr: -1.25, nose: 0.74, cowl: 0.85, hood: 0.86, deck: -1.3, belt: 0.9, tail: 0.88, cab: [0.95, 0.4, -0.85, -1.6], roof: 0.46, inset: 0.22, taper: 0.1 };
      const p = sedanLike(o);
      p.detail.push(...pair(s => Geo.box(0.03, 0.04, 2.6, d.accentColor, s * 0.875, 0.62, 0)), Geo.box(0.9, 0.2, 0.05, 0xdfe5ea, 0, 0.5, 2.12), Geo.box(1.4, 0.05, 0.16, d.bodyColor, 0, 0.88, -2.0));
      return p;
    },
    ice(d) {
      const o = { len: 3.8, w: 1.75, low: 0.24, r: 0.34, zf: 1.2, zr: -1.15, nose: 0.75, cowl: 1.25, hood: 0.95, deck: -1.75, belt: 1.0, tail: 1.0, cab: [1.35, 0.95, 0.3, 0.2], roof: 0.75, inset: 0.08, taper: 0.03 };
      const p = sedanLike(o);
      const boxPart = Geo.smooth(Geo.sideExtrude(polygon([[0.35, 0.95], [0.35, 1.95], [-1.85, 1.95], [-1.85, 0.95]]), 1.72, 0.09), 30);
      p.detail.push(Geo.tint(boxPart, d.accentColor));
      // Striped awning, window and a giant cone on the roof
      pair(s => {
        p.detail.push(Geo.box(0.04, 0.5, 1.3, GLASS, s * 0.86, 1.45, -0.7));
        for (let i = 0; i < 6; i++) p.detail.push(Geo.box(0.4, 0.05, 0.25, i % 2 ? 0xffffff : 0xe8407a, s * 1.0, 1.75, -1.32 + i * 0.25, 0, 0, -s * 0.5));
      });
      p.detail.push(Geo.cyl(0.36, 0.05, 0.85, 12, 0xe0a050, 0, 2.35, -0.75), Geo.ball(0.4, 0xff8fb5, 0, 2.9, -0.75), Geo.ball(0.31, 0xfff3d6, 0, 3.3, -0.75), Geo.ball(0.11, 0xe02030, 0, 3.64, -0.75));
      p.detail.push(Geo.box(1.2, 0.6, 0.03, 0xe8407a, 0, 1.42, -1.87), Geo.box(1.0, 0.42, 0.04, 0xfff3d6, 0, 1.42, -1.88));
      return p;
    },
    monster(d) {
      const o = { len: 3.7, w: 1.7, low: 0.95, r: 0.62, zf: 1.2, zr: -1.2, nose: 1.4, cowl: 0.75, hood: 1.52, deck: -0.5, belt: 1.55, tail: 1.45, cab: [0.85, 0.45, -0.4, -0.6], roof: 0.5, inset: 0.16, taper: 0.05, closed: true };
      const p = sedanLike(o);
      p.detail.push(Geo.box(1.4, 0.06, 1.1, DARK, 0, 1.52, -1.2), Geo.box(1.0, 0.2, 2.7, DARK, 0, 0.78, 0));
      pair(s => {
        p.detail.push(Geo.cyl(0.06, 0.06, 1.7, 8, 0xc9d0d6, 0, 0.62, s * 1.2, 0, 0, Math.PI / 2));
        p.detail.push(Geo.cyl(0.05, 0.05, 0.6, 6, 0xffd23c, s * 0.5, 0.88, 1.2), Geo.cyl(0.05, 0.05, 0.6, 6, 0xffd23c, s * 0.5, 0.88, -1.2));
        const flame = Geo.sideExtrude(polygon([[1.7, 1.12], [0.9, 1.34], [1.0, 1.2], [0.1, 1.38], [0.4, 1.18], [-0.7, 1.24], [0.2, 1.06]]), 0.02, 0);
        p.detail.push(Geo.tint(flame.translate(s * 0.855, 0, 0), 0xffe04a));
        p.detail.push(Geo.box(0.07, 0.6, 0.07, d.accentColor, s * 0.68, 1.85, -0.72));
      });
      p.detail.push(Geo.box(1.45, 0.08, 0.08, d.accentColor, 0, 2.14, -0.72));
      for (let i = 0; i < 4; i++) p.detail.push(Geo.cyl(0.1, 0.1, 0.1, 10, 0xfff3c0, -0.45 + i * 0.3, 2.24, -0.7, Math.PI / 2));
      p.wheels = { r: 0.62, w: 0.55, x: 0.95, zf: 1.2, zr: -1.2 };
      return p;
    },
    formula(d) {
      const body = Geo.smooth(Geo.warp(Geo.sideExtrude(polygon([[2.1, 0.22], [2.1, 0.32], [0.7, 0.62], [0.2, 0.66], [-0.5, 0.95], [-0.8, 0.95], [-1.8, 0.55], [-1.8, 0.25]]), 0.8, 0.09),
        (x, y, z) => [x * (z > 0 ? 1 - 0.34 * z / 2.1 * 1.4 : 1 - 0.2 * Math.abs(z) / 1.8), y, z]), 50);
      const pods = pair(s => Geo.smooth(Geo.sideExtrude(polygon([[0.5, 0.22], [0.42, 0.56], [-0.9, 0.5], [-1.1, 0.22]]), 0.42, 0.07), 50).translate(s * 0.52, 0, 0));
      return {
        paint: [body, ...pods],
        glass: [Geo.place(new THREE.BoxGeometry(0.5, 0.05, 0.6), 0, 0.68, 0.3, 0.1)],
        detail: [
          Geo.box(1.7, 0.05, 0.4, d.accentColor, 0, 0.2, 2.0, -0.08), ...pair(s => Geo.box(0.05, 0.25, 0.5, d.bodyColor, s * 0.85, 0.28, 1.98)),
          Geo.box(1.3, 0.05, 0.4, d.accentColor, 0, 1.05, -1.85, -0.15), ...pair(s => Geo.box(0.05, 0.6, 0.5, d.bodyColor, s * 0.65, 0.86, -1.85)),
          Geo.box(0.16, 0.5, 0.2, DARK, 0, 0.75, -1.75),
          Geo.ball(0.2, 0xffffff, 0, 0.86, -0.15), Geo.box(0.3, 0.09, 0.1, GLASS, 0, 0.88, 0.02),
          Geo.box(0.1, 0.03, 1.2, d.accentColor, 0, 0.55, 1.3, 0.21),
          ...pair(s => Geo.box(1.0, 0.04, 0.06, DARK, s * 0.4, 0.42, 1.35)), ...pair(s => Geo.box(1.0, 0.04, 0.06, DARK, s * 0.4, 0.42, -1.3)),
        ],
        head: pair(s => lamp(0.12, 0.06, s * 0.2, 0.36, 2.0)),
        tail: [lamp(0.3, 0.12, 0, 0.45, -1.85)],
        wheels: { r: 0.38, w: 0.4, x: 0.82, zf: 1.35, zr: -1.3 },
        glow: [0.25, 0.45, 2.0, -1.85],
        exhaust: { x: 0.14, y: 0.42, z: -1.85 },
      };
    },
    glider(d) {
      const hull = Geo.smooth(Geo.warp(new THREE.SphereGeometry(1, 22, 14), (x, y, z) => [x * (0.92 - z * 0.24), 0.62 + y * (y > 0 ? 0.3 : 0.22), z * 2.0]), 60);
      return {
        paint: [hull],
        glass: [Geo.smooth(Geo.place(new THREE.SphereGeometry(0.55, 16, 10), 0, 0, 0).scale(0.9, 0.75, 1.35).translate(0, 0.86, 0.25), 60)],
        detail: [
          ...pair(s => Geo.box(0.7, 0.06, 0.9, d.accentColor, s * 0.95, 0.66, -0.9, 0, s * 0.3, s * 0.1)),
          ...pair(s => Geo.box(0.06, 0.6, 0.7, d.accentColor, s * 0.95, 0.98, -1.5, -0.35, 0, -s * 0.25)),
          ...pair(s => Geo.cyl(0.22, 0.27, 0.8, 14, TRIM, s * 0.5, 0.62, -1.7, Math.PI / 2)),
          Geo.box(0.08, 0.03, 1.0, d.accentColor, 0, 0.86, 1.35, 0.27),
        ],
        head: pair(s => lamp(0.22, 0.07, s * 0.36, 0.6, 1.82, s * 0.2)),
        tail: pair(s => Geo.place(new THREE.CylinderGeometry(0.18, 0.18, 0.05, 14), s * 0.5, 0.62, -2.1, Math.PI / 2)),
        wheels: null, hover: true,
        glow: [0.5, 0.62, 2.0, -2.1],
        exhaust: { x: 0.5, y: 0.62, z: -2.1 },
      };
    },

    // ---------- Traffic only ----------
    hatch() {
      return sedanLike({ len: 3.5, w: 1.66, low: 0.24, r: 0.32, zf: 1.08, zr: -1.05, nose: 0.74, cowl: 0.9, hood: 0.9, deck: -1.5, belt: 0.92, tail: 0.9, cab: [1.05, 0.55, -1.2, -1.62], roof: 0.54, inset: 0.18, taper: 0.09 });
    },
    limo() {
      return sedanLike({ len: 4.0, w: 1.7, low: 0.22, r: 0.33, zf: 1.25, zr: -1.2, nose: 0.74, cowl: 0.8, hood: 0.86, deck: -1.25, belt: 0.9, tail: 0.87, cab: [0.9, 0.35, -0.8, -1.5], roof: 0.5, inset: 0.2, taper: 0.09 });
    },
    taxi() {
      const p = SHAPES.limo();
      p.detail.push(Geo.box(0.6, 0.18, 0.22, 0xffd21a, 0, 1.47, -0.2), Geo.box(0.62, 0.05, 0.24, DARK, 0, 1.4, -0.2));
      return p;
    },
    van() {
      const p = sedanLike({ len: 4.4, w: 1.85, low: 0.26, r: 0.35, zf: 1.45, zr: -1.35, nose: 0.85, cowl: 1.75, hood: 1.02, deck: -2.1, belt: 1.08, tail: 1.08, cab: [1.9, 1.35, 0.5, 0.45], roof: 0.9, inset: 0.1, taper: 0.03 });
      p.paint.push(Geo.smooth(Geo.sideExtrude(polygon([[0.7, 1.0], [0.6, 2.02], [-2.05, 2.02], [-2.15, 1.0]]), 1.82, 0.09), 30));
      p.detail.push(...pair(s => Geo.box(0.62, 0.45, 0.03, GLASS, s * 0.42, 1.6, -2.12)), Geo.box(0.04, 0.95, 0.04, TRIM, 0, 1.5, -2.13));
      return p;
    },
    bus() {
      const p = sedanLike({ len: 8.2, w: 2.15, low: 0.3, r: 0.45, zf: 2.6, zr: -2.4, nose: 1.1, cowl: 3.9, hood: 1.2, deck: -3.9, belt: 1.25, tail: 1.25, cab: [3.98, 3.85, -3.85, -3.98], roof: 1.05, inset: 0.05, taper: 0.01 });
      for (let i = 0; i < 6; i++) p.paint.push(...pair(s => Geo.place(new THREE.BoxGeometry(0.06, 1.05, 0.14), s * 0.98, 1.72, -3.2 + i * 1.25)));
      p.detail.push(Geo.box(1.5, 0.14, 4.5, 0xe8ecef, 0, 2.36, -0.4), Geo.box(1.2, 0.3, 0.04, 0xffb000, 0, 1.98, -4.02));
      return p;
    },
    truck() {
      const p = {
        paint: [
          Geo.smooth(Geo.sideExtrude(polygon([[3.7, 0.45], [3.72, 1.35], [3.45, 2.35], [2.1, 2.45], [2.1, 0.45]]), 2.1, 0.12), 30),
          Geo.smooth(Geo.sideExtrude(polygon([[3.1, 2.35], [2.2, 2.95], [2.1, 2.35]]), 1.8, 0.05), 30),
        ],
        glass: [Geo.place(new THREE.BoxGeometry(1.8, 0.75, 0.06), 0, 1.82, 3.6, -0.26), ...pair(s => Geo.place(new THREE.BoxGeometry(0.04, 0.6, 0.8), s * 1.05, 1.8, 2.85))],
        detail: [
          Geo.box(2.2, 2.1, 5.6, 0xeef1f3, 0, 1.75, -0.95), Geo.box(2.0, 0.24, 5.4, TRIM, 0, 0.62, -0.95),
          Geo.box(2.1, 0.16, 0.12, TRIM, 0, 0.5, -3.72), Geo.box(0.05, 1.9, 0.04, 0xaab2b9, 0, 1.75, -3.77),
          ...pair(s => Geo.box(0.06, 1.7, 0.05, 0x8b949c, s * 0.5, 1.75, -3.77)),
          ...pair(s => Geo.box(0.5, 0.12, 0.02, 0xffd21a, s * 0.72, 0.84, -3.78)),
          Geo.box(0.44, 0.13, 0.03, 0xf4f4f0, 0, 0.52, -3.79),
          Geo.box(1.5, 0.5, 0.05, TRIM, 0, 0.95, 3.72),
        ],
        head: pair(s => lamp(0.34, 0.18, s * 0.75, 0.68, 3.7)),
        tail: pair(s => lamp(0.4, 0.16, s * 0.82, 0.66, -3.76)),
        wheels: { r: 0.46, w: 0.36, x: 0.88, zf: 2.9, zr: -2.7, extra: [-1.6] },
        glow: [0.82, 0.66, 3.7, -3.76],
      };
      // Big colored band on the trailer
      p.paint.push(...pair(s => Geo.place(new THREE.BoxGeometry(0.03, 0.7, 5.5), s * 1.11, 1.75, -0.95)), Geo.place(new THREE.BoxGeometry(1.9, 0.6, 0.03), 0, 2.3, -3.77));
      return p;
    },
    tractor() {
      return {
        paint: [
          Geo.smooth(Geo.sideExtrude(polygon([[1.75, 0.75], [1.7, 1.25], [0.2, 1.35], [0.2, 0.75]]), 0.8, 0.09), 30),
          Geo.place(new THREE.BoxGeometry(1.35, 0.09, 1.35), 0, 2.38, -0.55),
          ...pair(s => Geo.place(new THREE.BoxGeometry(0.42, 0.08, 1.1), s * 0.78, 1.5, -0.85)),
        ],
        glass: [Geo.place(new THREE.BoxGeometry(1.15, 0.95, 1.15), 0, 1.86, -0.55)],
        detail: [
          Geo.box(0.7, 0.4, 2.8, TRIM, 0, 0.72, 0.1), Geo.cyl(0.06, 0.06, 0.9, 8, DARK, 0.28, 1.7, 0.9),
          Geo.box(0.9, 0.8, 0.9, TRIM, 0, 1.05, -0.65),
          ...pair(s => Geo.place(wheelGeo(0.72, 0.4, 0xf2c230), s * 0.8, 0.72, -0.85)),
          ...pair(s => Geo.place(wheelGeo(0.42, 0.28, 0xf2c230), s * 0.68, 0.42, 1.2)),
        ],
        head: pair(s => lamp(0.16, 0.14, s * 0.26, 1.08, 1.8)),
        tail: pair(s => lamp(0.2, 0.16, s * 0.8, 1.38, -1.42)),
        wheels: null, glow: [0.8, 1.38, 1.8, -1.42],
      };
    },
    bike(d, jacket = 0x2a333c) {
      return {
        paint: [Geo.smooth(Geo.sideExtrude(polygon([[0.55, 0.6], [0.62, 0.95], [0.1, 1.0], [-0.4, 0.86], [-1.0, 1.0], [-0.95, 0.85], [-0.3, 0.55]]), 0.36, 0.07), 40)],
        glass: [Geo.place(new THREE.BoxGeometry(0.3, 0.28, 0.04), 0, 1.12, 0.6, -0.6)],
        detail: [
          Geo.box(0.42, 0.62, 0.3, jacket, 0, 1.3, -0.12, 0.35), Geo.ball(0.2, 0xffffff, 0, 1.7, 0.08), Geo.box(0.28, 0.1, 0.06, GLASS, 0, 1.72, 0.26),
          ...pair(s => Geo.box(0.12, 0.12, 0.62, jacket, s * 0.26, 1.34, 0.28, 0.45)),
          ...pair(s => Geo.box(0.15, 0.5, 0.2, 0x2b3440, s * 0.24, 0.72, -0.2, -0.5)),
          Geo.box(0.72, 0.05, 0.05, DARK, 0, 1.12, 0.52), Geo.box(0.08, 0.6, 0.08, 0x9aa3ab, 0, 0.7, 0.7, -0.35),
          Geo.box(0.24, 0.22, 0.4, TRIM, 0, 0.5, 0),
        ],
        head: [lamp(0.18, 0.14, 0, 0.92, 0.66)], tail: [lamp(0.2, 0.1, 0, 0.94, -1.0)],
        wheels: { r: 0.34, w: 0.16, x: 0, zf: 0.82, zr: -0.78 }, glow: [0.05, 0.94, 0.8, -1.0],
      };
    },
  };

  // ---------- Assembly ----------
  const kits = new Map();
  function kit(shape, def) {
    const key = def ? def.id : shape;
    if (kits.has(key)) return kits.get(key);
    const raw = SHAPES[shape](def || {});
    const w = raw.wheels;
    const k = {
      paint: Geo.merge(raw.paint), glass: Geo.merge(raw.glass), detail: Geo.merge(raw.detail),
      head: Geo.merge(raw.head), tail: Geo.merge(raw.tail),
      night: nightGlow(...raw.glow), wheel: w ? wheelGeo(w.r, w.w, def ? def.rimColor : 0xb9c1c8) : null,
      wheels: w, hover: raw.hover, exhaust: raw.exhaust,
    };
    // Traffic wheels are baked into the detail mesh: fewer draw calls.
    if (!def && w) {
      const parts = [k.detail];
      const xs = w.x ? [-w.x, w.x] : [0];
      [w.zf, w.zr, ...(w.extra || [])].forEach(z => xs.forEach(x => parts.push(k.wheel.clone().translate(x, w.r, z))));
      k.wheel.dispose();
      k.detail = Geo.merge(parts);
      k.wheel = null;
    }
    kits.set(key, k);
    return k;
  }

  const shadowGeo = {};
  function blobShadow(w, l) {
    const key = w + 'x' + l;
    if (!shadowGeo[key]) shadowGeo[key] = Geo.flat(w, l, 0xffffff, 0, 0.065, 0);
    const mesh = new THREE.Mesh(shadowGeo[key], materials().shadow);
    mesh.renderOrder = 1;
    return mesh;
  }

  function assemble(k, color, shadowW, shadowL) {
    const m = materials();
    const group = new THREE.Group();
    const add = (geo, mat, cast) => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = !!cast;
      group.add(mesh);
      return mesh;
    };
    add(k.paint, paintMaterial(color), true);
    add(k.glass, m.glass);
    add(k.detail, m.detail, true);
    add(k.head, m.head);
    const tail = add(k.tail, m.tail);
    add(k.night, m.night).renderOrder = 3;
    group.add(blobShadow(shadowW, shadowL));
    group.userData.setBrake = on => { tail.material = on ? m.brake : m.tail; };
    return group;
  }

  // The player's car: turning wheels, nitro flames, optional underglow.
  function buildCarMesh(def, scale = 1) {
    const m = materials();
    const k = kit(def.shape, def);
    const group = assemble(k, def.bodyColor, 2.7, 5.2);
    const wheels = [];
    if (k.wheels) {
      const w = k.wheels;
      [[-w.x, w.zf], [w.x, w.zf], [-w.x, w.zr], [w.x, w.zr]].forEach(([x, z]) => {
        const steer = new THREE.Group();
        steer.position.set(x, w.r, z);
        const mesh = new THREE.Mesh(k.wheel, m.detail);
        mesh.castShadow = true;
        steer.add(mesh);
        group.add(steer);
        wheels.push({ steer, mesh, front: z > 0, r: w.r });
      });
    }
    if (def.glow) {
      if (!k.under) k.under = Geo.flat(4.0, 6.4, def.glow, 0, 0.075, 0);
      const under = new THREE.Mesh(k.under, m.neon);
      under.renderOrder = 2;
      group.add(under);
    }
    const flames = [];
    if (!k.flame) k.flame = new THREE.ConeGeometry(0.15, 1.5, 9).rotateX(-Math.PI / 2).translate(0, 0, -0.75);
    pair(s => {
      const f = new THREE.Mesh(k.flame, m.flame);
      f.position.set(s * k.exhaust.x, k.exhaust.y, k.exhaust.z);
      f.visible = false;
      group.add(f);
      flames.push(f);
    });
    group.userData.hover = !!k.hover;
    group.userData.animate = (dt, speed, steerAngle, boost, time) => {
      wheels.forEach(w => {
        w.mesh.rotation.x += speed * dt / w.r;
        if (w.front) w.steer.rotation.y = steerAngle;
      });
      flames.forEach((f, i) => {
        f.visible = boost > 0.02;
        f.scale.set(1, 1, boost * (0.8 + 0.35 * Math.sin(time * 55 + i * 2)) + 0.01);
      });
    };
    group.scale.setScalar(scale);
    return group;
  }

  // ---------- Traffic ----------
  function buildTrafficCar(color, type = 'hatch') {
    const big = type === 'bus';
    return assemble(kit(type), color, big ? 3.2 : 2.6, big ? 10 : type === 'van' ? 5.6 : 4.9);
  }
  function buildTruck(color) { return assemble(kit('truck'), color, 3.3, 9.2); }
  function buildMotorcycle(color) { return assemble(kit('bike'), color, 1.2, 3); }

  return {
    defs: CAR_DEFS,
    buildCarMesh,
    buildTrafficCar,
    buildTruck,
    buildMotorcycle,
    setEnvironment,
    softTexture: () => materials().shadow.map,
  };
})();
