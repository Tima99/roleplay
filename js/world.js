// =====================================================================
//  Office campus
//  Layout (top view, -Z is "north"):
//
//      [F: R&D]                       [G: Labs]
//   ┌──────────── A: DEV LIFE HQ ────────────┐
//   B: West wing   │   Courtyard + fountain   │  C: East tower
//                  └──────── walkway ─────────┘   D: Cafeteria
//   Parking lot         │
//   ═══════════════════ Main road ═════════════════════════
//
//  Ground layers sit at distinct heights so nothing is coplanar
//  (fixes Z-fighting): grass 0.00 → asphalt 0.02 → paving 0.05,
//  markings use polygonOffset on top of asphalt.
// =====================================================================
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from './config.js';
import { addDesk } from './desks.js';
import { buildTower } from '../tower/js/tower.js';

const GRASS_Y = 0;
const ROAD_Y = 0.02;
const PATH_Y = 0.05;

// Deterministic RNG so the campus is identical every load.
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------
//  Procedural textures
// ---------------------------------------------------------------------
function makeCanvasTexture(size, draw, anisotropy, w = size, h = size) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = anisotropy;
  return t;
}

function speckle(g, w, h, count, colors, rng, sizeMin = 1, sizeMax = 2) {
  for (let i = 0; i < count; i++) {
    g.fillStyle = colors[(rng() * colors.length) | 0];
    const s = sizeMin + rng() * (sizeMax - sizeMin);
    g.fillRect(rng() * w, rng() * h, s, s);
  }
}

function buildTextures(anisotropy) {
  const rng = mulberry32(7);
  const T = {};

  T.grass = makeCanvasTexture(256, (g, w, h) => {
    g.fillStyle = '#4f7a35'; g.fillRect(0, 0, w, h);
    speckle(g, w, h, 5000, ['#5b8a3c', '#476f2f', '#618f43', '#3f6629', '#6a9a4a'], rng, 1, 3);
    for (let i = 0; i < 600; i++) { // blades
      g.strokeStyle = rng() > 0.5 ? 'rgba(120,170,80,0.5)' : 'rgba(40,80,25,0.5)';
      const x = rng() * w, y = rng() * h;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rng() - 0.5) * 3, y - 2 - rng() * 4); g.stroke();
    }
  }, anisotropy);

  T.asphalt = makeCanvasTexture(256, (g, w, h) => {
    g.fillStyle = '#3a3d42'; g.fillRect(0, 0, w, h);
    speckle(g, w, h, 9000, ['#44474c', '#33363a', '#4b4e53', '#2e3034', '#55585c'], rng, 1, 2);
  }, anisotropy);

  T.paving = makeCanvasTexture(256, (g, w, h) => {
    const n = 4, s = w / n;
    g.fillStyle = '#6f6a62'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const v = 158 + ((rng() * 22) | 0);
      g.fillStyle = `rgb(${v},${v - 6},${v - 16})`;
      g.fillRect(i * s + 2, j * s + 2, s - 4, s - 4);
    }
    speckle(g, w, h, 2500, ['rgba(0,0,0,0.06)', 'rgba(255,255,255,0.08)'], rng, 1, 2);
  }, anisotropy);

  T.concrete = makeCanvasTexture(256, (g, w, h) => {
    g.fillStyle = '#b9b7b1'; g.fillRect(0, 0, w, h);
    speckle(g, w, h, 4000, ['rgba(0,0,0,0.05)', 'rgba(255,255,255,0.08)'], rng, 1, 2);
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.fillRect(0, 0, w, 2); g.fillRect(0, 0, 2, h);
  }, anisotropy);

  T.roof = makeCanvasTexture(128, (g, w, h) => {
    g.fillStyle = '#6d6f72'; g.fillRect(0, 0, w, h);
    speckle(g, w, h, 1500, ['#76787b', '#626467', '#7d7f82'], rng, 1, 2);
  }, anisotropy);

  // A facade tile = 4 bays × 4 floors, with per-window variation (blinds).
  const facade = (wall, glassTop, glassBottom, frame, opts = {}) => makeCanvasTexture(512, (g, w, h) => {
    const bays = 4, floors = 4, bw = w / bays, fh = h / floors;
    g.fillStyle = wall; g.fillRect(0, 0, w, h);
    for (let f = 0; f < floors; f++) for (let b = 0; b < bays; b++) {
      const x = b * bw, y = f * fh;
      const wx = x + bw * (opts.ribbon ? 0.02 : 0.12), ww = bw * (opts.ribbon ? 0.96 : 0.76);
      const wy = y + fh * 0.08, wh = fh * (opts.ribbon ? 0.66 : 0.6);
      const grad = g.createLinearGradient(0, wy, 0, wy + wh);
      grad.addColorStop(0, glassTop); grad.addColorStop(1, glassBottom);
      g.fillStyle = grad; g.fillRect(wx, wy, ww, wh);
      // diagonal sky reflection
      g.fillStyle = 'rgba(255,255,255,0.07)';
      g.beginPath(); g.moveTo(wx + ww * 0.15, wy); g.lineTo(wx + ww * 0.45, wy);
      g.lineTo(wx + ww * 0.2, wy + wh); g.lineTo(wx, wy + wh); g.lineTo(wx, wy + wh * 0.6); g.fill();
      // blinds
      const blind = rng();
      if (blind > 0.55) {
        g.fillStyle = 'rgba(225,220,205,0.85)';
        const bh = wh * (0.2 + rng() * 0.6);
        g.fillRect(wx, wy, ww, bh);
        g.fillStyle = 'rgba(0,0,0,0.08)';
        for (let k = 4; k < bh; k += 5) g.fillRect(wx, wy + k, ww, 1);
      }
      // mullions
      g.fillStyle = frame;
      g.fillRect(wx, wy, ww, 3); g.fillRect(wx, wy + wh - 3, ww, 3);
      g.fillRect(wx, wy, 3, wh); g.fillRect(wx + ww - 3, wy, 3, wh);
      g.fillRect(wx + ww / 2 - 1.5, wy, 3, wh);
    }
  }, anisotropy);

  T.facadeGlass = facade('#c9ccd0', '#8fb3cc', '#3d5f7a', '#2b3238', { ribbon: true });
  T.facadeConcrete = facade('#d9d2c3', '#7f9fb5', '#334f63', '#3b3f44');
  T.facadeDark = facade('#3b4148', '#6c8aa0', '#1f2e3b', '#15191d', { ribbon: true });
  T.facadeBrick = makeCanvasTexture(512, (g, w, h) => {
    g.fillStyle = '#8e4b36'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 8) for (let x = (y / 8) % 2 ? -8 : 0; x < w; x += 16) {
      const v = (rng() * 30) | 0;
      g.fillStyle = `rgb(${140 + v},${70 + v / 2},${50 + v / 3})`;
      g.fillRect(x + 1, y + 1, 14, 6);
    }
    const bays = 4, floors = 4, bw = w / bays, fh = h / floors;
    for (let f = 0; f < floors; f++) for (let b = 0; b < bays; b++) {
      const wx = b * bw + bw * 0.18, ww = bw * 0.64, wy = f * fh + fh * 0.12, wh = fh * 0.58;
      g.fillStyle = '#d8d2c4'; g.fillRect(wx - 4, wy - 4, ww + 8, wh + 10);
      const grad = g.createLinearGradient(0, wy, 0, wy + wh);
      grad.addColorStop(0, '#87a6ba'); grad.addColorStop(1, '#2f4656');
      g.fillStyle = grad; g.fillRect(wx, wy, ww, wh);
      g.fillStyle = '#e8e4da'; g.fillRect(wx + ww / 2 - 2, wy, 4, wh); g.fillRect(wx, wy + wh * 0.4, ww, 4);
    }
  }, anisotropy);

  T.lobby = makeCanvasTexture(256, (g, w, h) => {
    g.fillStyle = '#2a3036'; g.fillRect(0, 0, w, h);
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#6f8fa6'); grad.addColorStop(0.6, '#3a5568'); grad.addColorStop(1, '#2a3a46');
    g.fillStyle = grad; g.fillRect(6, 6, w - 12, h - 12);
    g.fillStyle = 'rgba(255,235,190,0.18)'; g.fillRect(6, h * 0.55, w - 12, h * 0.4); // warm interior light
    g.fillStyle = '#1c2125';
    g.fillRect(w / 2 - 3, 0, 6, h); g.fillRect(0, h * 0.78, w, 5);
  }, anisotropy);

  return T;
}

