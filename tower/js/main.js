// =====================================================================
//  DEV LIFE Tech Tower — exterior viewer
//  Physical sky + environment reflections, day/dusk/night, bloom for the
//  lights, orbit controls and camera presets. Everything runs locally.
// =====================================================================
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { setAnisotropy } from './textures.js';
import { buildTower } from './tower.js';
import { buildSite } from './site.js';

// ---------------- renderer / scene ----------------
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false; // static scene: re-render shadows only when the light changes
document.getElementById('view').appendChild(renderer.domElement);
setAnisotropy(Math.min(8, renderer.capabilities.getMaxAnisotropy()));

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xc8d8e6, 350, 1500);
const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.5, 6000);

// ---------------- sky + environment ----------------
const sky = new Sky(); sky.scale.setScalar(10000); scene.add(sky);
const envSky = new Sky(); envSky.scale.setScalar(10000);
const envScene = new THREE.Scene(); envScene.add(envSky);
const pmrem = new THREE.PMREMGenerator(renderer);
let envRT = null;

const stars = (() => {
  const n = 2500, p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const u = Math.random(), v = Math.random() * 0.9 + 0.1;
    const th = u * Math.PI * 2, ph = Math.acos(v);
    p.set([Math.sin(ph) * Math.cos(th) * 4000, Math.cos(ph) * 4000, Math.sin(ph) * Math.sin(th) * 4000], i * 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const m = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.85 }));
  m.visible = false; scene.add(m);
  return m;
})();

const hemi = new THREE.HemisphereLight(0xcfe6ff, 0x6b6a5a, 0.8);
const sun = new THREE.DirectionalLight(0xfff4e5, 3.2);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -170, right: 170, top: 230, bottom: -60, near: 10, far: 1200 });
sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.06;
sun.target.position.set(0, 60, 0);
scene.add(hemi, sun, sun.target);

// ---------------- content ----------------
const T = { start: performance.now() };
const tower = buildTower(); T.tower = performance.now();
const site = buildSite(); T.site = performance.now();
scene.add(tower.group, site.group);
document.getElementById('spec-height').textContent = `${Math.round(tower.height)} m to spire tip`;
document.getElementById('spec-floors').textContent = `${tower.floors} levels (incl. lobby, podium, plant)`;

// ---------------- post-processing ----------------
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.15, 0.45, 0.92);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// ---------------- lighting modes ----------------
const MODES = {
  day: { elev: 38, azim: 145, sun: 0xfff2e0, sunI: 3.4, sky: 0xcfe6ff, ground: 0x6b6a5a, hemiI: 0.8, exposure: 0.42, fog: 0xb9cde0, turbidity: 2.2, rayleigh: 2.6, bloom: 0.12, threshold: 0.95, stars: false },
  dusk: { elev: 3.5, azim: 250, sun: 0xffa45c, sunI: 2.3, sky: 0x8d8fb8, ground: 0x3a3030, hemiI: 0.55, exposure: 0.45, fog: 0x9d8b8d, turbidity: 9, rayleigh: 3, bloom: 0.4, threshold: 0.9, stars: false },
  night: { elev: -7, azim: 250, light: [38, 70], sun: 0x9fb6ff, sunI: 0.35, sky: 0x1b2540, ground: 0x0a0a10, hemiI: 0.35, exposure: 0.8, fog: 0x0a0f1c, turbidity: 2, rayleigh: 0.6, bloom: 0.6, threshold: 0.9, stars: true },
};
const dir = (elev, azim) => new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - elev), THREE.MathUtils.degToRad(azim));
let currentMode = 'day';

