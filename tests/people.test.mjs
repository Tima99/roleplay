// People and Milestone 1 "First Day": NPCs on every level, the HR phone
// call (confirm the address), meeting Ananya on floor 25, following her to
// her cabin (laptop) and to your desk, seat owners reclaiming their seats,
// and making friends.
import { boot, OUT } from './helpers.mjs';

const { browser, page, logs } = await boot({ query: '' });
const out = [];
const check = (n, ok, d) => out.push(`${ok ? 'PASS' : 'FAIL'}  ${n}  ${d ?? ''}`);
const step = (sec) => page.evaluate((n) => window.devlife.step(1 / 60, n), Math.round(sec * 60));
const info = () => page.evaluate(() => {
  const d = window.devlife, p = d.player;
  return { level: d.level.name, floor: d.floor, x: +p.position.x.toFixed(2), z: +p.position.z.toFixed(2), mode: p.mode, stage: d.story.stage,
    prompt: document.getElementById('prompt').classList.contains('hidden') ? null : document.getElementById('prompt').textContent.replace(/^E\s*/, ''),
    dlg: !document.getElementById('dialogue').classList.contains('hidden'), text: document.getElementById('dlg-text').textContent,
    choices: [...document.querySelectorAll('#dlg-choices button')].map((b) => b.textContent.replace(/^\d\s*/, '')),
    objective: document.getElementById('objective').classList.contains('hidden') ? null : document.querySelector('#objective .obj-text').textContent };
});
const place = (x, y, z, yaw, camYaw = yaw + Math.PI) => page.evaluate(([x, y, z, yaw, camYaw]) => { const d = window.devlife; d.player.spawn(new d.THREE.Vector3(x, y, z), yaw); d.camera.yaw = camYaw; d.camera.initialized = false; d.step(1 / 60, 2); }, [x, y, z, yaw, camYaw]);
/** Click through a dialogue; `answers` picks choices in order (1-based), default 1. */
const talkThrough = async (answers = []) => {
  const seen = [];
  for (let i = 0; i < 60; i++) {
    const s = await info();
    if (!s.dlg) break;
    if (s.choices.length) { const a = answers.shift() || 1; seen.push(`[${s.choices[a - 1]}]`); await page.keyboard.press(String(a)); }
    else {
      // wait until the line has finished typing, then continue once
      let prev = '';
      for (let k = 0; k < 80; k++) { const t = await page.evaluate(() => document.getElementById('dlg-text').textContent); if (t === prev && t.length) break; prev = t; await page.waitForTimeout(60); }
      seen.push(prev.slice(0, 60)); await page.keyboard.press('e');
    }
    await step(0.1);
  }
  return seen;
};
await page.evaluate(() => window.devlife.pause());
await page.evaluate(() => window.devlife.womenReady.then(() => true));

// ---------------- the cast ----------------
const cast = await page.evaluate(() => { const d = window.devlife; return Object.fromEntries([...d.crowd.levels].map(([l, v]) => [l.name, v.npcs.map((n) => `${n.name || n.role}${n.female ? '(f)' : ''}`)])); });
check('people on the campus', cast.Campus.length >= 6, cast.Campus.join(', '));
check('people in the reception', cast['Tower lobby'].length >= 4, cast['Tower lobby'].join(', '));
check('people on the office floor, men and women', cast['Office floor'].length >= 8 && cast['Office floor'].filter((n) => n.endsWith('(f)')).length >= 3, cast['Office floor'].join(', '));
const hr = await page.evaluate(() => { const h = window.devlife.story.hr; return h && { name: h.name, female: h.female, title: h.title }; });
check('the HR is Ananya Iyer, a woman', hr && hr.female && hr.name === 'Ananya Iyer', JSON.stringify(hr));

// ---------------- 1. the phone call ----------------
await step(6);
let s = await info();
const ringing = await page.evaluate(() => !document.getElementById('call').classList.contains('hidden'));
check('a few seconds in, Ananya (HR) calls', ringing && s.stage === 'ringing', s.stage);
await page.keyboard.press('e'); await step(0.2); await page.waitForTimeout(2500);
s = await info();
check('E answers: he takes the call (phone animation) and she speaks', s.dlg && /Ananya Iyer from HR/.test(s.text) && (await page.evaluate(() => window.devlife.player.state)) === 'On phone', s.text.slice(0, 60));
// walking during the call: the phone stays at his ear
await page.keyboard.down('w'); await step(1.2);
const walkCall = await page.evaluate(() => { const d = window.devlife, p = d.player, T = d.THREE; p.root.updateMatrixWorld(true);
  const h = p.root.getObjectByName('LeftHand').getWorldPosition(new T.Vector3()), head = p.root.getObjectByName('Head').getWorldPosition(new T.Vector3());
  return { speed: +p.horizontalSpeed.toFixed(2), state: p.state, ear: +h.distanceTo(head).toFixed(2), call: +p.callWeight.toFixed(2) }; });