// ---------------------------------------------------------------------
//  Geometry helpers
// ---------------------------------------------------------------------

/** Flat slab with world-space UVs so tiling is seamless across slabs. */
function slabGeometry(minX, minZ, maxX, maxZ, top, depth, uvScale) {
  const w = maxX - minX, d = maxZ - minZ;
  const geo = new THREE.BoxGeometry(w, depth, d);
  geo.translate((minX + maxX) / 2, top - depth / 2, (minZ + maxZ) / 2);
  const pos = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / uvScale, pos.getZ(i) / uvScale);
  return geo;
}

/** Box building with facade UVs in "bays" (3 m) and "floors" (3.5 m). */
function facadeGeometry(cx, cz, w, d, baseY, h, bay, floorH, tilesPerTex = 4) {
  const geo = new THREE.BoxGeometry(w, h, d);
  geo.translate(cx, baseY + h / 2, cz);
  const pos = geo.attributes.position, nrm = geo.attributes.normal, uv = geo.attributes.uv;
  const minX = cx - w / 2, minZ = cz - d / 2;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const nx = Math.abs(nrm.getX(i)), ny = Math.abs(nrm.getY(i));
    if (ny > 0.5) uv.setXY(i, x / 6, z / 6);
    else if (nx > 0.5) uv.setXY(i, (z - minZ) / bay / tilesPerTex, (y - baseY) / floorH / tilesPerTex);
    else uv.setXY(i, (x - minX) / bay / tilesPerTex, (y - baseY) / floorH / tilesPerTex);
  }
  return geo;
}

