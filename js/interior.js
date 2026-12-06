// =====================================================================
//  DEV LIFE Tower interior: reception lobby + office floors.
//
//  Each level has its own group, collision world, seats and actions.
//  Level-local layout (metres): plate x ±20, z ±16; main entrance at +Z;
//  lift core corridor x ±6, z -16..-4 (see js/lifts.js).
//  The office level always sits at OFFICE_Y; only its floor label and the
//  skyline seen through the windows change with the floor number, so one
//  collision world serves every office floor.
// =====================================================================
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { CollisionWorld } from './collision.js';
import { addDesk } from './desks.js';
import { CORE, floorLabel } from './lifts.js';
import * as TX from '../tower/js/textures.js';
import { makeTrees } from '../tower/js/props.js';

export const OFFICE_Y = 300;                      // world height of the office level
export const floorHeight = (n) => (n <= 0 ? 0 : 13.5 + (n - 1) * 4);   // floor 1 sits on the podium roof, 4 m storeys (as tower/js/tower.js)
const W = 20, D = 16;

function level(name, floorY) {
  const collision = new CollisionWorld();
  collision.floorY = floorY;
  collision.setBounds(-W + 0.4, -D + 0.4, W - 0.4, D - 0.4);
  const group = new THREE.Group(); group.name = name;
  group.visible = false;
  return { name, floorY, group, collision, seats: [], actions: [], indoor: true };
}

/** Mesh helper: box centred at (x, y0 + h/2, z) relative to the level floor. */
function boxAt(L, w, h, d, mat, x, y0, z, { cast = true, receive = true, collide = false, top } = {}) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, L.floorY + y0 + h / 2, z);
  m.castShadow = cast; m.receiveShadow = receive;
  L.group.add(m);
  if (collide) L.collision.addBoxCentered(x, z, w, d, top ?? L.floorY + y0 + h);
  return m;
}

function planeAt(L, w, h, mat, x, y, z, ry = 0, { rx = 0 } = {}) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.set(x, L.floorY + y, z); m.rotation.set(rx, ry, 0); m.receiveShadow = true;
  L.group.add(m);
  return m;
}

function shared() {
  const floorTex = TX.pavingTexture(31); floorTex.repeat.set(5, 4);
  const stoneTex = TX.stoneTexture(32); stoneTex.repeat.set(2, 1);
  const ceilTex = TX.lobbyTexture(); ceilTex.repeat.set(5, 4);
  const green = TX.grassTexture(33); green.repeat.set(3, 2);
  const deck = TX.deckTexture(34); deck.rotation = Math.PI / 2; deck.repeat.set(2, 2);
  return {
    floor: new THREE.MeshStandardMaterial({ map: floorTex, color: 0xd9d3c9, roughness: 0.2, metalness: 0.02 }),
    stone: new THREE.MeshStandardMaterial({ map: stoneTex, roughness: 0.6 }),
    ceiling: new THREE.MeshStandardMaterial({ map: ceilTex, color: 0xbdb6aa, emissive: 0xffffff, emissiveMap: ceilTex, emissiveIntensity: 0.28, roughness: 0.9 }),
    white: new THREE.MeshStandardMaterial({ color: 0xf4f2ee, roughness: 0.3 }),
    wood: new THREE.MeshStandardMaterial({ color: 0x8b5e3c, roughness: 0.55 }),
    slat: new THREE.MeshStandardMaterial({ map: deck, color: 0xc89a6a, roughness: 0.6 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x23272c, roughness: 0.45, metalness: 0.4 }),
    steel: new THREE.MeshStandardMaterial({ color: 0xbfc5cb, metalness: 0.9, roughness: 0.25 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0xd6e6ee, transparent: true, opacity: 0.16, roughness: 0.03, metalness: 0.1, depthWrite: false, side: THREE.DoubleSide }),
    living: new THREE.MeshStandardMaterial({ map: green, color: 0x9fd08a, roughness: 1 }),
    fabric: new THREE.MeshStandardMaterial({ color: 0x3d4a5c, roughness: 0.95 }),
    fabric2: new THREE.MeshStandardMaterial({ color: 0xb8a58a, roughness: 0.95 }),
    led: new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xffe3b8, emissiveIntensity: 1.4 }),
    ledCool: new THREE.MeshStandardMaterial({ color: 0x0b1a22, emissive: 0x67d3ff, emissiveIntensity: 1.2 }),
    plant: new THREE.MeshStandardMaterial({ color: 0xe9e5dc, roughness: 0.5 }),
    screen: new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xffffff, emissiveMap: TX.mediaTexture(41), emissiveIntensity: 1 }),
  };
}

