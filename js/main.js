// =====================================================================
//  DEV LIFE — Prototype 0.2
//  Entry point: renderer, scene, lighting, loading flow and game loop.
// =====================================================================
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CONFIG } from './config.js';
import { Input } from './input.js';
import { CollisionWorld } from './collision.js';
import { buildWorld, buildSky } from './world.js';
import { loadCharacter, CharacterAnimator } from './character.js';
import { createDeskClips } from './deskwork.js';
import { FaceController } from './face.js';
import { Wardrobe } from './wardrobe.js';
import { Player } from './player.js';
import { ThirdPersonCamera } from './camera.js';
import { UI } from './ui.js';
import { buildInterior, OFFICE_Y, floorHeight } from './interior.js';
import { LiftBank, floorLabel, floorFromLabel, CORE } from './lifts.js';
import { npcClips, NPC_SOUND } from './npc.js';
import { Crowd } from './crowd.js';
import { StoryUI } from './dialogue.js';
import { Story } from './story.js';
import { spawnMen, spawnWomen } from './people.js';
import { audio, FootSteps } from './audio.js';
import { RECEPTION_LINE, RECEPTION_VOICE } from './lines.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

window.__devlifeBooted = true; // all modules linked (see the boot guard in index.html)

// ---------------------------------------------------------------------
//  Renderer & scene
// ---------------------------------------------------------------------
const container = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, CONFIG.render.maxPixelRatio));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(CONFIG.camera.fov, window.innerWidth / window.innerHeight, 0.1, 1000);

// Soft image-based lighting so skin, denim and glass read as real materials.
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.45;
pmrem.dispose();

const sky = buildSky(scene);

const hemi = new THREE.HemisphereLight(0xcfe6ff, 0x5a6b45, 0.9);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xfff2dc, 2.6);
const SUN_OUTDOOR = new THREE.Vector3(-30, 45, 22);
const SUN_INDOOR = new THREE.Vector3(3, 30, 5);   // overhead "key" light indoors (ceilings don't cast shadows)
let SUN_OFFSET = SUN_OUTDOOR;
sun.castShadow = true;
sun.shadow.mapSize.set(CONFIG.render.shadowMapSize, CONFIG.render.shadowMapSize);
{
  const r = CONFIG.render.shadowRange, sc = sun.shadow.camera;
  sc.left = -r; sc.right = r; sc.top = r; sc.bottom = -r; sc.near = 1; sc.far = 140;
}
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);

// ---------------------------------------------------------------------
//  World
// ---------------------------------------------------------------------
const collision = new CollisionWorld();
const world = buildWorld(scene, renderer, collision);

// Tower interior (reception + office floors) and the lift bank shared by them.
const interior = buildInterior(scene);
const lifts = new LiftBank(38);
lifts.group.visible = false;
scene.add(lifts.group);
lifts.addColliders(interior.lobby);
lifts.addColliders(interior.office);
const campus = { name: 'Campus', groups: world.groups, collision, seats: world.seats, actions: world.actions, indoor: false, floorY: 0 };

// The campus seen from inside the tower: in the reception and on the office
// floors the campus is still drawn, moved so the interior sits where it is
// in the tower: the lobby's front glass on the tower's lobby glass line
// (tower z 26.4), an office floor centred in the shaft at that floor's real
// height. The tower's own podium interior / the whole tower is hidden there.
const campusView = new THREE.Group(); campusView.name = 'Campus view'; campusView.matrixAutoUpdate = false;
scene.add(campusView);
for (const g of world.groups) campusView.add(g);
const TOWER_INV = world.tower.group.matrix.clone().invert();
const LOBBY_VIEW = new THREE.Matrix4().multiplyMatrices(world.tower.group.matrix, new THREE.Matrix4().makeTranslation(0, 0, 26.4 - 16)).invert()
  .premultiply(new THREE.Matrix4().makeTranslation(0, -0.06, 0)); // ground just under the lobby floor
const officeView = (n) => new THREE.Matrix4().makeTranslation(0, OFFICE_Y - floorHeight(n), 0).multiply(TOWER_INV);

