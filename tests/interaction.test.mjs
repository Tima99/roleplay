// Sitting, desk work (typing), talking, waving, phone, face and body language.
// Deterministic: the real-time loop is paused and the game is stepped at 60 Hz.
import { boot, OUT } from './helpers.mjs';

const { browser, page, logs } = await boot();
const out = [];
const check = (n, ok, d) => out.push(`${ok ? 'PASS' : 'FAIL'}  ${n}  ${d ?? ''}`);

await page.evaluate(() => {
  const d = window.devlife; d.pause();
  window.T = d.THREE;
  window.bone = (name) => { let b; d.player.root.traverse((o) => { if (o.isBone && o.name === name) b = o; }); return b; };
  window.wpos = (name) => window.bone(name).getWorldPosition(new T.Vector3());
  window.morph = (name) => { const f = d.face; const i = f.dict[name]; return f.meshes[0].morphTargetInfluences[i]; };
  window.place = (x, z, yaw, camYaw) => { d.player.spawn(new T.Vector3(x, 0.05, z), yaw); d.camera.yaw = camYaw; d.camera.initialized = false; };
  window.snap = () => { const p = d.player; return { s: p.state, mode: p.mode, phase: p.seatPhase, x: +p.position.x.toFixed(3), y: +p.position.y.toFixed(3), z: +p.position.z.toFixed(3), prompt: p.nearbySeat?.label ?? null }; };
});
const step = (sec, render = false) => page.evaluate(([sec, render]) => window.devlife.step(1 / 60, Math.round(sec * 60), render), [sec, render]);
const snap = () => page.evaluate(() => window.snap());
const shot = async (file, cam) => {
  await page.evaluate((cam) => {
    const d = window.devlife;
    if (cam) { d.camera.yaw = cam.yaw; d.camera.pitch = cam.pitch; d.camera.distance = cam.dist; }
    d.step(1 / 60, cam ? 40 : 1, true);
  }, cam);
  await page.screenshot({ path: OUT + file });
};

// ---------------- Bench ----------------
await page.evaluate(() => window.place(0.4, -8.7, Math.PI, 0)); // bench at (0,-10) faces +Z
await step(0.2);
let s = await snap();
check('bench: prompt appears in range', s.prompt === 'Sit on bench', `prompt=${s.prompt}`);
await page.keyboard.press('e');
await step(3.2);
s = await snap();
const hips = await page.evaluate(() => { const h = wpos('Hips'); return { x: +h.x.toFixed(2), y: +h.y.toFixed(2), z: +h.z.toFixed(2) }; });
check('bench: sits down (Sitting, seated)', s.s === 'Sitting' && s.phase === 'seated', `state=${s.s} phase=${s.phase}`);
check('bench: hips end up over the seat', Math.abs(hips.z - -10) < 0.12 && Math.abs(hips.x) < 0.1 && hips.y > 0.55 && hips.y < 0.75, JSON.stringify(hips));
const benchStill = await page.evaluate(() => {
  const d = window.devlife, a = d.player.animator; let still = 0, shift = 0, n = 0;
  for (let i = 0; i < 60 * 60; i++) { d.step(1 / 60); if (i % 6 === 0) { n++; if (a.current === 'sitStill') still++; else if (a.current === 'sitIdle') shift++; } }
  return { stillPct: Math.round((still / n) * 100), shiftPct: Math.round((shift / n) * 100) };
});
check('bench: mostly sits still, shifts only now and then', benchStill.stillPct >= 70 && benchStill.shiftPct > 0, `still ${benchStill.stillPct}% · shifting ${benchStill.shiftPct}% of a minute`);
await shot('bench-sit.png', { yaw: 0.6, pitch: 0.15, dist: 3.2 });
const standSpot = { x: 0, z: -10 + 0.58 };
await page.keyboard.press('e');
await step(2.6);
s = await snap();
check('bench: stands up -> Idle at the standing spot', s.s === 'Idle' && s.mode === 'move' && Math.hypot(s.x - standSpot.x, s.z - standSpot.z) < 0.05, JSON.stringify(s));
await step(0.5);
const s2 = await snap();
check('bench: no collision pop after standing', Math.hypot(s2.x - s.x, s2.z - s.z) < 0.03, `moved ${Math.hypot(s2.x - s.x, s2.z - s.z).toFixed(3)} m`);

