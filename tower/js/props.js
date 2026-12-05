// =====================================================================
//  Shared instanced props: trees, lamps, bollards, benches, cars, people.
// =====================================================================
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { rng } from './textures.js';

const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sv = new THREE.Vector3(), pv = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

function inst(geo, mat, n, shadow = true) {
  const m = new THREE.InstancedMesh(geo, mat, n);
  m.castShadow = shadow; m.receiveShadow = true;
  return m;
}

/** spots: [{x, y, z, s}] -> Group with trunks + three foliage blobs per tree. */
export function makeTrees(spots, seed = 1) {
  const r = rng(seed);
  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.28, 3.4, 8).translate(0, 1.7, 0);
  const leaf = mergeVertices(new THREE.IcosahedronGeometry(1, 3).deleteAttribute('normal').deleteAttribute('uv'));
  const p = leaf.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const k = 1 + (Math.sin(p.getX(i) * 6.3) + Math.cos(p.getZ(i) * 5.1 + p.getY(i) * 4.7)) * 0.08;
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
  }
  leaf.computeVertexNormals();
  const trunks = inst(trunkGeo, new THREE.MeshStandardMaterial({ color: 0x5b4431, roughness: 1 }), spots.length);
  const leaves = inst(leaf, new THREE.MeshStandardMaterial({ roughness: 0.85 }), spots.length * 3);
  const col = new THREE.Color();
  spots.forEach((t, i) => {
    q.setFromAxisAngle(UP, r() * Math.PI * 2);
    m4.compose(pv.set(t.x, t.y ?? 0, t.z), q, sv.setScalar(t.s ?? 1));
    trunks.setMatrixAt(i, m4);
    const base = new THREE.Color().setHSL(0.25 + r() * 0.07, 0.42 + r() * 0.15, 0.25 + r() * 0.08);
    [[0, 3.9, 0, 1.9], [0.8, 4.8, 0.3, 1.35], [-0.6, 5.0, -0.5, 1.25]].forEach(([bx, by, bz, bs], k) => {
      pv.set(bx, by, bz).multiplyScalar(t.s ?? 1).applyQuaternion(q).add(new THREE.Vector3(t.x, t.y ?? 0, t.z));
      m4.compose(pv, q, sv.set(bs, bs * 0.85, bs).multiplyScalar(t.s ?? 1));
      leaves.setMatrixAt(i * 3 + k, m4);
      leaves.setColorAt(i * 3 + k, col.copy(base).offsetHSL(0, 0, (k - 1) * 0.03));
    });
  });
  const g = new THREE.Group(); g.add(trunks, leaves);
  return g;
}

/** Street lamps; returns { group, headMaterial } so the heads can glow at night. */
export function makeLamps(spots) {
  const pole = mergeGeometries([
    new THREE.CylinderGeometry(0.08, 0.12, 6, 10).translate(0, 3, 0),
    new THREE.BoxGeometry(1.4, 0.1, 0.14).translate(0.6, 6, 0),
  ]);
  const head = new THREE.BoxGeometry(0.7, 0.12, 0.3).translate(1.1, 5.92, 0);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x30353b, metalness: 0.7, roughness: 0.4 });
  const headMaterial = new THREE.MeshStandardMaterial({ color: 0xfff6e0, emissive: 0xffe2b0, emissiveIntensity: 0.2 });
  const poles = inst(pole, poleMat, spots.length), heads = inst(head, headMaterial, spots.length, false);
  spots.forEach((s, i) => { m4.makeRotationY(s.r ?? 0).setPosition(s.x, 0, s.z); poles.setMatrixAt(i, m4); heads.setMatrixAt(i, m4); });
  const group = new THREE.Group(); group.add(poles, heads);
  return { group, headMaterial };
}

export function makeBollards(spots) {
  const geo = new THREE.CylinderGeometry(0.12, 0.12, 0.9, 12).translate(0, 0.45, 0);
  const m = inst(geo, new THREE.MeshStandardMaterial({ color: 0x9aa1a8, metalness: 0.85, roughness: 0.3 }), spots.length);
  spots.forEach((s, i) => { m4.makeTranslation(s.x, 0, s.z); m.setMatrixAt(i, m4); });
  return m;
}

export function makeBenches(spots) {
  const wood = mergeGeometries([new THREE.BoxGeometry(2, 0.08, 0.5).translate(0, 0.46, 0), new THREE.BoxGeometry(2, 0.4, 0.06).translate(0, 0.78, -0.23)]);
  const legs = mergeGeometries([-0.85, 0.85].flatMap((x) => [new THREE.BoxGeometry(0.08, 0.46, 0.46).translate(x, 0.23, 0)]));
  const a = inst(wood, new THREE.MeshStandardMaterial({ color: 0x9c6c43, roughness: 0.7 }), spots.length);
  const b = inst(legs, new THREE.MeshStandardMaterial({ color: 0x2f3338, metalness: 0.6, roughness: 0.4 }), spots.length);
  spots.forEach((s, i) => { m4.makeRotationY(s.r ?? 0).setPosition(s.x, s.y ?? 0, s.z); a.setMatrixAt(i, m4); b.setMatrixAt(i, m4); });
  const g = new THREE.Group(); g.add(a, b);
  return g;
}