const levels = { campus, lobby: interior.lobby, office: interior.office };
let level = campus, floor = null;
// ?nonpc: no people (tests); ?nostory: people but no milestone
const PARAMS = new URLSearchParams(location.search);
const NPCS = !PARAMS.has('nonpc'), STORY = NPCS && !PARAMS.has('nostory');
let receptionist = null, crowd = null, story = null, storyUI = null;
const frustum = new THREE.Frustum(), _pv = new THREE.Matrix4();
const crowdCtx = { player: null, playerHead: new THREE.Vector3(), frustum, camera, isPlayerSeat: (s) => story?.isPlayerSeat(s) };

const input = new Input();
UI.init();
const camRig = new ThirdPersonCamera(camera, renderer.domElement, collision);
camRig.onLockChange = (locked) => UI.setPointerLocked(locked);
input.onKey('KeyC', () => { if (UI.keypadOpen) return; const open = UI.toggleCredits(); camRig.enabled = !open; input.enabled = !open; });
input.onKey('Escape', () => { if (UI.keypadOpen) return; UI.toggleCredits(false); setCustomizer(false); camRig.enabled = true; input.enabled = true; });

// Customize panel: camera swings round to show him from the front.
let savedView = null;
function setCustomizer(open) {
  if (!wardrobe || !player) return;
  const wasOpen = !document.getElementById('customize').classList.contains('hidden');
  if (open === wasOpen) return;
  if (open) UI.markSelected(wardrobe.look); // reflect looks applied from code / saved state
  UI.toggleCustomizer(open);
  input.enabled = !open;
  camRig.allowLock = !open; // drag still orbits; clicks must reach the panel
  camRig.freeLook = !open;  // don't spin the view while using the panel
  if (open) {
    savedView = { yaw: camRig.yaw, pitch: camRig.pitch, distance: camRig.distance };
    camRig.yaw = player.yaw + 0.35; camRig.pitch = 0.12; camRig.distance = 2.9;
  } else if (savedView) {
    Object.assign(camRig, savedView);
  }
}
// Sound starts on the first click / key press (browser autoplay rules). M mutes.
for (const ev of ['pointerdown', 'keydown']) window.addEventListener(ev, () => audio.unlock(), { capture: true });
input.onKey('KeyM', () => { if (UI.keypadOpen) return; const m = audio.toggleMute(); UI.toast(m ? '🔇 Sound off (M)' : '🔊 Sound on (M)', 1500); UI.setSound?.(!m); });
// keypad beeps (the keypad itself swallows key events, so listen first)
window.addEventListener('keydown', (e) => { if (UI.keypadOpen && /^(Digit\d|Numpad\d|Enter|NumpadEnter|Backspace|KeyG)$/.test(e.code)) audio.beep(e.code.includes('Enter') ? 880 : 1180); }, true);
document.getElementById('kp-keys').addEventListener('click', (e) => { if (e.target.closest('button')) audio.beep(); });
input.onKey('KeyV', () => {
  if (UI.keypadOpen) return;
  const mode = camRig.setMode();
  UI.setCameraMode(mode);
  UI.toast(mode === 'free' ? 'Camera: free look (stays where you turn it) · V = follow' : 'Camera: follow (swings behind you as you walk) · V = free look', 2200);
});
// Hide the cursor and capture the mouse as soon as he starts moving.
const MOVE_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
window.addEventListener('keydown', (e) => { if (player && !UI.keypadOpen && MOVE_KEYS.has(e.code)) camRig.lock(); });
input.onKey('KeyK', () => !UI.keypadOpen && setCustomizer(document.getElementById('customize').classList.contains('hidden')));
document.getElementById('customize-btn').addEventListener('click', () => setCustomizer(true));
document.getElementById('customize-close').addEventListener('click', () => setCustomizer(false));
document.getElementById('credits-close').addEventListener('click', () => { camRig.enabled = true; });
// The interaction prompt is also a button (click = E).
UI.onPromptClick(() => {
  if (!player || player.locked) return;
  if (player.mode === 'seat') input.pressed.add('KeyE'); else player.interact();
});

let player = null, women = null, womenReady = null;
let face = null;
let wardrobe = null;
const camTarget = new THREE.Vector3();

