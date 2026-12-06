// Entering DEV LIFE Tower: entrance prompt, flash into reception, kiosk ->
// assigned lift -> ride -> office floor -> desk work -> back down -> exit.
import { boot, OUT } from './helpers.mjs';

const { browser, page, logs } = await boot({ query: '?nostory' });   // with the people (receptionist, colleagues), no milestone
const out = [];
const check = (n, ok, d) => out.push(`${ok ? 'PASS' : 'FAIL'}  ${n}  ${d ?? ''}`);
const step = (sec) => page.evaluate((n) => window.devlife.step(1 / 60, n), Math.round(sec * 60));
const info = () => page.evaluate(() => {
  const d = window.devlife, p = d.player;
  return { level: d.level.name, floor: d.floor, x: +p.position.x.toFixed(2), y: +p.position.y.toFixed(2), z: +p.position.z.toFixed(2), locked: p.locked, state: p.state, mode: p.mode,
    prompt: document.getElementById('prompt').classList.contains('hidden') ? null : document.getElementById('prompt').textContent.replace(/^E\s*/, '') };
});
const place = (x, y, z, yaw, camYaw) => page.evaluate(([x, y, z, yaw, camYaw]) => { const d = window.devlife; d.player.spawn(new d.THREE.Vector3(x, y, z), yaw); d.camera.yaw = camYaw; d.camera.initialized = false; d.step(1 / 60, 2); }, [x, y, z, yaw, camYaw]);
await page.evaluate(() => window.devlife.pause());

// ---------------- outside: the tower stands in the campus, prompt at the doors ----------------
const t = await page.evaluate(() => { const g = window.devlife.world.tower.group; return { x: g.position.x, z: g.position.z, h: window.devlife.world.tower.height }; });
check('DEV LIFE Tower stands in the campus', t.h > 200, `at (${t.x}, ${t.z}), ${Math.round(t.h)} m`);
await place(30, 0.05, -42, Math.PI / 2, -Math.PI / 2);   // camera behind him, looking at the doors (+X)
await page.keyboard.down('w'); await step(2.2); await page.keyboard.up('w');
let s = await info();
check('walking up to the tower doors shows the enter prompt', s.prompt === 'Enter DEV LIFE Tower', JSON.stringify(s));
check('the podium blocks walking into the building', s.x < 39, `x=${s.x}`);

// ---------------- enter: flash -> reception ----------------
const flashes0 = await page.evaluate(() => window.devlife.ui.flashCount);
await page.evaluate(() => document.exitPointerLock());   // Esc: cursor back
await page.click('#prompt');                       // clicking the prompt works like E
for (let i = 0; i < 40; i++) { await page.waitForTimeout(250); await step(0.05); if (!(await info()).locked) break; }   // the flash runs on real time
await step(0.3);
s = await info();
const flashes = await page.evaluate(() => window.devlife.ui.flashCount);
check('clicking Enter flashes the screen', flashes === flashes0 + 1, `flashes ${flashes0} -> ${flashes}`);
check('…and puts him inside the tower reception, free to move', s.level === 'Tower lobby' && s.floor === 0 && !s.locked, JSON.stringify(s));
const view = await page.evaluate(() => { const d = window.devlife; return { lobby: d.interior.lobby.group.visible, campus: d.world.groups[0].visible, podium: d.world.tower.interiorParts.some((o) => o.visible), moved: !d.world.groups[0].parent.matrix.equals(new d.THREE.Matrix4()) }; });
check('the real campus is seen through the reception glass (tower podium interior hidden)', view.lobby && view.campus && !view.podium && view.moved, JSON.stringify(view));
await page.evaluate(() => window.devlife.step(1 / 60, 30, true));
await page.screenshot({ path: OUT + 'tower-reception.png' });

// receptionist greets and looks at the player
await place(11.2, 0, 4.2, Math.PI / 2, -Math.PI / 2);
const rec = await page.evaluate(() => { const d = window.devlife, r = d.receptionist; let waved = false; for (let i = 0; i < 60; i++) { d.step(1 / 60); if (r.state === 'wave') waved = true; } return { waved, look: +r.face.look.weight.toFixed(2) }; });
check('receptionist waves and looks at the player', rec.waved && rec.look > 0.5, JSON.stringify(rec));
s = await info();
check('talk-to-reception prompt at the desk', s.prompt === 'Talk to reception', `prompt=${s.prompt}`);