/** Simple but well-proportioned cars (rounded body, glass house, wheels). */
export function makeCars(spots, seed = 4) {
  const r = rng(seed);
  const body = new RoundedBoxGeometry(1.85, 0.7, 4.5, 3, 0.18).translate(0, 0.72, 0);
  const cabin = new RoundedBoxGeometry(1.62, 0.6, 2.4, 3, 0.2).translate(0, 1.32, -0.25);
  const wheel = new THREE.CylinderGeometry(0.36, 0.36, 0.26, 18).rotateZ(Math.PI / 2);
  const lights = new THREE.BoxGeometry(1.5, 0.12, 0.05).translate(0, 0.82, 2.26);
  const bodies = inst(body, new THREE.MeshPhysicalMaterial({ roughness: 0.3, metalness: 0.5, clearcoat: 1, clearcoatRoughness: 0.08 }), spots.length);
  const cabins = inst(cabin, new THREE.MeshPhysicalMaterial({ color: 0x1b2530, roughness: 0.05, metalness: 0.6 }), spots.length);
  const wheels = inst(wheel, new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.9 }), spots.length * 4);
  const headMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff3d0, emissiveIntensity: 0.2 });
  const heads = inst(lights, headMaterial, spots.length, false);
  const palette = [0xe8e8e8, 0x16181b, 0x9c1f1f, 0x274b7a, 0x6a6f76, 0xf2c230, 0x2d5a3c];
  const col = new THREE.Color(), w4 = new THREE.Matrix4();
  spots.forEach((s, i) => {
    m4.makeRotationY(s.r ?? 0).setPosition(s.x, s.y ?? 0, s.z);
    bodies.setMatrixAt(i, m4); cabins.setMatrixAt(i, m4); heads.setMatrixAt(i, m4);
    bodies.setColorAt(i, col.setHex(s.color ?? palette[(r() * palette.length) | 0]));
    [[-0.86, 1.45], [0.86, 1.45], [-0.86, -1.45], [0.86, -1.45]].forEach(([wx, wz], k) => {
      w4.makeTranslation(wx, 0.36, wz).premultiply(m4); wheels.setMatrixAt(i * 4 + k, w4);
    });
  });
  const group = new THREE.Group(); group.add(bodies, cabins, wheels, heads);
  return { group, headMaterial };
}

/** Simple people for scale: legs, torso and arms (clothes) + head and hands (skin). */
export function makePeople(spots, seed = 12) {
  const r = rng(seed);
  const leg = (x) => new THREE.CapsuleGeometry(0.075, 0.72, 3, 8).translate(x, 0.44, 0);
  const arm = (x) => new THREE.CapsuleGeometry(0.06, 0.55, 3, 8).rotateZ(x > 0 ? -0.08 : 0.08).translate(x, 1.12, 0);
  const clothes = mergeGeometries([
    leg(-0.1), leg(0.1),
    new THREE.CapsuleGeometry(0.17, 0.42, 4, 10).scale(1, 1, 0.65).translate(0, 1.18, 0),
    arm(-0.25), arm(0.25),
  ]);
  const skin = mergeGeometries([
    new THREE.SphereGeometry(0.11, 14, 12).scale(0.9, 1.1, 1).translate(0, 1.66, 0.01),
    new THREE.SphereGeometry(0.05, 8, 6).translate(-0.27, 0.8, 0),
    new THREE.SphereGeometry(0.05, 8, 6).translate(0.27, 0.8, 0),
  ]);
  const bodies = inst(clothes, new THREE.MeshStandardMaterial({ roughness: 0.85 }), spots.length);
  const heads = inst(skin, new THREE.MeshStandardMaterial({ roughness: 0.6 }), spots.length);
  const outfits = [0x2b3f5c, 0x1d1f24, 0x6b7785, 0x7a2a33, 0xd9d4c8, 0x34573f, 0x48505c], skins = [0xe8c4a8, 0xc9976c, 0x8a5a3c, 0x6f4a35];
  const col = new THREE.Color();
  spots.forEach((s, i) => {
    m4.makeRotationY(r() * 6.28).setPosition(s.x, s.y ?? 0.06, s.z);
    bodies.setMatrixAt(i, m4); heads.setMatrixAt(i, m4);
    bodies.setColorAt(i, col.setHex(outfits[(r() * outfits.length) | 0]));
    heads.setColorAt(i, col.setHex(skins[(r() * skins.length) | 0]));
  });
  const g = new THREE.Group(); g.add(bodies, heads);
  return g;
}