// Shadow box follows the player, snapped to shadow-map texels to stop shimmering.
const texel = (CONFIG.render.shadowRange * 2) / CONFIG.render.shadowMapSize;
function updateSun(center) {
  const x = Math.round(center.x / texel) * texel;
  const z = Math.round(center.z / texel) * texel;
  sun.target.position.set(x, center.y, z);
  sun.position.set(x + SUN_OFFSET.x, center.y + SUN_OFFSET.y, z + SUN_OFFSET.z);
}

// ---------------------------------------------------------------------
//  Levels: campus <-> tower lobby <-> office floors
// ---------------------------------------------------------------------
function setLevel(L, floorNumber = null) {
  for (const lv of Object.values(levels)) {
    const vis = lv === L || (lv === campus && L.indoor);   // the campus is also seen from inside the tower
    if (lv.groups) lv.groups.forEach((g) => { g.visible = vis; }); else lv.group.visible = vis;
  }
  const inLobby = L === interior.lobby, inOffice = L === interior.office;
  for (const o of world.tower.interiorParts) o.visible = !inLobby;
  world.tower.group.visible = !inOffice;
  if (inLobby) campusView.matrix.copy(LOBBY_VIEW);
  else if (inOffice) campusView.matrix.copy(officeView(floorNumber));
  else campusView.matrix.identity();
  campusView.matrixWorldNeedsUpdate = true;
  level = L; floor = floorNumber;
  player.collision = L.collision; player.seats = L.seats; player.actions = L.actions;
  camRig.collision = L.collision;
  lifts.group.visible = !!L.indoor;
  if (L.indoor) lifts.attach(L, floorNumber);
  // lighting: sunlit campus vs warm, evenly lit interior
  SUN_OFFSET = L.indoor ? SUN_INDOOR : SUN_OUTDOOR;
  audio.setAmbience(L === campus ? 'campus' : L === interior.lobby ? 'lobby' : 'office');
  sun.intensity = L.indoor ? 1.1 : 2.6;
  hemi.color.setHex(L.indoor ? 0xfff0dc : 0xcfe6ff);
  hemi.groundColor.setHex(L.indoor ? 0x7a6a58 : 0x5a6b45);
  hemi.intensity = L.indoor ? 0.75 : 0.9;
  scene.fog.near = L === interior.office ? 160 : 70;
  scene.fog.far = L === interior.office ? 1400 : 260;
}

/** White flash while the scene changes underneath. */
async function transition(fn) {
  player.setLocked(true);
  await UI.flash(async () => { fn(); camRig.placeBehind(player.position, player.yaw); camRig.update(0.016, player.position); });
  player.setLocked(false);
}

function onAction(a) {
  switch (a.id) {
    case 'enter-tower':
      transition(() => { setLevel(interior.lobby, 0); player.spawn(interior.lobby.spawn.position, interior.lobby.spawn.yaw); });
      UI.toast('DEV LIFE Tower · Reception', 2600);
      break;
    case 'exit-tower':
      transition(() => { setLevel(campus); player.spawn(world.towerExit.position, world.towerExit.yaw); });
      break;
    case 'npc-talk':
      crowd.chat(a.npc, player);
      break;
    case 'hr-talk':
      story?.talk();
      break;
    case 'reception':
      receptionist?.talk(4);
      UI.toast(`Reception: “${RECEPTION_LINE}”`, 5200);
      if (receptionist) audio.speak(RECEPTION_VOICE, RECEPTION_LINE, { pos: receptionist.root.getWorldPosition(new THREE.Vector3()) });
      break;
    case 'call-lift':
      UI.toast(lifts.call(a.lift), 2200);
      break;
    case 'lift-panel':
      openLiftPanel(a.lift);
      break;
    case 'lift-board':
      openBoard();
      break;
  }
}

/** Lift actions: call buttons at the doors (upper floors) and the number panel inside each car. */
function addLiftActions(L, { callButtons }) {
  for (const l of lifts.lifts) {
    if (callButtons) L.actions.push({
      id: 'call-lift', lift: l, pos: new THREE.Vector3(l.side * 5.35, L.floorY, l.z + l.side * 0.45), radius: 1.1,
      get label() { return l.stage === 'open' ? `Close lift ${l.id}` : l.stage === 'called' ? `Lift ${l.id} is coming…` : `Call lift ${l.id}`; },
      enabled: () => !lifts.inCar(l, player.position),
    });
    const c = lifts.carPoint(l);
    L.actions.push({
      id: 'lift-panel', lift: l, pos: new THREE.Vector3(c.x, L.floorY, c.z), radius: 1.4, label: `Lift ${l.id} · choose floor`,
      enabled: () => l.stage === 'open' && l.dest == null && lifts.inCar(l, player.position),
    });
  }
}
addLiftActions(interior.lobby, { callButtons: false });   // the ground floor uses the destination board
addLiftActions(interior.office, { callButtons: true });

