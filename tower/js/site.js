// =====================================================================
//  The tower's site: plaza, landscaping, roads, drop-off, context city.
//  Main entrance faces +Z. Ground level y = 0.
// =====================================================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as TX from './textures.js';
import { makeTrees, makeLamps, makeBollards, makeBenches, makeCars, makePeople } from './props.js';

function slab(minX, minZ, maxX, maxZ, top, mat, uv = 1, depth = 0.2) {
  const g = new THREE.BoxGeometry(maxX - minX, depth, maxZ - minZ);
  g.translate((minX + maxX) / 2, top - depth / 2, (minZ + maxZ) / 2);
  const p = g.attributes.position, t = g.attributes.uv;
  for (let i = 0; i < p.count; i++) t.setXY(i, p.getX(i) / uv, p.getZ(i) / uv);
  const m = new THREE.Mesh(g, mat); m.receiveShadow = true;
  return m;
}

export function buildSite(rngSeed = 2) {
  const r = TX.rng(rngSeed);
  const group = new THREE.Group(); group.name = 'Site';
  const mat = {
    grass: new THREE.MeshStandardMaterial({ map: TX.grassTexture(), roughness: 1 }),
    paving: new THREE.MeshStandardMaterial({ map: TX.pavingTexture(), roughness: 0.8 }),
    asphalt: new THREE.MeshStandardMaterial({ map: TX.asphaltTexture(), roughness: 0.95 }),
    curb: new THREE.MeshStandardMaterial({ color: 0xb9b6ae, roughness: 0.85 }),
    marking: new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    yellow: new THREE.MeshStandardMaterial({ color: 0xe8c547, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    water: new THREE.MeshPhysicalMaterial({ color: 0x1d3c4a, roughness: 0.04, metalness: 0.3, clearcoat: 1, envMapIntensity: 1.4 }),
    metal: new THREE.MeshStandardMaterial({ color: 0xcdb68c, metalness: 0.9, roughness: 0.25 }),
    steel: new THREE.MeshStandardMaterial({ color: 0xb8bec5, metalness: 0.9, roughness: 0.25 }),
  };
  mat.grass.map.repeat.set(200, 200);

  // ---------------- ground layers (distinct heights: no z-fighting) ----------------
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600).rotateX(-Math.PI / 2), mat.grass);
  ground.receiveShadow = true; group.add(ground);
  group.add(slab(-70, -50, 70, 64, 0.06, mat.paving, 4));                 // plaza
  // roads: south (along x) and east (along z), with sidewalks
  group.add(slab(-800, 76, 800, 90, 0.03, mat.asphalt, 10));
  group.add(slab(96, -800, 110, 76, 0.03, mat.asphalt, 10));
  group.add(slab(96, 90, 110, 800, 0.03, mat.asphalt, 10));
  for (const [a, b, c, d] of [[-800, 70, 96, 76], [110, 70, 800, 76], [-800, 90, 96, 96], [110, 90, 800, 96], [90, -800, 96, 70], [110, -800, 116, 70], [90, 96, 96, 800], [110, 96, 116, 800]]) {
    group.add(slab(a, b, c, d, 0.12, mat.curb, 2));
  }
  // drop-off loop in front of the entrance
  group.add(slab(-30, 40, 30, 48, 0.07, mat.asphalt, 10));
  group.add(slab(-30, 48, -22, 76, 0.07, mat.asphalt, 10));
  group.add(slab(22, 48, 30, 76, 0.07, mat.asphalt, 10));
  // markings
  const marks = [];
  for (let x = -800; x < 800; x += 9) if (x < 90 || x > 116) marks.push(new THREE.BoxGeometry(4.5, 0.01, 0.18).translate(x + 2.25, 0.035, 83));
  for (let z = -800; z < 800; z += 9) if (z < 70 || z > 96) marks.push(new THREE.BoxGeometry(0.18, 0.01, 4.5).translate(103, 0.035, z + 2.25));
  for (let k = -5; k <= 5; k++) marks.push(new THREE.BoxGeometry(0.6, 0.01, 12).translate(k * 1.3, 0.036, 83)); // crosswalk
  for (let k = -5; k <= 5; k++) marks.push(new THREE.BoxGeometry(12, 0.01, 0.6).translate(103, 0.036, 60 + k * 1.3));
  const markMesh = new THREE.Mesh(mergeGeometries(marks), mat.marking); markMesh.receiveShadow = true; group.add(markMesh);
  const yl = new THREE.Mesh(new THREE.BoxGeometry(56, 0.01, 0.15).translate(0, 0.075, 44), mat.yellow); group.add(yl);

  // ---------------- reflecting pool + sculpture ----------------
  const rim = new THREE.Mesh(new THREE.BoxGeometry(26, 0.5, 11), mat.curb); rim.position.set(-38, 0.3, 46); rim.castShadow = rim.receiveShadow = true; group.add(rim);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(25, 10).rotateX(-Math.PI / 2), mat.water); water.position.set(-38, 0.52, 46); group.add(water);
  const sculpt = new THREE.Group();
  for (let k = 0; k < 7; k++) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(2.2 - k * 0.15, 0.9, 2.2 - k * 0.15), k % 2 ? mat.steel : mat.metal);
    b.position.y = 0.6 + k * 0.92; b.rotation.y = k * 0.28; b.castShadow = b.receiveShadow = true; sculpt.add(b);
  }
  sculpt.position.set(42, 0.06, 46); group.add(sculpt);

  // ---------------- flags ----------------
  const flags = [];
  const flagColors = [0x2f81f7, 0x3fb950, 0xf0f3f6];
  for (let k = 0; k < 3; k++) {
    const x = -8 + k * 8, z = 58;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 12, 10), mat.steel); pole.position.set(x, 6, z); pole.castShadow = true; group.add(pole);
    const geo = new THREE.PlaneGeometry(3, 1.8, 12, 4).translate(1.5, 0, 0);
    const flag = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: flagColors[k], roughness: 0.8, side: THREE.DoubleSide }));
    flag.position.set(x + 0.05, 11, z); flag.castShadow = true; flag.userData.base = geo.attributes.position.array.slice(); flag.userData.phase = k;
    group.add(flag); flags.push(flag);
  }

  // ---------------- landscaping ----------------
  const trees = [];
  for (let x = -260; x <= 260; x += 12) { if (Math.abs(x - 103) > 14) { trees.push({ x, z: 73, s: 0.95 + r() * 0.2 }); trees.push({ x, z: 93, s: 0.95 + r() * 0.2 }); } }
  for (let z = -260; z <= 260; z += 12) { if (Math.abs(z - 83) > 14) { trees.push({ x: 93, z, s: 0.95 + r() * 0.2 }); trees.push({ x: 113, z, s: 0.95 + r() * 0.2 }); } }
  for (let x = -64; x <= 64; x += 9) trees.push({ x, z: -46, s: 1.0 });
  for (let z = -40; z <= 30; z += 9) { trees.push({ x: -66, z, s: 1.0 }); trees.push({ x: 66, z, s: 1.0 }); }
  for (let i = 0; i < 70; i++) { const x = -90 - r() * 120, z = -120 + r() * 180; trees.push({ x, z, s: 0.8 + r() * 0.6 }); } // park to the west
  group.add(makeTrees(trees, 5));

  const lampSpots = [];
  for (let x = -250; x <= 250; x += 24) if (Math.abs(x - 103) > 16) lampSpots.push({ x, z: 71.5, r: -Math.PI / 2 }, { x, z: 94.5, r: Math.PI / 2 });
  for (let z = -250; z <= 250; z += 24) if (Math.abs(z - 83) > 16) lampSpots.push({ x: 91.5, z, r: 0 }, { x: 114.5, z, r: Math.PI });
  for (const x of [-60, -40, 40, 60]) lampSpots.push({ x, z: 60, r: -Math.PI / 2 });
  const lamps = makeLamps(lampSpots); group.add(lamps.group);

  const bollards = [];
  for (let x = -68; x <= 68; x += 3) if (Math.abs(x) > 31) bollards.push({ x, z: 66 });
  group.add(makeBollards(bollards));
  group.add(makeBenches([[-38, 54, Math.PI], [-46, 54, Math.PI], [-30, 54, Math.PI], [40, 54, Math.PI], [52, 40, -Math.PI / 2]].map(([x, z, rr]) => ({ x, y: 0.06, z, r: rr }))));

  const carSpots = [
    { x: -12, z: 44, r: Math.PI / 2, color: 0xf2c230 }, { x: 0, z: 44, r: Math.PI / 2, color: 0x16181b }, { x: 12, z: 44, r: Math.PI / 2, color: 0xe8e8e8 },
    { x: -120, z: 80, r: Math.PI / 2 }, { x: -60, z: 86, r: -Math.PI / 2 }, { x: 40, z: 80, r: Math.PI / 2 }, { x: 160, z: 86, r: -Math.PI / 2 },
    { x: 100, z: -60, r: 0 }, { x: 106, z: 20, r: Math.PI }, { x: 100, z: 160, r: 0 },
  ];
  const cars = makeCars(carSpots.map((c) => ({ ...c, y: c.z > 39 && c.z < 49 ? 0.07 : 0.03 }))); group.add(cars.group);

  const people = [];
  for (let i = 0; i < 46; i++) people.push({ x: -55 + r() * 110, z: 31 + r() * 30 });
  for (let i = 0; i < 12; i++) people.push({ x: -20 + r() * 40, z: 12 + r() * 12 }); // in the lobby
  group.add(makePeople(people));

  // ---------------- context city (simple massing, faded by fog) ----------------
  const office = TX.officeTextures(17);
  const ctxMat = new THREE.MeshStandardMaterial({ color: 0x8796a3, map: office.map, emissive: 0xffffff, emissiveMap: office.emissive, emissiveIntensity: 0.02, metalness: 0.6, roughness: 0.15 });
  const ctxStone = new THREE.MeshStandardMaterial({ color: 0xb9b1a3, map: office.map, emissive: 0xffffff, emissiveMap: office.emissive, emissiveIntensity: 0.02, roughness: 0.7 });
  const ctx = [];
  for (let i = 0; i < 46; i++) {
    const a = r() * Math.PI * 2, d = 230 + r() * 380;
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (z > 60 && z < 110) continue;
    const w = 24 + r() * 30, dd = 20 + r() * 26, h = 20 + Math.pow(r(), 2) * 120;
    const g = new THREE.BoxGeometry(w, h, dd);
    const p = g.attributes.position, uv = g.attributes.uv, n = g.attributes.normal;
    for (let k = 0; k < p.count; k++) {
      const horiz = Math.abs(n.getX(k)) > 0.5 ? p.getZ(k) : p.getX(k);
      uv.setXY(k, (horiz + 50) / 1.5, (p.getY(k) + h / 2) / 4);
    }
    g.translate(x, h / 2, z);
    ctx.push({ g, stone: r() < 0.3 });
  }
  const glassCtx = mergeGeometries(ctx.filter((c) => !c.stone).map((c) => c.g));
  const stoneCtx = mergeGeometries(ctx.filter((c) => c.stone).map((c) => c.g));
  for (const [g, m] of [[glassCtx, ctxMat], [stoneCtx, ctxStone]]) { const mesh = new THREE.Mesh(g, m); mesh.castShadow = mesh.receiveShadow = true; group.add(mesh); }

  return {
    group, flags,
    setMode(mode) {
      const k = { day: 0, dusk: 0.6, night: 1 }[mode];
      lamps.headMaterial.emissiveIntensity = 0.2 + k * 4;
      cars.headMaterial.emissiveIntensity = 0.2 + k * 3;
      ctxMat.emissiveIntensity = ctxStone.emissiveIntensity = 0.02 + k * 0.8;
    },
    update(t) {
      for (const f of flags) {
        const p = f.geometry.attributes.position, b = f.userData.base;
        for (let i = 0; i < p.count; i++) {
          const x = b[i * 3];
          p.setZ(i, Math.sin(x * 1.8 - t * 4 + f.userData.phase) * 0.18 * (x / 3));
        }
        p.needsUpdate = true; f.geometry.computeVertexNormals();
      }
    },
  };
}
