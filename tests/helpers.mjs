import { chromium } from 'playwright-core';
export const BASE_URL = process.env.DEVLIFE_URL || 'http://127.0.0.1:8000/';
export const OUT = new URL('./output/', import.meta.url).pathname;
import { mkdirSync } from 'node:fs';
mkdirSync(OUT, { recursive: true });
// Older suites run without people and story (?nonpc); tests/people.test.mjs turns them on.
export async function boot({ headless = true, w = 1280, h = 720, query = '?nonpc' } = {}) {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  const logs = [];
  page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
  page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
  // ERR_ABORTED = a download cancelled by a reload/navigation in the test, not a game error
  page.on('requestfailed', (r) => { if (r.failure()?.errorText !== 'net::ERR_ABORTED') logs.push(`[requestfailed] ${r.url()} ${r.failure()?.errorText}`); });
  await page.goto(BASE_URL + query, { waitUntil: 'load' });
  page.on('response', (r) => { if (r.status() >= 400) logs.push('[HTTP ' + r.status() + '] ' + r.url()); });
  // Ready = game shown (character loaded and saved look applied) or an error shown.
  await page.waitForFunction(() => (window.devlife?.player && !document.getElementById('hud').classList.contains('hidden')) || !document.getElementById('error').classList.contains('hidden'), null, { timeout: 60000 });
  return { browser, page, logs };
}
