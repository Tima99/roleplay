// =====================================================================
//  DEV LIFE Tech Tower — procedural, highly detailed office tower.
//
//  Podium (lobby + stone colonnade + canopy) -> three stepped glass shafts
//  with chamfered corners, mullions, champagne fins, slab bands and LED
//  corner strips -> sky-garden terraces at each setback -> mechanical
//  crown behind louvers with illuminated logo, fin screen, helipad and an
//  aviation-lit spire. Facing +Z (south) is the main entrance.
// =====================================================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as TX from './textures.js';
import { makeTrees, makeBenches } from './props.js';

export const FLOOR = 4.0;          // floor-to-floor height (m)
export const MODULE = 1.5;         // curtain-wall module width (m)
const LOBBY_H = 9, PODIUM_H = 13.5;

// ---------------------------------------------------------------------
//  Geometry helpers
// ---------------------------------------------------------------------
/** Chamfered rectangle plan as Vector2(x, z) points (convex, centred). */
function chamferRect(w, d, c, cx = 0, cz = 0) {
  const hw = w / 2, hd = d / 2;
  return [[hw - c, -hd], [hw, -hd + c], [hw, hd - c], [hw - c, hd], [-hw + c, hd], [-hw, hd - c], [-hw, -hd + c], [-hw + c, -hd]]
    .map(([x, z]) => new THREE.Vector2(x + cx, z + cz));
}

function centroid(pts) { const c = new THREE.Vector2(); pts.forEach((p) => c.add(p)); return c.divideScalar(pts.length); }

/** Edge list with outward normals. */
function edges(pts) {
  const c = centroid(pts);
  return pts.map((a, i) => {
    const b = pts[(i + 1) % pts.length];
    const t = b.clone().sub(a), len = t.length();
    t.divideScalar(len);
    const n = new THREE.Vector2(t.y, -t.x);
    if (n.dot(a.clone().add(b).multiplyScalar(0.5).sub(c)) < 0) n.negate();
    return { a, b, t, n, len };
  });
}

/** Offset a convex polygon outward (d > 0) or inward (d < 0). */
function offsetPoly(pts, d) {
  const E = edges(pts);
  return pts.map((p, i) => {
    const n1 = E[(i - 1 + pts.length) % pts.length].n, n2 = E[i].n;
    const m = n1.clone().add(n2).normalize();
    return p.clone().add(m.multiplyScalar(d / m.dot(n1)));
  });
}

/** Tiny builder: quads with automatic outward winding. */
class Builder {
  constructor() { this.pos = []; this.nrm = []; this.uv = []; this.idx = []; }
  quad(p, n, uv) { // p: 4 Vector3 (a0, b0, b1, a1), n: Vector3
    const base = this.pos.length / 3;
    p.forEach((v, i) => { this.pos.push(v.x, v.y, v.z); this.nrm.push(n.x, n.y, n.z); this.uv.push(uv[i][0], uv[i][1]); });
    const cr = new THREE.Vector3().subVectors(p[1], p[0]).cross(new THREE.Vector3().subVectors(p[2], p[0]));
    if (cr.dot(n) >= 0) this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    else this.idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }
  tri(p, n, uv) {
    const base = this.pos.length / 3;
    p.forEach((v, i) => { this.pos.push(v.x, v.y, v.z); this.nrm.push(n.x, n.y, n.z); this.uv.push(uv[i][0], uv[i][1]); });
    const cr = new THREE.Vector3().subVectors(p[1], p[0]).cross(new THREE.Vector3().subVectors(p[2], p[0]));
    if (cr.dot(n) >= 0) this.idx.push(base, base + 1, base + 2); else this.idx.push(base, base + 2, base + 1);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    return g;
  }
}

/** Vertical walls around a polygon; UV u in `uScale` m, v in `vScale` m. */
function walls(pts, y0, y1, uScale = 1, vScale = 1, b = new Builder(), facing = 1) {
  let dist = 0;
  for (const e of edges(pts)) {
    const n = new THREE.Vector3(e.n.x * facing, 0, e.n.y * facing);
    const u0 = dist / uScale, u1 = (dist + e.len) / uScale;
    b.quad([new THREE.Vector3(e.a.x, y0, e.a.y), new THREE.Vector3(e.b.x, y0, e.b.y), new THREE.Vector3(e.b.x, y1, e.b.y), new THREE.Vector3(e.a.x, y1, e.a.y)],
      n, [[u0, 0], [u1, 0], [u1, (y1 - y0) / vScale], [u0, (y1 - y0) / vScale]]);
    dist += e.len;
  }
  return b;
}