/** Number panel inside a lift car: any floor, G included. */
function openLiftPanel(l) {
  input.enabled = false;
  const maxLabel = Number(floorLabel(lifts.maxFloor));
  UI.openKeypad({
    title: `Lift ${l.id}`, current: floorLabel(floor), maxLabel, hint: `You are on ${floor === 0 ? 'the ground floor' : `floor ${floorLabel(floor)}`}. Choose G, 1–12 or 14–${maxLabel}.`,
    submit(n) {
      if (n === 13) return { error: 'There is no floor 13: after 12 comes 14.' };
      const to = floorFromLabel(n);
      if (to == null || n > maxLabel) return { error: `Choose G, 1–12 or 14–${maxLabel}.` };
      if (to === floor) return { error: `You are already on ${to === 0 ? 'the ground floor' : `floor ${n}`}.` };
      if (l.stage !== 'open' || !lifts.inCar(l, player.position)) return { error: 'Step into the lift first.' };
      lifts.choose(l, to);
      return { ok: `${to > floor ? '▲ Going up' : '▼ Going down'} to ${floorLabel(to)}`, display: floorLabel(to) };
    },
    close() { input.enabled = true; },
  });
}

/** Ground floor destination board: type a floor, get a lift. */
function openBoard() {
  input.enabled = false;
  const maxLabel = Number(floorLabel(lifts.maxFloor));
  UI.openKeypad({
    title: 'Destination board', current: floorLabel(floor), maxLabel,
    submit(n) {
      if (n === 13) return { error: 'There is no floor 13: after 12 comes 14.' };
      const to = floorFromLabel(n);
      if (to == null || n > maxLabel) return { error: `Choose 1–12 or 14–${maxLabel}.` };
      if (to === floor) return { error: 'You are already on the ground floor.' };
      const l = lifts.request(to);
      if (!l) return { error: 'All lifts are busy, try again.' };
      const left = l.side < 0;
      return { ok: `Floor ${floorLabel(to)} → go to lift ${l.id} (${left ? 'left' : 'right'} side) ${left ? '←' : '→'}`, display: l.id, hold: 2600 };
    },
    close() { input.enabled = true; },
  });
}

lifts.callbacks = {
  onPickup: (l) => UI.toast(`Lift ${l.id} is here: step in`, 3000),
  onDepart: () => { UI.closeKeypad(); },   // he can still walk around inside the closed car while it rides
  onArrive: (l) => {
    const to = l.dest, target = to === 0 ? interior.lobby : interior.office;
    if (target === interior.office) interior.office.setFloor(to);
    const dy = target.floorY - level.floorY;
    setLevel(target, to);
    player.root.position.y += dy;
    camRig.pivot.y += dy; camera.position.y += dy;
  },
  onDoorsOpen: (l, rode) => {
    if (!rode) return;
    UI.toast(floor === 0 ? 'Ground floor · Reception' : `Floor ${floorLabel(floor)} · DEV LIFE Engineering`, 2600);
  },
};