// ---------------- Desk / typing ----------------
await page.evaluate(() => window.place(11, 2.4, 0, 0)); // desk at (11,1); user faces -Z
await step(0.2);
s = await snap();
check('desk: prompt appears', s.prompt === 'Work on laptop', `prompt=${s.prompt}`);
await page.keyboard.press('e');
await step(4.5);
s = await snap();
const typing = await page.evaluate(() => {
  // laptop keys: world z 1.11-1.21 (root -0.33..-0.23), top at y 0.859
  const tips = ['LeftHandMiddle3', 'RightHandMiddle3', 'LeftHandIndex3', 'RightHandIndex3'].map((n) => wpos(n));
  return { state: window.devlife.player.state, act: window.devlife.player.workActivity, w: +window.devlife.player.animator.weightOf('typing').toFixed(2),
    tips: tips.map((p) => [+p.y.toFixed(3), +p.z.toFixed(3)]) };
});
check('desk: Working, starts with the typing clip at full weight', typing.state === 'Working' && typing.act === 'typing' && typing.w > 0.99, JSON.stringify({ s: typing.state, act: typing.act, w: typing.w }));
check('desk: fingertips over the keyboard, not past it onto the hinge', typing.tips.every(([y, z]) => z > 1.06 && z < 1.26 && y > 0.83 && y < 0.92), `[y,z] ${JSON.stringify(typing.tips)}`);
const fingers = await page.evaluate(() => {
  const b = bone('RightHandIndex1'); const q0 = b.quaternion.clone(); let maxA = 0;
  for (let i = 0; i < 90; i++) { window.devlife.step(1 / 60); maxA = Math.max(maxA, b.quaternion.angleTo(q0)); }
  return +maxA.toFixed(2);
});
check('desk: fingers move while typing', fingers > 0.15, `index finger max rotation change ${fingers} rad`);
const focused = await page.evaluate(() => morph('browDownLeft'));
check('desk: focused expression (brows slightly down, not saturated)', focused > 0.08 && focused < 0.4, `browDownLeft=${focused.toFixed(2)}`);
const eyes = await page.evaluate(() => {
  let lid = 0, n = 0;
  for (let i = 0; i < 240; i++) { window.devlife.step(1 / 60); const b = morph('eyeBlinkLeft'); if (b < 0.5) { lid += b; n++; } }
  // eye gaze relative to the head: how far down do the eyes look?
  const head = bone('Head'), eye = bone('LeftEye');
  const fwd = new T.Vector3(0, 1, 0).applyQuaternion(eye.getWorldQuaternion(new T.Quaternion())).applyQuaternion(head.getWorldQuaternion(new T.Quaternion()).invert());
  return { lid: +(lid / n).toFixed(2), wide: +morph('eyeWideLeft').toFixed(2), squint: +morph('eyeSquintLeft').toFixed(2), gazeDownDeg: +(-Math.asin(fwd.y) * 57.3).toFixed(1) };
});
check('desk: eyes open while typing (lids up, no squint, gaze not buried under the lid)', eyes.lid < 0.25 && eyes.squint < 0.05 && eyes.gazeDownDeg < 10, JSON.stringify(eyes));
await shot('desk-typing.png', { yaw: -0.9, pitch: 0.2, dist: 2.6 });
await shot('desk-typing-front.png', { yaw: Math.PI + 0.5, pitch: 0.15, dist: 2.4 });
// every desk activity: hands stay above the laptop/desk (real skinned vertices);
// thinking keeps the hands where they were and tilts the head up
const desk = await page.evaluate(async () => {
  const { surfaceHeight } = await import('/js/deskwork.js');
  const d = window.devlife, p = d.player, root = p.root;
  let skin; root.traverse((o) => { if (o.isSkinnedMesh && o.visible && o.material.name === 'Skin') skin = o; });
  const si = skin.geometry.attributes.skinIndex, sw = skin.geometry.attributes.skinWeight, sb = skin.skeleton.bones, hand = [];
  for (let v = 0; v < si.count; v++) { let best = 0, bi = 0; for (let c = 0; c < 4; c++) { const w = sw.getComponent(v, c); if (w > best) { best = w; bi = si.getComponent(v, c); } } if (/Hand/.test(sb[bi].name)) hand.push(v); }
  const v = new T.Vector3(), res = {};
  for (const act of ['typing', 'read', 'think', 'glance']) {
    p.startWork(act, 0.01); d.step(1 / 60, 30);
    let worst = -1;
    for (let k = 0; k < 12; k++) {
      d.step(1 / 60, 8); d.scene.updateMatrixWorld(true);
      for (const i of hand) { skin.getVertexPosition(i, v); skin.localToWorld(v); root.worldToLocal(v); const h = surfaceHeight(v.x, v.z); if (h > -Infinity) worst = Math.max(worst, h - v.y); }
    }
    res[act] = { penetrationCm: +(worst * 100).toFixed(1), leftHand: wpos('LeftHand').toArray().map((x) => +x.toFixed(3)), headPitch: null };
    const fwd = new T.Vector3(0, 0, 1).applyQuaternion(bone('Head').getWorldQuaternion(new T.Quaternion()));
    res[act].headUpDeg = +(Math.asin(fwd.y) * 57.3).toFixed(1);
  }
  p.startWork('typing', 0.3);
  return res;
});
check('desk: hands never dip into the laptop or desk (all four activities)', Object.values(desk).every((r) => r.penetrationCm <= 0), Object.entries(desk).map(([k, r]) => `${k} ${r.penetrationCm}cm`).join(', '));
const dl = Math.hypot(...desk.think.leftHand.map((x, i) => x - desk.typing.leftHand[i]));
check('desk: thinking keeps the hands on the laptop and tilts the head up', dl < 0.03 && desk.think.headUpDeg > desk.typing.headUpDeg + 15, `hand moved ${(dl * 100).toFixed(1)} cm, head ${desk.typing.headUpDeg}° -> ${desk.think.headUpDeg}°`);