function signTexture(text, sub, anisotropy, bg = '#14181d', fg = '#ffffff', accent = '#3fb950') {
  return makeCanvasTexture(512, (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.fillStyle = accent; g.font = 'bold 64px ui-monospace, monospace';
    g.textBaseline = 'middle';
    g.fillText('</>', 24, h / 2 - (sub ? 14 : 0));
    g.fillStyle = fg; g.font = 'bold 72px system-ui, sans-serif';
    g.fillText(text, 150, h / 2 - (sub ? 14 : 0));
    if (sub) { g.fillStyle = '#9aa4ad'; g.font = '28px system-ui, sans-serif'; g.fillText(sub, 152, h / 2 + 46); }
  }, anisotropy, 1024, 192);
}

// ---------------------------------------------------------------------
//  World builder
// ---------------------------------------------------------------------
export function buildWorld(scene, renderer, collision) {
  const anisotropy = renderer.capabilities.getMaxAnisotropy();
  const T = buildTextures(Math.min(8, anisotropy));
  const rng = mulberry32(2024);
  const root = new THREE.Group();
  root.name = 'Campus';
  scene.add(root);
  // Seats the player can use: { kind, label, stand, yaw, setChairOffset? }
  const seats = [];
  const SIT_BACK = CONFIG.character.sitBackOffset;

  const mat = {
    grass: new THREE.MeshStandardMaterial({ map: T.grass, roughness: 1 }),
    asphalt: new THREE.MeshStandardMaterial({ map: T.asphalt, roughness: 0.95 }),
    paving: new THREE.MeshStandardMaterial({ map: T.paving, roughness: 0.85 }),
    concrete: new THREE.MeshStandardMaterial({ map: T.concrete, roughness: 0.9 }),
    roof: new THREE.MeshStandardMaterial({ map: T.roof, roughness: 0.95 }),
    trim: new THREE.MeshStandardMaterial({ color: 0xe6e6e2, roughness: 0.7 }),
    darkTrim: new THREE.MeshStandardMaterial({ color: 0x2a2f35, roughness: 0.6, metalness: 0.3 }),
    lobby: new THREE.MeshStandardMaterial({ map: T.lobby, roughness: 0.25, metalness: 0.4 }),
    marking: new THREE.MeshStandardMaterial({
      color: 0xf2f2ee, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }),
    markingYellow: new THREE.MeshStandardMaterial({
      color: 0xe8c547, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }),
    wood: new THREE.MeshStandardMaterial({ color: 0x9a6b42, roughness: 0.75 }),
    metal: new THREE.MeshStandardMaterial({ color: 0x3c4147, roughness: 0.45, metalness: 0.7 }),
    water: new THREE.MeshStandardMaterial({ color: 0x3f7fa6, roughness: 0.08, metalness: 0.35 }),
    soil: new THREE.MeshStandardMaterial({ color: 0x4a3a2a, roughness: 1 }),
  };

  const addMesh = (geo, material, { cast = true, receive = true } = {}) => {
    const m = new THREE.Mesh(geo, material);
    m.castShadow = cast; m.receiveShadow = receive;
    root.add(m);
    return m;
  };

  // Collision-free ground surface (roads, paths). Registered for ground height.
  const surface = (minX, minZ, maxX, maxZ, top, material, uvScale) => {
    addMesh(slabGeometry(minX, minZ, maxX, maxZ, top, 0.12, uvScale), material, { cast: false });
    if (top > GRASS_Y) collision.addSurface(minX, minZ, maxX, maxZ, top);
  };

  // ---------------- Ground ----------------
  const H = CONFIG.world.halfSize;
  const grassGeo = new THREE.PlaneGeometry(600, 600);
  grassGeo.rotateX(-Math.PI / 2);
  T.grass.repeat.set(600 / 5, 600 / 5);
  addMesh(grassGeo, mat.grass, { cast: false });

  // ---------------- Roads ----------------
  // Main road (east–west) and its sidewalks
  surface(-300, 46, 300, 58, ROAD_Y, mat.asphalt, 8);
  surface(-300, 43, -18, 46, PATH_Y, mat.concrete, 1.5);
  surface(-12, 43, 300, 46, PATH_Y, mat.concrete, 1.5);
  surface(-300, 58, 300, 61, PATH_Y, mat.concrete, 1.5);
  // Centre line (dashed) and edge lines
  for (let x = -300; x < 300; x += 6) {
    addMesh(slabGeometry(x, 51.9, x + 3, 52.1, ROAD_Y + 0.002, 0.004, 1), mat.markingYellow, { cast: false });
  }
  addMesh(slabGeometry(-300, 46.4, 300, 46.55, ROAD_Y + 0.002, 0.004, 1), mat.marking, { cast: false });
  addMesh(slabGeometry(-300, 57.45, 300, 57.6, ROAD_Y + 0.002, 0.004, 1), mat.marking, { cast: false });

  // ---------------- Parking lot ----------------
  surface(-46, 19, -10, 43, ROAD_Y, mat.asphalt, 8);
  surface(-18, 43, -12, 46, ROAD_Y, mat.asphalt, 8); // entrance, cuts through sidewalk
  const stallW = 2.7, rows = [{ z0: 20.5, z1: 25.5 }, { z0: 36.5, z1: 41.5 }];
  const stalls = [];
  for (const row of rows) {
    for (let i = 0; i <= 12; i++) {
      const x = -44.5 + i * stallW;
      addMesh(slabGeometry(x - 0.06, row.z0, x + 0.06, row.z1, ROAD_Y + 0.002, 0.004, 1), mat.marking, { cast: false });
      if (i < 12) stalls.push({ x: x + stallW / 2, z: (row.z0 + row.z1) / 2, facing: row === rows[0] ? 1 : -1 });
    }
  }

  // ---------------- Courtyard, walkways ----------------
  surface(-27, -21, 27, 14, PATH_Y, mat.paving, 2);          // courtyard plaza
  surface(-3, 14, 3, 43, PATH_Y, mat.paving, 2);              // walkway to main road
  surface(18, 14, 24, 22, PATH_Y, mat.paving, 2);             // path to cafeteria
  surface(-10, 15, -3, 19, PATH_Y, mat.concrete, 1.5);        // path to parking
  surface(-46, -60, -27, -40, PATH_Y, mat.concrete, 1.5);     // service yard behind west wing

  // ---------------- Buildings ----------------
  const buildings = [
    // name, cx, cz, w, d, upper floors, facade texture, lobby face
    { name: 'HQ', cx: 0, cz: -30, w: 42, d: 18, floors: 4, tex: T.facadeGlass, entrance: '+z', sign: ['DEV LIFE', 'Headquarters'] },
    { name: 'West', cx: -35, cz: -2, w: 16, d: 30, floors: 3, tex: T.facadeBrick, entrance: '+x', sign: ['WEST WING', 'Engineering'] },
    { name: 'Cafe', cx: 32, cz: 24, w: 16, d: 11, floors: 0, tex: T.facadeConcrete, entrance: '-x', sign: ['CAFÉ', 'Coffee & Lunch'] },
    { name: 'R&D', cx: -4, cz: -66, w: 36, d: 16, floors: 3, tex: T.facadeConcrete },
    { name: 'Annex', cx: -64, cz: 6, w: 16, d: 26, floors: 2, tex: T.facadeBrick },
    { name: 'Garage', cx: 66, cz: 20, w: 20, d: 30, floors: 2, tex: T.facadeConcrete },
  ];
  const BAY = 3, FLOOR = 3.5, LOBBY_H = 4.5;

  for (const b of buildings) {
    const upperH = b.floors * FLOOR;
    const totalH = LOBBY_H + upperH;
    const facadeMat = new THREE.MeshStandardMaterial({ map: b.tex, roughness: 0.55, metalness: 0.15 });

    // Ground-floor lobby (glass) slightly recessed under the upper floors.
    const inset = b.floors > 0 ? 0.35 : 0;
    const lobbyGeo = facadeGeometry(b.cx, b.cz, b.w - inset * 2, b.d - inset * 2, 0, LOBBY_H, 3, LOBBY_H, 1);
    addMesh(lobbyGeo, [mat.lobby, mat.lobby, mat.roof, mat.roof, mat.lobby, mat.lobby]);

    if (b.floors > 0) {
      const g = facadeGeometry(b.cx, b.cz, b.w, b.d, LOBBY_H, upperH, BAY, FLOOR);
      addMesh(g, [facadeMat, facadeMat, mat.roof, mat.roof, facadeMat, facadeMat]);
      // slab edge between lobby and upper floors
      addMesh(new THREE.BoxGeometry(b.w + 0.3, 0.35, b.d + 0.3).translate(b.cx, LOBBY_H, b.cz), mat.trim);
    }
    // Roof parapet
    const pw = 0.35, ph = 0.9, top = totalH;
    const parapets = [
      [b.cx, b.cz - b.d / 2 + pw / 2, b.w, pw], [b.cx, b.cz + b.d / 2 - pw / 2, b.w, pw],
      [b.cx - b.w / 2 + pw / 2, b.cz, pw, b.d], [b.cx + b.w / 2 - pw / 2, b.cz, pw, b.d],
    ];
    const pGeos = parapets.map(([x, z, w, d]) => new THREE.BoxGeometry(w, ph, d).translate(x, top + ph / 2, z));
    addMesh(mergeGeometries(pGeos), mat.trim);
    // Rooftop HVAC units
    if (b.floors >= 2) {
      const units = [];
      for (let i = 0; i < 3; i++) {
        const uw = 2 + rng() * 2, ud = 1.5 + rng() * 2;
        units.push(new THREE.BoxGeometry(uw, 1.4, ud).translate(
          b.cx + (rng() - 0.5) * (b.w - 6), top + 0.7, b.cz + (rng() - 0.5) * (b.d - 6)));
      }
      addMesh(mergeGeometries(units), mat.metal);
    }

    collision.addBoxCentered(b.cx, b.cz, b.w, b.d, totalH + ph);

    // Entrance: canopy, door frame, sign
    if (b.entrance) {
      const axis = b.entrance[1], dir = b.entrance[0] === '+' ? 1 : -1;
      const faceOffset = (axis === 'z' ? b.d : b.w) / 2;
      const ex = axis === 'x' ? b.cx + dir * faceOffset : b.cx;
      const ez = axis === 'z' ? b.cz + dir * faceOffset : b.cz;
      const along = (v) => (axis === 'z' ? [v, 0] : [0, v]);
      const canopyW = 8, canopyD = 3.2;
      const cw = axis === 'z' ? canopyW : canopyD, cd = axis === 'z' ? canopyD : canopyW;
      const ccx = ex + (axis === 'x' ? dir * canopyD / 2 : 0), ccz = ez + (axis === 'z' ? dir * canopyD / 2 : 0);
      addMesh(new THREE.BoxGeometry(cw, 0.25, cd).translate(ccx, 3.6, ccz), mat.darkTrim);
      // two columns at the canopy's outer corners
      for (const s of [-1, 1]) {
        const [ox, oz] = along(s * (canopyW / 2 - 0.4));
        const px = ex + ox + (axis === 'x' ? dir * (canopyD - 0.4) : 0);
        const pz = ez + oz + (axis === 'z' ? dir * (canopyD - 0.4) : 0);
        addMesh(new THREE.CylinderGeometry(0.14, 0.14, 3.6, 12).translate(px, 1.8, pz), mat.metal);
        collision.addCircle(px, pz, 0.16, 3.6);
      }
      // Door frame
      const doorGeo = new THREE.BoxGeometry(axis === 'z' ? 3.2 : 0.12, 2.9, axis === 'z' ? 0.12 : 3.2);
      addMesh(doorGeo.translate(ex + (axis === 'x' ? dir * 0.06 : 0), 1.45, ez + (axis === 'z' ? dir * 0.06 : 0)), mat.darkTrim);
      if (b.sign) {
        const sTex = signTexture(b.sign[0], b.sign[1], anisotropy);
        const sMat = new THREE.MeshStandardMaterial({ map: sTex, roughness: 0.5 });
        const sw = Math.min(9, (axis === 'z' ? b.w : b.d) * 0.6), sh = sw * 192 / 1024;
        const sign = addMesh(new THREE.PlaneGeometry(sw, sh), sMat, { cast: false });
        sign.position.set(ex + (axis === 'x' ? dir * 0.25 : 0), b.floors > 0 ? LOBBY_H + 1.4 : LOBBY_H - 0.3 + sh / 2 + 0.6, ez + (axis === 'z' ? dir * 0.25 : 0));
        if (b.floors === 0) sign.position.y = LOBBY_H + sh / 2 + 0.1;
        sign.rotation.y = axis === 'z' ? (dir > 0 ? 0 : Math.PI) : dir * Math.PI / 2;
      }
    }
  }

  // ---------------- DEV LIFE Tech Tower (enterable) ----------------
  // The detailed tower from tower/js/tower.js, entrance facing the courtyard
  // (west). Local +Z (entrance) -> world -X.
  const TOWER = { x: 68, z: -42 };
  const tower = buildTower({ lights: false });
  tower.setMode('day');
  tower.group.position.set(TOWER.x, 0, TOWER.z);
  tower.group.rotation.y = -Math.PI / 2;
  scene.add(tower.group);
  tower.group.traverse((o) => { o.updateMatrix(); o.matrixAutoUpdate = false; });
  for (const wings of tower.doors) wings.traverse((o) => { o.matrixAutoUpdate = true; }); // revolving doors turn
  tower.group.updateMatrixWorld(true);
  // podium footprint (local z -21..29, x ±33 -> world x 39..89, z -75..-9) and canopy columns
  collision.addBox(TOWER.x - 29, TOWER.z - 33, TOWER.x + 21, TOWER.z + 33, 220);
  for (const dz of [-10, 10]) collision.addCircle(TOWER.x - 36.2, TOWER.z + dz, 0.4, 7);
  surface(27, -56, 39, -28, PATH_Y, mat.paving, 2);   // entrance forecourt under the canopy
  surface(22, -28, 31, -21, PATH_Y, mat.paving, 2);   // path from the courtyard
  const actions = [{
    id: 'enter-tower', label: 'Enter DEV LIFE Tower',
    pos: new THREE.Vector3(TOWER.x - 29.6, PATH_Y, TOWER.z), radius: 4.5,
  }];

  // ---------------- Fountain ----------------
  {
    const fx = 0, fz = -4;
    const basin = new THREE.CylinderGeometry(3.2, 3.35, 0.6, 48, 1, true).translate(fx, 0.3, fz);
    const rim = new THREE.TorusGeometry(3.25, 0.14, 8, 48).rotateX(Math.PI / 2).translate(fx, 0.6, fz);
    const inner = new THREE.CylinderGeometry(3.05, 3.05, 0.6, 48, 1, true).translate(fx, 0.3, fz);
    addMesh(mergeGeometries([basin, rim]), mat.concrete);
    addMesh(inner, new THREE.MeshStandardMaterial({ map: T.concrete, roughness: 0.9, side: THREE.BackSide }));
    addMesh(new THREE.CircleGeometry(3.1, 48).rotateX(-Math.PI / 2).translate(fx, 0.42, fz), mat.water, { cast: false });
    addMesh(mergeGeometries([
      new THREE.CylinderGeometry(0.45, 0.6, 1.4, 24).translate(fx, 0.7, fz),
      new THREE.CylinderGeometry(1.3, 0.35, 0.35, 32).translate(fx, 1.55, fz),
      new THREE.CylinderGeometry(0.18, 0.25, 0.9, 16).translate(fx, 2.1, fz),
    ]), mat.concrete);
    addMesh(new THREE.CircleGeometry(1.15, 32).rotateX(-Math.PI / 2).translate(fx, 1.72, fz), mat.water, { cast: false });
    // Tall collider: you can't hop into the water.
    collision.addCircle(fx, fz, 3.4, 2.6);
  }

  // ---------------- Planters (walkable, with trees) ----------------
  const treeSpots = [];
  const planters = [[-17, -12], [17, -12], [-17, 6], [17, 6]];
  for (const [x, z] of planters) {
    addMesh(new THREE.BoxGeometry(5, 0.5, 5).translate(x, 0.25 + PATH_Y, z), mat.concrete);
    addMesh(new THREE.BoxGeometry(4.5, 0.02, 4.5).translate(x, 0.5 + PATH_Y + 0.01, z), mat.soil, { cast: false });
    collision.addBoxCentered(x, z, 5, 5, 0.5 + PATH_Y, { walkable: true });
    treeSpots.push({ x, z, y: 0.5 + PATH_Y, s: 1.15 });
  }

  // ---------------- Benches (instanced, walkable) ----------------
  {
    const seat = new THREE.BoxGeometry(1.9, 0.07, 0.5).translate(0, 0.45, 0);
    const back = new THREE.BoxGeometry(1.9, 0.45, 0.06).translate(0, 0.75, -0.24);
    const legs = [-0.8, 0.8].flatMap((x) => [
      new THREE.BoxGeometry(0.07, 0.45, 0.45).translate(x, 0.225, 0),
      new THREE.BoxGeometry(0.07, 0.5, 0.07).translate(x, 0.7, -0.24),
    ]);
    const woodGeo = mergeGeometries([seat, back]);
    const metalGeo = mergeGeometries(legs);
    const spots = [
      [0, -10, 0], [0, 2, Math.PI], [-6, -4, Math.PI / 2], [6, -4, -Math.PI / 2],
      [-22, -4, Math.PI / 2], [22, -4, -Math.PI / 2], [-10, 11, Math.PI], [10, 11, Math.PI],
      [-8, -18, 0], [8, -18, 0],
    ];
    const woodI = new THREE.InstancedMesh(woodGeo, mat.wood, spots.length);
    const metalI = new THREE.InstancedMesh(metalGeo, mat.metal, spots.length);
    const m4 = new THREE.Matrix4();
    spots.forEach(([x, z, r], i) => {
      m4.makeRotationY(r).setPosition(x, PATH_Y, z);
      woodI.setMatrixAt(i, m4); metalI.setMatrixAt(i, m4);
      const alongX = Math.abs(Math.sin(r)) < 0.5;
      collision.addBoxCentered(x, z, alongX ? 1.9 : 0.55, alongX ? 0.55 : 1.9, 0.48 + PATH_Y, { walkable: true });
      // Bench faces local +Z (backrest at -Z). Stand in front, sit back onto it.
      seats.push({
        kind: 'bench', label: 'Sit on bench', yaw: r,
        stand: new THREE.Vector3(x + Math.sin(r) * SIT_BACK, PATH_Y, z + Math.cos(r) * SIT_BACK),
      });
    });
    for (const im of [woodI, metalI]) { im.castShadow = im.receiveShadow = true; root.add(im); }
  }

  // ---------------- Co-working desks (laptop + rolling chair) ----------------
  // Chairs move, so they live in `dynamic` (not frozen like the static root).
  const dynamic = new THREE.Group(); dynamic.name = 'Campus (dynamic)'; scene.add(dynamic);
  addDesk({ parent: dynamic, collision, seats, x: 11, z: 1.0, y: PATH_Y, yaw: Math.PI });   // user faces -Z (towards the HQ)
  addDesk({ parent: dynamic, collision, seats, x: -11, z: 1.0, y: PATH_Y, yaw: Math.PI });

  // ---------------- Lamp posts (instanced) ----------------
  {
    const poleGeo = mergeGeometries([
      new THREE.CylinderGeometry(0.07, 0.1, 4.6, 10).translate(0, 2.3, 0),
      new THREE.BoxGeometry(0.9, 0.08, 0.12).translate(0.35, 4.6, 0),
    ]);
    const headGeo = new THREE.BoxGeometry(0.5, 0.1, 0.25).translate(0.6, 4.53, 0);
    const lampSpots = [];
    for (let z = 18; z <= 40; z += 7.5) { lampSpots.push([-4, z, 0], [4, z, Math.PI]); }
    for (let x = -80; x <= 80; x += 16) lampSpots.push([x, 44.2, -Math.PI / 2]);
    lampSpots.push([-24, -19, 0], [24, -19, Math.PI], [-24, 12, 0], [24, 12, Math.PI], [-28, 31, 0], [-28, 31, Math.PI]);
    const poles = new THREE.InstancedMesh(poleGeo, mat.metal, lampSpots.length);
    const heads = new THREE.InstancedMesh(headGeo, new THREE.MeshStandardMaterial({ color: 0xfff6dd, emissive: 0xfff1c8, emissiveIntensity: 0.6 }), lampSpots.length);
    const m4 = new THREE.Matrix4();
    lampSpots.forEach(([x, z, r], i) => {
      m4.makeRotationY(r).setPosition(x, 0, z);
      poles.setMatrixAt(i, m4); heads.setMatrixAt(i, m4);
      collision.addCircle(x, z, 0.14, 4.6);
    });
    poles.castShadow = true;
    root.add(poles, heads);
  }

  // ---------------- Cars (instanced) ----------------
  {
    // Body + roof share the paint colour; the glass band sits between them.
    const body = mergeGeometries([
      new THREE.BoxGeometry(1.8, 0.62, 4.3).translate(0, 0.66, 0),
      new THREE.BoxGeometry(1.7, 0.2, 4.1).translate(0, 0.42, 0),
      new THREE.BoxGeometry(1.62, 0.07, 2.05).translate(0, 1.56, -0.25),
    ]);
    const cabin = new THREE.BoxGeometry(1.58, 0.56, 2.0).translate(0, 1.25, -0.25);
    const wheel = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 18).rotateZ(Math.PI / 2);
    const colors = [0xd8d8d8, 0x1d1f22, 0x8a1f1f, 0x284a78, 0x6b6f75, 0xf2f2f0, 0x2f5d3a, 0x9a7b4f];
    const parked = stalls.filter(() => rng() < 0.62);
    const bodies = new THREE.InstancedMesh(body, new THREE.MeshStandardMaterial({ roughness: 0.32, metalness: 0.15 }), parked.length);
    const cabins = new THREE.InstancedMesh(cabin, new THREE.MeshStandardMaterial({ color: 0x3a4a58, roughness: 0.08, metalness: 0.5 }), parked.length);
    const wheels = new THREE.InstancedMesh(wheel, new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.9 }), parked.length * 4);
    const m4 = new THREE.Matrix4(), w4 = new THREE.Matrix4(), c = new THREE.Color();
    parked.forEach((s, i) => {
      const jitter = (rng() - 0.5) * 0.25;
      m4.makeRotationY(s.facing > 0 ? 0 : Math.PI).setPosition(s.x + jitter, ROAD_Y, s.z);
      bodies.setMatrixAt(i, m4); cabins.setMatrixAt(i, m4);
      bodies.setColorAt(i, c.setHex(colors[(rng() * colors.length) | 0]));
      [[-0.82, 1.35], [0.82, 1.35], [-0.82, -1.35], [0.82, -1.35]].forEach(([wx, wz], k) => {
        w4.makeTranslation(wx, 0.34, wz).premultiply(m4);
        wheels.setMatrixAt(i * 4 + k, w4);
      });
      collision.addBoxCentered(s.x + jitter, s.z, 1.9, 4.4, 1.6);
    });
    for (const im of [bodies, cabins, wheels]) { im.castShadow = true; im.receiveShadow = im !== cabins; root.add(im); }
  }

  // ---------------- Campus monument sign ----------------
  {
    const tex = signTexture('DEV LIFE', 'Campus', anisotropy);
    const signMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5 });
    const g = new THREE.BoxGeometry(5, 1.2, 0.5);
    const m = addMesh(g, [mat.concrete, mat.concrete, mat.concrete, mat.concrete, signMat, signMat]);
    m.position.set(8, 0.6, 40);
    collision.addBoxCentered(8, 40, 5, 0.5, 1.6);
  }

  // ---------------- Trees (instanced) ----------------
  const blocked = (x, z, margin) => {
    for (const b of collision.boxes) {
      if (x > b.minX - margin && x < b.maxX + margin && z > b.minZ - margin && z < b.maxZ + margin) return true;
    }
    for (const s of collision.surfaces) {
      if (x > s.minX - margin && x < s.maxX + margin && z > s.minZ - margin && z < s.maxZ + margin) return true;
    }
    return false;
  };
  for (let x = -88; x <= 88; x += 9 + rng() * 3) { treeSpots.push({ x, z: 39.5 + rng(), y: 0, s: 0.9 + rng() * 0.3 }); }
  for (let x = -88; x <= 88; x += 9 + rng() * 3) { treeSpots.push({ x, z: 64 + rng() * 2, y: 0, s: 0.9 + rng() * 0.3 }); }
  for (let z = 19; z <= 41; z += 5.5) treeSpots.push({ x: -49, z, y: 0, s: 0.9 + rng() * 0.2 });
  let tries = 0;
  while (treeSpots.length < 150 && tries++ < 4000) {
    const x = (rng() * 2 - 1) * (H - 4), z = (rng() * 2 - 1) * (H - 4);
    if (Math.abs(z - 52) < 13) continue; // keep the road clear
    if (blocked(x, z, 3)) continue;
    if (treeSpots.some((t) => (t.x - x) ** 2 + (t.z - z) ** 2 < 25)) continue;
    treeSpots.push({ x, z, y: 0, s: 0.75 + rng() * 0.6 });
  }
  {
    const trunkGeo = new THREE.CylinderGeometry(0.14, 0.24, 3, 8).translate(0, 1.5, 0);
    // Indexed so normals are smooth (a plain icosahedron is faceted).
    const leafGeo = mergeVertices(new THREE.IcosahedronGeometry(1, 3).deleteAttribute('normal').deleteAttribute('uv'));
    // gently perturb to look less geometric
    const p = leafGeo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const k = 1 + (Math.sin(p.getX(i) * 7.1) + Math.cos(p.getZ(i) * 6.3 + p.getY(i) * 5.7)) * 0.07;
      p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
    }
    leafGeo.computeVertexNormals();
    const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: 0x5a4330, roughness: 1 }), treeSpots.length);
    const leaves = new THREE.InstancedMesh(leafGeo, new THREE.MeshStandardMaterial({ roughness: 0.9 }), treeSpots.length * 3);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), pos = new THREE.Vector3(), col = new THREE.Color();
    const up = new THREE.Vector3(0, 1, 0);
    treeSpots.forEach((t, i) => {
      q.setFromAxisAngle(up, rng() * Math.PI * 2);
      m4.compose(pos.set(t.x, t.y, t.z), q, s.setScalar(t.s));
      trunks.setMatrixAt(i, m4);
      const base = new THREE.Color().setHSL(0.26 + rng() * 0.06, 0.45 + rng() * 0.15, 0.24 + rng() * 0.08);
      const blobs = [[0, 3.6, 0, 1.7], [0.7, 4.4, 0.3, 1.25], [-0.5, 4.6, -0.4, 1.15]];
      blobs.forEach(([bx, by, bz, bs], k) => {
        pos.set(bx, by, bz).multiplyScalar(t.s).applyQuaternion(q).add(new THREE.Vector3(t.x, t.y, t.z));
        m4.compose(pos, q, s.set(bs, bs * 0.85, bs).multiplyScalar(t.s));
        leaves.setMatrixAt(i * 3 + k, m4);
        leaves.setColorAt(i * 3 + k, col.copy(base).offsetHSL(0, 0, (k - 1) * 0.03));
      });
      // Trunk collision (trees in planters are reached by jumping onto the planter).
      collision.addCircle(t.x, t.z, 0.3 * t.s, 50);
    });
    trunks.castShadow = leaves.castShadow = true;
    trunks.receiveShadow = leaves.receiveShadow = true;
    root.add(trunks, leaves);
  }

  // ---------------- Perimeter hedge ----------------
  {
    const segs = [];
    const hedgeH = 1.3;
    for (const [x0, z0, x1, z1] of [[-H, -H, H, -H], [-H, H, H, H], [-H, -H, -H, H], [H, -H, H, H]]) {
      const len = Math.hypot(x1 - x0, z1 - z0);
      const g = new THREE.BoxGeometry(x0 === x1 ? 1.2 : len, hedgeH, z0 === z1 ? 1.2 : len);
      segs.push(g.translate((x0 + x1) / 2, hedgeH / 2, (z0 + z1) / 2));
    }
    addMesh(mergeGeometries(segs), new THREE.MeshStandardMaterial({ color: 0x2f5a2a, roughness: 1 }));
    collision.setBounds(-H + 0.6, -H + 0.6, H - 0.6, H - 0.6);
  }

  // Static scenery never moves: skip per-frame matrix updates.
  root.traverse((o) => { o.updateMatrix(); o.matrixAutoUpdate = false; });
  root.updateMatrixWorld(true);

  return {
    spawn: { position: new THREE.Vector3(0, PATH_Y, 9), yaw: Math.PI }, // facing the HQ (-Z)
    // just outside the tower doors, facing away from them (used when leaving the tower)
    towerExit: { position: new THREE.Vector3(TOWER.x - 31.5, PATH_Y, TOWER.z), yaw: -Math.PI / 2 },
    seats,
    actions,
    tower,
    groups: [root, dynamic, tower.group],
  };
}

// ---------------------------------------------------------------------
//  Sky & lighting
// ---------------------------------------------------------------------
export function buildSky(scene) {
  const top = new THREE.Color(0x4f8fd6), horizon = new THREE.Color(0xcfe3f2);
  const skyGeo = new THREE.SphereGeometry(450, 32, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: top }, horizon: { value: horizon } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 top; uniform vec3 horizon; varying vec3 vDir;
      void main(){ float h = clamp(vDir.y, 0.0, 1.0); gl_FragColor = vec4(mix(horizon, top, pow(h, 0.55)), 1.0);
      #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.frustumCulled = false;
  sky.renderOrder = -1;
  scene.add(sky);
  scene.fog = new THREE.Fog(horizon, 70, 260);
  return sky;
}
