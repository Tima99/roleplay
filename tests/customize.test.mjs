// Character customisation: outfits, hair, skin, eyes, sneakers, persistence.
import { chromium } from 'playwright-core';
import { boot, BASE_URL, OUT } from './helpers.mjs';

const { browser, page, logs } = await boot();
const out = [];
const check = (n, ok, d) => out.push(`${ok ? 'PASS' : 'FAIL'}  ${n}  ${d ?? ''}`);

await page.evaluate(() => {
  const d = window.devlife; d.pause();
  window.T = d.THREE;
  /** Measure the visible character: skin height, hair top, which meshes show. */
  window.body = () => {
    d.scene.updateMatrixWorld(true); // stepping without rendering leaves new meshes' matrices stale
    const v = new T.Vector3(), r = { meshes: 0 };
    d.player.root.traverse((o) => {
      if (!o.isSkinnedMesh || !o.visible) return;
      r.meshes++;
      const name = o.material.name;
      if (name !== 'Skin' && name !== 'Hair') return;
      let lo = Infinity, hi = -Infinity; const n = o.geometry.attributes.position.count;
      for (let i = 0; i < n; i += 5) { o.getVertexPosition(i, v); o.localToWorld(v); lo = Math.min(lo, v.y); hi = Math.max(hi, v.y); }
      r[name] = { h: +(hi - lo).toFixed(2), top: +hi.toFixed(2) };
    });
    return r;
  };
  d.player.spawn(new T.Vector3(0, 0.05, 20), 0); d.step(1 / 60, 20);
});
const W = await page.evaluate(() => window.devlife.wardrobe && window.devlife.wardrobe.options);
check('wardrobe loaded (5 outfits, 4 hair, 4 skins, 4 eyes, 5 sneaker colours)', W && W.outfits.length === 5 && W.hair.length === 4 && W.skins.length === 4 && W.eyes.length === 4 && W.shoes.length === 5);

for (const o of W.outfits) {
  const r = await page.evaluate(async (id) => { await window.devlife.wardrobe.set('outfit', id); window.devlife.step(1 / 60, 10); return window.body(); }, o.id);
  // scalp must stay under the hair: skin top ≈ 1.90 (1.85 m + 5 cm paving), hair top above it
  check(`outfit ${o.id}: renders a full human body, head under the hair`, r.Skin?.h > 1.6 && r.Skin?.h < 2.0 && r.Skin.top < 1.92 && r.Hair?.top > r.Skin.top, JSON.stringify(r));
}

// a variant must follow the skeleton (animation) and the face controller
const anim = await page.evaluate(async () => {
  const d = window.devlife, w = d.wardrobe;
  await w.set('outfit', 'field-jacket');
  const skin = w.active.outfit.find((m) => m.material.name === 'Skin');
  let hand; d.player.root.traverse((o) => { if (o.isBone && o.name === 'RightHand') hand = o; });
  const v = new T.Vector3(), hp = new T.Vector3();
  d.step(1 / 60, 30); d.scene.updateMatrixWorld(true);
  // the skin vertex closest to the right wrist, then follow it through a wave
  hand.getWorldPosition(hp); let best = -1, bd = Infinity;
  for (let i = 0; i < skin.geometry.attributes.position.count; i++) { skin.getVertexPosition(i, v); skin.localToWorld(v); const dd = v.distanceTo(hp); if (dd < bd) { bd = dd; best = i; } }
  const start = hp.clone(); let maxGap = 0, handTravel = 0;
  d.player.enterEmote('KeyG');
  for (let i = 0; i < 90; i++) { d.step(1 / 60); d.scene.updateMatrixWorld(true); hand.getWorldPosition(hp); skin.getVertexPosition(best, v); skin.localToWorld(v); maxGap = Math.max(maxGap, v.distanceTo(hp)); handTravel = Math.max(handTravel, hp.distanceTo(start)); }
  let blink = 0; const bi = skin.morphTargetDictionary.eyeBlinkLeft;
  for (let i = 0; i < 60 * 8; i++) { d.step(1 / 60); blink = Math.max(blink, skin.morphTargetInfluences[bi]); }
  return { startGap: +bd.toFixed(3), maxGap: +maxGap.toFixed(3), handTravel: +handTravel.toFixed(2), blink: +blink.toFixed(2) };
});
check('outfit variant is skinned to the base skeleton (wrist skin stays on the hand bone while waving)', anim.handTravel > 0.3 && anim.maxGap < anim.startGap + 0.03, JSON.stringify(anim));
check('outfit variant face follows the face controller (blinks)', anim.blink > 0.9, `max eyeBlinkLeft ${anim.blink}`);