function sign(text, sub, w, h, intensity = 1) {
  const t = TX.signTexture(text, sub, { glow: true });
  return new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: intensity, transparent: true, alphaMap: null });
}

function boardTexture() {
  return TX.canvasTexture(384, 260, (g, w, h) => {
    g.fillStyle = '#0b0f14'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#3fb950'; g.font = 'bold 26px ui-monospace, monospace'; g.fillText('</> SELECT FLOOR', 20, 40);
    g.fillStyle = '#05070a'; g.fillRect(20, 56, w - 40, 54);
    g.fillStyle = '#ffb347'; g.font = 'bold 40px ui-monospace, monospace'; g.fillText('-- → A', 36, 98);
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'G', '0', 'GO'].forEach((k, i) => {
      const x = 28 + (i % 6) * 56, y = 128 + Math.floor(i / 6) * 60;
      g.fillStyle = k === 'GO' ? '#1f6f3a' : '#1c2430'; g.fillRect(x, y, 48, 48);
      g.fillStyle = '#e6edf3'; g.font = 'bold 22px system-ui'; g.fillText(k, x + (k.length > 1 ? 8 : 16), y + 32);
    });
  }, { repeat: false });
}

function directoryTexture() {
  return TX.canvasTexture(640, 540, (g, w, h) => {
    g.fillStyle = '#0b0f14'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#3fb950'; g.font = 'bold 40px ui-monospace, monospace'; g.fillText('</> DIRECTORY', 30, 62);
    g.fillStyle = '#2a3340'; g.fillRect(30, 82, w - 60, 3);
    const rows = [['G', 'Reception · Lounge · Café'], ['1–12', 'DEV LIFE Engineering'], ['14–26', 'Product · Design · QA'], ['27–39', 'Platform · Cloud · AI Labs'], ['', 'There is no floor 13']];
    rows.forEach(([a, b], i) => {
      const y = 150 + i * 80;
      g.fillStyle = '#ffb347'; g.font = 'bold 44px ui-monospace, monospace'; g.fillText(a, 30, y);
      g.fillStyle = i === 4 ? '#8b949e' : '#e6edf3'; g.font = (i === 4 ? 'italic ' : '') + '32px system-ui, sans-serif'; g.fillText(b, 190, y);
    });
  }, { repeat: false });
}

