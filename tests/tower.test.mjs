// DEV LIFE Tech Tower exterior viewer (tower/index.html).
import { chromium } from 'playwright-core';
import { BASE_URL, OUT } from './helpers.mjs';

const out = [];
const check = (n, ok, d) => out.push(`${ok ? 'PASS' : 'FAIL'}  ${n}  ${d ?? ''}`);
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 760 } });
const logs = [];
page.on('console', (m) => { if (m.type() === 'error') logs.push(m.text()); });
page.on('pageerror', (e) => logs.push(e.message));
page.on('response', (r) => { if (r.status() >= 400) logs.push(`HTTP ${r.status()} ${r.url()}`); });

await page.goto(new URL('tower/', BASE_URL).href);
await page.waitForFunction(() => window.towerView?.ready, null, { timeout: 120000 });
await page.evaluate(() => window.towerView.pause());

const facts = await page.evaluate(() => ({ h: document.getElementById('spec-height').textContent, f: document.getElementById('spec-floors').textContent, t: window.towerView.timings }));
check('tower page loads, facts filled in', /\d+ m/.test(facts.h) && /\d+ levels/.test(facts.f), `${facts.h} · ${facts.f} · built in ${Math.round(facts.t.compile - facts.t.start)} ms`);

/** Render a mode/view and sample the frame: mean brightness and variety. */
const sample = (mode, view) => page.evaluate(([mode, view]) => {
  const t = window.towerView; t.setMode(mode); t.setView(view, true); t.render(1 / 60, 2);
  const c = document.createElement('canvas'); c.width = 64; c.height = 40;
  const g = c.getContext('2d'); g.drawImage(t.renderer.domElement, 0, 0, 64, 40);
  const d = g.getImageData(0, 0, 64, 40).data; let sum = 0, sum2 = 0; const n = d.length / 4;
  for (let i = 0; i < d.length; i += 4) { const l = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; sum += l; sum2 += l * l; }
  const mean = sum / n; return { mean: +mean.toFixed(1), sd: +Math.sqrt(sum2 / n - mean * mean).toFixed(1) };
}, [mode, view]);

const results = {};
for (const mode of ['day', 'dusk', 'night']) for (const view of ['hero', 'street', 'lobby', 'garden', 'crown', 'aerial']) {
  results[`${mode}-${view}`] = await sample(mode, view);
}
const blank = Object.entries(results).filter(([, r]) => r.sd < 6);
check('every lighting × view renders a detailed (non-blank) image', blank.length === 0, blank.length ? blank.map(([k]) => k).join(', ') : `${Object.keys(results).length} renders`);
check('night is darker than day, dusk in between', results['night-hero'].mean < results['dusk-hero'].mean && results['dusk-hero'].mean < results['day-hero'].mean,
  `day ${results['day-hero'].mean} · dusk ${results['dusk-hero'].mean} · night ${results['night-hero'].mean}`);

const anim = await page.evaluate(() => {
  const t = window.towerView; t.setMode('night');
  const door = t.tower.doors[0].rotation.y; const levels = new Set();
  for (let i = 0; i < 120; i++) { t.render(1 / 60, 1); levels.add(t.tower.aviation[0].material.emissiveIntensity > 1 ? 'on' : 'off'); }
  const lights = t.scene.getObjectByName('DEV LIFE Tech Tower').children.filter((o) => o.isLight && o.intensity > 0).length;
  return { doorTurned: +(t.tower.doors[0].rotation.y - door).toFixed(2), blink: [...levels].sort().join('/'), nightLights: lights };
});
check('revolving doors turn and aviation lights blink', anim.doorTurned > 0.5 && anim.blink === 'off/on', JSON.stringify(anim));
check('lobby and canopy lights switch on at night', anim.nightLights >= 5, `${anim.nightLights} lights on`);
const dayLights = await page.evaluate(() => { const t = window.towerView; t.setMode('day'); return t.scene.getObjectByName('DEV LIFE Tech Tower').children.filter((o) => o.isLight && o.intensity > 0).length; });
check('…and off by day', dayLights === 0, `${dayLights} lights on`);

await page.evaluate(() => { const t = window.towerView; t.setMode('dusk'); t.setView('hero', true); t.render(1 / 60, 2); });
await page.screenshot({ path: OUT + 'tower-dusk-hero.png' });
check('no console errors or failed requests', logs.length === 0, logs.join(' | '));
console.log(out.join('\n'));
process.exitCode = out.some((r) => r.startsWith('FAIL')) ? 1 : 0;
await browser.close();