// random activity switching over 3 minutes; the torso stays still throughout
const work = await page.evaluate(() => {
  const p = window.devlife.player, seen = {}, seq = []; const chest = bone('Spine2');
  const c0 = chest.getWorldPosition(new T.Vector3()); let maxMove = 0;
  const head = bone('Head'), h0 = head.getWorldQuaternion(new T.Quaternion()); let headMove = 0;
  for (let i = 0; i < 180 * 60; i++) {
    window.devlife.step(1 / 60); const a = p.workActivity; seen[a] = (seen[a] || 0) + 1; if (seq[seq.length - 1] !== a) seq.push(a);
    if (i % 10 === 0) { maxMove = Math.max(maxMove, chest.getWorldPosition(new T.Vector3()).distanceTo(c0)); if (a === 'typing') headMove = Math.max(headMove, head.getWorldQuaternion(new T.Quaternion()).angleTo(h0)); }
  }
  return { kinds: Object.keys(seen), switches: seq.length - 1, seq: seq.slice(0, 12).join(' > '), chestMoveCm: +(maxMove * 100).toFixed(1), headMoveDeg: +(headMove * 57.3).toFixed(1) };
});
check('desk: back stays calm (chest moves < 2 cm over 3 min of work)', work.chestMoveCm < 2, `chest moved at most ${work.chestMoveCm} cm`);
check('desk: head still moves naturally while typing', work.headMoveDeg > 3, `head turned up to ${work.headMoveDeg}°`);
check('desk: work varies at random but not constantly (>=3 activities, 5-25 switches in 3 min)', work.kinds.length >= 3 && work.switches >= 5 && work.switches <= 25, `${work.kinds.join(',')} · ${work.switches} switches · ${work.seq}`);
await shot('desk-thinking.png', { yaw: -0.9, pitch: 0.15, dist: 2.4 });
await page.keyboard.down('w'); await step(0.1); await page.keyboard.up('w');
await step(3.2);
s = await snap();
check('desk: W stands up, back to Idle, outside the desk', s.s === 'Idle' && s.mode === 'move' && s.z > 1.35 + 0.29, JSON.stringify(s));

// ---------------- Chair collision ----------------
const chairHit = await page.evaluate(() => {
  const d = window.devlife; const c = d.collision.circles.find((k) => k.r === 0.27 && Math.abs(k.x - 11) < 0.01);
  d.player.spawn(new T.Vector3(11, 0.05, c.z + 1.6), Math.PI); d.camera.yaw = 0; d.step(1 / 60, 5);
  return { cx: c.x, cz: c.z };
});
await page.keyboard.down('w'); await step(2.5); await page.keyboard.up('w');
s = await snap();
check('chair: blocks the player (cannot walk through it)', Math.hypot(s.x - chairHit.cx, s.z - chairHit.cz) >= 0.56, `distance to chair centre ${Math.hypot(s.x - chairHit.cx, s.z - chairHit.cz).toFixed(2)} m`);

// ---------------- Talk ----------------
await page.evaluate(() => window.place(0, 20, 0, 0)); // camera in front of the character (+Z side)
await step(0.5);
await page.keyboard.press('t');
const talk = await page.evaluate(() => {
  let maxVis = 0, maxJaw = 0, state;
  for (let i = 0; i < 180; i++) {
    window.devlife.step(1 / 60);
    maxJaw = Math.max(maxJaw, morph('jawOpen'));
    for (const v of ['viseme_aa', 'viseme_E', 'viseme_O', 'viseme_PP', 'viseme_SS']) maxVis = Math.max(maxVis, morph(v));
  }
  state = window.devlife.player.state;
  return { state, maxVis: +maxVis.toFixed(2), maxJaw: +maxJaw.toFixed(2), lookW: +window.devlife.face.look.weight.toFixed(2) };
});
check('talk: T -> Talking with moving lips', talk.state === 'Talking' && talk.maxVis > 0.5 && talk.maxJaw > 0.15, JSON.stringify(talk));
check('talk: looks at the camera while talking', talk.lookW > 0.6, `look weight ${talk.lookW}`);
await shot('talk.png', { yaw: 0.25, pitch: 0.08, dist: 2.0 });
await page.keyboard.down('w'); await step(0.6); await page.keyboard.up('w');
s = await snap();
check('talk: moving cancels talking', s.s === 'Walking', `state=${s.s}`);
await step(1);