function sofa(L, mat, x, z, ry, w = 2.2) {
  const g = new THREE.Group();
  const seat = new THREE.Mesh(new RoundedBoxGeometry(w, 0.42, 0.9, 3, 0.08), mat); seat.position.set(0, 0.26, 0);
  const back = new THREE.Mesh(new RoundedBoxGeometry(w, 0.75, 0.25, 3, 0.08), mat); back.position.set(0, 0.6, -0.36);
  const armL = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.6, 0.9, 3, 0.06), mat); armL.position.set(-w / 2, 0.38, 0);
  const armR = armL.clone(); armR.position.x = w / 2;
  for (const m of [seat, back, armL, armR]) { m.castShadow = m.receiveShadow = true; g.add(m); }
  g.position.set(x, L.floorY, z); g.rotation.y = ry; L.group.add(g);
  const along = Math.abs(Math.sin(ry)) < 0.5;
  L.collision.addBoxCentered(x, z, along ? w + 0.2 : 1.0, along ? 1.0 : w + 0.2, L.floorY + 0.9);
  // sitting spots: faces local +Z; stand clear of the collider, the sit clip moves the hips back
  const n = Math.max(1, Math.floor((w - 0.4) / 0.7)), f = [Math.sin(ry), Math.cos(ry)], rt = [Math.cos(ry), -Math.sin(ry)];
  const seats = [];
  for (let k = 0; k < n; k++) {
    const u = n === 1 ? 0 : (k / (n - 1) - 0.5) * (w - 0.9);
    const seat = { kind: 'bench', label: 'Sit on sofa', sofa: true, yaw: ry, stand: new THREE.Vector3(x + f[0] * 0.8 + rt[0] * u, L.floorY, z + f[1] * 0.8 + rt[1] * u) };
    L.seats.push(seat); seats.push(seat);
  }
  return seats;
}

function planter(L, M, x, z, s = 0.6) {
  const p = new THREE.Mesh(new THREE.CylinderGeometry(0.55 * s / 0.6, 0.42 * s / 0.6, 0.8, 20), M.plant);
  p.position.set(x, L.floorY + 0.4, z); p.castShadow = p.receiveShadow = true; L.group.add(p);
  L.collision.addCircle(x, z, 0.55 * s / 0.6, L.floorY + 2);
  return { x, y: L.floorY + 0.8, z, s };
}

