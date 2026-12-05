import { boot, OUT } from './helpers.mjs';
const { browser, page, logs } = await boot();
const SS = OUT;
page.on('response', (r) => { if (r.status() >= 400) logs.push(`[HTTP ${r.status()}] ${r.url()}`); });

// deterministic stepping: pause the real-time loop, advance in 1/60 s steps
await page.evaluate(() => {
  const d = window.devlife; d.pause(); window.rec = []; window.simT = 0;
  window.run = (sec, render) => {
    const n = Math.round(sec * 60);
    for (let i = 0; i < n; i++) {
      d.step(1 / 60, 1, render && i === n - 1); window.simT += 1 / 60;
      const p = d.player, a = p.animator;
      const w = {}; let sum = 0; for (const k in a.actions) { w[k] = +a.actions[k].getEffectiveWeight().toFixed(3); sum += w[k]; }
      window.rec.push({ t: window.simT * 1000, s: p.state, v: +p.horizontalSpeed.toFixed(2), y: +p.position.y.toFixed(3), x: +p.position.x.toFixed(2), z: +p.position.z.toFixed(2), yaw: +p.yaw.toFixed(2), w, sum: +sum.toFixed(3), cur: a.current, ts: { walk: +a.actions.walk.timeScale.toFixed(2), run: +a.actions.run.timeScale.toFixed(2) } });
    }
  };
});
const place = (x, z, yaw, camYaw) => page.evaluate(([x, z, yaw, camYaw]) => {
  const d = window.devlife, p = d.player; p.spawn(new d.THREE.Vector3(x, 0.05, z), yaw);
  d.camera.yaw = camYaw; d.camera.initialized = false;
}, [x, z, yaw, camYaw]);
const snap = () => page.evaluate(() => window.rec[window.rec.length - 1]);
const mark = () => page.evaluate(() => window.rec.length);
const slice = (a, b) => page.evaluate(([a, b]) => window.rec.slice(a, b), [a, b]);
const wait = (ms) => page.evaluate((ms) => window.run(ms / 1000), ms);
const shot = async (path) => { await page.evaluate(() => window.run(1 / 60, true)); await page.screenshot({ path }); };
const results = [];
const check = (name, ok, detail) => { results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail ?? ''}`); };


await wait(500);
// 1. idle
let s = await snap();
check('1 starts Idle w/ idle clip', s.s === 'Idle' && s.w.idle > 0.99, JSON.stringify(s.w));

// 2. walk forward on the walkway (camera behind, facing +Z)
await place(0, 18, 0, Math.PI); await wait(300);
let m0 = await mark();
await page.keyboard.down('w'); await wait(2000);
s = await snap();
check('2 W -> Walking', s.s === 'Walking', `state=${s.s}`);
check('2 walk speed ~2.4', Math.abs(s.v - 2.4) < 0.1, `v=${s.v} timeScale=${s.ts.walk}`);
check('2 moves camera-forward (+Z) & faces it', s.z > 20 && Math.abs(s.x) < 0.2 && Math.abs(s.yaw) < 0.05, `x=${s.x} z=${s.z} yaw=${s.yaw}`);
await shot(SS + 'shot-walk.png');

// 3. shift -> run
await page.keyboard.down('Shift'); await wait(1500);
s = await snap();
check('3 Shift+W -> Running', s.s === 'Running', `state=${s.s}`);
check('3 run speed ~5.0', Math.abs(s.v - 5.0) < 0.15, `v=${s.v} timeScale=${s.ts.run}`);
await shot(SS + 'shot-run.png');

// 4. release shift -> walk
await page.keyboard.up('Shift'); await wait(1200);
s = await snap();
check('4 release Shift -> Walking', s.s === 'Walking' && Math.abs(s.v - 2.4) < 0.15, `state=${s.s} v=${s.v}`);

// 5. release W -> idle
let mRel = await mark();
await page.keyboard.up('w'); await wait(1200);
s = await snap();
const rel = await slice(mRel, mRel + 400);
const stopT = rel.find(r => r.v === 0);
check('5 release W -> Idle & stops', s.s === 'Idle' && s.v === 0 && s.w.idle > 0.99, `state=${s.s} v=${s.v} stopAfter=${stopT ? Math.round(stopT.t - rel[0].t) + 'ms' : 'never'}`);

// 8. blend checks over whole sequence so far
let all = await slice(m0, 1e9);
const badSum = all.filter(r => Math.abs(r.sum - 1) > 0.01).length;
let maxJump = 0, flips = 0;
for (let i = 1; i < all.length; i++) {
  const dtf = (all[i].t - all[i-1].t) / 1000;
  for (const k in all[i].w) maxJump = Math.max(maxJump, Math.abs(all[i].w[k] - all[i-1].w[k]) / Math.max(dtf, 1e-3));
  if (all[i].s !== all[i-1].s) flips++;
}
check('8 weights always sum to 1 (no T-pose bleed)', badSum === 0, `bad frames=${badSum}/${all.length}`);
check('8 weight change rate bounded (smooth fades)', maxJump < 1 / 0.12 + 1, `max dW/dt=${maxJump.toFixed(2)}/s (fades 0.12-0.3s)`);
check('8 no state flicker (W, Shift, release Shift, release W)', flips === 3, `state changes=${flips}`);
const states = [...new Set(all.map(r => r.s))]; results.push(`INFO  state sequence: ${all.map(r=>r.s).filter((v,i,a)=>i===0||a[i-1]!==v).join(' -> ')}`);

// 6. diagonal not faster
await place(0, 25, 0, Math.PI); await wait(200);
await page.keyboard.down('w'); await page.keyboard.down('d'); await wait(1800);
s = await snap();
check('6 diagonal speed == straight', Math.abs(s.v - 2.4) < 0.1, `v=${s.v} yaw=${s.yaw} (expect ~ -0.79 i.e. +Z/-X camera-relative)`);
await page.keyboard.up('w'); await page.keyboard.up('d'); await wait(800);

// 7. D moves to camera-right, S toward camera; character faces direction (free-look camera: it stays put)
await page.evaluate(() => window.devlife.camera.setMode('free'));
await place(0, 25, 0, 0); await wait(300); // camera at +Z, looking -Z ; right = +X
let p0 = await snap();
await page.keyboard.down('d'); await wait(1200); s = await snap(); await page.keyboard.up('d');
check('7 D -> moves +X, faces +X', s.x - p0.x > 1.5 && Math.abs(s.yaw - Math.PI / 2) < 0.1, `dx=${(s.x-p0.x).toFixed(2)} yaw=${s.yaw}`);
await wait(600); p0 = await snap();
await page.keyboard.down('s'); await wait(1400); s = await snap(); await page.keyboard.up('s');
check('7 S -> moves toward camera (+Z), turns to face it', s.z - p0.z > 1.5 && Math.abs(Math.abs(s.yaw % (2*Math.PI)) - 0) < 0.15, `dz=${(s.z-p0.z).toFixed(2)} yaw=${s.yaw}`);
await shot(SS + 'shot-toward-cam.png');
await wait(700);
// 7b. follow camera (default): W+A keeps curving left while held, W alone runs straight
await page.evaluate(() => window.devlife.camera.setMode('follow'));
await place(0, 25, 0, Math.PI); await wait(300);
await page.keyboard.down('w'); await wait(900); const yW0 = (await snap()).yaw; await wait(900); const yW1 = (await snap()).yaw;
await page.keyboard.down('a'); await wait(900); const yA0 = (await snap()).yaw; await wait(900); const yA1 = (await snap()).yaw;
await page.keyboard.up('a'); await page.keyboard.up('w'); await wait(700);
check('7b follow camera: W runs straight, W+A keeps turning left while held', Math.abs(yW1 - yW0) < 0.05 && yA1 - yA0 > 0.8, `W: ${yW0.toFixed(2)}→${yW1.toFixed(2)}  W+A: ${yA0.toFixed(2)}→${yA1.toFixed(2)}`);

// 9. jump
await place(0, 25, 0, Math.PI); await wait(400);
m0 = await mark();
await page.keyboard.press('Space'); await wait(1300);
let j = await slice(m0, 1e9);
const maxY = Math.max(...j.map(r => r.y));
const jumpFrames = j.filter(r => r.s === 'Jumping').length;
s = await snap();
check('9 jump: Jumping state, rises & lands', jumpFrames > 0 && maxY > 0.6 && Math.abs(s.y - 0.05) < 0.001 && s.s === 'Idle', `apex=${(maxY-0.05).toFixed(2)}m jumpingFrames=${jumpFrames} final y=${s.y} state=${s.s}`);
results.push(`INFO  jump states: ${j.map(r=>r.s).filter((v,i,a)=>i===0||a[i-1]!==v).join(' -> ')}`);
// screenshot mid-air
await page.keyboard.press('Space'); await wait(260); await shot(SS + 'shot-jump.png'); await wait(1000);

// 10. building collision (HQ south face at z=-21)
await place(10, -15, Math.PI, 0); await wait(300);
await page.keyboard.down('Shift'); await page.keyboard.down('w'); await wait(2500);
s = await snap();
check('10 collides with HQ wall', s.z >= -21 + 0.29 && s.z < -20, `z=${s.z} (wall at -21, radius .30) v=${s.v} state=${s.s}`);
// slide along the wall: hold W+D (camera at +z) -> should slide in +x
p0 = await snap(); await page.keyboard.down('d'); await wait(1000); s = await snap(); await page.keyboard.up('d');
check('10 slides along wall', s.x - p0.x > 1 && s.z >= -20.71, `dx=${(s.x-p0.x).toFixed(2)} z=${s.z}`);
await page.keyboard.up('w'); await page.keyboard.up('Shift'); await wait(600);

// 11. camera collision: camera yaw puts it inside the HQ
await place(10, -19.5, 0, Math.PI); await wait(1500);
const cam = await page.evaluate(() => { const d = window.devlife; return { z: d.renderer.info && d.camera.camera.position.z, dist: d.camera.currentDistance }; });
check('11 camera pulled in front of wall', cam.z > -21 && cam.dist < 2, `camZ=${cam.z.toFixed(2)} dist=${cam.dist.toFixed(2)}`);
await shot(SS + 'shot-camwall.png');

// 12. car collision (parking lot)
const car = await page.evaluate(() => { const b = window.devlife.collision.boxes.find(b => b.top === 1.6 && b.minZ > 19 && b.maxZ < 43); return b && { cx: (b.minX + b.maxX) / 2, minZ: b.minZ, maxZ: b.maxZ }; });
await place(car.cx, car.maxZ + 4, Math.PI, 0); await wait(300);
await page.keyboard.down('w'); await wait(2500); s = await snap(); await page.keyboard.up('w');
check('12 collides with parked car', s.z >= car.maxZ + 0.3, `z=${s.z} carMaxZ=${car.maxZ}`);

// 13. jump onto a bench (walkable, top 0.53), walk off
await place(-10, 12.6, Math.PI, 0); await wait(300); // bench at (-10, 11)
await page.keyboard.down('w'); await wait(250); await page.keyboard.press('Space'); await wait(500); await page.keyboard.up('w'); await wait(700);
s = await snap();
check('13 can jump onto bench', Math.abs(s.y - 0.53) < 0.01, `y=${s.y} z=${s.z}`);
await page.keyboard.down('w'); await wait(900); await page.keyboard.up('w'); await wait(800); s = await snap();
check('13 walks off bench & lands on paving', Math.abs(s.y - 0.05) < 0.001 && s.s === 'Idle', `y=${s.y} state=${s.s}`);

// 14. world bounds
await place(0, -85, Math.PI, 0); await wait(200);
await page.keyboard.down('Shift'); await page.keyboard.down('w'); await wait(2500); s = await snap();
await page.keyboard.up('w'); await page.keyboard.up('Shift');
check('14 stays inside campus boundary', s.z > -92, `z=${s.z}`);

console.log(results.join('\n'));
process.exitCode = results.some(r => r.startsWith('FAIL')) ? 1 : 0;
console.log('--- console ---\n' + logs.join('\n'));
await browser.close();