// ---------------- Wave ----------------
await page.keyboard.press('g');
await step(1.0);
const wave = await page.evaluate(() => ({ s: window.devlife.player.state, smile: +morph('mouthSmile').toFixed(2) }));
check('wave: G -> Waving and smiling (not saturated)', wave.s === 'Waving' && wave.smile > 0.5 && wave.smile < 0.999, JSON.stringify(wave));
await shot('wave.png', { yaw: 0.3, pitch: 0.1, dist: 3 });
await step(3);
s = await snap();
check('wave: ends by itself', s.s === 'Idle', `state=${s.s}`);

// ---------------- Phone ----------------
const phoneHidden = await page.evaluate(() => window.devlife.face.phoneMeshes.every((m) => !m.visible));
check('phone: prop hidden normally', phoneHidden);
await page.keyboard.press('f');
await step(1.5);
const phone = await page.evaluate(() => ({ s: window.devlife.player.state, visible: window.devlife.face.phoneMeshes.every((m) => m.visible) }));
check('phone: F -> On phone with phone in hand', phone.s === 'On phone' && phone.visible, JSON.stringify(phone));
await shot('phone.png', { yaw: 0.5, pitch: 0.1, dist: 2.6 });
await page.keyboard.press('f');
await step(1);
const phoneAfter = await page.evaluate(() => ({ s: window.devlife.player.state, hidden: window.devlife.face.phoneMeshes.every((m) => !m.visible) }));
check('phone: F again -> Idle, phone put away', phoneAfter.s === 'Idle' && phoneAfter.hidden, JSON.stringify(phoneAfter));

// ---------------- Blink, look-at, idle fidget ----------------
await page.evaluate(() => window.place(0, 20, 0, 0.3)); // camera in front of him
const idle = await page.evaluate(() => {
  let blinks = 0, closed = false, lookMax = 0, fidget = 0;
  for (let i = 0; i < 60 * 14; i++) {
    window.devlife.step(1 / 60);
    const b = morph('eyeBlinkLeft');
    if (b > 0.9 && !closed) { blinks++; closed = true; } else if (b < 0.3) closed = false;
    lookMax = Math.max(lookMax, window.devlife.face.look.weight);
    fidget = Math.max(fidget, window.devlife.player.animator.weightOf('lookAround'));
  }
  return { blinks, lookMax: +lookMax.toFixed(2), fidget: +fidget.toFixed(2) };
});
check('face: blinks naturally (2-8 per 14 s)', idle.blinks >= 2 && idle.blinks <= 8, `blinks=${idle.blinks}`);
check('body: glances at the camera when idle', idle.lookMax > 0.6, `look weight ${idle.lookMax}`);
check('body: idle fidget (looks around after standing still)', idle.fidget > 0.9, `lookAround weight ${idle.fidget}`);
const behind = await page.evaluate(() => { const d = window.devlife; d.camera.yaw = Math.PI; d.step(1 / 60, 120); return +d.face.look.weight.toFixed(2); });
check('body: does not twist the head to look behind', behind < 0.1, `look weight with camera behind ${behind}`);

// ---------------- Jump clips ----------------
await page.evaluate(() => window.place(0, 25, Math.PI, 0));
await step(0.5);
await page.keyboard.press('Space');
const jump = await page.evaluate(() => {
  const a = window.devlife.player.animator; const seen = {};
  for (let i = 0; i < 90; i++) { window.devlife.step(1 / 60); for (const k of ['jumpStart', 'jumpAir', 'jumpLand']) seen[k] = Math.max(seen[k] || 0, a.weightOf(k)); }
  return Object.fromEntries(Object.entries(seen).map(([k, v]) => [k, +v.toFixed(2)]));
});
check('jump: take-off, airborne and landing clips all play', jump.jumpStart > 0.5 && jump.jumpAir > 0.5 && jump.jumpLand > 0.5, JSON.stringify(jump));

check('no console errors', logs.length === 0, logs.join(' | '));
console.log(out.join('\n'));
process.exitCode = out.some((r) => r.startsWith('FAIL')) ? 1 : 0;
await browser.close();
