/* ============================================================
   Highway Rush – Geometry Toolkit
   Everything in the game is built from code. These helpers bake many
   small shapes into one mesh, so a whole street block or a whole car
   costs one draw call instead of dozens.
   ============================================================ */

const Geo = (() => {

  // The renderer writes sRGB, so colors have to be handed over in linear
  // space – otherwise everything looks pale and washed out.
  function linear(hex) {
    return new THREE.Color(hex).convertSRGBToLinear();
  }

  function place(geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    if (rx) geo.rotateX(rx);
    if (ry) geo.rotateY(ry);
    if (rz) geo.rotateZ(rz);
    geo.translate(x, y, z);
    return geo;
  }

  function tint(geo, hex, gain = 1) {
    const c = linear(hex);
    const n = geo.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      arr[i * 3] = c.r * gain;
      arr[i * 3 + 1] = c.g * gain;
      arr[i * 3 + 2] = c.b * gain;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return geo;
  }

  // Joins geometries (position, normal, uv, color) into one and frees the parts.
  function merge(parts) {
    let vCount = 0, iCount = 0;
    parts.forEach(g => {
      vCount += g.attributes.position.count;
      iCount += g.index ? g.index.count : g.attributes.position.count;
    });
    const pos = new Float32Array(vCount * 3);
    const nor = new Float32Array(vCount * 3);
    const uv = new Float32Array(vCount * 2);
    const col = new Float32Array(vCount * 3).fill(1);
    const idx = vCount > 65535 ? new Uint32Array(iCount) : new Uint16Array(iCount);
    let v = 0, i = 0;
    parts.forEach(g => {
      const a = g.attributes;
      const n = a.position.count;
      pos.set(a.position.array, v * 3);
      if (a.normal) nor.set(a.normal.array, v * 3);
      if (a.uv) uv.set(a.uv.array, v * 2);
      if (a.color) col.set(a.color.array, v * 3);
      if (g.index) for (let k = 0; k < g.index.count; k++) idx[i++] = g.index.array[k] + v;
      else for (let k = 0; k < n; k++) idx[i++] = k + v;
      v += n;
      g.dispose();
    });
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    out.setAttribute('color', new THREE.BufferAttribute(col, 3));
    out.setIndex(new THREE.BufferAttribute(idx, 1));
    return out;
  }

  // Rounds the shading across soft edges but keeps hard edges crisp.
  function smooth(source, maxDeg = 38) {
    const geo = source.index ? source.toNonIndexed() : source;
    geo.computeVertexNormals();
    const p = geo.attributes.position, n = geo.attributes.normal;
    const limit = Math.cos(maxDeg * Math.PI / 180);
    const buckets = new Map();
    const keys = [];
    for (let i = 0; i < p.count; i++) {
      const k = `${Math.round(p.getX(i) * 500)},${Math.round(p.getY(i) * 500)},${Math.round(p.getZ(i) * 500)}`;
      keys.push(k);
      if (!buckets.has(k)) buckets.set(k, []);
      buckets.get(k).push(i);
    }
    const flat = n.array.slice();
    for (let i = 0; i < p.count; i++) {
      let x = 0, y = 0, z = 0;
      const ax = flat[i * 3], ay = flat[i * 3 + 1], az = flat[i * 3 + 2];
      for (const j of buckets.get(keys[i])) {
        const bx = flat[j * 3], by = flat[j * 3 + 1], bz = flat[j * 3 + 2];
        if (ax * bx + ay * by + az * bz >= limit) { x += bx; y += by; z += bz; }
      }
      const len = Math.hypot(x, y, z) || 1;
      n.setXYZ(i, x / len, y / len, z / len);
    }
    return geo;
  }

  // Extrudes a side view (points are [z, y]) across the width of a vehicle.
  function sideExtrude(shape, width, bevel = 0.08) {
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: width - bevel * 2, curveSegments: 7,
      bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2,
    });
    geo.translate(0, 0, -(width - bevel * 2) / 2);
    geo.rotateY(-Math.PI / 2);
    return geo;
  }

  // Moves every vertex: fn(x, y, z) returns the new [x, y, z].
  function warp(geo, fn) {
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = fn(p.getX(i), p.getY(i), p.getZ(i));
      p.setXYZ(i, x, y, z);
    }
    return geo;
  }

  const box = (w, h, d, color, x, y, z, rx, ry, rz) =>
    tint(place(new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz), color);
  const cyl = (rTop, rBottom, h, seg, color, x, y, z, rx, ry, rz) =>
    tint(place(new THREE.CylinderGeometry(rTop, rBottom, h, seg), x, y, z, rx, ry, rz), color);
  const ball = (r, color, x, y, z, sx = 1, sy = 1, sz = 1, detail = 1) => {
    const g = new THREE.IcosahedronGeometry(r, detail);
    g.scale(sx, sy, sz);
    return tint(place(g, x, y, z), color);
  };
  // Flat rectangle on the ground.
  const flat = (w, d, color, x, y, z) =>
    tint(place(new THREE.PlaneGeometry(w, d), x, y, z, -Math.PI / 2), color);

  return { linear, place, tint, merge, smooth, sideExtrude, warp, box, cyl, ball, flat };
})();