// ---------------------------------------------------------------------
//  Loading
// ---------------------------------------------------------------------
async function start() {
  UI.setProgress(0);
  try {
    const { scene: model, clips, extra } = await loadCharacter(CONFIG.character.url, (f) => UI.setProgress(f));
    let desk = null;
    UI.setLoadingText('Preparing campus…');
    const animator = new CharacterAnimator(model, clips);
    // No free desk-work clips exist for this rig: generate them from the seated pose.
    if (clips.sitIdle) {
      try {
        desk = createDeskClips(model, clips.sitIdle);
        animator.add('typing', desk.typing);
        animator.add('deskRead', desk.read);
        animator.add('deskThink', desk.think);
        animator.add('deskGlance', desk.glance);
        animator.add('sitStill', desk.still);
      } catch (e) { console.warn('Desk animations unavailable:', e.message); }
    }
    const npcSource = cloneSkinned(model); // pristine copy for NPCs, before any wardrobe parts
    face = new FaceController(model);
    player = new Player(model, animator, collision, input, world.seats);
    player.actions = world.actions;
    player.onAction = onAction;
    player.spawn(world.spawn.position, world.spawn.yaw);
    scene.add(player.root);
    // Customisation: restore the saved look (parts load lazily). Optional:
    // if the wardrobe files are missing the default character is used.
    wardrobe = new Wardrobe(model, face);
    try {
      const options = await wardrobe.init();
      UI.setLoadingText('Getting dressed…');
      await wardrobe.apply(wardrobe.saved() || {}, { persist: false });
      UI.buildCustomizer(options, wardrobe.look, (slot, id) => wardrobe.set(slot, id), () => wardrobe.reset());
    } catch (e) {
      console.warn('Customisation unavailable:', e.message);
      document.getElementById('customize-btn').classList.add('hidden');
      wardrobe = null;
    }
    // people: crowd per level, the cast, and the first milestone
    UI.setLoadingText('Filling the offices…');
    storyUI = new StoryUI();
    crowd = new Crowd({ ui: storyUI, toast: (t, ms) => UI.toast(t, ms) });
    crowd.register(campus, { bounds: { minX: -40, maxX: 38, minZ: -46, maxZ: 40, cell: 0.5 } });
    crowd.register(interior.lobby, { bounds: { minX: -20, maxX: 20, minZ: -16, maxZ: 16 } });
    crowd.register(interior.office, { bounds: { minX: -20, maxX: 20, minZ: -16, maxZ: 16 } });
    if (NPCS) {
      const cast = spawnMen({ crowd, world, interior, campus, source: npcSource, clips: npcClips(clips, extra, desk), wardrobe });
      receptionist = cast.receptionist;
    }
    story = new Story({ scene, ui: storyUI, toast: (t, ms) => UI.toast(t, ms), crowd, world, interior, lifts, input,
      getPlayer: () => player, getLevel: () => level, getFloor: () => floor, camera, enabled: STORY });
    if (NPCS) womenReady = spawnWomen({ crowd, world, interior, campus, onHR: (hr) => story.attachHR(hr) }).then((w) => { women = w; return w; });
    camRig.placeBehind(player.position, player.yaw);
    updateSun(player.position);
    // Compile shaders up front so the first frames don't hitch.
    renderer.compile(scene, camera);
    UI.setCameraMode(camRig.mode);
    UI.setSound(!audio.muted);
    UI.showGame();
  } catch (err) {
    console.error(err);
    UI.showError(err.message, () => {
      document.getElementById('error').classList.add('hidden');
      document.getElementById('loading').classList.remove('hidden');
      start();
    });
  }
}

// ---------------------------------------------------------------------
//  Sound: what the feet are on, footsteps, typing, lifts
// ---------------------------------------------------------------------
let playerFeet = null, nextKey = 0;
const liftWas = new Map(), _lp = new THREE.Vector3();
function surfaceAt(pos, L = level) {
  if (L.indoor && lifts.carAt(pos)) return 'metal';
  if (L === interior.lobby) return 'stone';
  if (L === interior.office) return 'carpet';
  for (const s of collision.surfaces) if (pos.x >= s.minX && pos.x <= s.maxX && pos.z >= s.minZ && pos.z <= s.maxZ) return s.top > 0.03 ? 'paving' : 'road';
  return 'grass';
}
NPC_SOUND.surfaceAt = surfaceAt;

