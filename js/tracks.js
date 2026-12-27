/* ============================================================
   Highway Rush – Track / Environment Definitions
   ============================================================ */

const Tracks = (() => {

  const TRACK_DEFS = [
    {
      id: 'city',
      name: 'Stadt',
      desc: 'Hochhäuser im Sonnenschein',
      skyColor: 0xb4dcf2,
      // Fog color must match the sky color, otherwise fogged-out geometry
      // fades to a different shade than the background and creates a hard
      // visible "wall" where the two meet (see buildEnvironment()). The painted
      // sky (paintSky) also starts with exactly this color at the horizon.
      fogColor: 0xb4dcf2,
      fogNear: 70,
      fogFar: 250,
      zenithColor: 0x2f7fd6,
      roadColor: 0x4a4e57,
      lineColor: 0xffffff,
      ambientColor: 0xd6ecff,
      bounceColor: 0x8a8375,
      ambientIntensity: 0.68,
      sunColor: 0xfff0cf,
      sunIntensity: 0.95,
      sunPosition: [-22, 34, 14],
      hasBuildingLights: false,
      groundColor: 0x9aa58c,
      envObjects: 'city',
    },
    {
      id: 'nature',
      name: 'Landschaft',
      desc: 'Felder, Kühe und Windräder',
      skyColor: 0xc2e5f3,
      fogColor: 0xc2e5f3,
      fogNear: 80,
      fogFar: 260,
      zenithColor: 0x3f93d8,
      roadColor: 0x565656,
      lineColor: 0xffffff,
      ambientColor: 0xdff0ff,
      bounceColor: 0x7d8f4a,
      ambientIntensity: 0.66,
      sunColor: 0xffe2a6,
      sunIntensity: 1.0,
      sunPosition: [26, 30, 8],
      hasBuildingLights: false,
      groundColor: 0x6fa03a,
      envObjects: 'nature',
    },
    {
      id: 'night',
      name: 'Nacht',
      desc: 'Neonlichter und Sterne',
      skyColor: 0x1b1a3f,
      fogColor: 0x1b1a3f,
      fogNear: 40,
      fogFar: 220,
      zenithColor: 0x05060f,
      roadColor: 0x3a3c4d,
      lineColor: 0xffc98a,
      ambientColor: 0x7d8cff,
      bounceColor: 0x3a2450,
      ambientIntensity: 0.62,
      sunColor: 0x9fb4ff,
      sunIntensity: 0.55,
      sunPosition: [16, 34, -10],
      hasBuildingLights: true,
      groundColor: 0x20213a,
      envObjects: 'night',
    },
  ];

  const ROAD_WIDTH = 14;    // total road width
  // Lane markings sit slightly above the road plane instead of perfectly
  // coplanar with it, so they never z-fight/flicker with the road surface.
  // Kept comfortably large (rather than a hair's-width offset) so the
  // separation survives depth-buffer precision loss at distance too.
  const LINE_Y = 0.05;
  // Offset (world Z, relative to a dash tile's own origin) of the tile's
  // frontmost/nearest dash. Must match the "-d * 6 - 2" placement used in
  // buildDashTile() below for d = 0.
  const DASH_TILE_FRONT_OFFSET = -2;
  // A dash tile must not be recycled (teleported far behind) until its
  // frontmost dash has scrolled past the closest point of the ground that can
  // ever be visible at the bottom edge of the screen, or it visibly pops right
  // in front of the player. That point depends on the camera (js/camera.js,
  // CameraRig.closestVisibleGroundZ) and stays below 16 for every screen shape
  // and boost level – tests/camera-rig.test.js checks it.
  const ROAD_RECYCLE_VISIBLE_LIMIT_Z = 24;
  const LANE_COUNT = 4;
  const LANE_WIDTH = ROAD_WIDTH / LANE_COUNT;
  // Marking tiles: small repeated segments just for the dashes (they scroll)
  // Road surface itself is a single large static plane — never gaps
  const TILE_LENGTH = 60;   // dash-tile length for recycling markings
  const NUM_SEGMENTS = 6;   // number of marking tiles
  const TOTAL_ROAD_LENGTH = TILE_LENGTH * NUM_SEGMENTS;
  // Roadside blocks: one block = a few merged meshes, scrolled as a whole.
  const CHUNK_LENGTH = 60;
  const CHUNK_COUNT = 6;
  const CHUNK_RECYCLE_Z = 90; // a block is 60 long and starts at its near edge

  // Lane center X positions
  function getLaneX(lane) {
    // lanes 0..3, centered around 0
    return (lane - (LANE_COUNT - 1) / 2) * LANE_WIDTH;
  }

  // ---------- Small helpers ----------
  let seed = 7;
  function rnd(min = 0, max = 1) {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return min + (seed / 4294967296) * (max - min);
  }
  const pick = arr => arr[Math.floor(rnd(0, arr.length)) % arr.length];
  const css = hex => '#' + hex.toString(16).padStart(6, '0');
  const mix = (a, b, t) => {
    const ch = s => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t);
    return (ch(16) << 16) | (ch(8) << 8) | ch(0);
  };

  // Returns null outside a browser (automated tests run without a canvas).
  function canvasTexture(w, h, draw, { repeat = false, mip = true } = {}) {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (!mip) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; }
    t.anisotropy = 4;
    return t;
  }

  // ---------- Sky ----------
  // One painted panorama: gradient, sun or moon, clouds or stars, and a far
  // skyline / mountains. Straight ahead (-Z) is at u = 0.25.
  function paintSky(def) {
    return canvasTexture(2048, 1024, (g, W, H) => {
      const hor = H / 2;
      const night = def.id === 'night';
      const grad = g.createLinearGradient(0, 0, 0, hor);
      grad.addColorStop(0, css(def.zenithColor));
      grad.addColorStop(0.55, css(mix(def.zenithColor, def.fogColor, 0.35)));
      grad.addColorStop(0.9, css(mix(def.zenithColor, def.fogColor, 0.92)));
      grad.addColorStop(1, css(def.fogColor));
      g.fillStyle = grad;
      g.fillRect(0, 0, W, hor);
      g.fillStyle = css(def.fogColor);
      g.fillRect(0, hor, W, hor);

      const glow = (x, y, r, color, a) => {
        const rg = g.createRadialGradient(x, y, 0, x, y, r);
        rg.addColorStop(0, `rgba(${color},${a})`);
        rg.addColorStop(1, `rgba(${color},0)`);
        g.fillStyle = rg;
        g.fillRect(x - r, y - r, r * 2, r * 2);
      };
      if (night) {
        for (let i = 0; i < 900; i++) {
          g.fillStyle = `rgba(255,255,${Math.floor(rnd(200, 255))},${rnd(0.25, 1)})`;
          const s = rnd(0.8, 2.6);
          g.fillRect(rnd(0, W), rnd(0, hor - 60), s, s);
        }
        glow(610, 330, 150, '190,205,255', 0.4);
        g.fillStyle = '#f2f0dc';
        g.beginPath(); g.arc(610, 330, 34, 0, 7); g.fill();
        g.fillStyle = 'rgba(190,185,160,0.55)';
        [[600, 320, 8], [622, 340, 6], [612, 350, 4], [625, 316, 4]].forEach(([x, y, r]) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); });
        for (let i = 0; i < 9; i++) glow(rnd(0, W), hor + 10, rnd(120, 220), pick(['255,60,160', '60,120,255', '160,60,255']), 0.3);
      } else {
        const sx = def.id === 'nature' ? 700 : 330;
        glow(sx, 300, 260, '255,246,214', 0.85);
        g.fillStyle = '#fffdf0';
        g.beginPath(); g.arc(sx, 300, 30, 0, 7); g.fill();
        // Puffy clouds with a flat, slightly shaded belly
        for (let i = 0; i < 22; i++) {
          const cx = i * W / 22 + rnd(-30, 30), cy = rnd(250, 455), s = rnd(0.5, 1) * (1.25 - (cy - 250) / 330);
          const n = 5 + Math.floor(rnd(0, 4));
          for (let pass = 0; pass < 2; pass++) {
            g.fillStyle = pass ? 'rgba(255,255,255,0.95)' : css(mix(0xffffff, def.zenithColor, 0.28));
            for (let k = 0; k < n; k++) {
              const t = k / (n - 1) - 0.5;
              const r = (34 - Math.abs(t) * 40) * s;
              g.beginPath(); g.ellipse(cx + t * 150 * s, cy - r * 0.45 + (pass ? 0 : 7 * s), r * 1.15, r * 0.8, 0, 0, 7); g.fill();
            }
          }
        }
      }
      // Far silhouettes, almost swallowed by the haze
      const layers = night ? [0.35, 0.7] : [0.16, 0.3];
      layers.forEach((t, layer) => {
        const dark = night ? 0x0a0a1e : def.id === 'nature' ? 0x3a7a78 : 0x5b86ab;
        g.fillStyle = css(mix(def.fogColor, dark, t));
        if (def.id === 'nature') {
          g.beginPath(); g.moveTo(0, hor);
          for (let x = 0; x <= W; x += 8) {
            const a = x / W * Math.PI * 2;
            const y = layer ? 16 + 9 * Math.sin(a * 7) + 6 * Math.sin(a * 17 + 2) : 42 + 22 * Math.sin(a * 5 + 1) + 14 * Math.abs(Math.sin(a * 13)) + 8 * Math.sin(a * 31);
            g.lineTo(x, hor - Math.max(4, y));
          }
          g.lineTo(W, hor); g.fill();
        } else {
          for (let x = 0; x < W;) {
            const w = rnd(14, 40), h = rnd(12, layer ? 46 : 84);
            g.fillRect(x, hor - h, w, h);
            if (rnd() > 0.8) g.fillRect(x + w / 2 - 1, hor - h - 14, 2, 14);
            if (night) {
              const keep = g.fillStyle;
              for (let k = 0; k < h / 5; k++) if (rnd() > 0.45) {
                g.fillStyle = pick(['#ffd27a', '#7ab8ff', '#ff8ad0']);
                g.fillRect(x + rnd(2, w - 3), hor - rnd(3, h - 2), 1.6, 1.6);
              }
              g.fillStyle = keep;
            }
            x += w + (rnd() > 0.6 ? rnd(2, 14) : 0);
          }
        }
      });
    }, { mip: false });
  }

  function buildSky(texture) {
    const mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: texture } },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform sampler2D map; varying vec3 vDir;
        void main(){ vec3 d = normalize(vDir);
          vec2 uv = vec2(atan(d.z, d.x) * 0.15915494 + 0.5, asin(clamp(d.y, -1.0, 1.0)) * 0.31830989 + 0.5);
          gl_FragColor = vec4(texture2D(map, uv).rgb, 1.0); }`,
      side: THREE.BackSide, depthTest: false, depthWrite: false, fog: false,
    });
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 20), mat);
    mesh.renderOrder = -10;
    mesh.frustumCulled = false;
    return mesh;
  }

  // ---------- Textures ----------
  const CELLS = 8;
  // Window pattern; "lit" paints only the glowing windows (night).
  function facadeTexture(style, lit) {
    return canvasTexture(512, 512, (g, W) => {
      const c = W / CELLS;
      g.fillStyle = lit ? '#000' : '#fff';
      g.fillRect(0, 0, W, W);
      for (let y = 0; y < CELLS; y++) for (let x = 0; x < CELLS; x++) {
        const px = x * c, py = y * c;
        const [ix, iy, iw, ih] = style === 'glass' ? [2, 9, c - 4, c - 13] : [14, 13, c - 28, c - 24];
        if (lit) {
          if (rnd() > 0.42) continue;
          g.fillStyle = pick(['#ffcf70', '#ffe0a0', '#ffb347', '#8fd0ff', '#ff9ad5']);
          g.globalAlpha = rnd(0.45, 1);
          g.fillRect(px + ix, py + iy, iw, ih);
          g.globalAlpha = 1;
        } else {
          const v = Math.floor(rnd(0, 34));
          const lg = g.createLinearGradient(0, py + iy, 0, py + iy + ih);
          const base = style === 'glass' ? [104 + v, 150 + v, 186 + v] : [62 + v, 88 + v, 112 + v];
          lg.addColorStop(0, `rgb(${base.map(b => b + 42)})`);
          lg.addColorStop(1, `rgb(${base})`);
          g.fillStyle = lg;
          g.fillRect(px + ix, py + iy, iw, ih);
          if (style !== 'glass') {
            g.fillStyle = 'rgba(0,0,0,0.16)';
            g.fillRect(px + ix - 3, py + iy + ih, iw + 6, 4);
            g.fillStyle = '#e9edf0';
            g.fillRect(px + c / 2 - 1.5, py + iy, 3, ih);
          }
        }
      }
    }, { repeat: true });
  }

  const SIGNS = [
    ['blue', 'Zoo 3 km'], ['blue', 'Strand 8 km'], ['blue', 'Zentrum'], ['blue', 'Berge 12 km'],
    ['ad', 'PIZZA', '#d8322a', '#fff2c8'], ['ad', 'EIS', '#ff7fae', '#fff'], ['ad', 'KINO', '#222a4a', '#ffd21a'], ['ad', 'LIMO', '#f5b400', '#17324d'],
    ['town', 'Kuhdorf'], ['town', 'Tannenau'], ['town', 'Wiesental'], ['town', 'Apfelbach'],
    ['neon', 'HOTEL', '#ff3b8d'], ['neon', 'DISCO', '#35eaff'], ['neon', 'NUDELN', '#ffb52e'], ['neon', 'KINO', '#a26bff'],
  ];
  function signTexture() {
    return canvasTexture(1024, 512, g => {
      SIGNS.forEach(([kind, text, bg, fg], i) => {
        const x = (i % 4) * 256, y = Math.floor(i / 4) * 128;
        g.save();
        g.beginPath(); g.rect(x, y, 256, 128); g.clip();
        g.textAlign = 'center'; g.textBaseline = 'middle';
        const font = s => { g.font = `700 ${s}px Bahnschrift, "DIN Alternate", "Roboto Condensed", "Arial Narrow", Arial, sans-serif`; };
        const fill = c => { g.fillStyle = c; g.fillRect(x, y, 256, 128); };
        const frame = c => { g.strokeStyle = c; g.lineWidth = 6; g.strokeRect(x + 9, y + 9, 238, 110); };
        if (kind === 'blue') { fill('#0b57a8'); frame('#fff'); font(44); g.fillStyle = '#fff'; }
        if (kind === 'town') { fill('#ffcf1a'); frame('#1a1a1a'); font(46); g.fillStyle = '#1a1a1a'; }
        if (kind === 'ad') { fill(bg); font(78); g.fillStyle = fg; }
        if (kind === 'neon') { fill('#0b0a1c'); frame(bg); font(58); g.shadowColor = bg; g.shadowBlur = 18; g.fillStyle = bg; g.fillText(text, x + 128, y + 68, 220); g.fillStyle = '#fff'; g.shadowBlur = 8; }
        g.fillText(text, x + 128, y + 68, 220);
        g.restore();
      });
    });
  }
  function signPlane(index, w, h, x, y, z, ry = 0) {
    const geo = new THREE.PlaneGeometry(w, h);
    const uv = geo.attributes.uv;
    const col = index % 4, row = Math.floor(index / 4);
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (col + 0.01 + uv.getX(i) * 0.98) / 4, 1 - (row + 0.99 - uv.getY(i) * 0.98) / 4);
    return Geo.place(geo, x, y, z, 0, ry);
  }

  // Quiet asphalt grain: it scrolls with the road and makes speed readable.
  function asphaltTexture() {
    return canvasTexture(256, 512, (g, W, H) => {
      g.fillStyle = '#f4f4f4';
      g.fillRect(0, 0, W, H);
      for (let i = 0; i < 2600; i++) {
        g.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.5)' : 'rgba(0,0,0,0.09)';
        g.fillRect(rnd(0, W), rnd(0, H), 2, 3);
      }
      // Worn tyre tracks in every lane
      for (let l = 0; l < 4; l++) for (const o of [0.27, 0.73]) {
        const x = (l + o) * W / 4;
        const lg = g.createLinearGradient(x - 9, 0, x + 9, 0);
        lg.addColorStop(0, 'rgba(0,0,0,0)'); lg.addColorStop(0.5, 'rgba(0,0,0,0.13)'); lg.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = lg;
        g.fillRect(x - 9, 0, 18, H);
      }
      // Repaired patches
      [[20, 60, 38, 90], [150, 260, 44, 60], [86, 390, 34, 80]].forEach(([x, y, w, h]) => {
        g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(x, y, w, h);
      });
    }, { repeat: true });
  }

  // ---------- Roadside objects (all append raw geometry to a block "b") ----------
  function facade(b, style, w, h, d, x, z, color) {
    const geo = new THREE.BoxGeometry(w, h, d);
    const uv = geo.attributes.uv;
    const cell = style === 'glass' ? 2.6 : 3.0;
    const ox = Math.floor(rnd(0, CELLS)) / CELLS, oy = Math.floor(rnd(0, CELLS)) / CELLS;
    for (let i = 0; i < uv.count; i++) {
      const face = Math.floor(i / 4);
      if (face === 2 || face === 3) { uv.setXY(i, 0.001, 0.999); continue; }
      const width = face < 2 ? d : w;
      uv.setXY(i, uv.getX(i) * Math.max(1, Math.round(width / cell)) / CELLS + ox, uv.getY(i) * Math.max(1, Math.round(h / cell)) / CELLS + oy);
    }
    b[style].push(Geo.tint(Geo.place(geo, x, h / 2, z), color));
  }

  function blob(b, x, z, r, y = 0.03) { // soft shadow under trees etc.
    b.solid.push(Geo.tint(Geo.place(new THREE.CircleGeometry(r, 9), x, y, z, -Math.PI / 2), b.shade));
  }

  function roundTree(b, x, z, s, leaf, trunk = 0x6b4a2f) {
    blob(b, x, z, 1.7 * s);
    b.solid.push(Geo.cyl(0.13 * s, 0.2 * s, 1.8 * s, 6, trunk, x, 0.9 * s, z));
    b.solid.push(Geo.ball(1.35 * s, leaf, x, 2.7 * s, z, 1, 0.95, 1));
    b.solid.push(Geo.ball(0.95 * s, mix(leaf, 0xffffff, 0.13), x + 0.5 * s, 3.4 * s, z + 0.35 * s));
    b.solid.push(Geo.ball(0.85 * s, mix(leaf, 0x000000, 0.12), x - 0.75 * s, 2.35 * s, z + 0.3 * s));
  }
  function fir(b, x, z, s, color) {
    blob(b, x, z, 1.6 * s);
    b.solid.push(Geo.cyl(0.16 * s, 0.22 * s, 1 * s, 6, 0x5b3f2a, x, 0.5 * s, z));
    [[1.6, 2, 1.8], [1.25, 1.8, 3.0], [0.85, 1.6, 4.1]].forEach(([r, h, y], i) =>
      b.solid.push(Geo.tint(Geo.place(new THREE.ConeGeometry(r * s, h * s, 8), x, y * s, z, 0, i), mix(color, 0xffffff, i * 0.07))));
  }

  function lampPost(b, side, z, night) {
    const x = side * 8.7;
    b.solid.push(Geo.cyl(0.07, 0.11, 6.4, 6, 0x5d666f, x, 3.2, z), Geo.box(1.9, 0.09, 0.12, 0x5d666f, x - side * 0.85, 6.4, z), Geo.box(0.8, 0.1, 0.3, 0x3c444c, x - side * 1.6, 6.36, z));
    if (night) {
      b.glow.push(Geo.tint(Geo.place(new THREE.PlaneGeometry(2.6, 2.6), x - side * 1.6, 6.2, z + 0.2), 0xffb45a));
      b.glow.push(Geo.flat(9, 13, 0xff9a3c, x - side * 2.6, 0.04, z)); // light pool on the road
      b.bright.push(Geo.box(0.7, 0.05, 0.24, 0xffe3b0, x - side * 1.6, 6.29, z));
    }
  }

  function guardRail(b, side) {
    const x = side * 8.15;
    b.solid.push(Geo.box(0.08, 0.3, CHUNK_LENGTH, 0xc3cbd1, x, 0.68, -CHUNK_LENGTH / 2));
    for (let i = 0; i < 12; i++) {
      b.solid.push(Geo.box(0.1, 0.7, 0.14, 0x8d979f, x + side * 0.08, 0.35, -i * 5 - 2.5));
      if (i % 2) b.solid.push(Geo.box(0.04, 0.12, 0.2, 0xff9a1a, x - side * 0.06, 0.7, -i * 5 - 2.4));
    }
  }

  function gantry(b, z, signs) {
    b.gantryZ = z;
    [-1, 1].forEach(s => b.solid.push(Geo.box(0.35, 11.4, 0.35, 0x77828b, s * 9, 5.7, z)));
    b.solid.push(Geo.box(18.3, 0.28, 0.3, 0x77828b, 0, 11.2, z), Geo.box(18.3, 0.2, 0.3, 0x77828b, 0, 9.9, z));
    signs.forEach((index, i) => {
      const x = signs.length === 1 ? 0 : (i ? 4 : -4);
      b.solid.push(Geo.box(6.3, 3.1, 0.12, 0xdfe5ea, x, 10.4, z + 0.2));
      b.sign.push(signPlane(index, 6.2, 3, x, 10.4, z + 0.3));
    });
  }

  function cityBlock(b, n) {
    const night = b.night;
    const pave = night ? 0x34344e : 0xcfcac0;
    [-1, 1].forEach(side => {
      b.solid.push(Geo.box(6.2, 0.18, CHUNK_LENGTH, pave, side * 10.7, 0.05, -CHUNK_LENGTH / 2));
      for (let i = 0; i < 10; i++) b.solid.push(Geo.box(6.2, 0.19, 0.09, mix(pave, 0, 0.14), side * 10.7, 0.055, -i * 6 - 3));
      const wall = night ? [0x2a2850, 0x1f2a52, 0x3a2350, 0x232345] : [0xd9a58a, 0xf0dcb4, 0xb8c9d6, 0xe8e2d6, 0xc97f63, 0x9db7a6];
      const tower = night ? [0x25305e, 0x2c2560, 0x1c2c50] : [0xbfe0f2, 0xa9c8e6, 0xd6e8ee, 0x9fc4c9];
      // Front row: shops with colorful awnings
      for (let z = -1; z > -CHUNK_LENGTH + 4;) {
        const d = Math.min(rnd(9, 14), CHUNK_LENGTH - 0.5 + z);
        const w = rnd(8, 11), h = Math.round(rnd(3, 8)) * 3;
        const x = side * (14 + w / 2), cz = z - d / 2;
        facade(b, 'wall', w, h, d - 0.4, x, cz, pick(wall));
        b.solid.push(Geo.box(w + 0.5, 0.45, d, night ? 0x3b3a62 : 0xf5f1e8, x, h + 0.1, cz));
        b.solid.push(Geo.box(0.12, 2.6, d - 1, night ? 0x10122a : 0x3c5468, side * 13.98, 1.5, cz));
        const awning = pick([0xe2483d, 0x2f8f6b, 0xf0a81f, 0x3b78c4, 0xd6568f]);
        const strips = Math.max(3, Math.floor(d / 1.6));
        for (let k = 0; k < strips; k++) b.solid.push(Geo.box(1.7, 0.09, (d - 1) / strips, k % 2 ? 0xfaf6ee : awning, side * 13.2, 3.1, z - 0.5 - (k + 0.5) * (d - 1) / strips, 0, 0, -side * -0.35));
        if (night) {
          const c = pick([0xff3b8d, 0x35eaff, 0xa26bff, 0xffb52e]);
          b.bright.push(Geo.box(0.1, 0.12, d - 1, c, side * 13.85, 3.6, cz), Geo.box(0.14, h, 0.14, c, side * 13.95, h / 2, z - 0.3));
          b.glow.push(Geo.flat(7, d + 3, c, side * 11, 0.17, cz));
        }
        if (rnd() > 0.45) b.solid.push(Geo.box(2, 1.2, 2, 0x9aa3aa, x, h + 0.8, cz + 1), Geo.cyl(0.05, 0.05, 3, 5, 0x6f7a83, x + 1.5, h + 1.8, cz));
        else b.solid.push(Geo.cyl(1.1, 1.1, 1.8, 10, 0xa5673f, x, h + 1.9, cz), Geo.tint(Geo.place(new THREE.ConeGeometry(1.3, 0.8, 10), x, h + 3.2, cz), 0x6b4a35));
        if (rnd() > 0.35) {
          const index = night ? 12 + Math.floor(rnd(0, 4)) : 4 + Math.floor(rnd(0, 4));
          const sy = Math.min(h - 1.6, rnd(5.6, 8));
          b.sign.push(signPlane(index, 3.6, 1.8, side * 12.1, sy, z - 0.05), signPlane(index, 3.6, 1.8, side * 12.1, sy, z - 0.27, Math.PI));
          b.solid.push(Geo.box(3.8, 2, 0.16, 0x2a3138, side * 12.1, sy, z - 0.16));
        }
        z -= d;
      }
      // Back row: glass towers
      for (let i = 0; i < 3; i++) {
        const w = rnd(10, 15), h = rnd(26, 62), d = rnd(11, 15), x = side * rnd(32, 44), z = -10 - i * 20;
        const color = pick(tower);
        facade(b, 'glass', w, h, d, x, z, color);
        facade(b, 'glass', w * 0.7, h + 7, d * 0.7, x, z, color);
        if (night) b.bright.push(Geo.box(w + 0.1, 0.4, d + 0.1, pick([0xff3b8d, 0x35eaff, 0xa26bff]), x, h, z));
      }
      for (let i = 0; i < 4; i++) {
        const z = -7.5 - i * 15;
        lampPost(b, side, z, night);
        if (night) b.solid.push(Geo.cyl(0.6, 0.45, 0.7, 8, 0x4a4a70, side * 10.6, 0.45, z - 7), Geo.ball(0.8, 0x2f6f66, side * 10.6, 1.3, z - 7));
        else roundTree(b, side * 10.6, z - 7, rnd(0.85, 1.1), pick([0x4f9a3a, 0x6aae3e, 0x3f8a45]));
      }
    });
    if (n % 3 === 1) gantry(b, -30, [Math.floor(rnd(0, 4)), Math.floor(rnd(0, 4))]);
  }

  function cow(b, x, z, turn) {
    const parts = [
      Geo.box(0.85, 0.8, 1.7, 0xf6f1e8, 0, 1.05, 0), Geo.box(0.5, 0.55, 0.6, 0xf6f1e8, 0, 1.35, 1.1), Geo.box(0.42, 0.28, 0.2, 0xf2b8a8, 0, 1.22, 1.45),
      Geo.box(0.88, 0.45, 0.55, 0x3a2c26, 0, 1.24, 0.3), Geo.box(0.88, 0.5, 0.45, 0x3a2c26, 0, 1.0, -0.6), Geo.box(0.85, 0.12, 0.16, 0x3a2c26, 0, 1.55, 1.0),
    ];
    [[-0.3, 0.6], [0.3, 0.6], [-0.3, -0.6], [0.3, -0.6]].forEach(([lx, lz]) => parts.push(Geo.box(0.18, 0.7, 0.18, 0xeae2d4, lx, 0.35, lz)));
    parts.forEach(p => b.solid.push(p.rotateY(turn).translate(x, 0, z)));
    blob(b, x, z, 1.1, 0.06);
  }

  function farm(b, x, z, side) {
    const house = (hx, hz, w, h, d, wall, roof) => {
      b.solid.push(Geo.box(w, h, d, wall, hx, h / 2, hz));
      const r = new THREE.CylinderGeometry(0.01, w * 0.72, w * 0.5, 4, 1);
      r.rotateY(Math.PI / 4); r.scale(1, 1, d / w * 1.02);
      b.solid.push(Geo.tint(Geo.place(r, hx, h + w * 0.25, hz), roof));
      for (let i = 0; i < 3; i++) b.solid.push(Geo.box(0.08, 1, 0.9, 0x3c5468, hx - side * (w / 2 + 0.02), h * 0.55, hz - d / 3 + i * d / 3));
    };
    house(x, z, 8, 4.6, 12, 0xf3e8d2, 0xb8432f);
    house(x + side * 13, z + 5, 9, 5.5, 11, 0xa63f2d, 0x5b4a45);
    b.solid.push(Geo.cyl(1.7, 1.7, 8, 12, 0xc7d0d6, x + side * 8, 4, z - 9), Geo.ball(1.7, 0x9fb0ba, x + side * 8, 8, z - 9));
  }

  function natureBlock(b, n) {
    const L = CHUNK_LENGTH;
    [-1, 1].forEach(side => {
      b.solid.push(Geo.flat(8, L, 0x86b548, side * 11.6, 0.0, -L / 2));
      guardRail(b, side);
      // Fields in changing colors, with wide furrows
      for (let i = 0; i < 2; i++) {
        const color = pick([0xf0cf2f, 0xd9b65a, 0x7fae3c, 0xa4c14e, 0xb98a56, 0xf0cf2f]);
        const z = -i * 30 - 15;
        b.solid.push(Geo.flat(44, 28.5, color, side * 40, 0.0, z));
        for (let k = 0; k < 7; k++) b.solid.push(Geo.flat(2.2, 28.5, mix(color, 0x3d3a10, 0.13), side * (21 + k * 6), 0.03, z));
      }
      // Fence and flowers
      for (let i = 0; i < 12; i++) b.solid.push(Geo.box(0.14, 1.0, 0.14, 0x8a6a48, side * 15.6, 0.5, -i * 5 - 2.5));
      b.solid.push(Geo.box(0.07, 0.1, L, 0xa07d58, side * 15.6, 0.85, -L / 2), Geo.box(0.07, 0.1, L, 0xa07d58, side * 15.6, 0.45, -L / 2));
      for (let i = 0; i < 14; i++) b.solid.push(Geo.ball(rnd(0.12, 0.2), pick([0xe8413a, 0xffffff, 0xffd23c, 0x7a6ae0]), side * rnd(9.2, 14.8), 0.22, -rnd(1, L - 1), 1, 1, 1, 0));
      // Trees along the road and small woods
      for (let i = 0; i < 4; i++) {
        const z = -i * 15 - rnd(3, 11);
        if (rnd() > 0.3) roundTree(b, side * rnd(11.5, 14), z, rnd(1.0, 1.5), pick([0x4f8f32, 0x6fa83a, 0x3c7f3c, 0x86a83a]));
      }
      for (let i = 0; i < 9; i++) fir(b, side * rnd(66, 84), -rnd(2, L - 2), rnd(1.6, 2.8), pick([0x2f6b45, 0x3a7a4a, 0x27603f]));
      // Rolling hills far out
      for (let i = 0; i < 2; i++) b.solid.push(Geo.ball(1, pick([0x7faa44, 0x6b9c40, 0x93b552]), side * rnd(105, 130), -4, -i * 32 - 14, rnd(28, 40), rnd(11, 19), rnd(30, 42), 2));
    });
    const s = n % 2 ? 1 : -1;
    if (n % 3 === 0) farm(b, s * 26, -34, s);
    else for (let i = 0; i < 4; i++) cow(b, s * rnd(18, 27), -10 - i * 12, rnd(0, 6.28));
    for (let i = 0; i < 4; i++) b.solid.push(Geo.cyl(1.0, 1.0, 1.5, 12, 0xe0bf62, -s * rnd(19, 34), 1.0, -8 - i * 13, 0, rnd(0, 3), Math.PI / 2));
    if (n % 2 === 0) b.turbines.push([-s * 50, -30]);
    if (n === 2) gantry(b, -28, [1]);
    const t = 8 + n % 4;
    b.sign.push(signPlane(t, 2.6, 1.3, 9.9, 2.3, -46));
    b.solid.push(Geo.box(2.75, 1.42, 0.08, 0xf2f2ee, 9.9, 2.3, -46.06), Geo.box(0.1, 1.7, 0.1, 0x8d979f, 9.1, 0.85, -46.05), Geo.box(0.1, 1.7, 0.1, 0x8d979f, 10.7, 0.85, -46.05));
  }

  function buildChunk(trackDef, n, mats) {
    const night = trackDef.hasBuildingLights;
    const b = { solid: [], glass: [], wall: [], glow: [], bright: [], sign: [], turbines: [], gantryZ: null, night, shade: mix(trackDef.groundColor, 0x0c1a10, 0.45) };
    if (trackDef.envObjects === 'nature') natureBlock(b, n);
    else cityBlock(b, n);
    const group = new THREE.Group();
    const spinners = [];
    ['solid', 'glass', 'wall', 'glow', 'bright', 'sign'].forEach(key => {
      if (!b[key].length) return;
      const mesh = new THREE.Mesh(Geo.merge(b[key]), mats[key]);
      if (key === 'glow') mesh.renderOrder = 2;
      group.add(mesh);
    });
    b.turbines.forEach(([x, z]) => {
      const mast = new THREE.Mesh(Geo.merge([Geo.cyl(0.35, 0.8, 30, 10, 0xf7f9fa, x, 15, z), Geo.box(1.1, 1.2, 2.6, 0xf7f9fa, x, 30.4, z)]), mats.solid);
      const blades = [0, 1, 2].map(i => {
        const g = new THREE.BoxGeometry(0.9, 13, 0.18);
        Geo.warp(g, (px, py, pz) => [px * (py > 0 ? 0.35 : 1), py, pz]);
        g.computeVertexNormals();
        return Geo.tint(g.translate(0, 7, 0).rotateZ(i * Math.PI * 2 / 3), 0xffffff);
      });
      blades.push(Geo.ball(0.7, 0xe8413a, 0, 0, 0.1));
      const rotor = new THREE.Mesh(Geo.merge(blades), mats.solid);
      rotor.position.set(x, 30.4, z + 1.6);
      rotor.rotation.z = rnd(0, 3);
      group.add(mast, rotor);
      spinners.push(rotor);
    });
    return { mesh: group, spacing: CHUNK_LENGTH * CHUNK_COUNT, spinners, gantryZ: b.gantryZ };
  }

  function chunkMaterials(trackDef) {
    const night = trackDef.hasBuildingLights;
    const soft = canvasTexture(64, 64, g => {
      const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      r.addColorStop(0, '#fff'); r.addColorStop(0.35, '#777'); r.addColorStop(1, '#000');
      g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    });
    const facadeMat = style => new THREE.MeshLambertMaterial(Object.assign(
      { vertexColors: true, map: facadeTexture(style, false) },
      night ? { emissive: 0xffffff, emissiveIntensity: 0.95, emissiveMap: facadeTexture(style, true) } : {}));
    const isCity = trackDef.envObjects !== 'nature';
    return {
      solid: new THREE.MeshLambertMaterial({ vertexColors: true }),
      glass: isCity ? facadeMat('glass') : null,
      wall: isCity ? facadeMat('wall') : null,
      glow: new THREE.MeshBasicMaterial({ map: soft, vertexColors: true, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
      bright: new THREE.MeshBasicMaterial({ vertexColors: true }),
      sign: night ? new THREE.MeshBasicMaterial({ map: signTexture() }) : new THREE.MeshLambertMaterial({ map: signTexture(), emissive: 0x222222 }),
    };
  }

  // ---------- Environment (road, sky, roadside blocks, lights) ----------
  function buildEnvironment(trackDef, scene) {
    seed = trackDef.id.charCodeAt(0) * 97;
    const root = new THREE.Group();
    scene.add(root);

    // Sky / fog. Linear fog (near/far, tuned per track) fades in gradually.
    // Matching fogColor to skyColor above means even the fully-fogged tail
    // blends seamlessly into the sky.
    scene.background = new THREE.Color(trackDef.skyColor);
    scene.fog = new THREE.Fog(trackDef.fogColor, trackDef.fogNear, trackDef.fogFar);
    const skyTexture = paintSky(trackDef);
    let sky = null;
    if (skyTexture) {
      skyTexture.mapping = THREE.EquirectangularReflectionMapping;
      sky = buildSky(skyTexture);
      root.add(sky);
    }

    // Ground plane – sits clearly below road (y=0) to avoid z-fighting
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(700, 1400),
      new THREE.MeshLambertMaterial({ color: Geo.linear(trackDef.groundColor) })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.12;   // well below road surface
    root.add(ground);

    // Road surface — single HUGE static plane, never scrolls, never gaps
    // (only its asphalt texture is shifted, see scrollEnvironment)
    const asphalt = asphaltTexture();
    if (asphalt) asphalt.repeat.set(1, 2000 / 28);
    const roadSurface = new THREE.Mesh(
      new THREE.PlaneGeometry(ROAD_WIDTH, 2000),
      new THREE.MeshLambertMaterial({
        color: Geo.linear(trackDef.roadColor),
        map: asphalt,
        polygonOffset: true,
        polygonOffsetFactor: 2,
        polygonOffsetUnits: 2,
      })
    );
    roadSurface.rotation.x = -Math.PI / 2;
    roadSurface.position.set(0, 0, -800); // centered far back, covers all visible z
    roadSurface.receiveShadow = true;
    root.add(roadSurface);

    // Static solid edge lines (don't scroll — no gaps).
    // Raised slightly above the road surface (instead of sitting perfectly
    // coplanar with it) so they never z-fight/flicker with the road,
    // regardless of viewing distance or depth-buffer precision.
    const dim = trackDef.hasBuildingLights ? 0xc9c4d8 : 0xffffff;
    const edgeMat = new THREE.MeshBasicMaterial({ color: Geo.linear(dim) });
    [-ROAD_WIDTH / 2 + 0.15, ROAD_WIDTH / 2 - 0.15].forEach(ex => {
      const edge = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 2000), edgeMat);
      edge.rotation.x = -Math.PI / 2;
      edge.position.set(ex, LINE_Y, -800);
      root.add(edge);
    });

    // Static curbs (don't scroll)
    const curbMat = new THREE.MeshLambertMaterial({ color: Geo.linear(trackDef.hasBuildingLights ? 0x55557a : 0xb9b9b4) });
    [-1, 1].forEach(side => {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.2, 2000), curbMat);
      curb.position.set(side * (ROAD_WIDTH / 2 + 0.3), 0.06, -800);
      root.add(curb);
    });

    // Scrolling dash-tile groups (only the dashes move — gives illusion of speed)
    const dashGeo = buildDashTile();
    const dashMat = new THREE.MeshBasicMaterial({ color: Geo.linear(trackDef.lineColor) });
    const roadSegments = [];
    for (let i = 0; i < NUM_SEGMENTS; i++) {
      const seg = new THREE.Mesh(dashGeo, dashMat);
      seg.position.z = -i * TILE_LENGTH;
      root.add(seg);
      roadSegments.push(seg);
    }

    root.add(new THREE.HemisphereLight(Geo.linear(trackDef.ambientColor), Geo.linear(trackDef.bounceColor), trackDef.ambientIntensity));

    // Directional light (sun/moon). Its shadow box covers the road around the
    // player only; street lights are painted light pools, not real lights,
    // because two dozen point lights are far too slow on phones.
    const sun = new THREE.DirectionalLight(Geo.linear(trackDef.sunColor), trackDef.sunIntensity);
    sun.position.set(...trackDef.sunPosition);
    sun.position.z -= 18;
    sun.target.position.set(0, 0, -18);
    sun.castShadow = true;
    sun.shadow.mapSize.width = 1024;
    sun.shadow.mapSize.height = 1024;
    Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 30, bottom: -30, near: 5, far: 90 });
    sun.shadow.bias = -0.002;
    sun.shadow.radius = 2;
    root.add(sun, sun.target);

    // Roadside blocks (buildings, trees, fields, signs)
    const mats = chunkMaterials(trackDef);
    const sideObjects = [];
    for (let i = 0; i < CHUNK_COUNT; i++) {
      const chunk = buildChunk(trackDef, i, mats);
      chunk.mesh.position.z = 40 - i * CHUNK_LENGTH;
      root.add(chunk.mesh);
      sideObjects.push(chunk);
    }

    return {
      root, sky, skyTexture, asphalt, sun, mats,
      roadSegments,
      sideObjects,
      segmentLength: TILE_LENGTH,
      numSegments: NUM_SEGMENTS,
    };
  }

  // Frees everything a track put on the graphics card.
  function disposeEnvironment(envData, scene) {
    scene.remove(envData.root);
    const free = mat => {
      if (!mat) return;
      ['map', 'emissiveMap'].forEach(k => { if (mat[k]) mat[k].dispose(); });
      mat.dispose();
    };
    envData.root.traverse(obj => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) free(obj.material);
      if (obj.isLight && obj.dispose) obj.dispose();
    });
    Object.values(envData.mats).forEach(free);
    if (envData.skyTexture) envData.skyTexture.dispose();
  }

  // Only lane dashes scroll — the road surface is static and never gaps
  function buildDashTile() {
    const parts = [];
    const dashCount = Math.ceil(TILE_LENGTH / 6);
    for (let lane = 1; lane < LANE_COUNT; lane++) {
      const lx = getLaneX(lane) - LANE_WIDTH / 2;
      for (let d = 0; d < dashCount; d++) {
        parts.push(Geo.place(new THREE.PlaneGeometry(0.22, 3.5), lx, LINE_Y, -d * 6 + DASH_TILE_FRONT_OFFSET, -Math.PI / 2));
      }
    }
    return Geo.merge(parts);
  }

  // Arch across the road for every full kilometer
  function buildGate() {
    let ctx = null;
    const tex = canvasTexture(512, 96, g => { ctx = g; });
    const group = new THREE.Group();
    const parts = [];
    [-1, 1].forEach(s => {
      for (let i = 0; i < 12; i++) parts.push(Geo.box(0.7, 0.8, 0.7, i % 2 ? 0xffffff : 0xe2322b, s * 8.4, 0.4 + i * 0.8, 0));
    });
    for (let i = 0; i < 24; i++) for (let k = 0; k < 2; k++) parts.push(Geo.box(0.75, 0.4, 0.5, (i + k) % 2 ? 0x15181c : 0xffffff, -8.62 + i * 0.75, 9.8 + k * 0.4 + (k ? 2.6 : 0), 0));
    group.add(new THREE.Mesh(Geo.merge(parts), new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x333333 })));
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(17.4, 2.6), new THREE.MeshBasicMaterial({ map: tex }));
    sign.position.set(0, 11.3, 0.1);
    group.add(sign);
    group.visible = false;
    return {
      mesh: group,
      setText(text) {
        if (!ctx) return;
        ctx.fillStyle = '#0b57a8'; ctx.fillRect(0, 0, 512, 96);
        ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.font = '700 76px Bahnschrift, "DIN Alternate", "Roboto Condensed", "Arial Narrow", Arial, sans-serif';
        ctx.fillText(text, 256, 52);
        tex.needsUpdate = true;
      },
    };
  }

  // Advance environment scroll (call each frame)
  function scrollEnvironment(envData, scrollAmount, dt = 0) {
    const { roadSegments } = envData;

    // Only the dash tiles scroll — road surface is static (never gaps/clipping)
    roadSegments.forEach(seg => { seg.position.z += scrollAmount; });

    // Recycle dash tile only once its frontmost dash has fully scrolled past
    // the closest point the camera can ever see (see
    // ROAD_RECYCLE_VISIBLE_LIMIT_Z above) — otherwise it teleports away
    // while still on screen, which looks like the lane markings vanishing.
    roadSegments.forEach(seg => {
      if (seg.position.z + DASH_TILE_FRONT_OFFSET > ROAD_RECYCLE_VISIBLE_LIMIT_Z) {
        let minZ = Infinity;
        roadSegments.forEach(s => { if (s.position.z < minZ) minZ = s.position.z; });
        seg.position.z = minZ - TILE_LENGTH;
      }
    });

    if (envData.asphalt) envData.asphalt.offset.y = (envData.asphalt.offset.y + scrollAmount / 28) % 1;

    // Scroll roadside blocks
    envData.sideObjects.forEach(obj => {
      obj.mesh.position.z += scrollAmount;
      if (obj.mesh.position.z > CHUNK_RECYCLE_Z) obj.mesh.position.z -= obj.spacing;
      obj.spinners.forEach(r => { r.rotation.z += dt * 1.1; });
    });
  }

  return {
    defs: TRACK_DEFS,
    buildEnvironment,
    disposeEnvironment,
    scrollEnvironment,
    buildGate,
    getLaneX,
    ROAD_WIDTH,
    LANE_COUNT,
    LANE_WIDTH,
    ROAD_RECYCLE_VISIBLE_LIMIT_Z,
    SEGMENT_LENGTH: TILE_LENGTH,
    TOTAL_ROAD_LENGTH,
  };
})();
