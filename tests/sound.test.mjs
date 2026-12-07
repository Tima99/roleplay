// Sound: footsteps in time with the feet (walk / run), per surface, landing,
// typing at a desk, lift chime / doors / ride hum, ambience per level, mute,
// and the voice-over (recorded lines play for dialogue and NPCs).
import { boot } from './helpers.mjs';
import { existsSync, readFileSync } from 'node:fs';

const { browser, page, logs } = await boot({ query: '?nostory' });
const out = [];
const check = (n, ok, d) => out.push(`${ok ? 'PASS' : 'FAIL'}  ${n}  ${d ?? ''}`);
const step = (sec) => page.evaluate((n) => window.devlife.step(1 / 60, n), Math.round(sec * 60));
const stats = () => page.evaluate(() => ({ ...window.devlife.audio.stats }));
const place = (x, y, z, yaw) => page.evaluate(([x, y, z, yaw]) => { const d = window.devlife; d.player.spawn(new d.THREE.Vector3(x, y, z), yaw); d.camera.yaw = yaw + Math.PI; d.camera.initialized = false; d.step(1 / 60, 2); }, [x, y, z, yaw]);
await page.evaluate(() => window.devlife.pause());
await page.keyboard.press('Shift');   // a key press unlocks audio (autoplay rules)
await page.waitForTimeout(300);
const ready = await page.evaluate(() => ({ state: window.devlife.audio.ctx?.state }));
check('audio starts after the first key press', ready.state === 'running', JSON.stringify(ready));

// ---------------- footsteps ----------------
const walkSteps = async (keys, sec, x = 0, z = 25, yaw = Math.PI) => {
  await place(x, 0.05, z, yaw); await step(0.3);
  for (const k of keys) await page.keyboard.down(k);
  await step(0.6);
  const a = await stats(); await step(sec); const b = await stats();
  for (const k of keys) await page.keyboard.up(k);
  await step(0.8);
  return (b.steps - a.steps) / sec;
};
const walk = await walkSteps(['w'], 3);
const run = await walkSteps(['w', 'Shift'], 3);
check('walking: about two footsteps a second, in step with the feet', walk > 1.5 && walk < 2.5, `${walk.toFixed(2)} steps/s`);
check('running: faster footsteps', run > walk * 1.15 && run < 3.6, `${run.toFixed(2)} steps/s`);
const idle = await (async () => { await place(0, 0.05, 25, Math.PI); const a = await stats(); await step(2); const b = await stats(); return b.steps - a.steps; })();
check('standing still: no footsteps', idle === 0, `${idle}`);
const surf = await page.evaluate(() => { const d = window.devlife, T = d.THREE; return { courtyard: d.surfaceAt(new T.Vector3(0, 0.05, 9)), lawn: d.surfaceAt(new T.Vector3(-60, 0, 30)) }; });
check('surfaces: paving in the courtyard, grass on the lawn', surf.courtyard === 'paving' && surf.lawn === 'grass', JSON.stringify(surf));
const land = await (async () => { await place(0, 0.05, 25, Math.PI); const a = await stats(); await page.keyboard.press('Space'); await step(1.2); const b = await stats(); return b.steps - a.steps; })();
check('a jump lands with a thud', land >= 2, `${land} sounds`);

// ---------------- indoors ----------------
await page.evaluate(() => { const d = window.devlife; d.setLevel(d.levels.lobby, 0); });
check('reception: stone floor, hall ambience', await page.evaluate(() => { const d = window.devlife; return d.surfaceAt(new d.THREE.Vector3(0, 0, 8)) === 'stone' && d.audio.ambienceKind === 'lobby'; }));
// a lift opening chimes and its doors sound
const lift = await page.evaluate(() => { const d = window.devlife, a = d.audio.stats.dings; d.lifts.request(24); for (let i = 0; i < 1500 && !d.lifts.lifts.some((l) => l.stage === 'open'); i++) d.step(1 / 60, 1); d.step(1 / 60, 10); return d.audio.stats.dings - a; });
check('a lift arriving chimes', lift >= 1, `${lift} chimes`);
await page.evaluate(() => { const d = window.devlife; d.setLevel(d.levels.office, 24); d.interior.office.setFloor(24); });
check('office: carpet, air-conditioning ambience', await page.evaluate(() => { const d = window.devlife; return d.surfaceAt(new d.THREE.Vector3(0, 300, 8)) === 'carpet' && d.audio.ambienceKind === 'office'; }));
// typing at a desk
await place(-11.6, 300, 2.4, 0);
await page.keyboard.press('e'); await step(6);
const typing = await (async () => { const a = await stats(); await step(8); const b = await stats(); return b.typing - a.typing; })();
check('working at a desk: keyboard clicks', typing > 20, `${typing} keys in 8 s`);
await page.keyboard.press('e'); await step(4);

// ---------------- mute ----------------
await page.keyboard.press('m'); await step(0.1);
const muted = await page.evaluate(() => ({ m: window.devlife.audio.muted, label: document.getElementById('snd').textContent }));
await page.keyboard.press('m'); await step(0.1);
check('M mutes and unmutes (HUD shows it)', muted.m && muted.label === 'Off' && !(await page.evaluate(() => window.devlife.audio.muted)), JSON.stringify(muted));

// ---------------- voice-over ----------------
const manifestPath = new URL('../public/audio/vo/manifest.json', import.meta.url);
const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : {};
if (Object.keys(manifest).length) {
  const { allLines } = await import('../js/lines.js');
  const lines = allLines(), missing = lines.filter((l) => !(l.key in manifest));
  check('every spoken line has a recording', missing.length === 0, `${lines.length - missing.length}/${lines.length}${missing.length ? ', missing e.g. ' + missing[0].text : ''}`);
  const v = await page.evaluate(async () => { const d = window.devlife, a = d.audio, M = (await import('./js/lines.js')).M1; const h = a.speak('ananya', M.callHello, { phone: true }); await new Promise((r) => setTimeout(r, 400)); return { dur: h?.duration, playing: a.voices.size }; });
  check('Ananya\'s line plays (with the telephone sound)', v.dur > 3 && v.playing >= 1, JSON.stringify(v));
} else {
  check('voice-over not built yet (npm run build:voice): dialogue stays silent, no errors', true);
}
check('no console errors', logs.length === 0, logs.join(' | '));
console.log(out.join('\n'));
process.exitCode = out.some((r) => r.startsWith('FAIL')) ? 1 : 0;
await browser.close();