/** Flat polygon cap (fan); up = true faces +Y. */
function cap(pts, y, up = true, uvScale = 1, b = new Builder()) {
  const c = centroid(pts), n = new THREE.Vector3(0, up ? 1 : -1, 0);
  pts.forEach((a, i) => {
    const p2 = pts[(i + 1) % pts.length];
    b.tri([new THREE.Vector3(c.x, y, c.y), new THREE.Vector3(a.x, y, a.y), new THREE.Vector3(p2.x, y, p2.y)], n,
      [[c.x / uvScale, c.y / uvScale], [a.x / uvScale, a.y / uvScale], [p2.x / uvScale, p2.y / uvScale]]);
  });
  return b;
}

/** Ring between two polygons with the same vertex count. */
function ring(inner, outer, y, up = true, uvScale = 1, b = new Builder()) {
  const n = new THREE.Vector3(0, up ? 1 : -1, 0);
  inner.forEach((a, i) => {
    const j = (i + 1) % inner.length, A = outer[i], B = outer[j], c2 = inner[j];
    b.quad([new THREE.Vector3(a.x, y, a.y), new THREE.Vector3(A.x, y, A.y), new THREE.Vector3(B.x, y, B.y), new THREE.Vector3(c2.x, y, c2.y)], n,
      [[a.x / uvScale, a.y / uvScale], [A.x / uvScale, A.y / uvScale], [B.x / uvScale, B.y / uvScale], [c2.x / uvScale, c2.y / uvScale]]);
  });
  return b;
}

/** A band (slab edge, coping…) proud of the facade by `out`. */
function band(pts, y, h, out, b = new Builder()) {
  const o = offsetPoly(pts, out);
  walls(o, y, y + h, 1, 1, b);
  ring(pts, o, y + h, true, 1, b);
  ring(pts, o, y, false, 1, b);
  return b;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
/** Instance transforms for a box standing along a facade edge. */
function edgeXform(e, along, out, y, sx, sy, sz) {
  const x = e.a.x + e.t.x * along + e.n.x * out, z = e.a.y + e.t.y * along + e.n.y * out;
  _q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-e.t.y, e.t.x));
  return _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz)).clone();
}

function instanced(geo, mat, xforms, { cast = true } = {}) {
  const m = new THREE.InstancedMesh(geo, mat, xforms.length);
  xforms.forEach((x, i) => m.setMatrixAt(i, x));
  m.castShadow = cast; m.receiveShadow = true;
  return m;
}