function soundFrame(dt) {
  if (!playerFeet) { playerFeet = new FootSteps(player.root); player.onLand = (k) => audio.land(surfaceAt(player.position), k); }
  audio.setListener(camera);
  audio.update(dt);
  const walking = (player.mode === 'move' && player.grounded && player.horizontalSpeed > 0.3) || (player.mode === 'seat' && player.seatPhase === 'align');
  player.root.updateMatrixWorld(true);
  const hits = playerFeet.update(player.position.y);
  if (walking) for (let i = 0; i < hits; i++) audio.step(surfaceAt(player.position), { run: player.horizontalSpeed > 3.5 });
  // typing at a desk
  if (player.mode === 'seat' && player.seatPhase === 'seated' && player.workActivity === 'typing') {
    if ((nextKey -= dt) <= 0) { audio.key(null, 1, Math.random() < 0.08); nextKey = Math.random() < 0.06 ? 0.5 + Math.random() * 0.6 : 0.06 + Math.random() * 0.12; }
  }
  // lifts: chime when one opens for you, door motors, hum while riding
  if (level.indoor) {
    for (const l of lifts.lifts) {
      const was = liftWas.get(l) || {};
      _lp.set(l.side * CORE.x, level.floorY + 1.4, l.z);
      if (was.target !== undefined && was.target !== l.doorTarget) audio.door(_lp);
      if (was.stage !== undefined && was.stage !== 'open' && l.stage === 'open') audio.ding(_lp);
      liftWas.set(l, { target: l.doorTarget, stage: l.stage });
    }
    const car = lifts.carAt(player.position);
    audio.rideHum(!!car && car.moving && car.stage === 'riding');
  } else audio.rideHum(false);
}

// ---------------------------------------------------------------------
//  Game loop
// ---------------------------------------------------------------------
const clock = new THREE.Clock();
let fpsFrames = 0, fpsTime = 0;

function step(dt) {
  if (player) {
    player.update(dt, camRig.yaw);
    player.animator.update(dt);
    player.applyCallPose(dt);
    soundFrame(dt);
    face.update(dt, { ...player.faceContext(), lookTarget: camera.position });
    const pivotHeight = player.cameraTarget(camTarget);
    if (player.mode === 'move') camRig.follow(dt, player.yaw, player.horizontalSpeed);
    camRig.update(dt, camTarget, pivotHeight);
    updateSun(player.position);
    UI.setState(player.state, player.horizontalSpeed);
    UI.setPrompt(player.locked ? null : player.mode === 'seat' && player.seatPhase === 'seated' ? 'Stand up'
      : player.nearbyInteraction ? player.nearbyInteraction.label : null);
    if (level.indoor) {
      lifts.update(dt, player.position);
      level.update?.(dt, player.position);
      const car = lifts.carAt(player.position);
      UI.setRide(car ? { id: car.id, floor: floorLabel(Math.round(car.floor)), dir: lifts.direction(car) } : null);
    } else {
      for (const w of world.tower.doors) w.rotation.y += dt * 0.6;
    }
    if (crowd) {
      camera.updateMatrixWorld();
      frustum.setFromProjectionMatrix(_pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      crowdCtx.player = player;
      crowdCtx.playerHead.set(camTarget.x, player.position.y + 1.65, camTarget.z);
      crowd.update(dt, level, crowdCtx, level === interior.lobby ? [campus] : []);
      story.update(dt);
    }
  }
  sky.position.copy(camera.position);
}

function frame() {
  // Clamp dt so a background tab / breakpoint doesn't teleport the player.
  const dt = Math.min(clock.getDelta(), 1 / 20);
  step(dt);
  renderer.render(scene, camera);

  fpsFrames++; fpsTime += dt;
  if (fpsTime >= 0.5) { UI.setFps(Math.round(fpsFrames / fpsTime)); fpsFrames = 0; fpsTime = 0; }
}
renderer.setAnimationLoop(frame);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// Read-only handle for debugging in DevTools and for the automated tests.
Object.defineProperty(window, 'devlife', {
  value: {
    get player() { return player; }, get face() { return face; }, get wardrobe() { return wardrobe; }, setCustomizer, world,
    levels, lifts, floorLabel, interior, setLevel, onAction, ui: UI, get level() { return level; }, get floor() { return floor; }, get receptionist() { return receptionist; }, get crowd() { return crowd; }, get story() { return story; }, get women() { return women; }, get womenReady() { return womenReady; }, audio, surfaceAt: (p) => surfaceAt(p), camera: camRig, collision, scene, renderer, THREE,
    // Deterministic stepping for automated tests: pause the real-time loop and
    // advance the simulation by exact time steps.
    pause() { renderer.setAnimationLoop(null); },
    resume() { clock.getDelta(); renderer.setAnimationLoop(frame); },
    step(dt, frames = 1, render = false) { for (let i = 0; i < frames; i++) step(dt); if (render) renderer.render(scene, camera); },
  },
});

start();