// =====================================================================
//  Reception lobby (ground floor, y = 0)
// =====================================================================
function buildLobby(M) {
  const L = level('Tower lobby', 0);
  const H = 8.5, plants = [];
  // floor + ceiling
  planeAt(L, 2 * W, 2 * D, M.floor, 0, 0, 0, 0, { rx: -Math.PI / 2 });
  const ceil = planeAt(L, 2 * W, 2 * D, M.ceiling, 0, H, 0, 0, { rx: Math.PI / 2 }); ceil.castShadow = false;
  L.collision.addCameraBox(-W, H, -D, W, H + 0.5, D);
  // outer walls
  boxAt(L, 0.4, H, 2 * D, M.stone, -W - 0.2, 0, 0, { collide: true });
  boxAt(L, 0.4, H, 2 * D, M.stone, W + 0.2, 0, 0, { collide: true });
  boxAt(L, 2 * W, H, 0.4, M.stone, 0, 0, -D - 0.2, { collide: true });
  // front glazing with mullions, transom and a revolving door (the way out)
  planeAt(L, 2 * W, H, M.glass, 0, H / 2, D);
  for (let x = -W; x <= W + 0.01; x += 2.5) boxAt(L, 0.1, H, 0.25, M.dark, x, 0, D, { cast: false });
  boxAt(L, 2 * W, 0.18, 0.25, M.dark, 0, 3.2, D, { cast: false });
  L.collision.addBox(-W, D - 0.1, W, D + 0.3, 20);
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.8, 2.8, 32, 1, true), M.glass); drum.position.set(0, 1.4, D); L.group.add(drum);
  const drumTop = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 1.9, 0.4, 32), M.steel); drumTop.position.set(0, 3.0, D); drumTop.castShadow = true; L.group.add(drumTop);
  const wings = new THREE.Group(); wings.position.set(0, 0, D); L.group.add(wings);
  for (let k = 0; k < 4; k++) { const w = new THREE.Mesh(new THREE.BoxGeometry(1.7, 2.7, 0.04), M.glass); w.position.set(Math.cos(k * Math.PI / 2) * 0.85, 1.4, Math.sin(k * Math.PI / 2) * 0.85); w.rotation.y = -k * Math.PI / 2; wings.add(w); }
  boxAt(L, 3, 0.02, 2, M.dark, 0, 0, D - 1.6, { cast: false, receive: true }); // entrance mat
  L.actions.push({ id: 'exit-tower', label: 'Exit to campus', pos: new THREE.Vector3(0, 0, D - 1.6), radius: 2.6 });
  L.spawn = { position: new THREE.Vector3(0, 0, D - 3), yaw: Math.PI };

  // lift core block (lifts are added by the LiftBank) with stone cladding
  for (const s of [-1, 1]) {
    boxAt(L, 0.3, H, 12, M.stone, s * 9.15, 0, -10, { collide: true });                    // core side walls
    boxAt(L, 3, H, 0.3, M.stone, s * 7.5, 0, -4.15, { collide: true });                    // core front faces
  }
  boxAt(L, 12, H - 3.2, 0.3, M.stone, 0, 3.2, -4.15);                                       // bulkhead over the corridor
  const liftSign = planeAt(L, 6, 1.2, sign('LIFTS', 'A–F · enter your floor on the board', 6, 1.2), 0, 4.2, -3.98); liftSign.castShadow = false;
  planeAt(L, 12, 12, M.ceiling, 0, 3.2, -10, 0, { rx: Math.PI / 2 }).castShadow = false;     // corridor ceiling
  L.collision.addCameraBox(-6, 3.2, -16, 6, 3.6, -4);
  for (let z = -14.5; z <= -5; z += 2.4) boxAt(L, 0.6, 0.02, 0.6, M.led, 0, 3.17, z, { cast: false });
  // destination board: the only floor keypad, just inside the lift lobby
  boxAt(L, 0.7, 1.0, 0.45, M.dark, 0, 0, -5.4, { collide: true, top: 1.3 });
  boxAt(L, 0.74, 0.04, 0.5, M.steel, 0, 1.0, -5.4, { cast: false });
  planeAt(L, 0.62, 0.42, new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xffffff, emissiveMap: boardTexture(), emissiveIntensity: 1 }), 0, 1.22, -5.2, 0, { rx: -0.55 }).castShadow = false;
  L.actions.push({ id: 'lift-board', label: 'Destination board · enter floor', pos: new THREE.Vector3(0, 0, -4.5), radius: 1.4 });
  // corridor end wall: timber panel with the floor directory (no floor 13)
  boxAt(L, 5.2, 3.0, 0.08, M.wood, 0, 0.1, -15.95, { cast: false });
  planeAt(L, 2.6, 2.2, new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xffffff, emissiveMap: directoryTexture(), emissiveIntensity: 0.9 }), 0, 1.75, -15.9).castShadow = false;

  // speed gates (flaps open as you approach)
  const gateXs = [-5.0, -1.7, 1.7, 5.0];
  for (const x of gateXs) {
    boxAt(L, 0.3, 1.05, 1.6, M.steel, x, 0, -2.6, { collide: true });
    boxAt(L, 0.32, 0.03, 1.4, M.ledCool, x, 1.05, -2.6, { cast: false });
  }
  for (const s of [-1, 1]) { boxAt(L, 3, 1.1, 0.08, M.glass, s * 7.5, 0, -2.6, { cast: false, collide: true, top: 1.1 }); }
  const flaps = [];
  for (let k = 0; k < 3; k++) {
    const cx = (gateXs[k] + gateXs[k + 1]) / 2, half = (gateXs[k + 1] - gateXs[k]) / 2 - 0.15;
    for (const s of [-1, 1]) {
      const pivot = new THREE.Group(); pivot.position.set(cx + s * (half + 0.0), 0.6, -2.6);
      const flap = new THREE.Mesh(new THREE.BoxGeometry(half, 0.7, 0.02), M.glass); flap.position.x = -s * half / 2;
      pivot.add(flap); L.group.add(pivot); flaps.push({ pivot, s, cx });
    }
  }
  // reception desk (east) with logo wall behind
  const desk = new THREE.Mesh(new RoundedBoxGeometry(1.6, 1.1, 7, 4, 0.3), M.white); desk.position.set(13.8, 0.55, 4); desk.castShadow = desk.receiveShadow = true; L.group.add(desk);
  boxAt(L, 0.05, 0.9, 6.6, M.wood, 12.98, 0.05, 4, { cast: false });
  boxAt(L, 0.04, 0.04, 6.6, M.led, 12.95, 0.02, 4, { cast: false });
  boxAt(L, 1.9, 0.06, 7.4, M.white, 13.9, 1.1, 4);
  for (const z of [2.6, 5.4]) { const mon = boxAt(L, 0.04, 0.32, 0.55, M.dark, 14.2, 1.2, z); mon.rotation.y = 0; }
  L.collision.addBox(12.9, 0.4, 14.7, 7.6, 1.2);
  L.collision.addBox(14.7, 7.4, 19.8, 7.7, 1.2); L.collision.addBox(14.7, 0.3, 19.8, 0.6, 1.2); // behind-desk enclosure
  // timber slat logo wall
  const slats = new THREE.InstancedMesh(new THREE.BoxGeometry(0.06, 6.5, 0.12), M.slat, 70);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < 70; i++) { m4.makeTranslation(W - 0.1, 3.25, -3 + i * 0.2); slats.setMatrixAt(i, m4); }
  slats.castShadow = slats.receiveShadow = true; L.group.add(slats);
  const logo = planeAt(L, 9, 2.25, sign('DEV LIFE', 'TECH TOWER · Reception', 9, 2.25, 1.2), W - 0.2, 4.6, 4, -Math.PI / 2); logo.castShadow = false;
  L.receptionist = { position: new THREE.Vector3(15.6, 0, 4), yaw: -Math.PI / 2 };
  L.actions.push({ id: 'reception', label: 'Talk to reception', pos: new THREE.Vector3(12.3, 0, 4), radius: 2.2 });

  // lounge (west): living wall, media screen, sofas, table, rug, plants
  planeAt(L, 12, 6.5, M.living, -W + 0.02, 3.6, 4, Math.PI / 2);
  planeAt(L, 6.4, 2.6, M.screen, -W + 0.06, 3.0, -7, Math.PI / 2).castShadow = false;
  const rug = boxAt(L, 7, 0.02, 5, M.fabric2, -13, 0, 5, { cast: false }); rug.receiveShadow = true;
  sofa(L, M.fabric, -13, 2.6, 0); sofa(L, M.fabric, -13, 7.4, Math.PI); sofa(L, M.fabric, -16.4, 5, Math.PI / 2, 1.8);
  const table = new THREE.Mesh(new RoundedBoxGeometry(2, 0.08, 1.1, 3, 0.04), M.glass); table.position.set(-13, 0.42, 5); L.group.add(table);
  boxAt(L, 1.6, 0.38, 0.7, M.wood, -13, 0, 5, { collide: true, top: 0.5 });
  for (const [x, z] of [[-18.6, 13.6], [-9.4, 13.6], [18.6, 13.6], [9.4, 13.6], [-18.6, -1], [18.6, -1.2]]) plants.push(planter(L, M, x, z, 0.65));
  // coffee bar (east alcove beside the core)
  boxAt(L, 1, 1.05, 6, M.wood, 18.9, 0, -10, { collide: true });
  boxAt(L, 1.1, 0.05, 6.2, M.white, 18.9, 1.05, -10);
  boxAt(L, 0.6, 0.7, 0.5, M.steel, 19.0, 1.1, -11.5);
  const cafe = planeAt(L, 4, 1, sign('COFFEE', 'bar', 4, 1), W - 0.05, 3.2, -10, -Math.PI / 2); cafe.castShadow = false;
  for (const z of [-12, -10, -8]) { const st = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.18, 0.75, 16), M.dark); st.position.set(17.7, 0.38, z); L.group.add(st); L.collision.addCircle(17.7, z, 0.25, 0.8); }
  sofa(L, M.fabric2, -15, -12, Math.PI / 2, 2.6); sofa(L, M.fabric2, -11.6, -12, -Math.PI / 2, 2.6);
  // columns
  for (const [x, z] of [[-8, 9.5], [8, 9.5], [-8, 2.6], [8, 2.6]]) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, H, 24), M.stone); c.position.set(x, H / 2, z); c.castShadow = c.receiveShadow = true; L.group.add(c);
    L.collision.addCircle(x, z, 0.5, H);
  }
  L.group.add(makeTrees(plants, 77));

  // outside the glass: the real campus is shown (see main.js, campus view)

  // lights
  for (const [x, y, z, i] of [[-10, 6.8, 6, 65], [10, 6.8, 6, 65], [0, 2.9, -10, 26], [0, 6.8, -9, 40]]) {
    const l = new THREE.PointLight(0xffe6c4, i, 34, 1.4); l.position.set(x, y, z); L.group.add(l);
  }
  L.update = (dt, playerPos) => {
    wings.rotation.y += dt * 0.5;
    for (const f of flaps) {
      const near = Math.abs(playerPos.x - f.cx) < 1.5 && Math.abs(playerPos.z + 2.6) < 2.6;
      const target = near ? f.s * 1.45 : 0;
      f.pivot.rotation.y += (target - f.pivot.rotation.y) * Math.min(1, dt * 6);
    }
  };
  return L;
}

