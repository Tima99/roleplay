// Retargeting check, self-contained (uses only the shipped GLB).
// Builds a "foreign" rig from the character: same motion, but every bone
// gets a random local axis convention (as a skeleton from another tool
// would have). Copying its clips by bone name breaks the pose; retargeting
// them with js/retarget.js must reproduce the original motion.
import { boot } from './helpers.mjs';

const { browser, page, logs } = await boot();
const out = [];
const check = (n, ok, d) => out.push(`${ok ? 'PASS' : 'FAIL'}  ${n}  ${d ?? ''}`);

const result = await page.evaluate(async () => {
  const THREE = window.devlife.THREE;
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const { MeshoptDecoder } = await import('three/addons/libs/meshopt_decoder.module.js');
  const { retargetClip } = await import('/js/retarget.js');
  const L = new GLTFLoader(); L.setMeshoptDecoder(MeshoptDecoder);
  const url = './public/models/dev-engineer.glb';
  const [A, S] = await Promise.all([L.loadAsync(url), L.loadAsync(url)]);
  const bonesOf = (root) => { const m = {}; root.traverse((o) => { if (o.isBone) m[o.name] = o; }); return m; };

  // ---- scramble S's axis conventions (pose-preserving) ----
  let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const bS = bonesOf(S.scene), off = {}, id = new THREE.Quaternion();
  for (const n in bS) off[n] = new THREE.Quaternion().setFromEuler(new THREE.Euler((rnd() - 0.5) * 2.5, (rnd() - 0.5) * 2.5, (rnd() - 0.5) * 2.5));
  const O = (b) => (b && b.isBone ? off[b.name] : id);
  for (const n in bS) { const b = bS[n]; const pi = O(b.parent).clone().invert(); b.quaternion.copy(pi.clone().multiply(b.quaternion).multiply(off[n])); b.position.applyQuaternion(pi); }
  const seen = new Set();
  S.scene.traverse((m) => { if (m.isSkinnedMesh) m.skeleton.bones.forEach((b, i) => { const inv = m.skeleton.boneInverses[i]; if (seen.has(inv)) return; seen.add(inv); inv.copy(inv.clone().invert().multiply(new THREE.Matrix4().makeRotationFromQuaternion(off[b.name])).invert()); }); });
  const foreign = S.animations.map((c) => { const k = c.clone(); for (const t of k.tracks) { const [bn, prop] = t.name.split('.'); const b = bS[bn]; if (!b) continue; const pi = O(b.parent).clone().invert();
    if (prop === 'quaternion') { const q = new THREE.Quaternion(); for (let i = 0; i < t.values.length; i += 4) pi.clone().multiply(q.fromArray(t.values, i)).multiply(off[bn]).toArray(t.values, i); }
    if (prop === 'position') { const v = new THREE.Vector3(); for (let i = 0; i < t.values.length; i += 3) v.fromArray(t.values, i).applyQuaternion(pi).toArray(t.values, i); } } return k; });

  // ---- compare world-space bone directions on the target character ----
  const bA = bonesOf(A.scene);
  const pairs = Object.values(bA).filter((b) => b.children.some((c) => c.isBone) && !/Eye|Jaw|HeadTop|Phone|Weapon/.test(b.name)).map((b) => [b, b.children.find((c) => c.isBone)]);
  const sample = (clip) => {
    const mixer = new THREE.AnimationMixer(A.scene); const a = mixer.clipAction(clip); a.play(); const r = [];
    for (let i = 0; i < 30; i++) { a.time = (i / 30) * clip.duration; mixer.update(0); A.scene.updateMatrixWorld(true);
      r.push({ d: pairs.map(([p, c]) => c.getWorldPosition(new THREE.Vector3()).sub(p.getWorldPosition(new THREE.Vector3())).normalize()), h: bA.Hips.getWorldPosition(new THREE.Vector3()) }); }
    mixer.stopAllAction(); mixer.uncacheRoot(A.scene); return r;
  };
  const err = (ref, test) => { let s = 0, n = 0, mx = 0, hip = 0; ref.forEach((f, i) => { f.d.forEach((d, j) => { const a = THREE.MathUtils.radToDeg(d.angleTo(test[i].d[j])); s += a; n++; mx = Math.max(mx, a); }); hip = Math.max(hip, f.h.distanceTo(test[i].h)); }); return { mean: +(s / n).toFixed(2), max: +mx.toFixed(1), hipCm: +(hip * 100).toFixed(1) }; };
  const res = {};
  for (const name of ['Walk', 'Run', 'Sit idle (chair)', 'Talk with gestures']) {
    const native = A.animations.find((c) => c.name === name), src = foreign.find((c) => c.name === name);
    const ref = sample(native);
    res[name] = { naive: err(ref, sample(src)), retargeted: err(ref, sample(retargetClip(S.scene, src, A.scene))) };
  }
  return res;
});

for (const [name, r] of Object.entries(result)) {
  check(`retarget ${name}: matches native motion`, r.retargeted.mean < 0.5 && r.retargeted.max < 3 && r.retargeted.hipCm < 1, `retargeted mean ${r.retargeted.mean}° max ${r.retargeted.max}° hips ${r.retargeted.hipCm} cm`);
  check(`retarget ${name}: naive name-copy is broken (test is meaningful)`, r.naive.mean > 20, `naive mean ${r.naive.mean}° max ${r.naive.max}°`);
}
check('no console errors', logs.length === 0, logs.join(' | '));
console.log(out.join('\n'));
process.exitCode = out.some((r) => r.startsWith('FAIL')) ? 1 : 0;
await browser.close();