// ---------------- destination board (ground floor only) -> assigned lift ----------------
const lift = (i) => page.evaluate((i) => { const l = window.devlife.lifts.lifts[i]; return { id: l.id, i, side: l.side, z: l.z, stage: l.stage, dest: l.dest, door: +l.door.toFixed(2), floor: +l.floor.toFixed(2), moving: l.moving, to: l.to, lantern: l.lanternMat.emissiveIntensity }; }, i);
const waitOpen = async (i) => { let st; for (let k = 0; k < 40; k++) { await step(0.5); st = await lift(i); if (st.stage === 'open' && st.door >= 1) break; } return st; };
const ride = () => page.evaluate(() => { const r = document.getElementById('ride'); return r.classList.contains('hidden') ? null : r.textContent; });
const walkIn = async (l, y) => { await place(l.side * 4.6, y, l.z, l.side < 0 ? -Math.PI / 2 : Math.PI / 2, l.side < 0 ? Math.PI / 2 : -Math.PI / 2); await page.keyboard.down('w'); await step(1.4); await page.keyboard.up('w'); };
const walkOut = async (l) => { const y = (await info()).y; await place(l.side * 7.4, y, l.z, l.side < 0 ? Math.PI / 2 : -Math.PI / 2, l.side < 0 ? -Math.PI / 2 : Math.PI / 2); await page.keyboard.down('w'); await step(2.0); await page.keyboard.up('w'); };
const rideTo = async (levelName, readings) => { let s; for (let i = 0; i < 120; i++) { await step(0.25); readings?.add(await ride()); s = await info(); const open = await page.evaluate(() => window.devlife.lifts.lifts.some((l) => l.stage === 'open' && l.door >= 1 && window.devlife.lifts.inCar(l, window.devlife.player.position))); if (open && s.level === levelName && i > 4) break; } return s; };
const useBoard = async (digits) => {
  await place(0, 0, -3.9, Math.PI, 0);
  await page.keyboard.press('e'); await step(0.05);
  await page.keyboard.type(digits); await page.keyboard.press('Enter');
  const msg = await page.evaluate(() => document.getElementById('kp-msg').textContent);
  await page.waitForTimeout(2900);
  const i = await page.evaluate(() => window.devlife.lifts.lifts.findIndex((l) => l.stage === 'called' || (l.stage === 'open' && l.dest != null)));
  return { msg, i };
};
const labels = await page.evaluate(() => [12, 13, 14, 38].map((f) => window.devlife.floorLabel(f)));
check('floor numbering skips 13', labels.join(',') === '12,14,15,39', labels.join(','));
await place(0, 0, -3.9, Math.PI, 0);
s = await info();
check('destination board in the lift lobby', s.prompt === 'Destination board · enter floor', `prompt=${s.prompt}`);
await page.keyboard.press('e'); await step(0.05);
check('E opens the board keypad', await page.evaluate(() => !document.getElementById('keypad').classList.contains('hidden')));
await page.keyboard.type('13'); await page.keyboard.press('Enter');
const e13 = await page.evaluate(() => document.getElementById('kp-msg').textContent);
check('13 is refused (there is no floor 13)', /no floor 13/.test(e13), e13);
await page.keyboard.type('99'); await page.keyboard.press('Enter');
const e99 = await page.evaluate(() => document.getElementById('kp-msg').textContent);
check('invalid floor is refused', /14–39/.test(e99), e99);
await page.click('#kp-keys button[data-key="2"]'); await page.click('#kp-keys button[data-key="5"]');
await page.click('#kp-keys button[data-key="GO"]');
const ok = await page.evaluate(() => document.getElementById('kp-msg').textContent);
check('typing 25 + GO assigns a lift and says which one', /Floor 25 → go to lift [A-F]/.test(ok), ok);
await page.waitForTimeout(2900);
check('keypad closes, input returns', await page.evaluate(() => document.getElementById('keypad').classList.contains('hidden') && window.devlife.player.input.enabled));
const idx = await page.evaluate(() => window.devlife.lifts.lifts.findIndex((l) => l.dest === 24));
let st = await waitOpen(idx);
check(`lift ${st.id} comes to the ground floor and opens (lantern lit)`, st.stage === 'open' && st.floor === 0 && st.lantern > 0.5, JSON.stringify(st));
const L1 = st;
await walkIn(L1, 0);
check('ride indicator shows it is standing (no arrow)', /●/.test(await ride() || ''), await ride());
let riding = false, readings = new Set();
for (let i = 0; i < 16; i++) { await step(0.25); st = await lift(idx); if (st.stage === 'riding') { riding = true; break; } }
check('stepping in closes the doors and starts the ride', riding, JSON.stringify(st));
const before = await info();
await page.keyboard.down('a'); await step(0.6); await page.keyboard.up('a');
const roam = await info(); st = await lift(idx);
check('he can walk around inside the car while it rides (walls and doors hold him in)', !roam.locked && Math.hypot(roam.x - before.x, roam.z - before.z) > 0.3 && st.stage === 'riding' && await page.evaluate((i) => window.devlife.lifts.inCar(window.devlife.lifts.lifts[i], window.devlife.player.position), idx), JSON.stringify({ before, roam }));
s = await rideTo('Office floor', readings);
check('ride indicator counts up with an up arrow', readings.size >= 5 && [...readings].some((r) => r && r.includes('▲') && /Going up/.test(r)), [...readings].slice(0, 4).join(' | '));
check('arrives on floor 25 with the doors open, free to walk out', s.level === 'Office floor' && s.floor === 24 && !s.locked, JSON.stringify(s));
const outside = await page.evaluate(() => { const d = window.devlife; return { campus: d.world.groups[0].visible, tower: d.world.tower.group.visible, dy: d.world.groups[0].parent.matrix.elements[13], sky: d.interior.office.group.getObjectByName('Skyline').position.y }; });
const H24 = 300 - (13.5 + 23 * 4);
check('outside the windows is the same campus, seen from the height of floor 25', outside.campus && !outside.tower && Math.abs(outside.dy - H24) < 0.01 && Math.abs(outside.sky - H24) < 0.01, JSON.stringify(outside));
await step(15);
st = await lift(idx); s = await info();
check('the doors stay open while he is inside (number panel offered)', st.stage === 'open' && st.door >= 1 && s.prompt === `Lift ${st.id} · choose floor`, JSON.stringify({ st, prompt: s.prompt }));
await walkOut(L1); await step(3);
s = await info(); st = await lift(idx);
check('walks out; the empty lift closes and goes back down by itself', Math.abs(s.x) < 6 && st.stage === null && st.door === 0 && st.to === 0, JSON.stringify({ s, st }));
await page.evaluate(() => window.devlife.step(1 / 60, 30, true));
await page.screenshot({ path: OUT + 'tower-office.png' });