// =====================================================================
//  Office floor (shared by floors 1..N, at OFFICE_Y)
// =====================================================================
function carpetTexture() {
  const r = TX.rng(51);
  const t = TX.canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#3b4250'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) { g.fillStyle = r() < 0.5 ? '#434b5a' : '#333946'; g.fillRect(r() * w, r() * h, 1.5, 1.5); }
    g.fillStyle = 'rgba(0,0,0,0.18)'; for (let i = 0; i < w; i += 64) { g.fillRect(i, 0, 1, h); g.fillRect(0, i, w, 1); }
  });
  t.repeat.set(10, 8);
  return t;
}
function officeCeilingTexture() {
  const t = TX.canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#e9e7e2'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#c9c6bf'; for (let i = 0; i < w; i += 64) { g.fillRect(i, 0, 2, h); g.fillRect(0, i, w, 2); }
    g.fillStyle = '#ffffff'; g.fillRect(8, 8, 112, 48); g.fillRect(136, 136, 112, 48);
  });
  t.repeat.set(8, 6);
  return t;
}

function buildOffice(M) {
  const L = level('Office floor', OFFICE_Y);
  const H = 3.2, plants = [];
  const ceilTex = officeCeilingTexture();
  planeAt(L, 2 * W, 2 * D, new THREE.MeshStandardMaterial({ map: carpetTexture(), roughness: 1 }), 0, 0, 0, 0, { rx: -Math.PI / 2 });
  planeAt(L, 2 * W, 2 * D, new THREE.MeshStandardMaterial({ map: ceilTex, emissive: 0xffffff, emissiveMap: ceilTex, emissiveIntensity: 0.45, roughness: 0.9 }), 0, H, 0, 0, { rx: Math.PI / 2 }).castShadow = false;
  L.collision.addCameraBox(-W, OFFICE_Y + H, -D, W, OFFICE_Y + H + 0.5, D);
  // perimeter glazing with mullions and slab edges (view of the skyline)
  for (const [w, x, z, ry] of [[2 * W, 0, D, 0], [2 * W, 0, -D, 0], [2 * D, W, 0, Math.PI / 2], [2 * D, -W, 0, Math.PI / 2]]) {
    planeAt(L, w, H, M.glass, x, H / 2, z, ry);
  }
  for (let x = -W; x <= W + 0.01; x += 1.5) for (const z of [-D, D]) boxAt(L, 0.07, H, 0.16, M.dark, x, 0, z, { cast: false });
  for (let z = -D; z <= D + 0.01; z += 1.5) for (const x of [-W, W]) boxAt(L, 0.16, H, 0.07, M.dark, x, 0, z, { cast: false });
  for (const [w, d, x, z] of [[2 * W + 0.4, 0.4, 0, D + 0.2], [2 * W + 0.4, 0.4, 0, -D - 0.2], [0.4, 2 * D, W + 0.2, 0], [0.4, 2 * D, -W - 0.2, 0]]) {
    boxAt(L, w, 0.5, d, M.dark, x, -0.5, z, { cast: false });
    L.collision.addBoxCentered(x, z, w, d, OFFICE_Y + 10);
  }
  // core
  for (const s of [-1, 1]) {
    boxAt(L, 0.3, H, 12, M.white, s * 9.15, 0, -10, { collide: true });
    boxAt(L, 3, H, 0.3, M.white, s * 7.5, 0, -4.15, { collide: true });
  }
  L.collision.addCameraBox(-6, OFFICE_Y + 2.9, -16, 6, OFFICE_Y + 3.4, -4);
  const levelTex = TX.canvasTexture(1024, 256, () => {}, { repeat: false });
  const levelSign = planeAt(L, 2.8, 0.7, new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xffffff, emissiveMap: levelTex, emissiveIntensity: 1.1 }), -7.5, 1.9, -3.99);
  levelSign.castShadow = false;
  const drawLevel = (n) => {
    const c = levelTex.image, g = c.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#3fb950'; g.font = 'bold 120px ui-monospace, monospace'; g.textBaseline = 'middle'; g.fillText('</>', 30, 120);
    g.fillStyle = '#fff'; g.font = '800 130px system-ui'; g.fillText(`LEVEL ${floorLabel(n)}`, 300, 110);
    g.fillStyle = '#aab'; g.font = '40px system-ui'; g.fillText('DEV LIFE Engineering', 306, 205);
    levelTex.needsUpdate = true;
  };
  boxAt(L, 2.6, 0.9, 0.04, M.screen, 7.5, 1.4, -3.98, { cast: false });

  // open-plan desks (usable)
  for (const z of [4, 10]) for (const x of [-15.2, -13.4, -11.6, 11.6, 13.4, 15.2]) {
    addDesk({ parent: L.group, collision: L.collision, seats: L.seats, x, z, y: OFFICE_Y, yaw: 0 });
    addDesk({ parent: L.group, collision: L.collision, seats: L.seats, x, z: z + 1.05, y: OFFICE_Y, yaw: Math.PI });
    boxAt(L, 1.4, 0.4, 0.04, M.fabric, x, 0.79, z + 0.52, { cast: false }); // desk divider
  }
  // centre lounge + whiteboard
  sofa(L, M.fabric, 0, 9, Math.PI, 2.4); sofa(L, M.fabric2, -2.6, 6.6, Math.PI / 2, 1.8); sofa(L, M.fabric2, 2.6, 6.6, -Math.PI / 2, 1.8);
  boxAt(L, 1.6, 0.4, 0.8, M.wood, 0, 0, 6.6, { collide: true, top: OFFICE_Y + 0.5 });
  boxAt(L, 3.2, 1.4, 0.06, M.white, 0, 0.8, 13.5, { collide: true });
  // meeting room (west, beside the core)
  for (const [w, d, x, z] of [[11, 0.06, -14.5, -4], [0.06, 12, -9.3, -10]]) boxAt(L, w, H, d, M.glass, x, 0, z, { cast: false });
  L.collision.addBox(-20, -4.05, -12, -3.95, OFFICE_Y + H);   // leaves a doorway at x -12..-9.3
  const mt = new THREE.Mesh(new RoundedBoxGeometry(4.4, 0.07, 1.7, 3, 0.03), M.wood); mt.position.set(-14.6, OFFICE_Y + 0.75, -10); mt.castShadow = true; L.group.add(mt);
  L.collision.addBoxCentered(-14.6, -10, 4.4, 1.7, OFFICE_Y + 0.8);
  for (let k = 0; k < 6; k++) { const c = boxAt(L, 0.5, 0.9, 0.5, M.dark, -16.2 + (k % 3) * 1.6, 0, k < 3 ? -11.3 : -8.7); c.castShadow = true; }
  boxAt(L, 3.4, 1.9, 0.05, M.screen, -14.6, 0.9, -15.8, { cast: false });
  // kitchen (east, beside the core)
  boxAt(L, 0.9, 0.95, 9, M.white, 19.4, 0, -10, { collide: true });
  boxAt(L, 0.7, 2, 0.8, M.steel, 19.4, 0, -15, { collide: true });
  boxAt(L, 1.2, 0.95, 4, M.wood, 14.5, 0, -10, { collide: true });
  boxAt(L, 1.4, 0.05, 4.4, M.white, 14.5, 0.95, -10);
  for (const z of [-11.4, -10, -8.6]) { const st = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.17, 0.7, 14), M.dark); st.position.set(13.3, OFFICE_Y + 0.35, z); L.group.add(st); L.collision.addCircle(13.3, z, 0.23, OFFICE_Y + 0.8); }
  // columns + plants
  for (const [x, z] of [[-8.5, 2], [8.5, 2], [-8.5, 13], [8.5, 13]]) {
    const c = boxAt(L, 0.6, H, 0.6, M.white, x, 0, z, { collide: true });
    c.castShadow = true;
  }
  for (const [x, z] of [[-19, 15], [19, 15], [-19, 1], [19, 1], [-5, 14.6], [5, 14.6], [-10.5, -1.5], [10.5, -1.5]]) plants.push(planter(L, M, x, z, 0.5));
  L.group.add(makeTrees(plants.map((p) => ({ ...p, s: 0.32 })), 79));
  // lights
  for (const [x, z, i] of [[-12, 6, 55], [12, 6, 55], [0, -9, 40]]) {
    const l = new THREE.PointLight(0xfff1dc, i, 28, 1.4); l.position.set(x, OFFICE_Y + 2.9, z); L.group.add(l);
  }

  // distant city beyond the campus (the campus itself is drawn around the floor, see main.js)
  const sky = new THREE.Group(); sky.name = 'Skyline';
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2).translate(0, -0.5, 0), new THREE.MeshStandardMaterial({ map: (() => { const t = TX.grassTexture(9); t.repeat.set(500, 500); return t; })(), color: 0x8a9a7a, roughness: 1 }));
  sky.add(ground);
  const office = TX.officeTextures(23);
  const bMat = new THREE.MeshStandardMaterial({ color: 0x8d9aa6, map: office.map, emissive: 0xffffff, emissiveMap: office.emissive, emissiveIntensity: 0.03, metalness: 0.6, roughness: 0.15 });
  const r = TX.rng(61);
  for (let i = 0; i < 90; i++) {
    const a = r() * Math.PI * 2, dist = 400 + r() * 500, w = 18 + r() * 34, d = 16 + r() * 30, h = 15 + Math.pow(r(), 1.6) * 170;
    const g = new THREE.BoxGeometry(w, h, d);
    const p = g.attributes.position, uv = g.attributes.uv, n = g.attributes.normal;
    for (let k = 0; k < p.count; k++) uv.setXY(k, ((Math.abs(n.getX(k)) > 0.5 ? p.getZ(k) : p.getX(k)) + 50) / 1.5, (p.getY(k) + h / 2) / 4);
    const m = new THREE.Mesh(g, bMat); m.position.set(Math.cos(a) * dist, h / 2, Math.sin(a) * dist); sky.add(m);
  }
  L.group.add(sky);
  L.setFloor = (n) => { drawLevel(n); sky.position.y = OFFICE_Y - floorHeight(n); };
  L.setFloor(12);
  L.update = () => {};
  return L;
}

export function buildInterior(scene) {
  const M = shared();
  const lobby = buildLobby(M), office = buildOffice(M);
  scene.add(lobby.group, office.group);
  return { lobby, office };
}