await page.keyboard.up('w'); await step(0.6);
check('he can walk while on the call, still holding the phone to his ear', walkCall.speed > 1 && walkCall.call > 0.9 && walkCall.ear < 0.3, JSON.stringify(walkCall));
const call = await talkThrough([1, 1, 2, 3, 1]);
s = await info();
const toast = await page.evaluate(() => document.getElementById('toast').textContent);
check('asking for the address, repeating it wrong (13, Tech Park) gets corrected, right ends the call', call.some((l) => /13th floor/.test(l) || /Floor 13/.test(l)) && call.some((l) => /Tech Park/.test(l)) && s.stage === 'goto' && !s.dlg, call.join(' | ').slice(0, 300));
check('the address is saved and becomes the objective', /DEV LIFE Tower · Floor 25/.test(toast) && /DEV LIFE Tower/.test(s.objective || ''), `${toast} / ${s.objective}`);
const marker = await page.evaluate(() => { const m = window.devlife.scene.getObjectByName('Objective marker'); return { visible: m.visible, x: +m.position.x.toFixed(1) }; });
check('a marker floats over the tower entrance', marker.visible && marker.x > 35 && marker.x < 42, JSON.stringify(marker));
check('progress is saved', await page.evaluate(() => JSON.parse(localStorage.getItem('devlife.story.v1')).m1 === 'goto'));

// ---------------- 2./3. floor 25: meet her, follow her to her cabin ----------------
await page.evaluate(() => { const d = window.devlife; d.setLevel(d.levels.office, 24); d.interior.office.setFloor(24); });
await place(0, 300, -3.2, 0);
await step(0.5);
s = await info();
const hrState = await page.evaluate(() => { const h = window.devlife.story.hr; return { visible: h.root.visible, speech: h.speech?.text }; });
check('on floor 25 she is waiting by the lifts and greets him', s.stage === 'meet' && hrState.visible && /Floor 25/.test(hrState.speech || ''), JSON.stringify({ stage: s.stage, ...hrState }));
const hrOther = await page.evaluate(() => { const d = window.devlife; d.setLevel(d.levels.office, 20); d.step(1 / 60, 2); const v = d.story.hr.root.visible; d.setLevel(d.levels.office, 24); d.step(1 / 60, 2); return v; });
check('…and only on floor 25', hrOther === false);
await place(0.8, 300, 0.4, Math.PI);
s = await info();
check('talk prompt', s.prompt === 'Talk to Ananya (HR)', `prompt=${s.prompt}`);
await page.keyboard.press('e'); await step(0.2);
const meet = await talkThrough([2]);
s = await info();
check('she welcomes him and asks him to follow her to her cabin', meet.some((l) => /follow me/i.test(l) || /Follow me/.test(l)) && s.stage === 'follow-cabin', meet.join(' | ').slice(0, 200));
// stand still: she waits for him
let waiting = null;
for (let i = 0; i < 28; i++) {   // watch her for 7 s: she stops and calls out (every few seconds)
  await step(0.25);
  const w = await page.evaluate(() => { const h = window.devlife.story.hr; return { path: !!h.path, speech: h.speech?.text, waiting: window.devlife.story.leading?.waiting }; });
  if (w.waiting && w.speech) { waiting = w; break; }
  waiting = w;
}
check('if he lags behind she stops and calls him', waiting.waiting && !waiting.path && /this way|Keep up|Over here/i.test(waiting.speech || ''), JSON.stringify(waiting));
// follow her (stay ~1.5 m behind)
// follow her: walk along her trail, about 1.5 m behind (like a player would)
const follow = async (until) => {
  await page.evaluate(() => { window.__trail = []; });
  for (let i = 0; i < 600; i++) {
    const st = await page.evaluate(() => {
      const d = window.devlife, h = d.story.hr.root.position, p = d.player.position, T = window.__trail;
      if (!T.length || Math.hypot(T[T.length - 1].x - h.x, T[T.length - 1].z - h.z) > 0.1) T.push({ x: h.x, z: h.z });
      while (T.length > 1 && Math.hypot(T[0].x - h.x, T[0].z - h.z) > 1.5 && Math.hypot(T[0].x - p.x, T[0].z - p.z) < 0.15) T.shift();
      const t = T[0], dx = t.x - p.x, dz = t.z - p.z, dist = Math.hypot(dx, dz);
      if (dist > 0.01 && Math.hypot(h.x - p.x, h.z - p.z) > 1.5) { const k = Math.min(1, 0.07 / dist); d.player.spawn(new d.THREE.Vector3(p.x + dx * k, p.y, p.z + dz * k), Math.atan2(dx, dz)); }
      d.step(1 / 60, 3);
      return d.story.stage;
    });
    if (until.includes(st)) { await step(0.6); break; }
  }
};
await follow(['cabin']);
await step(0.5);
s = await info();
check('following her leads into her cabin, where she talks', s.dlg && (await page.evaluate(() => window.devlife.story.hr.position.x)) < -10.5, JSON.stringify({ stage: s.stage, text: s.text.slice(0, 50) }));
const cabin = await talkThrough([1]);
const inv = await page.evaluate(() => ({ items: document.getElementById('inventory').textContent, saved: JSON.parse(localStorage.getItem('devlife.story.v1')) }));
check('4. she gives him a laptop', cabin.some((l) => /laptop/i.test(l)) && inv.items.includes('💻') && inv.saved.laptop === true, JSON.stringify(inv));
await page.evaluate(() => window.devlife.step(1 / 60, 30, true));
await page.screenshot({ path: OUT + 'milestone-cabin.png' });