// ---------------------------------------------------------------------
//  Tower
// ---------------------------------------------------------------------
export function buildTower({ lights = true } = {}) {
  const group = new THREE.Group();
  group.name = 'DEV LIFE Tech Tower';
  const office = TX.officeTextures(3);
  const stoneTex = TX.stoneTexture();
  const add = (geo, mat, { cast = true, receive = true } = {}) => {
    const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = receive; group.add(m); return m;
  };

  // ---------------- materials ----------------
  const M = {
    glass: new THREE.MeshPhysicalMaterial({
      color: 0x9fb6c8, map: office.map, emissive: 0xffffff, emissiveMap: office.emissive, emissiveIntensity: 0.05,
      metalness: 0.78, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.6,
    }),
    mullion: new THREE.MeshStandardMaterial({ color: 0xa3abb3, metalness: 0.85, roughness: 0.3 }),
    fin: new THREE.MeshStandardMaterial({ color: 0xcdb68c, metalness: 0.9, roughness: 0.28 }),
    slab: new THREE.MeshStandardMaterial({ color: 0x2b3137, metalness: 0.55, roughness: 0.4 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x1c2024, metalness: 0.4, roughness: 0.6 }),
    stone: new THREE.MeshStandardMaterial({ map: stoneTex, roughness: 0.7 }),
    stoneDark: new THREE.MeshStandardMaterial({ color: 0x8c877d, roughness: 0.8 }),
    led: new THREE.MeshStandardMaterial({ color: 0x0b1a22, emissive: 0x67d3ff, emissiveIntensity: 0.3 }),
    ledWarm: new THREE.MeshStandardMaterial({ color: 0x1a160f, emissive: 0xffd7a0, emissiveIntensity: 0.3 }),
    railGlass: new THREE.MeshPhysicalMaterial({ color: 0xcfe3ee, transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0.1, depthWrite: false, side: THREE.DoubleSide }),
    lobbyGlass: new THREE.MeshPhysicalMaterial({ color: 0xbfd2dc, transparent: true, opacity: 0.18, roughness: 0.03, metalness: 0.2, envMapIntensity: 1.2, depthWrite: false }),
    deck: new THREE.MeshStandardMaterial({ map: TX.deckTexture(), roughness: 0.8 }),
    green: new THREE.MeshStandardMaterial({ map: TX.grassTexture(21), roughness: 1 }),
    lobbyFloor: new THREE.MeshStandardMaterial({ color: 0xe8e2d8, roughness: 0.15, metalness: 0.05 }),
    lobbyCeiling: new THREE.MeshStandardMaterial({ map: TX.lobbyTexture(), emissive: 0xffffff, emissiveMap: TX.lobbyTexture(), emissiveIntensity: 0.5, roughness: 0.8 }),
    wood: new THREE.MeshStandardMaterial({ color: 0x8a5c38, roughness: 0.6 }),
    white: new THREE.MeshStandardMaterial({ color: 0xf2f0ec, roughness: 0.35 }),
    redLight: new THREE.MeshStandardMaterial({ color: 0x330000, emissive: 0xff1a1a, emissiveIntensity: 3 }),
    greenLight: new THREE.MeshStandardMaterial({ color: 0x002200, emissive: 0x3dff6a, emissiveIntensity: 1.5 }),
    helipad: new THREE.MeshStandardMaterial({ map: TX.helipadTexture(), roughness: 0.8 }),
  };
  M.green.map.repeat.set(0.25, 0.25);
  M.deck.map.repeat.set(0.4, 0.4);
  M.stone.map.repeat.set(0.25, 0.25);
  const signMat = (text, sub, w, h) => new THREE.MeshStandardMaterial({
    map: TX.signTexture(text, sub, { glow: true }), emissive: 0xffffff, emissiveMap: TX.signTexture(text, sub, { glow: true }), emissiveIntensity: 0.6, color: 0x111111,
  });
  const signMats = [];

  // ================= PODIUM =================
  const P0 = chamferRect(66, 50, 5, 0, 4);
  const PL = offsetPoly(P0, -2.6);                       // recessed lobby glass line
  const interiorStart = group.children.length;            // podium lobby parts (hidden by the game when its own reception is shown)
  // lobby glass + mullions
  add(walls(PL, 0.05, LOBBY_H, 3, LOBBY_H).geometry(), M.lobbyGlass, { cast: false });
  const lobbyMull = [];
  for (const e of edges(PL)) for (let d = 0; d <= e.len + 1e-3; d += e.len / Math.max(1, Math.round(e.len / 3))) lobbyMull.push(edgeXform(e, d, 0.06, LOBBY_H / 2, 0.12, LOBBY_H, 0.35));
  group.add(instanced(new THREE.BoxGeometry(1, 1, 1), M.mullion, lobbyMull));
  // transom
  add(band(PL, 3.2, 0.15, 0.05).geometry(), M.mullion);
  // lobby interior: floor, ceiling lights, lift core, reception, planters
  add(cap(offsetPoly(PL, -0.05), 0.04, true, 4).geometry(), M.lobbyFloor, { cast: false });
  add(cap(offsetPoly(PL, -0.05), LOBBY_H - 0.3, false, 6).geometry(), M.lobbyCeiling, { cast: false });
  const core = add(new THREE.BoxGeometry(22, LOBBY_H - 0.3, 12), [M.wood, M.wood, M.dark, M.dark, M.wood, M.wood]);
  core.position.set(0, (LOBBY_H - 0.3) / 2, -2);
  for (let i = -3; i <= 3; i++) { // lift doors
    const d = add(new THREE.BoxGeometry(1.6, 2.8, 0.05), M.mullion); d.position.set(i * 2.8, 1.45, 4.03);
  }
  const desk = add(new RoundedBoxGeometry(11, 1.1, 1.8, 3, 0.25), M.white); desk.position.set(0, 0.6, 14);
  const deskLed = add(new THREE.BoxGeometry(10.6, 0.06, 0.05), M.ledWarm, { cast: false }); deskLed.position.set(0, 0.35, 14.93);
  const lobbySign = add(new THREE.PlaneGeometry(10, 2.5), signMat('DEV LIFE', 'TECH TOWER', 10, 2.5), { cast: false });
  signMats.push(lobbySign.material);
  lobbySign.position.set(0, 6, 4.04);
  const planterGeo = new THREE.CylinderGeometry(0.7, 0.55, 0.9, 20).translate(0, 0.45, 0);
  for (const [x, z] of [[-14, 18], [14, 18], [-22, 8], [22, 8]]) { const p = add(planterGeo, M.white); p.position.set(x, 0, z); }
  group.add(makeTrees([[-14, 18], [14, 18], [-22, 8], [22, 8]].map(([x, z]) => ({ x, y: 0.6, z, s: 0.55 })), 31));
  const interiorParts = group.children.slice(interiorStart);

  // real lights for dusk/night: warm lobby fill + canopy downlights (no shadows)
  const nightLights = [];
  if (lights) for (const [x, z] of [[-18, 14], [0, 16], [18, 14], [-18, 0], [18, 0]]) {
    const l = new THREE.PointLight(0xffd9a8, 0, 34, 1.6); l.position.set(x, LOBBY_H - 1.2, z); group.add(l); nightLights.push([l, 260]);
  }
  if (lights) for (const x of [-6, 6]) {
    const l = new THREE.SpotLight(0xffe2b8, 0, 26, 0.9, 0.6, 1.4); l.position.set(x, 6.1, 33); l.target.position.set(x, 0, 34);
    group.add(l, l.target); nightLights.push([l, 220]);
  }

  // stone colonnade
  const colXf = [];
  for (const e of edges(P0)) {
    const n = Math.max(1, Math.round(e.len / 6));
    for (let k = 0; k <= n; k++) {
      const xf = edgeXform(e, (e.len * k) / n, -0.75, LOBBY_H / 2, 1, LOBBY_H, 1);
      const x = xf.elements[12], z = xf.elements[14];
      if (z > 20 && Math.abs(x) < 12) continue; // keep the entrance under the canopy clear (no columns in front of the doors)
      colXf.push(xf);
    }
  }
  group.add(instanced(new THREE.CylinderGeometry(0.55, 0.6, 1, 20), M.stone, colXf));
  // soffit with downlights
  add(ring(PL, P0, LOBBY_H, false, 4).geometry(), M.stoneDark, { cast: false });
  const dl = [];
  for (const e of edges(offsetPoly(P0, -1.4))) for (let d = 1.5; d < e.len - 1; d += 3) dl.push(edgeXform(e, d, 0, LOBBY_H - 0.02, 0.35, 0.03, 0.35));
  group.add(instanced(new THREE.CylinderGeometry(0.5, 0.5, 1, 16), M.ledWarm, dl, { cast: false }));
  // upper podium: stone fascia with reveals, roof
  add(walls(P0, LOBBY_H, PODIUM_H, 4, 4).geometry(), M.stone);
  add(band(P0, LOBBY_H + 2.2, 0.12, -0.02).geometry(), M.dark, { cast: false });
  add(band(P0, PODIUM_H, 0.5, 0.25).geometry(), M.stone);
  add(cap(P0, PODIUM_H + 0.02, true, 1).geometry(), M.green, { cast: false });
  add(walls(offsetPoly(P0, -0.3), PODIUM_H + 0.5, PODIUM_H + 1.6).geometry(), M.railGlass, { cast: false });
  for (const [x, z, w, d] of [[-24, 18, 8, 5], [24, 18, 8, 5], [-24, -14, 6, 6], [24, -14, 6, 6]]) {   // skylights
    const s = add(new THREE.BoxGeometry(w, 0.8, d), M.glass); s.position.set(x, PODIUM_H + 0.4, z);
  }
  // podium roof garden trees + benches
  group.add(makeTrees([[-28, 5], [-28, -6], [28, 5], [28, -6], [-12, 24], [12, 24], [0, 25]].map(([x, z]) => ({ x, y: PODIUM_H, z, s: 0.7 })), 33));
  group.add(makeBenches([[-20, 24, 0], [20, 24, 0], [-29, 0, Math.PI / 2], [29, 0, -Math.PI / 2]].map(([x, z, r]) => ({ x, y: PODIUM_H, z, r }))));

  // signage on the podium fascia (south) and media wall (east)
  const facadeSign = add(new THREE.PlaneGeometry(30, 3.2), signMat('DEV LIFE TECH TOWER', '', 30, 3.2), { cast: false });
  signMats.push(facadeSign.material);
  facadeSign.position.set(0, LOBBY_H + 2.25 + 1.0, 29.03);
  const media = add(new THREE.PlaneGeometry(24, 3.6), new THREE.MeshStandardMaterial({ map: TX.mediaTexture(), emissive: 0xffffff, emissiveMap: TX.mediaTexture(), emissiveIntensity: 1, color: 0x111111 }), { cast: false });
  media.position.set(33.03, LOBBY_H + 2.3, 4); media.rotation.y = Math.PI / 2;

  // entrance canopy (south)
  const canopy = add(new THREE.BoxGeometry(22, 0.45, 9), M.slab); canopy.position.set(0, 6.4, 29 + 3.5);
  const canopyGlass = add(new THREE.BoxGeometry(21, 0.05, 8.4), M.railGlass, { cast: false }); canopyGlass.position.set(0, 6.66, 32.5);
  const canFascia = add(new THREE.PlaneGeometry(22, 0.45), new THREE.MeshStandardMaterial({ color: 0x111, emissive: 0xffffff, emissiveMap: TX.signTexture('WELCOME', '', { glow: true, w: 1024, h: 64 }), emissiveIntensity: 0.4 }), { cast: false });
  signMats.push(canFascia.material);
  canFascia.position.set(0, 6.4, 37.02);
  const cdl = [];
  for (let x = -9; x <= 9; x += 3) for (let z = 29.5; z <= 35.5; z += 3) { _m.compose(_p.set(x, 6.16, z), _q.identity(), _s.set(0.4, 0.02, 0.4)); cdl.push(_m.clone()); }
  group.add(instanced(new THREE.CylinderGeometry(0.5, 0.5, 1, 14), M.ledWarm, cdl, { cast: false }));
  for (const x of [-10, 10]) {
    const c = add(new THREE.CylinderGeometry(0.22, 0.32, 6.6, 16), M.mullion); c.position.set(x, 3.2, 36.2); c.rotation.z = x > 0 ? -0.06 : 0.06;
  }
  // revolving doors
  const doors = [];
  for (const x of [-4, 4]) {
    const g = new THREE.Group(); g.position.set(x, 0, 26.4 + 1.2);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.75, 2.9, 32, 1, true), M.lobbyGlass); drum.position.y = 1.5;
    const top = new THREE.Mesh(new THREE.CylinderGeometry(1.85, 1.85, 0.45, 32), M.mullion); top.position.y = 3.15; top.castShadow = true;
    const wings = new THREE.Group();
    for (let k = 0; k < 4; k++) { const w = new THREE.Mesh(new THREE.BoxGeometry(1.65, 2.7, 0.05), M.railGlass); w.position.set(Math.cos(k * Math.PI / 2) * 0.82, 1.4, Math.sin(k * Math.PI / 2) * 0.82); w.rotation.y = -k * Math.PI / 2; wings.add(w); }
    g.add(drum, top, wings); group.add(g); doors.push(wings); interiorParts.push(g);
  }

  // ================= TOWER SHAFTS =================
  const sections = [
    { name: 'low', plan: chamferRect(44, 34, 6), floors: 21, fins: true },
    { name: 'mid', plan: chamferRect(38, 28, 5), floors: 15, fins: true },
  ];
  let y = PODIUM_H;
  const mullXf = [], finXf = [], ledXf = [];
  const slabB = new Builder(), glassB = new Builder();
  sections.forEach((s, si) => {
    s.y0 = y; s.y1 = y + s.floors * FLOOR; y = s.y1;
    walls(s.plan, s.y0, s.y1, MODULE, FLOOR, glassB);
    for (let k = 0; k < s.floors; k++) band(s.plan, s.y0 + k * FLOOR - 0.1, 0.55, 0.16, slabB);
    const H = s.y1 - s.y0, cy = (s.y0 + s.y1) / 2;
    for (const e of edges(s.plan)) {
      const n = Math.max(1, Math.round(e.len / MODULE));
      for (let k = 0; k <= n; k++) mullXf.push(edgeXform(e, (e.len * k) / n, 0.1, cy, 0.07, H, 0.22));
      if (s.fins && e.len > 15) for (let k = 1; k < n; k += 2) finXf.push(edgeXform(e, (e.len * k) / n, 0.55, cy, 0.12, H, 1.0));
      if (e.len < 10) ledXf.push(edgeXform(e, e.len / 2, 0.06, cy, 0.22, H, 0.1));
    }
    // sky garden on the setback above this section (except the top one handled by the crown)
    const next = si + 1 < sections.length ? sections[si + 1].plan : null;
    if (next) {
      add(ring(next, s.plan, s.y1 + 0.02, true, 1).geometry(), M.deck, { cast: false });
      add(walls(offsetPoly(s.plan, -0.25), s.y1, s.y1 + 1.15).geometry(), M.railGlass, { cast: false });
      add(band(offsetPoly(s.plan, -0.25), s.y1 + 1.15, 0.06, 0.03).geometry(), M.mullion);
      add(band(s.plan, s.y1 - 0.25, 0.12, 0.2).geometry(), M.led, { cast: false });   // LED cove at the setback
      const spots = [];
      for (const e of edges(s.plan)) if (e.len > 15) for (let d = 3; d < e.len - 2; d += 4.5) {
        const inset = 1.6; spots.push({ x: e.a.x + e.t.x * d - e.n.x * inset, y: s.y1, z: e.a.y + e.t.y * d - e.n.y * inset, s: 0.45 });
      }
      group.add(makeTrees(spots, 40 + si));
      const pl = spots.map((p) => { _m.compose(_p.set(p.x, p.y + 0.35, p.z), _q.identity(), _s.set(1.6, 0.7, 1.6)); return _m.clone(); });
      group.add(instanced(new THREE.BoxGeometry(1, 1, 1), M.stoneDark, pl));
    }
  });
  add(glassB.geometry(), M.glass);
  add(slabB.geometry(), M.slab);
  group.add(instanced(new THREE.BoxGeometry(1, 1, 1), M.mullion, mullXf));
  group.add(instanced(new THREE.BoxGeometry(1, 1, 1), M.fin, finXf));
  group.add(instanced(new THREE.BoxGeometry(1, 1, 1), M.led, ledXf, { cast: false }));

  // ================= CROWN =================
  const P3 = chamferRect(33, 24, 4);
  const c0 = y, c1 = y + 4 * 4.5;
  // setback terrace from the mid shaft
  add(ring(P3, sections[1].plan, c0 + 0.02, true, 1).geometry(), M.deck, { cast: false });
  add(walls(offsetPoly(sections[1].plan, -0.25), c0, c0 + 1.15).geometry(), M.railGlass, { cast: false });
  add(band(sections[1].plan, c0 - 0.25, 0.12, 0.2).geometry(), M.led, { cast: false });
  // mechanical floors behind louvers
  add(walls(offsetPoly(P3, -0.7), c0, c1).geometry(), M.dark);
  const louv = [];
  for (const e of edges(P3)) for (let yy = c0 + 0.3; yy < c1; yy += 0.36) louv.push(edgeXform(e, e.len / 2, 0, yy, e.len, 0.07, 0.4));
  group.add(instanced(new THREE.BoxGeometry(1, 1, 1), M.mullion, louv));
  const lcol = [];
  for (const e of edges(P3)) { const n = Math.max(1, Math.round(e.len / 3)); for (let k = 0; k <= n; k++) lcol.push(edgeXform(e, (e.len * k) / n, 0, (c0 + c1) / 2, 0.14, c1 - c0, 0.5)); }
  group.add(instanced(new THREE.BoxGeometry(1, 1, 1), M.fin, lcol));
  add(band(P3, c0, 0.5, 0.2).geometry(), M.slab);
  add(cap(P3, c1, true, 2).geometry(), M.dark, { cast: false });
  // illuminated crown logos (south and north)
  for (const [z, r] of [[12.45, 0], [-12.45, Math.PI]]) {
    const logo = add(new THREE.PlaneGeometry(19, 4.75), signMat('DEV LIFE', '', 19, 4.75), { cast: false });
    signMats.push(logo.material);
    logo.position.set(0, (c0 + c1) / 2 + 1, z); logo.rotation.y = r;
  }
  // fin screen above the roof
  const scr = [], sTop = c1 + 8;
  for (const e of edges(P3)) { const n = Math.max(1, Math.round(e.len / 1.2)); for (let k = 0; k <= n; k++) scr.push(edgeXform(e, (e.len * k) / n, 0, (c1 + sTop) / 2, 0.1, sTop - c1, 0.7)); }
  group.add(instanced(new THREE.BoxGeometry(1, 1, 1), M.fin, scr));
  add(band(P3, sTop, 0.35, 0.1).geometry(), M.fin);
  add(band(P3, sTop + 0.35, 0.1, 0.12).geometry(), M.led, { cast: false });
  // helipad on columns
  const padY = sTop + 1;
  const pad = add(new THREE.CylinderGeometry(10.5, 10.5, 0.5, 8), M.slab); pad.position.set(0, padY, 0); pad.rotation.y = Math.PI / 8;
  const padTop = add(new THREE.CircleGeometry(10, 8).rotateX(-Math.PI / 2), M.helipad, { cast: false }); padTop.position.set(0, padY + 0.26, 0); padTop.rotation.y = Math.PI / 8;
  for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; const c = add(new THREE.CylinderGeometry(0.35, 0.35, padY - c1, 12), M.mullion); c.position.set(Math.cos(a) * 6, (padY + c1) / 2, Math.sin(a) * 6); }
  const pl = [];
  for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2; _m.compose(_p.set(Math.cos(a) * 9.8, padY + 0.35, Math.sin(a) * 9.8), _q.identity(), _s.setScalar(0.18)); pl.push(_m.clone()); }
  group.add(instanced(new THREE.SphereGeometry(1, 10, 8), M.greenLight, pl, { cast: false }));
  // spire with aviation lights
  const mx = 13.2, mz = -8.2, mH = 42;
  const mast = add(new THREE.CylinderGeometry(0.18, 0.9, mH, 16), M.mullion); mast.position.set(mx, c1 + mH / 2, mz);
  for (const f of [0.3, 0.55, 0.78]) { const rr = add(new THREE.TorusGeometry(0.9 * (1 - f) + 0.25, 0.08, 8, 24), M.mullion); rr.rotation.x = Math.PI / 2; rr.position.set(mx, c1 + mH * f, mz); }
  const aviation = [];
  const av = (x, yy, z, s = 0.35) => { const m = add(new THREE.SphereGeometry(s, 12, 10), M.redLight.clone(), { cast: false }); m.position.set(x, yy, z); aviation.push(m); };
  av(mx, c1 + mH + 0.3, mz, 0.45); av(mx, c1 + mH * 0.55, mz);
  for (const p of P3.filter((_, i) => i % 2 === 0)) av(p.x, sTop + 0.6, p.y);

  const height = c1 + mH;
  return {
    group, height, floors: 2 + sections.reduce((n, s) => n + s.floors, 0) + 4,
    doors, interiorParts, aviation, materials: M, signMats,
    /** day | dusk | night */
    setMode(mode) {
      const k = { day: 0, dusk: 0.6, night: 1 }[mode];
      M.glass.emissiveIntensity = 0.04 + k * 1.05;
      M.glass.envMapIntensity = 1.5 - k * 0.6;
      M.led.emissiveIntensity = 0.3 + k * 3.2;
      M.ledWarm.emissiveIntensity = 0.3 + k * 1.5;
      M.lobbyCeiling.emissiveIntensity = 0.5 + k * 0.7;
      for (const s of signMats) s.emissiveIntensity = 0.6 + k * 0.5;
      media.material.emissiveIntensity = 1 - k * 0.2;
      for (const [l, max] of nightLights) l.intensity = k * max;
    },
  };
}