for (const h of W.hair) {
  const r = await page.evaluate(async (id) => { await window.devlife.wardrobe.set('hair', id); window.devlife.step(1 / 60, 5); return window.body(); }, h.id);
  check(`hair ${h.id}: one hair mesh on the head`, r.Hair?.top > 1.75 && r.Hair?.top < 2.15, JSON.stringify(r.Hair));
}

const mats = await page.evaluate(async () => {
  const w = window.devlife.wardrobe;
  await w.apply({ skin: 'young_african_male', eyes: 'blue', shoes: 'red' });
  const vis = [...w.active.outfit, ...w.active.hair];
  const get = (n) => vis.find((m) => m.material.name === n)?.material;
  return { skin: get('Skin').map?.image?.src || '', eyes: get('Eyes').map?.image?.src || '', shoe: '#' + get('Sneaker leather').color.getHexString() };
});
check('skin tone swaps the skin texture', mats.skin.includes('skin-young_african_male'), mats.skin.split('/').pop());
check('eye colour swaps the iris texture', mats.eyes.includes('eyes-blue'), mats.eyes.split('/').pop());
check('sneaker colour tints the shoes', mats.shoe === '#c0473f', mats.shoe);
await page.evaluate(() => { const d = window.devlife; d.setCustomizer(true); d.step(1 / 60, 30, true); });
await page.screenshot({ path: OUT + 'customize.png' });
const pressed = await page.evaluate(() => [...document.querySelectorAll('#customize-body .chip[aria-pressed="true"]')].map((b) => `${b.dataset.slot}:${b.dataset.id}`).sort());
check('panel highlights the look actually worn', JSON.stringify(pressed) === JSON.stringify(Object.entries(await page.evaluate(() => window.devlife.wardrobe.look)).map(([k, v]) => `${k}:${v}`).sort()), pressed.join(' '));
await page.evaluate(() => window.devlife.setCustomizer(false));

// persistence across a reload
const before = await page.evaluate(() => ({ ...window.devlife.wardrobe.look }));
await page.reload();
await page.waitForFunction(() => window.devlife?.player && !document.getElementById('hud').classList.contains('hidden'), null, { timeout: 60000 });
const after = await page.evaluate(() => ({ ...window.devlife.wardrobe.look }));
check('look is saved and restored after reload', JSON.stringify(before) === JSON.stringify(after), JSON.stringify(after));
const reset = await page.evaluate(async () => { await window.devlife.wardrobe.reset(); return { ...window.devlife.wardrobe.look }; });
check('reset returns to the default look', reset.outfit === 'navy-shirt' && reset.hair === 'short02' && reset.skin === 'young_caucasian_male', JSON.stringify(reset));
check('no console errors', logs.length === 0, logs.join(' | '));
await browser.close();

// missing wardrobe files: game still runs with the default character
{
  const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage();
  const errors = []; p.on('pageerror', (e) => errors.push(e.message));
  await p.route('**/wardrobe/**', (r) => r.fulfill({ status: 404, body: 'nope' }));
  await p.goto(BASE_URL + '?nonpc');
  await p.waitForFunction(() => window.devlife?.player && !document.getElementById('hud').classList.contains('hidden'), null, { timeout: 60000 });
  const state = await p.evaluate(() => ({ wardrobe: !!window.devlife.wardrobe, button: !document.getElementById('customize-btn').classList.contains('hidden'), err: !document.getElementById('error').classList.contains('hidden') }));
  check('missing wardrobe: default character still plays, customize hidden', !state.wardrobe && !state.button && !state.err && errors.length === 0, JSON.stringify(state));
  await b.close();
}

console.log(out.join('\n'));
process.exitCode = out.some((r) => r.startsWith('FAIL')) ? 1 : 0;