function setMode(name) {
  const m = MODES[name]; currentMode = name;
  const sunDir = dir(m.elev, m.azim);
  for (const s of [sky, envSky]) {
    const u = s.material.uniforms;
    u.turbidity.value = m.turbidity; u.rayleigh.value = m.rayleigh;
    u.mieCoefficient.value = 0.003; u.mieDirectionalG.value = 0.85;
    u.sunPosition.value.copy(sunDir);
  }
  if (envRT) envRT.dispose();
  envRT = pmrem.fromScene(envScene);
  scene.environment = envRT.texture;
  scene.environmentIntensity = name === 'night' ? 0.25 : 1;
  const lightDir = m.light ? dir(m.light[0], m.light[1]) : sunDir;
  sun.position.copy(lightDir).multiplyScalar(500).add(sun.target.position);
  sun.color.setHex(m.sun); sun.intensity = m.sunI;
  hemi.color.setHex(m.sky); hemi.groundColor.setHex(m.ground); hemi.intensity = m.hemiI;
  renderer.toneMappingExposure = m.exposure;
  scene.fog.color.setHex(m.fog);
  stars.visible = m.stars;
  bloom.strength = m.bloom; bloom.threshold = m.threshold;
  tower.setMode(name); site.setMode(name);
  renderer.shadowMap.needsUpdate = true;
  document.querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === name)));
}

// ---------------- camera, controls, presets ----------------
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true; controls.dampingFactor = 0.06;
controls.minDistance = 12; controls.maxDistance = 1100;
controls.maxPolarAngle = Math.PI * 0.495;
controls.autoRotateSpeed = 0.5;

const VIEWS = {
  hero: { pos: [190, 55, 270], target: [-20, 92, 0] },
  street: { pos: [-78, 1.7, 112], target: [0, 48, 0] },
  lobby: { pos: [-20, 2.2, 62], target: [0, 6, 24] },
  garden: { pos: [44, 104, 46], target: [0, 99, 0] },
  crown: { pos: [70, 196, 82], target: [0, 176, 0] },
  aerial: { pos: [300, 300, 300], target: [0, 50, 0] },
};
let tween = null;
function setView(name, instant = false) {
  const v = VIEWS[name];
  const to = { pos: new THREE.Vector3(...v.pos), target: new THREE.Vector3(...v.target) };
  if (instant) { camera.position.copy(to.pos); controls.target.copy(to.target); controls.update(); return; }
  tween = { t: 0, from: { pos: camera.position.clone(), target: controls.target.clone() }, to };
}

// ---------------- UI ----------------
document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));
const rotateBtn = document.getElementById('rotate');
rotateBtn.addEventListener('click', () => {
  controls.autoRotate = !controls.autoRotate;
  rotateBtn.setAttribute('aria-pressed', String(controls.autoRotate));
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight); composer.setSize(window.innerWidth, window.innerHeight);
});

// ---------------- loop ----------------
const clock = new THREE.Clock();
let elapsed = 0, fpsN = 0, fpsT = 0;
function update(dt) {
  elapsed += dt;
  if (tween) {
    tween.t = Math.min(1, tween.t + dt / 1.6);
    const e = tween.t < 0.5 ? 4 * tween.t ** 3 : 1 - (-2 * tween.t + 2) ** 3 / 2;
    camera.position.lerpVectors(tween.from.pos, tween.to.pos, e);
    controls.target.lerpVectors(tween.from.target, tween.to.target, e);
    if (tween.t >= 1) tween = null;
  }
  controls.update();
  for (const d of tower.doors) d.rotation.y += dt * 0.6;
  const on = (elapsed % 1.6) < 0.45;
  for (const a of tower.aviation) a.material.emissiveIntensity = on ? (currentMode === 'day' ? 3 : 6) : 0.15;
  site.update(elapsed);
}
function frame() {
  const dt = Math.min(clock.getDelta(), 0.1);
  update(dt);
  composer.render();
  fpsN++; fpsT += dt;
  if (fpsT > 0.5) { document.getElementById('fps').textContent = `${Math.round(fpsN / fpsT)} FPS`; fpsN = 0; fpsT = 0; }
}

setMode('day'); T.mode = performance.now();
setView('hero', true);
renderer.compile(scene, camera); T.compile = performance.now();
document.getElementById('loading').classList.add('hidden');
renderer.setAnimationLoop(frame);

// Handle for automated checks / DevTools.
window.towerView = {
  setMode, setView, renderer, camera, controls, scene, tower,
  pause() { renderer.setAnimationLoop(null); },
  /** Advance time and render one frame (deterministic screenshots). */
  render(dt = 1 / 60, steps = 1) { for (let i = 0; i < steps; i++) update(dt); composer.render(); },
  timings: T,
  ready: true,
};