// ---------------- work at an office desk ----------------
await place(-11.6, 300, 2.4, 0, Math.PI);
s = await info();
check('office desks are usable', s.prompt === 'Work on laptop', `prompt=${s.prompt}`);
await page.keyboard.press('e'); await step(5);
s = await info();
check('sits down and works on the office floor', s.state === 'Working' && Math.abs(s.y - 300) < 0.01, JSON.stringify(s));
await page.keyboard.press('e'); await step(4);

// ---------------- back down: call button on an upper floor ----------------
await place(5.0, 300, -6.05, Math.PI / 2, -Math.PI / 2);   // lift D (east)
s = await info();
check('upper floors have call buttons (no board)', s.prompt === 'Call lift D', `prompt=${s.prompt}`);
await page.keyboard.press('e');
st = await waitOpen(3);
check('the called lift comes and opens', st.stage === 'open' && st.floor === 24, JSON.stringify(st));
await walkIn(st, 300);
await step(2);
st = await lift(3); s = await info();
check('stepping in does not send him anywhere: the doors stay open, number panel offered', st.stage === 'open' && s.prompt === 'Lift D · choose floor', JSON.stringify({ st, prompt: s.prompt }));
await page.keyboard.press('e'); await step(0.05);
check('E opens the number panel inside the lift', await page.evaluate(() => !document.getElementById('keypad').classList.contains('hidden') && /Lift D/.test(document.getElementById('kp-title').textContent)));
await page.keyboard.press('g'); await page.keyboard.press('Enter');
readings = new Set();
s = await rideTo('Tower lobby', readings);
check('G on the lift panel takes him down to the reception (down arrow)', s.level === 'Tower lobby' && Math.abs(s.y) < 0.01 && !s.locked && [...readings].some((r) => r && r.includes('▼')), JSON.stringify(s));
await walkOut(st);
// ---------------- second trip: up to 2, then close the doors from inside -> goes down ----------------
const b = await useBoard('2');
const L2 = await waitOpen(b.i);
await walkIn(L2, 0);
s = await rideTo('Office floor');
check('board trip to floor 2', s.level === 'Office floor' && s.floor === 2, JSON.stringify(s));
await page.keyboard.press('e'); await step(0.05);
await page.keyboard.type('5'); await page.keyboard.press('Enter');
s = await rideTo('Office floor');
for (let i = 0; i < 60 && s.floor !== 5; i++) { await step(0.25); s = await info(); }
const dy5 = await page.evaluate(() => window.devlife.world.groups[0].parent.matrix.elements[13]);
check('the lift panel goes floor to floor (2 → 5), the view follows', s.floor === 5 && Math.abs(dy5 - (300 - (13.5 + 4 * 4))) < 0.01, JSON.stringify({ s, dy5 }));
await page.keyboard.press('e'); await step(0.05);
await page.keyboard.press('g'); await page.keyboard.press('Enter');
s = await rideTo('Tower lobby');
check('…and back down to G', s.level === 'Tower lobby' && !s.locked, JSON.stringify(s));
await walkOut(L2);
await place(0, 0, 13.5, 0, Math.PI);
s = await info();
check('exit prompt at the entrance', s.prompt === 'Exit to campus', `prompt=${s.prompt}`);
await page.keyboard.press('e'); await step(0.05); for (let i = 0; i < 40; i++) { await page.waitForTimeout(250); await step(0.05); const q = await info(); if (q.level === 'Campus' && !q.locked) break; } await step(0.3);
s = await info();
check('exits to the campus in front of the tower', s.level === 'Campus' && s.x < 39 && s.x > 30 && Math.abs(s.z + 42) < 3 && !s.locked, JSON.stringify(s));
check('no console errors', logs.length === 0, logs.join(' | '));
console.log(out.join('\n'));
process.exitCode = out.some((r) => r.startsWith('FAIL')) ? 1 : 0;
await browser.close();