// ---------------- 5. to the desk ----------------
s = await info();
check('then she leads him to his desk', s.stage === 'follow-desk', s.stage);
await follow(['desk']);
await step(0.5);
const desk = await talkThrough([2]);
s = await info();
const banner = await page.evaluate(() => document.getElementById('banner').textContent);
check('5. "Your desk": it is only his; milestone complete', desk.some((l) => /only yours/.test(l)) && s.stage === 'done' && /MILESTONE 1 COMPLETE/.test(banner), banner);
await page.evaluate(() => window.devlife.step(1 / 60, 30, true));
await page.screenshot({ path: OUT + 'milestone-desk.png' });

// ---------------- seats: his own desk is safe, other people's are not ----------------
const deskSeat = await page.evaluate(() => { const s = window.devlife.story.deskSeat; return { x: s.stand.x, z: s.stand.z, label: s.label }; });
await place(deskSeat.x, 300, deskSeat.z - 0.3, 0);
s = await info();
check('his desk prompt', s.prompt === 'Work at your desk', `prompt=${s.prompt}`);
await page.keyboard.press('e'); await step(40);
s = await info();
check('nobody asks him to leave his own desk', s.mode === 'seat', JSON.stringify(s));
await page.keyboard.press('e'); await step(4);
// Kabir's desk (Kabir is away on a break)
// make sure Kabir is away on a break (he may have come back to his desk by now)
await page.evaluate(() => { const d = window.devlife, c = d.crowd, k = c.get(d.levels.office).npcs.find((n) => n.firstName === 'Kabir');
  const away = () => { k.brain = { state: 'break', t: 999 }; c.goTo(k, new d.THREE.Vector3(12.4, 300, -11.2), () => {}); };
  if (k.seatPhase) k.standUp(away); else away(); });
await step(6);
const kabir = await page.evaluate(() => { const d = window.devlife, k = d.crowd.get(d.levels.office).npcs.find((n) => n.firstName === 'Kabir'); const seat = k.routine.desk; return { x: seat.stand.x, z: seat.stand.z, state: k.brain.state, occ: !!seat.occupant }; });
await place(kabir.x, 300, kabir.z - 0.3, 0);
await page.keyboard.press('e'); await step(5);
check('he can sit at a colleague\'s free desk', (await info()).mode === 'seat', JSON.stringify(kabir));
let reclaimed = null, toastSeen = '';
for (let i = 0; i < 160; i++) {
  await step(0.5);
  const r = await page.evaluate(() => { const d = window.devlife, k = d.crowd.get(d.levels.office).npcs.find((n) => n.firstName === 'Kabir'); return { st: k.brain.state, mode: d.player.mode, occ: k.routine.desk.occupant === k, toast: document.getElementById('toast').textContent }; });
  if (/Kabir/.test(r.toast)) toastSeen = r.toast;
  if (r.mode === 'move' && !r.occ) await place(kabir.x + 1.6, 300, kabir.z - 1.2, Math.PI / 2);   // stood up: step out of his way
  if (r.occ && r.mode === 'move') { reclaimed = r; break; }
}
check('…but the owner comes back, tells him off, he has to stand up, and the owner sits', !!reclaimed && /Kabir: “/.test(toastSeen), toastSeen || JSON.stringify(reclaimed));
// sofas
const sofa = await page.evaluate(() => { const d = window.devlife; return d.interior.office.seats.filter((s) => s.sofa).length; });
check('sofas are seats too', sofa >= 4, `${sofa} sofa seats`);

// ---------------- friends ----------------
let friendToast = '';
for (let k = 0; k < 3; k++) {
  const rohan = await page.evaluate(() => { const d = window.devlife, r = d.crowd.get(d.levels.office).npcs.find((n) => n.firstName === 'Rohan'); r.brain.t = Math.max(r.brain.t, 60); return { x: r.position.x, z: r.position.z }; });
  await place(rohan.x + 1.0, 300, rohan.z - 0.6, -Math.PI / 2);
  s = await info();
  if (k === 0) check('colleagues can be talked to', /Talk to Rohan/.test(s.prompt || ''), `prompt=${s.prompt}`);
  await page.keyboard.press('e'); await step(0.5);
  friendToast = await page.evaluate(() => document.getElementById('toast').textContent);
  await step(21);
}
check('talking to someone a few times makes them a friend (saved)', /Rohan are now friends/.test(friendToast) && await page.evaluate(() => JSON.parse(localStorage.getItem('devlife.friends.v1'))['Rohan Mehta'] >= 3), friendToast);

// ---------------- frame cost ----------------
check('no console errors', logs.length === 0, logs.join(' | '));
console.log(out.join('\n'));
process.exitCode = out.some((r) => r.startsWith('FAIL')) ? 1 : 0;
await browser.close();
